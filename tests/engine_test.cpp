#include "engine.h"
#include <cassert>
#include <charconv>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string_view>

using namespace du;
namespace {
void settlement() {
    // Start at 5 so none of the small increments crosses a checkpoint.
    struct Band { int score, amount; };
    Band bands[]={{-5,3},{0,3},{5,2},{35,2},{40,1},{75,1},{80,0},{115,0},
                  {120,1},{155,1},{160,2},{195,2},{200,3},{240,4},{280,5}};
    for(int dealer=0;dealer<4;++dealer) {
        for(auto b:bands) {
            auto r=settle({5,5},dealer,b.score);
            bool attack=b.score>=80;
            int side=(dealer+int(attack))%2;
            assert(r.score==b.score && r.advances==b.amount);
            assert(r.nextDealer==(dealer+(attack?1:2))%4);
            assert(r.nextLevels[side]==5+b.amount && r.nextLevels[side^1]==5);
            assert(r.winner==-1);
        }
    }
    struct Gate { int before, score, after; };
    Gate gates[]={{3,0,5},{4,0,5},{5,5,7},{9,5,10},{10,0,13},{12,0,13},
                  {13,75,14},{13,35,15},{14,40,15}};
    for(auto g:gates) {
        auto r=settle({3,g.before},3,g.score);
        assert(r.nextLevels[1]==g.after && r.advances==g.after-g.before);
        assert(r.winner==(g.after==15?1:-1));
    }
    // Same 80 points and 20 in the bottom. A pair earns an outright win.
    Rules rules(7,-1);
    auto one=settle({13,7},1,80+20*rules.multiplier({53}));
    auto two=settle({13,7},1,80+20*rules.multiplier({53,53}));
    assert(one.winner==-1 && one.nextLevels[0]==14);
    assert(two.winner==0 && two.nextLevels[0]==15);
    assert(settle({5,14},0,9999).advances==1);
    assert(settle({5,14},0,80).winner==-1);
}

void tiedTrumps() {
    for(int level=3;level<=14;++level) {
        Rules r(level,-1);
        Cards twos, levels;
        for(int suit=3;suit>=0;--suit) {
            twos.insert(twos.end(),2,card(suit,2));
            levels.insert(levels.end(),2,card(suit,level));
        }
        Hands h{twos,levels,Cards{52,52},Cards{53,53}};
        auto forced=r.resolve(twos,h,0);
        assert(forced.penalty==40 && forced.actual==Cards(2,card(0,2)));
        Cards first={card(0,2),card(0,2),card(0,level),card(0,level)};
        for(int s=1;s<=3;++s) {
            Cards also={card(s,2),card(s,2),card(s,level),card(s,level)};
            assert(r.legal(also,also,first));
            assert(!r.beats(first,first,also) && !r.beats(also,also,first));
        }
        // All 20 no-suit trumps together form one four-pair tractor and
        // three two-pair tractors. Duplicate ranks never extend a run.
        Cards all=twos;
        all.insert(all.end(),levels.begin(),levels.end());
        all.insert(all.end(),{52,52,53,53});
        auto groups=r.groups(all);
        assert(groups.size()==4 && groups[0].cards.size()==8);
        for(int i=1;i<4;++i) assert(groups[i].cards.size()==4);
        assert(r.multiplier(all)==16);
    }
}

void privateInformation() {
    Rules r(7,1);
    int nine=card(0,9), jack=card(0,11);
    Cards attempt{nine,nine,card(0,14)};
    Hands pair{attempt,Cards{card(0,3),card(0,4),card(0,5)},
               Cards{jack,jack,card(0,6)},Cards{card(0,8),card(0,10),card(0,12)}};
    Hands split=pair;
    std::swap(split[2][0],split[1][0]); // neither public history nor seat 0 changed
    Public pub{};
    pub.dealer=1; pub.levels={9,7}; pub.owner=3;
    for(int& n:pub.seen) n=2;
    for(auto& hand:pair) for(int c:hand) --pub.seen[c];
    for(int i=0;i<8;++i) --pub.seen[card(2,3+i)];
    Trick lead{0,0,{},{}};
    auto actions=r.leads(pair[0]);
    assert(actions==r.leads(split[0]));
    assert(std::find(actions.begin(),actions.end(),attempt)!=actions.end());
    bool submitted=false;
    for(int seed=0;seed<100;++seed) {
        Rng x(seed),y(seed);
        Policy p;
        p.random=seed>0;
        Choice a=choose(p,r,pub,lead,0,pair[0],{},x,true);
        Choice b=choose(p,r,pub,lead,0,split[0],{},y,true);
        assert(a.count==b.count && a.cards==b.cards && a.options.size()==b.options.size());
        assert(a.count==int(actions.size()) && a.options[0].cards==a.cards);
        for(size_t i=0;i<a.options.size();++i) {
            assert(a.options[i].cards==b.options[i].cards);
            assert(a.options[i].value==b.options[i].value);
        }
        submitted|=a.cards==attempt;
    }
    assert(submitted);
    // The sampler gets the same observable state in both deals. Its random
    // stream depends only on the seat's information, not the match seed.
    Policy search;
    search.samples=16;
    Rng seedA(17),seedB(792);
    Choice a=choose(search,r,pub,lead,0,pair[0],{},seedA,true);
    Choice b=choose(search,r,pub,lead,0,split[0],{},seedB,true);
    assert(a.searched && b.searched && a.cards==b.cards && a.options.size()==b.options.size());
    for(size_t i=0;i<a.options.size();++i) {
        assert(a.options[i].cards==b.options[i].cards);
        assert(a.options[i].value==b.options[i].value);
    }
    auto broken=r.resolve(attempt,pair,0), ok=r.resolve(attempt,split,0);
    assert(broken.penalty==10 && broken.actual==Cards(2,nine));
    assert(!ok.penalty && ok.actual==attempt);
    auto result=settle(pub.levels,pub.dealer,5-broken.penalty);
    assert(result.score==-5 && result.advances==3);
}

// Read just the numeric fields needed to independently replay an exported game.
// No game or policy seed is used during this pass.
struct Reader {
    std::string_view data;
    size_t i=0;
    void seek(std::string_view field) {
        i=data.find(field,i);
        assert(i!=std::string_view::npos);
        i+=field.size();
    }
    int integer(std::string_view field={}) {
        seek(field);
        int n;
        auto parsed=std::from_chars(data.data()+i,data.data()+data.size(),n);
        assert(parsed.ec==std::errc{});
        i=parsed.ptr-data.data();
        return n;
    }
    Cards cards(std::string_view field={}) {
        seek(field);
        seek("[");
        Cards a;
        while(data.at(i)!=']') {
            if(!a.empty()) { assert(data.at(i)==','); ++i; }
            a.push_back(integer());
        }
        ++i;
        return a;
    }
};

Settlement replayGame(Reader& f, Levels levels) {
    assert(f.cards("\"levels\":")==Cards(levels.begin(),levels.end()));
    int dealer=f.integer("\"dealer\":");
    int level=f.integer("\"level\":");
    assert(level==levels[dealer%2]);
    Rules r(level,f.integer("\"trump\":"));
    f.seek("\"hands\":[");
    Hands h;
    for(auto& hand:h) {
        hand=f.cards();
        assert(hand.size()==25);
    }
    Cards kitty=f.cards("\"kitty\":");
    assert(kitty.size()==8);
    int count[54]{};
    for(auto& hand:h) for(int c:hand) ++count[c];
    for(int c:kitty) ++count[c];
    for(int n:count) assert(n==2);
    f.seek("\"tricks\":[");
    int leader=dealer, captured=0, penalty=0, multiplier=0;
    while(!h[0].empty()) {
        assert(f.integer("\"leader\":")==leader);
        Cards led, best;
        int winner=leader, pot=0;
        for(int j=0;j<4;++j) {
            int seat=f.integer("\"seat\":");
            assert(seat==(leader+j)%4);
            int fine=f.integer("\"penalty\":");
            assert(f.integer("\"count\":")>0);
            Cards actual=f.cards("\"cards\":"), action=f.cards("\"attempt\":");
            f.seek("\"options\":[");
            assert(f.cards("\"cards\":")==action);
            assert(r.legal(h[seat],action,led));
            if(!j) {
                auto lead=r.resolve(action,h,seat);
                assert(lead.actual==actual && lead.penalty==fine);
                penalty+=(leader%2==dealer%2 ? fine : -fine);
                led=best=actual;
            } else {
                assert(!fine && actual==action);
                if(r.beats(led,best,actual)) { winner=seat; best=actual; }
            }
            pot+=points(actual);
            for(int c:actual) {
                auto pos=std::find(h[seat].begin(),h[seat].end(),c);
                assert(pos!=h[seat].end());
                h[seat].erase(pos);
            }
        }
        assert(f.integer("\"winner\":")==winner && f.integer("\"points\":")==pot);
        if(winner%2!=dealer%2) {
            captured+=pot;
            if(h[0].empty()) multiplier=r.multiplier(led);
        }
        assert(f.integer("\"score\":")==captured+penalty);
        leader=winner;
    }
    for(auto& hand:h) assert(hand.empty());
    int bonus=points(kitty)*multiplier;
    auto result=settle(levels,dealer,captured+penalty+bonus);
    assert(f.integer("\"score\":")==result.score && f.integer("\"captured\":")==captured);
    assert(f.integer("\"penalty\":")==penalty && f.integer("\"bonus\":")==bonus);
    assert(f.integer("\"multiplier\":")==multiplier);
    assert(f.integer("\"nextDealer\":")==result.nextDealer);
    assert(f.cards("\"nextLevels\":")==Cards(result.nextLevels.begin(),result.nextLevels.end()));
    return result;
}

void matches(uint64_t seed,const Seats& seats) {
    std::ostringstream a,b;
    auto matchA=match(seed,seats,&a,nullptr,true);
    auto fast=match(seed,seats);
    auto repeat=match(seed,seats,&b);
    assert(a.str()==b.str() && repeat.winner==matchA.winner);
    assert(fast.levels==matchA.levels && fast.winner==matchA.winner);
    assert(fast.stats.games==matchA.stats.games && fast.stats.moves==matchA.stats.moves);
    assert(fast.stats.failed==matchA.stats.failed && fast.stats.alternatives==matchA.stats.alternatives);
    assert(fast.winner>=0 && fast.winner<2 && fast.levels[fast.winner]==15);
    assert(fast.levels[fast.winner^1]<15);
    auto text=a.str();
    Reader f{text};
    Levels levels{3,3};
    for(int i=0;i<fast.stats.games;++i) {
        auto result=replayGame(f,levels);
        levels=result.nextLevels;
        assert(result.winner==(i+1==fast.stats.games ? fast.winner : -1));
    }
    assert(levels==fast.levels && f.integer("\"winner\":")==fast.winner);

    // Fork the first play of game two. Confirm the deal stays fixed, and the
    // clicked candidate becomes the submitted play even if its throw fails.
    Branch branch{1,0,0,1};
    std::ostringstream changed;
    auto fork=match(seed,seats,&changed,&branch,true);
    assert(branch.applied && fork.stats.games==2);
    auto game=changed.str();
    Reader original{text}, edited{game};
    Levels next=replayGame(original,{3,3}).nextLevels;
    original.seek("\"levels\":");
    edited.seek("\"levels\":");
    size_t begin=original.i, branchBegin=edited.i;
    original.seek("\"plays\":[");
    edited.seek("\"plays\":[");
    assert(original.data.substr(begin,original.i-begin)==edited.data.substr(branchBegin,edited.i-branchBegin));
    original.seek("\"options\":[");
    auto first=original.cards("\"cards\":");
    auto second=original.cards("\"cards\":");
    assert(first!=second && edited.cards("\"attempt\":")==second);
    Reader forkReader{game};
    assert(replayGame(forkReader,next).nextLevels==fork.levels);

    for(Branch bad:{Branch{0,0,0,99},Branch{0,55,0,1},Branch{513,0,0,1}}) {
        bool rejected=false;
        std::ostringstream output;
        try { match(seed,seats,&output,&bad); }
        catch(const std::runtime_error&) { rejected=true; }
        assert(rejected && !bad.applied);
    }
}
} // namespace

int main() {
    settlement();
    tiedTrumps();
    privateInformation();
    Seats seats{};
    matches(23,seats);
    seats[0].random=seats[2].random=true;
    matches(127,seats);
    seats[1].random=seats[3].random=true;
    matches(260,seats);
    seats={};
    seats[0].depth=seats[2].depth=maxDepth;
    seats[0].samples=seats[2].samples=8;
    matches(312,seats);
    std::cout<<"Engine passed (settlement, hidden cards, full replay, branching)\n";
}
