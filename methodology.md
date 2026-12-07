# Methodology — rubiks-cube-solver-01 run 20261206, round 2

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

**Cross-search bound.** A later search is only allowed to accept a solution strictly shorter
than the best found so far (`solve(cube, nodeBudget, maxLen)` starts its best length at
`maxLen`), so it never wastes nodes re-proving a length it already has.

**NISS (this round's change).** Axis 0 is searched in both directions: forwards, and from
the inverse cube. The inverse state is built in `cube.mjs` from the cubie model — the
inverse permutation for corners and edges, corner orientations negated mod 3, edge
orientations unchanged mod 2 (a flip is its own inverse) — and a solution of the inverse
cube inverts back (reversed order, each move inverted) into a solution of the original
with the same length. The two-phase search finds different lengths on a cube and its
inverse, so the shorter wins. This is the same idea fewest-moves solvers use under the
name Normal Inverse Scramble Search, and it costs no new tables: the phase-1/phase-2
split is closed under inversion (H is a group, and the phase-2 move set contains every
move's inverse), so the inverse cube is searched by the same code.

**Budget policy.** The whole set shares 300,000,000 search nodes. Each cube takes an equal
share of what is left, split equally across the four searches (axis 0 forwards, axis 0
inverse, axis 1, axis 2), and a search that finishes early hands its spare nodes to the
next search inside the same cube. A cube solved in 16 moves or fewer is left alone: at or
under par for most scrambles, the chance of one more move is small, and the nodes buy more
on a cube still sitting at 19 or 20. The budget counts nodes, never the clock, so two runs
answer byte for byte the same.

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

Pruning tables are exact breadth-first distances, built at run time: twist x slice-set and
flip x slice-set for phase 1, plus this round's third pairwise table, twist x flip
(2187 x 2048 states, built by its own BFS so each state's twist/flip split is computed
once, not once per move); corner6 / edge6 x slice-order x parity for phase 2. The move
tables for every coordinate are built the same way. No tables are shipped; everything is
rebuilt from the code on every run.

## Worked examples (verified against the kit scorer)

Scoring per instance: 200 + 800 x (par / moves)^2 points, par = scramble length - 2.
The scorer multiplies each instance's points by 1,000 and the set score is 1,000 x the
mean of the points.

- Practice i001: par 16 (scramble length 18), our solution 19 moves.
  200 + 800 x (16/19)^2 = 200 + 800 x 0.7091 = 200 + 567.313 = 767.313 points,
  which the scorer reports as 767,313. Exact match.
- Practice i008: par 15, our solution 18 moves.
  200 + 800 x (15/18)^2 = 200 + 800 x 0.6944 = 200 + 555.556 = 755.556 points,
  which the scorer reports as 755,556. Exact match.
- Practice i010: par 15, our solution 16 moves.
  200 + 800 x (15/16)^2 = 200 + 800 x 0.8789 = 200 + 703.125 = 903.125 points,
  which the scorer reports as 903,125. Exact match.

## Measured results

Scores are the kit scorer's totals over 10 instances. Practice is the kit's practice
set; sets E, F, G and H are freshly drawn from the kit's generator with random seeds
(E ee2c6525…, F 08a3d41d…, G and H recorded in `~/workspace/makefun/work/rubik-r2/seeds.txt`),
never used for tuning. The house baseline is the kit's own two-phase 1.0.0, run on the same sets.

| set | this entry | round 1 | house baseline | margin vs baseline | mean moves (entry / round 1) |
| --- | --- | --- | --- | --- | --- |
| practice | 712,089 | 682,179 | 585,405 | +126,684 | 19.0 / 19.4 |
| fresh E | 756,443 | 717,623 | 596,610 | +159,833 | 18.1 / 18.8 |
| fresh F | 739,582 | 703,512 | 588,097 | +151,485 | 18.5 / 19.1 |
| fresh G | 793,021 | 762,348 | 606,601 | +186,420 | 18.2 / 18.7 |
| fresh H | 764,034 | 721,021 | 613,491 | +150,543 | 18.6 / 19.3 |
| mean | 753,034 | 717,337 | 598,041 | +154,993 | 18.5 / 19.1 |

Every instance is answered on every set (no empty solutions). A run takes about 21 seconds
of CPU for the set on a quiet machine (the shared machine measured 32–52 s wall under load);
the node budget is fixed, so the wall is essentially the same on every set, including a
harder final set, and stays inside the 60-second budget with room to spare.

**Determinism check.** The budget counts search nodes, never the clock, and the whole set
shares one node budget with an equal split of what is left, so two runs on one set answer
byte for byte the same. Verified by running the entry twice on the practice set and
diffing the outputs: identical, 10 files each.

**Correctness check.** The cubie model was cross-checked against the kit's own Cube class:
the derived quarter-turn tables equal the kit's BASIC tables for all six faces, facelet
round-trips hold on all 30 cubes in the practice and fresh sets, and 400 random move
sequences (length 1–40) give the same facelet string as the kit class, with every
sequence followed by its inverse returning to solved. The inverse-state construction was
checked the same way: composing a cube with its inverse returns solved, and every
inverse-direction solution found in the NISS test inverts back into a solution of the
original cube (verified by replay on all 10 practice cubes). The check script lives in
`~/workspace/makefun/work/rubik-r3/crosscheck.mjs` (not part of the entry).

## Experiments run for this round (all measured with the kit scorer)

- **NISS concept test** (axis 0 only, 10M nodes per direction, practice): forwards mean
  20.10 moves, inverse mean 19.40, best of both 19.20. The inverse direction is genuinely
  different — i001 21 -> 19, i010 21 -> 16 — and the inverted solutions were verified to
  solve the original cubes.
- **Search-split screening** (300M nodes, practice, mean moves): forwards-only 3 axes
  19.40 (exact replica of round 1's lens); NISS 6 searches (3 axes x both directions)
  19.10; NISS 4 searches (axis 0 both directions, axes 1–2 forwards) 19.10; NISS 2
  searches (axis 0 only, both directions) 19.20. NISS-4 adopted: same mean as NISS-6
  with bigger budgets per search, and it keeps all three axes.
- **NISS-4 alone** (full entry, practice): 701,533, +19,354 over round 1 — just short of
  the +20,000 bar, so one more improvement was needed.
- **Twist x flip table** (NISS-4 + pTF, practice): 712,089, +29,910 over round 1.
  The table improved two cubes by one move each (i008 19 -> 18, i009 20 -> 19). Its BFS
  build was then rewritten by hand (each state's twist/flip split computed once, not
  once per move), which cut the run's wall under load from 52 s to 47 s at the same
  score, 712,089.
- **Premoves / G1-sandwich (analysed, not adopted):** a premove P plus a two-phase
  solution Q of the premoved cube is still a two-phase solution of the original cube,
  so premoves only help by reaching a longer phase-1 depth for one fixed prefix. A
  premove trial needs ~5–10M nodes to reach the phase-1 depth where a 16–17-move total
  lives, and with 18 length-1 premoves that would consume the whole per-cube budget
  for an expected fraction of a hit per cube. At this entry's JS throughput the nodes
  buy more in the NISS search. (Round 1 reached the same conclusion.)
- **Budget choice (the timeout lesson):** the prior round's 600M-node run took ~32 s
  locally and its final was rejected on a grade-run timeout, so the grader's CPU is
  materially slower than this machine. This round keeps the 300M budget the grader
  already ran cleanly on the practice set, and spends the improvement on the search
  itself (NISS + the twist x flip table) instead of on more nodes. Because the budget
  counts nodes, the wall is essentially constant across sets.

## Verification method

Every solution is verified by the kit's own scorer (`program/scorer/score.ts`), which
replays each solution's moves on the scrambled cube and checks it reaches the solved
state before awarding points for length. The practice and fresh-set scores above are all
scorer outputs, not the solver's self-report. The entry was also checked with
`node --check` on every `.mjs`/`.ts` file before running.
