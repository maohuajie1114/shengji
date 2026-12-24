#include "simulate.h"

namespace du {
namespace {
double utility(const Public& pub, int actor, int score) {
    auto result=settle(pub.levels,pub.dealer,score);
    int us=actor&1;
    int gain=result.nextLevels[us]-pub.levels[us]
            -result.nextLevels[us^1]+pub.levels[us^1];
    double terminal=result.winner<0 ? 0. : result.winner==us ? 5.25 : -5.25;
    double bank=result.winner<0 ? ((result.nextDealer&1)==us?.25:-.25) : 0.;
    double margin=(score-80)*.005*(((actor^pub.dealer)&1)?1.:-1.);
    return terminal+gain+bank+margin;
}
} // namespace

std::vector<double> rollout(const Policy& pol,const Rules& r,const Public& pub,const Trick& trick,
                            int seat,const Cards& hand,const Cards& knownKitty,
                            const std::vector<Cards>& moves) {
    if(pol.samples<=0 || moves.empty()) return {};
    simulation::Belief<maxDepth> belief;
    if(!belief.build(r,pub,trick,seat,hand,knownKitty)) return {};
    Rng rng(belief.key);
    Policy base=pol;
    base.samples=0;
    std::vector<double> values(moves.size());
    Hands hands;
    hands[seat]=hand;
    Cards kitty=knownKitty;
    // Common random numbers: every action faces the same hypothetical
    // positions. All simulated choices are restricted to that seat's view.
    for(int j=0;j<pol.samples;++j) {
        belief.sample(rng,hands,kitty);
        Rng future(rng.next());
        for(size_t i=0;i<moves.size();++i) {
            int score=simulation::simulateScore(base,r,pub,trick,seat,hands,kitty,moves[i],future);
            values[i]+=utility(pub,seat,score);
        }
    }
    for(double& value:values) value/=pol.samples;
    return values;
}
} // namespace du
