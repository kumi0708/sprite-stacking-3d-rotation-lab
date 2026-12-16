// すべてのモデルはコードで彫ったオリジナル。画像素材は使っていない。
// 座標: x=右, y=後ろ(0が機首), z=上
import { Grid, compile } from './engine.js';

// ---------------------------------------------------------------- 彫刻の道具
const pick = (c, x, y, z) => typeof c === 'function' ? c(x, y, z) : c;
/** 再現性のある擬似乱数 (0..1) */
export const hash = (x, y = 0, z = 0) => {
  let n = Math.imul(x + 71, 374761393) ^ Math.imul(y + 13, 668265263) ^ Math.imul(z + 37, 2147483647 - 1274126177);
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
};

class Sculpt extends Grid {
  put(x, y, z, c) { const v = pick(c, x, y, z); if (v >= 0) this.set(x, y, z, v); return this; }
  box(x0, y0, z0, x1, y1, z1, c) {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.put(x, y, z, c);
    return this;
  }
  ell(cx, cy, cz, rx, ry, rz, c, keep = () => true) {
    for (let z = Math.floor(cz - rz); z <= cz + rz; z++) for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 <= 1 && keep(x, y, z)) this.put(x, y, z, c);
    }
    return this;
  }
  /** 太さの変わる管 */
  tube(a, b, ra, rb, c) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 2) || 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, r = ra + (rb - ra) * t;
      const p = a.map((v, k) => v + (b[k] - v) * t);
      if (r < 0.6) this.put(Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), c);
      else this.ell(p[0], p[1], p[2], r, r, r, c);
    }
    return this;
  }
  /** 既にあるボクセルだけを塗り替える */
  paint(fn) {
    for (let z = 0; z < this.d; z++) for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.get(x, y, z);
      if (c < 0) continue;
      const v = fn(x, y, z, c);
      if (v !== undefined) this.set(x, y, z, v);
    }
    return this;
  }
  erase(x0, y0, z0, x1, y1, z1) {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, z, -1);
    return this;
  }
}
const part = (grid, opts = {}) => ({ mesh: compile(grid, opts), pos: opts.pos ?? [0, 0, 0], spin: opts.spin });
/** 親格子上の点を、親の中心からの位置へ直す */
const from = (g, x, y, z) => [x - g.w / 2, y - g.h / 2, z - g.d / 2];

// ---------------------------------------------------------------- 複葉機(自機)
function biplane() {
  const RED = 0xd8413a, DEEP = 0xa82c3c, CREAM = 0xf6e3b4, GOLD = 0xf2b134, STEEL = 0x6f7d95, DARK = 0x3a3d55, WOOD = 0xa8693c, NAVY = 0x2f4b7c;
  const g = new Sculpt(47, 44, 22), c = 23;
  const rad = y => y < 5 ? 3.4 : y < 10 ? 4.3 : y < 22 ? 4.2 : 4.2 - (y - 22) * 0.155;
  for (let y = 3; y < 42; y++) {
    const r = rad(y), cz = 8 + Math.max(0, y - 24) * 0.09;
    for (let z = 0; z < 22; z++) for (let x = 12; x < 35; x++) {
      if (((x - c) / r) ** 2 + ((z - cz) / (r * 1.06)) ** 2 > 1) continue;
      const side = Math.abs(z - cz);
      let col = z < cz - r * 0.45 ? CREAM : RED;
      if (side < 1 && y > 10) col = CREAM;
      if (y < 9) col = y === 8 ? GOLD : y < 4 ? DARK : STEEL;
      if (y === 13 || y === 31) col = DEEP;
      g.set(x, y, z, col);
    }
  }
  // 星形エンジンのシリンダー
  for (let k = 0; k < 8; k++) g.put(Math.round(c + Math.cos(k * Math.PI / 4) * 4.4), 5, Math.round(8 + Math.sin(k * Math.PI / 4) * 4.4), DARK);
  // 主翼: 表は赤と金、裏はクリームと紺。ロールすると裏の模様が見える
  const wing = (z, y0, y1, half, upper) => {
    for (let y = y0; y <= y1; y++) for (let x = c - half; x <= c + half; x++) {
      const tip = half - Math.abs(x - c), mid = (y0 + y1) / 2;
      if (tip < 3 && Math.abs(y - mid) > (y1 - y0) / 2 - (3 - tip) * 1.1) continue;
      const ax = Math.abs(x - c);
      let top = ax > half - 5 ? CREAM : ax > half - 7 ? GOLD : RED;
      if (y === y1) top = DEEP;
      if (y === y0) top = ax > half - 5 ? CREAM : DEEP;
      if (upper) { // 翼の上の丸いマーク
        const q = Math.hypot(ax - 13, y - mid);
        if (q < 1.2) top = RED; else if (q < 2.5) top = CREAM; else if (q < 3.7) top = NAVY;
      }
      g.set(x, y, z, top);
      if (y > y0 && y < y1 && tip > 1) g.set(x, y, z - 1, (ax >> 2) % 2 ? NAVY : CREAM);
    }
  };
  wing(5, 13, 21, 20, false);
  wing(17, 10, 19, 23, true);
  for (const s of [-1, 1]) {
    for (const y of [13, 18]) for (let z = 6; z < 16; z++) g.set(c + s * 15, y, z, WOOD);
    for (const y of [12, 17]) for (let z = 11; z < 16; z++) g.set(c + s * 4, y, z, WOOD);
    for (let z = 6; z < 16; z++) g.set(c + s * (5 + (z - 6)), 15, z, STEEL); // 張り線
    // 脚と車輪
    g.tube([c + s * 3, 12, 4], [c + s * 6, 11, 2], 0.5, 0.5, WOOD);
    g.ell(c + s * 7, 11, 2, 1.1, 2.4, 2.4, (x, y, z) => Math.hypot(y - 11, z - 2) < 1.1 ? GOLD : DARK);
  }
  // 尾翼
  for (let y = 35; y < 43; y++) for (let x = c - 10; x <= c + 10; x++) {
    const ax = Math.abs(x - c);
    if (ax > 5 + (y - 34) * 1.1 || (ax > 8 && y > 41)) continue;
    g.set(x, y, 9, ax > 7 ? CREAM : y > 40 ? DEEP : RED);
  }
  for (let z = 10; z < 18; z++) for (let y = 34 + Math.floor((z - 9) * 0.7); y < 43; y++) g.set(c, y, z, z > 15 ? GOLD : y > 40 ? DEEP : z > 12 ? CREAM : RED);
  // 操縦席と飛行士(左右非対称に、なびくスカーフ)
  g.box(c - 2, 20, 12, c + 2, 25, 12, WOOD); g.erase(c - 1, 21, 12, c + 1, 24, 12);
  g.box(c - 1, 22, 11, c + 1, 24, 13, 0x7c4a2d); g.ell(c, 22.5, 15, 1.9, 1.9, 1.9, 0x8d5a34);
  g.box(c - 1, 21, 14, c + 1, 21, 15, 0xf3c39a); g.box(c - 1, 20, 15, c + 1, 20, 15, 0x9ce5f2);
  g.box(c - 2, 19, 12, c + 2, 19, 13, 0x9ce5f2);
  for (let i = 0; i < 9; i++) g.box(c + 1 + Math.round(Math.sin(i * 0.8)), 25 + i, 14 + Math.round(Math.sin(i * 0.9)), c + 2 + Math.round(Math.sin(i * 0.8)), 25 + i, 14 + Math.round(Math.sin(i * 0.9)), 0x3fc1b0);

  const p = new Sculpt(23, 3, 23);
  for (let i = -11; i <= 11; i++) {
    const a = Math.abs(i), wide = a > 3 && a < 10 ? 1 : 0;
    for (let q = -wide; q <= wide; q++) p.set(11 + q, 1, 11 + i, a > 8 ? GOLD : WOOD);
  }
  p.ell(11, 1, 11, 2, 1.6, 2, GOLD);
  return { parts: [part(g), part(p, { pos: from(g, c + 0.5, 2, 8.5), spin: { axis: 'y', speed: 1500 } })], size: 64 };
}

// ---------------------------------------------------------------- クーペ
function car() {
  const BODY = 0x1fa39a, DEEP = 0x17767f, STRIPE = 0xf8e7bd, GLASS = 0x24365c, SHINE = 0x86d5e8, TIRE = 0x2b2a3d, CHROME = 0xc9d3de, FLOOR = 0x4b4763;
  const LAMP = 0xfff2a8, TAIL = 0xff4f5e;
  const g = new Sculpt(27, 54, 18), c = 13;
  const halfAt = y => Math.min(12, 8.5 + Math.sqrt(Math.max(0, y)) * 1.5, 9.5 + Math.sqrt(Math.max(0, 53 - y)) * 1.5);
  const hood = y => y < 18 ? 7.2 + y * 0.13 : y > 42 ? 10 - (y - 42) * 0.08 : 9.6;
  for (let y = 0; y < 54; y++) for (let z = 3; z < 11; z++) {
    const bulge = z < 5 ? -0.8 : z > 8 ? -1.2 * (z - 8) : 0, h = halfAt(y) + bulge;
    if (z > hood(y) || (y < 1 && z > 6) || (z === 3 && (y < 2 || y > 51))) continue;
    for (let x = 0; x < 27; x++) {
      const ax = Math.abs(x - c);
      if (ax > h) continue;
      let col = z < 5 ? DEEP : BODY;
      if (ax >= 3 && ax <= 4 && z > 5) col = STRIPE;
      if (z === 3) col = FLOOR;
      if (ax >= h - 1 && z === 6) col = STRIPE;
      g.set(x, y, z, col);
    }
  }
  // 屋根へ向けてすぼまるキャビン
  for (let z = 10; z < 17; z++) {
    const k = z - 10, y0 = 17 + k * 1.35, y1 = 45 - k * 1.25, h = 10 - k * 0.5;
    for (let y = Math.ceil(y0); y <= y1; y++) for (let x = 0; x < 27; x++) {
      const ax = Math.abs(x - c);
      if (ax > h || (ax > h - 1 && (y < y0 + 1 || y > y1 - 1))) continue;
      let col = GLASS;
      if (z >= 15) col = ax >= 3 && ax <= 4 ? STRIPE : BODY;
      else if (z === 10) col = BODY;
      else if (ax > h - 1.3 && (Math.abs(y - 31) < 1 || y < y0 + 1.2 || y > y1 - 1.2)) col = BODY;
      else if ((x + y + z * 2) % 15 < 3) col = SHINE; // 斜めの映り込み
      g.set(x, y, z, col);
    }
  }
  // 車輪とホイールアーチ
  for (const wy of [11, 42]) for (const s of [-1, 1]) {
    for (let y = wy - 6; y <= wy + 6; y++) for (let z = 0; z < 8; z++) {
      const q = Math.hypot(y - wy, z - 4.2);
      for (let k = 9; k <= 13; k++) {
        const x = c + s * k;
        if (q <= 5.6 && z < 8) g.set(x, y, z, -1);
        if (q <= 4.5 && k < 13) g.set(x, y, z, k === 12 && q < 2.8 ? (q < 1 ? 0xf2b134 : (y + z) % 2 ? CHROME : 0x8a94a8) : TIRE);
      }
    }
  }
  // 顔まわり
  for (const s of [-1, 1]) {
    g.box(c + Math.min(s * 8, s * 6), 0, 5, c + Math.max(s * 8, s * 6), 1, 6, LAMP);
    g.box(c + Math.min(s * 9, s * 6), 52, 6, c + Math.max(s * 9, s * 6), 53, 8, TAIL);
    g.box(c + Math.min(s * 11, s * 12), 20, 10, c + Math.max(s * 11, s * 12), 21, 11, BODY); // ミラー
    g.box(c + s * 8, 49, 10, c + s * 8, 50, 12, DEEP);
  }
  g.box(c - 5, 0, 4, c + 5, 0, 5, (x) => x % 2 ? TIRE : CHROME);
  g.box(c - 3, 53, 5, c + 3, 53, 6, 0xf4f0dc);
  g.box(c - 10, 49, 13, c + 10, 52, 13, (x, y) => y === 52 ? DEEP : BODY); // ウイング
  g.box(c - 3, 7, 9, c + 3, 12, 9, DEEP); g.box(c - 2, 8, 9, c + 2, 8, 9, TIRE); // エアスクープ
  g.box(c + 7, 19, 10, c + 7, 19, 10, CHROME);
  // 下から見える床: エンジン、シャフト、片側だけのマフラー
  g.box(c - 4, 8, 2, c + 4, 16, 2, 0x8a94a8); g.box(c - 3, 10, 1, c + 3, 14, 1, 0x646e86);
  g.box(c, 17, 2, c, 41, 2, CHROME); g.box(c - 8, 42, 2, c + 8, 42, 2, 0x8a94a8); g.box(c - 2, 40, 1, c + 2, 44, 2, 0x646e86);
  g.box(c + 4, 17, 2, c + 4, 49, 2, 0xc77b4a); g.box(c + 3, 44, 1, c + 7, 50, 2, CHROME); g.box(c + 5, 51, 2, c + 6, 53, 3, CHROME);
  g.box(c - 8, 22, 2, c - 4, 36, 2, (x, y) => y % 4 ? 0x3a3752 : 0x68627f);
  return { parts: [part(g, { emissive: [LAMP, TAIL] })], size: 72 };
}

// ---------------------------------------------------------------- 救助ヘリ
function helicopter() {
  const OR = 0xf07c2e, WHITE = 0xf7f1df, DEEP = 0xbd4b2c, GLASS = 0x27487a, SHINE = 0x9fe3f0, DARK = 0x35364f, STEEL = 0x8c9ab0, RED = 0xff5a5a;
  const g = new Sculpt(23, 66, 27), c = 11;
  g.ell(c, 17, 12, 8.4, 15, 8.2, (x, y, z) => {
    if (y < 14 && z > 8 + (y - 3) * 0.1) {
      if (x === c || (y === 11) || z === 12 && y < 9) return DARK;
      return (x + z + y) % 11 < 2 ? SHINE : GLASS;
    }
    if (z < 7) return DEEP;
    if (z === 9 || z === 10) return WHITE;
    return z > 15 ? WHITE : OR;
  }, (x, y, z) => z > 4);
  // 横の窓と赤十字
  g.paint((x, y, z) => {
    if (Math.abs(x - c) < 5) return;
    if (y >= 16 && y <= 21 && z >= 11 && z <= 15) return y === 16 || y === 21 || z === 11 ? DARK : (y + z) % 7 < 2 ? SHINE : GLASS;
    const dy = y - 26, dz = z - 12;
    if (Math.abs(dy) <= 2 && Math.abs(dz) <= 2) return dy === 0 || dz === 0 ? RED : WHITE;
  });
  // エンジン覆いとテールブーム
  g.ell(c, 21, 20, 4.6, 9, 3.4, (x, y, z) => y < 14 ? DARK : z > 21 ? WHITE : OR);
  g.box(c - 4, 27, 19, c - 3, 30, 20, STEEL); g.box(c + 3, 27, 19, c + 4, 30, 20, STEEL);
  g.tube([c, 28, 14], [c, 60, 17], 3.6, 1.5, (x, y) => (y >> 2) % 5 === 0 ? WHITE : OR);
  for (let z = 14; z < 27; z++) for (let y = 55 + ((z - 14) * 0.6 | 0); y < 62 + ((z - 14) * 0.3 | 0); y++) { g.set(c, y, z, z > 22 ? WHITE : z > 20 ? DEEP : OR); }
  g.box(c - 6, 52, 16, c + 6, 55, 16, (x) => Math.abs(x - c) > 4 ? WHITE : OR);
  g.box(c - 1, 20, 23, c + 1, 22, 25, STEEL);
  g.box(c, 12, 4, c, 12, 5, RED); g.put(c, 62, 26, RED);
  g.box(c + 8, 15, 17, c + 9, 20, 17, STEEL); g.box(c + 9, 17, 16, c + 9, 17, 16, 0xf2b134); // 片側だけのホイスト

  const s = new Sculpt(21, 32, 7);
  for (const x of [1, 19]) {
    s.box(x, 3, 0, x, 30, 0, DARK); s.box(x, 1, 1, x, 2, 1, DARK); s.put(x, 0, 2, DARK);
    for (const y of [9, 23]) s.tube([x, y, 0], [x < 10 ? 6 : 14, y, 6], 0.5, 0.5, STEEL);
  }
  const r = new Sculpt(67, 67, 3), q = 33;
  for (let i = -33; i <= 33; i++) for (let k = -1; k <= 1; k++) {
    const col = Math.abs(i) > 29 ? RED : Math.abs(i) > 25 ? WHITE : DARK;
    r.set(q + i, q + k, 1, col); r.set(q + k, q + i, 1, col);
  }
  r.ell(q, q, 1, 3, 3, 1.4, STEEL);
  const tr = new Sculpt(3, 15, 15);
  for (let i = -7; i <= 7; i++) { tr.set(1, 7 + i, 7, Math.abs(i) > 5 ? RED : DARK); tr.set(1, 7, 7 + i, Math.abs(i) > 5 ? RED : DARK); }
  tr.ell(1, 7, 7, 1.4, 1.5, 1.5, STEEL);
  return {
    parts: [part(g, { emissive: [RED] }), part(s, { pos: from(g, c + 0.5, 18, 3) }),
      part(r, { pos: from(g, c + 0.5, 21.5, 26.5), spin: { axis: 'z', speed: 620 } }),
      part(tr, { pos: from(g, c + 2, 62, 21), spin: { axis: 'x', speed: 900 } })], size: 92,
  };
}

// ---------------------------------------------------------------- 竜
function dragon() {
  const SK = 0x5a4fc4, DK = 0x3d3592, HI = 0x8b7cf0, BELLY = 0xf5cf8e, BELLY2 = 0xdfa566, HORN = 0xf9ecca, SPIKE = 0xff8a5c, EYE = 0xffe04d;
  const g = new Sculpt(31, 92, 30), c = 15;
  const scale = (x, y, z) => hash(x >> 1, y >> 1, z >> 1) > 0.78 ? HI : hash(x, y >> 1, z) < 0.18 ? DK : SK;
  // 背骨に沿って太さを変える [y, z, 半径, xのずれ]
  const spine = [[12, 21, 3, 0], [20, 18, 3.4, 0], [28, 15, 5.2, 0], [38, 14, 6.4, 0], [48, 13, 5.2, 0], [57, 12, 3.6, 1], [66, 12, 2.7, 4], [75, 13, 2, 5], [83, 15, 1.4, 2], [89, 16, 0.8, -1]];
  for (let i = 1; i < spine.length; i++) {
    const [y0, z0, r0, x0] = spine[i - 1], [y1, z1, r1, x1] = spine[i];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t, r = r0 + (r1 - r0) * t, x = c + x0 + (x1 - x0) * t;
      g.ell(x, y, z, r, r, r, (a, b, d) => d < z - r * 0.35 && Math.abs(a - x) < r * 0.75 ? (b % 3 ? BELLY : BELLY2) : scale(a, b, d));
    }
    const sy = Math.round((y0 + y1) / 2), sz = Math.round((z0 + z1) / 2 + (r0 + r1) / 2), sx = Math.round(c + (x0 + x1) / 2);
    g.box(sx, sy - 1, sz, sx, sy + 2, sz + 1, SPIKE); g.box(sx, sy + 1, sz + 2, sx, sy + 3, sz + 2, SPIKE);
    g.box(sx, y0, Math.round(z0 + r0), sx, y0 + 2, Math.round(z0 + r0) + 1, SPIKE);
  }
  // 尾の先の刃
  for (let y = 84; y < 92; y++) for (let x = -5; x <= 5; x++) if (Math.abs(x) <= 5 - Math.abs(y - 87)) g.set(c - 1 + x, y, 16, SPIKE);
  // 頭・角・目・牙
  g.ell(c, 10, 22, 4.6, 5, 3.9, (x, y, z) => z < 20 ? BELLY : scale(x, y, z));
  g.ell(c, 4.5, 20.5, 3, 4.6, 2.3, (x, y, z) => z < 20 ? BELLY : scale(x, y, z));
  for (const s of [-1, 1]) {
    g.tube([c + s * 3, 12, 25], [c + s * 6, 20, 28], 1, 0.5, HORN); g.tube([c + s * 4, 12, 21], [c + s * 7, 16, 21], 1, 0.5, SPIKE);
    g.box(c + s * 4, 8, 23, c + s * 4, 9, 23, EYE); g.put(c + s * 4, 8, 23, 0x201738); g.put(c + s * 3, 7, 24, DK);
    g.put(c + s * 1, 0, 22, DK); g.put(c + s * 2, 2, 18, HORN); g.put(c + s * 2, 4, 18, HORN);
    // たたんだ脚
    for (const [y, r] of [[32, 2.2], [47, 2.8]]) {
      g.ell(c + s * 5, y, 9, r, r + 1, r + 0.6, scale); g.tube([c + s * 6, y, 8], [c + s * 6, y + 5, 5], 1.4, 1.1, SK);
      for (const k of [-1, 0, 1]) g.box(c + s * 6 + k, y + 2, 4, c + s * 6 + k, y + 3, 4, HORN);
    }
  }
  // 翼: 付け根を軸に羽ばたく別パーツ
  const wing = s => {
    const w = new Sculpt(38, 40, 4);
    const X = i => s > 0 ? i : 37 - i;
    const lead = i => i < 15 ? 12 - i * 0.6 : 3 + (i - 15) * 0.42; // 前縁
    for (let i = 0; i < 38; i++) {
      const y0 = lead(i), seg = (i % 12) / 12, y1 = 35 - i * 0.5 - Math.sin(seg * Math.PI) * 4.5 + (i < 4 ? -8 + i * 2 : 0);
      for (let y = Math.ceil(y0); y <= y1; y++) {
        const t = (y - y0) / (y1 - y0);
        w.set(X(i), y, 1, t > 0.82 ? 0xd9527f : t > 0.45 ? 0xf0786e : 0xf79a6b);
        if (t < 0.9 && hash(i, y) > 0.94) w.set(X(i), y, 1, 0xffc07a);
      }
    }
    const bone = (a, b, r) => w.tube([X(a[0]), a[1], 2], [X(b[0]), b[1], 2], r, 0.5, (x, y, z) => z < 1 ? -1 : z === 3 ? HI : DK);
    bone([0, 13], [15, 4], 1.5); bone([15, 4], [37, 13], 1.3); bone([15, 4], [24, 24], 1); bone([15, 4], [12, 29], 1);
    w.box(X(15), 0, 2, X(15), 3, 2, HORN);
    return w;
  };
  return {
    parts: [part(g, { emissive: [EYE] }),
      part(wing(1), { pivot: [0, 13, 2], pos: from(g, c + 4, 33, 19), spin: { axis: 'y', flap: -1 } }),
      part(wing(-1), { pivot: [38, 13, 2], pos: from(g, c - 3, 33, 19), spin: { axis: 'y', flap: 1 } })], size: 116,
  };
}

// ---------------------------------------------------------------- 空に浮かぶ島
function island() {
  const G1 = 0x6cc04a, G2 = 0x8fd657, G3 = 0x4a9d4f, R1 = 0x8a7a8f, R2 = 0x6a5b7a, R3 = 0xa99a9f, DIRT = 0x9a6642, PATH = 0xe6c88c, WATER = 0x4cc4e6, FOAM = 0xd9f7fb;
  const WALL = 0xf8ead0, ROOF = 0xe2574c, ROOF2 = 0xb93f4a, WOOD = 0x8c5a3a, LIGHTC = 0xffdf70;
  const N = 56, g = new Sculpt(N, N, 66), c = 27.5, T = 30;
  const ang = (x, y) => Math.atan2(y - c, x - c);
  const edge = (x, y) => 24 + Math.sin(ang(x, y) * 3 + 1) * 1.7 + Math.sin(ang(x, y) * 7) * 1.1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = Math.hypot(x - c, y - c), e = edge(x, y);
    if (q > e) continue;
    const t = q / e, under = Math.round(T - 4 - (1 - t ** 1.7) * 23 - hash(x >> 2, y >> 2) * 4 * (1 - t));
    for (let z = Math.max(0, under); z <= T; z++) {
      const strata = (z + (hash(x >> 2, y >> 2) * 3 | 0)) % 7;
      g.set(x, y, z, z === T ? (hash(x, y) > 0.8 ? G2 : hash(x >> 1, y >> 1, 4) > 0.8 ? G3 : G1) : z > T - 3 ? (z === T - 1 && hash(x, y, 2) > 0.4 ? G3 : DIRT) : strata < 2 ? R2 : hash(x, y, z) > 0.86 ? R3 : R1);
    }
  }
  // 底に埋まった光る水晶(ひっくり返すと見つかる)
  for (const [x, y, z, h] of [[20, 25, 9, 8], [34, 32, 8, 9], [28, 20, 7, 7], [39, 22, 15, 6]]) for (let i = 0; i < h; i++) g.ell(x, y, z - i + 2, 1.9 - i * 0.2, 1.9 - i * 0.2, 1, i > h - 3 ? 0xc9fff4 : 0x56e0d0);
  // 池と、縁から落ちる滝
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = ((x - 40) / 8) ** 2 + ((y - 38) / 6) ** 2;
    if (q < 1 && g.has(x, y, T)) g.set(x, y, T, hash(x, y >> 1, 8) > 0.82 ? FOAM : WATER);
  }
  for (let y = 40; y < N; y++) for (let x = 39; x < 44; x++) if (g.has(x, y, T)) g.set(x, y, T, (x + y) % 5 ? WATER : FOAM);
  for (let x = 39; x < 44; x++) { let y = N - 1; while (y > 0 && !g.has(x, y, T)) y--; for (let z = T; z > 9 + hash(x) * 6; z--) g.set(x, y + 1, z, (z + x * 2) % 5 < 2 ? FOAM : WATER); }
  // 小道
  for (let i = 0; i < 26; i++) { const y = 26 + i, x = 19 + Math.round(Math.sin(i * 0.28) * 4); for (let k = 0; k < 3; k++) if (g.has(x + k, y, T)) g.set(x + k, y, T, hash(x + k, y) > 0.75 ? 0xcfa872 : PATH); }
  // 家
  g.box(12, 14, T + 1, 25, 25, T + 8, (x, y, z) => z === T + 1 ? R1 : x === 12 || x === 25 ? (y === 14 || y === 25 ? WOOD : WALL) : WALL);
  for (let k = 0; k < 8; k++) g.box(10, 12 + k, T + 8 + k, 27, 27 - k, T + 8 + k, (x, y) => (x + (k % 2) * 2) % 4 === 0 ? ROOF2 : ROOF);
  for (let k = 0; k < 6; k++) for (const x of [12, 25]) g.box(x, 15 + k, T + 9 + k, x, 24 - k, T + 9 + k, WALL);
  g.box(18, 25, T + 1, 21, 26, T + 6, (x, y, z) => y === 26 ? (x === 20 && z === T + 3 ? LIGHTC : WOOD) : WOOD);
  g.box(14, 26, T + 4, 16, 26, T + 6, LIGHTC); g.box(23, 26, T + 4, 24, 26, T + 6, LIGHTC); g.box(26, 17, T + 4, 26, 20, T + 6, LIGHTC); g.box(11, 17, T + 4, 11, 20, T + 6, LIGHTC);
  g.box(22, 15, T + 12, 24, 17, T + 19, (x, y, z) => z === T + 19 ? 0x4a4058 : R3);
  // 風車の塔
  for (let z = 0; z < 20; z++) { const r = 5.4 - z * 0.11; g.ell(40, 18, T + 1 + z, r, r, 0.9, (x, y) => z < 3 ? R1 : z % 7 === 0 ? 0xe0cba6 : WALL); }
  for (let z = 0; z < 7; z++) { const r = 5 - z * 0.75; g.ell(40, 18, T + 21 + z, r, r, 0.9, z % 2 ? 0x3a78b5 : 0x4f9ad6); }
  g.box(39, 22, T + 1, 41, 23, T + 5, WOOD); g.box(39, 22, T + 11, 41, 22, T + 13, LIGHTC); g.box(40, 22, T + 18, 40, 25, T + 18, WOOD);
  // 木
  const tree = (x, y, h, r, a, b) => {
    g.tube([x, y, T + 1], [x, y, T + h], 1.2, 1, WOOD);
    for (const [dx, dy, dz, k] of [[0, 0, 0, 1], [-r * .5, r * .3, -r * .35, .7], [r * .5, -.2 * r, -r * .25, .75], [0, -r * .5, -r * .1, .7]]) g.ell(x + dx, y + dy, T + h + r * 0.5 + dz, r * k, r * k, r * k * .9, (X, Y, Z) => hash(X >> 1, Y >> 1, Z >> 1) > 0.62 ? b : a);
  };
  tree(9, 33, 7, 5.5, 0x3f9b58, 0x62bd5c); tree(31, 8, 6, 4.8, 0xf28ba8, 0xffb9c6); tree(30, 44, 5, 4.2, 0xf28ba8, 0xffb9c6); tree(48, 28, 4, 3.6, 0x3f9b58, 0x7acb62);
  // 花と柵と灯籠
  for (let i = 0; i < 90; i++) { const x = hash(i, 1) * N | 0, y = hash(i, 2) * N | 0; if ([G1, G2, G3].includes(g.get(x, y, T)) && !g.has(x, y, T + 1)) g.set(x, y, T + 1, [0xfff3d0, 0xffd34d, 0xff7f8e, G2, G3][i % 5]); }
  for (let x = 12; x < 18; x += 2) g.box(x, 31, T + 1, x, 31, T + 3, WOOD); g.box(12, 31, T + 2, 16, 31, T + 2, WOOD);
  g.box(26, 33, T + 1, 26, 33, T + 5, WOOD); g.box(25, 32, T + 6, 27, 34, T + 7, LIGHTC); g.box(25, 32, T + 8, 27, 34, T + 8, ROOF2);

  const b = new Sculpt(31, 3, 31), m = 15;
  for (let i = -15; i <= 15; i++) {
    b.set(m + i, 1, m, WOOD); b.set(m, 1, m + i, WOOD);
    if (Math.abs(i) > 3) for (let k = 1; k <= 4; k++) { const col = (k + Math.abs(i)) % 4 === 0 || k === 4 ? 0xd9b98a : 0xfff6df; const s = Math.sign(i); b.set(m + i, 0, m + k * s, col); b.set(m - k * s, 0, m + i, col); }
  }
  b.ell(m, 1, m, 2, 1.5, 2, ROOF);
  return { parts: [part(g, { emissive: [LIGHTC, 0x56e0d0, 0xc9fff4] }), part(b, { pos: from(g, 40.5, 26.5, T + 18.5), spin: { axis: 'y', speed: 70 } })], size: 104 };
}

// ---------------------------------------------------------------- ゲームの小物
function star() {
  const g = new Sculpt(17, 5, 17), c = 8;
  for (let z = 0; z < 17; z++) for (let x = 0; x < 17; x++) {
    const a = Math.atan2(x - c, z - c), q = Math.hypot(x - c, z - c), k = Math.abs(((a / (Math.PI * 2) * 5 + 5.5) % 1) - 0.5) * 2;
    const r = 8.4 - 4.6 * (1 - k) ** 0.8 * 1.0;
    const R = 3.9 + (8.6 - 3.9) * k;
    if (q > Math.min(R, 8.6) && q > r - 2) continue;
    for (let y = 0; y < 5; y++) if (q < R - Math.abs(y - 2) * 1.0) g.set(x, y, z, q > R - 2 ? 0xf0a020 : 0xffd84a);
  }
  return { parts: [part(g)], size: 22 };
}
function mine() {
  const g = new Sculpt(21, 21, 21), c = 10;
  for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.7, .7, 0], [.7, -.7, 0], [0, .7, .7], [0, .7, -.7], [.7, 0, .7], [.7, 0, -.7]]) for (const s of [-1, 1]) g.tube([c + v[0] * s * 6, c + v[1] * s * 6, c + v[2] * s * 6], [c + v[0] * s * 10, c + v[1] * s * 10, c + v[2] * s * 10], 1, 0.5, 0xe8e2d0);
  g.ell(c, c, c, 7.2, 7.2, 7.2, (x, y, z) => z === c ? 0xffb03b : Math.abs(x - c) < 3 && Math.abs(z - c - 2) < 2 && y > 14 ? 0xff5460 : z > 10 ? 0x6a5694 : 0x4b3f74);
  return { parts: [part(g, { emissive: [0xff5460] })], size: 32 };
}
function tower(seed) {
  const H = 74, g = new Sculpt(21, 21, H), c = 10;
  for (let z = 0; z < H; z++) {
    const cap = z > H - 8, base = z < 7, r = base ? 9.6 - z * 0.15 : cap ? 9.4 : 7.8;
    for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
      const q = Math.max(Math.abs(x - c), Math.abs(y - c)) * 0.62 + Math.hypot(x - c, y - c) * 0.45;
      if (q > r) continue;
      if (z > H - 4 && ((x >> 2) + (y >> 2)) % 2) continue; // 崩れた胸壁
      const row = z >> 2, joint = z % 4 === 0 || (x + y + (row % 2) * 4) % 8 === 0;
      let col = joint ? 0x84708a : hash(row, (x + y) >> 3, seed) > 0.7 ? 0xd8bfa2 : 0xc2a692;
      if (hash(x >> 1, y >> 1, (z >> 2) + seed * 9) > 0.8 - (z < 24 ? 0.25 : 0)) col = z < 8 ? 0x3d7a78 : 0x6da650;
      if (z > H - 12 && z < H - 8) col = 0xd8544f;
      if (z === H - 12 || z === H - 8) col = 0xf2c14e;
      if (Math.abs(x - c) < 2 && y > 14 && z > 34 && z < 43) col = 0xffd970;
      if (!g.has(x, y, z)) g.set(x, y, z, col);
    }
  }
  return { parts: [part(g, { emissive: [0xffd970] })], size: 92 };
}
function isle(seed) {
  const N = 52, g = new Sculpt(N, N, 30), c = 25.5;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = Math.atan2(y - c, x - c), e = 20 + Math.sin(a * 3 + seed) * 3.4 + Math.sin(a * 5 + seed * 2) * 1.8, t = Math.hypot(x - c, y - c) / e;
    if (t > 1.2) continue;
    const h = t > 1 ? 0 : t > 0.78 ? 1 : 2 + (1 - t) * 6 + hash(x >> 2, y >> 2, seed) * 2;
    for (let z = 0; z <= h; z++) g.set(x, y, z, t > 1.06 ? 0x5fd0d6 : t > 1 ? 0xc9f4ea : t > 0.78 ? (hash(x, y, seed) > 0.85 ? 0xe9bd7d : 0xf8dca0) : z > h - 1 ? (hash(x >> 1, y >> 1, seed) > 0.7 ? 0x9bdc5c : 0x5fb64e) : 0xb98a66);
  }
  const palm = (x, y, lean) => {
    g.tube([x, y, 3], [x + lean, y, 19], 1, 0.7, (X, Y, Z) => Z % 3 ? 0x9a6a44 : 0x7b5038);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + seed; let p = [x + lean, y, 20]; for (let i = 1; i < 9; i++) { const q = [x + lean + Math.cos(a) * i, y + Math.sin(a) * i, 20 + Math.sin(i * 0.42) * 2.4 - i * 0.35]; g.tube(p, q, i < 7 ? 0.9 : 0.5, 0.5, i > 5 ? 0x8ddb5a : 0x38a05a); p = q; } }
    g.ell(x + lean, y, 18, 1.5, 1.5, 1.2, 0x7a4a30);
  };
  palm(18, 24, -3); palm(31, 18, 4);
  if (seed % 2) { g.box(25, 28, 5, 34, 34, 11, (x, y, z) => x % 3 === 0 ? 0xc99257 : 0xe3b673); for (let k = 0; k < 5; k++) g.box(23 + k, 26 + k, 11 + k, 36 - k, 36 - k, 11 + k, k % 2 ? 0xe9c36c : 0xc99a4b); g.box(29, 35, 5, 30, 35, 9, 0x5b3d38); }
  else { g.ell(30, 31, 6, 5.5, 4, 5, (x, y, z) => hash(x >> 1, y >> 1, z >> 1) > 0.6 ? 0xa9a0ad : 0x837a92); g.tube([22, 34, 4], [22, 34, 11], 0.5, 0.5, 0x7b5038); g.box(23, 34, 8, 27, 34, 11, 0xff6f61); }
  return { parts: [part(g)], size: 74 };
}
function cloud(seed) {
  const g = new Sculpt(54, 30, 20);
  for (let i = 0; i < 8; i++) { const x = 9 + i * 5 + hash(i, seed) * 3, r = 5 + hash(i, seed, 3) * 4 + (i > 1 && i < 6 ? 1.5 : 0); g.ell(x, 14 + (hash(i, seed, 5) - 0.5) * 8, 6 + hash(i, seed, 7) * 2, r, r * 0.9, r * 0.85, 0xf3f0ff, (a, b, z) => z > 2 && z < 20); }
  return { parts: [part(g)], size: 66 };
}
/** 敵の飛行船 */
function airship() {
  const g = new Sculpt(25, 62, 29), c = 12;
  g.ell(c, 30, 17, 10.5, 29, 10.5, (x, y, z) => { const a = Math.atan2(x - c, z - 17); if (y > 25 && y < 34) return Math.hypot(y - 29.5, (Math.abs(x - c) > 7 ? z - 17 : 9)) < 3 ? 0xffd45c : 0x4a2f5c; return Math.floor((a + Math.PI) * 2.55) % 2 ? 0x7a4ba0 : 0x935fba; });
  g.box(c - 3, 22, 2, c + 3, 38, 6, (x, y, z) => z === 5 && y % 3 ? 0xffdf7a : z === 2 ? 0x5b3b43 : 0x9a6248); g.box(c - 2, 25, 6, c + 2, 35, 8, 0x5b3b43);
  for (let i = 0; i < 12; i++) { g.box(c - 12 + (11 - i) * 0 + Math.max(0, 8 - i), 48 + i, 17, c + 12 - Math.max(0, 8 - i), 48 + i, 17, 0xe2556a); g.box(c, 48 + i, 17 - Math.min(10, 4 + i), c, 48 + i, 17 + Math.min(10, 4 + i), 0xe2556a); }
  return { parts: [part(g, { emissive: [0xffdf7a] })], size: 76 };
}

const FACTORY = {
  biplane, car, helicopter, dragon, island, star, mine, airship,
  tower0: () => tower(0), tower1: () => tower(1),
  isle0: () => isle(1), isle1: () => isle(2), isle2: () => isle(5),
  cloud0: () => cloud(1), cloud1: () => cloud(4),
};
const cache = new Map();
/** モデルを取り出す。初回だけ彫って、以後は使い回す。 */
export function model(name) {
  if (!cache.has(name)) cache.set(name, { name, ...FACTORY[name]() });
  return cache.get(name);
}
export const SHOWCASE = ['biplane', 'dragon', 'helicopter', 'island', 'car'];

/** 時刻 t(秒) の各パーツの回転を決めて、描画用の配列を返す。 */
export function pose(m, t = 0) {
  return m.parts.map(p => {
    if (!p.spin) return p;
    const { axis, speed, flap } = p.spin;
    return { ...p, spin: { axis, angle: flap ? flap * (Math.sin(t * 4.2) * 32 + 8) : (speed * t) % 360 } };
  });
}
