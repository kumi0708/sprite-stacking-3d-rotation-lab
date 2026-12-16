import test from 'node:test';
import assert from 'node:assert/strict';
import { Grid, Target, compile, render, rasterize, resolve, gridFromSheet, sheetFromGrid, makeRamp } from '../src/engine.js';
import { model, pose, SHOWCASE } from '../src/models.js';

const block = (w, h, d, c = 0x3366cc) => { const g = new Grid(w, h, d); for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g.set(x, y, z, c); return g; };
const count = t => t.out.reduce((n, c) => n + (c ? 1 : 0), 0);
const plain = { elev: 90, outline: null, light: false };

test('隣り合う面は取り除かれる', () => {
  assert.equal(compile(block(1, 1, 1)).faces, 6);
  assert.equal(compile(block(2, 1, 1)).faces, 10);
  const v = compile(block(1, 1, 2));
  assert.equal(v.faces, 10);
  assert.equal(v.lists.reduce((n, l) => n + l.length / 7, 0), 12, '層を離すための面は残る');
});
test('5x9x3 の箱は真上で45px、90°ロールで27px', () => {
  const parts = [{ mesh: compile(block(5, 9, 3)) }], t = new Target(21);
  // 奇数寸法なので中心をピクセルの中央に合わせる
  assert.equal(count(render(t, parts, { ...plain, cx: 10.5, cy: 10.5 })), 45);
  assert.equal(count(render(t, parts, { ...plain, cx: 10.5, cy: 10.5, roll: 90 })), 27);
});
test('平らなスライスは真横で0px、ボクセルは360°どこでも消えない', () => {
  const car = model('car').parts, t = new Target(72, 72, 1);
  assert.equal(count(render(t, car, { ...plain, roll: 90, mode: 'flat' })), 0);
  for (let roll = 0; roll < 360; roll++) assert.ok(count(render(t, car, { ...plain, roll })) > 300, `${roll}°`);
});
test('360° は 0° と一致する', () => {
  const a = new Target(72), b = new Target(72), p = pose(model('biplane'), 0);
  render(a, p, { yaw: 20, roll: 0 }); render(b, p, { yaw: 20, roll: 360 });
  assert.deepEqual(a.out, b.out);
});
test('描く順番に関係なく手前の部品が勝つ', () => {
  const lo = { mesh: compile(block(5, 5, 1, 0xff0000)), pos: [0, 0, -4] }, hi = { mesh: compile(block(5, 5, 1, 0x00ff00)), pos: [0, 0, 4] };
  for (const parts of [[lo, hi], [hi, lo]]) {
    const t = render(new Target(11), parts, { ...plain, cx: 5.5, cy: 5.5 });
    assert.equal(t.out[5 * 11 + 5] - 1, 0x00ff00);
  }
});
test('多数決は元のパレットにある色しか出さない', () => {
  for (const name of SHOWCASE) {
    const m = model(name), allowed = new Set([0x1a1430]);
    for (const p of m.parts) for (const r of p.mesh.ramps) for (const c of r) allowed.add(c);
    const t = render(new Target(m.size), pose(m, 0.3), { yaw: 33, pitch: 12, roll: 71 });
    for (const c of t.out) if (c) assert.ok(allowed.has(c - 1), name);
  }
});
test('同数のときはRGB値の小さい色、半分以上で形に入る', () => {
  const t = new Target(1); t.clear();
  t.color.fill(0x0000ff + 1, 0, 4); t.color.fill(0x00ff00 + 1, 4, 8);
  assert.equal(resolve(t, { outline: null }).out[0] - 1, 0x0000ff);
  t.color[7] = 0;
  assert.equal(resolve(t, { outline: null, thin: false }).out[0], 0);
});
test('シートの書き出しと読み込みで元に戻る(黒も消えない)', () => {
  const g = block(3, 4, 5); g.set(1, 1, 1, 0x000000); g.set(0, 0, 0, -1);
  assert.deepEqual(gridFromSheet(sheetFromGrid(g), 5).cells, g.cells);
  assert.throws(() => gridFromSheet(sheetFromGrid(g), 4));
});
test('どのモデルも、どの角度でも描画枠からはみ出さない', () => {
  for (const name of SHOWCASE) {
    const m = model(name), t = new Target(m.size, m.size, 1);
    for (let a = 0; a < 360; a += 30) {
      render(t, pose(m, 0.2), { yaw: a, roll: a * 2, pitch: a / 2, outline: null });
      for (let i = 0; i < m.size; i++) assert.ok(!t.out[i] && !t.out[(m.size - 1) * m.size + i] && !t.out[i * m.size] && !t.out[i * m.size + m.size - 1], `${name} ${a}`);
    }
  }
});
test('層を離しても隠れ面が現れて閉じた箱のまま', () => {
  const t = new Target(40), parts = [{ mesh: compile(block(5, 5, 4)) }];
  assert.ok(rasterize(t, parts, { gap: 3, elev: 20 }).drawn > rasterize(t, parts, { elev: 20 }).drawn);
  assert.equal(makeRamp(0x3366cc)[4], 0x3366cc);
});
