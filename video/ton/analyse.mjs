// Prueft den Ton ohne Ohren: Lautheit ueber die Zeit, Spektrogramm, Knackser,
// Gleichanteil, Stereo — und ob die Einschlaege auf den Bild-Ereignissen liegen.
//   node ton/analyse.mjs [datei.wav]  -> out/ton-analyse.png + Befunde auf der Konsole
//   node ton/analyse.mjs --reel        -> public/ton/reel.wav gegen die Cues des Reels, out/reel-ton-analyse.png
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const reel = process.argv.includes("--reel");
// Ein Reel «Gleiche Frage»: node ton/analyse.mjs --gleiche-frage=5
const folge = process.argv.find((a) => a.startsWith("--gleiche-frage="))?.slice(16);
const datei = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? path.join(WURZEL, "public", "ton", folge ? `gleiche-frage-${folge}.wav` : reel ? "reel.wav" : "ton.wav");
// Szenen: die lange Fassung zaehlt in Takten, die Reels in Schlaegen
const { alleCues, SZENEN, EINHEIT_F, TAKT_F } = folge
  ? await (async () => {
      const d = await import(new URL(`../src/gleiche-frage/folge${folge}.ts`, import.meta.url).href);
      const t = await import(new URL("../src/gleiche-frage/takt.ts", import.meta.url).href);
      return { alleCues: d.cues, SZENEN: d.SZENEN, EINHEIT_F: t.SCHLAG_F, TAKT_F: t.SCHLAG_F * 4 };
    })()
  : reel
  ? await (async () => {
      const c = await import(new URL("../src/reel/cues.ts", import.meta.url).href);
      const t = await import(new URL("../src/reel/takt.ts", import.meta.url).href);
      return { alleCues: c.alleReelCues, SZENEN: t.SZENEN, EINHEIT_F: t.SCHLAG_F, TAKT_F: t.TAKT_F };
    })()
  : await (async () => {
      const c = await import(new URL("../src/cues.ts", import.meta.url).href);
      const t = await import(new URL("../src/takt.ts", import.meta.url).href);
      return { alleCues: c.alleCues, SZENEN: t.SZENEN, EINHEIT_F: t.TAKT_F, TAKT_F: t.TAKT_F };
    })();

// WAV lesen (PCM 16/24 bit)
const buf = readFileSync(datei);
let o = 12, fmt, daten;
while (o < buf.length) {
  const id = buf.toString("ascii", o, o + 4), len = buf.readUInt32LE(o + 4);
  if (id === "fmt ") fmt = { ch: buf.readUInt16LE(o + 10), sr: buf.readUInt32LE(o + 12), bits: buf.readUInt16LE(o + 22) };
  if (id === "data") daten = { start: o + 8, len };
  o += 8 + len + (len % 2);
}
const bps = fmt.bits / 8, n = Math.floor(daten.len / (bps * fmt.ch));
const L = new Float32Array(n), R = new Float32Array(n);
for (let i = 0; i < n; i++) {
  for (let c = 0; c < 2; c++) {
    const p = daten.start + (i * fmt.ch + c) * bps;
    const v = bps === 3 ? ((buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16)) << 8) >> 8 : buf.readInt16LE(p);
    (c ? R : L)[i] = v / (bps === 3 ? 8388608 : 32768);
  }
}
const sr = fmt.sr, dauer = n / sr;
console.log(`${path.basename(datei)}: ${dauer.toFixed(2)} s, ${sr} Hz, ${fmt.bits} bit`);

// Kennzahlen
let peak = 0, dcL = 0, dcR = 0, sLL = 0, sRR = 0, sLR = 0;
for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); dcL += L[i]; dcR += R[i]; sLL += L[i] * L[i]; sRR += R[i] * R[i]; sLR += L[i] * R[i]; }
console.log(`Spitze ${(20 * Math.log10(peak)).toFixed(2)} dBFS · Gleichanteil L ${(dcL / n).toExponential(1)} R ${(dcR / n).toExponential(1)} · Stereo-Korrelation ${(sLR / Math.sqrt(sLL * sRR)).toFixed(2)}`);

// Integrierte Lautheit nach ITU-R BS.1770-4 (K-Filter, 400-ms-Bloecke, Gates -70 LUFS und -10 LU)
function kFilter(x) {
  const y = new Float64Array(x.length);
  const st = (b0, b1, b2, a1, a2, inp, out) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < inp.length; i++) { const v = b0 * inp[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = inp[i]; y2 = y1; y1 = v; out[i] = v; } };
  const z = new Float64Array(x.length);
  st(1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585, x, z);
  st(1.0, -2.0, 1.0, -1.99004745483398, 0.99007225036621, z, y);
  return y;
}
{
  const kl = kFilter(L), kr = kFilter(R);
  const blk = Math.round(sr * 0.4), sch = Math.round(sr * 0.1);
  const bl = [];
  for (let i = 0; i + blk <= n; i += sch) { let s1 = 0; for (let j = i; j < i + blk; j++) s1 += kl[j] * kl[j] + kr[j] * kr[j]; bl.push(s1 / blk); }
  const lufs = (ms) => -0.691 + 10 * Math.log10(ms);
  const abs = bl.filter((m) => lufs(m) > -70);
  const rel = lufs(abs.reduce((x, y) => x + y, 0) / abs.length) - 10;
  const g = abs.filter((m) => lufs(m) > rel);
  const I = lufs(g.reduce((x, y) => x + y, 0) / g.length);
  const kurz = bl.map(lufs);
  console.log(`Integrierte Lautheit ${I.toFixed(1)} LUFS · lauteste 400 ms ${Math.max(...kurz).toFixed(1)} LUFS`);
}

// Lautheit je 50 ms (RMS, beide Kanaele)
const fenster = Math.round(sr * 0.05);
const laut = [];
for (let i = 0; i + fenster <= n; i += fenster) {
  let s = 0; for (let j = i; j < i + fenster; j++) s += L[j] * L[j] + R[j] * R[j];
  laut.push(10 * Math.log10(s / (2 * fenster) + 1e-12));
}
// Lautheit je Szene
for (const [name, [a, b]] of Object.entries(SZENEN)) {
  const v = laut.slice(Math.round((a * EINHEIT_F) / 30 / 0.05), Math.round(((a + b) * EINHEIT_F) / 30 / 0.05));
  const m = 10 * Math.log10(v.reduce((x, y) => x + Math.pow(10, y / 10), 0) / v.length);
  console.log(`  ${name.padEnd(10)} ${m.toFixed(1)} dB`);
}

// Knackser: Sprung von Probe zu Probe, der weit ueber dem lokalen Pegel liegt
const kn = [];
for (let i = 2; i < n; i++) {
  for (const X of [L, R]) {
    const d2 = Math.abs(X[i] - 2 * X[i - 1] + X[i - 2]);
    if (d2 > 0.35) { kn.push(i / sr); break; }
  }
}
const gruppen = kn.filter((t, i) => i === 0 || t - kn[i - 1] > 0.05);
console.log(`Knackser-Verdacht (2. Ableitung > 0.35): ${gruppen.length}${gruppen.length ? " bei " + gruppen.slice(0, 12).map((t) => t.toFixed(2) + "s").join(", ") : ""}`);

// Einschlaege gegen die Bild-Ereignisse: Onset = Anstieg der Kurzzeit-Energie
const hop = Math.round(sr * 0.005), onsets = [];
let vor = -120; // vor dem Anfang der Datei ist Stille: ein Einsatz auf Probe 0 zaehlt auch
for (let i = 0; i + hop <= n; i += hop) {
  let s = 0; for (let j = i; j < i + hop; j++) s += L[j] * L[j] + R[j] * R[j];
  const e = 10 * Math.log10(s / (2 * hop) + 1e-12);
  if (e - vor > 9 && e > -40) onsets.push(i / sr);
  vor = e * 0.6 + vor * 0.4;
}
const cues = alleCues().filter((c) => ["einschlag", "drop", "schnitt", "zeit", "stempel", "herz", "vs"].includes(c.art));
let treffer = 0, versatz = [];
for (const c of cues) {
  const t = c.bild / 30;
  const naechst = onsets.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), 1e9);
  if (Math.abs(naechst - t) < 0.04) { treffer++; versatz.push((naechst - t) * 1000); } else if (process.env.DETAIL) console.log(`  ohne Onset: ${c.art} Bild ${c.bild} (naechster ${((naechst - t) * 1000).toFixed(0)} ms)`);
}
const mv = versatz.length ? versatz.reduce((a, b) => a + b, 0) / versatz.length : 0;
console.log(`Einschlaege im Bild mit Ton-Onset innerhalb 40 ms: ${treffer}/${cues.length} (mittlerer Versatz ${mv.toFixed(1)} ms)`);

// Bild: Spektrogramm (log-Frequenz) + Lautheitskurve + Taktraster + Szenen
const W = 2040, HS = 420, HL = 160, H = HS + HL + 30;
const px = Buffer.alloc(W * H * 3, 20);
const setz = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const k = (y * W + x) * 3; px[k] = r; px[k + 1] = g; px[k + 2] = b; };
// FFT
const N = 2048;
const fft = (re, im) => {
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < N; i += len) for (let j = 0; j < len / 2; j++) {
      const wr = Math.cos(a * j), wi = Math.sin(a * j);
      const ur = re[i + j], ui = im[i + j], vr = re[i + j + len / 2] * wr - im[i + j + len / 2] * wi, vi = re[i + j + len / 2] * wi + im[i + j + len / 2] * wr;
      re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
    }
  }
};
const fmin = 30, fmax = 16000;
for (let x = 0; x < W; x++) {
  const mitte = Math.floor((x / W) * n);
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) { const k = mitte - N / 2 + i; const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)); re[i] = k >= 0 && k < n ? ((L[k] + R[k]) / 2) * w : 0; }
  fft(re, im);
  for (let y = 0; y < HS; y++) {
    const f = fmin * Math.pow(fmax / fmin, 1 - y / HS);
    const bin = Math.min(N / 2 - 1, Math.round((f / sr) * N));
    const db = 10 * Math.log10(re[bin] * re[bin] + im[bin] * im[bin] + 1e-12);
    const v = Math.max(0, Math.min(1, (db + 30) / 70));
    setz(x, y, Math.round(255 * Math.min(1, v * 1.6)), Math.round(255 * Math.max(0, v * 1.6 - 0.6)), Math.round(255 * Math.max(0, v - 0.7) * 3));
  }
}
// Lautheit
for (let x = 0; x < W; x++) {
  const v = laut[Math.min(laut.length - 1, Math.floor((x / W) * laut.length))];
  const h = Math.max(0, Math.min(HL, ((v + 50) / 50) * HL));
  for (let y = 0; y < h; y++) setz(x, HS + 20 + HL - y, 240, 90, 80);
}
// Takte und Szenen
const taktS = TAKT_F / 30;
for (let b = 0; b <= Math.ceil(dauer / taktS); b++) { const x = Math.round((b * taktS / dauer) * W); for (let y = 0; y < H; y += 2) setz(x, y, 90, 90, 90); }
for (const [, [a]] of Object.entries(SZENEN)) { const x = Math.round(((a * EINHEIT_F) / 30 / dauer) * W); for (let y = 0; y < H; y++) { setz(x, y, 255, 255, 255); } }
for (const c of alleCues()) { const x = Math.round((c.bild / 30 / dauer) * W); for (let y = HS; y < HS + 16; y++) setz(x, y, 80, 200, 255); }
mkdirSync(path.join(WURZEL, "out"), { recursive: true });
const bildName = folge ? `gleiche-frage-${folge}-ton-analyse.png` : reel ? "reel-ton-analyse.png" : "ton-analyse.png";
await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(WURZEL, "out", bildName));
console.log(`Bild: out/${bildName}`);
