// スプライトスタックを「厚みのあるボクセル」として描くソフトウェアレンダラー。
// 座標系: X=右, -Y=機首, Z=上。角度はすべて度数。カメラは正射影。
//
//   スライス → 露出面の抽出 → 回転・投影 → 4x4サンプル+深度 → 多数決 → 輪郭線

const RAD = Math.PI / 180;

// 6方向の面: 法線 n と、面を張る2本の辺 u, v
export const DIRS = [
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, // 0: 上
  { n: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0] }, // 1: 下
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] }, // 2: 右
  { n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] }, // 3: 左
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] }, // 4: 後ろ
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] }, // 5: 前(機首側)
];

// ---------------------------------------------------------------- ボクセル格子

/** 色は 0xRRGGBB。不透明の黒と「空」を区別するため、格子には 色+1 を入れる。 */
export class Grid {
  constructor(w, h, d) {
    this.w = w; this.h = h; this.d = d;
    this.cells = new Uint32Array(w * h * d);
  }
  has(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d
      && this.cells[(z * this.h + y) * this.w + x] !== 0;
  }
  get(x, y, z) { return this.has(x, y, z) ? this.cells[(z * this.h + y) * this.w + x] - 1 : -1; }
  set(x, y, z, rgb) {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return;
    this.cells[(z * this.h + y) * this.w + x] = rgb < 0 ? 0 : rgb + 1;
  }
}

/** 横並びのスライスシート(左端が一番下の層)を格子に読み込む。 */
export function gridFromSheet({ width, height, data }, count) {
  if (!Number.isInteger(count) || count < 1 || width % count) {
    throw new Error('シートの幅がスライス枚数で割り切れません。');
  }
  const w = width / count;
  const grid = new Grid(w, height, count);
  for (let z = 0; z < count; z++) for (let y = 0; y < height; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * width + z * w + x);
    if (data[i + 3] >= 128) grid.set(x, y, z, data[i] << 16 | data[i + 1] << 8 | data[i + 2]);
  }
  return grid;
}

/** 格子を横並びのスライスシート(RGBA)に書き出す。 */
export function sheetFromGrid(grid) {
  const { w, h, d } = grid, width = w * d;
  const data = new Uint8ClampedArray(width * h * 4);
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = grid.get(x, y, z);
    if (c < 0) continue;
    const i = 4 * (y * width + z * w + x);
    data[i] = c >> 16; data[i + 1] = c >> 8 & 255; data[i + 2] = c & 255; data[i + 3] = 255;
  }
  return { width, height: h, data };
}

// ---------------------------------------------------------------- 陰影パレット

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const SHADES = 7;
const BASE_SHADE = 4;

/**
 * 1色から7段階の階調を作る。暗い側は青紫へ、明るい側は黄へ色相をずらす。
 * 連続値の陰影ではなく段階にすることで、限られた色数のドット絵らしさを保つ。
 */
export function makeRamp(rgb) {
  const r = rgb >> 16, g = rgb >> 8 & 255, b = rgb & 255, out = new Uint32Array(SHADES);
  for (let i = 0; i < SHADES; i++) {
    const t = i - BASE_SHADE;
    let c;
    if (t <= 0) {
      const k = Math.pow(0.80, -t), s = 1 - k;
      c = [r * k + 26 * s, g * k + 18 * s, b * k + 62 * s];
    } else {
      const s = t * 0.17;
      c = [r + (255 - r) * s, g + (246 - g) * s, b + (205 - b) * s];
    }
    out[i] = clamp(Math.round(c[0]), 0, 255) << 16 | clamp(Math.round(c[1]), 0, 255) << 8 | clamp(Math.round(c[2]), 0, 255);
  }
  return out;
}

// ---------------------------------------------------------------- 露出面の抽出

/**
 * 格子から「外から見える面」だけを取り出す。
 * 上下に隣り合う面は層を離したときに必要なので、hidden 印を付けて残しておく。
 */
export function compile(grid, { emissive = [], pivot } = {}) {
  const { w, h, d } = grid;
  const p = pivot ?? [w / 2, h / 2, d / 2];
  const colors = [], lookup = new Map(), glow = new Set(emissive);
  const lists = DIRS.map(() => []);
  const flat = [];
  let cells = 0, faces = 0;
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const rgb = grid.get(x, y, z);
    if (rgb < 0) continue;
    cells++;
    if (!lookup.has(rgb)) { lookup.set(rgb, colors.length); colors.push(rgb); }
    const mat = lookup.get(rgb);
    const cx = x + 0.5 - p[0], cy = y + 0.5 - p[1], cz = z + 0.5 - p[2];
    flat.push(cx, cy, cz, mat, z, 0, 0);
    for (let k = 0; k < 6; k++) {
      const { n, u, v } = DIRS[k];
      const nx = x + n[0], ny = y + n[1], nz = z + n[2];
      const hidden = grid.has(nx, ny, nz);
      if (hidden && k > 1) continue;
      if (!hidden) faces++;
      // 面のすぐ外側の8近傍を数えて、くぼみを暗くする(焼き込みAO)
      let occ = 0;
      if (!hidden) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if ((a || b) && grid.has(nx + a * u[0] + b * v[0], ny + a * u[1] + b * v[1], nz + a * u[2] + b * v[2])) occ++;
      }
      lists[k].push(cx + n[0] / 2, cy + n[1] / 2, cz + n[2] / 2, mat, z, hidden ? 1 : 0, occ >= 5 ? 2 : occ >= 2 ? 1 : 0);
    }
  }
  const radius = Math.hypot(
    Math.max(p[0], w - p[0]), Math.max(p[1], h - p[1]), Math.max(p[2], d - p[2]));
  return {
    grid, colors, cells, faces, radius, depth: d,
    lists: lists.map(l => Float32Array.from(l)),
    flat: Float32Array.from(flat),
    ramps: colors.map(c => glow.has(c) ? new Uint32Array(SHADES).fill(c) : makeRamp(c)),
  };
}

// ---------------------------------------------------------------- 行列

export function rotX(a) { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [1, 0, 0, 0, c, -s, 0, s, c]; }
export function rotY(a) { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
export function rotZ(a) { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
export function mul(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
  }
  return o;
}
export function apply(m, v) {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
const SPIN = { x: rotX, y: rotY, z: rotZ };

/** ロール(機首軸) → ピッチ(右軸) → ヨー(鉛直軸) の順に回す。 */
export const orient = (yaw, pitch, roll) => mul(rotZ(yaw), mul(rotX(pitch), rotY(roll)));

// ---------------------------------------------------------------- サンプルバッファ

/** 描画先。毎フレーム使い回して、メモリ確保を避ける。 */
export class Target {
  constructor(width, height = width, samples = 4) {
    this.width = width; this.height = height; this.samples = samples;
    this.sw = width * samples; this.sh = height * samples;
    this.color = new Uint32Array(this.sw * this.sh); // 色+1。0は空
    this.depth = new Float32Array(this.sw * this.sh);
    this.normal = new Uint8Array(this.sw * this.sh);
    this.coverage = new Uint8Array(width * height);
    this.mask = new Uint8Array(width * height);
    this.out = new Uint32Array(width * height); // 色+1。0は透明
  }
  clear() { this.color.fill(0); this.depth.fill(-Infinity); this.normal.fill(0); }
}

const FACE_DEBUG = [0x8fe3c0, 0x3d5a80, 0xf08a4b, 0xd95d39, 0xf6c667, 0xb56576];
const LIGHT = (() => { const l = [-0.48, 0.34, 0.81], m = Math.hypot(...l); return l.map(v => v / m); })();

/** 1つの平行四辺形群を深度テスト付きで塗る。これがレンダラーの心臓部。 */
function drawFaces(t, data, e, colorOf, dirIndex, showHidden) {
  const { ux, uy, uz, vx, vy, vz, ox, oy, oz, m } = e;
  const det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-5) return 0; // 真横を向いた面は画面上の面積がゼロ
  const inv = 1 / det, { sw, sh, color, depth, normal } = t;
  const hx = (Math.abs(ux) + Math.abs(vx)) / 2, hy = (Math.abs(uy) + Math.abs(vy)) / 2;
  let drawn = 0;
  for (let i = 0; i < data.length; i += 7) {
    if (data[i + 4] > e.maxLayer || data[i + 5] && !showHidden) continue;
    const x = data[i], y = data[i + 1], z = data[i + 2] + data[i + 4] * e.gap - e.gapCenter;
    const cx = ox + m[0] * x + m[1] * y + m[2] * z;
    const cy = oy + m[3] * x + m[4] * y + m[5] * z;
    const cz = oz + m[6] * x + m[7] * y + m[8] * z;
    const x0 = Math.max(0, Math.ceil(cx - hx - 0.5)), x1 = Math.min(sw - 1, Math.floor(cx + hx - 0.5));
    const y0 = Math.max(0, Math.ceil(cy - hy - 0.5)), y1 = Math.min(sh - 1, Math.floor(cy + hy - 0.5));
    if (x1 < x0 || y1 < y0) continue;
    const c = colorOf(data[i + 3], data[i + 6]) + 1;
    drawn++;
    for (let sy = y0; sy <= y1; sy++) {
      const dy = sy + 0.5 - cy;
      for (let sx = x0; sx <= x1; sx++) {
        const dx = sx + 0.5 - cx;
        // サンプル中心を面の (u, v) 座標へ逆変換し、±0.5 の内側だけを塗る
        const a = (dx * vy - dy * vx) * inv, b = (dy * ux - dx * uy) * inv;
        if (a > 0.500001 || a < -0.500001 || b > 0.500001 || b < -0.500001) continue;
        const k = sy * sw + sx, dist = cz + a * uz + b * vz;
        if (dist <= depth[k]) continue;
        depth[k] = dist; color[k] = c; normal[k] = dirIndex + 1;
      }
    }
  }
  return drawn;
}

/**
 * モデル(パーツの配列)をサンプルバッファへ描く。
 * part = { mesh, pos:[x,y,z], spin:{axis,angle}, }  pos は親の中心からの位置
 *
 * mode: 'solid'   … 厚み1のボクセル
 *       'flat'    … 厚みゼロの板(真横で消える)
 *       'classic' … 各層を1pxずつ持ち上げる昔ながらの方法(ヨーのみ)
 */
export function rasterize(t, parts, o = {}) {
  const { yaw = 0, pitch = 0, roll = 0, elev = 36, scale = 1, gap = 0, mode = 'solid',
    light = true, debugFaces = false, maxLayer = Infinity, cx = t.width / 2, cy = t.height / 2 } = o;
  if (!o.keep) t.clear();
  const S = t.samples * scale;
  const classic = mode === 'classic';
  const world = classic ? rotZ(yaw) : orient(yaw, pitch, roll);
  const se = Math.sin(elev * RAD), ce = Math.cos(elev * RAD);
  // 画面x, 画面y(下向き), カメラへの近さ
  const view = classic ? [1, 0, 0, 0, 1, -1, 0, 0, 1] : [1, 0, 0, 0, se, -ce, 0, ce, se];
  let drawn = 0;
  for (const part of parts) {
    const local = part.spin ? SPIN[part.spin.axis](part.spin.angle) : null;
    const rot = local && !classic ? mul(world, local) : world;
    const vm = mul(view, rot).map(v => v * S);
    const at = apply(mul(view, world), part.pos ?? [0, 0, 0]);
    const base = {
      m: vm, gap, maxLayer, gapCenter: gap * (part.mesh.depth - 1) / 2,
      ox: cx * t.samples + at[0] * S + 3e-5, oy: cy * t.samples + at[1] * S + 5e-5, oz: at[2] * S,
    };
    const edge = (u, v) => ({
      ...base,
      ux: vm[0] * u[0] + vm[1] * u[1] + vm[2] * u[2], uy: vm[3] * u[0] + vm[4] * u[1] + vm[5] * u[2], uz: vm[6] * u[0] + vm[7] * u[1] + vm[8] * u[2],
      vx: vm[0] * v[0] + vm[1] * v[1] + vm[2] * v[2], vy: vm[3] * v[0] + vm[4] * v[1] + vm[5] * v[2], vz: vm[6] * v[0] + vm[7] * v[1] + vm[8] * v[2],
    });
    const { ramps, colors } = part.mesh;
    const shade = n => {
      if (!light) return mat => colors[mat];
      const wn = apply(rot, n);
      const dot = wn[0] * LIGHT[0] + wn[1] * LIGHT[1] + wn[2] * LIGHT[2];
      const level = Math.round(2.4 + dot * 3); // 光の強さを階調の段へ丸める
      return (mat, ao) => ramps[mat][clamp(level - ao, 0, SHADES - 1)];
    };
    if (mode !== 'solid') {
      const side = vm[8] >= 0 ? DIRS[0].n : DIRS[1].n;
      drawn += drawFaces(t, part.mesh.flat, edge(DIRS[0].u, DIRS[0].v), shade(side), vm[8] >= 0 ? 0 : 1, true);
      continue;
    }
    for (let k = 0; k < 6; k++) {
      const { n, u, v } = DIRS[k];
      if (vm[6] * n[0] + vm[7] * n[1] + vm[8] * n[2] <= 1e-6) continue; // 裏を向いた面は描かない
      const paint = debugFaces ? () => FACE_DEBUG[k] : shade(n);
      drawn += drawFaces(t, part.mesh.lists[k], edge(u, v), paint, k, gap > 0 || maxLayer < part.mesh.depth - 1);
    }
  }
  t.drawn = drawn;
  return t;
}

// ---------------------------------------------------------------- サンプル → 1ピクセル

const voteColor = new Uint32Array(64), voteCount = new Uint8Array(64);

/**
 * 4x4サンプルを1ピクセルにまとめる。
 * pixel:true  … 一番多い色を採用(新しい色は生まれない)
 * pixel:false … 平均する(なめらかだがパレットが崩れる)
 */
export function resolve(t, { pixel = true, outline = 0x1a1430, thin = true } = {}) {
  const { width: W, height: H, samples: s, sw, color, coverage, mask, out } = t;
  const need = s * s / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let n = 0, total = 0, r = 0, g = 0, b = 0;
    for (let j = 0; j < s; j++) {
      let k = (y * s + j) * sw + x * s;
      for (let i = 0; i < s; i++, k++) {
        const c = color[k];
        if (!c) continue;
        total++;
        if (!pixel) { const q = c - 1; r += q >> 16; g += q >> 8 & 255; b += q & 255; continue; }
        let q = 0;
        while (q < n && voteColor[q] !== c) q++;
        if (q === n) { voteColor[n] = c; voteCount[n++] = 1; } else voteCount[q]++;
      }
    }
    const at = y * W + x;
    coverage[at] = total;
    if (!total) { out[at] = 0; continue; }
    if (!pixel) { out[at] = (Math.round(r / total) << 16 | Math.round(g / total) << 8 | Math.round(b / total)) + 1; continue; }
    let best = 0;
    for (let q = 1; q < n; q++) {
      if (voteCount[q] > voteCount[best] || voteCount[q] === voteCount[best] && voteColor[q] < voteColor[best]) best = q;
    }
    out[at] = voteColor[best];
  }
  // 形は色とは別に決める。半分以上覆われたら「中」。
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = y * W + x, c = coverage[at];
    let inside = c >= need;
    if (!inside && thin && c >= need * 0.5) {
      // ローターの羽のような細い部分は、左右(上下)の両隣より濃ければ残す
      const l = x ? coverage[at - 1] : 0, r = x < W - 1 ? coverage[at + 1] : 0;
      const u = y ? coverage[at - W] : 0, d = y < H - 1 ? coverage[at + W] : 0;
      inside = (l < need && r < need && c >= l && c > r) || (u < need && d < need && c >= u && c > d);
    }
    mask[at] = inside ? 1 : 0;
  }
  for (let at = 0; at < out.length; at++) if (!mask[at]) out[at] = 0;
  if (outline != null && outline !== false) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = y * W + x;
    if (mask[at]) continue;
    if (x && mask[at - 1] || x < W - 1 && mask[at + 1] || y && mask[at - W] || y < H - 1 && mask[at + W]) out[at] = outline + 1;
  }
  return t;
}

export function render(t, parts, o = {}) { return resolve(rasterize(t, parts, o), o); }

/** out を RGBA に変換する。 */
export function toRGBA(out, data = new Uint8ClampedArray(out.length * 4)) {
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    if (!c) { data[i * 4 + 3] = 0; continue; }
    const q = c - 1;
    data[i * 4] = q >> 16; data[i * 4 + 1] = q >> 8 & 255; data[i * 4 + 2] = q & 255; data[i * 4 + 3] = 255;
  }
  return data;
}

/** 途中経過をサンプル解像度で可視化する。view: 'samples' | 'depth' | 'normal' */
export function debugRGBA(t, view) {
  const data = new Uint8ClampedArray(t.sw * t.sh * 4);
  let lo = Infinity, hi = -Infinity;
  if (view === 'depth') for (let i = 0; i < t.depth.length; i++) if (t.color[i]) { lo = Math.min(lo, t.depth[i]); hi = Math.max(hi, t.depth[i]); }
  for (let i = 0; i < t.color.length; i++) {
    if (!t.color[i]) continue;
    let r, g, b;
    if (view === 'depth') {
      const v = (t.depth[i] - lo) / (hi - lo || 1);
      r = 34 + 221 * v; g = 26 + 196 * v * v; b = 78 + 90 * v - 60 * v * v;
    } else {
      const c = view === 'normal' ? FACE_DEBUG[t.normal[i] - 1] : t.color[i] - 1;
      r = c >> 16; g = c >> 8 & 255; b = c & 255;
    }
    data.set([r, g, b, 255], i * 4);
  }
  return data;
}
