#include "engine.h"
#include <atomic>
#include <exception>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#include <stdexcept>
#include <thread>

namespace {
using namespace du;
struct Duel {Policy a,b;};
struct Outcome {
    double reward=0;
    int wins=0, gap=0;
    Stats stats;
};
Policy readPolicy(std::istream& in) {
    Policy p;
    int kind;
    if(!(in>>kind) || kind<0 || kind>128) throw std::runtime_error("bad policy");
    p.random=kind==1;
    p.samples=kind>1?kind:0;
    for(double& x:p.w) {
        if(!(in>>x) || !std::isfinite(x) || std::abs(x)>10)
            throw std::runtime_error("bad weight");
    }
    if(p.samples && (!(in>>p.depth) || p.depth<2 || p.depth>maxDepth))
        throw std::runtime_error("invalid search depth");
    return p;
}
Policy load(const std::string& name) {
    if(name=="base") return {};
    if(name=="random") return {true,{}};
    std::ifstream input(name);
    if(!input) throw std::runtime_error("model unavailable");
    return readPolicy(input);
}
std::string label(const std::string& id) {
    if(id=="random") return "随机";
    if(id=="base") return "规则基线";
    return "自博弈 AI";
}

Outcome duel(const Duel& d, uint64_t seed, const std::string& mode, int pair) {
    Outcome o;
    for(int side=0;side<2;++side) {
        Seats policies{d.a,d.b,d.a,d.b};
        if(side) std::rotate(policies.begin(),policies.begin()+1,policies.end());
        if(mode=="partner") policies[side+2*(pair%2)]=Policy{};
        if(mode=="hand" || mode=="stress") {
            // Independent starting state per pair. Both games use the very same deal.
            Rng init(mix(seed+7261));
            Levels levels{init.pick(12)+3,init.pick(12)+3};
            int dealer=init.pick(5)-1;
            if(dealer<0) levels={3,3};
            if(mode=="stress") {
                policies[(side+1)%4].random=true;
                policies[(side+2)%4].random=(pair%2!=0);
            }
            auto result=play(seed,dealer,levels,policies,o.stats,nullptr,nullptr,mode=="stress");
            int delta=result.nextLevels[side]-levels[side]-result.nextLevels[side^1]+levels[side^1];
            int bank=(result.nextDealer&1)==side?1:-1;
            double y=result.winner<0 ? (delta+.25*bank)/5.25 : (result.winner==side?1.:-1.);
            o.reward+=y*.5;
            o.wins+=bank==1;
            o.gap+=delta;
        } else {
            auto result=match(seed,policies);
            o.stats+=result.stats;
            o.reward+=result.winner==side?.5:-.5;
            o.wins+=result.winner==side;
            o.gap+=result.levels[side]-result.levels[side^1];
        }
    }
    return o;
}

// Parallelize over (policy pair, deck seed). Reduction order is fixed.
void batch(const std::string& mode,uint64_t seed,int pairs,int threads) {
    if(mode!="match" && mode!="partner" && mode!="hand" && mode!="stress")
        throw std::runtime_error("unknown batch mode");
    if(pairs<1 || pairs>1000000 || threads<1 || threads>128) throw std::runtime_error("bad batch size");
    std::vector<Duel> pool;
    while(std::cin>>std::ws && !std::cin.eof()) {
        Duel d;
        d.a=readPolicy(std::cin);
        d.b=readPolicy(std::cin);
        pool.push_back(d);
    }
    if(pool.empty()) throw std::runtime_error("missing input");
    const int count=pairs*int(pool.size());
    std::vector<Outcome> results(count);
    std::atomic<int> next{0};
    std::vector<std::thread> workers;
    std::mutex lock;
    std::exception_ptr error;
    auto work=[&]() {
        while(true) {
            const int i=next.fetch_add(1);
            if(i>=count) break;
            try {
                results[i]=duel(pool[i/pairs],seed+(i%pairs),mode,i%pairs);
            } catch(...) {
                std::lock_guard<std::mutex> guard(lock);
                std::cerr<<"failed pair seed "<<seed+i%pairs<<" duel "<<i/pairs<<"\n";
                error=std::current_exception();
                next=count;
                return;
            }
        }
    };
    for(int i=0;i<threads;i++) workers.emplace_back(work);
    for(auto& thread:workers) thread.join();
    if(error) std::rethrow_exception(error);
    std::cout.precision(12);
    for(int offset=0;offset<count;offset+=pairs) {
        Outcome o;
        std::cout<<"{\"wins\":\"";
        for(int j=0;j<pairs;j++) {
            auto& row=results[offset+j];
            std::cout<<row.wins;
            o.reward+=row.reward;
            o.gap+=row.gap;
            o.stats+=row.stats;
        }
        std::cout<<"\",\"reward\":"<<o.reward/pairs<<",\"level_gap\":"<<o.gap/(2.*pairs)
                 <<",\"games\":"<<o.stats.games<<",\"moves\":"<<o.stats.moves
                 <<",\"throws\":"<<o.stats.attempts<<",\"failed\":"<<o.stats.failed
                 <<",\"no_trump\":"<<o.stats.noTrump<<",\"candidates\":"<<o.stats.alternatives<<"}\n";
    }
}
} // namespace

int main(int argc,char** argv) {
    try {
        std::ios::sync_with_stdio(false);
        if(argc==6 && std::string(argv[1])=="batch") {
            batch(argv[2],std::stoull(argv[3]),std::stoi(argv[4]),std::stoi(argv[5]));
        } else if((argc==5 || argc==9) && std::string(argv[1])=="replay") {
            uint64_t seed=std::stoull(argv[2]);
            auto a=load(argv[3]), b=load(argv[4]);
            Branch branch;
            if(argc==9) {
                branch.game=std::stoi(argv[5]);
                branch.trick=std::stoi(argv[6]);
                branch.play=std::stoi(argv[7]);
                std::string alt=argv[8];
                if(alt.substr(0,6)=="cards=") {
                    std::istringstream values(alt.substr(6));
                    std::string c;
                    while(std::getline(values,c,',')) branch.custom.push_back(std::stoi(c));
                    if(branch.custom.empty()) throw std::runtime_error("empty play");
                } else branch.option=std::stoi(alt);
            } else {
                std::cout<<"{\"version\":1,\"seed\":"<<seed<<",\"players\":[";
                for(int i=0;i<4;i++) std::cout<<(i?",":"")<<'"'<<label(argv[3+i%2])<<'"';
                std::cout<<']';
            }
            match(seed,{a,b,a,b},&std::cout,argc==9?&branch:nullptr,true);
        } else {
            throw std::runtime_error("replay <seed> <a> <b> [game trick play option] | batch <mode> <seed> <pairs> <threads>");
        }
    } catch(const std::exception& e) {
        std::cerr<<e.what()<<'\n';
        return 1;
    }
    return 0;
}
