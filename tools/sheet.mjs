// 開発用: 全モデルを1枚に並べて確認する  node tools/sheet.mjs 出力.png
import { Target, render, toRGBA } from '../src/engine.js';
import { model, pose, SHOWCASE } from '../src/models.js';
import { writePNG } from './png.mjs';
const names = process.argv[3]?.split(',') ?? SHOWCASE;
const views = [[-35, 0, 0, 36], [145, 0, 0, 30], [0, 0, 40, 50], [-35, 0, 180, 36], [0, 0, 90, 50]];
const C = 124, Z = 3, W = C * views.length, H = C * names.length;
const img = new Uint8ClampedArray(W * H * Z * Z * 4);
for (let i = 0; i < img.length; i += 4) img.set([120, 170, 200, 255], i);
names.forEach((n, r) => views.forEach(([yaw, pitch, roll, elev], k) => {
  const t = new Target(C), s = performance.now();
  render(t, pose(model(n), 0.1), { yaw, pitch, roll, elev });
  if (!k) console.log(n, model(n).parts.map(p => p.mesh.faces).join('+'), 'faces', (performance.now() - s).toFixed(1), 'ms');
  const px = toRGBA(t.out);
  for (let y = 0; y < C * Z; y++) for (let x = 0; x < C * Z; x++) {
    const a = ((y / Z | 0) * C + (x / Z | 0)) * 4;
    if (px[a + 3]) img.set(px.subarray(a, a + 4), ((r * C * Z + y) * W * Z + k * C * Z + x) * 4);
  }
}));
writePNG(process.argv[2], { width: W * Z, height: H * Z, data: img });
