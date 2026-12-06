# Methodology — rubiks-cube-solver-01 run 20261206

## The model

The core is Herbert Kociemba's two-phase algorithm, written from scratch for this entry:

- **Phase 1** walks the cube into the subgroup H where every corner and edge is oriented and
  the four middle-slice edges sit in the middle layer.
- **Phase 2** finishes inside H with quarter turns of U and D and half turns of the other
  faces.
- **The search** runs phase 1 by iterative deepening and tries the shortest phase-2
  completion for every phase-1 path it reaches, keeping the shortest solution it finds until
  a fixed node budget is spent.

**Three axes.** The same physical cube is solved three times: once as given, once rotated
about the F axis (U -> R) and once about the R axis (U -> F). A whole-cube rotation changes
which pair of faces plays the U/D role in the phase-1/phase-2 split, so each axis explores a
different family of short solutions, and the shortest of the three wins. The rotations are
derived from 3D geometry in `rotate.mjs`: each facelet has a 3D position and an outward
normal, and a rotation moves both, which fixes the facelet permutation exactly; colours
rename by the face map because a sticker's letter is its old face's letter renamed to the
face it moved to. A solution found on a rotated axis is mapped back to the original frame
(a move on rotated face G turns the original face that G came from).

Only three distinct axes exist for a two-phase split: the split is fixed by which pair of
opposite faces plays U/D, and there are three such pairs. Rotating about the U axis itself
only renames the side faces and leaves the search unchanged (the phase-1 distances and the
phase-2 move set are properties of the physical state, invariant under that relabelling),
so a "six-view" search would re-run the same search three times over. The three axes here
already cover every distinct split.

**Cross-axis bound.** A later axis is only allowed to accept a solution strictly shorter
than the best found so far (`solve(cube, nodeBudget, maxLen)` starts its best length at
`maxLen`), so it never wastes nodes re-proving a length it already has.

**Budget policy.** The whole set shares 300,000,000 search nodes. Each cube takes an equal
share of what is left, split equally across the three axes, and an axis that finishes early
hands its spare nodes to the next axis inside the same cube. A cube solved in 16 moves or
fewer is left alone: at or under par for most scrambles, the chance of one more move is
small, and the nodes buy more on a cube still sitting at 19 or 20. The budget counts
nodes, never the clock, so two runs answer byte for byte the same.

## Coordinates and tables

All coordinates are read off the cubie model in `cube.mjs` (faces U R F D L B; corners URF
UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR; a move number is
face*3 + power, 0 quarter clockwise, 1 half, 2 quarter counter-clockwise):

| coordinate | meaning | range |
| --- | --- | --- |
| twist | corner orientations of the first seven corners, base 3 | 0..2186 |
| flip | edge orientations of the first eleven edges, base 2 | 0..2047 |
| slice | where the four middle-slice edges sit, and in what order | 0..11879 |
| corner6 | the first six corners, where they sit and in what order | 0..20159 |
| edge6 | the first six edges, where they sit and in what order (inside H only) | 0..20159 |
| edge3a / edge3b | the first three / next three edges, anywhere on the cube | 0..1319 each |
| parity | whether the corner permutation is odd | 0..1 |

The slice coordinate splits into a set (which four slots hold slice edges, 0..494) and an
order (how the four slice edges are arranged in them, 0..23): slice = set*24 + order. In H
the set is always the four middle slots, so phase 2 only moves the order. The edge
coordinate is tracked as two three-edge halves through phase 1 and merged on entry to
phase 2 through a 336x336 table (inside H each half stays under 336, since its three edges
sit in the eight top/bottom slots).

Pruning tables are exact breadth-first distances, built at run time in about two seconds:
twist x slice-set and flip x slice-set for phase 1; corner6 / edge6 x slice-order x parity
for phase 2. The move tables for every coordinate are built the same way. No tables are
shipped; everything is rebuilt from the code on every run.

## Worked examples (verified against the kit scorer)

Scoring per instance: 200 + 800 x (par / moves)^2 points, par = scramble length - 2.
The scorer multiplies each instance's points by 1,000 and the set score is 1,000 x the
mean of the points.

- Practice i001: par 16 (scramble length 18), our solution 21 moves.
  200 + 800 x (16/21)^2 = 200 + 800 x 0.5805 = 200 + 464.399 = 664.399 points,
  which the scorer reports as 664,399. Exact match.
- Practice i005: par 16, our solution 19 moves.
  200 + 800 x (16/19)^2 = 200 + 800 x 0.7091 = 200 + 567.313 = 767.313 points,
  which the scorer reports as 767,313. Exact match.
- Set E i009: par 16, our solution 16 moves, at par: 200 + 800 x 1 = 1,000 points,
  which the scorer reports as 1,000,000. Exact match.

## Measured results

Scores are the kit scorer's totals over 10 instances. Practice is the kit's practice
set; sets E and F are freshly drawn from the kit's generator with random seeds
(recorded in `~/workspace/makefun/work/rubik-r3/seeds.txt`), never used for tuning.
The house baseline is the kit's own two-phase 1.0.0, run on the same sets.

| set | this entry | house baseline | margin | mean moves (entry / baseline) |
| --- | --- | --- | --- | --- |
| practice | 682,179 | 585,405 | +96,774 | 19.4 / 21.7 |
| fresh E | 717,623 | 596,610 | +121,013 | 18.8 / 21.4 |
| fresh F | 703,512 | 588,097 | +115,415 | 19.1 / 21.6 |
| mean | 701,105 | 590,037 | +111,067 | 19.1 / 21.6 |

Every instance is answered on every set (no empty solutions). A run takes about 16
seconds of the 60-second wall budget.

**Determinism check.** The budget counts search nodes, never the clock, and the whole set
shares one node budget with an equal split of what is left, so two runs on one set answer
byte for byte the same. Verified by running the entry twice on the practice set and
diffing the outputs: identical, and identical to the scored run.

**Correctness check.** The cubie model was cross-checked against the kit's own Cube class:
the derived quarter-turn tables equal the kit's BASIC tables for all six faces, facelet
round-trips hold on all 30 cubes in the practice and fresh sets, and 400 random move
sequences (length 1–40) give the same facelet string as the kit class, with every
sequence followed by its inverse returning to solved. The check script lives in
`~/workspace/makefun/work/rubik-r3/crosscheck.mjs` (not part of the entry).

## Experiments run for this round (all measured with the kit scorer)

- **Budget curve** (prior round's design, new practice set): 600M nodes 697,332 in 33.6 s;
  300M nodes 682,179 in 17.9 s. The curve flattens fast: 400M to 500M gave an identical
  practice score (691,800) at the old axis split.
- **Axis split** at 400M nodes: equal thirds 692,470 / 732,150 / 703,512 (practice / E /
  F, mean 709,377) vs 50/25/25 691,800 / 717,623 / 703,512 (mean 704,312). Equal thirds
  wins by 5,065 on the mean, driven by set E (+14,527); the axes are symmetric a priori
  (the cube's orientation is random), so an equal split is also the principled choice.
  Adopted.
- **Early stop** (skip later axes once a cube reaches 16 moves): no effect on practice
  (no cube reached 16 after axis 0 there); kept, since it can only hand nodes to harder cubes.
- **Node profile** (instrumented run): phase 1 is 99%+ of all node visits; every axis
  exhausts its budget. The search is phase-1-throughput-bound, not phase-2-bound.
- **Premoves / G1-sandwich (analysed, not adopted):** a premove P plus a two-phase
  solution Q of the premoved cube is still a two-phase solution of the original cube
  (P+Q's phase-1 part is P followed by Q's phase-1 part), so premoves only help by
  reaching a longer phase-1 depth for one fixed prefix. A premove trial needs ~5–10M
  nodes to reach the phase-1 depth where a 16–17-move total lives, and with 18
  length-1 premoves that would consume the whole per-cube budget for an expected
  fraction of a hit per cube. At this entry's JS throughput the nodes buy more in the
  main three-axis search. The top entries' premove tails ride on WASM throughput this
  entry does not have.
- **Budget choice (the timeout lesson):** the prior round's 600M-node run took ~32 s
  locally and its final was rejected on a grade-run timeout, so the grader's CPU is
  materially slower than this machine. At 400M the mean over the three sets is 709,377
  (wall ~22 s) and at 300M it is 701,105 (wall ~16 s): the 8,272 points do not change
  any outcome (both beat the baseline by over 110,000 and both sit far below the paid
  places — in the prior run the top 10 all scored above 817,000), while the shorter wall is the
  difference between a scored entry and zero on a slow grader. 300M adopted.

## Verification method

Every solution is verified by the kit's own scorer (`program/scorer/score.ts`), which
replays each solution's moves on the scrambled cube and checks it reaches the solved
state before awarding points for length. The practice and fresh-set scores above are all
scorer outputs, not the solver's self-report. The entry was also checked with
`node --check` on every `.mjs`/`.ts` file before running.
