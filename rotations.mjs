// Whole-cube rotations as conjugations of the kit's fixed-centre cube model.
// A rotation R of the cube in space conjugates a cube state C to C' = R C R^-1:
// the conjugated facelet string is new[i] = faceMap[old[perm[i]]], where perm
// moves facelets by R and faceMap relabels colours by R, so centres stay put
// and the result is a valid kit cube state. A solution S' of C' maps back to a
// solution S of C by sending each move's face f' to invFaceMap[f'] (same power).
// Verified: all 24 conjugations valid, solved-string invariant, and
// solve-then-map-back replays to solved on the original cube (rot2.mjs).
export const FACES = 'URFDLB';

function coords(face, r, c) {
  // 3D position + outward normal of facelet (face, r, c), row-major as pictured
  // from outside with U up (F at the bottom of U's picture, at the top of D's).
  // x = R, y = U, z = F. Checked against the kit's CORNER/EDGE_FACELET tables.
  switch (face) {
    case 'U': return { p: [c - 1, 1, r - 1], n: [0, 1, 0] };
    case 'D': return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] };
    case 'F': return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] };
    case 'B': return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] };
    case 'R': return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] };
    case 'L': return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] };
  }
  throw new Error('bad face ' + face);
}
const key = (p, n) => p.join(',') + '|' + n.join(',');
const lookup = new Map();
for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
  const { p, n } = coords(FACES[f], r, c);
  lookup.set(key(p, n), f * 9 + r * 3 + c);
}
// A rotation is stored as its three basis-vector images (columns): R[j] = R(e_j).
function applyRot(R, v) {
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out[i] += R[j][i] * v[j];
  return out;
}
const X90 = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]; // about +x by 90 deg: y->z, z->-y
const Z90 = [[0, -1, 0], [1, 0, 0], [0, 0, 1]]; // about +z by 90 deg: x->y, y->-x
function compose(A, B) { // apply B, then A
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0;
    for (let k = 0; k < 3; k++) s += A[k][i] * B[j][k];
    C[j][i] = s;
  }
  return C;
}
const rotKey = (R) => R.flat().join(',');
const NORMALS = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
const BY_NORMAL = {};
for (const [f, n] of Object.entries(NORMALS)) BY_NORMAL[n.join(',')] = f;

/** { perm, faceMap, invFaceMap } for a rotation matrix R. */
export function rotationData(R) {
  const perm = new Array(54);
  for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const { p, n } = coords(FACES[f], r, c);
    perm[lookup.get(key(applyRot(R, p), applyRot(R, n)))] = f * 9 + r * 3 + c;
  }
  const Rt = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) Rt[j][i] = R[i][j];
  const faceMap = {};
  const invFaceMap = {};
  for (const [f, n] of Object.entries(NORMALS)) faceMap[f] = BY_NORMAL[applyRot(R, n).join(',')];
  for (const [f, n] of Object.entries(NORMALS)) invFaceMap[f] = BY_NORMAL[applyRot(Rt, n).join(',')];
  return { perm, faceMap, invFaceMap };
}

/** All 24 rotations of the cube (BFS from identity with X90/Z90 generators). */
export const ROTATIONS = (() => {
  const id = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const list = [id];
  const seen = new Set([rotKey(id)]);
  for (let i = 0; i < list.length; i++) for (const G of [X90, Z90]) {
    const C = compose(G, list[i]);
    if (!seen.has(rotKey(C))) { seen.add(rotKey(C)); list.push(C); }
  }
  return list;
})();

/** The conjugated facelet string of s under rotation data d. */
export function conjString(s, d) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[i] = d.faceMap[s[d.perm[i]]];
  return out.join('');
}

/** Map a move list from a rotated frame back to the original frame. */
export function mapMovesBack(moves, d) {
  return moves.map((m) => FACES.indexOf(d.invFaceMap[FACES[(m / 3) | 0]]) * 3 + (m % 3));
}

/** The inverse of a move list (reversed, each move inverted). */
export function invertMoves(moves) {
  return moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (((2 - (m % 3)) % 3 + 3) % 3));
}
