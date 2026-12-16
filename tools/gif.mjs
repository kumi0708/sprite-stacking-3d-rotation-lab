// 依存なしのアニメーションGIF書き出し。前のコマと同じピクセルは透明にして容量を減らす
import { writeFileSync } from 'node:fs';
function lzw(indexes) {
  const out = []; let size = 9, next = 258, acc = 0, bits = 0, map = new Map();
  const emit = c => { acc |= c << bits; bits += size; while (bits >= 8) { out.push(acc & 255); acc >>>= 8; bits -= 8; } };
  emit(256); let cur = indexes[0];
  for (let i = 1; i < indexes.length; i++) {
    const key = cur << 8 | indexes[i], hit = map.get(key);
    if (hit !== undefined) { cur = hit; continue; }
    emit(cur);
    if (next < 4096) { map.set(key, next++); if (next > 1 << size && size < 12) size++; }
    else { emit(256); map = new Map(); size = 9; next = 258; }
    cur = indexes[i];
  }
  emit(cur); emit(257); if (bits) out.push(acc & 255);
  return out;
}
/** frames: RGBA(不透明)の配列。delay は 1/100 秒 */
export function writeGIF(path, { width, height, frames, delay = 5, zoom = 1 }) {
  // 色が多すぎるときだけ、下位ビットを落として256色に収める
  let shift = 0, pal;
  const q = (f, i) => { const r = v => Math.min(255, (v >> shift << shift) + (shift ? 1 << shift - 1 : 0)); return r(f[i]) << 16 | r(f[i + 1]) << 8 | r(f[i + 2]); };
  for (; ; shift++) {
    pal = new Map();
    for (const f of frames) { for (let i = 0; i < f.length && pal.size < 256; i += 4) { const c = q(f, i); if (!pal.has(c)) pal.set(c, pal.size); } }
    if (pal.size < 256) break;
  }
  const W = width * zoom, H = height * zoom, le = v => [v & 255, v >> 8], bytes = [...Buffer.from('GIF89a'), ...le(W), ...le(H), 0xf7, 0, 0];
  const table = new Uint8Array(768); for (const [c, i] of pal) table.set([c >> 16, c >> 8 & 255, c & 255], i * 3);
  const parts = [Buffer.from(bytes), Buffer.from(table), Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])];
  let prev;
  for (const f of frames) {
    const now = new Uint8Array(width * height); for (let i = 0; i < now.length; i++) now[i] = pal.get(q(f, i * 4));
    const big = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y / zoom | 0) * width + (x / zoom | 0); big[y * W + x] = prev && prev[k] === now[k] ? 255 : now[k]; }
    prev = now;
    parts.push(Buffer.from([0x21, 0xf9, 4, 5, ...le(delay), 255, 0, 0x2c, 0, 0, 0, 0, ...le(W), ...le(H), 0, 8]));
    const data = lzw(big); for (let i = 0; i < data.length; i += 255) { const c = data.slice(i, i + 255); parts.push(Buffer.from([c.length, ...c])); }
    parts.push(Buffer.from([0]));
  }
  parts.push(Buffer.from([0x3b])); writeFileSync(path, Buffer.concat(parts));
}
