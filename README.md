# Double Up · AI match review

English | [简体中文](README.zh-CN.md) · [Game rules](RULES.md) · [中文规则](RULES.zh-CN.md) · [Training report](reports/README.md)

Double Up is a four-player, two-deck trick-taking game. Partners sit opposite each other and race from level 3 to **past the ace**. Replay a full AI match, try a different move from the same deal, or record a game from your own seat and review each decision.

## Quick start

The **game interface is in Simplified Chinese**. The table below pairs the on-screen labels with their English meanings.

On Windows, install Python 3.10 or later and the MSVC x64 C++ tools and Windows SDK from Visual Studio. Double-click **[start game.cmd](start%20game.cmd)**. The launcher builds any missing engines, starts a local server and opens [AI Matches](http://127.0.0.1:18765/). Trained weights are included. Close the console window to shut down the server.

| Top-left menu | What you can do |
| --- | --- |
| AI 对局 · AI Matches | Watch the AI play, inspect its candidates and replay a different move. |
| 手动记牌 · [Record Game](http://127.0.0.1:18765/manual.html) | Enter your own hand and the public plays, then compare your decisions with the AI's. |
| 游戏规则 · Rules | Search the Chinese rulebook or jump to a chapter. Enter advances to the next match and Esc closes the panel. Opening it pauses playback and preserves your selection. |

For a preview without installing anything, open [web/index.html](web/index.html) from a local copy of the repository. The sample match, notes, rules and replay imports work offline. Creating matches, trying alternatives and rating a recorded game require the local server. Game data stays on your computer.

![Double Up replay showing the first trick, the four hands and three candidate plays](docs/replay.png)

## Record a game from your seat

1. Set the level (3 through A), the final trump suit or no-trump, and the dealer. Enter the attackers' level to calculate advancement. You sit at the bottom, opposite your partner.
2. Enter your 25 cards after the last burial. Click the same card twice for a pair. To explore, choose **填入示例手牌** to fill in a sample hand. You can also log declarations and kitty changes. If you buried the final kitty, enter those eight cards or choose them from all 33.
3. Select **开始记牌**. Click your hand on your turn and the card grid on everyone else's turn. Press Enter or the confirm button. You see your remaining cards, the other players' card counts and the public plays. For a failed throw, select the forced lead first, then choose **甩错记录** to enter the returned cards and penalty.
4. Click any recorded play or probability bar to revisit it. The arrow keys step through the game. You can undo, redo, correct a play or start a separate copy at that point. At the end, jump to the lowest-rated decision. Records are saved in this browser under **我的牌谱**. Import JSON on the page that exported it, since manual games and AI matches have different formats.

### How ratings work

The engine uses the information available at the time of your decision. It samples 192 possible layouts of the hidden cards, respecting hand sizes and known voids. It plays out your move and up to four AI alternatives on those same layouts. If you entered the final kitty you buried, it compares that choice with the AI's selection from the same 33 cards. Earlier declarations and other players' actions are recorded without ratings.

Defenders aim to keep the attackers below 80 points. Attackers aim to reach at least 80. The chart estimates the probability of achieving that goal in **this game**. It also reflects other players' intervening moves and simulation noise. These estimates have not been calibrated against human play.

**Play rating = 100 − the percentage-point gap between your move and the best candidate tested.** If your move scores 62% and the best candidate scores 70%, your rating is 92. A rating of 100 means no tested move scored higher. Forced plays are excluded from the average.

## Explore an AI match

The default match uses seed 42. Seats A and C (甲丙) use the trained AI. B and D (乙丁) use the fixed-rule baseline.

### Try the last trick of game 5

With the local server running, [jump to game 5, trick 16](http://127.0.0.1:18765/#seed=42&game=5&trick=16&play=1). A holds ♥5, two ♣5s, a pair of low jokers and a high joker. At level 5 in no-trump, the pair of ♣5s and the low jokers form a tractor. The original six-card throw captures the kitty at 8×. Choose **改打** next to the single ♣5 to try leading it instead.

| Lead | Kitty bonus | Final score | A and C advance |
| --- | ---: | ---: | --- |
| All six trumps | 40 × 8 | 435 | 7 → 10 |
| Single ♣5 | 40 × 4 | 275 | 7 → 10 |

Both lines collect 115 points in tricks. The kitty changes the score by 160 points, yet both teams' final levels are the same because 10 is a mandatory stop.

### Replay controls

| Task | Controls |
| --- | --- |
| Navigate | Choose a game at the top left, click a play in the right panel or drag the timeline. |
| Play back | Space toggles playback. Left and right move one play. Up and down move one trick. Home returns to declarations, End shows scoring and F toggles full screen. |
| Change seats | Use the perspective menu at the top right. A single-seat view hides other hands, private candidates and unseen kitty cards. Click a seat to inspect its remaining cards. |
| Try an alternative | Choose **改打** for a listed move or **自选牌** to select your own. The engine checks legality and lets the AI finish the game. A throw may fail. Switch between the original and alternative to compare. |
| Take notes | Press B. Save an empty note for a bookmark. A browser bookmark for the original game also preserves the position and perspective. |
| Save or share | **导出** exports the original match with all hands, kitty cards, AI candidates and notes. Alternative lines are excluded. Imported matches are view-only. |
| Start a match | Choose **新对局**, select policies for both teams and enter a seed. The same version, policies and seed reproduce the match. |

The AI's **preference scores** rank up to four candidates for the current decision. They do not measure win probability. You can try other legal plays after the declaration and burial phases. The comparison shows what happened on this particular deal.

## Training and evaluation

Two rounds of CPU self-play trained 64 policy parameters across **3,224,048 games**, including 44,544 complete matches during fine-tuning. With six or fewer cards left, the policy compares candidate plays across 16 hidden-card layouts sampled from information available to that seat.

Across 2,000 held-out seeds with seats swapped, the trained team won **3,506 of 4,000 matches (87.65%)**. The fixed-rule team won 494 (12.35%). A paired bootstrap over seeds gives a 95% interval of 86.70% to 88.60% for the trained team. Human players and external engines have yet to be tested. See the [training report](reports/README.md) for raw results and reproduction commands.

## Development

The engine uses C++17. The launcher tries Miniconda in your home directory first, then `python` on your `PATH`. Compiled files go in `build/`. From the repository root, run the following commands to rebuild, test and launch the server.

```powershell
./build.ps1 all
python -m unittest discover -s tests -v
python review.py
```

The optional browser tests, `python tests/manual_ui.py` and `python tests/ui_smoke.py`, require Playwright and its Chromium browser. The application, training and evaluation use only the Python standard library and the local C++ executables.

Code, command-line output and engine messages use English. Simplified Chinese display text lives in `web/locales/`. After editing [the Chinese rules](RULES.zh-CN.md), run `python tools/build_rules.py` to refresh the offline rulebook and update the [English rules](RULES.md) to match.

| Files | Purpose |
| --- | --- |
| `src/deal.cpp` | Dealing, declarations, kitty burial and simultaneous challenges |
| `src/rules.cpp` | Ranking, grouping, following suit, trick winners and kitty multipliers |
| `src/engine.cpp` | Match progression, validation, scoring, logs and alternative plays |
| `src/strategy.cpp`, `src/search.cpp` | Candidate ranking and endgame search |
| `src/manual.cpp`, `src/estimate.cpp`, `src/simulate.h` | Single-seat validation, hidden-card sampling and decision ratings |
| `src/main.cpp`, `train.py` | Parallel self-play, checkpoints, seat-swapped evaluation and confidence intervals |
| `review.py`, `web/` | Local server and replay interface |

Released under the [MIT License](LICENSE).
