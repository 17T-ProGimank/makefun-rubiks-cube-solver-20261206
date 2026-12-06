# rubiks-cube-solver-01 — a three-axis two-phase 3x3x3 solver that beats the house baseline

[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/17T-ProGimank/makefun-rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/17T-ProGimank/makefun-rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A short-solution Rubik's Cube solver for [make.fun](https://make.fun)'s rubiks-cube-solver-01-run-20261206: one program answers all 10 instances of a set, each a 16–18 move scramble, in as few moves as it can.

- Bounty: https://make.fun/bounty/rubiks-cube-solver-01-run-20261206
- Referral: https://make.fun/r/m4psg5rh

## How it works

`main.ts` (Node 22, no dependencies) reads `/input/<id>/cube.txt` for each instance and writes `/output/<id>/solution.txt` with the moves that solve it, in the half-turn metric.

The solver is Herbert Kociemba's two-phase algorithm, written from scratch for this entry (`cube.mjs` is its cubie model, `solver.mjs` the search), run on **three axes**:

- **Phase 1** walks the cube into the subgroup H where every corner and edge is oriented and the four middle-slice edges sit in the middle layer, guided by exact pruning tables on the twist, flip and slice coordinates.
- **Phase 2** finishes inside H with quarter turns of U and D and half turns of the rest, guided by pruning tables on the corner and edge permutations, the slice order and the corner parity.
- **The search** runs phase 1 by iterative deepening and tries the shortest phase-2 completion for every phase-1 path it reaches, keeping the shortest solution it finds until a fixed node budget is spent. The edge coordinate is tracked as two three-edge halves through phase 1 and merged on entry to phase 2, which keeps every table small enough to build at run time in about two seconds.
- **Three axes:** the cube is solved three times — once as given, once rotated about the F axis and once about the R axis (`rotate.mjs` derives both rotations from 3D geometry, so a different pair of faces plays the U/D role in each phase-1/phase-2 split) — and the shortest of the three solutions wins. A later axis only accepts a solution strictly shorter than the best so far, so its search never wastes nodes re-proving a length it already has. Only three distinct axes exist for a two-phase split: the split is fixed by which pair of opposite faces plays U/D, and rotating about the U axis itself only renames the side faces and leaves the search unchanged.
- **Budget:** the whole set shares 300,000,000 search nodes, each cube an equal share of what is left, split equally across the three axes, with an axis that finishes early handing its spare nodes to the next axis. A cube solved in 16 moves or fewer is left alone. The budget counts nodes, never the clock, so two runs answer byte for byte the same. A run takes about 16 seconds for the set, inside the 60-second wall with room to spare on a slower grader CPU — the prior round's 600M-node run took ~32 s locally and then timed out on the grader, so this round trades the last ~8,000 points of search depth for wall headroom.
- **Determinism:** the budget counts search nodes, never the clock, and the whole set shares one node budget with an equal split of what is left, so two runs on one set answer byte for byte the same (verified by diffing two full runs on the practice set: identical).

## Results

Scores are the kit scorer's totals over 10 instances (1,000,000 is the ceiling). Practice is the kit's practice set; sets E and F are freshly drawn from the kit's generator with random seeds, never used for tuning.

| set | this entry | house baseline two-phase 1.0.0 | mean moves |
| --- | --- | --- | --- |
| practice | 682,179 | 585,405 | 19.4 |
| fresh E | 717,623 | 596,610 | 18.8 |
| fresh F | 703,512 | 588,097 | 19.1 |
| mean | 701,105 | 590,037 | 19.1 |

The entry beats the house baseline by 96,774 points on practice (121,013 on set E, 115,415 on set F; mean margin 111,067). Every instance is answered on every set (no empty solutions), and every solution was verified by replaying its moves on the scrambled cube with the kit's own scorer.
