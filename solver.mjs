// A two-phase Rubik's Cube solver, written for this entry from Herbert Kociemba's
// algorithm as published (Cube Explorer / the min2phase literature): solve in two
// stages, first into the subgroup H where every corner and edge is oriented and the
// four middle-slice edges sit in the middle layer, then inside H with quarter turns
// of U and D and half turns of the other faces. The search is iterative-deepening
// over the phase-1 length and tries the shortest phase-2 completion for every phase-1
// path it reaches, keeping every solution it finds until a fixed node budget is
// spent, so it returns the shortest solution it reached. Node counts, never the
// clock, bound the work: two runs on one set answer byte for byte the same.
//
// Coordinates (all read off the cubie model in cube.mjs):
//   twist   corner orientations of the first seven corners, base 3            0..2186
//   flip    edge orientations of the first eleven edges, base 2               0..2047
//   slice   where the four middle-slice edges sit, and in what order          0..11879
//   corner6 the first six corners, where they sit and in what order           0..20159
//   edge6   the first six edges, where they sit and in what order -- but only inside
//           H, where those six edges sit in the eight top/bottom slots, so the index
//           stays under 20160
//   edge3a  the first three edges (UR, UF, UL), anywhere on the cube           0..1319
//   edge3b  the next three edges (UB, DR, DF), anywhere on the cube            0..1319
//   parity  whether the corner permutation is odd                             0..1
// The slice coordinate splits into a set (which four slots hold slice edges, 0..494)
// and an order (how the four slice edges are arranged in them, 0..23): slice =
// set*24 + order. In H the set is always the four middle slots, so phase 2 only
// moves the order. Likewise edge6 is only ever read inside H; outside H the search
// tracks the two three-edge halves instead and merges them on entry to phase 2
// (each half is 1320 values, so the merge table is 336 by 336: inside H each half
// stays under 336, since its three edges sit in the eight top/bottom slots).
//
// Speed notes: the hot loops hoist every table reference and every coordinate*18
// offset out of the per-child loop, and the pruning test short-circuits (max(a, b, c)
// > togo is a > togo || b > togo || c > togo, so the later tables are often never
// read). Phase 1 prunes on three pairwise tables at once — twist x slice-set,
// flip x slice-set, and twist x flip — so the search sees the orientation
// interaction the slice-coupled tables miss and reaches deeper on the same nodes.

import { TURNS, fromFacelets, moveName } from './cube.mjs';

export { moveName };

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 11880;
const N_SLICE_SET = 495;
const N_SLICE_ORD = 24;
const N_C6 = 20160;
const N_E6 = 20160;
const N_E3 = 1320;
// The slice set of the solved cube: the middle edges sit in slots 8, 9, 10, 11.
const HOME_SET = 494;
// Inside H each three-edge half stays under this (its edges sit in the eight top/bottom slots).
const N_E3_HOME = 336;

// ---------------------------------------------------------------- small combinatorics

function cnk(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) s = (s * (n - i)) / (i + 1);
  return s;
}
const FACT = [1, 1, 2, 6, 24, 120, 720];

// The rank of a partial permutation: `slots` are the k slots the chosen pieces occupy,
// ascending, and `order` is the piece number (0..k-1) sitting in each slot in that
// order. Rank = combo * k! + lehmer.
function rankPartial(slots, order) {
  const k = slots.length;
  let combo = 0;
  for (let j = 0; j < k; j++) combo += cnk(slots[j], j + 1);
  let lehmer = 0;
  const free = [];
  for (let i = 0; i < k; i++) free.push(i);
  for (let j = 0; j < k; j++) {
    const at = free.indexOf(order[j]);
    lehmer = lehmer * (k - j) + at;
    free.splice(at, 1);
  }
  return combo * FACT[k] + lehmer;
}

// The inverse of rankPartial: the slots and the order for index v of a k-of-n partial permutation.
function unrankPartial(v, n, k) {
  const lehmer = v % FACT[k];
  let combo = (v / FACT[k]) | 0;
  const slots = new Array(k);
  for (let j = k - 1; j >= 0; j--) {
    let s = j;
    while (cnk(s + 1, j + 1) <= combo) s++;
    slots[j] = s;
    combo -= cnk(s, j + 1);
  }
  const order = new Array(k);
  const free = [];
  for (let i = 0; i < k; i++) free.push(i);
  let rest = lehmer;
  for (let j = 0; j < k; j++) {
    const f = FACT[k - 1 - j];
    const d = (rest / f) | 0;
    rest -= d * f;
    order[j] = free.splice(d, 1)[0];
  }
  return { slots, order };
}

// ---------------------------------------------------------------- coordinate encode/decode

// Corner orientations as a plain array of eight (the eighth follows from the other seven).
function twistDecode(v) {
  const co = new Array(8);
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    co[i] = v % 3;
    v = (v / 3) | 0;
    sum += co[i];
  }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function twistEncode(co) {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + co[i];
  return v;
}
function flipDecode(v) {
  const eo = new Array(12);
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = v % 2;
    v = (v / 2) | 0;
    sum += eo[i];
  }
  eo[11] = sum % 2;
  return eo;
}
function flipEncode(eo) {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + eo[i];
  return v;
}
// The slice edges (pieces 8..11) placed by the coordinate; the other edges fill the rest in order.
function sliceDecode(v) {
  const { slots, order } = unrankPartial(v, 12, 4);
  const ep = new Array(12).fill(-1);
  for (let j = 0; j < 4; j++) ep[slots[j]] = 8 + order[j];
  let next = 0;
  for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = next++;
  return ep;
}
function sliceEncode(ep) {
  const slots = [];
  const order = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) {
    slots.push(i);
    order.push(ep[i] - 8);
  }
  return rankPartial(slots, order);
}
function corner6Decode(v) {
  const { slots, order } = unrankPartial(v, 8, 6);
  const cp = new Array(8).fill(-1);
  for (let j = 0; j < 6; j++) cp[slots[j]] = order[j];
  let next = 6;
  for (let i = 0; i < 8; i++) if (cp[i] === -1) cp[i] = next++;
  return cp;
}
function corner6Encode(cp) {
  const slots = [];
  const order = [];
  for (let i = 0; i < 8; i++) if (cp[i] <= 5) {
    slots.push(i);
    order.push(cp[i]);
  }
  return rankPartial(slots, order);
}
function edge6Decode(v) {
  const { slots, order } = unrankPartial(v, 12, 6);
  const ep = new Array(12).fill(-1);
  for (let j = 0; j < 6; j++) ep[slots[j]] = order[j];
  let next = 6;
  for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = next++;
  return ep;
}
function edge6Encode(ep) {
  const slots = [];
  const order = [];
  for (let i = 0; i < 12; i++) if (ep[i] <= 5) {
    slots.push(i);
    order.push(ep[i]);
  }
  return rankPartial(slots, order);
}
// The two halves of edge6: the first three edges and the next three, each as a partial
// permutation of three pieces over twelve slots. Untracked slots hold -1 in the decoded array.
function edge3Decode(v, base) {
  const { slots, order } = unrankPartial(v, 12, 3);
  const ep = new Array(12).fill(-1);
  for (let j = 0; j < 3; j++) ep[slots[j]] = base + order[j];
  return ep;
}
function edge3Encode(ep, base) {
  const slots = [];
  const order = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= base && ep[i] < base + 3) {
    slots.push(i);
    order.push(ep[i] - base);
  }
  return rankPartial(slots, order);
}

// ---------------------------------------------------------------- one face turn on a coordinate

// A quarter turn of face f moves corner orientations: the corner now at i came from t[i] plus t[8+i].
function turnCorners(co, f) {
  const t = TURNS[f];
  const out = new Array(8);
  for (let i = 0; i < 8; i++) out[i] = (co[t[i]] + t[8 + i]) % 3;
  return out;
}
// ... edge orientations the same way, off the edge half of the table.
function turnEdges(eo, f) {
  const t = TURNS[f];
  const out = new Array(12);
  for (let i = 0; i < 12; i++) out[i] = (eo[t[16 + i]] + t[28 + i]) % 2;
  return out;
}
// ... and plain permutations (corners or edges) with no orientation change.
function turnPerm(p, f, off) {
  const t = TURNS[f];
  const out = new Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = p[t[off + i]];
  return out;
}
function applyMoveToArray(arr, kind, m) {
  const f = (m / 3) | 0;
  const reps = (m % 3) + 1;
  let out = arr;
  for (let k = 0; k < reps; k++) {
    if (kind === 'co') out = turnCorners(out, f);
    else if (kind === 'eo') out = turnEdges(out, f);
    else if (kind === 'cp') out = turnPerm(out, f, 0);
    else out = turnPerm(out, f, 16);
  }
  return out;
}

// ---------------------------------------------------------------- the tables

const T = {};

function buildMoveTables() {
  const build = (size, decode, encode, kind) => {
    const table = new Int32Array(size * 18);
    for (let v = 0; v < size; v++) {
      const base = decode(v);
      for (let m = 0; m < 18; m++) table[v * 18 + m] = encode(applyMoveToArray(base, kind, m));
    }
    return table;
  };
  T.twist = build(N_TWIST, twistDecode, twistEncode, 'co');
  T.flip = build(N_FLIP, flipDecode, flipEncode, 'eo');
  T.slice = build(N_SLICE, sliceDecode, sliceEncode, 'ep');
  T.c6 = build(N_C6, corner6Decode, corner6Encode, 'cp');
  // edge6's table only ever runs on H states (see the header): its decode only produces
  // the H-restricted arrangements, and phase-2 moves keep them there, so the 20160 range holds.
  T.e6 = build(N_E6, edge6Decode, edge6Encode, 'ep');
  T.eA = build(N_E3, (v) => edge3Decode(v, 0), (ep) => edge3Encode(ep, 0), 'ep');
  T.eB = build(N_E3, (v) => edge3Decode(v, 3), (ep) => edge3Encode(ep, 3), 'ep');
  // The merge of the two three-edge halves into edge6, for H states: -1 where the halves collide.
  T.merge = new Int32Array(N_E3_HOME * N_E3_HOME);
  for (let x = 0; x < N_E3_HOME; x++) {
    const ea = edge3Decode(x, 0);
    for (let y = 0; y < N_E3_HOME; y++) {
      const eb = edge3Decode(y, 3);
      const ep = new Array(12).fill(-1);
      let bad = false;
      for (let i = 0; i < 12; i++) {
        if (ea[i] !== -1 && eb[i] !== -1) {
          bad = true;
          break;
        }
        ep[i] = ea[i] !== -1 ? ea[i] : eb[i];
      }
      if (bad) {
        T.merge[x * N_E3_HOME + y] = -1;
        continue;
      }
      let next = 6;
      for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = next++;
      T.merge[x * N_E3_HOME + y] = edge6Encode(ep);
    }
  }
  // Which slice set a slice set goes to under each move (the set alone decides it).
  T.sliceSet = new Uint16Array(N_SLICE_SET * 18);
  for (let s = 0; s < N_SLICE_SET; s++) {
    for (let m = 0; m < 18; m++) T.sliceSet[s * 18 + m] = (T.slice[s * 24 * 18 + m] / N_SLICE_ORD) | 0;
  }
}

// A breadth-first pruning table: dist[i] is the fewest moves taking state i to state 0.
// The queue visits every state once, so the build is one pass over the table.
function buildPrune(size, root, next) {
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[root] = 0;
  queue[tail++] = root;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i];
    for (let k = 0; k < next.moves.length; k++) {
      const j = next.fn(i, next.moves[k]);
      if (dist[j] === 255) {
        dist[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  return dist;
}

const ALL_MOVES = Array.from({ length: 18 }, (_, m) => m);
// Phase 2's moves: quarter turns of U and D, half turns of the rest.
const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

// The (twist, flip) pruning table, by its own BFS: dist[tw * 2048 + fl] is the
// fewest moves taking that orientation pair to (0, 0). One pass over the table.
function buildPTF() {
  const size = N_TWIST * N_FLIP;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  const TW = T.twist;
  const FL = T.flip;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i];
    const tw = (i / N_FLIP) | 0;
    const fl = i % N_FLIP;
    const tw18 = tw * 18;
    const fl18 = fl * 18;
    for (let m = 0; m < 18; m++) {
      const j = TW[tw18 + m] * N_FLIP + FL[fl18 + m];
      if (dist[j] === 255) {
        dist[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  return dist;
}

function buildPruneTables() {
  T.pTS = buildPrune(N_TWIST * N_SLICE_SET, HOME_SET, {
    moves: ALL_MOVES,
    fn: (i, m) => T.twist[((i / N_SLICE_SET) | 0) * 18 + m] * N_SLICE_SET + T.sliceSet[(i % N_SLICE_SET) * 18 + m],
  });
  T.pFS = buildPrune(N_FLIP * N_SLICE_SET, HOME_SET, {
    moves: ALL_MOVES,
    fn: (i, m) => T.flip[((i / N_SLICE_SET) | 0) * 18 + m] * N_SLICE_SET + T.sliceSet[(i % N_SLICE_SET) * 18 + m],
  });
  // The third pairwise combination: the exact distance in (twist, flip) space.
  // Together max(pTS, pFS, pTF) bounds the phase-1 distance from three sides, and
  // the twist/flip interaction is one the slice-coupled tables cannot see. The
  // table is 2187 x 2048 states; its BFS is written out by hand (rather than
  // through the generic builder) so each state's twist/flip split is computed
  // once, not once per move.
  T.pTF = buildPTF();
  // Phase 2's states are (corner6 or edge6, slice order, parity); the slice set never leaves home.
  const p2fn = (table) => (i, m) => {
    const c = (i / 48) | 0;
    const so = ((i / 2) | 0) % N_SLICE_ORD;
    const par = i % 2;
    const so2 = T.slice[(HOME_SET * N_SLICE_ORD + so) * 18 + m] % N_SLICE_ORD;
    return (table[c * 18 + m] * N_SLICE_ORD + so2) * 2 + (par ^ (m % 3 === 1 ? 0 : 1));
  };
  T.pC = buildPrune(N_C6 * N_SLICE_ORD * 2, 0, { moves: P2_MOVES, fn: p2fn(T.c6) });
  T.pE = buildPrune(N_E6 * N_SLICE_ORD * 2, 0, { moves: P2_MOVES, fn: p2fn(T.e6) });
}

export function initTables() {
  if (T.ready) return;
  buildMoveTables();
  buildPruneTables();
  T.ready = true;
}

// ---------------------------------------------------------------- the search

// The moves allowed after a move of face f: never the same face twice running, and
// opposite faces only in the order U D, R L, F B (opposite faces commute, so every
// sequence has an equal one obeying this).
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let f = 0; f < 6; f++) {
    if (last !== 6 && (f === last || (last >= 3 && f === last - 3))) continue;
    for (let p = 0; p < 3; p++) out.push(f * 3 + p);
  }
  return out;
});
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  P2_MOVES.filter((m) => {
    const f = (m / 3) | 0;
    return last === 6 || (f !== last && !(last >= 3 && f === last - 3));
  }),
);
// Whether a move number is one of phase 2's moves.
const IS_P2 = new Uint8Array(18);
for (const m of P2_MOVES) IS_P2[m] = 1;

/** The start coordinates of a cube: twist, flip, slice, corner6, the two edge halves, parity. */
export function startCoords(cube) {
  let parity = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) parity++;
  return {
    tw: twistEncode(cube.co),
    fl: flipEncode(cube.eo),
    sl: sliceEncode(cube.ep),
    c6: corner6Encode(cube.cp),
    ea: edge3Encode(cube.ep, 0),
    eb: edge3Encode(cube.ep, 3),
    par: parity % 2,
  };
}

/**
 * The shortest solution of `cube` the search reaches within `nodeBudget` search nodes
 * (at most `maxLen` - 1 moves; a later axis passes the best length found so far so it
 * only accepts strictly shorter solutions). {moves, nodes}: moves is an array of move
 * numbers, or null when none was found in budget. Deterministic: the budget counts
 * nodes, never time.
 */
export function solve(cube, nodeBudget, maxLen = 23) {
  initTables();
  const s = startCoords(cube);
  // Hot-loop locals: every table reference and offset base is hoisted out of the
  // per-child loops below, and the pruning tests short-circuit.
  const TW = T.twist;
  const FL = T.flip;
  const SL = T.slice;
  const C6 = T.c6;
  const E6 = T.e6;
  const EA = T.eA;
  const EB = T.eB;
  const MERGE = T.merge;
  const PTS = T.pTS;
  const PFS = T.pFS;
  const PTF = T.pTF;
  const PC = T.pC;
  const PE = T.pE;
  const HOME_SLICE_BASE = HOME_SET * N_SLICE_ORD;
  const path = new Int8Array(24);
  let best = null;
  let bestLen = maxLen;
  let nodes = 0;
  let exhausted = false;

  function phase2(depth, togo, c6, e6, so, par, last) {
    if (++nodes > nodeBudget) {
      exhausted = true;
      return false;
    }
    if (togo === 0) return c6 === 0 && e6 === 0 && so === 0 && par === 0;
    // dist2 short-circuit: max(pC, pE) > togo iff either table says so.
    const base = (c6 * N_SLICE_ORD + so) * 2 + par;
    const baseE = (e6 * N_SLICE_ORD + so) * 2 + par;
    if (PC[base] > togo || PE[baseE] > togo) return false;
    const next = NEXT2[last];
    const c6o = c6 * 18;
    const e6o = e6 * 18;
    const slo = (HOME_SLICE_BASE + so) * 18;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (
        phase2(
          depth + 1,
          togo - 1,
          C6[c6o + m],
          E6[e6o + m],
          SL[slo + m] % N_SLICE_ORD,
          par ^ (m % 3 === 1 ? 0 : 1),
          (m / 3) | 0,
        )
      ) return true;
      if (exhausted) return false;
    }
    return false;
  }

  function tryPhase2(d1, c6, ea, eb, so, par, last) {
    const e6 = MERGE[ea * N_E3_HOME + eb];
    if (e6 < 0) return; // the halves collide: not an H state (cannot happen from a real cube)
    const base = (c6 * N_SLICE_ORD + so) * 2 + par;
    const baseE = (e6 * N_SLICE_ORD + so) * 2 + par;
    const d2min = PC[base] > PE[baseE] ? PC[base] : PE[baseE];
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, c6, e6, so, par, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (exhausted) return;
    }
  }

  // The phase-1 walk tracks only twist, flip and slice: the phase-2 coordinates are
  // replayed from the path when a leaf reaches H, since leaves are far rarer than inner nodes.
  function phase1(depth, togo, tw, fl, sl, last) {
    if (++nodes > nodeBudget) {
      exhausted = true;
      return;
    }
    if (togo === 0) {
      // In H, and the last phase-1 move is not itself a phase-2 move: the same sequence
      // would otherwise be counted again with a shorter phase 1 (phase-2 moves preserve H).
      const ss = (sl / N_SLICE_ORD) | 0;
      if (
        (PTS[tw * N_SLICE_SET + ss] === 0 && PFS[fl * N_SLICE_SET + ss] === 0) &&
        (depth === 0 || !IS_P2[path[depth - 1]])
      ) {
        let c6 = s.c6;
        let ea = s.ea;
        let eb = s.eb;
        let par = s.par;
        for (let i = 0; i < depth; i++) {
          const m = path[i];
          const mo = m;
          c6 = C6[c6 * 18 + mo];
          ea = EA[ea * 18 + mo];
          eb = EB[eb * 18 + mo];
          par ^= m % 3 === 1 ? 0 : 1;
        }
        tryPhase2(depth, c6, ea, eb, sl % N_SLICE_ORD, par, last);
      }
      return;
    }
    // dist1 short-circuit: max(pTS, pFS, pTF) > togo iff any table says so.
    const ss = (sl / N_SLICE_ORD) | 0;
    if (PTS[tw * N_SLICE_SET + ss] > togo || PFS[fl * N_SLICE_SET + ss] > togo || PTF[tw * N_FLIP + fl] > togo) return;
    const next = NEXT1[last];
    const tw18 = tw * 18;
    const fl18 = fl * 18;
    const sl18 = sl * 18;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, TW[tw18 + m], FL[fl18 + m], SL[sl18 + m], (m / 3) | 0);
      if (exhausted) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !exhausted; d1++) {
    phase1(0, d1, s.tw, s.fl, s.sl, 6);
  }
  return { moves: best, nodes: Math.min(nodes, nodeBudget) };
}

/** Solves the facelet string of one instance, returning the move string or null. */
export function solveFacelets(facelets, nodeBudget, maxLen = 23) {
  const cube = fromFacelets(facelets.trim());
  if (cube === null) return null;
  const { moves } = solve(cube, nodeBudget, maxLen);
  return moves === null ? null : moves.map(moveName).join(' ');
}
