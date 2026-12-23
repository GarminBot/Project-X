// Ton der Werbeclips (WERBUNG.md): Musik, Originalton der Aufnahmen und eigene Klaenge,
// alle Zeiten aus src/werbung/schnitt.ts.   node ton/werbung.mjs [ZweiWelten ...]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url)), ROH = path.join(HIER, "..", "werbung-roh"), ZIEL = path.join(HIER, "..", "public", "werbung", "ton");
const FF = path.join(HIER, "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const { FPS, KURZ, WELTEN, PLAN, HEUTE, NEUN, JANUAR, JANUAR_KURZ, FONDUE, VORSATZ, STUECKE, schlag } = await import(new URL("../src/werbung/schnitt.ts", import.meta.url).href);
const SR = 48000, TAU = Math.PI * 2, s = (f) => f / FPS, dB = (x) => Math.pow(10, x / 20);
const klemme = (x, a, b) => Math.min(b, Math.max(a, x));

const lager = new Map();
function lade(datei) {
  if (lager.has(datei)) return lager.get(datei);
  const r = spawnSync(FF, ["-v", "error", "-i", path.join(ROH, datei), "-vn", "-ac", "2", "-ar", String(SR), "-c:a", "pcm_s16le", "-f", "wav", "-"], { maxBuffer: 4e8 });
  if (!r.stdout.length) throw new Error("kein Ton in " + datei);
  const b = r.stdout, p = b.indexOf("data") + 8, n = (b.length - p) >> 2, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = b.readInt16LE(p + 4 * i) / 32768; R[i] = b.readInt16LE(p + 4 * i + 2) / 32768; }
  const q = { L, R, n }; lager.set(datei, q); return q;
}
/** Filter nach dem RBJ-Kochbuch: hp, lp, tief (Shelf), hoch (Shelf). */
function filter(x, typ, fr, g = 0) {
  const w = (TAU * fr) / SR, c = Math.cos(w), sn = Math.sin(w), A = Math.pow(10, g / 40), al = sn * 0.7071, q = 2 * Math.sqrt(A) * al; let b;
  if (typ === "hp") b = [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al];
  else if (typ === "lp") b = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al];
  else { const v = typ === "tief" ? 1 : -1; b = [A * (A + 1 - v * (A - 1) * c + q), v * 2 * A * (A - 1 - v * (A + 1) * c), A * (A + 1 - v * (A - 1) * c - q), A + 1 + v * (A - 1) * c + q, -v * 2 * (A - 1 + v * (A + 1) * c), A + 1 + v * (A - 1) * c - q]; }
  const [b0, b1, b2, a0, a1, a2] = b, y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const u = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = u; y[i] = u; }
  return y;
}
/** Kleiner Zufall mit fester Saat: jeder Lauf klingt gleich. */
let saat = 7; const zufall = () => { saat = (saat * 1664525 + 1013904223) >>> 0; return saat / 4294967296; };

class Spur {
  constructor(bilder) { this.n = Math.round(s(bilder) * SR); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); this.hall = new Float32Array(this.n); }
  /** Ausschnitt einer Datei: ab Sekunde `von` der Datei, von Bild a bis b, mit Lautstaerke (dB oder Funktion der Bildzeit) und wahlweise Tiefpass. */
  datei(name, von, a, b, laut, { ein = 0.006, aus = 0.03, tief = null } = {}) {
    const q = lade(name), i0 = Math.round(s(a) * SR), i1 = Math.min(this.n, Math.round(s(b) * SR)), o = Math.round(von * SR); let yl = 0, yr = 0, zl = 0, zr = 0;
    for (let i = i0; i < i1; i++) {
      const j = o + i - i0; if (j < 0 || j >= q.n) continue;
      const t = i / SR, f = t * FPS, g = dB(typeof laut === "function" ? laut(f) : laut) * klemme((i - i0) / SR / ein, 0, 1) * klemme((i1 - i) / SR / aus, 0, 1);
      let l = q.L[j], r = q.R[j]; const fg = typeof tief === "function" ? tief(f) : tief;
      if (fg) { const k = 1 - Math.exp((-TAU * fg) / SR); yl += k * (l - yl); yr += k * (r - yr); zl += k * (yl - zl); zr += k * (yr - zr); l = zl; r = zr; } else { yl = zl = l; yr = zr = r; }
      this.L[i] += l * g; this.R[i] += r * g;
    }
    return this;
  }
  /** Originalton eines Stuecks, passend zum Bild. */
  original(id, ab, laut, o = {}) { const q = STUECKE.find((x) => x.id === id); return this.datei(q.roh + ".mp4", q.von, ab, ab + (o.bilder ?? q.bilder), laut, { ein: 0.02, aus: 0.06, ...o }); }
  klang(ab, dauer, laut, fn, { hall = 0, pan = 0 } = {}) {
    const i0 = Math.round(s(ab) * SR), g = dB(laut);
    for (let i = 0; i < dauer * SR && i0 + i < this.n; i++) { if (i0 + i < 0) continue; const v = fn(i / SR) * g; this.L[i0 + i] += v * (1 - Math.max(0, pan)); this.R[i0 + i] += v * (1 + Math.min(0, pan)); this.hall[i0 + i] += v * hall; }
    return this;
  }
  /** Einschlag: fallender Bass, dazu ein kurzer Rausch-Klatscher. */
  schlag(ab, laut = -6, tief = 46) {
    let ph = 0, lp = 0;
    this.klang(ab, 0.9, laut, (t) => { ph += (TAU * (tief + 130 * Math.exp(-t * 26))) / SR; return Math.tanh(1.7 * Math.sin(ph)) * Math.exp(-t * 5.2) * Math.min(1, t * 900); });
    let hp = 0;
    this.klang(ab, 0.22, laut - 5, (t) => Math.sin(TAU * (190 + 420 * Math.exp(-t * 60)) * t) * Math.exp(-t * 24));
    return this.klang(ab, 0.2, laut - 3, (t) => { const r = zufall() * 2 - 1; lp += 0.45 * (r - lp); hp += 0.06 * (lp - hp); return (lp - hp) * Math.exp(-t * 30) * 1.3; }, { hall: 0.5 });
  }
  /** Wischer vor einem Schnitt; endet genau auf `bei`. */
  wisch(bei, dauer = 0.32, laut = -16) {
    let a = 0, b = 0;
    return this.klang(bei - dauer * FPS, dauer + 0.12, laut, (t) => { const x = klemme(t / dauer, 0, 1), fc = 300 + 5200 * x * x, k = 1 - Math.exp((-TAU * fc) / SR); a += k * (zufall() * 2 - 1 - a); b += 0.02 * (a - b); return (a - b) * x * x * (t > dauer ? Math.exp(-(t - dauer) * 45) : 1) * 2.4; }, { hall: 0.25 });
  }
  /** Nachrichtenton: zwei helle Toene, eine Quarte auseinander. */
  ping(ab, laut = -9) {
    const ton = (f, v) => (t) => (t < v ? 0 : Math.exp(-(t - v) * 7) * (Math.sin(TAU * f * t) + 0.32 * Math.sin(TAU * f * 2.01 * t) * Math.exp(-(t - v) * 12)) * Math.min(1, (t - v) * 500) * 0.6);
    return this.klang(ab, 1.4, laut, ton(1174.7, 0), { hall: 0.5 }).klang(ab, 1.4, laut, ton(1568, 0.11), { hall: 0.5 });
  }
  /** Klatscher auf dem Schlag: gibt der Musik auf kleinen Lautsprechern einen Puls. */
  klatsch(ab, laut = -17) { let a = 0, b = 0; return this.klang(ab, 0.16, laut, (t) => { const r = zufall() * 2 - 1; a += 0.5 * (r - a); b += 0.14 * (a - b); return (a - b) * 2 * (Math.exp(-t * 38) + 0.5 * Math.exp(-Math.abs(t - 0.011) * 400)); }, { hall: 0.35 }); }
  tick(ab, laut = -20, f = 2100) { return this.klang(ab, 0.05, laut, (t) => Math.sin(TAU * f * t) * Math.exp(-t * 130), { hall: 0.15 }); }

  fertig(ziel) {
    // Hall: vier Kaemme und zwei Allpaesse, dunkel, kurz
    const kamm = [1557, 1617, 1491, 1422].map((d) => ({ b: new Float32Array(d), i: 0, y: 0 })), allp = [556, 225].map((d) => ({ b: new Float32Array(d), i: 0 }));
    for (let i = 0; i < this.n; i++) {
      let v = 0; for (const k of kamm) { const o = k.b[k.i]; k.y = o * 0.62 + k.y * 0.38; k.b[k.i] = this.hall[i] + k.y * 0.8; k.i = (k.i + 1) % k.b.length; v += o; }
      for (const a of allp) { const o = a.b[a.i], e = v + o * -0.5; a.b[a.i] = v + o * 0.5; a.i = (a.i + 1) % a.b.length; v = o + e * 0.0 - v * 0.5; }
      this.L[i] += v * 0.16; this.R[i] += v * 0.15;
    }
    // Mischung fuer das Handy: unter 350 Hz gibt sein Lautsprecher fast nichts wieder. Darum weniger Tiefbass,
    // die Obertoene des Basses dazu (so hoert man ihn auch dort), und oben offener.
    for (const k of ["L", "R"]) {
      const bass = filter(filter(this[k], "hp", 45), "lp", 240), ober = new Float32Array(this.n);
      for (let i = 0; i < this.n; i++) ober[i] = Math.tanh(7 * bass[i]) - 0.35 * Math.tanh(3 * bass[i] + 0.4);
      const o = filter(filter(filter(ober, "hp", 380), "hp", 380), "lp", 3200);
      const x = filter(filter(filter(this[k], "hp", 34), "tief", 130, -6.5), "hoch", 2400, 5);
      for (let i = 0; i < this.n; i++) x[i] += o[i] * 0.42;
      this[k] = x;
    }
    // Messen und nachziehen: -14 LUFS, Spitzen durch einen vorausschauenden Begrenzer unter -2.2 dB
    let g = 1, m = null;
    const schreib = () => {
      const N = this.n, V = Math.round(0.004 * SR), grenze = dB(-2.2), h = new Float32Array(N).fill(1);
      for (let i = 0; i < N; i++) { const p = Math.max(Math.abs(this.L[i]), Math.abs(this.R[i])) * g; if (p > grenze) h[i] = grenze / p; }
      const vor = new Float32Array(N); const q = []; // gleitendes Minimum ueber die naechsten V Werte
      for (let i = N - 1; i >= 0; i--) { while (q.length && h[q[q.length - 1]] >= h[i]) q.pop(); q.push(i); while (q[0] > i + V) q.shift(); vor[i] = h[q[0]]; }
      let y = 1; const b = Buffer.alloc(44 + N * 4);
      for (let i = 0; i < N; i++) { y = vor[i] < y ? y + (vor[i] - y) * 0.03 : y + (vor[i] - y) * 0.00035; const e = Math.min(y, h[i]); b.writeInt16LE(Math.round(klemme(this.L[i] * g * e, -1, 1) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(klemme(this.R[i] * g * e, -1, 1) * 32767), 46 + i * 4); }
      b.write("RIFF", 0); b.writeUInt32LE(36 + N * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(N * 4, 40);
      writeFileSync(ziel, b);
      const r = spawnSync(FF, ["-hide_banner", "-nostats", "-i", ziel, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { encoding: "utf8" });
      const j = JSON.parse(/\{[\s\S]*\}/.exec(r.stderr)[0]); return { i: Number(j.input_i), tp: Number(j.input_tp), lra: Number(j.input_lra) };
    };
    for (let k = 0; k < 4; k++) { m = schreib(); if (Math.abs(m.i + 14) < 0.25) break; g *= dB(-14 - m.i); }
    console.log(`${path.basename(ziel)}: ${m.i.toFixed(1)} LUFS, wahre Spitze ${m.tp.toFixed(1)} dBTP, ${(this.n / SR).toFixed(2)} s`);
  }
}

// Alle Musikstuecke beginnen 0.03 s nach dem Dateianfang mit dem ersten Schlag.
const V = 0.03;
const BAU = {
  ZweiWelten() {
    const t = WELTEN.t, b = schlag(160), x = new Spur(t.schluss), K = t.finale;
    // Die Musik gehoert zur Welt: Nacht = Industrial (m1), Labor = klar (m2). Im Finale kippt sie mit jedem Schlag.
    const nacht = (f) => (f < t.labor || (f >= K + b(1) && f < K + b(2)) || f >= t.kante ? (f >= t.ende ? -5 : -3) : -90);
    const labor = (f) => (f >= t.labor && f < t.kante && !(f >= K + b(1) && f < K + b(2)) ? 3 : f >= t.kante && f < t.ende ? -2 : -90);
    x.datei("musik/m1.mp3", V, 0, t.schluss, nacht, { aus: 0.5 }).datei("musik/m2.mp3", V, 0, t.schluss, labor, { aus: 0.5 });
    x.original("w-nacht", 0, 1).original("w-fuesse", t.fuesse, 5).original("w-nah", t.nah, 0, { bilder: b(2) }).original("w-nahlabor", t.labor, -2);
    x.original("w-kante-nacht", t.kante, 5);
    for (const f of [0, b(1), b(2)]) x.schlag(f, -9);
    x.schlag(t.fuesse, -8).wisch(t.labor + 2, 0.3, -11).schlag(t.labor, -5, 38);
    for (const i of [0, 1, 2]) x.tick(t.werte + b(i) + (i ? 0 : 2), -9, 1500 + 300 * i);
    // Labor: ein genauer, trockener Takt; Nacht: Klatscher auf 2 und 4
    for (let k = 0; t.labor + b(k / 2) < t.finale; k++) x.tick(t.labor + b(k / 2), k % 2 ? -27 : -21, k % 8 ? 3100 : 4200);
    for (let k = 1; b(k) < t.labor; k += 2) x.klatsch(b(k), -14);
    for (let k = 1; t.werte + b(k) < t.finale; k += 2) x.klatsch(t.werte + b(k), -19);
    x.wisch(t.app, 0.25, -17).wisch(t.finale, 0.3, -14).schlag(t.finale, -8).schlag(K + b(1), -7).schlag(K + b(2), -8).wisch(t.kante + 3, 0.2, -12).schlag(t.kante, -4, 38).schlag(t.ende, -3, 36).tick(t.ende + 15, -16);
    return x;
  },
  ZweiWeltenKurz() {
    const t = KURZ.t, b = schlag(160), x = new Spur(t.schluss), d = (f) => (f >= t.app && f < t.ende ? -7 : f >= t.ende ? -5 : -3);
    x.datei("musik/m1.mp3", V, 0, t.schluss, d, { aus: 0.5, tief: (f) => (f >= t.app && f < t.ende ? 900 : null) });
    x.original("k-nacht", 0, 1, { bilder: t.labor }).original("w-kante-nacht", t.kante, 5);
    for (const f of [0, b(1)]) x.schlag(f, -9);
    for (let k = 1; b(k) < t.app; k += 2) x.klatsch(b(k), -14);
    x.wisch(t.labor + 1, 0.25, -11).schlag(t.labor, -5, 38).schlag(b(4), -9).wisch(t.kante + 2, 0.2, -13).schlag(t.kante, -4, 38).wisch(t.app, 0.2, -15).schlag(t.app, -8).schlag(t.ende, -3, 36).tick(t.ende + 15, -16);
    return x;
  },
  BrichDenPlan() {
    const t = PLAN.t, b = schlag(150), x = new Spur(t.schluss), wach = t.sitzung + 20;
    // «30 Min ruhig»: die Musik spielt nur noch hinter der Tuer, bis er in der Sitzung hochschreckt
    x.datei("musik/m3.mp3", V, 0, t.schluss, (f) => (f < t.ruhig || f >= wach ? (f >= t.ende ? -4 : -2) : -9), { aus: 0.5, tief: (f) => (f < t.ruhig || f >= wach ? null : 620) });
    for (let k = 1; b(k) < t.ende; k += 2) if (b(k) < t.ruhig || b(k) >= wach) x.klatsch(b(k), -16);
    x.original("p-riss", 0, 7).original("p-match", t.match, 2).original("p-kebab", t.schlaf, 0).original("p-oma", t.ruhig, 10).original("p-sitzung", t.sitzung, 9).original("p-kraft", t.kraft, 2);
    x.schlag(0, -8).schlag(b(1), -7).schlag(t.match, -7).schlag(t.match + b(2), -9).schlag(t.schlaf, -7).schlag(t.schlaf + b(2), -9);
    x.schlag(wach, -3, 38).schlag(t.kraft, -8).wisch(t.app, 0.3, -12).schlag(t.app, -5, 38).schlag(t.app + b(1), -7).schlag(t.ende, -4, 36).tick(t.ende + 15, -16);
    return x;
  },
  HeuteNicht() {
    const t = HEUTE.t, x = new Spur(t.schluss);
    x.datei("musik/m7.mp3", V, 0, t.ping, 0, { aus: 0.02 }).datei("musik/m5.mp3", V, t.bett, t.schluss, (f) => (f >= t.ende ? -1 : 0), { aus: 0.6 });
    x.original("h-augen", 0, 0).original("h-binden", t.binden, 2).original("h-schlag", t.spiegel, 8).original("h-kapuze", t.kapuze, 2).original("h-tuer", t.tuer, 2).original("h-handy", t.ping, 8).original("h-bett", t.bett, 7).original("h-spaeter", t.spaeter, 1);
    for (const f of [t.binden, t.binden + 12, t.spiegel, t.kapuze, t.tuer, t.tuer + 12, t.tuer + 24]) x.schlag(f, -6, 40);
    for (let k = 1; k < 11; k += 2) x.klatsch(schlag(120)(k), -14);
    x.schlag(0, -7, 40).schlag(t.tuer + 20, -5, 34).ping(t.ping + 2, -7).tick(t.ende + 15, -16);
    return x;
  },
  NeunSportarten() {
    const t = NEUN.t, b = schlag(174), x = new Spur(t.schluss), d = (f) => (f < t.app ? -3 : f < t.ende ? -7 : -3);
    x.datei("musik/m6.mp3", V, 0, t.schluss, d, { aus: 0.5, tief: (f) => (f >= t.app && f < t.ende ? 520 : null) });
    NEUN.sport.forEach((q, i) => { x.original(q.stueck, q.ab, [8, 4, 6, 3, 5, 8, 3, 3, 5][i]).schlag(q.ab, -9, 44); });
    x.wisch(t.app, 0.22, -12).schlag(t.app, -4, 34).tick(t.app + 3, -14).wisch(t.ende, 0.4, -11).schlag(t.ende, -3, 36).tick(t.ende + 15, -16);
    for (let k = 1; b(k) < t.app; k += 2) x.klatsch(b(k), -17);
    return x;
  },
  ErsterJanuar() {
    const t = JANUAR.t, b = schlag(140), x = new Spur(t.schluss);
    // Je weniger Leute, desto weniger Musik. Am 2. Februar bleiben nur ihre Schritte, dann schlaegt m1 ein.
    x.datei("musik/m8.mp3", V, 0, t.du, (f) => (f < t.paar ? 0 : -7), { aus: 0.02, tief: (f) => (f < t.paar ? null : 900) });
    x.datei("musik/m1.mp3", V, t.wucht, t.schluss, (f) => (f >= t.app && f < t.ende ? -6 : -3), { aus: 0.5 });
    x.original("j-alle", 0, 2).original("j-paar", t.paar, 8).original("j-du", t.du, (f) => (f < t.wucht ? 12 : 2));
    for (let k = 1; k < 6; k += 2) x.klatsch(b(k), -17);
    x.schlag(0, -8).schlag(t.paar, -9, 40).schlag(t.du, -9, 34).schlag(t.du + 14, -12, 34).wisch(t.wucht, 0.35, -14).schlag(t.wucht, -4, 38).schlag(t.wucht + 9, -8).schlag(t.app, -7);
    for (let k = 1; t.wucht + 9 * k < t.ende; k += 2) x.klatsch(t.wucht + 9 * k, -17);
    x.schlag(t.ende, -3, 36).tick(t.ende + 15, -16);
    return x;
  },
  ErsterJanuarKurz() {
    const t = JANUAR_KURZ.t, b = schlag(140), x = new Spur(t.schluss);
    x.datei("musik/m8.mp3", V, 0, t.du, 0, { aus: 0.02 }).datei("musik/m1.mp3", V, t.app, t.schluss, -3, { aus: 0.5 });
    x.original("j-alle", 0, 2, { bilder: t.du }).original("j-du", t.du, 12, { bilder: t.app - t.du });
    x.klatsch(b(1), -17).schlag(0, -8).schlag(t.du, -8, 34).schlag(t.du + 6, -11, 34).wisch(t.app, 0.3, -14).schlag(t.app, -4, 38).schlag(t.ende, -3, 36).tick(t.ende + 15, -16);
    return x;
  },
  FondueChinoise() {
    const t = FONDUE.t, b = schlag(120), x = new Spur(t.schluss);
    // Jeden Tag wird die Kapelle dumpfer, am 26. hoert sie auf. Im Schnee kommt sie mit Schlagzeug zurueck (m9 ab Schlag 16).
    x.datei("musik/m9.mp3", V, 0, t.drei, (f) => (f < t.zwei ? 0 : -4), { aus: 0.05, tief: (f) => (f < t.zwei ? null : 1500) });
    x.datei("musik/m9.mp3", V, t.drei, t.drei + b(2), -10, { aus: 0.4, tief: 420 });
    x.datei("musik/m9.mp3", V + 8, t.schnee, t.schluss, (f) => (f >= t.app && f < t.ende ? -4 : 0), { aus: 0.5 });
    x.original("f-24", 0, 6).original("f-25", t.zwei, 7).original("f-26", t.drei, 11).original("f-schnee", t.schnee, 4);
    x.schlag(0, -12).schlag(t.zwei, -11).schlag(t.zwei + 12, -11).schlag(t.drei, -9, 36).schlag(t.drei + 24, -10, 34);
    for (let k = 0; t.drei + b(k) < t.coach; k++) x.tick(t.drei + b(k), -19, k % 2 ? 1500 : 1900);
    x.schlag(t.coach + 2, -9, 36).ping(t.coach + 14, -7).wisch(t.schnee, 0.3, -13).schlag(t.schnee, -6, 38).schlag(t.schnee + 36, -8).schlag(t.app, -8).schlag(t.app + 12, -10);
    x.schlag(t.ende, -4, 36).tick(t.ende + 15, -16);
    return x;
  },
  VergissVorsaetze() {
    const t = VORSATZ.t, b = schlag(150), x = new Spur(t.schluss), d = (f) => (f < t.taeglich ? -3 : f >= t.app && f < t.laeuft ? -6 : -3);
    // m10 ist nach 34 Schlaegen fertig: auf der Schlusskarte beginnt es von vorn
    x.datei("musik/m10.mp3", V, 0, t.ende, d, { aus: 0.01 }).datei("musik/m10.mp3", V, t.ende, t.schluss, -3, { aus: 0.6 });
    x.original("v-dach", 0, 4).original("v-taeglich", t.taeglich, 2).original("v-frueh", t.frueh, 7).original("v-kebab", t.kebab, 2).original("v-laeuft", t.laeuft, 5);
    x.schlag(0, -7).schlag(b(2), -8).schlag(b(4), -7);
    for (const f of [t.taeglich, t.frueh, t.kebab]) x.schlag(f, -10).wisch(f + b(2) + 2, 0.14, -8).schlag(f + b(2), -7, 42);
    x.schlag(t.app, -6, 38).schlag(t.app + b(2), -8).wisch(t.laeuft, 0.3, -14).schlag(t.laeuft, -8).schlag(t.laeuft + b(3), -5, 38).schlag(t.ende, -3, 36).tick(t.ende + 15, -16);
    return x;
  },
};
mkdirSync(ZIEL, { recursive: true });
const wahl = process.argv.slice(2);
for (const id of wahl.length ? wahl : Object.keys(BAU)) BAU[id]().fertig(path.join(ZIEL, `${id}.wav`));
