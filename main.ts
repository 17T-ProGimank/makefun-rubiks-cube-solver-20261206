// Rubiks-cube-solver-01 run 20261206, round 2: one program answers a set of ten scrambled
// 3x3x3 cubes. It reads /input/<id>/cube.txt (a 54-letter facelet string, Kociemba
// order U R F D L B) and writes /output/<id>/solution.txt, a space-separated move
// string in the half-turn metric. Outside a container MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR stand in for /input and /output. The search budget is counted
// in nodes, never the clock, so two runs answer byte for byte the same.
//
// This round's change vs round 1 (which scored 682,179 on practice with a plain
// three-axis search): NISS — Normal Inverse Scramble Search. Each cube is solved
// both forwards and from its inverse state (the inverse cube, whose solutions invert
// back into solutions of the original with the same length), because the two-phase
// search finds different lengths on a cube and its inverse, and the shorter of the
// two wins. Axis 0 is searched in both directions; axes 1 and 2 forwards only.
// A later search only accepts a solution strictly shorter than the best so far, so
// its search never wastes nodes re-proving a length it already has.
//
// Three axes: the cube is solved three times — once as given, once rotated about the
// F axis and once about the R axis (whole-cube rotations, so a different pair of
// faces plays the U/D role in each phase-1/phase-2 split) — and the shortest of the
// solutions wins.
//
// Budget policy: the whole set gets TOTAL_NODES nodes, each cube an equal share of
// what is left, and inside a cube the searches split what is left equally, so a
// search that finishes early hands its spare nodes to the next search instead of to
// a later cube only. Once a cube is solved in 16 moves or fewer it is left alone:
// at or under par for most scrambles, the chance of one more move is small, and the
// nodes buy more on a cube still sitting at 19 or 20.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, invert, invertMoves, moveName, parseMoves, toFacelets } from './cube.mjs';
import { ROT_X, ROT_Z, mapBack, relabel } from './rotate.mjs';
import { initTables, solve } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The whole set's search budget, in nodes: the table build is outside it, and each
// cube takes an equal share of what is left, so a cube the search finishes early on
// hands its spare nodes to the cubes still to come. Node counts are deterministic,
// so the split is too. Sized so a full run takes about 16 seconds on a quiet
// machine: the prior round's 600M-node run took ~32 s locally and then timed out on
// the grader's slower CPU, so this round keeps the 300M budget that the grader
// already ran cleanly on the practice set, and spends the improvement on the search
// itself (NISS) instead of on more nodes.
const TOTAL_NODES = 300_000_000;
// Once a cube's best solution is this short, later searches are skipped for it.
const EARLY_STOP_LEN = 16;

// The searches for one cube, in order: axis 0 forwards, axis 0 from the inverse
// state, axis 1 forwards, axis 2 forwards. A rotated search solves the relabelled
// cube and maps its moves back; an inverse search solves the inverse cube and
// inverts its moves back. Either way the moves that come back solve the original.
const SEARCHES = [
  { rot: null, inv: false },
  { rot: null, inv: true },
  { rot: ROT_Z, inv: false },
  { rot: ROT_X, inv: false },
];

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
      for (let a = 0; a < SEARCHES.length; a++) {
        if (a > 0 && moves !== null && moves.length <= EARLY_STOP_LEN) break;
        if (cubeBudget <= 0) break;
        const budget =
          a === SEARCHES.length - 1 ? cubeBudget : Math.floor(cubeBudget / (SEARCHES.length - a));
        const { rot, inv } = SEARCHES[a];
        let target = rot === null ? cube : fromFacelets(relabel(toFacelets(cube), rot));
        if (inv) target = invert(target);
        const found = solve(target, budget, moves === null ? 23 : moves.length);
        cubeBudget -= found.nodes;
        used += found.nodes;
        if (found.moves !== null && (moves === null || found.moves.length < moves.length)) {
          let back = inv ? invertMoves(found.moves) : found.moves;
          moves = rot === null ? back : parseMoves(mapBack(back.map(moveName), rot).join(' '));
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
