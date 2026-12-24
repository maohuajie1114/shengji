#include "estimate.h"
#include "simulate.h"
#include <cassert>
#include <chrono>
#include <fstream>
#include <iostream>
#include <memory>
#include <stdexcept>

using namespace du;

namespace {
Policy reference() {
    Policy p;
    std::ifstream weights("models/champion.txt");
    assert(weights>>p.samples);
    for(double& w:p.w) assert(weights>>w);
    assert(weights>>p.depth);
    return p;
}

template<class Fn> void rejected(Fn fn) {
    try { fn(); } catch(const std::invalid_argument&) { return; }
    assert(false);
}

void check(const Estimate& e, Cards attempt, int samples) {
    assert(e.samples==samples && !e.options.empty());
    assert(e.options.size()<=5);
    std::sort(attempt.begin(),attempt.end());
    assert(e.options[0].cards==attempt);
    int ai=0;
    double best=0.;
    for(const auto& o:e.options) {
        assert(0<=o.success && o.success<=100);
        assert(std::abs(o.success*samples/100.-std::round(o.success*samples/100.)) < 1e-8);
        best=std::max(best,o.success);
        ai+=o.ai;
    }
    assert(ai==1);
    assert(std::abs(e.score-(100.-best+e.options[0].success))<1e-8);
    assert(e.standardError>=0 && e.standardError<=100./std::sqrt(samples-1.));
    if(e.forced) assert(e.options.size()==1 && e.score==100 && e.standardError==0);
}

void threshold(const Policy& p) {
    // The same two jokers either collect a 10-point bottom twice or four times.
    // All six other cards lack points and no one can beat the big jokers.
    Rules r(7,-1);
    Public pub{};
    pub.dealer=1; pub.owner=0; pub.levels={7,7}; pub.score=40;
    const Trick t{0,0,{},{}};
    const Cards hand{53,53}, kitty{3,3,1,1,2,2,4,4}, unseen{6,6,7,7,9,9};
    for(int& n:pub.seen) n=2;
    for(const auto& cards:{hand,kitty,unseen}) for(int c:cards) --pub.seen[c];
    auto s=estimate(p,r,pub,t,0,hand,kitty,{53},32);
    check(s,{53},32);
    assert(!s.forced && s.options.size()==2);
    assert(s.score==0 && !s.standardError);
    assert(s.options.front().success==0 && s.options.back().success==100);
    auto pair=estimate(p,r,pub,t,0,hand,kitty,hand,32);
    check(pair,hand,32);
    assert(pair.score==100 && pair.options.front().success==100);

    pub.dealer=0;
    auto defend=estimate(p,r,pub,t,0,hand,kitty,hand,32);
    assert(defend.score==100 && defend.options[0].success==100);
    pub.score=80;
    auto lost=estimate(p,r,pub,t,0,hand,kitty,hand,32);
    assert(lost.score==100 && lost.options[0].success==0);
    pub.owner=2;
    rejected([&] {estimate(p,r,pub,t,0,hand,kitty,hand);});
    pub.owner=0;
    rejected([&] {estimate(p,r,pub,t,0,hand,kitty,{52});});
    pub.voids[1][0]=true;
    rejected([&] {estimate(p,r,pub,t,0,hand,kitty,hand);});
}

void pairedError(const Policy& p) {
    // Save the unbeatable joker and the final trick is certain. Cash it
    // first and a defender holding both other trumps can ruff the ace.
    Rules r(7,-1);
    Public pub{};
    pub.dealer=1; pub.owner=0; pub.levels={7,7}; pub.score=40;
    const Trick t{0,0,{},{}};
    const Cards hand{53,12}, kitty{11,37,40,40,41,41,43,43}, unseen{52,0,1,2,4,6};
    for(int& n:pub.seen) n=2;
    for(const auto& cards:{hand,kitty,unseen}) for(int c:cards) --pub.seen[c];
    auto result=estimate(p,r,pub,t,0,hand,kitty,{53},192);
    check(result,{53},192);
    assert(result.options.size()==2 && result.options[1].success==100);
    const double rate=result.options[0].success/100.;
    assert(rate>0 && rate<1);
    assert(std::abs(result.standardError-100.*std::sqrt(rate*(1.-rate)/191.))<1e-9);
}

void sampled(const Policy& p) {
    const auto start=std::chrono::steady_clock::now();
    const auto d=deal(427,0,{7,11},{p,p,p,p});
    const Rules r(d.level,d.trump);
    Public pub{};
    pub.dealer=d.dealer; pub.owner=-1; pub.levels={7,11}; pub.shown=d.exposed;
    const Cards& h=d.hands[0];
    Trick t{0,0,{},{}};
    // Pick a three-card subset absent from the heuristic lead generator.
    Cards attempt;
    const auto moves=r.leads(h);
    for(int a:h) for(int b:h) for(int c:h) if(a<b && b<c) {
        Cards pick{a,b,c};
        if(r.legal(h,pick,{}) && std::find(moves.begin(),moves.end(),pick)==moves.end())
            attempt=pick;
    }
    assert(!attempt.empty());
    auto e=estimate(p,r,pub,t,0,h,{},attempt);
    check(e,attempt,192);
    assert(!e.forced && e.options.size()==5);
    std::cout<<"Opening estimate, 192 samples: "
             <<std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count()<<" s\n";

    // Changing the attempt doesn't change the sampled worlds or the AI's results.
    auto other=estimate(p,r,pub,t,0,h,{},e.options[1].cards);
    check(other,e.options[1].cards,192);
    assert(other.options.size()==4);
    for(size_t i=0;i<other.options.size();++i) {
        assert(other.options[i].cards==e.options[i+1].cards);
        assert(other.options[i].success==e.options[i+1].success);
    }

    // For a partial trick, leading players have fewer cards. Verify the
    // sampler's exact capacities, two-copy conservation and public voids.
    const int led=d.hands[3][0];
    t={3,3,{led},{led},points(led)};
    ++pub.seen[led];
    pub.voids[1][1]=pub.voids[3][2]=true;
    auto dist=std::make_unique<simulation::Belief<25>>();
    assert(dist->build(r,pub,t,0,h,{}));
    Hands world;
    world[0]=h;
    Cards bottom;
    Rng random(191);
    for(int i=0;i<100;++i) {
        dist->sample(random,world,bottom);
        assert(bottom.size()==8 && world[0]==h);
        int n[54]{};
        ++n[led];
        for(int s=0;s<4;++s) {
            assert(world[s].size()==(s==3?24u:25u));
            for(int c:world[s]) {
                assert(!pub.voids[s][r.door(c)]);
                ++n[c];
            }
        }
        for(int c:bottom) ++n[c];
        for(int count:n) assert(count==2);
    }
    auto choices=r.follows(h,t.led);
    auto follow=estimate(p,r,pub,t,0,h,{},choices.back(),12);
    check(follow,choices.back(),12);
    assert(follow.forced==(choices.size()==1));
}

void forced(const Policy& p) {
    const Rules r(9,2);
    Public pub{};
    pub.dealer=3; pub.owner=-1; pub.levels={7,9};
    Cards hand{2,15,16};
    Trick t{3,3,{8},{8},10};
    for(int& n:pub.seen) n=2;
    for(int c:hand) --pub.seen[c];
    for(int c=20;c<36;++c) --pub.seen[c];
    auto e=estimate(p,r,pub,t,0,hand,{},Cards{2},12);
    check(e,{2},12);
    assert(e.forced);
    rejected([&] {estimate(p,r,pub,t,0,hand,{},Cards{15});});
}

void burial(const Policy& p) {
    for(int dealer:{0,1}) {
        const auto d=deal(143+dealer,dealer,{7,9},{p,p,p,p});
        const Rules r(d.level,d.trump);
        Public pub{};
        pub.dealer=d.dealer; pub.owner=d.owner; pub.levels={7,9}; pub.shown=d.exposed;
        auto hand=d.hands[d.owner], kitty=d.kitty;
        auto same=estimateBurial(p,r,pub,hand,kitty,24);
        check(same,kitty,24);
        assert(same.options.size()==1 && !same.forced);
        for(int& c:hand) if(c!=kitty[0]) { std::swap(c,kitty[0]); break; }
        auto swap=estimateBurial(p,r,pub,hand,kitty,24);
        check(swap,kitty,24);
        assert(swap.options.size()==2 && !swap.forced);
        assert(swap.options[1].cards==same.options[0].cards);
        assert(swap.options[1].success==same.options[0].success);
        rejected([&]{estimateBurial(p,r,pub,hand,{});});
    }
}
} // namespace

int main() {
    const auto p=reference();
    threshold(p);
    pairedError(p);
    sampled(p);
    forced(p);
    burial(p);
    std::cout<<"Estimate passed (threshold, shared worlds, hidden cards, forced moves, burial)\n";
}
