import { Game } from './game.js';
import { initLab, drawLab } from './lab.js';
import { drawHow } from './how.js';
const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- 日英切り替え(既定は日本語)
let lang = 'ja';
const nodes = [...document.querySelectorAll('[data-en]')].map(el => ({ el, ja: el.innerHTML, en: el.dataset.en }));
function setLang(l) {
  lang = l; document.documentElement.lang = l;
  for (const n of nodes) n.el.innerHTML = n[l];
  $('lang').textContent = l === 'ja' ? 'English' : '日本語';
  document.querySelector('#flat-toggle').setAttribute('aria-pressed', game.mode === 'flat');
}
$('lang').onclick = () => { setLang(lang === 'ja' ? 'en' : 'ja'); try { localStorage.setItem('lang', lang); } catch { /* 保存できなくても続ける */ } };

// ---------------------------------------------------------------- ゲーム
const load = () => { try { return +localStorage.getItem('best') || 0; } catch { return 0; } };
let best = load(), shown = '';
const game = new Game($('game'), {
  onHud({ score, lives, lift, combo }) {
    const key = [score, lives, combo].join();
    if (key !== shown) { shown = key; $('score').textContent = String(score).padStart(6, '0'); $('lives').textContent = '♥'.repeat(Math.max(0, lives)) + '♡'.repeat(3 - Math.max(0, lives)); $('combo').textContent = combo > 1 ? `×${combo}` : ''; }
    $('lift').style.transform = `scaleX(${lift.toFixed(2)})`;
  },
  onOver(score) {
    best = Math.max(best, score); try { localStorage.setItem('best', best); } catch { /* 保存できなくても続ける */ }
    $('final').textContent = score.toLocaleString(); $('best').textContent = best.toLocaleString();
    $('over').hidden = false; $('hud').hidden = true;
  },
});
const start = () => { $('title').hidden = $('over').hidden = true; $('hud').hidden = false; document.activeElement?.blur(); game.start(); };
$('start').onclick = $('again').onclick = start;
const flip = () => $('flat-toggle').setAttribute('aria-pressed', game.toggleMode() === 'flat');
$('flat-toggle').onclick = e => { flip(); e.currentTarget.blur(); };
$('mute').onclick = e => { game.muted = !game.muted; e.currentTarget.setAttribute('aria-pressed', game.muted); e.currentTarget.blur(); };

addEventListener('keydown', e => {
  if (tab !== 'play' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (game.state !== 'play') { if (e.code === 'Space' && !e.repeat && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); start(); } return; }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) game.press(); return; }
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'KeyF' && !e.repeat) flip();
  if (e.code === 'KeyM' && !e.repeat) $('mute').click();
  game.keys.add(e.code);
});
addEventListener('keyup', e => { game.keys.delete(e.code); if (e.code === 'Space') game.release(); });
addEventListener('blur', () => { game.keys.clear(); game.release(); });

// 触って操作: 指の移動量だけ自機が動く。ロールは専用ボタン
let grab = null;
const toWorld = e => { const r = $('game').getBoundingClientRect(); return [e.clientX / r.width * game.W, e.clientY / r.height * game.H * 1.3]; };
$('game').onpointerdown = e => { $('game').setPointerCapture(e.pointerId); const [x, y] = toWorld(e); grab = { id: e.pointerId, x: game.p.x - x, y: game.p.y - y }; };
$('game').onpointermove = e => { if (!grab || grab.id !== e.pointerId) return; const [x, y] = toWorld(e); game.drag = { x: grab.x + x, y: grab.y + y }; };
$('game').onpointerup = $('game').onpointercancel = () => { grab = null; game.drag = null; };
const rb = $('roll-button');
rb.onpointerdown = e => { e.preventDefault(); rb.setPointerCapture(e.pointerId); game.press(); };
rb.onpointerup = rb.onpointercancel = () => game.release();
rb.oncontextmenu = e => e.preventDefault();

// ---------------------------------------------------------------- 画面の切り替え
let tab = 'play';
function openTab(name) {
  tab = ['play', 'lab', 'how'].includes(name) ? name : 'play';
  for (const k of ['play', 'lab', 'how']) { $(k).hidden = k !== tab; $('tab-' + k).toggleAttribute('aria-current', k === tab); }
  game.keys.clear(); game.release();
  scrollTo(0, 0);
  if (tab === 'play') game.resize();
}
addEventListener('hashchange', () => openTab(location.hash.replace(/^#\/?/, '')));
addEventListener('resize', () => game.resize());
initLab(); openTab(location.hash.replace(/^#\/?/, ''));
let saved; try { saved = localStorage.getItem('lang'); } catch { /* 既定のまま */ }
const asked = new URLSearchParams(location.search).get('lang');
setLang((asked ?? saved) === 'en' ? 'en' : 'ja');

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (tab === 'play') { game.update(dt); game.draw(); }
  else if (tab === 'lab') drawLab(now / 1000, dt);
  else drawHow(now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.skyroll = game; // 開発者ツールから状態を見るため
