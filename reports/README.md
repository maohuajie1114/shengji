# Double Up training and evaluation report

English | [简体中文](README.zh-CN.md)

The released model is [champion.txt](../models/champion.txt), version `cf1278c466b4`. These win rates measure relative performance under this repository’s rules engine, simulated timing and listed opponents.

## Full matches on held-out seeds

For each seed, both teams start at level 3 and play until one team advances past A. The team under evaluation plays seats A and C in the first match, then B and D in the second. Both matches use the same shuffle and timing streams for each game number. The players’ decisions can change the dealer, trump and match length.

Each seed contributes a win fraction of 0, 0.5 or 1 across its two matches. We computed 95% percentile intervals from 5,000 bootstrap samples, resampling seeds with replacement and keeping both matches together. No unfinished matches were discarded. An illegal move or a match that remains undecided after 512 games stops the entire batch with an error.

All win rates refer to **the first team listed**. In the first comparison, the final AI won 3,506 matches (87.65%) and the fixed baseline won 494 (12.35%).

| Matchup and raw data | First seed | Matches | First team’s match win rate | 95% interval | Mean final level gap |
| --- | ---: | ---: | ---: | --- | ---: |
| [Final AI vs. fixed baseline](baseline.json) | 9000000 | 4000 | 87.65% | 86.70% – 88.60% | +5.15 |
| [Final AI vs. first training run](previous.json) | 9100000 | 2000 | 75.15% | 73.45% – 76.80% | +3.33 |
| [Final AI and one baseline partner vs. two baseline players](partner.json) | 9200000 | 2000 | 73.45% | 71.70% – 75.15% | +2.97 |
| [Final AI vs. the same weights with search off](policy.json) | 9300000 | 2000 | 64.40% | 62.60% – 66.25% | +1.80 |
| [AI declarations, overcalls and burial only vs. baseline](deal-only.json) | 9500000 | 2000 | 57.95% | 56.10% – 59.85% | +0.92 |
| [AI card play and endgame search only vs. baseline](play-only.json) | 9500000 | 2000 | 78.15% | 76.55% – 79.75% | +3.55 |

The fixed baseline uses a heuristic policy with all adjustable weights set to zero and search disabled. It considers trump length, creating voids, preserving pairs, feeding points to a partner and beating the current winning play. All policies share the same candidate generator.

In the partner test, the AI replaces one baseline player. The parity of the seed determines which of the two teammates it replaces. With four baseline players, replaying the same deals from opposite sides always yields 50%. Replacing one seat raised the team’s win rate by 23.45 percentage points. This test covered only one partner policy. The last two comparisons use the same seeds to isolate different parts of the AI. Their gains cannot be added together.

In the raw JSON, `wins` records how many of the two matches the first team won for each seed. In match evaluations, `games` counts individual games and `failed` counts failed throws. A failed throw is a legal attempt. The leader takes back the extra cards and incurs the prescribed penalty.

A separate [stress test with mixed policies](stress.json), including random play, checked card conservation, legality and scoring across 10,000 games and 691,668 plays. Its win field tracks only which side deals next and does not measure playing strength.

## Training and model selection

Training used the original Chinese Double Up rules, whose SHA-256 was `a69fadea1025dace8b20012294fde4dbe9084e6170474fdac1f96abb7856489f`. This hash identifies the supplied file before the addition of language links and the replacement of illustrations with text card examples in the [English rules](../RULES.md) and [Chinese rules](../RULES.zh-CN.md).

The simulator uses independent timing for dealing cards and responding to declarations. In the first game, players race to declare. In later games, the designated dealer waits for a full hand before choosing a suit. Players challenging for the kitty decide simultaneously against the declaration standing at the start of that round. Strength decides the winner, with an independent arrival order breaking ties. If two vulnerable groups in a failed throw have the same length and strength, the group with the lowest card ID becomes the actual lead.

The model uses interpretable feature scores and an evolution strategy with mirrored perturbations. Each update samples several directions and pits the positively and negatively perturbed policies against each other in self-play. The policies exchange sides on the same deals. Differences in returns estimate the update direction, which is normalized with moving estimates of the first and second moments. Training ran on a local CPU without human game data or a GPU. The GRU value network proposed in the design draft was never trained.

| Run | Single-game training | Full-match training | Total games | Weights |
| --- | ---: | ---: | ---: | --- |
| [First](training-1.json) | 393,216 games | 7,680 matches | 538,033 | [32 adjustable parameters](../models/first.txt) |
| [Second](training-2.json) | 2,064,384 games | 36,864 matches | 2,686,015 | [Expanded to 64 parameters](../models/policy.txt) |

In single-game training, the reward starts with the difference in levels gained. Add 0.25 if the team deals next or subtract 0.25 if the opponents do, then divide by 5.25. A game that ends the match instead yields +1 for a win or −1 for a loss. Full-match training optimizes only the final outcome.

The first run trained leads, responses, declarations, overcalls and burial. The second added interactions involving voids, exposed cards, seat order, passing points to a partner and saving cards for the last trick. The two runs produced 214,345,700 plays. Repeating the first run gave identical weights. The training totals exclude that repeat.

Development checks used seeds starting at 7000000 for every batch. Endgame model selection used separate sequences starting at 7300000 and 7400000. With four cards left, we tried [8](search-dev.json), [16](search16-dev.json) and [32](search32-dev.json) rollouts. We then started search at [six cards](depth6-dev.json) and tested [seven cards against six](depth7-dev.json). The seven-card version won 50.67% of their head-to-head matches. Its interval included 50%, so we retained the less expensive six-card version. Model selection and the final comparisons used separate data.

Each player sees their own hand, public information and the current kitty if they buried it. Search samples weighted assignments of unseen cards to the other three hands and the unknown kitty, respecting remaining hand sizes and publicly revealed voids. Previously exposed cards receive soft weights because they may have been buried. If another player has since taken and reburied the kitty, the model has no feature for the earlier contents.

All candidate plays face the same sampled deals. Each seat then plays out the game with recursive search disabled. Search considers actual level gains, match outcome, the next dealer and a small weight on the score margin.

Lead candidates include singles, pairs, all tractors and selected throws. For a response, the engine resolves mandatory follow requirements first and caps the number of optional completions at 64. The evaluation does not exhaust every legal throw. There is no benchmark against human players.

## Reproduction

Run the following commands from the repository root. Each training run saves its weights and log. The released model remains unchanged by default. The second run starts from the final step of the first.

```powershell
./build.ps1 all
python train.py train --legacy --out build/run1
python train.py train --out build/run2 --initial build/run1/step-040.txt --seed 200000 --hands 56 --directions 48 --pairs 384 --matches 12 --full-pairs 32 --validation-pairs 500 --check-every 8
python train.py eval --model build/run2/step-068.txt --samples 16 --depth 6 --out build/reproduced.json
python train.py eval --rival models/first.txt --seed 9100000 --pairs 1000 --out build/previous.json
python train.py eval --mode partner --seed 9200000 --pairs 1000 --out build/partner.json
python train.py eval --rival models/policy.txt --seed 9300000 --pairs 1000 --out build/no-search.json
python train.py eval --mode stress --seed 9400000 --pairs 5000 --out build/stress.json
python train.py eval --only deal --seed 9500000 --pairs 1000 --out build/deal.json
python train.py eval --only play --seed 9500000 --pairs 1000 --out build/play.json
```

The first integer in a model file is the sample count. A value of 0 disables search. The next 64 numbers are the weights. If search is enabled, the last value sets the hand size at which search starts. After replacing the released weights, run `python review.py --sample` to refresh the offline example. Historical JSON replays use the recorded actions regardless of any change to the weights.
