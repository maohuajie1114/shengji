#include "estimate.h"
#include "simulate.h"
#include <iterator>
#include <memory>
#include <stdexcept>

namespace du {
namespace {
using Belief = simulation::Belief<25>;

// A full-hand distribution occupies ~1.3 MB. Keep it off the Windows stack.
// Its mass table sums every weighted assignment satisfying the remaining seat
// capacities and public voids, even when only one assignment is possible.
std::unique_ptr<Belief> prepare(const Rules& r,const Public& pub,const Trick& t,
                                int seat,const Cards& hand,const Cards& known,int samples) {
    if(samples<2 || samples>4096) throw std::invalid_argument("Sample count out of range.");
    if(seat<0 || seat>3 || pub.dealer<0 || pub.dealer>3 || pub.owner< -1 || pub.owner>3 ||
       t.leader<0 || t.leader>3 || t.winner<0 || t.winner>3 ||
       (seat==t.leader)!=t.led.empty() || t.best.size()!=t.led.size() || t.led.size()>hand.size())
        throw std::invalid_argument("Missing seat or trick information.");
    auto verify=[](const Cards& cards) {
        for(int c:cards) if(c<0 || c>=54) throw std::invalid_argument("Invalid card ID.");
    };
    verify(hand);
    verify(known);
    verify(t.led);
    verify(t.best);
    for(auto& shown:pub.shown) verify(shown);
    for(int n:pub.seen) if(n<0 || n>2)
        throw std::invalid_argument("At most two copies of each card can be played.");
    for(int c:hand) if(pub.voids[seat][r.door(c)])
        throw std::invalid_argument("The hand conflicts with a previously recorded void.");
    auto distribution=std::make_unique<Belief>();
    if(!distribution->build(r,pub,t,seat,hand,known))
        throw std::invalid_argument("The known cards and voids do not allow a valid deal.");
    return distribution;
}

Cards sorted(Cards cards) {
    std::sort(cards.begin(),cards.end());
    return cards;
}

template<class Play>
void evaluate(Estimate& result,const Belief& distribution,Hands& hands,Cards& kitty,
              bool attacking,Play run) {
    // Independent of both the recorded choice and the candidate selection RNG.
    Rng rng(mix(distribution.key ^ 0x76cfa47c12f69b51ULL));
    std::vector<int> wins(result.options.size()), disagreements(result.options.size());
    for(int n=0;n<result.samples;++n) {
        distribution.sample(rng,hands,kitty);
        Rng future(rng.next());
        bool original=false;
        for(size_t j=0;j<wins.size();++j) {
            const bool success=(run(j,future)>=80)==attacking;
            if(j==0) original=success;
            wins[j]+=success;
            disagreements[j]+=success!=original;
        }
    }
    const double n=result.samples;
    for(size_t j=0;j<wins.size();++j) result.options[j].success=100.*wins[j]/n;
    size_t best=std::max_element(wins.begin(),wins.end())-wins.begin();
    const double diff=wins[best]-wins[0];
    result.score=100.-100.*diff/n;
    // Paired D = outcome(best) - outcome(recorded). D^2 is exactly the
    // disagreement indicator. Error describes simulation noise, not calibration.
    result.standardError=100.*std::sqrt(std::max(0.,disagreements[best]-diff*diff/n)/(n*(n-1.)));
}
} // namespace

Estimate estimate(const Policy& policy,const Rules& r,const Public& pub,const Trick& t,int seat,
                  const Cards& hand,const Cards& knownKitty,const Cards& attempt,int samples) {
    auto belief=prepare(r,pub,t,seat,hand,knownKitty,samples);
    if(!r.legal(hand,attempt,t.led)) throw std::invalid_argument("The play to evaluate is illegal for this trick.");
    Rng aiRng(belief->key);
    const auto ai=choose(policy,r,pub,t,seat,hand,knownKitty,aiRng,true);
    Estimate result{samples,false,0.,0.,{}};
    const Cards submitted=sorted(attempt);
    result.options.push_back({submitted,0.,submitted==ai.cards});
    // Never drop an off-shortlist legal move. A failed throw is judged in
    // each sampled world, with its own penalty and enforced play.
    for(const auto& o:ai.options)
        if(o.cards!=submitted) result.options.push_back({o.cards,0.,o.cards==ai.cards});
    // Candidate caps are >=32 and cannot turn a non-singleton into a singleton.
    // Compare to the full count before taking the top four, and also include
    // any off-list submission in this check.
    result.forced=ai.count==1 && result.options.size()==1;
    if(t.led.empty()) result.forced=hand.size()==1;

    Policy base=policy;
    base.samples=0;
    Hands hands;
    hands[seat]=hand;
    Cards kitty=knownKitty;
    Public visible=pub;
    // If the recorder has omitted their own bottom, no hypothetical card
    // becomes visible to that seat when choosing subsequent moves.
    if(seat==pub.owner && knownKitty.empty()) visible.owner=-1;
    evaluate(result,*belief,hands,kitty,((seat^pub.dealer)&1)!=0,[&](size_t j,Rng future) {
        return simulation::simulateScore(base,r,visible,t,seat,hands,kitty,result.options[j].cards,future);
    });
    return result;
}

Estimate estimateBurial(const Policy& policy,const Rules& r,const Public& pub,
                        const Cards& hand,const Cards& kitty,int samples) {
    if(pub.owner<0 || pub.owner>3 || hand.size()!=25 || kitty.size()!=8)
        throw std::invalid_argument("Burial evaluation requires the final owner, 25 cards in hand and 8 known kitty cards.");
    const int seat=pub.owner;
    const bool attacking=((seat^pub.dealer)&1)!=0;
    // Nobody has played yet. Use the owner as the observer when sampling,
    // then the actual dealer as the first player in every simulated game.
    const Trick start{pub.dealer,pub.dealer,{},{}};
    auto belief=prepare(r,pub,{seat,seat,{},{}},seat,hand,kitty,samples);
    Cards all=hand;
    all.insert(all.end(),kitty.begin(),kitty.end());
    std::sort(all.begin(),all.end());
    Rng aiRng(belief->key);
    Cards ai=sorted(chooseBurial(policy,all,r,attacking,aiRng));
    Cards actual=sorted(kitty);
    Estimate result{samples,false,0.,0.,{{actual,0.,actual==ai}}};
    if(actual!=ai) result.options.push_back({ai,0.,true});
    std::vector<Cards> retained(result.options.size());
    for(size_t j=0;j<retained.size();++j) {
        const Cards& drop=result.options[j].cards;
        std::set_difference(all.begin(),all.end(),drop.begin(),drop.end(),
                            std::back_inserter(retained[j]));
    }
    Policy base=policy;
    base.samples=0;
    Hands hands;
    Cards known=kitty;
    evaluate(result,*belief,hands,known,attacking,[&](size_t j,Rng future) {
        hands[seat]=retained[j];
        return simulation::simulateScore(base,r,pub,start,pub.dealer,hands,result.options[j].cards,{},future);
    });
    return result;
}
} // namespace du
