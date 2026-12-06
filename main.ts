// Rubiks-cube-solver-01 run 20261206: one program answers a set of ten scrambled
// 3x3x3 cubes. It reads /input/<id>/cube.txt (a 54-letter facelet string, Kociemba
// order U R F D L B) and writes /output/<id>/solution.txt, a space-separated move
// string in the half-turn metric. Outside a container MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR stand in for /input and /output. The search budget is counted
// in nodes, never the clock, so two runs answer byte for byte the same.
//
// Three axes: the cube is solved three times — once as given, once rotated about the
// F axis and once about the R axis (whole-cube rotations, so a different pair of
// faces plays the U/D role in each phase-1/phase-2 split) — and the shortest of the
// three solutions wins. A later axis only accepts a solution strictly shorter than
// the best so far, so its search never wastes nodes re-proving a length it already has.
//
// Budget policy (this round's change vs the prior round, whose 600M-node run took
// ~32 s locally and then timed out on the grader's slower CPU): the whole set gets
// TOTAL_NODES nodes, each cube an equal share of what is left, and inside a cube the
// first axis takes half the share, the second half of what is left, the third the
// rest — so an axis that finishes early hands its spare nodes to the next axis
// instead of to a later cube only. Once a cube is solved in 16 moves or fewer it is
// left alone: at or under par for most scrambles, the chance of one more move is
// small, and the nodes buy more on a cube still sitting at 19 or 20.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, moveName, parseMoves, toFacelets } from './cube.mjs';
import { ROT_X, ROT_Z, mapBack, relabel } from './rotate.mjs';
import { initTables, solve } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The whole set's search budget, in nodes: the table build is outside it, and each
// cube takes an equal share of what is left, so a cube the search finishes early on
// hands its spare nodes to the cubes still to come. Node counts are deterministic,
// so the split is too. Sized so a full run takes about 16 seconds on this machine:
// the prior round's 600M-node run took ~32 s locally and then timed out on the
// grader's slower CPU, so this round trades the last ~8,000 points of search depth
// (measured: 701,105 mean over practice + two fresh sets at 300M vs 709,377 at
// 400M) for a wall with room to spare on a slower grader.
const TOTAL_NODES = 300_000_000;
// Once a cube's best solution is this short, later axes are skipped for it.
const EARLY_STOP_LEN = 16;
// The first axis takes this fraction of the cube's share; the second takes half of
// what is left, the third the rest.
const AXIS0_NUM = 1;
const AXIS0_DEN = 3;

initTables();
const ids = readdirSync(I).sort();
let remaining = TOTAL_NODES;
for (let k = 0; k < ids.length; k++) {
  const id = ids[k];
  const share = Math.floor(remaining / (ids.length - k));
  let cubeBudget = share;
  let moves = null;
  let used = 0;
  try {
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube !== null) {
      // Axis 0: the cube as given. Axes 1 and 2: the same physical cube, relabelled
      // by a whole-cube rotation, solved with the best length so far as a strict
      // upper bound, then mapped back to the original frame.
      const axes = [null, ROT_Z, ROT_X];
      for (let a = 0; a < axes.length; a++) {
        if (a > 0 && moves !== null && moves.length <= EARLY_STOP_LEN) break;
        if (cubeBudget <= 0) break;
        const budget =
          a === 0
            ? Math.floor((cubeBudget * AXIS0_NUM) / AXIS0_DEN)
            : a === axes.length - 1
              ? cubeBudget
              : Math.floor(cubeBudget / 2);
        const rot = axes[a];
        const target = rot === null ? cube : fromFacelets(relabel(toFacelets(cube), rot));
        const found = solve(target, budget, moves === null ? 23 : moves.length);
        cubeBudget -= found.nodes;
        used += found.nodes;
        if (found.moves !== null && (moves === null || found.moves.length < moves.length)) {
          moves =
            rot === null
              ? found.moves
              : parseMoves(mapBack(found.moves.map(moveName), rot).join(' '));
        }
      }
      remaining -= used;
    }
  } catch {
    moves = null;
  }
  mkdirSync(join(O, id), { recursive: true });
  // An empty answer is still in the stated format (zero moves, zero points); a missing file is not.
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
