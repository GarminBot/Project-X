// Farbkorrektur der Werbeclips (WERBUNG.md): schneidet jedes Stueck aus src/werbung/schnitt.ts
// auf Laenge, macht es schwarzweiss und laesst nur Signalrot stehen, dort wo es hingehoert.
//   node werkzeug/werbung-farbe.mjs [id id ...] [--probe]     (--probe: nur 1 Bild je Stueck als JPEG)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const FF = path.join(HIER, "..", "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const ROH = path.join(HIER, "..", "werbung-roh");
const ZIEL = path.join(HIER, "..", "public", "werbung", "clip");
const { STUECKE, FPS, B, H } = await import(new URL("../src/werbung/schnitt.ts", import.meta.url).href);
const ROT = [217 / 217, 43 / 217, 32 / 217];
const glatt = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Weichzeichner (zwei Laeufe Kasten) ueber einem Graubild, nur im Rechteck. */
function weich(g, x0, y0, x1, y1, r) {
  const zeile = new Float32Array(Math.max(x1 - x0, y1 - y0));
  for (let lauf = 0; lauf < 2; lauf++) {
    for (let y = y0; y < y1; y++) { let s = 0; const o = y * B; for (let i = -r; i <= r; i++) s += g[o + Math.min(x1 - 1, Math.max(x0, x0 + i))]; for (let x = x0; x < x1; x++) { zeile[x - x0] = s / (2 * r + 1); s += g[o + Math.min(x1 - 1, x + r + 1)] - g[o + Math.max(x0, x - r)]; } for (let x = x0; x < x1; x++) g[o + x] = zeile[x - x0]; }
    for (let x = x0; x < x1; x++) { let s = 0; for (let i = -r; i <= r; i++) s += g[Math.min(y1 - 1, Math.max(y0, y0 + i)) * B + x]; for (let y = y0; y < y1; y++) { zeile[y - y0] = s / (2 * r + 1); s += g[Math.min(y1 - 1, y + r + 1) * B + x] - g[Math.max(y0, y - r) * B + x]; } for (let y = y0; y < y1; y++) g[y * B + x] = zeile[y - y0]; }
  }
}

function baueKorrektur(s) {
  const lut = new Float32Array(256);
  const hell = s.hell ?? 1, gamma = s.gamma ?? 1, k = s.kontrast ?? 0.35;
  for (let i = 0; i < 256; i++) {
    let v = Math.pow(Math.min(1, (i / 255) * hell), gamma);
    v = v * (1 - k) + (v * v * (3 - 2 * v)) * k; // sanfte S-Kurve
    lut[i] = 6 + v * 247;
  }
  const [rx0, ry0, rx1, ry1] = s.rot === undefined ? [0, 0, 1, 1] : s.rot ?? [2, 2, 2, 2];
  const X0 = rx0 * B, X1 = rx1 * B, Y0 = ry0 * H, Y1 = ry1 * H, g = new Float32Array(B * H);
  return (ein, aus) => {
    for (let i = 0, j = 0; i < g.length; i++, j += 3) g[i] = lut[(0.2126 * ein[j] + 0.7152 * ein[j + 1] + 0.0722 * ein[j + 2]) | 0];
    for (const [mx, my, ax, ay, rest = 0.24, r = 22] of s.weg ?? []) {
      const x0 = Math.max(0, Math.floor((mx - ax) * B)), x1 = Math.min(B, Math.ceil((mx + ax) * B)), y0 = Math.max(0, Math.floor((my - ay) * H)), y1 = Math.min(H, Math.ceil((my + ay) * H));
      const vorher = new Float32Array((x1 - x0) * (y1 - y0));
      for (let y = y0; y < y1; y++) vorher.set(g.subarray(y * B + x0, y * B + x1), (y - y0) * (x1 - x0));
      weich(g, x0, y0, x1, y1, r);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const d = Math.hypot((x / B - mx) / ax, (y / H - my) / ay), m = 1 - glatt(0.62, 1, d);
        g[y * B + x] = vorher[(y - y0) * (x1 - x0) + x - x0] * (1 - m) + (8 + (g[y * B + x] - 8) * rest) * m;
      }
    }
    for (let y = 0, i = 0, j = 0; y < H; y++) for (let x = 0; x < B; x++, i++, j += 3) {
      const v = g[i];
      const r = ein[j], q = r - Math.max(ein[j + 1], ein[j + 2]);
      if (q > 8 && x >= X0 && x <= X1 && y >= Y0 && y <= Y1) {
        const satt = q / r, m = glatt(0.3, 0.52, satt) * glatt(8, 26, q);
        if (m > 0) {
          // Ein Rot fuer alle Aufnahmen: Helligkeit aus dem Rotkanal, Farbton der Marke
          const e = Math.min(1, Math.pow(r / 255, 0.72) * 1.02) * 225;
          aus[j] = v + (e * ROT[0] - v) * m; aus[j + 1] = v + (e * ROT[1] - v) * m; aus[j + 2] = v + (e * ROT[2] - v) * m;
          continue;
        }
      }
      aus[j] = aus[j + 1] = aus[j + 2] = v;
    }
  };
}

function lies(s, ab, anzahl) {
  const [l, o, b] = s.ausschnitt ?? [0, 0, 1];
  const vf = `crop=iw*${b}:ih*${b}:iw*${l}:ih*${o},scale=${B}:${H}:flags=lanczos:in_color_matrix=bt709`;
  return spawn(FF, ["-v", "error", "-threads", "2", "-ss", String(ab), "-i", path.join(ROH, s.roh + ".mp4"), "-an", "-frames:v", String(anzahl), "-vf", vf, "-pix_fmt", "rgb24", "-c:v", "rawvideo", "-f", "image2pipe", "-"], { stdio: ["ignore", "pipe", "inherit"] });
}

async function* bilder(p) {
  const L = B * H * 3; let voll = Buffer.allocUnsafe(L), n = 0;
  for await (const c of p.stdout) { let k = 0; while (k < c.length) { const m = Math.min(L - n, c.length - k); c.copy(voll, n, k, k + m); n += m; k += m; if (n === L) { yield voll; voll = Buffer.allocUnsafe(L); n = 0; } } }
}

async function stueck(s, probe) {
  const tempo = s.tempo ?? 1, mach = baueKorrektur(s), aus = Buffer.allocUnsafe(B * H * 3);
  const brauche = (tempo >= 1 ? Math.round((s.bilder - 1) * tempo) : Math.ceil((s.bilder - 1) * tempo)) + 1;
  const ein = lies(s, s.von + 0.001, brauche);
  const zielDatei = path.join(ZIEL, probe ? `${s.id}.jpg` : `${s.id}.mp4`);
  const raus = spawn(FF, ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "rawvideo", "-pixel_format", "rgb24", "-video_size", `${B}x${H}`, "-framerate", String(FPS), "-frame_size", String(B * H * 3), "-i", "-",
    ...(probe ? ["-frames:v", "1", "-q:v", "3", "-pix_fmt", "yuvj444p", "-f", "image2", "-update", "1"] : ["-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "veryfast", "-crf", "11", "-g", "12", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]), zielDatei], { stdio: ["pipe", "ignore", "inherit"] });
  const fertig = new Promise((ok, no) => raus.on("close", (c) => (c ? no(new Error(`${s.id}: ffmpeg ${c}`)) : ok())));
  const schreib = async (q) => { mach(q, aus); if (!raus.stdin.write(Buffer.from(aus))) await new Promise((r) => raus.stdin.once("drain", r)); };
  let i = 0, k = 0, vor = null, misch = tempo < 1 ? Buffer.allocUnsafe(B * H * 3) : null;
  for await (const q of bilder(ein)) {
    // Bild i zeigt die Quelle bei i*tempo; bei Zeitlupe werden zwei Nachbarn gemischt
    while (i < s.bilder) {
      const soll = i * tempo;
      if (tempo >= 1) { if (Math.round(soll) !== k) break; await schreib(q); }
      else { if (soll > k) break; const a = 1 - (k - soll); if (!vor || a >= 0.999) await schreib(q); else { for (let z = 0; z < misch.length; z++) misch[z] = vor[z] + (q[z] - vor[z]) * a; await schreib(misch); } }
      i++;
      if (probe) { raus.stdin.end(); ein.kill(); await fertig; return i; }
    }
    vor = q; k++;
    if (i >= s.bilder) break;
  }
  while (i < s.bilder) { await schreib(vor); i++; console.log(`  ${s.id}: Aufnahme zu kurz, letztes Bild gehalten`); }
  raus.stdin.end(); await fertig; return i;
}

if (isMainThread) {
  mkdirSync(ZIEL, { recursive: true });
  const arg = process.argv.slice(2), probe = arg.includes("--probe"), ids = arg.filter((a) => !a.startsWith("--"));
  // Nur rechnen, was sich seit dem letzten Lauf geaendert hat (--alle rechnet alles neu)
  const MERK = path.join(ZIEL, "stand.json"), stand = existsSync(MERK) && !arg.includes("--alle") ? JSON.parse(readFileSync(MERK, "utf8")) : {};
  const neu = (s) => probe || ids.includes(s.id) || stand[s.id] !== JSON.stringify(s) || !existsSync(path.join(ZIEL, s.id + ".mp4"));
  const liste = STUECKE.filter((s) => (!ids.length || ids.includes(s.id)) && neu(s)).sort((a, b) => b.bilder - a.bilder);
  for (const s of liste) if (!existsSync(path.join(ROH, s.roh + ".mp4"))) throw new Error(`Aufnahme fehlt: ${s.roh}`);
  const t0 = Date.now(); let naechst = 0;
  await Promise.all([0, 1, 2, 3].map(() => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { probe } });
    const gib = () => (naechst < liste.length ? w.postMessage(liste[naechst++].id) : (w.terminate(), ok()));
    w.on("message", (m) => { console.log(m); gib(); }); w.on("error", no); gib();
  })));
  if (!probe) { for (const s of liste) stand[s.id] = JSON.stringify(s); writeFileSync(MERK, JSON.stringify(stand, null, 1)); }
  console.log(`${liste.length} Stuecke in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else {
  parentPort.on("message", async (id) => { const s = STUECKE.find((x) => x.id === id); const n = await stueck(s, workerData.probe); parentPort.postMessage(`${id}: ${n} Bilder`); });
}
