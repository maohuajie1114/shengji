#include "engine.h"
#include <stdexcept>

namespace du {
namespace {
// A seat-local information set. Missing cards include the unknown kitty.
// The shape of a possible throw is evaluated before the referee adjudicates it.
struct View {
    const Rules& r;
    const Public& p;
    const Trick& t;
    const std::array<double,dimensions>& w;
    int seat, left, pos;
    int own[54]{}, length[5]{}, top[5]{-1,-1,-1,-1,-1}, topPair[5]{-1,-1,-1,-1,-1};
    int unseen[5]{}, unknown[54]{};
    int dead[54]{}, shownHigh[4]{-1,-1,-1,-1};
    bool attack;
    double end, urgency;
    View(const Rules& rules,const Public& pub,const Trick& trick,const Policy& pol,
         int s,const Cards& hand,const Cards& kitty)
       : r(rules),p(pub),t(trick),w(pol.w),seat(s),left(int(hand.size())),pos((s+4-t.leader)%4) {
        for(int c:hand) {++own[c]; ++length[r.door(c)];}
        for(int c:kitty) ++dead[c];
        for(int c=0;c<54;++c) {
            int d=r.door(c), n=unknown[c]=2-own[c]-p.seen[c]-dead[c];
            if(n>0) {
                unseen[d]+=n;
                top[d]=std::max(top[d],r.power(c));
                if(n==2) topPair[d]=std::max(topPair[d],r.power(c));
            }
        }
        for(int other=0;other<4;++other)
            for(int c:p.shown[other]) if(unknown[c]>0)
                shownHigh[other]=std::max(shownHigh[other],r.power(c));
        attack=((seat^p.dealer)&1)!=0;
        end=std::max(0.,(9.-left)/8.);
        int threshold=p.score<80?80:120+40*((p.score-80)/40);
        urgency=(p.levels[seat&1]>=13?1.:0.)+(threshold-p.score<=t.pot+10?.5:0.);
        if(!kitty.empty() && points(kitty)>0) urgency+=end;
    }
    double strength(int c) const {
        return r.power(c)/(r.door(c)!=4?10.:(r.trump==-1?3.:16.));
    }
    bool canBreak(const Group& g,int d) const {
        if(g.cards.size()==1) return top[d]>g.high;
        if(topPair[d]<=g.high) return false;
        if(g.cards.size()==2) return true;
        unsigned mask=0;
        for(int c=0;c<54;c++) if(r.door(c)==d && unknown[c]==2) mask|=1u<<r.power(c);
        for(int i=1;i<int(g.cards.size()/2);++i) mask&=mask<<1;
        return (mask>>(g.high+1))!=0;
    }
    // An extra copy held in hand makes the opposing pair impossible. Ties
    // stay with the incumbent. Voids are inferred exclusively from public plays.
    double lead(const Cards& a) const {
        int c=a[0], d=r.door(c), n=int(a.size());
        bool tr=d==4, pair=n==2 && a[0]==a[1];
        bool split=n==1 && own[c]==2;
        bool secure=r.power(c)>=(pair?topPair[d]:top[d]);
        bool throwing=false, tractor=false;
        double high=strength(c);
        if(n>1 && !pair) {
            auto groups=r.groups(a);
            throwing=groups.size()>1;
            tractor=!throwing;
            secure=true;
            for(auto& g:groups) {
                if(canBreak(g,d)) secure=false;
                for(int x:g.cards) high=std::max(high,strength(x));
                if(g.cards.size()==1 && own[g.cards[0]]==2) split=true;
            }
            if(throwing && !secure) return -30.-n; // risky throws still legal
        }
        double exposed = tr ? 0. : double(p.voids[(seat+1)%4][d])+p.voids[(seat+3)%4][d];
        double shortfall=tr?0.:std::max(0.,(3.*n-unseen[d])/(3.*n));
        double risk=std::min(1.,exposed+.16*p.rounds[d]+shortfall);
        const double price=points(a)/10.;
        double v=0;
        if(secure) v+=4.1+1.3*w[0];
        if(pair) v+=1.8+1.2*w[1]+high*(1.+w[2]);
        if(tractor) v+=3.9+1.45*w[3]+.45*n;
        if(throwing) v+=1.8+.5*n+1.3*w[4];
        if(tr) {
            v+=(-1.1+1.4*w[5]) + (length[4]/double(left)-.38)*(5.+2.*w[6]);
            v+=((seat^p.dealer)&1 ? -1. : 1.)*(.6+w[7]);
            v-=high*(1.2+w[8])*(1.-end);
            if(unseen[4]==0 && n!=left) v-=4.;
        } else {
            v-=risk*(2.7+1.2*w[9]);
            if(length[d]==n) v+=.6+.9*w[10];
            v+=high*(1.+1.4*w[11]);
        }
        if(split) v-=3.+w[12];
        v-=price*(secure?risk:1.)*(1.2+.6*w[13]);
        if(n==left) v+=6.+urgency;
        if(left>n && secure && tr) v-=end*(2.8+1.8*w[14]+urgency);
        // Interactions learned in the second curriculum. No hidden hand is sampled.
        if(!tr) {
            v+=w[32]*p.voids[seat^2][d] + w[33]*exposed;
            v+=w[34]*(p.rounds[d]==0)*high + w[35]*length[d]/6.;
            v+=w[36]*secure*(1-risk) + w[37]*price*secure;
        } else {
            v+=w[38]*secure + w[39]*(unseen[4]/double(3*left));
            v+=w[40]*(pair||tractor) + w[41]*(high<.5 && !secure);
            bool shownOver=std::max(shownHigh[(seat+1)%4],shownHigh[(seat+3)%4])>r.power(c);
            v+=w[42]*shownOver;
        }
        v+=w[43]*end*(pair||tractor);
        return v;
    }
    double follow(const Cards& a) const {
        const int d=r.door(t.led.front());
        const bool mate=t.winner==(seat+2)%4;
        bool beats=r.beats(t.led,t.best,a);
        bool us=mate || beats;
        const int n=int(a.size());
        int tr=0, split=0, clears=0;
        double cost=0, peak=0;
        int used[5]{};
        for(int i=0;i<n;++i) {
            int c=a[i], suitId=r.door(c);
            tr+=suitId==4;
            if(++used[suitId]==length[suitId] && suitId!=4 && suitId!=d) ++clears;
            if(own[c]==2 && (!i||a[i-1]!=c) && (i+1==n||a[i+1]!=c)) ++split;
            double power=strength(c);
            cost+=power+(power>.99?.42:0.);
            peak=std::max(peak,power);
        }
        bool last=pos==3;
        bool cut=d!=4 && tr==n;
        bool protectedWin=last;
        if(us && !last) {
            const Cards& best=beats?a:t.best;
            int b=r.door(best.front());
            bool boss=n==1?r.power(best[0])>=top[b]:
                      n==2&&best[0]==best[1]&&r.power(best[0])>=topPair[b];
            protectedWin=boss && (b==4 || !p.voids[(seat+1)%4][d]);
        }
        const double stake=t.pot/10., gift=points(a)/10.;
        double v=-cost*(1.+.36*w[15]) - split*(1.5+.65*w[16]);
        v+=clears*(.65+.55*w[17]);
        if(d!=4) v-=tr*(1.65+.72*w[18]);
        if(beats && !mate) {
            v+=2.5+.95*w[19]+stake*(1.25+.53*w[20])+end*(1.7+urgency);
            if(!last) v+=peak*(.8+.8*w[21]);
            if(cut && t.pot==0) v-=.65;
            if(protectedWin) v+=.8;
        } else if(beats && mate) {
            v-=last?1.5:.3;
        }
        if(us) v+=gift*(protectedWin ? 3.2 : .55+.75*w[22]);
        else v-=gift*(last||pos==2 ? 3.2 : 1.25+.7*w[23]);
        // Position changes whether a partner can still win. Distinguish
        // feeding a secure trick from exposing points to a later ruff.
        if(us) {
            v+=gift*(w[44]*last + w[45]*(!last && mate) +
                     w[46]*(!last && !mate) + w[47]*(!last && protectedWin));
        } else {
            v+=gift*(w[48]*(pos==1) + w[49]*(pos==2));
        }
        if(beats) {
            v+=w[50]*mate + w[51]*last + w[52]*cut + w[53]*(d==4);
            v+=w[54]*(stake==0) + w[55]*end + w[56]*(pos==1 && protectedWin);
            v+=w[57]*(pos==2 && !protectedWin)*peak;
        }
        if(!last && p.voids[(seat+1)%4][d]) v+=w[58]*gift;
        v+=w[59]*end*tr + w[60]*end*split + w[61]*(attack?1:-1)*tr;
        return v;
    }
};
} // namespace

Choice choose(const Policy& pol,const Rules& r,const Public& pub,const Trick& trick,
              int seat,const Cards& hand,const Cards& knownKitty,Rng& random,bool explain) {
    bool lead=trick.led.empty();
    auto moves=lead?r.leads(hand):r.follows(hand,trick.led);
    const int n=int(moves.size());
    if(!n) throw std::runtime_error("no legal candidates");
    if(n==1 && !explain) return {std::move(moves[0]),1,{}};
    View view(r,pub,trick,pol,seat,hand,knownKitty);
    std::vector<double> values;
    if(pol.samples>0 && n>1 && int(hand.size())<=pol.depth)
        values=rollout(pol,r,pub,trick,seat,hand,knownKitty,moves);
    const int sampled=pol.random && n>1 ? random.pick(n) : 0;
    int best=sampled;
    double high=-1e9;
    std::vector<Option> options;
    for(int i=0;i<n;++i) {
        if(pol.random && !explain) break;
        const Cards& a=moves[i];
        double v=pol.random?double(i==sampled):lead?view.lead(a):view.follow(a);
        if(!values.empty()) v=.075*std::clamp(v,-6.,6.)+10.*values[i];
        if(v>high) {high=v;best=i;}
        if(explain) {
            auto it=std::find_if(options.begin(),options.end(),[v](auto& o){return o.value<v;});
            if(it!=options.end() || options.size()<4) {
                options.insert(it,{a,v});
                if(options.size()>4) options.pop_back();
            }
        }
    }
    return {std::move(moves[best]),n,std::move(options),!values.empty()};
}
} // namespace du
