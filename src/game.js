// SKY ROLL — 真横(90°)に傾けて、細い隙間をすり抜ける飛行機ゲーム。
// 自機は毎フレーム描画。置物は角度ごとに一度だけ描いて使い回す(スプライトキャッシュ)。
import { Target, render, toRGBA } from './engine.js';
import { model, pose } from './models.js';

const ELEV = 50, SE = Math.sin(ELEV * Math.PI / 180), CE = Math.cos(ELEV * Math.PI / 180);
const ALT = 42; // 自機の高度
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function toCanvas(out, w, h) {
  const c = makeCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(toRGBA(out), w, h), 0, 0);
  return c;
}

// 継ぎ目なく並ぶ水面を、数コマぶん先に作っておく
const WT = 160, WH = 120, WF = 12;
function makeWater() {
  const pal = [[26, 92, 138], [31, 112, 156], [39, 134, 172], [58, 160, 188], [110, 200, 208], [214, 246, 238]];
  return Array.from({ length: WF }, (_, f) => {
    const c = makeCanvas(WT, WH), g = c.getContext('2d'), im = g.createImageData(WT, WH), p = f / WF * TAU;
    for (let y = 0; y < WH; y++) for (let x = 0; x < WT; x++) {
      const X = x / WT * TAU, Y = y / WH * TAU;
      const wx = X + Math.sin(Y * 3 + p) * 0.14, wy = Y + Math.sin(X * 2 - p) * 0.12;
      const big = Math.sin(wx * 2 + Math.sin(wy * 2)) + Math.sin(wy * 3 - wx);
      const net = Math.abs(Math.sin(wx * 5 + Math.sin(wy * 7 + p) * 1.3) + Math.sin(wy * 9 + Math.sin(wx * 4 - p) * 1.4));
      let k = big > 0.9 ? 2 : big > -0.5 ? 1 : 0;
      if (net < 0.10 && big > -0.2) k += 1;
      if (net < 0.05 && big > 0.75) k = 4;
      if (net < 0.025 && big > 1.15) k = 5;
      im.data.set([...pal[k], 255], (y * WT + x) * 4);
    }
    g.putImageData(im, 0, 0);
    return c;
  });
}

export class Game {
  constructor(canvas, { onHud, onOver }) {
    this.canvas = canvas; this.g = canvas.getContext('2d');
    this.onHud = onHud; this.onOver = onOver;
    this.mode = 'solid'; this.bakes = new Map(); this.keys = new Set(); this.drag = null;
    this.water = makeWater();
    this.player = new Target(72); this.shade = new Target(72, 72, 2);
    this.pCanvas = makeCanvas(72, 72); this.sCanvas = makeCanvas(72, 72);
    this.muted = false; this.state = 'title';
    this.resize(); this.reset();
  }
  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const portrait = r.width < r.height;
    const W = portrait ? 232 : 384, H = Math.round(clamp(W * (r.height / r.width || 0.625), 190, 420));
    if (W === this.W && H === this.H) return;
    this.canvas.width = this.W = W; this.canvas.height = this.H = H;
    this.g.imageSmoothingEnabled = false;
  }
  reset() {
    this.t = 0; this.dist = 0; this.score = 0; this.combo = 0; this.lives = 3; this.lift = 1;
    this.p = { x: 0, y: 0, vx: 0, vy: 0, roll: 0, dir: 1, phase: null, safe: 0 };
    this.items = []; this.fx = []; this.next = 120; this.wave = 0; this.shake = 0; this.held = false;
    this.scenery = []; this.clouds = [];
    for (let i = 0; i < 4; i++) this.addIsle(-this.H + i * 130);
    for (let i = 0; i < 4; i++) this.clouds.push({ x: rnd(-200, 200), y: rnd(-200, 200), k: i % 2, v: rnd(1.25, 1.5) });
  }
  start() { this.reset(); this.state = 'play'; this.beep(440, 0.08); this.hud(); }
  hud() { this.onHud?.({ score: Math.floor(this.score), lives: this.lives, lift: this.lift, combo: this.combo }); }

  // ------------------------------------------------------------ 入力
  press() { if (this.state !== 'play' || this.p.phase !== null) return; this.held = true; this.p.phase = 0; this.beep(300, 0.12, 620); }
  release() { this.held = false; }
  toggleMode() { this.mode = this.mode === 'solid' ? 'flat' : 'solid'; return this.mode; }

  // ------------------------------------------------------------ 音
  beep(f, d = 0.1, to = f, type = 'square', vol = 0.035) {
    if (this.muted || this.state !== 'play') return;
    try {
      this.ac ??= new AudioContext();
      const o = this.ac.createOscillator(), a = this.ac.createGain(), n = this.ac.currentTime;
      o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(to, n + d);
      a.gain.setValueAtTime(vol, n); a.gain.exponentialRampToValueAtTime(0.0001, n + d);
      o.connect(a).connect(this.ac.destination); o.start(); o.stop(n + d);
    } catch { /* 音が出せない環境では無音で続ける */ }
  }

  // ------------------------------------------------------------ 置物の焼き込み
  bake(name, angles = {}, outline = 0x1a1430) {
    const key = [this.mode, name, angles.yaw | 0, angles.pitch | 0, angles.roll | 0, angles.spin | 0].join();
    let b = this.bakes.get(key);
    if (!b) {
      const m = model(name), t = new Target(m.size, m.size, this.mode === 'solid' ? 4 : 2);
      // spin は立てたまま自転させる角度。世界の傾きより先に掛かる
      const parts = angles.spin === undefined ? pose(m, 0.1) : m.parts.map(p => ({ ...p, spin: { axis: 'z', angle: angles.spin } }));
      render(t, parts, { elev: ELEV, ...angles, mode: this.mode, outline });
      this.bakes.set(key, b = toCanvas(t.out, m.size, m.size));
    }
    return b;
  }
  sx(x) { return Math.round(this.W / 2 + x); }
  sy(y, z) { return Math.round(this.H * 0.62 + (y * SE) - (z - ALT) * CE); }
  blit(img, x, y, z) { this.g.drawImage(img, this.sx(x) - (img.width >> 1), this.sy(y, z) - (img.height >> 1)); }

  // ------------------------------------------------------------ 出現パターン
  addIsle(y) {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.scenery.push({ name: 'isle' + (Math.random() * 3 | 0), yaw: (Math.random() * 8 | 0) * 45, x: side * rnd(this.W * 0.22, this.W * 0.55), y });
  }
  spawn() {
    const top = -this.H * 0.62 / SE - 70, half = this.W / 2 - 30, lv = this.wave++;
    const add = (kind, o) => this.items.push({ kind, r: rnd(0, TAU), ...o });
    const type = lv < 2 ? ['stars', 'gate'][lv] : ['gate', 'mines', 'stars', 'ship', 'gate', 'mines', 'gate'][(lv - 2) % 7];
    if (type === 'stars') {
      const a = rnd(0, TAU), amp = rnd(30, half * 0.7);
      for (let i = 0; i < 9; i++) add('star', { x: Math.sin(a + i * 0.5) * amp, y: top - i * 26 });
      return 260;
    }
    if (type === 'gate') {
      const gx = rnd(-half * 0.6, half * 0.6), gap = Math.max(25, 31 - lv * 0.35), each = lv < 5 ? 2 : 4;
      for (const s of [-1, 1]) for (let i = 0; i < each; i++) add('tower', { x: gx + s * (gap / 2 + 10 + i * 22), y: top - (i % 2) * 3, k: i % 2, outer: i === each - 1 });
      add('gate', { x: gx, y: top, half: gap / 2 + 8 });
      for (let i = -1; i < 3; i++) add('star', { x: gx, y: top + i * 24 });
      return 250;
    }
    if (type === 'mines') {
      const n = Math.min(9, 4 + lv * 0.4);
      for (let i = 0; i < n; i++) add('mine', { x: rnd(-half, half), y: top - i * 34, vx: rnd(-14, 14) });
      add('star', { x: rnd(-half, half), y: top - 60 });
      return 60 + n * 34;
    }
    add('ship', { x: rnd(-half * 0.5, half * 0.5), y: top, hp: 2, cool: 1.2, age: 0 });
    return 420;
  }

  hurt() {
    if (this.p.safe > 0 || this.state !== 'play') return;
    this.lives--; this.combo = 0; this.p.safe = 2; this.shake = 8;
    this.beep(180, 0.35, 50, 'sawtooth', 0.06); this.burst(this.p.x, this.p.y, ['#ffe08a', '#ff7a4d', '#4a3f5c'], 26);
    if (this.lives <= 0) { this.hud(); this.state = 'over'; this.onOver?.(Math.floor(this.score)); }
  }
  burst(x, y, colors, n) {
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(15, 95); this.fx.push({ x, y, z: ALT, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(-20, 60), life: rnd(0.3, 0.9), c: colors[i % colors.length], s: rnd(1, 4) | 0 }); }
  }
  gain(n, x, y, text) { this.score += n; this.fx.push({ x, y, z: ALT + 16, vx: 0, vy: 0, vz: 26, life: 0.9, text: text ?? '+' + n, c: '#fff6df' }); }

  // ------------------------------------------------------------ 更新
  update(dt) {
    this.t += dt;
    const p = this.p, play = this.state === 'play', speed = play ? 92 + Math.min(70, this.dist / 130) : this.state === 'over' ? 40 : 70;
    this.dist += speed * dt;
    const half = this.W / 2 - 20, up = -this.H * 0.48 / SE, down = this.H * 0.28 / SE;
    let ix = 0, iy = 0;
    if (play) {
      const K = this.keys;
      ix = (K.has('ArrowRight') || K.has('KeyD') ? 1 : 0) - (K.has('ArrowLeft') || K.has('KeyA') ? 1 : 0);
      iy = (K.has('ArrowDown') || K.has('KeyS') ? 1 : 0) - (K.has('ArrowUp') || K.has('KeyW') ? 1 : 0);
      if (this.drag) { ix = clamp((this.drag.x - p.x) / 14, -1, 1); iy = clamp((this.drag.y - p.y) / 14, -1, 1); }
    } else if (this.state === 'title') {
      // タイトル画面では自動で飛び、ときどき宙返りする
      ix = Math.sin(this.t * 0.9) * 0.55; iy = Math.sin(this.t * 0.6) * 0.15;
      if (p.phase === null && this.t % 3.2 < dt) p.phase = 0;
    }
    if (ix) p.dir = Math.sign(ix);
    const ease = 1 - Math.exp(-dt * 9);
    p.vx += (ix * 172 - p.vx) * ease; p.vy += (iy * 130 - p.vy) * ease;
    p.x = clamp(p.x + p.vx * dt, -half, half); p.y = clamp(p.y + p.vy * dt, up, down);
    if (Math.abs(p.x) >= half) p.vx = 0;

    // ロール: 押している間は90°で止まり、離すと残りを回りきる
    let spinning = false;
    if (p.phase !== null) {
      const hold = this.held && this.lift > 0;
      if (p.phase < 90) { p.phase = Math.min(90, p.phase + 620 * dt); p.sign ??= p.dir; spinning = true; }
      else if (hold && p.phase === 90) this.lift = Math.max(0, this.lift - dt / 2.6);
      else { p.phase += 560 * dt; spinning = true; if (p.phase >= 360) { p.phase = null; p.sign = undefined; } }
    } else this.lift = Math.min(1, this.lift + dt / 2.2);
    const bank = p.vx / 172 * 34;
    if (p.phase !== null) p.roll = p.sign * p.phase + bank * Math.max(0, 1 - p.phase / 60); else p.roll = bank;
    p.safe = Math.max(0, p.safe - dt); this.shake = Math.max(0, this.shake - dt * 22);

    // 世界を手前へ流す
    const bottom = this.H * 0.38 / SE + 120, dy = speed * dt;
    for (const s of this.scenery) s.y += dy;
    this.scenery = this.scenery.filter(s => s.y < bottom + 20);
    while (this.scenery.length < 4) this.addIsle(Math.min(-this.H * 0.62 / SE - 150, ...this.scenery.map(s => s.y - rnd(110, 180))));
    for (const c of this.clouds) { c.y += dy * c.v; if (c.y > bottom + 110) { c.y = -this.H - rnd(60, 240); c.x = rnd(-this.W / 2, this.W / 2); } }
    if (play && (this.next -= dy) <= 0) this.next += this.spawn();

    // 当たり判定の幅も機体の傾きで変わる
    const a = p.roll * Math.PI / 180, wing = Math.abs(Math.cos(a)) * 18 + Math.abs(Math.sin(a)) * 7;
    for (const e of this.items) {
      e.y += dy; e.r += dt * 3;
      const dx = e.x - p.x, ey = e.y - p.y;
      if (e.kind === 'star') {
        if (spinning && Math.hypot(dx, ey) < 60) { e.x -= dx * dt * 8; e.y -= ey * dt * 8; } // ロールの風で吸い寄せる
        if (Math.abs(dx) < 24 && Math.abs(ey) < 20) { e.dead = true; this.combo++; this.gain(10 * Math.min(8, 1 + (this.combo / 5 | 0)), e.x, e.y); this.burst(e.x, e.y, ['#ffd84a', '#fff6c8'], 6); this.beep(700 + Math.min(12, this.combo) * 60, 0.09, 1100 + this.combo * 20); }
        else if (ey > 70) { if (!e.miss) this.combo = 0; e.miss = true; }
      } else if (e.kind === 'tower') {
        if (Math.abs(dx) < wing + 8 && Math.abs(ey) < 20) this.hurt();
      } else if (e.kind === 'gate') {
        if (!e.done && ey > 4) { e.done = true; if (Math.abs(dx) < e.half && p.safe <= 0 && play) { this.combo += 3; this.gain(300, p.x, p.y, 'KNIFE EDGE +300'); this.burst(p.x, p.y, ['#9ff0e0', '#ffffff', '#ffd84a'], 24); this.beep(520, 0.25, 1560); } }
      } else if (e.kind === 'mine') {
        e.x += e.vx * dt;
        if (Math.abs(dx) < wing * 0.6 + 6 && Math.abs(ey) < 18) { e.dead = true; this.burst(e.x, e.y, ['#ff8a5c', '#ffe08a', '#6a5694'], 18); this.hurt(); }
      } else if (e.kind === 'ship') {
        e.age += dt;
        const stay = up * 0.75;
        if (e.age < 9 && e.y > stay) e.y = stay + (e.y - stay) * 0.2;
        e.x += Math.sin(e.age * 1.3) * 34 * dt;
        if ((e.cool -= dt) <= 0 && e.age > 0.8 && e.age < 9) { e.cool = 1.5; const b = Math.atan2(p.y - e.y, p.x - e.x); for (const k of [-0.26, 0, 0.26]) this.items.push({ kind: 'shot', x: e.x, y: e.y + 16, vx: Math.cos(b + k) * 118, vy: Math.sin(b + k) * 118, r: 0 }); this.beep(240, 0.1, 130); }
      } else if (e.kind === 'shot') {
        e.x += e.vx * dt; e.y += e.vy * dt - dy;
        if (!e.back && Math.hypot(dx, ey) < (spinning ? 28 : 13)) {
          if (spinning) { const s = this.items.find(q => q.kind === 'ship' && !q.dead); const b = s ? Math.atan2(s.y - e.y, s.x - e.x) : -Math.PI / 2; e.back = true; e.vx = Math.cos(b) * 260; e.vy = Math.sin(b) * 260; this.gain(50, e.x, e.y); this.beep(900, 0.1, 1800); }
          else { e.dead = true; this.hurt(); }
        }
        if (e.back) for (const s of this.items) if (s.kind === 'ship' && !s.dead && Math.abs(s.x - e.x) < 18 && Math.abs(s.y - e.y) < 30) {
          e.dead = true; s.hp--; this.burst(e.x, e.y, ['#ffe08a', '#ff7a4d'], 14); this.shake = 4;
          if (s.hp <= 0) { s.dead = true; this.gain(800, s.x, s.y); this.burst(s.x, s.y, ['#ffe08a', '#ff7a4d', '#935fba', '#4a3f5c'], 60); this.beep(300, 0.5, 40, 'sawtooth', 0.06); }
          break;
        }
      }
    }
    this.items = this.items.filter(e => !e.dead && e.y < bottom && e.y > -this.H * 3 - 700 && Math.abs(e.x) < this.W);
    for (const f of this.fx) { f.life -= dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; }
    this.fx = this.fx.filter(f => f.life > 0);
    // 翼端の飛行機雲
    if (p.phase !== null || Math.abs(bank) > 20) for (const s of [-1, 1]) this.fx.push({ x: p.x + s * Math.cos(a) * 21, y: p.y + 4, z: ALT - s * Math.sin(a) * 21, vx: 0, vy: speed, vz: 0, life: 0.5, c: '#ffffff', s: 1 });
    if (play) { this.score += dt * 5; this.hud(); }
  }

  // ------------------------------------------------------------ 描画
  draw() {
    const { g, W, H, p } = this;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    const w = this.water[(this.t * 9 | 0) % WF], off = Math.round(this.dist * SE) % WH;
    for (let y = off - WH; y < H; y += WH) for (let x = 0; x < W; x += WT) g.drawImage(w, x, y);
    if (this.shake) g.translate(Math.round(rnd(-1, 1) * this.shake / 2), Math.round(rnd(-1, 1) * this.shake / 2));
    // 雲の影 → 島
    g.globalAlpha = 0.16;
    for (const c of this.clouds) this.blit(this.silhouette('cloud' + c.k), c.x + 22, c.y + 16, 0);
    g.globalAlpha = 1;
    for (const s of [...this.scenery].sort((a, b) => a.y - b.y)) this.blit(this.bake(s.name, { yaw: s.yaw }, null), s.x, s.y, 14);
    // 雲は機体より低いところを流れ、自機や障害物を隠さない
    g.globalAlpha = 0.9;
    for (const c of this.clouds) this.blit(this.bake('cloud' + c.k, {}, null), c.x, c.y, 16);
    g.globalAlpha = 1;
    // 塔の水面への映り込みと、根元の波
    for (const e of this.items) if (e.kind === 'tower') {
      const img = this.bake('tower' + e.k, {}), x = this.sx(e.x), y = this.sy(e.y, 0);
      g.save(); g.globalAlpha = 0.2; g.translate(x, y + 5); g.scale(1, -0.6); g.drawImage(img, -(img.width >> 1), -(img.height >> 1) - 37 * CE); g.restore();
      g.fillStyle = 'rgba(214,246,238,.75)'; g.fillRect(x - 12, y + 7 + (Math.sin(this.t * 4 + e.x) > 0 ? 1 : 0), 24, 1); g.fillRect(x - 9, y + 10, 18, 1);
    }
    const A = { yaw: p.vx * 0.05, pitch: -p.vy * 0.1, roll: p.roll };
    this.drawShadow(A);
    for (const e of this.items) if (e.kind === 'mine' || e.kind === 'ship') { g.globalAlpha = 0.28; g.fillStyle = '#0c2748'; g.beginPath(); g.ellipse(this.sx(e.x + 12), this.sy(e.y, 0), e.kind === 'ship' ? 11 : 7, e.kind === 'ship' ? 21 : 5, 0, 0, TAU); g.fill(); g.globalAlpha = 1; }
    // 奥(yが小さい)から順に重ねる
    const list = this.items.filter(e => e.kind !== 'gate').map(e => [e.y, () => this.drawItem(e)]);
    if (this.state !== 'over') list.push([p.y, () => this.drawPlayer(A)]);
    list.sort((a, b) => a[0] - b[0]).forEach(q => q[1]());
    for (const f of this.fx) {
      const x = this.sx(f.x), y = this.sy(f.y, f.z);
      g.globalAlpha = Math.min(1, f.life * 2.5); g.fillStyle = f.c;
      if (f.text) { g.font = '10px DotGothic16, monospace'; g.textAlign = 'center'; g.fillStyle = '#1a1430'; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.fillText(f.text, x + a, y + b); g.fillStyle = f.c; g.fillText(f.text, x, y); }
      else g.fillRect(x, y, f.s, f.s);
    }
    g.globalAlpha = 1;
    // 進むにつれて昼 → 夕焼け → 宵へ
    const day = (this.dist / 5200) % 3, dusk = Math.max(0, 1 - Math.abs(day - 1.2)), night = Math.max(0, 1 - Math.abs(day - 2.1));
    g.globalCompositeOperation = 'multiply';
    if (dusk) { g.fillStyle = `rgba(255,170,130,${dusk * 0.6})`; g.fillRect(0, 0, W, H); }
    if (night) { g.fillStyle = `rgba(105,110,190,${night * 0.7})`; g.fillRect(0, 0, W, H); }
    g.globalCompositeOperation = 'source-over';
  }
  silhouette(name) {
    const key = 's' + name + this.mode;
    if (!this.bakes.has(key)) {
      const src = this.bake(name, {}, null), c = makeCanvas(src.width, src.height), q = c.getContext('2d');
      q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#0c2748'; q.fillRect(0, 0, c.width, c.height);
      this.bakes.set(key, c);
    }
    return this.bakes.get(key);
  }
  /** 真上から見た機体の形を海面へ落とす。姿勢が変われば影の形も変わる。 */
  drawShadow(A) {
    if (this.state === 'over') return;
    const { g, shade, sCanvas, p } = this, q = sCanvas.getContext('2d');
    render(shade, pose(model('biplane'), this.t), { ...A, elev: 90, light: false, outline: null, mode: this.mode });
    for (let i = 0; i < shade.out.length; i++) if (shade.out[i]) shade.out[i] = 0x0c2748 + 1;
    q.putImageData(new ImageData(toRGBA(shade.out), 72, 72), 0, 0);
    g.globalAlpha = 0.34; const h = Math.round(72 * SE);
    g.drawImage(sCanvas, this.sx(p.x + 14) - 36, this.sy(p.y, 0) - (h >> 1), 72, h); g.globalAlpha = 1;
  }
  drawPlayer(A) {
    const { player, pCanvas, p } = this;
    if (p.safe > 0 && this.t * 14 % 2 < 1) return;
    render(player, pose(model('biplane'), this.t), { ...A, elev: ELEV, mode: this.mode });
    pCanvas.getContext('2d').putImageData(new ImageData(toRGBA(player.out), 72, 72), 0, 0);
    this.blit(pCanvas, p.x, p.y, ALT);
  }
  drawItem(e) {
    const { g } = this, step = n => Math.floor((e.r / TAU * n) % n) * 360 / n;
    if (e.kind === 'star') this.blit(this.bake('star', { spin: step(24), pitch: ELEV }), e.x, e.y, ALT + Math.sin(e.r) * 3);
    else if (e.kind === 'tower') this.blit(this.bake('tower' + e.k, {}), e.x, e.y, 37);
    else if (e.kind === 'mine') this.blit(this.bake('mine', { yaw: step(24), roll: 20 }), e.x, e.y, ALT + Math.sin(e.r * 0.7) * 3);
    else if (e.kind === 'ship') this.blit(this.bake('airship', { yaw: 180, roll: Math.round(Math.sin(e.age * 1.3) * 3) * 5 }), e.x, e.y, ALT);
    else if (e.kind === 'shot') { const x = this.sx(e.x), y = this.sy(e.y, ALT); g.fillStyle = '#1a1430'; g.fillRect(x - 4, y - 3, 8, 6); g.fillRect(x - 3, y - 4, 6, 8); g.fillStyle = e.back ? '#5fe6d0' : '#ff5a68'; g.fillRect(x - 3, y - 3, 6, 6); g.fillStyle = '#fff6df'; g.fillRect(x - 1, y - 2, 2, 3); }
  }
}
