// ラボ: 1つのモデルを自由に回し、描画の各段階をのぞく画面
import { Target, rasterize, resolve, render, toRGBA, debugRGBA, gridFromSheet, sheetFromGrid, compile } from './engine.js';
import { model, pose, SHOWCASE } from './models.js';

// 画面の言語に合わせてメッセージを選ぶ
const say = (ja, en) => document.documentElement.lang === 'en' ? en : ja;
const $ = id => document.getElementById(id);
const SIZE = 132;
export const state = { name: 'biplane', yaw: -35, pitch: 0, roll: 0, elev: 36, gap: 0, layer: 999, samples: 4, view: 'final', pixel: true, light: true, outline: true, auto: true };
let custom = null, targets = {};
const current = () => state.name === 'custom' ? custom : model(state.name);
const scaleFor = m => Math.min(1.6, SIZE / m.size) * (state.gap ? 1 / (1 + state.gap * 0.2) : 1);

export function put(canvas, data, w, h) {
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  canvas.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
}
const target = n => targets[n] ??= new Target(SIZE, SIZE, n);

function drawSheet() {
  const s = sheetFromGrid(current().parts[0].mesh.grid), c = $('sheet'), { w, h, d } = current().parts[0].mesh.grid;
  const src = Object.assign(document.createElement('canvas'), { width: s.width, height: h });
  src.getContext('2d').putImageData(new ImageData(s.data, s.width, h), 0, 0);
  const cols = Math.min(d, Math.max(4, Math.floor(660 / (w + 2)))), rows = Math.ceil(d / cols);
  c.width = cols * (w + 2); c.height = rows * (h + 2);
  const g = c.getContext('2d');
  for (let z = 0; z < d; z++) {
    const x = (z % cols) * (w + 2) + 1, y = Math.floor(z / cols) * (h + 2) + 1;
    g.fillStyle = z % 2 ? '#d5ebee' : '#c5e2e8'; g.fillRect(x, y, w, h);
    g.drawImage(src, z * w, 0, w, h, x, y, w, h);
  }
  $('sheet-info').textContent = `${d} × (${w} × ${h} px) / ${current().parts.reduce((n, p) => n + p.mesh.cells, 0).toLocaleString()} voxels / ${current().parts.reduce((n, p) => n + p.mesh.faces, 0).toLocaleString()} faces`;
  return src;
}
let sheetCanvas;
export function select(name) {
  state.name = name;
  document.querySelectorAll('#models button').forEach(b => b.setAttribute('aria-pressed', b.dataset.model === name));
  const depth = Math.max(...current().parts.map(p => p.mesh.depth));
  $('layer').max = depth; $('layer').value = depth; state.layer = 999; $('layer-out').value = depth;
  sheetCanvas = drawSheet();
}

export function initLab() {
  for (const name of SHOWCASE) {
    const b = document.createElement('button'), c = document.createElement('canvas'), m = model(name), t = new Target(56);
    b.dataset.model = name; b.title = name; b.setAttribute('aria-label', name);
    render(t, pose(m, 0.1), { yaw: -35, elev: 36, scale: 54 / m.size }); put(c, toRGBA(t.out), 56, 56);
    b.append(c); b.onclick = () => select(name); $('models').append(b);
  }
  for (const k of ['yaw', 'pitch', 'roll', 'elev', 'gap']) {
    $(k).oninput = () => { state[k] = +$(k).value; if (k !== 'gap') { state.auto = false; $('auto').checked = false; } };
  }
  $('layer').oninput = () => { const v = +$('layer').value; state.layer = v >= +$('layer').max ? 999 : v - 1; $('layer-out').value = v; };
  for (const k of ['light', 'outline', 'auto']) $(k).onchange = () => state[k] = $(k).checked;
  $('samples').onchange = () => state.samples = +$('samples').value;
  $('vote').onchange = () => state.pixel = $('vote').value === 'vote';
  $('views').onclick = e => { const v = e.target.closest('button')?.dataset.view; if (!v) return; state.view = v; document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v)); };
  $('edge').onclick = () => { Object.assign(state, { yaw: 0, pitch: 0, roll: 90, elev: 90, auto: false }); $('auto').checked = false; };
  $('reset').onclick = () => { Object.assign(state, { yaw: -35, pitch: 0, roll: 0, elev: 36, gap: 0, auto: true }); $('auto').checked = true; select(state.name); };
  // ドラッグで視点を動かす
  const c = $('lab-canvas'); let last = null;
  c.onpointerdown = e => { last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); state.auto = false; $('auto').checked = false; };
  c.onpointermove = e => { if (!last) return; state.yaw = wrap(state.yaw - (e.clientX - last[0]) * 0.6); state.elev = Math.max(-90, Math.min(90, state.elev + (e.clientY - last[1]) * 0.5)); last = [e.clientX, e.clientY]; };
  c.onpointerup = c.onpointercancel = () => last = null;
  // スライスシートの書き出しと読み込み
  $('save').onclick = () => { const a = document.createElement('a'); a.download = `${state.name}-${current().parts[0].mesh.depth}layers.png`; a.href = sheetCanvas.toDataURL(); a.click(); };
  const load = async () => {
    const f = $('file').files[0]; if (!f) return;
    try {
      const im = await createImageBitmap(f), n = +$('count').value;
      if (im.width * im.height > 4e6) throw new Error(say('画像が大きすぎます(400万ピクセルまで)。', 'That image is too large (4 million pixels at most).'));
      const q = Object.assign(document.createElement('canvas'), { width: im.width, height: im.height }).getContext('2d');
      q.drawImage(im, 0, 0);
      if (!(n >= 1) || im.width % n) throw new Error(say(`画像の幅 ${im.width}px が ${n} 枚で割り切れません。枚数を確認してください。`, `The image is ${im.width}px wide, which does not divide into ${n} layers. Check the layer count.`));
      const mesh = compile(gridFromSheet(q.getImageData(0, 0, im.width, im.height), n));
      if (!mesh.cells) throw new Error(say('不透明なピクセルがありません。', 'That image has no opaque pixels.'));
      custom = { parts: [{ mesh }], size: Math.ceil(mesh.radius * 2 + 4) };
      $('import-msg').textContent = f.name; select('custom');
    } catch (err) { $('import-msg').textContent = err.message; }
  };
  $('file').onchange = load; $('count').onchange = load;
  select('biplane');
}
const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;

export function drawLab(t, dt) {
  if (state.auto) { state.yaw = wrap(state.yaw + dt * 26); state.roll = wrap(state.roll + dt * 48); }
  for (const k of ['yaw', 'pitch', 'roll', 'elev', 'gap']) { if (document.activeElement !== $(k) || state.auto) $(k).value = state[k]; $(k + '-out').value = k === 'gap' ? state.gap + 'px' : Math.round(state[k]) + '°'; }
  const m = current(), started = performance.now(), full = state.layer === 999;
  const parts = full ? pose(m, t) : m.parts.slice(0, 1);
  const o = { yaw: state.yaw, pitch: state.pitch, roll: state.roll, elev: state.elev, gap: state.gap, scale: scaleFor(m), light: state.light, maxLayer: full ? Infinity : state.layer, pixel: state.pixel, outline: state.outline ? 0x1a1430 : null };
  const T = target(state.samples), c = $('lab-canvas'), v = state.view;
  rasterize(T, parts, { ...o, debugFaces: v === 'normal', mode: v === 'flat' || v === 'classic' ? v : 'solid' });
  if (v === 'samples' || v === 'depth') put(c, debugRGBA(T, v), T.sw, T.sh);
  else { resolve(T, o); put(c, toRGBA(T.out), SIZE, SIZE); }
  $('stat').textContent = `${T.drawn.toLocaleString()} faces / ${(performance.now() - started).toFixed(1)} ms`;
  // 同じ姿勢を、厚みのないスライスで描いた場合
  const F = targets.flat ??= new Target(SIZE, SIZE, 2);
  render(F, parts, { ...o, mode: 'flat', outline: null });
  let n = 0; for (const p of F.out) if (p) n++;
  put($('flat-canvas'), toRGBA(F.out), SIZE, SIZE);
  $('flat-count').textContent = n + ' px'; $('flat-box').classList.toggle('gone', n === 0);
}
