#pragma once
#include "common.h"

namespace du {
struct Group {
    Cards cards;
    int high;
};
using Groups = std::vector<Group>;
struct Lead {
    Cards actual;
    int penalty;
};

struct Rules {
    Rules(int level, int trump);
    int level, trump; // 3..14, -1 for no trump
    int door(int c) const { return doors[c]; }   // 0..3 side suits, 4 trump
    int power(int c) const { return powers[c]; } // contiguous, ties allowed

    // Lead grouping uses the longest remaining tractor first.
    Groups groups(const Cards& cards) const;
    // Only the referee sees opponents' hands. Call after the lead is submitted.
    Lead resolve(const Cards& attempted, const Hands& hands, int leader) const;

    std::vector<Cards> leads(const Cards& hand) const;
    std::vector<Cards> follows(const Cards& hand, const Cards& led) const;
    // Independent of candidate pruning. Empty led denotes a proposed lead.
    bool legal(const Cards& hand, const Cards& play, const Cards& led) const;
    // All arguments refer to actual, legal plays. The incumbent wins ties.
    bool beats(const Cards& led, const Cards& current, const Cards& challenger) const;
    int multiplier(const Cards& led) const;

private:
    std::array<int,54> doors, powers;
};
} // namespace du
