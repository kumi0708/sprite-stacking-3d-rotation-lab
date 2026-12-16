// しくみ: README と同じ段階を、動く絵で見せる
import { Target, rasterize, resolve, render, toRGBA, debugRGBA } from './engine.js';
import { model, pose } from './models.js';
import { put } from './lab.js';
const $ = id => document.getElementById(id);
const S = 116, t4 = new Target(S), z4 = new Target(26, 26, 4);
const show = id => put($(id), toRGBA(t4.out), S, S);

export function drawHow(t) {
  const saw = (t * 60) % 360, slow = 90 + Math.sin(t * 0.9) * 40, plane = pose(model('biplane'), t), car = model('car').parts;
  const visible = id => { const r = $(id).getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  if (visible('h1')) { render(t4, car, { yaw: -35, elev: 34, gap: 1.6 + Math.sin(t) * 1.6, scale: 1.15 }); show('h1'); }
  if (visible('h2a')) { for (const [id, mode] of [['h2a', 'flat'], ['h2b', 'solid']]) { render(t4, car, { yaw: 0, elev: 90, roll: slow, scale: 1.7, mode, outline: mode === 'flat' ? null : undefined }); show(id); } }
  if (visible('h3')) { render(t4, car, { yaw: t * 40, elev: 30, roll: Math.sin(t) * 30, scale: 1.6, debugFaces: true }); show('h3'); }
  if (visible('h4')) { rasterize(t4, pose(model('helicopter'), t * 0.3), { yaw: t * 40, elev: 26, scale: 1.2 }); put($('h4'), debugRGBA(t4, 'depth'), t4.sw, t4.sh); }
  if (visible('h5a')) {
    const o = { yaw: t * 12, elev: 40, roll: 20, scale: 1, cx: 6, cy: 20 };
    rasterize(z4, plane, o); put($('h5a'), debugRGBA(z4, 'samples'), z4.sw, z4.sh);
    resolve(z4, { outline: null }); put($('h5b'), toRGBA(z4.out), 26, 26);
    resolve(z4, { outline: null, pixel: false }); put($('h5c'), toRGBA(z4.out), 26, 26);
  }
  if (visible('h6')) { render(t4, pose(model('dragon'), t), { yaw: saw, elev: 34, roll: Math.sin(t * 0.7) * 35 }); show('h6'); }
}
