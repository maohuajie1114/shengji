#include "estimate.h"
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <stdexcept>

namespace du::manual {
using Counts = std::array<int,54>;
using Sizes = std::array<int,4>;

struct Error {
    std::string message;
    int index;
};
void require(bool ok, const char* message, int index=-1) {
    if(!ok) throw Error{message,index};
}

struct Move {
    int seat;
    Cards cards, attempt;
    int penalty;
    const Cards& submitted() const {return attempt.empty()?cards:attempt;}
};
struct Game {
    Levels levels;
    int dealer, trump, owner, target;
    Cards hand, kitty;
    Hands shown;
    std::vector<Move> moves;
};

struct Reader {
    std::istream& in;
    int index=-1;
    int number(int low,int high) {
        int n;
        require(bool(in>>n) && n>=low && n<=high,"记录缺少字段或数值超出范围。",index);
        return n;
    }
    Cards cards(int limit) {
        int n=number(0,limit);
        Cards a;
        Counts count{};
        for(int j=0;j<n;++j) {
            int c=number(0,53);
            require(++count[c]<=2,"同一牌面最多有两张。",index);
            a.push_back(c);
        }
        std::sort(a.begin(),a.end());
        return a;
    }
    Game read() {
        Game g{};
        g.levels={number(3,14),number(3,14)};
        g.dealer=number(0,3);
        g.trump=number(-1,3);
        g.owner=number(-1,3);
        g.target=number(-2,99);
        g.hand=cards(25);
        g.kitty=cards(8);
        require(g.hand.size()==25,"请录入垫底结束后的 25 张手牌。");
        require(g.kitty.empty() || (g.owner==0 && g.kitty.size()==8),
                "仅当你最后垫底时，才可记录这 8 张底牌。");
        for(auto& shown:g.shown) {
            shown=cards(25);
            for(int c:shown) require(rank(c)==g.levels[g.dealer%2] || c>=52,"公开亮牌只能是级牌或大小王。");
        }
        int n=number(0,100);
        require(g.target<n,"没有这一步的记录。");
        require(g.target!=-2 || (g.owner==0 && g.kitty.size()==8),"评价垫底需要你最后垫下的 8 张牌。");
        for(index=0;index<n;++index) {
            Move m{number(0,3),cards(25),cards(25),number(0,125)};
            require(!m.cards.empty(),"请选择实际打出的牌。",index);
            require((m.penalty==0)==m.attempt.empty() && m.penalty%5==0,
                    "甩错时需同时记录原尝试、实际出牌和每张 5 分的罚分。",index);
            g.moves.push_back(std::move(m));
        }
        in>>std::ws;
        require(in.eof(),"记录包含多余字段。");
        return g;
    }
};

struct TrickRow {
    int leader, winner, points, score, start, size;
};
struct State {
    Sizes remaining{25,25,25,25};
    int turn=0, penalty=0, captured=0, bonus=0, multiplier=0, kittyPoints=0;
    Settlement result{};
    std::vector<TrickRow> tricks;
    Estimate assessment{};
};

// This retrospective audit is independent of the decision model. A later play
// establishes that the player already held that card at each earlier trick.
// Returned cards from a failed throw must exist but are counted only once.
struct Audit {
    Hands minimum;
    Counts unknown;

    explicit Audit(const Game& g) {
        minimum[0]=g.hand;
        unknown.fill(2);
        for(int c:g.hand) --unknown[c];
        for(int c:g.kitty) require(--unknown[c]>=0,"手牌和底牌合计含有超过两张的同牌。");
        std::array<Counts,4> held{}, played{};
        for(int i=0;i<int(g.moves.size());++i) {
            auto& m=g.moves[i];
            int s=m.seat;
            if(!s) continue;
            auto before=played[s];
            for(int c:m.cards) ++played[s][c];
            for(int c:m.submitted()) ++before[c];
            for(int c=0;c<54;++c) {
                while(held[s][c]<std::max(before[c],played[s][c])) {
                    require(--unknown[c]>=0,"这张牌与手牌、已知底牌或其他出牌重复，整副牌只有两张。",i);
                    minimum[s].push_back(c);
                    ++held[s][c];
                }
            }
            require(minimum[s].size()<=25,"该座位累计使用的牌超过 25 张，请检查甩牌和实出记录。",i);
        }
    }

    // Hall's condition. For each subset of opponents, there must be enough
    // unseen cards in the doors available to at least one of those players.
    void checkCapacity(const Rules& r,const Public& pub,const Sizes& remaining,int i) const {
        int free[5]{};
        for(int c=0;c<54;++c) free[r.door(c)]+=unknown[c];
        for(int mask=2;mask<16;mask+=2) {
            int needed=0;
            bool door[5]{};
            for(int s=1;s<4;++s) if(mask&(1<<s)) {
                needed+=remaining[s]-int(minimum[s].size());
                for(int d=0;d<5;++d) door[d]|=!pub.voids[s][d];
            }
            for(int d=0;d<5;++d) if(door[d]) needed-=free[d];
            require(needed<=0,"按记录的缺门情况，余牌已无法分给各家，请核对本墩跟牌。",i);
        }
    }

    void checkLead(const Rules& r,const Public& pub,const Sizes& remaining,const Move& m,int i) const {
        const auto& a=m.submitted();
        auto groups=r.groups(a);
        if(groups.size()==1) {
            require(!m.penalty,"单张、单对或一组拖拉机不能记为甩错。",i);
            return;
        }
        auto forced=r.resolve(a,minimum,m.seat);
        if(!m.penalty) {
            require(forced.penalty==0,"此甩牌可被其他座位当时持有的牌压过，请记录实际出牌和罚分。",i);
            return;
        }
        require(forced.penalty<=m.penalty,"按已知牌张计算，甩错罚分过低。",i);
        // For each possible broken group, bound the cards needed to beat it
        // by the seat's free slots. At a full game these bounds are exact.
        int d=r.door(a.front());
        auto lower=[](const Group& x,const Group& y) {
            if(x.cards.size()!=y.cards.size()) return x.cards.size()<y.cards.size();
            if(x.high!=y.high) return x.high<y.high;
            return x.cards<y.cards;
        };
        std::sort(groups.begin(),groups.end(),lower);
        bool found=false;
        unsigned sums=1;
        for(auto& group:groups) {
            bool required=false, possible=false;
            int n=int(group.cards.size());
            for(int s=0;s<4;++s) if(s!=m.seat && !pub.voids[s][d]) {
                Counts h{};
                for(int c:minimum[s]) ++h[c];
                int copies=n==1?1:2;
                std::array<int,17> cost;
                cost.fill(100);
                for(int c=0;c<54;++c) if(r.door(c)==d && h[c]+unknown[c]>=copies) {
                    int p=r.power(c);
                    cost[p]=std::min(cost[p],std::max(0,copies-h[c]));
                }
                int slots=remaining[s]-int(minimum[s].size());
                for(int hi=group.high+1;hi<int(cost.size());++hi) {
                    int need=0;
                    for(int k=0;k<n/copies;++k) need+=cost[hi-k];
                    required|=need==0;
                    possible|=need<=slots;
                }
            }
            if(group.cards==m.cards) {
                require(possible,"没有可能压过实出组的同门牌，请检查甩牌。",i);
                required=found=true;
            }
            if(!found) {
                require(!required,"有更小的被破组，请核对实际领出的牌。",i);
            } else if(required) sums<<=n;
            else if(possible) sums|=sums<<n;
        }
        require(found,"甩错后只能打出自动分组中的一组。",i);
        require((sums&(1u<<(m.penalty/5)))!=0,"甩错罚分与可以被压过的组不符，请核对实际出牌。",i);
    }
};

State analyze(const Policy& policy,const Game& game) {
    Audit audit(game);
    State st;
    const Rules r(game.levels[game.dealer%2],game.trump);
    Public pub{};
    pub.dealer=game.dealer;
    pub.owner=game.owner;
    pub.shown=game.shown;
    pub.levels=game.levels;
    st.turn=game.dealer;
    Trick t{st.turn,st.turn,{},{}};
    Cards own=game.hand;
    if(game.target==-2) st.assessment=estimateBurial(policy,r,pub,own,game.kitty);
    int playedPoints=0;
    for(int i=0;i<int(game.moves.size());++i) {
        const auto& m=game.moves[i];
        int s=m.seat;
        require(st.turn!=-1,"本局已经结束。",i);
        require(s==st.turn,"座位顺序有误，请按上墩赢家和逆时针顺序记录。",i);
        require(int(m.submitted().size())<=st.remaining[s],"出牌张数超过该座位的余牌。",i);
        require(i%4==0 || m.attempt.empty(),"跟牌不能记为甩错。",i);
        if(i%4==0) t={s,s,{},{}};
        if(!t.led.empty()) require(m.cards.size()==t.led.size(),"跟牌张数须与首家实际打出的张数相同。",i);
        for(int c:m.submitted()) require(!pub.voids[s][r.door(c)],"这个座位此前已缺门，请核对前面的跟牌。",i);
        auto& hand=audit.minimum[s];
        require(r.legal(hand,m.submitted(),t.led),t.led.empty()?
            "首出必须为同一门，且只能使用该座位的手牌。":
            "本手与持牌或跟牌义务不符，须跟足同门牌，并优先匹配拖拉机和对子。",i);
        if(i==game.target) {
            require(s==0,"只能评价自己的出牌。",i);
            // No audit holdings or subsequent observations can enter estimate.
            st.assessment=estimate(policy,r,pub,t,0,own,game.kitty,m.submitted());
        }
        if(t.led.empty()) {
            audit.checkLead(r,pub,st.remaining,m,i);
            t.led=t.best=m.cards;
            st.penalty+=((s^game.dealer)&1)?-m.penalty:m.penalty;
            st.tricks.push_back({s,-1,0,0,i,0});
        } else if(r.beats(t.led,t.best,m.cards)) {
            t.best=m.cards;
            t.winner=s;
        }
        int door=r.door(t.led.front());
        for(int c:m.cards) {
            auto it=std::find(hand.begin(),hand.end(),c);
            require(it!=hand.end(),"实际打出的牌不在该座位手中。",i);
            hand.erase(it);
            if(!s) own.erase(std::find(own.begin(),own.end(),c));
            if(r.door(c)!=door) pub.voids[s][door]=true;
            ++pub.seen[c];
            --st.remaining[s];
            t.pot+=points(c);
        }
        audit.checkCapacity(r,pub,st.remaining,i);
        auto& row=st.tricks.back();
        st.turn=(s+1)%4;
        if(++row.size==4) {
            ++pub.rounds[door];
            st.turn=row.winner=t.winner;
            playedPoints+=t.pot;
            bool captured=((t.winner^game.dealer)&1)!=0;
            if(captured) st.captured+=t.pot;
            if(st.remaining[0]==0) {
                st.turn=-1;
                st.kittyPoints=200-playedPoints;
                if(captured) st.multiplier=r.multiplier(t.led);
                st.bonus=st.kittyPoints*st.multiplier;
                st.result=settle(game.levels,game.dealer,st.captured+st.penalty+st.bonus);
            }
        }
        row.points=t.pot;
        row.score=pub.score=st.captured+st.penalty;
    }
    return st;
}

template<class Sequence>
std::ostream& array(std::ostream& out,const Sequence& a) {
    out<<'[';
    bool first=true;
    for(auto v:a) {if(!first) out<<','; first=false; out<<v;}
    return out<<']';
}
void write(std::ostream& o, const State& state) {
    bool done=state.turn==-1;
    o<<std::boolalpha<<std::setprecision(8)
     <<"{\"turn\":"<<state.turn<<",\"remaining\":";
    array(o,state.remaining)<<",\"captured\":"<<state.captured<<",\"penalty\":"<<state.penalty
        <<",\"score\":"<<state.captured+state.penalty+state.bonus<<",\"done\":"<<done;
    if(done) {
        o<<",\"bonus\":"<<state.bonus<<",\"multiplier\":"<<state.multiplier<<",\"nextLevels\":";
        array(o,state.result.nextLevels)<<",\"nextDealer\":"<<state.result.nextDealer
            <<",\"kittyPoints\":"<<state.kittyPoints;
    }
    o<<",\"tricks\":[";
    for(const auto& row:state.tricks) {
        if(row.start) o<<',';
        o<<"{\"leader\":"<<row.leader<<",\"winner\":"<<row.winner<<",\"points\":"<<row.points
         <<",\"score\":"<<row.score<<",\"start\":"<<row.start<<",\"size\":"<<row.size<<'}';
    }
    o<<"],\"assessment\":";
    const auto& a=state.assessment;
    if(a.options.empty()) o<<"null";
    else {
        o<<"{\"samples\":"<<a.samples<<",\"forced\":"<<a.forced<<",\"score\":"<<a.score
         <<",\"stderr\":"<<a.standardError<<",\"options\":[";
        for(auto& opt:a.options) {
            if(&opt!=&a.options.front()) o<<',';
            o<<"{\"cards\":";
            array(o,opt.cards)<<",\"success\":"<<opt.success<<",\"ai\":"<<opt.ai<<'}';
        }
        o<<"]}";
    }
    o<<"}\n";
}

Policy policyFromFile(const char* path) {
    Policy p;
    std::ifstream in(path);
    require(bool(in>>p.samples) && p.samples>=0 && p.samples<=128,"无法读取出牌模型。");
    for(double& w:p.w) require(bool(in>>w) && std::isfinite(w) && std::abs(w)<=10,"模型参数无效。");
    if(p.samples) require(bool(in>>p.depth) && p.depth>=2 && p.depth<=maxDepth,"模型推演配置无效。");
    return p;
}
} // namespace du::manual

#ifndef DU_MANUAL_TEST
int main(int argc,char** argv) {
    using namespace du::manual;
    try {
        require(argc==2,"缺少模型路径。");
        std::string line;
        std::getline(std::cin,line);
        std::istringstream in(line);
        const auto game=Reader{in}.read();
        write(std::cout,analyze(policyFromFile(argv[1]),game));
    } catch(const Error& e) {
        std::cout<<"{\"error\":\""<<e.message<<"\",\"index\":"<<e.index<<"}\n";
    } catch(const std::invalid_argument&) {
        std::cout<<"{\"error\":\"无法按当前牌张和缺门情况推演，请核对记录。\",\"index\":-1}\n";
    } catch(const std::exception&) {
        std::cout<<"{\"error\":\"分析失败，请检查模型和输入文件。\",\"index\":-1}\n";
    }
}
#endif
