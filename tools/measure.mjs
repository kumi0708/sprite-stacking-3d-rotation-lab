// README の表の数値を測る:  node tools/measure.mjs
import { Target, render } from '../src/engine.js';
import { model, pose, SHOWCASE } from '../src/models.js';
const n = t => t.out.reduce((s, c) => s + !!c, 0), t = new Target(72, 72, 1), car = model('car').parts;
const at = (roll, mode) => n(render(t, car, { elev: 90, roll, mode, outline: null }));
console.log('車 ロール: 平面px / ボクセルpx'); for (const r of [0, 30, 60, 80, 90]) console.log(r, at(r, 'flat'), at(r, 'solid'));
console.log('360°での最小', Math.min(...Array.from({ length: 360 }, (_, r) => at(r, 'solid'))));
for (const name of SHOWCASE) {
  const m = model(name), v = m.parts.reduce((s, p) => s + p.mesh.cells, 0), f = m.parts.reduce((s, p) => s + p.mesh.faces, 0), T = new Target(m.size), ms = []; let d = 0;
  for (let i = 0; i < 120; i++) { const s = performance.now(); render(T, pose(m, i / 60), { yaw: i * 3, roll: i * 5 }); ms.push(performance.now() - s); d += T.drawn; }
  ms.sort((a, b) => a - b); console.log(name, 'parts', m.parts.length, 'voxels', v, '全面', v * 6, '露出', f, (100 - f / v / 6 * 100).toFixed(0) + '%減', '平均描画面', Math.round(d / 120), '中央値ms', ms[60].toFixed(2));
}
// 多数決と平均で、使われる色の数を比べる
const T = new Target(64), b = pose(model('biplane'), 0.1), colors = pixel => new Set([...render(T, b, { yaw: -35, roll: 25, pixel, outline: null }).out].filter(Boolean)).size;
console.log('複葉機の色数: 多数決', colors(true), '平均', colors(false));
