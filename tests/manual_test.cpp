#define DU_MANUAL_TEST
#include "../src/manual.cpp"
#include <cassert>

using namespace du;
using namespace du::manual;

namespace {
Game sample() {
    Game g{{7,5},0,1,-1,-1,{7,7,12},{},{},{}};
    for(int c=26;c<48;++c) g.hand.push_back(c);
    return g;
}
void expectError(const Game& g,int step) {
    try { analyze({},g); }
    catch(const Error& e) {assert(e.index==step); return;}
    assert(false);
}

void publicRecord() {
    Game g=sample();
    auto empty=analyze({},g);
    assert(empty.turn==0 && empty.captured==0 && empty.tricks.empty());
    g.moves={{0,{7,7},{7,7,12},10}};
    auto partial=analyze({},g);
    assert(partial.turn==1 && partial.remaining[0]==23);
    assert(partial.penalty==10 && partial.tricks.front().winner==-1);
    g.moves.push_back({1,{9,9},{},0});
    g.moves.push_back({2,{3,3},{},0});
    g.moves.push_back({3,{4,4},{},0});
    auto first=analyze({},g);
    assert(first.turn==1 && first.captured==10 && first.penalty==10);
    assert(first.tricks.front().score==20 && first.tricks.front().size==4);
    g.moves[0] = {0,{12},{7,7,12},5};
    expectError(g,0); // the single A cannot be the forced group

    g=sample();
    g.moves={{0,{7,7,12},{},0},{1,{1,9,9},{},0}};
    expectError(g,0); // known higher pair disproves an earlier successful throw
    g.moves={{0,{7,7},{},0},{1,{7,8},{},0}};
    expectError(g,1); // both copies in my hand
    g.moves={{0,{7,7},{},0},{1,{8},{},0}};
    expectError(g,1);
    g.moves={{0,{7,7},{},0},{2,{8,9},{},0}};
    expectError(g,1);

    g.moves={{0,{7,7},{},0},{1,{1,2},{},0},{2,{3,4},{},0},{3,{1,2},{},0}};
    assert(analyze({},g).turn==0);
    g.moves.push_back({0,{12},{},0});
    g.moves.push_back({1,{9},{},0});
    g.moves.push_back({2,{3},{},0});
    g.moves.push_back({3,{4},{},0});
    g.moves.push_back({0,{27},{},0});
    g.moves.push_back({1,{9},{},0});
    expectError(g,1); // the second J establishes that a pair was held at step 1
}

void noLeakage() {
    Game g=sample();
    g.target=0;
    g.moves={{0,{7,7},{7,7,12},10}};
    auto a=analyze({},g).assessment;
    g.moves.push_back({1,{9,9},{},0});
    auto b=analyze({},g).assessment;
    g.moves={{0,{7,7,12},{},0},{1,{1,2,9},{},0}};
    auto c=analyze({},g).assessment;
    assert(a.options[0].cards==Cards({7,7,12}));
    for(const Estimate* alt:{&b,&c}) {
        assert(a.score==alt->score && a.standardError==alt->standardError);
        assert(a.options.size()==alt->options.size());
        for(size_t i=0;i<a.options.size();++i) {
            assert(a.options[i].cards==alt->options[i].cards);
            assert(a.options[i].success==alt->options[i].success);
        }
    }
}

// Record public moves only, then compare the manual engine with the referee
// that knew the original distribution. Re-run every hand with a hidden bottom.
void games() {
    Rng rng(789);
    int throws=0, bonuses=0, moves=0;
    for(int i=0;i<500;++i) {
        Game g{};
        g.levels={3+rng.pick(12),3+rng.pick(12)};
        g.target=-1;
        auto actual=deal(rng.next(),rng.pick(4),g.levels,Seats{});
        g.hand=actual.hands[0];
        g.shown=actual.exposed;
        g.trump=actual.trump;
        g.dealer=actual.dealer;
        g.owner=actual.owner;
        if(g.owner==0) g.kitty=actual.kitty;
        Rules r(actual.level,g.trump);
        int leader=g.dealer, captured=0, penalty=0, bonus=0;
        while(!actual.hands[0].empty()) {
            int winner=leader, pot=0;
            Cards led, high;
            for(int j=0;j<4;++j) {
                int s=(leader+j)%4;
                Cards& h=actual.hands[s];
                auto options=j?r.follows(h,led):r.leads(h);
                Move m{s,options[rng.pick(int(options.size()))],{},0};
                if(!j) {
                    auto result=r.resolve(m.cards,actual.hands,s);
                    if(result.penalty) {
                        m.attempt=m.cards;
                        m.cards=result.actual;
                        m.penalty=result.penalty;
                        penalty+=((s^g.dealer)&1)?-m.penalty:m.penalty;
                        ++throws;
                    }
                    led=high=m.cards;
                } else if(r.beats(led,high,m.cards)) {
                    high=m.cards;
                    winner=s;
                }
                for(int c:m.cards) h.erase(std::find(h.begin(),h.end(),c));
                g.moves.push_back(m);
                pot+=points(m.cards);
                if(i<10 || rng.pick(30)==0) {
                    auto snap=analyze({},g);
                    assert(snap.tricks.back().size==j+1 && snap.tricks.back().points==pot);
                }
                ++moves;
            }
            leader=winner;
            if((winner^g.dealer)&1) {
                captured+=pot;
                if(actual.hands[0].empty()) bonus=points(actual.kitty)*r.multiplier(led);
            }
        }
        bonuses+=bonus>0;
        auto result=analyze({},g);
        assert(result.turn==-1 && result.captured==captured && result.penalty==penalty);
        assert(result.bonus==bonus && result.kittyPoints==points(actual.kitty));
        assert(result.result.score==captured+penalty+bonus);
        g.kitty.clear();
        g.owner=-1;
        assert(analyze({},g).result.score==result.result.score);
    }
    assert(throws>0 && bonuses>0);
    std::cout<<"Manual engine: "<<moves<<" moves, "<<throws<<" failed throws, "
             <<bonuses<<" bottom bonuses\n";
}
} // namespace

int main() {
    try {
        publicRecord();
        noLeakage();
        games();
    } catch(const Error& e) {
        std::cerr<<"Unexpected validation error at "<<e.index<<": "<<e.message<<'\n';
        return 1;
    }
}
