#include "deal.h"
#include <cassert>
#include <iostream>

using namespace du;
namespace {
using Seats=std::array<Policy,4>;
using Levels=std::array<int,2>;

Cards sorted(Cards cards) {
    std::sort(cards.begin(),cards.end());
    return cards;
}
void conservation(const Hands& hands, const Cards& kitty) {
    int counts[54]={};
    int all=points(kitty);
    for(int c:kitty) ++counts[c];
    for(auto& h:hands) {
        for(int c:h) ++counts[c];
        all+=points(h);
    }
    for(int n:counts) assert(n==2);
    assert(all==200);
}
bool hasLevel(const Cards& hand, int level) {
    for(int c:hand) if(rank(c)==level) return true;
    return false;
}

struct Cases {
    bool switchDealer=false, redeal=false, partner=false;
    bool tie=false, laterStronger=false, self=false, multi=false;
    bool raise=false, buryExposed=false, allyCounter=false, allySteal=false;
};

void check(uint64_t seed, int dealer, Levels levels, const Seats& ps, Cases& cases) {
    DealLog log;
    Deal d=deal(seed,dealer,levels,ps,&log);
    Deal repeat=deal(seed,dealer,levels,ps);
    assert(repeat.hands==d.hands && repeat.kitty==d.kitty && repeat.exposed==d.exposed);
    assert(repeat.trump==d.trump && repeat.dealer==d.dealer && repeat.owner==d.owner);
    Hands h=log.initial;
    Cards bottom=log.bottom;
    assert(bottom.size()==8);
    for(auto& hand:h) assert(hand.size()==25);
    conservation(h,bottom);
    int level=dealer==-1 ? 3 : levels[dealer&1];
    int strength=0, trump=-1, owner=-1, last=-1, face=-1;
    int winner=-1, won=0, received=0, pickups=0;
    bool taking=false, expectedTake=false;
    int shown[4][54]{};
    bool competing[4]{};
    for(auto& e:log.events) {
        int s=e.seat;
        assert(e.received>=received && e.received<=100);
        received=e.received;
        if(e.type=="redeal") {
            assert(!strength && !received);
            if(dealer!=-1) {
                assert(s==(dealer+1)%4);
                dealer=s;
                level=levels[s&1];
                cases.redeal=true;
            } else assert(s==-1);
            assert(level==e.level);
            continue;
        }
        assert(s>=0 && s<4);
        if(taking) assert(e.type=="bury");
        if(expectedTake) assert(e.type=="take");
        if(won) assert(e.type=="bid" || e.type=="steal");
        if(e.type=="switch") {
            assert(received==100 && !strength && dealer!=-1);
            assert(!hasLevel(h[dealer],level) && !hasLevel(h[dealer^2],level));
            dealer=(dealer+1)%4;
            level=levels[dealer&1];
            assert(s==dealer);
            cases.switchDealer=true;
        } else if(e.type=="take") {
            assert(received==100 && strength && !won && e.cards==bottom);
            if(!pickups) {
                owner=(last%2==dealer%2) ? dealer : last;
                if(last==(dealer^2)) cases.allyCounter=true;
            } else assert(expectedTake);
            assert(s==owner && h[s].size()==25);
            h[s].insert(h[s].end(),bottom.begin(),bottom.end());
            bottom.clear();
            taking=true;
            expectedTake=false;
            ++pickups;
        } else if(e.type=="bury") {
            assert(taking && s==owner && h[s].size()==33 && e.cards.size()==8);
            for(int c:e.cards) {
                auto pos=std::find(h[s].begin(),h[s].end(),c);
                assert(pos!=h[s].end());
                h[s].erase(pos);
                if(shown[s][c]) cases.buryExposed=true;
            }
            bottom=e.cards;
            taking=false;
        } else {
            assert(!e.cards.empty() && e.cards.size()<=2);
            int c=e.cards[0], copies=int(e.cards.size());
            assert(copies==1 || c==e.cards[1]);
            int n=(received+3-(s+4-log.first)%4)/4;
            assert(std::count(h[s].begin(),h[s].begin()+n,c)>=copies);
            assert((rank(c)==level) || (c>=52 && strength && copies==2));
            int power=c>=52 ? c-49 : copies;
            assert(power>strength);
            shown[s][c]=std::max(shown[s][c],copies);
            if(e.type=="bid") {
                assert(received==100 && pickups && !competing[s]);
                competing[s]=true;
                if(power==won) cases.tie=true;
                if(power>won) {
                    if(won) cases.laterStronger=true;
                    winner=s;
                    won=power;
                }
                assert(e.trump==trump && e.level==level);
                continue;
            }
            if(e.type=="steal") {
                assert(winner==s && power==won && pickups && received==100);
                if(s==owner) cases.self=true;
                if(s==(dealer^2)) cases.allySteal=true;
                owner=s;
                won=0;
                winner=-1;
                expectedTake=true;
                for(bool& used:competing) used=false;
            } else {
                assert(!pickups);
                if(!strength) {
                    assert(e.type=="show" && c<52);
                    if(dealer==-1) dealer=s;
                    if(dealer!=s) {
                        assert(s==(dealer^2) && received==100 && !hasLevel(h[dealer],level));
                        cases.partner=true;
                    }
                } else if(e.type=="raise") {
                    assert(strength==1 && s==last && c==face);
                    cases.raise=true;
                } else assert(e.type=="counter" && face!=c);
            }
            strength=power;
            trump=c>=52 ? -1 : suit(c);
            last=s;
            face=c;
        }
        assert(e.trump==trump && e.level==level);
        conservation(h,bottom);
    }
    if(pickups>=3) cases.multi=true;
    assert(pickups>=1 && pickups<=4 && !won && !taking && !expectedTake);
    assert(level==d.level && dealer==d.dealer && owner==d.owner && trump==d.trump);
    assert(bottom==d.kitty);
    for(int s=0;s<4;++s) {
        assert(sorted(h[s])==sorted(d.hands[s]) && h[s].size()==25);
        for(int c:d.exposed[s]) --shown[s][c];
        for(int n:shown[s]) assert(n==0);
    }
}
} // namespace

int main() {
    Seats ps{};
    Cases cases;
    for(int i=0;i<10000;++i) {
        for(int s=0;s<4;++s) ps[s].random=((i/5)>>s)&1;
        int dealer=i%5-1;
        check(i,dealer,dealer==-1 ? Levels{3,3} : Levels{i%12+3,(i/12)%12+3},ps,cases);
    }
    assert(cases.switchDealer && cases.partner && cases.allyCounter && cases.allySteal);
    assert(cases.raise && cases.self && cases.buryExposed && cases.multi);
    assert(cases.tie && cases.laterStronger);
    // This deck leaves seats 0/2 without a 7 and 1/3 without a 9. The
    // redeal must retain the new dealer and restart using the new level.
    Cases retry;
    check(18376,0,{7,9},Seats{},retry);
    assert(retry.redeal);
    std::cout<<"deal tests passed (10,000 mixed hands)\n";
}
