#pragma once
#include "engine.h"

namespace du {
struct EstimateOption {
    Cards cards;
    double success; // % keeping / taking the bank in this hand
    bool ai;        // first choice of the trained reference policy
};
struct Estimate {
    int samples;
    bool forced;
    double score; // 100 minus the best estimated advantage in percentage points
    double standardError; // paired sampling error of that advantage, percentage points
    std::vector<EstimateOption> options; // actual attempt first
};

// Supply only the acting seat's information immediately BEFORE the move.
// A failed throw is scored as submitted, never as the enforced subset.
Estimate estimate(const Policy&, const Rules&, const Public&, const Trick&, int seat,
                  const Cards& hand, const Cards& knownKitty, const Cards& attempt,
                  int samples=192);
// The final owner knows both the retained 25 cards and the buried 8.
// Keep trump and ownership fixed to compare alternative subsets of these 33.
Estimate estimateBurial(const Policy&, const Rules&, const Public&,
                        const Cards& hand, const Cards& kitty, int samples=192);
} // namespace du
