#include "engine.h"
#include <ostream>
#include <stdexcept>

namespace du {
namespace {
void ensure(bool ok, const char* message) {
    if (!ok) throw std::runtime_error(message);
}

template <typename T>
std::ostream& sequence(std::ostream& out, const T& cards) {
    out << '[';
    bool first=true;
    for (auto& c:cards) {
        if(!first) out << ',';
        first=false;
        out << c;
    }
    return out << ']';
}
void hands(std::ostream& out, const Hands& all) {
    out << '[';
    for(int s=0;s<4;++s) {
        if(s) out << ',';
        sequence(out,all[s]);
    }
    out << ']';
}
void writeDeal(std::ostream& out, Levels levels, const Deal& d, const DealLog& log) {
    sequence(out << "{\"levels\":",levels);
    out << ",\"start\":" << log.first << ",\"dealer\":" << d.dealer << ",\"level\":" << d.level
        << ",\"trump\":" << d.trump << ",\"owner\":" << d.owner;
    hands(out << ",\"hands\":", d.hands);
    sequence(out << ",\"kitty\":",d.kitty);
    hands(out << ",\"initial\":", log.initial);
    sequence(out << ",\"bottom\":",log.bottom);
    out << ",\"events\":[";
    bool first=true;
    for (auto& ev:log.events) {
        if(!first) out << ',';
        first=false;
        out << "{\"type\":\"" << ev.type << "\",\"seat\":" << ev.seat;
        sequence(out << ",\"cards\":",ev.cards);
        out << ",\"trump\":" << ev.trump << ",\"level\":" << ev.level
            << ",\"received\":" << ev.received << '}';
    }
    out << "],\"tricks\":[";
}
void writePlay(std::ostream& out, int seat, const Choice& move, const Cards& actual, int penalty) {
    out << "{\"seat\":" << seat << ",\"penalty\":" << penalty << ",\"count\":" << move.count;
    if(move.searched) out << ",\"searched\":true";
    sequence(out << ",\"cards\":", actual);
    sequence(out << ",\"attempt\":", move.cards);
    out << ",\"options\":[";
    bool first=true;
    for (auto& o:move.options) {
        if (!first) out << ',';
        first=false;
        sequence(out << "{\"cards\":",o.cards);
        if(o.manual) out << ",\"manual\":true";
        out << ",\"value\":" << o.value << '}';
    }
    out << "]}";
}
void auditDeck(const Deal& d, const Public& pub) {
    std::array<int,54> count{};
    for(auto& h:d.hands) for(int c:h) ++count.at(c);
    for(int c:d.kitty) ++count.at(c);
    for(int c=0;c<54;c++) ensure(count[c]+pub.seen[c]==2,"card conservation failed");
    ensure(d.kitty.size()==8,"wrong kitty size");
}
} // namespace

Settlement settle(Levels levels, int dealer, int score) {
    int side = (dealer & 1) ^ int(score>=80);
    int n = score<=0 ? 3 : score<40 ? 2 : score<80 ? 1 : (score-80)/40;
    int before = levels[side];
    for(int i=0; i<n; ++i) {
        int r = ++levels[side];
        if(r==5 || r==10 || r==13 || r==15) break;
    }
    return {levels,(dealer+(score>=80?1:2))%4,levels[side]==15?side:-1,
            score,levels[side]-before};
}

Settlement play(uint64_t seed, int dealer, Levels levels, const Seats& policies, Stats& stats,
                std::ostream* out, Branch* branch, bool audit) {
    DealLog log;
    Deal d = deal(seed,dealer,levels,policies,out?&log:nullptr);
    if(out) writeDeal(*out,levels,d,log);
    const Rules r(d.level,d.trump);
    Public pub{};
    pub.dealer=d.dealer;
    pub.levels=levels;
    pub.owner=d.owner;
    pub.shown=d.exposed;
    const Cards unknown;
    int leader=d.dealer, captured=0, penalty=0, total=points(d.kitty), multiplier=0;
    if(audit) auditDeck(d,pub);
    for(int t=0;!d.hands[0].empty();++t) {
        Trick trick{leader,leader,{},{}};
        if(out) *out << (t ? "," : "") << "{\"leader\":" << leader << ",\"plays\":[";
        for(int j=0;j<4;++j) {
            int s = (leader+j)%4;
            Cards& h = d.hands[s];
            Rng random(mix(seed^0xc72128dd26ca57a2ULL^uint64_t(4*t+s)));
            Choice move = choose(policies[s],r,pub,trick,s,h,s==d.owner?d.kitty:unknown,random,out!=nullptr);
            if(branch && branch->trick==t && branch->play==j) {
                if(!branch->custom.empty()) {
                    Cards pick=branch->custom;
                    std::sort(pick.begin(),pick.end());
                    ensure(j>0 || r.legal(h,pick,{}),"invalid lead");
                    ensure(!j || pick.size()==trick.led.size(),"wrong count");
                    ensure(r.legal(h,pick,trick.led),"invalid follow");
                    auto& opts=move.options;
                    opts.erase(std::remove_if(opts.begin(),opts.end(),
                        [&](const Option& o){return o.cards==pick;}),opts.end());
                    opts.insert(opts.begin(),{pick,0.,true});
                    if(opts.size()>4) opts.pop_back();
                } else {
                    ensure(branch->option>0 && branch->option<int(move.options.size()),"bad alternative");
                    std::rotate(move.options.begin(),move.options.begin()+branch->option,
                                move.options.begin()+branch->option+1);
                }
                move.cards=move.options[0].cards;
                branch->applied=true;
            }
            ensure(r.legal(h,move.cards,trick.led),"illegal action from policy");
            ++stats.moves;
            stats.alternatives+=move.count;
            Cards actual;
            int fine=0;
            if(j==0) {
                Lead lead = r.resolve(move.cards,d.hands,s);
                actual=std::move(lead.actual);
                fine=lead.penalty;
                if(move.cards.size()>1 && (move.cards.size()!=2 || move.cards[0]!=move.cards[1])
                   && r.groups(move.cards).size()>1) ++stats.attempts;
                if(fine) {
                    ++stats.failed;
                    penalty += ((s^d.dealer)&1) ? -fine : fine;
                    pub.score=captured+penalty;
                }
                trick.led=trick.best=actual;
            } else {
                actual=move.cards;
                if (r.beats(trick.led,trick.best,actual)) {
                    trick.best=actual;
                    trick.winner=s;
                }
            }
            if(out) {
                if(j) *out << ',';
                writePlay(*out,s,move,actual,fine);
            }
            int door=r.door(trick.led.front());
            for(int c:actual) {
                if(r.door(c)!=door) pub.voids[s][door]=true;
                trick.pot+=points(c);
                ++pub.seen[c];
                auto it=std::find(h.begin(),h.end(),c);
                ensure(it!=h.end(),"card missing");
                h.erase(it);
            }
            if(audit) auditDeck(d,pub);
        }
        ++pub.rounds[r.door(trick.led.front())];
        leader=trick.winner;
        total+=trick.pot;
        if((leader^d.dealer)&1) {
            captured+=trick.pot;
            if(d.hands[0].empty()) multiplier=r.multiplier(trick.led);
        }
        pub.score=captured+penalty;
        if(out) *out << "],\"winner\":" << leader << ",\"points\":" << trick.pot
                     << ",\"score\":" << pub.score << '}';
    }
    for(auto& h:d.hands) ensure(h.empty(),"uneven ending");
    ensure(total==200,"point conservation failed");
    int bonus=points(d.kitty)*multiplier;
    auto result=settle(levels,d.dealer,pub.score+bonus);
    if(out) {
        *out << "],\"score\":" << result.score << ",\"captured\":" << captured
             << ",\"penalty\":" << penalty << ",\"bonus\":" << bonus
             << ",\"multiplier\":" << multiplier << ",\"nextDealer\":" << result.nextDealer;
        sequence(*out << ",\"nextLevels\":",result.nextLevels) << '}';
    }
    ++stats.games;
    stats.noTrump+=(d.trump==-1);
    return result;
}

Result match(uint64_t seed,const Seats& policies,std::ostream* out,Branch* branch,bool audit) {
    Result result{-1,{3,3},{}};
    int dealer=-1;
    if(out && !branch) *out << ",\"games\":[";
    for(int g=0;g<512;++g) {
        if (g && out && !branch) *out << ',';
        bool fork=branch && branch->game==g;
        auto hand=play(mix(seed ^ (uint64_t(g+1)*0x9e3779b97f4a7c15ULL)),dealer,result.levels,policies,
                       result.stats,(!branch||fork)?out:nullptr, fork?branch:nullptr,audit);
        dealer=hand.nextDealer;
        result.levels=hand.nextLevels;
        result.winner=hand.winner;
        if(fork) {
            ensure(branch->applied,"play not found");
            return result;
        }
        if(hand.winner!=-1) {
            ensure(!branch,"game not found");
            if(out) *out << "],\"winner\":" << hand.winner << "}\n";
            return result;
        }
    }
    throw std::runtime_error("match exceeded 512 games");
}
} // namespace du
