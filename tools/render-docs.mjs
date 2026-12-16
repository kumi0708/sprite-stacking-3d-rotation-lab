// README の図を、デモと同じレンダラーで描き出す:  npm run docs
import { mkdirSync, statSync, readdirSync } from 'node:fs';
import { Target, rasterize, resolve, render, toRGBA, debugRGBA, sheetFromGrid, makeRamp, SHADES } from '../src/engine.js';
import { model, pose, SHOWCASE } from '../src/models.js';
import { writePNG } from './png.mjs';
import { writeGIF } from './gif.mjs';
const OUT = new URL('../docs/images/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });

// ---- 小さな画像合成の道具
const SKY = [[140, 203, 224], [160, 213, 229], [180, 222, 233], [200, 231, 236], [219, 239, 238]];
class Img {
  constructor(w, h, bg = 'sky') {
    this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // 空の段差は市松模様でなじませる
      const s = y / h * 4.6, k = Math.min(4, Math.floor(s + ((x + y) % 2 ? 0.12 : -0.12) + 0.12));
      this.data.set([...(bg === 'sky' ? SKY[k] : bg), 255], (y * w + x) * 4);
    }
  }
  put(x, y, rgb) { if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.data.set([rgb >> 16, rgb >> 8 & 255, rgb & 255, 255], (y * this.width + x) * 4); }
  rect(x, y, w, h, rgb) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, rgb); return this; }
  draw(px, w, h, x0 = 0, y0 = 0, z = 1) {
    for (let y = 0; y < h * z; y++) for (let x = 0; x < w * z; x++) {
      const a = ((y / z | 0) * w + (x / z | 0)) * 4;
      if (px[a + 3]) this.put(x0 + x, y0 + y, px[a] << 16 | px[a + 1] << 8 | px[a + 2]);
    }
    return this;
  }
  target(t, x = 0, y = 0, z = 1) { return this.draw(toRGBA(t.out), t.width, t.height, x, y, z); }
  zoom(z) { return new Img(this.width * z, this.height * z).draw(this.data, this.width, this.height, 0, 0, z); }
}
const png = (name, img) => writePNG(OUT + name, img);
const gif = (name, n, w, h, draw, zoom = 3, delay = 5) => writeGIF(OUT + name, { width: w, height: h, zoom, delay, frames: Array.from({ length: n }, (_, i) => draw(i / n, new Img(w, h)).data) });
const INK = 0x1a1430, S = 100, t = new Target(S), car = model('car').parts;
const shot = (parts, o, size = S) => render(size === S ? t : new Target(size), parts, o);
const spinPose = (m, f) => m.parts.map(p => !p.spin ? p : { ...p, spin: { axis: p.spin.axis, angle: p.spin.flap ? p.spin.flap * (Math.sin(f * Math.PI * 2 * 2) * 32 + 8) : f * 360 * (p.spin.speed > 500 ? 5 : 1) } });

// 1. 平らなスライスとボクセルの比較(真横の近くではゆっくり回す)
const slow = f => f * 360 + Math.sin(f * Math.PI * 4) * 22;
gif('flat-vs-solid.gif', 72, 200, 96, (f, im) => {
  const o = { elev: 90, roll: slow(f), scale: 1.45 };
  im.target(shot(car, { ...o, mode: 'flat', outline: null }), 0, -2); im.target(shot(car, o), 100, -2);
  return im.rect(99, 0, 2, 96, INK);
});
// 2. 車のスライス一覧と、層を離す動き
{
  const g = car[0].mesh.grid, s = sheetFromGrid(g), im = new Img(9 * 29 + 1, 2 * 56 + 1, [26, 20, 48]);
  for (let z = 0; z < g.d; z++) { const x0 = z % 9 * 29 + 1, y0 = (z / 9 | 0) * 56 + 1; im.rect(x0, y0, 28, 55, z % 2 ? 0xd5ebee : 0xc5e2e8); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const c = g.get(x, y, z); if (c >= 0) im.put(x0 + x, y0 + y, c); } }
  png('slices.png', im.zoom(3)); void s;
}
gif('layers.gif', 48, 120, 130, (f, im) => im.target(shot(car, { yaw: -35 + f * 360, elev: 32, gap: (1 - Math.cos(f * Math.PI * 2)) * 1.6, scale: 1.05, cy: 65 }, 130), -5, 0));
// 3. 従来方式と、自由な3軸回転
gif('classic.gif', 48, S, S, (f, im) => im.target(shot(car, { yaw: f * 360, mode: 'classic', scale: 1.4, outline: INK })));
for (const axis of ['yaw', 'pitch', 'roll']) gif(`axis-${axis}.gif`, 40, 72, 72, (f, im) => im.target(shot(spinPose(model('biplane'), f), { yaw: -30, elev: 34, [axis]: (axis === 'yaw' ? -30 : 0) + f * 360 }, 72)), 3);
// 4. 面の向き・深度・サンプル
gif('faces.gif', 48, S, S, (f, im) => im.target(shot(car, { yaw: f * 360, elev: 30, roll: Math.sin(f * Math.PI * 2) * 35, scale: 1.45, debugFaces: true })));
const heli = { yaw: 40, elev: 24, roll: 12, scale: 1.05 };
png('heli-color.png', new Img(S, S).target(shot(pose(model('helicopter'), 0.06), heli)).zoom(4));
png('heli-depth.png', new Img(S * 4, S * 4).draw(debugRGBA(rasterize(t, pose(model('helicopter'), 0.06), heli), 'depth'), S * 4, S * 4));
// 5. 多数決と平均(同じ場所を拡大)
{
  const z = new Target(22), o = { yaw: 24, elev: 42, roll: 22, cx: 1, cy: 17 }, parts = pose(model('biplane'), 0.06), K = 16;
  rasterize(z, parts, o);
  const a = new Img(22 * K, 22 * K).draw(debugRGBA(z, 'samples'), 88, 88, 0, 0, K / 4);
  for (let i = 1; i < 22; i++) { a.rect(i * K, 0, 1, 22 * K, 0x53668a); a.rect(0, i * K, 22 * K, 1, 0x53668a); }
  png('vote-samples.png', a);
  png('vote-majority.png', new Img(22 * K, 22 * K).target(resolve(z, { outline: null }), 0, 0, K));
  png('vote-average.png', new Img(22 * K, 22 * K).target(resolve(z, { outline: null, pixel: false }), 0, 0, K));
}
// 6. 陰影の階調
{
  const cols = [0xd8413a, 0xf2b134, 0x1fa39a, 0x5a4fc4, 0x6cc04a, 0x8a7a8f], im = new Img(SHADES * 16 + 1, cols.length * 12 + 1, [26, 20, 48]);
  cols.forEach((c, r) => makeRamp(c).forEach((v, i) => im.rect(i * 16 + 1, r * 12 + 1, 15, 11, v)));
  png('ramps.png', im.zoom(4));
  for (const light of [false, true]) png(`light-${light ? 'on' : 'off'}.png`, new Img(S, S).target(shot(pose(model('island'), 0.2), { yaw: -28, elev: 32, light })).zoom(4));
}
// 7. 輪郭線の前後
for (const on of [false, true]) png(`outline-${on ? 'on' : 'off'}.png`, new Img(S, S).target(shot(pose(model('dragon'), 0.12), { yaw: -32, elev: 38, roll: 12, scale: 0.92, outline: on ? INK : null })).zoom(4));
// 8. 部品の動きと全モデル
gif('parts.gif', 48, 116, 96, (f, im) => im.target(shot(spinPose(model('dragon'), f), { yaw: -35 + Math.sin(f * Math.PI * 2) * 25, elev: 36, roll: Math.sin(f * Math.PI * 2) * 25 }, 116), 0, -10));
for (const n of SHOWCASE) gif(`model-${n}.gif`, 48, 104, 104, (f, im) => im.target(shot(spinPose(model(n), f), { yaw: -35 + f * 360, elev: 32, roll: Math.sin(f * Math.PI * 2) * 40, scale: Math.min(1.35, 104 / model(n).size) }, 104)), 2);
// 9. アイコン
{ const i = new Target(32); png('icon.png', new Img(32, 32).target(render(i, pose(model('biplane'), 0.1), { yaw: -35, elev: 40, scale: 0.62 })).zoom(4)); }
for (const f of readdirSync(OUT)) console.log(f.padEnd(24), (statSync(OUT + f).size / 1024).toFixed(0) + ' KB');
