#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace du {
using Cards = std::vector<int>;
using Hands = std::array<Cards,4>;
inline int rank(int c) { return c < 52 ? c % 13 + 2 : c - 37; }
inline int suit(int c) { return c / 13; }
inline int card(int s, int r) { return r >= 15 ? r + 37 : s*13 + r-2; }
inline int points(int c) {
    int r = rank(c);
    return r == 5 ? 5 : (r == 10 || r == 13 ? 10 : 0);
}
inline int points(const Cards& cards) {
    int sum = 0;
    for (int c : cards) sum += points(c);
    return sum;
}

// SplitMix64. Game, redeal, auction and exploration streams are independent.
inline uint64_t mix(uint64_t x) {
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
    x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}
struct Rng {
    uint64_t state;
    explicit Rng(uint64_t seed) : state(seed) {}
    uint64_t next() { return mix(state += 0x9e3779b97f4a7c15ULL); }
    int pick(int n) { return int(next() % n); }
    double unit() { return (next() >> 11) * 0x1.0p-53; }
    template<class T> void shuffle(T& a) {
        for (int i = int(a.size()); i > 1; --i) std::swap(a[i-1],a[pick(i)]);
    }
};
constexpr int dimensions = 64;
struct Policy {
    bool random = false;
    std::array<double,dimensions> w{};
    int samples = 0;
    int depth = 4;
};
constexpr int maxDepth = 7;
} // namespace du
