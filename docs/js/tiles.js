// Tile sets, direction constants, edge color palette, and seedable PRNG
// Tuple order matches WangTilingBP.py: [top, left, bottom, right]

export const UP = 0;
export const LEFT = 1;
export const DOWN = 2;
export const RIGHT = 3;
export const DIRECTIONS = [UP, LEFT, DOWN, RIGHT];

// Matches WangTilingBP.py EDGE_COLOR_MAP for IDs 0..4, with 5..7 added for custom edits.
export const EDGE_COLOR_MAP = [
  "#E8E8E8", // 0: light gray (almost white)
  "#E41A1C", // 1: red
  "#4DAF4A", // 2: green
  "#377EB8", // 3: blue
  "#FF7F00", // 4: orange
  "#984EA3", // 5: purple
  "#A65628", // 6: brown
  "#F781BF", // 7: pink
];

export const EDGE_COLOR_NAMES = [
  { en: "Gray", ja: "灰" },
  { en: "Red", ja: "赤" },
  { en: "Green", ja: "緑" },
  { en: "Blue", ja: "青" },
  { en: "Orange", ja: "橙" },
  { en: "Purple", ja: "紫" },
  { en: "Brown", ja: "茶" },
  { en: "Pink", ja: "桃" },
];

export function edgeColor(id) {
  if (Number.isInteger(id) && id >= 0 && id < EDGE_COLOR_MAP.length) {
    return EDGE_COLOR_MAP[id];
  }
  return "#94A3B8";
}

export function oppDir(d) {
  return (d + 2) & 3;
}

export function adjacentCell(i, j, d) {
  if (d === UP) return [i - 1, j];
  if (d === LEFT) return [i, j - 1];
  if (d === DOWN) return [i + 1, j];
  return [i, j + 1];
}

export function isConsistent(tiles, k, kk, d) {
  return tiles[kk][(d + 2) & 3] === tiles[k][d];
}

// Verified presets — every tuple is [top, left, bottom, right].
export const TILE_PRESETS = {
  culik: {
    id: "culik",
    name: { en: "Culik (13 tiles, aperiodic)", ja: "Culik（13枚・非周期）" },
    shortDesc: {
      en: "Exact CULIK_TILES from WangTilingBP.py (isomorphic to Culik 1996, 5 colors).",
      ja: "WangTilingBP.py の CULIK_TILES（Culik 1996 と同型、5色）。",
    },
    aperiodic: true,
    defaultConstraint: { row: 1, col: 1, allowed: [0, 1, 3, 11] },
    defaultBP2Constraint: { row: 1, col: 1, allowed: [1, 3, 11] },
    tiles: [
      [0, 1, 2, 0],
      [0, 1, 0, 2],
      [0, 0, 2, 2],
      [1, 0, 0, 1],
      [1, 2, 2, 1],
      [1, 2, 0, 0],
      [3, 3, 1, 3],
      [2, 3, 0, 3],
      [0, 3, 1, 4],
      [0, 3, 3, 4],
      [3, 4, 1, 4],
      [2, 4, 0, 4],
      [0, 4, 0, 3],
    ],
  },
  jeandel_rao: {
    id: "jeandel_rao",
    name: { en: "Jeandel–Rao (11 tiles, aperiodic)", ja: "Jeandel–Rao（11枚・非周期）" },
    shortDesc: {
      en: "Minimal aperiodic set of 11 Wang tiles (Jeandel & Rao 2021, 5 N/S × 4 E/W colors), converted from slabbe (R,T,L,B) to (T,L,B,R).",
      ja: "最小の非周期 Wang タイル集合11枚（Jeandel & Rao 2021、南北5色×東西4色）。slabbe の (R,T,L,B) から (T,L,B,R) へ変換。",
    },
    aperiodic: true,
    defaultConstraint: null,
    defaultBP2Constraint: null,
    tiles: [
      [4, 2, 1, 2],
      [2, 2, 0, 2],
      [1, 3, 1, 1],
      [2, 3, 2, 1],
      [1, 3, 3, 3],
      [1, 3, 1, 0],
      [0, 0, 1, 0],
      [1, 0, 2, 3],
      [2, 1, 2, 0],
      [2, 1, 4, 1],
      [3, 1, 2, 3],
    ],
  },
  test: {
    id: "test",
    name: { en: "Test (4 tiles, periodic)", ja: "Test（4枚・周期）" },
    shortDesc: {
      en: "Exact TEST_TILES from WangTilingBP.py (2 colors, admits 3×2 and 3×3 periodic tilings).",
      ja: "WangTilingBP.py の TEST_TILES（2色、3×2・3×3 の周期タイル張りあり）。",
    },
    aperiodic: false,
    defaultConstraint: null,
    defaultBP2Constraint: null,
    tiles: [
      [0, 1, 0, 0],
      [0, 0, 1, 1],
      [1, 1, 1, 0],
      [1, 1, 0, 1],
    ],
  },
  weave: {
    id: "weave",
    name: { en: "Checker Weave (4 tiles, periodic)", ja: "格子織り（4枚・周期）" },
    shortDesc: {
      en: "Simple 4-color periodic set forming alternating 2×2 checkerboard patterns.",
      ja: "2×2 の市松模様を形成する単純な4色周期集合。",
    },
    aperiodic: false,
    defaultConstraint: null,
    defaultBP2Constraint: null,
    tiles: [
      [0, 1, 2, 3],
      [2, 3, 0, 1],
      [2, 1, 0, 3],
      [0, 3, 2, 1],
    ],
  },
};

export function cloneTiles(tiles) {
  return tiles.map((t) => [t[0], t[1], t[2], t[3]]);
}

export function computeMismatchStats(tiles, N, M, assignment) {
  const stride = M + 2;
  const hMismatches = []; // edge between (i, j) bottom and (i+1, j) top
  for (let i = 1; i < N; i++) {
    for (let j = 1; j <= M; j++) {
      const a = assignment[i * stride + j];
      const b = assignment[(i + 1) * stride + j];
      if (a < 0 || b < 0 || tiles[a][DOWN] !== tiles[b][UP]) {
        hMismatches.push([i, j]);
      }
    }
  }
  const vMismatches = []; // edge between (i, j) right and (i, j+1) left
  for (let i = 1; i <= N; i++) {
    for (let j = 1; j < M; j++) {
      const a = assignment[i * stride + j];
      const b = assignment[i * stride + (j + 1)];
      if (a < 0 || b < 0 || tiles[a][RIGHT] !== tiles[b][LEFT]) {
        vMismatches.push([i, j]);
      }
    }
  }
  const total = hMismatches.length + vMismatches.length;
  const maxPossible = (N - 1) * M + N * (M - 1);
  const validity = maxPossible > 0 ? ((maxPossible - total) / maxPossible) * 100 : 100;
  return { total, maxPossible, validity, hMismatches, vMismatches };
}

// Deterministic Mulberry32 PRNG returning floats in [0, 1).
export function createRNG(seed) {
  let a = (seed | 0) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
