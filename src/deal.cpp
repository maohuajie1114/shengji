#include "deal.h"
#include "rules.h"
#include <limits>
#include <stdexcept>

namespace du {
namespace {
using Counts = std::array<int,54>;
using Order = std::array<int,4>;
using Policies = std::array<Policy,4>;

struct Bid {
    int seat = -1, face = -1, strength = 0;
    int copies() const { return strength == 1 ? 1 : 2; }
    int trump() const { return face >= 52 ? -1 : suit(face); }
    Cards cards() const { return Cards(copies(),face); }
};

// Separate the response clock from the distribution of cards, including after
// a redeal. A skipped window cannot shift later priorities.
Order priority(uint64_t seed, int window) {
    Order seats{0,1,2,3};
    Rng clock(mix(seed ^ 0x365c1e905a330cefULL ^ uint64_t(window)));
    clock.shuffle(seats);
    return seats;
}

// Only the bidder's hand and public information are available here.
Bid chooseBid(const Policy& p, int seat, const Counts& held, int n, int level,
              Bid standing, bool mandatory, bool afterBury, Rng& random) {
    Bid options[10]; // four single/pair choices plus the two joker pairs
    int size = 0;
    if (standing.strength < 2) {
        for(int s=0;s<4;++s) {
            int c=card(s,level);
            if(held[c] && !standing.strength) options[size++]={seat,c,1};
            if(held[c]==2) options[size++]={seat,c,2};
        }
    }
    if(standing.strength) {
        if(held[52]==2 && standing.strength<3) options[size++]={seat,52,3};
        if(held[53]==2 && standing.strength<4) options[size++]={seat,53,4};
    }
    if(!size) return {};
    if(p.random) {
        int i=random.pick(size+int(!mandatory));
        return i==size ? Bid{} : options[i];
    }

    auto& w=p.w;
    auto quality = [&](int s) {
        if(s<0) {
            int permanent=held[52]+held[53];
            for(int i=0;i<4;++i) permanent+=held[card(i,2)]+held[card(i,level)];
            return 0.24*n + 0.65*(permanent-0.19*n) + 3.0*w[27];
        }
        double value=0;
        for(int r=2;r<=14;++r) {
            int count=held[card(s,r)];
            value+=count + (count==2 ? 1.4 : 0.0);
        }
        return value;
    };
    Bid choice;
    double best=mandatory || !standing.strength ? -1e9 : 0;
    double current=standing.strength ? quality(standing.trump()) : 0;
    for(int i=0;i<size;++i) {
        Bid b=options[i];
        double value=quality(b.trump())-current;
        if(b.strength==2) value+=1.8+1.6*w[24];
        if(standing.strength) {
            bool friendly=((seat^standing.seat)&1)==0;
            // Prefer taking control from an opponent. With a partner already
            // in control, consider letting them trim a suit before rebidding.
            value+=friendly ? -2.5+3.4*w[25] : 5.5;
            if(standing.seat==seat) value-=afterBury ? 4.0 : -1.0;
            if(!afterBury) value-=2.0+4.0*w[26];
            else if(friendly && standing.seat!=seat) value+=2.8;
            if(b.strength>=3) value+=0.7*b.strength;
        }
        if(value>best) {
            best=value;
            choice=b;
        }
    }
    return choice;
}

struct Plan {
    double cost=std::numeric_limits<double>::infinity();
    uint64_t mask=0; // physical indices in a 33-card hand
    void consider(double loss, uint64_t drop) {
        if(loss<cost) { cost=loss; mask=drop; }
    }
};

// Minimise the cost of eight discards jointly. First solve each door for
// every removal count, then allocate the eight slots among doors. In particular
// a void bonus is awarded only if every card of the suit really leaves.
uint64_t burial(const Policy& p, const Cards& hand, Rules const& r, bool attack, Rng& random) {
    if(p.random) {
        uint64_t mask=0;
        for(int i=0;i<8;) {
            uint64_t bit=1ULL<<random.pick(33);
            if(!(mask&bit)) { mask|=bit; ++i; }
        }
        return mask;
    }
    auto& w=p.w;
    uint64_t bits[54]{};
    unsigned pairs[5]{};
    int length[5]{};
    for(int i=0;i<33;++i) {
        int c=hand[i], d=r.door(c);
        ++length[d];
        if(bits[c]) pairs[d]|=1u<<r.power(c);
        bits[c]|=1ULL<<i;
    }

    using Plans=std::array<Plan,9>;
    Plans total;
    total[0].cost=0;
    for(int d=0;d<5;++d) {
        if(!length[d]) continue;
        Plans local;
        local[0].cost=0;
        int upto=0;
        for(int c=0;c<54;++c) {
            if(!bits[c] || r.door(c)!=d) continue;
            uint64_t one=bits[c]&(~bits[c]+1);
            bool pair=bits[c]!=one;
            int v=r.power(c);
            bool linked=(((pairs[d]<<1)|(pairs[d]>>1))&(1u<<v))!=0;
            double high=d==4 ? 9.5+0.45*v : v==10 ? 10.0 : v==9 ? 3.0 : 0.0;
            double cost=1.0+0.25*v+high*std::max(0.4,1.0+0.3*w[31]);
            cost+=0.1*points(c)*((attack ? -1.5 : 6.0)-4.5*w[28]+(attack?3.:-3.)*w[62]);
            if(d!=4) cost+=0.4*w[63]*length[d];
            double breakCost=pair ? std::max(0.0,6.0+3.0*w[30])*(linked ? 2 : 1) : 0;
            for(int j=std::min(upto,7);j>=0;--j) {
                const Plan& from=local[j];
                local[j+1].consider(from.cost+cost+breakCost,from.mask|one);
                if(pair && j<=6) local[j+2].consider(from.cost+2*cost+breakCost,from.mask|bits[c]);
            }
            upto=std::min(8,upto+1+int(pair));
        }
        for(int j=8;j>0;--j) {
            for(int k=1;k<=std::min(j,upto);++k) {
                int left=length[d]-k;
                double bonus=d==4 ? 0 : left==0 ? 8.0 : left==1 ? 2.0 : 0.0;
                total[j].consider(total[j-k].cost+local[k].cost-bonus*(1+0.5*w[29]),
                                  total[j-k].mask|local[k].mask);
            }
        }
    }
    return total[8].mask;
}

struct Auction {
    Deal d{};
    DealLog* log;
    const Policies& policies;
    std::array<Rng,4> random;
    uint64_t seed;
    Bid standing;
    std::array<Counts,4> held{};
    int received=0;

    Auction(uint64_t key, int dealer, int level, const Policies& ps, DealLog* trace)
        :log(trace), policies(ps),
         random{Rng(mix(key+1)),Rng(mix(key+2)),Rng(mix(key+3)),Rng(mix(key+4))},
         seed(key) {
        d.dealer=dealer; d.level=level; d.trump=-1; d.owner=-1;
        for(auto& h:d.hands) h.reserve(33);
    }

    void event(const char* type, int seat, const Cards& cards={}) {
        if(log) log->events.push_back({type,seat,cards,d.trump,d.level,received});
    }

    void reveal(Bid b, const char* type) {
        if(b.strength<=standing.strength || held[b.seat][b.face]<b.copies() ||
           (b.face>=52 ? (!standing.strength || b.strength!=b.face-49)
                       : (rank(b.face)!=d.level || b.strength>2)))
            throw std::logic_error("invalid bid");
        Cards& shown=d.exposed[b.seat];
        int count=int(std::count(shown.begin(),shown.end(),b.face));
        for(;count<b.copies();++count) shown.push_back(b.face);
        if(log) event(type,b.seat,b.cards());
    }

    void accept(Bid b) {
        const char* type=!standing.strength ? "show" : b.face==standing.face ? "raise" : "counter";
        if(d.dealer==-1) d.dealer=b.seat;
        d.trump=b.trump();
        reveal(b,type);
        standing=b;
    }

    Bid decide(int s, bool required=false, bool afterBury=false) {
        return chooseBid(policies[s],s,held[s],int(d.hands[s].size()),d.level,
                         standing,required,afterBury,random[s]);
    }

    // A known dealer can wait until they have their full hand before choosing
    // a suit. Opening races and random agents may declare during the deal.
    bool respond(int window) {
        bool changed=false;
        for(int s:priority(seed,window)) {
            if(standing.strength==4) break;
            if(!standing.strength && d.dealer!=-1 &&
               (s!=d.dealer || (!policies[s].random && received<100))) continue;
            Bid b=decide(s);
            if(b.strength) { accept(b); changed=true; }
        }
        return changed;
    }

    bool forceShow() {
        for(int s:{d.dealer,d.dealer^2}) {
            Bid b=decide(s,true);
            if(b.strength) { accept(b); return true; }
        }
        return false;
    }

    bool distribute(std::array<int,2> levels) {
        std::array<int,108> deck;
        for(int i=0;i<108;++i) deck[i]=i/2;
        Rng cards(mix(seed^0x7461a4cec2044fdeULL));
        cards.shuffle(deck);
        int first=priority(seed,0)[0];
        if(log) log->first=first;
        bool allPassed=false;
        for(int i=0;i<100;++i) {
            int s=(first+i)%4;
            d.hands[s].push_back(deck[i]);
            ++held[s][deck[i]];
            ++received;
            if(standing.strength==4) continue;
            if(!standing.strength && d.dealer!=-1 && received<100 && !policies[d.dealer].random)
                continue;
            bool changed=respond(received);
            if(received==100 && standing.strength && !changed) allPassed=true;
        }
        if(!standing.strength) {
            if(d.dealer==-1) return false;
            if(!forceShow()) {
                d.dealer=(d.dealer+1)%4;
                d.level=levels[d.dealer&1];
                event("switch",d.dealer);
                if(!forceShow()) return false;
            }
        }
        // Any change grants every seat a fresh opportunity, including the
        // partner of the current bidder and the current bidder themselves.
        for(int round=101;!allPassed && standing.strength<4;++round)
            allPassed=!respond(round);
        d.kitty.assign(deck.begin()+100,deck.end());
        if(log) { log->initial=d.hands; log->bottom=d.kitty; }
        d.owner=((standing.seat^d.dealer)&1) ? standing.seat : d.dealer;
        return true;
    }

    void bury() {
        int s=d.owner;
        auto& hand=d.hands[s];
        event("take",s,d.kitty);
        hand.insert(hand.end(),d.kitty.begin(),d.kitty.end());
        d.kitty.clear();
        uint64_t mask=burial(policies[s],hand,Rules(d.level,d.trump),((s^d.dealer)&1)!=0,random[s]);
        held[s].fill(0);
        int n=0;
        for(int i=0;i<33;++i) {
            int c=hand[i];
            if(mask&(1ULL<<i)) d.kitty.push_back(c);
            else { hand[n++]=c; ++held[s][c]; }
        }
        if(n!=25) throw std::logic_error("invalid burial");
        hand.resize(25);
        event("bury",s,d.kitty);
    }

    bool contest(int round) {
        if(standing.strength==4) return false;
        // Simultaneous submissions: nobody sees a pending request. Strict >
        // keeps the earliest request on ties, regardless of the seat number.
        Bid bids[4], winner;
        for(int s=0;s<4;++s) bids[s]=decide(s,false,true);
        for(int s:priority(seed,200+round)) {
            Bid b=bids[s];
            if(!b.strength) continue;
            reveal(b,"bid");
            if(b.strength>winner.strength) winner=b;
        }
        if(!winner.strength) return false;
        standing=winner;
        d.owner=winner.seat;
        d.trump=winner.trump();
        if(log) event("steal",d.owner,winner.cards());
        return true;
    }
};
} // namespace

Deal deal(uint64_t seed, int dealer, std::array<int,2> levels, const Policies& policies,
          DealLog* log) {
    if(dealer < -1 || dealer>3 || levels[0]<3 || levels[0]>14 || levels[1]<3 || levels[1]>14)
        throw std::invalid_argument("bad seat or level");
    if(log) *log={};
    for(int attempt=0;;++attempt) {
        int level=dealer==-1 ? 3 : levels[dealer&1];
        Auction a(mix(seed+uint64_t(attempt)*0x9e3779b97f4a7c15ULL),dealer,level,policies,log);
        if(!a.distribute(levels)) {
            dealer=a.d.dealer;
            if(log) {
                log->events.resize(attempt);
                log->events.push_back({"redeal",dealer,{},-1,a.d.level,0});
            }
            continue;
        }
        a.bury();
        for(int round=0;a.contest(round);++round) a.bury();
        return std::move(a.d);
    }
}

Cards chooseBurial(const Policy& p,const Cards& hand33,const Rules& r,bool attack,Rng& rng) {
    if(hand33.size()!=33) throw std::invalid_argument("You need 33 cards before burying.");
    Counts n{};
    for(int c:hand33) if(c<0 || c>=54 || ++n[c]>2)
        throw std::invalid_argument("Invalid card in the hand before burial.");
    uint64_t mask=burial(p,hand33,r,attack,rng);
    Cards out;
    for(int i=0;i<33;++i) if(mask&(1ULL<<i)) out.push_back(hand33[i]);
    if(out.size()!=8) throw std::logic_error("invalid burial");
    return out;
}
} // namespace du
