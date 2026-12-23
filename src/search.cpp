#include "engine.h"

namespace du {
namespace {
// Four residual capacities (three other hands, then the kitty) determine
// which unseen physical card is next. Each complete allocation has weight
// equal to the product of its card weights, conditional on all known voids.
struct Belief {
    static constexpr int b=maxDepth+1;
    static constexpr int stride[] = {1,b,b*b,b*b*b};
    int actor, size = 0;
    int capacity[4]{};
    int face[3*maxDepth+8]{};
    double weight[3*maxDepth+8][4]{};
    double mass[b*b*b*9]; // only states within the actual capacities are used
    uint64_t key = 0;

    bool build(const Rules& r, const Public& p, const Trick& t, int seat,
               const Cards& hand, const Cards& known) {
        if (hand.empty() || hand.size()>maxDepth || (!known.empty() && (known.size()!=8 || seat!=p.owner)))
            return false;
        actor=seat;
        const int pos=(seat+4-t.leader)%4;
        int expected=0;
        for (int i=0;i<3;++i) {
            int s=(seat+i+1)%4;
            bool played=(s+4-t.leader)%4<pos;
            capacity[i]=int(hand.size())-(played?int(t.led.size()):0);
            if(capacity[i]<0) return false;
            expected+=capacity[i];
        }
        capacity[3]=known.empty()?8:0;
        expected+=capacity[3];
        int used[54]{}, shown[4][54]{};
        for(int c:hand) ++used[c];
        for(int c:known) ++used[c];
        for(int s=0;s<4;++s) for(int c:p.shown[s]) ++shown[s][c];
        key=mix(1+seat+4*(r.trump+1)+20*r.level);
        bool attackingOwner=((p.owner^p.dealer)&1)!=0;
        for(int c=0;c<54;++c) {
            int n=2-p.seen[c]-used[c];
            if(n<0 || n>2 || size+n>expected) return false;
            const int d=r.door(c);
            for(int copy=0;copy<n;++copy) {
                face[size]=c;
                key=mix(key+uint64_t(c+1));
                for(int i=0;i<3;++i) {
                    int s=(seat+i+1)%4;
                    // Revealed cards can subsequently be buried. Use evidence
                    // of exposure as a prior, never a hard ownership constraint.
                    int exposed=shown[s][c];
                    weight[size][i]=p.voids[s][d]?0.:exposed==2?16.:exposed?3.:1.;
                }
                // A soft prior for the unknown bottom. Keep every card
                // possible, including jokers, trump and revealed cards.
                weight[size][3]=d==4 ? (c>=52?.01:.07) : r.power(c)==10?.18:
                    points(c) ? (attackingOwner?3.:.5) : 1.;
                ++size;
            }
        }
        if(size!=expected) return false;
        mass[0]=1.;
        for(int k=0;k<=capacity[3];++k)
        for(int z=0;z<=capacity[2];++z)
        for(int y=0;y<=capacity[1];++y)
        for(int x=0;x<=capacity[0];++x) {
            int id=x+b*(y+b*(z+b*k));
            if(!id) continue;
            const double* w=weight[size-x-y-z-k];
            mass[id]=(x?w[0]*mass[id-1]:0.)+(y?w[1]*mass[id-stride[1]]:0.)+
                     (z?w[2]*mass[id-stride[2]]:0.)+(k?w[3]*mass[id-stride[3]]:0.);
        }
        return mass[index()]>0.;
    }
    int index() const {
        return capacity[0]+b*(capacity[1]+b*(capacity[2]+b*capacity[3]));
    }
    void sample(Rng& rng, Hands& hands, Cards& kitty) const {
        int id=index();
        int left[4];
        std::copy_n(capacity,4,left);
        for(int i=1;i<=3;++i) hands[(actor+i)%4].clear();
        if(capacity[3]) kitty.clear();
        for(int j=0;j<size;++j) {
            double ticket=rng.unit()*mass[id];
            int dest=-1;
            for(int i=0;i<4;++i) if(left[i]) {
                double w=weight[j][i]*mass[id-stride[i]];
                if(w<=0.) continue;
                dest=i;
                ticket-=w;
                if(ticket<0.) break;
            }
            --left[dest];
            id-=stride[dest];
            (dest==3?kitty:hands[(actor+dest+1)%4]).push_back(face[j]);
        }
    }
};

double simulate(const Policy& base, const Rules& r, Public pub, Trick t, int actor,
                Hands hands,const Cards& kitty,const Cards& first,Rng random) {
    const Cards hidden;
    int s=actor;
    bool initial=true;
    for(;;) {
        Cards play;
        if(initial) {
            play=first;
            initial=false;
        } else {
            play=choose(base,r,pub,t,s,hands[s],s==pub.owner?kitty:hidden,random,false).cards;
        }
        if(t.led.empty()) {
            Lead lead=r.resolve(play,hands,s);
            pub.score+=((s^pub.dealer)&1)?-lead.penalty:lead.penalty;
            play=std::move(lead.actual);
            t.led=t.best=play;
            t.winner=s;
        } else if(r.beats(t.led,t.best,play)) {
            t.best=play;
            t.winner=s;
        }
        int d=r.door(t.led.front());
        for(int c:play) {
            if(r.door(c)!=d) pub.voids[s][d]=true;
            t.pot+=points(c);
            ++pub.seen[c];
            auto& h=hands[s];
            h.erase(std::find(h.begin(),h.end(),c));
        }
        s=(s+1)%4;
        if(s!=t.leader) continue;
        ++pub.rounds[d];
        bool done=hands[0].empty();
        if((t.winner^pub.dealer)&1) {
            pub.score+=t.pot;
            if(done) pub.score+=r.multiplier(t.led)*points(kitty);
        }
        if(done) break;
        s=t.winner;
        t.leader=s;
        t.led.clear();
        t.best.clear();
        t.pot=0;
    }
    auto result=settle(pub.levels,pub.dealer,pub.score);
    int us=actor&1;
    int gain=result.nextLevels[us]-pub.levels[us]
            -result.nextLevels[us^1]+pub.levels[us^1];
    double terminal=result.winner<0 ? 0. : result.winner==us ? 5.25 : -5.25;
    double bank=result.winner<0 ? ((result.nextDealer&1)==us?.25:-.25) : 0.;
    double margin=(pub.score-80)*.005*(((actor^pub.dealer)&1)?1.:-1.);
    return terminal+gain+bank+margin;
}
} // namespace

std::vector<double> rollout(const Policy& pol,const Rules& r,const Public& pub,const Trick& trick,
                            int seat,const Cards& hand,const Cards& knownKitty,
                            const std::vector<Cards>& moves) {
    if(pol.samples<=0 || moves.empty()) return {};
    Belief belief;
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
        for(size_t i=0;i<moves.size();++i)
            values[i]+=simulate(base,r,pub,trick,seat,hands,kitty,moves[i],future);
    }
    for(double& value:values) value/=pol.samples;
    return values;
}
} // namespace du
