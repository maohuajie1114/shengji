#include "rules.h"

#include <cassert>
#include <unordered_map>
#include <utility>

namespace du {
namespace {
constexpr int T = 4;
constexpr int powersCount = 17;
constexpr size_t maxCandidates = 64;
using Count = std::array<int,54>;
using Options = std::vector<Cards>;

Count countCards(const Cards& cards) {
    Count n{};
    for (int c : cards) ++n[c];
    return n;
}
Cards sorted(Cards a) {
    std::sort(a.begin(), a.end());
    return a;
}
bool oneDoor(const Rules& r, const Cards& cards, int d) {
    for (int c : cards) if (r.door(c) != d) return false;
    return true;
}
Cards pickDoor(const Rules& r, const Cards& hand, int d) {
    Cards out;
    out.reserve(hand.size());
    for (int c : hand) if (r.door(c) == d) out.push_back(c);
    return out;
}
Cards pairedFaces(const Count& counts) {
    Cards out;
    for (int c = 0; c < 54; ++c) if (counts[c] == 2) out.push_back(c);
    return out;
}
Cards rest(const Cards& cards, const Cards& used) {
    Count n = countCards(used);
    Cards left;
    left.reserve(cards.size()-used.size());
    for (int c : cards) if (--n[c] < 0) left.push_back(c);
    return left;
}

// Runs care about multiplicity at each power, but only identical faces form pairs.
// Each lane can hold up to four pairs (e.g. all four 2s in no trump).
struct Pool {
    std::array<int,powersCount> pairs{};
    Pool(const Rules& r, const Cards& pairFaces) {
        for (int c : pairFaces) ++pairs[r.power(c)];
    }
    int longest() const {
        int run = 0, best = 0;
        for (int n : pairs) {
            run = n ? run+1 : 0;
            best = std::max(best, run);
        }
        return best;
    }
    bool has(int high, int length) const {
        for (int j = 0; j < length; ++j) if (!pairs[high-j]) return false;
        return true;
    }
    void take(int high, int length) {
        for (int j = 0; j < length; ++j) --pairs[high-j];
    }
};

struct Shape {
    Cards runs; // tractor lengths in pairs, longest first
    int pairs = 0; // including all tractors
    explicit Shape(const Groups& groups) {
        for (const Group& g : groups) {
            int n = int(g.cards.size())/2;
            pairs += n;
            if (n >= 2) runs.push_back(n);
        }
    }
};

// A digit per requested pair slot. A run of length n consumes n slots,
// recording n in its first slot. Thus a higher-priority demand always wins
// lexicographically, even if a later demand could make a longer tractor.
struct ProfileSolver {
    const Cards& runs;
    std::unordered_map<uint64_t,uint64_t> memo;
    explicit ProfileSolver(const Shape& shape) : runs(shape.runs) {}

    uint64_t solve(const Pool& pool, int i = 0, int space = 0) {
        if (i == int(runs.size())) return 0;
        if (!space) space = runs[i];
        uint64_t key = uint64_t(16*i + space);
        for (int n : pool.pairs) key = (key << 3) | n;
        auto found = memo.find(key);
        if (found != memo.end()) return found->second;

        int len = std::min(space, pool.longest());
        uint64_t best = 0;
        if (len >= 2) {
            for (int high = len-1; high < powersCount; ++high) {
                if (!pool.has(high,len)) continue;
                Pool left = pool;
                left.take(high,len);
                // Equal-length choices may compete for the next tractor.
                uint64_t tail = len == space ? solve(left,i+1) : solve(left,i,space-len);
                best = std::max(best,(uint64_t(len) << 60) | (tail >> (4*len)));
            }
        } else {
            best = solve(pool,i+1) >> (4*space);
        }
        memo.emplace(key,best);
        return best;
    }
};

// Tracks the strongest *complete* decomposition only. Choosing the highest
// feasible run is valid here because all later groups are compared after it.
bool matchRuns(const Cards& runs, int i, Pool& pool, Cards& strength) {
    if (i == int(runs.size())) return true;
    int length = runs[i];
    for (int high = powersCount-1; high >= length-1; --high) {
        if (!pool.has(high,length)) continue;
        Pool left = pool;
        left.take(high,length);
        strength.push_back(high);
        if (matchRuns(runs,i+1,left,strength)) {
            pool = left;
            return true;
        }
        strength.pop_back();
    }
    return false;
}
Cards strengthOf(const Rules& r, const Cards& play, const Shape& shape) {
    Cards faces = pairedFaces(countCards(play));
    if (int(faces.size()) < shape.pairs) return {};
    Pool pool(r,faces);
    Cards strength;
    if (!matchRuns(shape.runs,0,pool,strength)) return {};
    std::array<int,powersCount> singles{};
    for (int c : play) ++singles[r.power(c)];
    int need = shape.pairs;
    for (int j = 0; j < int(shape.runs.size()); ++j) {
        need -= shape.runs[j];
        for (int k = 0; k < shape.runs[j]; ++k) singles[strength[j]-k] -= 2;
    }
    for (int p = powersCount-1; p >= 0; --p) {
        int n = std::min(pool.pairs[p],need);
        need -= n;
        singles[p] -= 2*n;
        strength.insert(strength.end(),n,p);
    }
    for (int p = powersCount-1; p >= 0; --p) strength.insert(strength.end(),singles[p],p);
    return strength;
}

bool breaks(const Rules& r, const Group& g, const Cards& other, int d) {
    if (g.cards.size() == 1) {
        for (int c : other) if (r.door(c) == d && r.power(c) > g.high) return true;
        return false;
    }
    Count n{};
    std::array<bool,powersCount> hasPair{};
    for (int c : other) if (r.door(c) == d && ++n[c] == 2) hasPair[r.power(c)] = true;
    int run = 0;
    for (int p = 0; p < powersCount; ++p) {
        run = hasPair[p] ? run+1 : 0;
        if (p > g.high && run >= int(g.cards.size()/2)) return true;
    }
    return false;
}

// Extend each starting pair through every adjacent power. A second face at
// the same power gives an alternative run, never another link in a run.
void extend(const Rules& r, const Cards& faces, int power, Cards& path, Options& out) {
    for (int c : faces) {
        if (r.power(c) != power) continue;
        path.push_back(c);
        path.push_back(c);
        out.push_back(sorted(path));
        extend(r,faces,power+1,path,out);
        path.resize(path.size()-2);
    }
}

void add(Options& out, Cards play) {
    std::sort(play.begin(),play.end());
    if (std::find(out.begin(),out.end(),play) == out.end()) out.push_back(std::move(play));
}

bool manyChoices(const Cards& free, int n) {
    // Cheap upper bound before enumerating a multiset.
    int combinations = 1;
    for (int i = 1; i <= std::min(n,int(free.size())-n); ++i) {
        combinations = combinations*(int(free.size())-i+1)/i;
        if (combinations > int(maxCandidates)) return true;
    }
    return false;
}

void enumerateFill(Options& out, const Cards& free, Cards& play, int start, int n) {
    if (out.size() >= maxCandidates) return;
    if (!n) { add(out,play); return; }
    for (int j = start; j+n <= int(free.size()); ++j) {
        if (j > start && free[j] == free[j-1]) continue;
        play.push_back(free[j]);
        enumerateFill(out,free,play,j+1,n-1);
        play.pop_back();
        if (out.size() >= maxCandidates) break;
    }
}

// The prefix already satisfies all structural obligations. Prune only the
// free cards and keep both point-saving and point-feeding alternatives.
void fill(const Rules& r, Options& out, Cards fixed, Cards free, int n) {
    if (out.size() >= maxCandidates) return;
    if (!n || n == int(free.size())) {
        if (n) fixed.insert(fixed.end(),free.begin(),free.end());
        add(out,std::move(fixed));
        return;
    }
    std::sort(free.begin(),free.end());
    if (manyChoices(free,n)) {
        Count count = countCards(free);
        std::array<int,5> lengths{};
        for (int c : free) ++lengths[r.door(c)];
        auto sample = [&](auto cost) {
            if (out.size() >= maxCandidates) return;
            std::sort(free.begin(),free.end(),[&](int a,int b) {
                int x = cost(a), y = cost(b);
                return x != y ? x < y : a < b;
            });
            Cards a = fixed;
            a.insert(a.end(),free.begin(),free.begin()+n);
            add(out,std::move(a));
        };
        auto value = [&](int c) { return 20*(r.door(c)==T) + r.power(c); };
        sample([&](int c){ return value(c); });
        sample([&](int c){ return -value(c); });
        sample([&](int c){ return value(c)+50*points(c); });
        sample([&](int c){ return value(c)-50*points(c); });
        sample([&](int c){ return value(c)+40*count[c]+100*points(c); });
        sample([&](int c){ return value(c)+40*lengths[r.door(c)]; });
        for (int i = 0; i < 10 && out.size() < maxCandidates; ++i)
            sample([&](int c){ return int(mix(54*i+c) & 0xffff); });
        std::sort(free.begin(),free.end());
    }
    enumerateFill(out,free,fixed,0,n);
}

void choosePairs(const Rules& r, const Cards& faces, int start, int need, Cards& chosen,
                 uint64_t goal, ProfileSolver& solver, Options& forced) {
    if (!need) {
        if (goal && solver.solve(Pool(r,chosen)) != goal) return;
        Cards prefix;
        for (int c : chosen) { prefix.push_back(c); prefix.push_back(c); }
        forced.push_back(std::move(prefix));
        return;
    }
    for (int i = start; i+need <= int(faces.size()); ++i) {
        chosen.push_back(faces[i]);
        choosePairs(r,faces,i+1,need-1,chosen,goal,solver,forced);
        chosen.pop_back();
    }
}

void followDoor(const Rules& r, const Cards& available, const Cards& led, Options& out) {
    int n = int(led.size());
    if (n == int(available.size())) { out.push_back(sorted(available)); return; }
    Cards faces = pairedFaces(countCards(available));
    if (n == 2) {
        if (led[0] == led[1] && !faces.empty()) {
            for (int c : faces) out.push_back({c,c});
        } else fill(r,out,{},available,n);
        return;
    }
    Shape shape(r.groups(led));
    int need = std::min(shape.pairs,int(faces.size()));
    if (!need) { fill(r,out,{},available,n); return; }

    ProfileSolver solver(shape);
    auto best = solver.solve(Pool(r,faces));
    Cards chosen;
    Options forced;
    choosePairs(r,faces,0,need,chosen,best,solver,forced);
    assert(!forced.empty());
    if (forced.size() > maxCandidates) {
        std::sort(forced.begin(),forced.end(),[&](const Cards& a,const Cards& b){
            auto cost = [&](const Cards& x) {
                int total = 0;
                for (int c : x) total += r.power(c);
                return total;
            };
            int x = cost(a), y = cost(b);
            return x != y ? x < y : a < b;
        });
        // Keep both extremes of strength even if many pairs are available.
        for (size_t i = 1; i < maxCandidates; i += 2)
            std::swap(forced[i],forced[forced.size()-1-i/2]);
    }
    // Cover different mandatory pair subsets before spending the remaining
    // candidate budget on optional cards for the first one.
    int left = n-2*need;
    if (left && forced.size() > 1) {
        for (const auto& prefix : forced) {
            Cards free = sorted(rest(available,prefix));
            Cards play = prefix;
            play.insert(play.end(),free.begin(),free.begin()+left);
            add(out,std::move(play));
            if (out.size() >= maxCandidates) return;
        }
    }
    for (const auto& prefix : forced) {
        fill(r,out,prefix,rest(available,prefix),left);
        if (out.size() >= maxCandidates) return;
    }
}
} // namespace

Rules::Rules(int l, int t) : level(l), trump(t) {
    for (int c = 0; c < 54; ++c) {
        int s = suit(c), face = rank(c);
        doors[c] = face >= 15 || face == l || face == 2 || s == t ? T : s;
        if (face >= 15) powers[c] = (t < 0 ? 2 : 15) + face-15;
        else if (face == l) powers[c] = t < 0 ? 1 : 13+(s == t);
        else if (face == 2) powers[c] = t < 0 ? 0 : 11+(s == t);
        else powers[c] = face-3-(face > l);
    }
}

Groups Rules::groups(const Cards& cards) const {
    if (cards.empty()) return {};
    if (cards.size() == 1 || (cards.size() == 2 && cards[0] == cards[1]))
        return {{cards,power(cards[0])}};
    Count n = countCards(cards);
    Cards faces = pairedFaces(n);
    Pool pool(*this,faces);
    Groups result;
    for (;;) {
        int length = pool.longest();
        if (length < 2) break;
        int high = powersCount-1;
        while (!pool.has(high,length)) --high;
        pool.take(high,length);
        Cards run;
        for (int p = high-length+1; p <= high; ++p) {
            for (int c : faces) if (n[c] && power(c) == p) {
                run.push_back(c);
                run.push_back(c);
                n[c] = 0;
                break;
            }
        }
        result.push_back({sorted(run),high});
    }
    for (int size : {2,1}) {
        for (int c = 0; c < 54; ++c) {
            if (n[c] == size) result.push_back({Cards(size,c),power(c)});
        }
    }
    return result;
}

Lead Rules::resolve(const Cards& attempted, const Hands& hands, int leader) const {
    if (attempted.size() == 1 || (attempted.size() == 2 && attempted[0] == attempted[1]))
        return {attempted,0};
    Groups g = groups(attempted);
    if (g.size() <= 1) return {attempted,0};
    int penalty = 0;
    const Group* forced = nullptr;
    for (const Group& item : g) {
        for (int seat = 0; seat < 4; ++seat) {
            if (seat == leader || !breaks(*this,item,hands[seat],door(attempted[0]))) continue;
            penalty += 5*int(item.cards.size());
            if (!forced || item.cards.size() < forced->cards.size() ||
                (item.cards.size() == forced->cards.size() && (item.high < forced->high ||
                 (item.high == forced->high && item.cards < forced->cards)))) forced = &item;
            break;
        }
    }
    return {forced ? forced->cards : attempted,penalty};
}

Options Rules::leads(const Cards& hand) const {
    Options out;
    out.reserve(hand.size()+18);
    Count n = countCards(hand);
    std::array<Cards,5> byDoor, paired;
    for (int c = 0; c < 54; ++c) {
        if (!n[c]) continue;
        out.push_back({c});
        byDoor[door(c)].insert(byDoor[door(c)].end(),n[c],c);
        if (n[c] == 2) {
            out.push_back({c,c});
            paired[door(c)].push_back(c);
        }
    }
    for (int d = 0; d <= T; ++d) {
        auto& a = byDoor[d];
        if (a.size() < 2) continue;
        for (int c : paired[d]) {
            Cards path{c,c};
            extend(*this,paired[d],power(c)+1,path,out);
        }
        add(out,a);
        if (a.size() <= 2) continue;
        std::sort(a.begin(),a.end(),[&](int x,int y){
            return power(x) != power(y) ? power(x) > power(y) : x < y;
        });
        // Include the top two different faces and the top card alongside
        // each available pair. The latter may be broken by one's partner.
        for (int c : a) if (c != a[0]) {
            add(out,{a[0],c});
            break;
        }
        for (int c : paired[d]) {
            for (int top : a) if (top != c) {
                add(out,{top,c,c});
                break;
            }
        }
        if (a.size() > 3) add(out,{a[0],a[1],a[2]});
    }
    return out;
}

Options Rules::follows(const Cards& hand, const Cards& led) const {
    Options out;
    int d = door(led[0]), n = int(led.size());
    if (n == 1) {
        Count seen{};
        bool same = false;
        for (int c : hand) {
            seen[c] = 1;
            same |= door(c) == d;
        }
        out.reserve(hand.size());
        for (int c = 0; c < 54; ++c) if (seen[c] && (!same || door(c) == d)) out.push_back({c});
        return out;
    }
    Cards have = pickDoor(*this,hand,d);
    if (int(have.size()) >= n) followDoor(*this,have,led,out);
    else {
        // When void, include structured trump combinations even if generic
        // discard sampling would never happen to pick a legal ruff.
        if (have.empty() && d != T) {
            Cards trumps = pickDoor(*this,hand,T);
            if (int(trumps.size()) >= n) {
                followDoor(*this,trumps,led,out);
                if (out.size() > maxCandidates/2) out.resize(maxCandidates/2);
            }
        }
        fill(*this,out,have,rest(hand,have),n-int(have.size()));
    }
    return out;
}

bool Rules::legal(const Cards& hand, const Cards& play, const Cards& led) const {
    if (play.empty() || play.size() > hand.size()) return false;
    Count n = countCards(hand);
    for (int c : play) if (c < 0 || c >= 54 || --n[c] < 0) return false;
    if (led.empty()) return oneDoor(*this,play,door(play[0]));
    if (play.size() != led.size()) return false;
    int d = door(led[0]), count = 0, used = 0;
    for (int c : hand) count += door(c) == d;
    for (int c : play) used += door(c) == d;
    if (used != std::min(count,int(led.size()))) return false;
    if (count <= int(led.size()) || led.size() == 1) return true;
    if (led.size() == 2) {
        if (led[0] != led[1] || play[0] == play[1]) return true;
        Count have{};
        for (int c : hand) if (door(c) == d && ++have[c] == 2) return false;
        return true;
    }
    Shape shape(groups(led));
    Cards available = pairedFaces(countCards(pickDoor(*this,hand,d)));
    Cards selected = pairedFaces(countCards(play));
    if (int(selected.size()) < std::min(shape.pairs,int(available.size()))) return false;
    if (shape.runs.empty() || selected.size() == available.size()) return true;
    ProfileSolver solver(shape);
    return solver.solve(Pool(*this,available)) == solver.solve(Pool(*this,selected));
}

bool Rules::beats(const Cards& led, const Cards& current, const Cards& challenger) const {
    int d = door(challenger[0]), old = door(current[0]);
    if (d != old && d != T) return false;
    if (led.size() == 1) return d != old || power(challenger[0]) > power(current[0]);
    if (led.size() == 2 && led[0] == led[1])
        return challenger[0] == challenger[1] && (d != old || power(challenger[0]) > power(current[0]));
    if (!oneDoor(*this,challenger,d)) return false;
    Shape shape(groups(led));
    Cards next = strengthOf(*this,challenger,shape);
    if (next.empty()) return false;
    return d != old || next > strengthOf(*this,current,shape);
}

int Rules::multiplier(const Cards& led) const {
    int k = int(groups(led).front().cards.size());
    return k*2;
}
} // namespace du
