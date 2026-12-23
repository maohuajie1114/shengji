"""CPU self-play and independent, seat-swapped tournament evaluation."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import random
import statistics
import subprocess
import time

ROOT = Path(__file__).resolve().parent
EXE = ROOT / "build" / ("doubleup.exe" if os.name == "nt" else "doubleup")
DIM = 64
BASE = [0.0] * DIM
RULE = "a69fadea1025dace8b20012294fde4dbe9084e6170474fdac1f96abb7856489f"


def encode(w, samples=0, depth=4):
    return " ".join([str(samples)] + [format(x, ".15g") for x in w] + ([str(depth)] if samples else []))


def load(name):
    if name == "base":
        return BASE[:]
    data = Path(name).read_text(encoding="ascii").split()
    if data and int(data[0])>1:
        if len(data)!=DIM+2 or int(data.pop()) not in range(2,8):
            raise ValueError("Missing depth")
    if len(data) not in (33, DIM+1) or int(data[0]) not in (0, *range(2, 129)):
        raise ValueError("Unexpected policy format")
    return list(map(float, data[1:])) + [0.] * (DIM+1-len(data))


def fingerprint(w, samples=0, depth=4):
    return hashlib.sha256(encode(w, samples, depth).encode()).hexdigest()[:12]


def batch(mode, seed, pairs, threads, duels, samples=0, rival_samples=0, depth=4, rival_depth=4):
    data = "".join(encode(a, samples, depth)+" "+encode(b, rival_samples, rival_depth)+"\n" for a, b in duels)
    proc = subprocess.run([EXE, "batch", mode, str(seed), str(pairs), str(threads)],
                          input=data, text=True, stdout=subprocess.PIPE, check=True)
    rows = [json.loads(s) for s in proc.stdout.splitlines()]
    assert len(rows) == len(duels) and all(len(r["wins"]) == pairs for r in rows)
    return rows


def paired_ci(wins):
    """Resample whole two-game blocks. Each observation is 0, 0.5 or 1."""
    rng = random.Random(84821)
    observations = [int(w)*.5 for w in wins]
    mean = statistics.mean(observations)
    samples = sorted(sum(rng.choices(observations, k=len(wins))) / len(wins)
                     for _ in range(5000))
    return mean, [samples[125], samples[4874]]


def describe(row):
    mean, ci = paired_ci(row["wins"])
    row.update(win_rate=mean, ci95=ci)
    return "win {:.2%} [{:.2%}, {:.2%}] mean level gap {:+.3f}".format(mean, *ci, row["level_gap"])


def write(path, obj):
    path = Path(path)
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False)+"\n", encoding="utf8")


def train(args):
    # Antithetic evolution strategy. Each positive perturbation plays its
    # negative counterpart in BOTH seats. All directions share a seed block.
    rng = random.Random(args.seed)
    w = load(args.initial)
    m = [0.] * DIM
    v = [0.] * DIM
    output = Path(args.out)
    output.mkdir(parents=True, exist_ok=True)
    start = time.monotonic()
    log = {"config": vars(args), "rules_sha256": RULE, "epochs": []}
    games = matches = 0
    steps = args.hands + args.matches
    cursor = args.seed
    for step in range(steps):
        whole = step >= args.hands
        k = step-args.hands if whole else step
        if k == 0:
            m, v = [0.] * DIM, [0.] * DIM
        fraction = k / max(1, (args.matches if whole else args.hands)-1)
        sigma = (.38 if whole else .85) * (1-.45*fraction)
        lr = (.09 if whole else .24) * (1-.63*fraction)
        mode = "match" if whole else "hand"
        pairs = args.full_pairs if whole else args.pairs
        active = 32 if args.legacy else DIM
        directions = [[rng.gauss(0, 1) for _ in range(active)]+[0.]*(DIM-active)
                      for _ in range(args.directions)]
        def offset(direction, scale):
            return [max(-3., min(3., x+scale*y)) for x, y in zip(w, direction)]
        duels = [(offset(z, sigma), offset(z, -sigma)) for z in directions]
        rows = batch(mode, cursor, pairs, args.threads, duels)
        scores = [r["reward"] for r in rows]
        normalizer = max(1e-8, math.sqrt(statistics.mean(s*s for s in scores)))
        for j in range(DIM):
            g = statistics.mean(s*z[j] for s, z in zip(scores, directions))/normalizer
            m[j] = .8*m[j] + .2*g
            v[j] = .95*v[j] + .05*g*g
            update = (m[j]/(1-.8**(k+1))) / (math.sqrt(v[j]/(1-.95**(k+1))) + 1e-6)
            w[j] = max(-2.8, min(2.8, w[j]*(1-.003*lr) + lr*update))
        counts = {name: sum(r[name] for r in rows)
                  for name in ("games","moves","throws","failed","no_trump","candidates")}
        games += counts["games"]
        matches += 2*pairs*args.directions if whole else 0
        tag = f"step-{step+1:03d}"
        (output / (tag+".txt")).write_text(encode(w)+"\n", encoding="ascii")
        elapsed = time.monotonic()-start
        rec = dict(tag=tag, mode=mode, seed=cursor, pairs=pairs, sigma=sigma,
                   lr=lr, rms=normalizer, model=fingerprint(w), **counts)
        log["epochs"].append(rec)
        if (step+1) % args.check_every == 0 or step+1 in (args.hands, steps):
            check = batch("match", args.validation_seed, args.validation_pairs,
                          args.threads, [(w, BASE)])[0]
            print(tag, mode, f"{games:,} games, {matches:,} full matches, {games/max(.001,elapsed):.0f}/s", describe(check), flush=True)
            rec["validation"] = check
        else:
            print(tag, mode, f"{games:,} games", flush=True)
        log.update(games=games, matches=matches, seconds=round(time.monotonic()-start, 3))
        write(output / "training.json", log)
        cursor += pairs


def evaluate(args):
    a, b = load(args.model), load(args.rival)
    def search(name):
        if name=="base":
            return 0, 4
        data=Path(name).read_text(encoding="ascii").split()
        return (int(data[0]),int(data[-1])) if int(data[0]) else (0,4)
    samples, depth = search(args.model)
    if args.samples is not None:
        samples=args.samples
    if args.depth is not None:
        depth=args.depth
    rival_samples, rival_depth = search(args.rival)
    if samples not in (0, *range(2, 129)):
        raise ValueError("Use 0 or 2..128 samples")
    if args.only == "play":
        a[24:32] = b[24:32]
        a[62:] = b[62:]
    elif args.only == "deal":
        samples, depth = rival_samples, rival_depth
        a[:24] = b[:24]
        a[32:62] = b[32:62]
    start = time.monotonic()
    row = batch(args.mode, args.seed, args.pairs, args.threads, [(a, b)], samples, rival_samples, depth, rival_depth)[0]
    elapsed = time.monotonic()-start
    if args.mode != "stress":
        print(args.mode, describe(row))
    print(row["games"],"games,",row["moves"],"moves in",round(elapsed,2),"s")
    write(args.out, dict(config=vars(args), rules_sha256=RULE, a=fingerprint(a,samples,depth),
                         b=fingerprint(b,rival_samples,rival_depth), seconds=round(elapsed,3), **row))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="job", required=True)
    tr = sub.add_parser("train")
    ev = sub.add_parser("eval")
    for s in (tr, ev):
        s.add_argument("--threads", type=int, default=min(os.cpu_count() or 1, 10))
    tr.add_argument("--hands", type=int, default=32, help="single-game epochs")
    tr.add_argument("--matches", type=int, default=8, help="full-match epochs")
    tr.add_argument("--directions", type=int, default=24)
    tr.add_argument("--pairs", type=int, default=256)
    tr.add_argument("--full-pairs", type=int, default=20)
    tr.add_argument("--seed", type=int, default=100000)
    tr.add_argument("--validation-seed", type=int, default=7000000)
    tr.add_argument("--validation-pairs", type=int, default=200)
    tr.add_argument("--check-every", type=int, default=4)
    tr.add_argument("--initial", default="base")
    tr.add_argument("--legacy", action="store_true", help="fit the original 32 parameters only")
    tr.add_argument("--out", default="build/run")
    ev.add_argument("--model", default="models/champion.txt")
    ev.add_argument("--samples", type=int, help="override endgame sampling count for A")
    ev.add_argument("--depth", type=int, choices=range(2,8))
    ev.add_argument("--rival", default="base")
    ev.add_argument("--seed", type=int, default=9000000)
    ev.add_argument("--pairs", type=int, default=2000)
    ev.add_argument("--mode", choices=["match","partner","hand","stress"], default="match")
    ev.add_argument("--only", choices=["play","deal","all"], default="all")
    ev.add_argument("--out", default="build/eval.json")
    options = parser.parse_args()
    if options.job == "train":
        train(options)
    else:
        evaluate(options)
