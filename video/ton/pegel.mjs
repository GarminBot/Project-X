// Lautstaerke eines Films oder einer Tonspur ueber die Zeit: je Viertelsekunde Gesamtpegel, Bass (<150 Hz) und Hoehen (>3 kHz) in dB.
//   node ton/pegel.mjs <datei> [Schritt s]
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const FF = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const [datei, schritt = "0.25"] = process.argv.slice(2), SR = 48000;
const b = spawnSync(FF, ["-v", "error", "-i", datei, "-vn", "-ac", "1", "-ar", String(SR), "-c:a", "pcm_s16le", "-f", "wav", "-"], { maxBuffer: 4e8 }).stdout;
const p = b.indexOf("data") + 8, n = (b.length - p) >> 1, S = Math.round(Number(schritt) * SR), zeilen = [[], [], []];
let tief = 0, hoch = 0; const kt = 1 - Math.exp((-2 * Math.PI * 150) / SR), kh = 1 - Math.exp((-2 * Math.PI * 3000) / SR);
for (let a = 0; a < n; a += S) {
  const s = [0, 0, 0], e = Math.min(n, a + S);
  for (let i = a; i < e; i++) { const v = b.readInt16LE(p + 2 * i) / 32768; tief += kt * (v - tief); hoch += kh * (v - hoch); s[0] += v * v; s[1] += tief * tief; s[2] += (v - hoch) ** 2; }
  s.forEach((x, k) => zeilen[k].push(String(Math.round(10 * Math.log10(1e-9 + x / (e - a)))).padStart(4)));
}
["alles", "Bass", "Hoehen"].forEach((x, k) => console.log(x.padEnd(7) + zeilen[k].join("")));
