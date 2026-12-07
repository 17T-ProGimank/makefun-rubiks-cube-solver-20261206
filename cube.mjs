// The 3x3x3 cube in cubie form, derived from the geometry of the cube itself.
//
// A cube is {cp, co, ep, eo}: corner permutation/orientation (8 corners) and edge
// permutation/orientation (12 edges). Faces run U R F D L B; corners URF UFL ULB UBR
// DFR DLF DBL DRB (0..7); edges UR UF UL UB DR DF DL DB FR FL BL BR (0..11). A move
// number is face*3 + power: 0 a clockwise quarter turn, 1 a half turn, 2 a
// counter-clockwise quarter turn, each as seen looking at the face from outside —
// the half-turn metric.
//
// Nothing here is a copied table. The facelet spots of each cubie and the six
// quarter-turn tables are both computed at load from 3D coordinates: every facelet
// has a position on the cube and an outward normal, a face turn rotates the facelets
// on its layer by a quarter turn about the face axis, and a turn's cubie table is
// whatever the solved cube reads as after that one turn. The facelet string is
// Kociemba's: 54 letters, faces U R F D L B, nine per face, row by row as the face
// is seen from outside with U up for the side faces, F at the bottom of U's picture
// and at the top of D's.

export const FACES = 'URFDLB';

// ---------------------------------------------------------------- pieces in 3D

// Each corner sits where three faces meet: its coordinates are the signs on the R, U
// and F axes (+1 toward R, U, F). Each edge sits where two faces meet, with a 0 on the
// third axis. A piece's colour string lists its faces in the order its facelets are
// read below: the U/D face first, then the other two.
const CORNER_POSITION = [
  [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
  [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
];
const CORNER_COLOURS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_POSITION = [
  [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
  [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
  [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
];
const EDGE_COLOURS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// ---------------------------------------------------------------- facelets in 3D

// The position and outward normal of the facelet at (face, row, col): the cube lives
// in x (R+), y (U+), z (F+), one unit a facelet.
function faceletGeometry(face, row, col) {
  switch (face) {
    case 0: return { p: [col - 1, 1, row - 1], n: [0, 1, 0] }; // U
    case 1: return { p: [1, 1 - row, 1 - col], n: [1, 0, 0] }; // R
    case 2: return { p: [col - 1, 1 - row, 1], n: [0, 0, 1] }; // F
    case 3: return { p: [col - 1, -1, 1 - row], n: [0, -1, 0] }; // D
    case 4: return { p: [-1, 1 - row, col - 1], n: [-1, 0, 0] }; // L
    default: return { p: [1 - col, 1 - row, -1], n: [0, 0, -1] }; // B
  }
}

// The facelet index of the facelet on `face` at 3D position (x, y, z): the inverse of
// the geometry above, face by face (row and col read off whichever two coordinates vary).
function faceletIndex(face, x, y, z) {
  let row;
  let col;
  switch (face) {
    case 0: row = z + 1; col = x + 1; break; // U
    case 1: row = 1 - y; col = 1 - z; break; // R
    case 2: row = 1 - y; col = x + 1; break; // F
    case 3: row = 1 - z; col = x + 1; break; // D
    case 4: row = 1 - y; col = z + 1; break; // L
    default: row = 1 - y; col = 1 - x; break; // B
  }
  return 9 * face + 3 * row + col;
}

// Where each cubie's stickers sit: the facelet of the piece's k-th colour letter, at
// the piece's own position. The first entry of every corner is its U/D facelet.
const CORNER_FACELETS = CORNER_POSITION.map(([x, y, z], i) =>
  CORNER_COLOURS[i].split('').map((letter) => faceletIndex(FACES.indexOf(letter), x, y, z)),
);
const EDGE_FACELETS = EDGE_POSITION.map(([x, y, z], i) =>
  EDGE_COLOURS[i].split('').map((letter) => faceletIndex(FACES.indexOf(letter), x, y, z)),
);

// ---------------------------------------------------------------- the cube itself

export function solved() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function copy(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

export function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// ---------------------------------------------------------------- facelet strings

/** The 54-letter string of a cube: centres, then each piece's stickers in its own order. */
export function toFacelets(c) {
  const out = new Array(54);
  for (let f = 0; f < 6; f++) out[9 * f + 4] = FACES[f];
  for (let i = 0; i < 8; i++) {
    const colours = CORNER_COLOURS[c.cp[i]];
    for (let n = 0; n < 3; n++) out[CORNER_FACELETS[i][(n + c.co[i]) % 3]] = colours[n];
  }
  for (let i = 0; i < 12; i++) {
    const colours = EDGE_COLOURS[c.ep[i]];
    for (let n = 0; n < 2; n++) out[EDGE_FACELETS[i][(n + c.eo[i]) % 2]] = colours[n];
  }
  return out.join('');
}

const CORNER_BY_COLOURS = new Map(CORNER_COLOURS.map((colours, i) => [colours, i]));
const EDGE_BY_COLOURS = new Map(EDGE_COLOURS.map((colours, i) => [colours, i]));

/** The cube a facelet string names, or null when it names no cube a sequence of turns reaches. */
export function fromFacelets(s) {
  if (typeof s !== 'string' || s.length !== 54) return null;
  for (let i = 0; i < 54; i++) if (FACES.indexOf(s[i]) < 0) return null;
  for (let f = 0; f < 6; f++) if (s[9 * f + 4] !== FACES[f]) return null;
  const cube = solved();
  const seenCorners = new Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    // The twist is where the U/D sticker sits among the spot's three facelets.
    let upDown = -1;
    for (let n = 0; n < 3; n++) {
      const letter = s[CORNER_FACELETS[i][n]];
      if (letter === 'U' || letter === 'D') { upDown = n; break; }
    }
    if (upDown < 0) return null;
    // Read the spot's letters starting at the U/D one: that order is the piece's own colour string.
    const key =
      s[CORNER_FACELETS[i][upDown]] +
      s[CORNER_FACELETS[i][(upDown + 1) % 3]] +
      s[CORNER_FACELETS[i][(upDown + 2) % 3]];
    const piece = CORNER_BY_COLOURS.get(key);
    if (piece === undefined || seenCorners[piece]) return null;
    seenCorners[piece] = true;
    cube.cp[i] = piece;
    cube.co[i] = upDown;
  }
  const seenEdges = new Array(12).fill(false);
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELETS[i][0]];
    const b = s[EDGE_FACELETS[i][1]];
    let piece = EDGE_BY_COLOURS.get(a + b);
    let flip = 0;
    if (piece === undefined) {
      piece = EDGE_BY_COLOURS.get(b + a);
      flip = 1;
    }
    if (piece === undefined || seenEdges[piece]) return null;
    seenEdges[piece] = true;
    cube.ep[i] = piece;
    cube.eo[i] = flip;
  }
  // The parse must reproduce the string exactly, or the string was not a cube at all.
  if (toFacelets(cube) !== s) return null;
  return cube;
}

// ---------------------------------------------------------------- the six face turns

// A clockwise quarter turn as seen looking at the face from outside is a -90 degree
// rotation about the face's outward axis. Each line below is one such rotation,
// worked out face by face: U and D turn in the x/z plane, R and L in the y/z plane,
// F and B in the x/y plane.
const QUARTER_ROTATION = [
  ([x, y, z]) => [-z, y, x], // U
  ([x, y, z]) => [x, z, -y], // R
  ([x, y, z]) => [y, -x, z], // F
  ([x, y, z]) => [z, y, -x], // D
  ([x, y, z]) => [x, -z, y], // L
  ([x, y, z]) => [-y, x, z], // B
];

// Which coordinate singles out a face's layer, and the value it takes on that layer.
const LAYER_AXIS = [1, 0, 2, 1, 0, 2];
const LAYER_VALUE = [1, 1, 1, -1, -1, -1];

// Every facelet's geometry, indexed for lookup by position and normal.
const SPOT_GEOMETRY = [];
for (let j = 0; j < 54; j++) {
  SPOT_GEOMETRY.push(faceletGeometry((j / 9) | 0, ((j % 9) / 3) | 0, j % 3));
}
const SPOT_BY_GEOMETRY = new Map(
  SPOT_GEOMETRY.map(({ p, n }, j) => [`${p.join(',')}|${n.join(',')}`, j]),
);

// The solved cube's facelet string: nine of each letter, faces in order.
const SOLVED_FACELETS = FACES.split('').map((letter) => letter.repeat(9)).join('');

// One face's quarter-turn table: turn the solved cube's stickers by the face's rotation
// and read the result back as cubies. The flat table is [cp(8), co(8), ep(12), eo(12)]:
// the cubie now at position i came from position table[i] and picked up table[8+i] of
// twist (corners) or table[28+i] of flip (edges).
function quarterTurnTable(face) {
  const rotate = QUARTER_ROTATION[face];
  // Where each sticker ends up: facelets on the turning layer rotate, the rest stay put.
  const destination = new Array(54);
  for (let j = 0; j < 54; j++) {
    const { p, n } = SPOT_GEOMETRY[j];
    if (p[LAYER_AXIS[face]] !== LAYER_VALUE[face]) {
      destination[j] = j;
      continue;
    }
    const p2 = rotate(p);
    const n2 = rotate(n);
    destination[j] = SPOT_BY_GEOMETRY.get(`${p2.join(',')}|${n2.join(',')}`);
  }
  // Invert: the sticker now at k is the one that started at source[k].
  const source = new Array(54);
  for (let j = 0; j < 54; j++) source[destination[j]] = j;
  let turned = '';
  for (let k = 0; k < 54; k++) turned += SOLVED_FACELETS[source[k]];
  const state = fromFacelets(turned);
  return [...state.cp, ...state.co, ...state.ep, ...state.eo];
}

export const TURNS = [0, 1, 2, 3, 4, 5].map(quarterTurnTable);

// ---------------------------------------------------------------- applying moves

/** One quarter turn of face f (0..5), in place. */
export function quarter(c, f) {
  const t = TURNS[f];
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = c.cp[t[i]];
    co[i] = (c.co[t[i]] + t[8 + i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = c.ep[t[16 + i]];
    eo[i] = (c.eo[t[16 + i]] + t[28 + i]) % 2;
  }
  c.cp = cp;
  c.co = co;
  c.ep = ep;
  c.eo = eo;
  return c;
}

/** Move m (face*3 + power: 0 quarter, 1 half, 2 counter-quarter), in place. */
export function turn(c, m) {
  const face = (m / 3) | 0;
  for (let k = 0; k <= m % 3; k++) quarter(c, face);
  return c;
}

/** A list of move numbers, in place. */
export function apply(c, moves) {
  for (const m of moves) turn(c, m);
  return c;
}

// ---------------------------------------------------------------- move names

/** The name of move m: U, U2, U', R, ... */
export function moveName(m) {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

/** A move string (moves separated by white space) as move numbers, or null on a bad token. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const match = /^([URFDLB])([2']?)$/.exec(tok);
    if (match === null) return null;
    out.push(FACES.indexOf(match[1]) * 3 + (match[2] === '' ? 0 : match[2] === '2' ? 1 : 2));
  }
  return out;
}

/** The inverse state of a cubie state: applying it to the state gives the solved cube. */
export function invert(c) {
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[c.cp[i]] = i;
    co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[c.ep[i]] = i;
    eo[c.ep[i]] = c.eo[i];
  }
  return { cp, co, ep, eo };
}

/** The inverse of a move list: reversed order, each move inverted. */
export function invertMoves(moves) {
  return moves.slice().reverse().map((m) => {
    const f = (m / 3) | 0;
    const p = m % 3;
    return f * 3 + (p === 0 ? 2 : p === 2 ? 0 : 1);
  });
}
