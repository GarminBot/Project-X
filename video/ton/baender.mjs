// Pegel je Frequenzband (steile Filter) und Lautheit durch einen Handylautsprecher (Hochpass 350 Hz, 24 dB/Oktave).
//   node ton/baender.mjs <datei> ...
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const FF = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"), SR = 48000;
const bq = (typ, f, q = 0.707) => { const w = (2 * Math.PI * f) / SR, c = Math.cos(w), al = Math.sin(w) / 2 / q, h = typ === "hp" ? (1 + c) / 2 : (1 - c) / 2, a0 = 1 + al; return [h / a0, ((typ === "hp" ? -2 : 2) * h) / a0, h / a0, (-2 * c) / a0, (1 - al) / a0]; };
const filt = (x, ks) => { let y = x; for (const [b0, b1, b2, a1, a2] of ks) { const o = new Float32Array(y.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < y.length; i++) { const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; } y = o; } return y; };
const db = (x) => { let s = 0; for (const v of x) s += v * v; return (10 * Math.log10(1e-9 + s / x.length)).toFixed(1).padStart(7); };
const B = [[20, 120], [120, 350], [350, 1200], [1200, 4000], [4000, 14000]];
console.log("".padEnd(26) + ["gesamt", ...B.map((b) => b.join("-")), "Handy"].map((t) => t.padStart(11)).join(""));
for (const d of process.argv.slice(2)) {
  const b = spawnSync(FF, ["-v", "error", "-i", d, "-vn", "-ac", "1", "-ar", String(SR), "-c:a", "pcm_s16le", "-f", "wav", "-"], { maxBuffer: 4e8 }).stdout, p = b.indexOf("data") + 8, x = new Float32Array((b.length - p) >> 1);
  for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(p + 2 * i) / 32768;
  console.log(path.basename(d).padEnd(26) + [db(x), ...B.map(([u, o]) => db(filt(x, [bq("hp", u), bq("hp", u), bq("lp", o), bq("lp", o)]))), db(filt(x, [bq("hp", 350), bq("hp", 350)]))].map((t) => t.padStart(11)).join(""));
}
