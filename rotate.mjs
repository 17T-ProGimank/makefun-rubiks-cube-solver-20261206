// Whole-cube rotations, for a second and third two-phase axis, derived from 3D geometry.
// Faces U,R,F,D,L,B in the kit's facelet order (54 letters, row-major per face, U up for
// the side faces, F at the bottom of U's picture and at the top of D's). Each facelet has
// a 3D position and an outward normal; a rotation moves both, which fixes the facelet
// permutation exactly. Verified empirically: a solution of the relabelled cube, mapped
// back, solves the original cube.
//
// Only three distinct axes exist for a two-phase split: the split is fixed by which pair
// of opposite faces plays U/D, and there are three such pairs. Rotating about the U axis
// itself only renames the side faces and leaves the search unchanged, so the three axes
// here (as-given, U->R, U->F) already cover every distinct split.
const FACES = 'URFDLB';

// 3D coords (x,y,z) of facelet (face, row, col), and its outward normal.
function coords(face, r, c) {
  switch (face) {
    case 0: return { p: [c - 1, 1, r - 1], n: [0, 1, 0] }; // U
    case 1: return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] }; // R
    case 2: return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] }; // F
    case 3: return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] }; // D
    case 4: return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] }; // L
    default: return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] }; // B
  }
}

const KEY = (p, n) => p.join(',') + '|' + n.join(',');
const INDEX = new Map();
for (let f = 0; f < 6; f++)
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const { p, n } = coords(f, r, c);
      INDEX.set(KEY(p, n), 9 * f + 3 * r + c);
    }

// Build a rotation: rot maps (x,y,z) -> (x',y',z'); faceMap maps old face -> new face.
function buildRotation(rot, faceMap) {
  const perm = new Array(54); // perm[newIdx] = oldIdx
  for (let f = 0; f < 6; f++)
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) {
        const { p, n } = coords(f, r, c);
        const p2 = rot(p);
        const n2 = rot(n);
        perm[INDEX.get(KEY(p2, n2))] = 9 * f + 3 * r + c;
      }
  // moveBack maps a move face in the rotated frame to the face in the original frame:
  // rotated face G holds old face faceMap^-1(G), so turning G turns faceMap^-1(G).
  const inv = new Array(6);
  for (let f = 0; f < 6; f++) inv[faceMap[f]] = f;
  return { perm, moveBack: inv, faceMap };
}

// z: about the F axis, U -> R (U,R,D,L cycle; F,B fixed).
export const ROT_Z = buildRotation(
  ([x, y, z]) => [y, -x, z],
  [1, 3, 2, 4, 0, 5],
);
// x: about the R axis, U -> F (U,F,D,B cycle; R,L fixed).
export const ROT_X = buildRotation(
  ([x, y, z]) => [x, -z, y],
  [2, 1, 3, 5, 4, 0],
);

/** The facelet string of the cube as seen after the rotation (same physical cube).
 *  Positions permute AND colours rename: a sticker of old face X now sits on new face
 *  faceMap[X], so its letter becomes FACES[faceMap[X]] (centres included). */
export function relabel(facelets, rot) {
  const s = facelets.trim();
  let out = '';
  for (let j = 0; j < 54; j++) {
    const old = s[rot.perm[j]];
    out += FACES[rot.faceMap[FACES.indexOf(old)]];
  }
  return out;
}

const MOVE_FACE = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
/** Map a move string from the rotated frame back to the original frame. */
export function mapBack(moves, rot) {
  return moves.map((m) => {
    const f = MOVE_FACE[m[0]];
    return FACES[rot.moveBack[f]] + m.slice(1);
  });
}
