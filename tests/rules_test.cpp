#include "rules.h"

#include <cassert>
#include <chrono>
#include <iostream>
#include <set>

using namespace du;
namespace {
Cards cards(int s, std::initializer_list<int> numbers) {
    Cards a;
    for (int f : numbers) a.push_back(card(s,f));
    return a;
}
Cards sp(std::initializer_list<int> n) { return cards(0,n); }
Cards he(std::initializer_list<int> n) { return cards(1,n); }
Cards cl(std::initializer_list<int> n) { return cards(2,n); }
Cards operator+(Cards a,const Cards& b) {
    a.insert(a.end(),b.begin(),b.end());
    return a;
}
Cards norm(Cards a) { std::sort(a.begin(),a.end()); return a; }

void orderAndGroups() {
    for (int level = 3; level <= 14; ++level) {
        for (int trump = -1; trump < 4; ++trump) {
            Rules r(level,trump);
            int total = 0;
            std::set<int> powers[5];
            for (int c = 0; c < 54; ++c) {
                int d = r.door(c);
                total += 2*points(c);
                powers[d].insert(r.power(c));
                int s = suit(c);
                int expected = rank(c) == level || rank(c) == 2 || s == trump || c >= 52 ? 4 : s;
                assert(d == expected);
            }
            assert(total == 200);
            for (int d = 0; d < 5; ++d) {
                int next = 0;
                for (int x : powers[d]) assert(x == next++);
                assert(next == (d == 4 ? (trump < 0 ? 4 : 17) : d == trump ? 0 : 11));
            }
        }
    }
    Rules r(5,1);
    auto chain = he({14,14})+cl({2,2})+he({2,2})+sp({5,5})+he({5,5,15,15,16,16});
    auto g = r.groups(chain);
    assert(g.size() == 1 && g[0].high == 16 && g[0].cards == norm(chain));
    assert(r.groups(sp({2,2})+cl({2,2})).size() == 2);
    assert(r.groups(he({14,14})+cl({2,2})).size() == 1);
    assert(r.groups(sp({4,4,6,6})).size() == 1);
    assert(r.groups(cl({2,2})+sp({5,5})).size() == 2);
    auto variants = he({14,14})+cl({2,2})+sp({2,2})+he({2,2});
    auto leads = r.leads(variants);
    assert(std::find(leads.begin(),leads.end(),norm(he({14,14})+cl({2,2})+he({2,2})))!=leads.end());
    assert(std::find(leads.begin(),leads.end(),norm(he({14,14})+sp({2,2})+he({2,2})))!=leads.end());
    auto large = r.groups(sp({3,3,4,4,8,8,9,9,10,10,12,12,14}));
    assert(large.size() == 4 && large[0].cards.size() == 6 && large[1].cards.size()==4);
    assert(large[2].cards.size()==2 && large[3].cards.size()==1);
}

void throws() {
    Rules r(7,1);
    Hands hands{sp({9,9,14}),{},sp({11,11}),{}};
    Cards attempt = hands[0];
    auto proposals = r.leads(attempt);
    assert(std::find(proposals.begin(),proposals.end(),attempt) != proposals.end());
    Lead l = r.resolve(attempt,hands,0);
    assert(l.actual == sp({9,9}) && l.penalty == 10);
    hands[2] = sp({11});
    hands[3] = sp({11})+he({16,16});
    assert(r.leads(attempt) == proposals);
    l = r.resolve(attempt,hands,0);
    assert(l.actual == attempt && l.penalty == 0);

    hands = {sp({8,11,9,9}),sp({14,12,12}),sp({13,13}),{}};
    l = r.resolve(hands[0],hands,0);
    assert(l.actual == sp({8}) && l.penalty == 20);
    hands = {sp({9,9,4,4,5,5}),sp({14,14,11,11,12,12}),{},{}};
    l = r.resolve(hands[0],hands,0);
    assert(l.actual == sp({9,9}) && l.penalty == 30);
    hands = {cl({4,4,5,5,14}),cl({12,12}),{},{}};
    l = r.resolve(hands[0],hands,0);
    assert(l.actual == hands[0] && l.penalty == 0);

    Rules nt(7,-1);
    hands = {cl({2,2})+sp({2,2}),he({7,7}),{},{}};
    l = nt.resolve(hands[0],hands,0);
    assert(l.actual == sp({2,2}) && l.penalty == 20);
}

void following() {
    Rules r(7,1);
    Cards led = cl({3,3,4,4,5,5});
    Cards hand = cl({8,8,9,9,11,11,13,13});
    auto a = r.follows(hand,led);
    assert(a.size() == 2);
    assert(r.legal(hand,cl({8,8,9,9,11,11}),led));
    assert(r.legal(hand,cl({8,8,9,9,13,13}),led));
    assert(!r.legal(hand,cl({8,8,11,11,13,13}),led));
    assert(!r.beats(led,led,a[0]));
    assert(!r.beats(led,led,a[1]));
    Rules five(5,1);
    led = cl({8,8,9,9,12,12,13,13});
    hand = cl({3,3,4,4,6,6,7,7,11,11});
    a = five.follows(hand,led);
    assert(a.size() == 1 && a[0] == cl({3,3,4,4,6,6,7,7}));
    assert(!five.legal(hand,cl({3,3,4,4,6,6,11,11}),led));
    led = cl({7,7,8,8});
    hand = cl({9,9,11})+he({15,16});
    assert(five.legal(hand,cl({9,9,11})+he({16}),led));
    assert(!five.legal(hand,cl({9,9})+he({15,16}),led));
    assert(!five.beats(led,led,he({16})+cl({9,9,11})));
    assert(five.follows(hand,led).size() == 2);
    assert(!r.legal(hand,{},{}));
    assert(!r.legal(hand,cl({9,9,9}),{}));
    assert(!r.legal(hand,cl({9})+he({15}),{}));
    assert(!r.legal(hand,{54},{}));
    assert(!r.legal(hand,{-1},{}));
    hand = sp({3,3,4,6,6,8,9,9});
    assert(!r.legal(hand,sp({3,4,6}),sp({5,5,10})));
    assert(r.legal(hand,sp({3,4,6}),sp({5,10,11})));
    assert(!r.legal(hand,sp({3,4}),sp({5,5})));
    assert(r.legal(hand,sp({3,3}),sp({5,5})));

    // A four-pair demand permits two shorter runs if no longer run exists.
    hand = cl({3,3,4,4,7,7,8,8,10,10});
    led = cl({11,11,12,12,13,13,14,14});
    a = five.follows(hand,led);
    assert(a.size() == 1 && a[0] == cl({3,3,4,4,7,7,8,8}));
    hand = cl({3,3,4,4,6,6,8,8,9,9});
    assert(!five.legal(hand,cl({3,3,4,4,8,8,9,9}),led));
    assert(five.legal(hand,cl({3,3,4,4,6,6,8,8}),led));

    // Many pair prefixes and free fillers compete for the same budget.
    hand = he({3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12,12,13,13,14,14,15,15,16});
    led = sp({2,2})+cards(3,{2,2})+cl({2,7});
    a = r.follows(hand,led);
    assert(!a.empty() && a.size() <= 64);
    for (const Cards& move : a) assert(r.legal(hand,move,led));
    std::reverse(hand.begin(),hand.end());
    assert(a == r.follows(hand,led));
}

void ruffs() {
    Rules nt(7,-1);
    Cards led = cl({8,8,9,9,14,14});
    Cards strong = cl({2,2})+sp({7,7})+he({15,15});
    Cards weak = sp({2,2})+he({7,7,16,16});
    assert(nt.beats(led,led,strong));
    assert(nt.beats(led,weak,strong));
    assert(!nt.beats(led,strong,weak));
    assert(nt.multiplier(led)==8);
    assert(nt.multiplier(sp({14,13}))==2);
    assert(nt.multiplier(sp({8,8,10,10}))==4);
    assert(nt.multiplier(sp({8,8,9,9,10,10}))==12);
    assert(nt.beats(sp({14,13}),sp({14,13}),cl({2,2})));
    assert(!nt.beats(cl({2}),cl({2}),sp({2})));
    assert(!nt.beats(sp({2,2}),sp({2,2}),cl({2,2})));
    assert(nt.beats(sp({14,14,13}),he({2,2,16}),cl({7,7,15})));
    assert(!nt.beats(sp({14,14,13}),he({2,2,16}),sp({3,3,4})));

    Rules r(7,1);
    assert(r.beats(led,led,he({4,4,5,5,6,6})));
    assert(!r.beats(led,led,he({4,4,6,6,9,9})));
    Cards hand = he({4,4,5,5,6,6})+sp({3,4,5,6,8,9,10,11,12,13,14})+cards(3,{3,4,5,6,8,9,10,11});
    auto moves = r.follows(hand,led);
    assert(moves.size() <= 64);
    assert(std::find(moves.begin(),moves.end(),he({4,4,5,5,6,6})) != moves.end());
    for (auto& m : moves) assert(r.legal(hand,m,led));
}

// Small independent oracle. Enumerate every physical subset and calculate
// the obligations of a single tractor or two double tractors directly by
// testing all possible pair intervals, including disjoint choices.
Cards oracle(const Cards& ranks, const Cards& play, int pairs, bool doubleRun) {
    int mask = 0, count = 0;
    for (int i = 0; i < int(ranks.size()); ++i) {
        if (std::count(play.begin(),play.end(),ranks[i]) == 2) {
            mask |= (1 << i);
            ++count;
        }
    }
    int adjacent = mask & (mask >> 1);
    int triples = adjacent & (mask >> 2);
    int four = triples & (mask >> 3);
    int longest = pairs == 4 && !doubleRun && four ? 4 :
                  pairs >= 3 && !doubleRun && triples ? 3 : adjacent && pairs >= 2 ? 2 : 0;
    bool second = false;
    if (pairs == 4 && longest == 2) {
        for (int i = 0; i < int(ranks.size()); ++i)
            if ((adjacent & (1 << i)) && (adjacent >> (i+2))) second = true;
    }
    return {longest,int(second),std::min(count,pairs)};
}

void exhaustive() {
    Rules r(5,1);
    Cards ranks = cl({3,4,6,7,8,9});
    const Cards led[] = {cl({10,10}),cl({10,10,12}),cl({10,10,11,11}),
                         cl({10,10,11,11,12,12}),cl({10,10,11,11,13,13,14,14}),
                         cl({10,10,11,11,12,12,13,13})};
    int checked = 0;
    for (int state = 0; state < 729; ++state) {
        Cards hand;
        int digits = state;
        for (int c : ranks) {
            hand.insert(hand.end(),digits%3,c);
            digits /= 3;
        }
        if (hand.size() > 9) continue;
        for (const auto& l : led) {
            if (l.size() > hand.size()) continue;
            std::set<Cards> plays;
            Cards best;
            bool doubleRun = l.size()==8 && rank(l[4])==13;
            auto value = [&](const Cards& p){ return oracle(ranks,p,int(l.size()/2),doubleRun); };
            for (int mask = 0; mask < (1 << hand.size()); ++mask) {
                Cards play;
                for (int i = 0; i < int(hand.size()); ++i) if (mask & (1 << i)) play.push_back(hand[i]);
                if (play.size() != l.size()) continue;
                plays.insert(play);
                best = std::max(best,value(play));
            }
            std::set<Cards> expected;
            for (const Cards& play : plays) {
                bool legal = value(play)==best;
                assert(r.legal(hand,play,l) == legal);
                if (legal) expected.insert(play);
                ++checked;
            }
            auto generated = r.follows(hand,l);
            assert(expected.size()<=64);
            assert(std::set<Cards>(generated.begin(),generated.end()) == expected);
            assert(generated.size()==expected.size());
        }
    }
    std::cout << "Exhaustive follow checks: " << checked << "\n";
}

// Independently find the strongest trump assignment by permuting each
// small hand into the individual slots of the required pattern.
Cards bruteStrength(const Rules& r, Cards play, const Cards& sizes) {
    Cards best;
    do {
        int at = 0;
        Cards value;
        for (int n : sizes) {
            if (n == 1) { value.push_back(r.power(play[at++])); continue; }
            int first = r.power(play[at]);
            bool valid = true;
            for (int j = 0; j < n; j += 2) {
                if (play[at+j] != play[at+j+1] || r.power(play[at+j]) != first+j/2)
                    valid = false;
            }
            if (!valid) break;
            value.push_back(first+n/2-1);
            at += n;
        }
        if (value.size() == sizes.size()) best = std::max(best,value);
    } while (std::next_permutation(play.begin(),play.end()));
    return best;
}
void exhaustiveRuffs() {
    Rules r(7,-1);
    Cards faces = norm(sp({2,7})+cl({2,7})+he({15,16}));
    using Example = std::pair<Cards,Cards>;
    Example cases[] = {
        {cl({14,13}),{1,1}}, {cl({14,14,13}),{2,1}}, {cl({14,14,12,12}),{2,2}},
        {cl({14,14,13,13,12}),{4,1}}, {cl({14,14,13,13,11,11}),{4,2}},
        {cl({14,14,13,13,11,10}),{4,1,1}}, {cl({14,14,13,13,12,12}),{6}}
    };
    int checked = 0;
    for (auto& example : cases) {
        std::vector<Example> valid;
        const auto& led = example.first;
        for (int i = 0; i < 729; ++i) {
            Cards play;
            int digits = i;
            for (int c : faces) {
                play.insert(play.end(),digits%3,c);
                digits /= 3;
            }
            if (play.size() != led.size()) continue;
            auto score = bruteStrength(r,play,example.second);
            assert(r.beats(led,led,play) == !score.empty());
            ++checked;
            if (score.empty()) continue;
            for (auto& previous : valid) {
                assert(r.beats(led,previous.first,play) == (score > previous.second));
                assert(r.beats(led,play,previous.first) == (previous.second > score));
                checked += 2;
            }
            valid.emplace_back(play,score);
        }
    }
    std::cout << "Exhaustive ruff checks: " << checked << "\n";
}

void randomGames() {
    auto start = std::chrono::steady_clock::now();
    Rng rng(75127);
    int moves = 0;
    for (int i = 0; i < 1000; ++i) {
        Rules r(3+rng.pick(12),rng.pick(5)-1);
        Cards deck;
        for (int c = 0; c < 54; ++c) { deck.push_back(c); deck.push_back(c); }
        rng.shuffle(deck);
        Hands hands;
        for (int j = 0; j < 100; ++j) hands[j%4].push_back(deck[j]);
        int leader = rng.pick(4);
        while (!hands[0].empty()) {
            Cards led, high;
            int winner = leader;
            for (int j = 0; j < 4; ++j) {
                int seat = (leader+j)%4;
                auto& hand = hands[seat];
                auto options = j ? r.follows(hand,led) : r.leads(hand);
                assert(!options.empty());
                assert(!j || options.size() <= 64);
                if (i < 80) for (auto& a : options) {
                    assert(r.legal(hand,a,led));
                    assert(a == norm(a));
                }
                auto a = options[rng.pick(int(options.size()))];
                assert(r.legal(hand,a,led));
                if (!j) led = high = a = r.resolve(a,hands,seat).actual;
                else if (r.beats(led,high,a)) { high = a; winner = seat; }
                for (int c : a) {
                    auto position = std::find(hand.begin(),hand.end(),c);
                    assert(position != hand.end());
                    hand.erase(position);
                }
                ++moves;
            }
            leader = winner;
        }
        for (auto& h : hands) assert(h.empty());
    }
    auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now()-start);
    std::cout << "Random play: 1000 deals, " << moves << " moves in " << ms.count() << " ms\n";
}
} // namespace

int main() {
    orderAndGroups();
    throws();
    following();
    ruffs();
    exhaustive();
    exhaustiveRuffs();
    randomGames();
    std::cout << "Rules passed\n";
}
