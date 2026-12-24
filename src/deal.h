#pragma once
#include "common.h"

namespace du {
struct Event {
    std::string type;
    int seat;
    Cards cards;
    int trump, level, received;
};
struct DealLog {
    Hands initial; // deal order within each seat, before first pickup
    Cards bottom;
    std::vector<Event> events;
    int first; // starting seat for reconstructing partially dealt hands
};
struct Deal {
    Hands hands;
    Cards kitty;
    int dealer, level, trump, owner;
    Hands exposed; // maximum publicly revealed multiplicity, not guaranteed still held
};

// -1 for the opening dealer. A supplied log is overwritten, never used for decisions.
Deal deal(uint64_t seed, int dealer, std::array<int,2> levels,
          const std::array<Policy,4>& policies, DealLog* log = nullptr);
struct Rules;
Cards chooseBurial(const Policy&, const Cards& hand33, const Rules&, bool attack, Rng&);
} // namespace du
