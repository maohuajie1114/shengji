#pragma once
#include "common.h"
#include "rules.h"
#include "deal.h"
#include <iosfwd>

namespace du {
using Levels = std::array<int,2>;
using Seats = std::array<Policy,4>;

struct Settlement {
    Levels nextLevels;
    int nextDealer, winner, score, advances;
};
Settlement settle(Levels levels, int dealer, int score);

// Only observed cards enter the public record. No seed or opponent hands.
struct Public {
    Levels levels;
    int dealer, owner;
    int score = 0;
    int seen[54]{};
    int rounds[5]{};
    bool voids[4][5]{};
    Hands shown;
};
struct Trick {
    int leader, winner;
    Cards led, best;
    int pot = 0;
};
struct Option { Cards cards; double value; bool manual=false; };
struct Choice {
    Cards cards;
    int count;
    std::vector<Option> options;
    bool searched = false;
};
std::vector<double> rollout(const Policy&,const Rules&,const Public&,const Trick&,
                            int seat,const Cards& hand,const Cards& knownKitty,
                            const std::vector<Cards>& moves);
Choice choose(const Policy&, const Rules&, const Public&, const Trick&, int seat,
              const Cards& hand, const Cards& knownKitty, Rng& random, bool explain);

struct Stats {
    int games=0, moves=0, attempts=0, failed=0, noTrump=0, alternatives=0;
    Stats& operator+=(const Stats& b) {
        games+=b.games; moves+=b.moves; attempts+=b.attempts; failed+=b.failed;
        noTrump+=b.noTrump; alternatives+=b.alternatives;
        return *this;
    }
};
struct Branch {
    int game=-1, trick=-1, play=-1, option=-1;
    bool applied=false;
    Cards custom;
};
struct Result {
    int winner;  // fixed team index
    Levels levels;
    Stats stats;
};
Settlement play(uint64_t seed, int dealer, Levels levels, const Seats&, Stats&,
                std::ostream* replay=nullptr, Branch* branch=nullptr, bool audit=false);
Result match(uint64_t seed, const Seats&, std::ostream* replay=nullptr,
             Branch* branch=nullptr, bool audit=false);
} // namespace du
