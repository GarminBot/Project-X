// Legt eine gesprochene Lesung und die Musik (public/ton/anzeige.wav) unter die stummen Bilder der Produkt-Anzeige (ANZEIGE.md).
//   node ton/anzeige-stimme.mjs <Id, z. B. LebenHoch> <Lesung.mp3> <Schnitte.json> <Ziel.mp4>
// Schnitte.json: [[von, bis, Zeit im Film], …] in Sekunden, ein Eintrag je Satz. -14 LUFS, Spitze höchstens -1 dBTP. ffmpeg: $FFMPEG oder aus dem PATH.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DAUER, FPS } from "../src/anzeige/daten.ts";
const P = (...x) => path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ...x);
const FF = process.env.FFMPEG ?? "ffmpeg", L = DAUER / FPS;
const [id, lesung, schnitte, ziel] = process.argv.slice(2);
const SAETZE = JSON.parse(readFileSync(schnitte, "utf8"));
for (const [i, [von, bis, zeit]] of SAETZE.entries()) {
  const ende = zeit + bis - von, naechster = SAETZE[i + 1]?.[2] ?? L;
  if (ende > naechster) throw new Error(`Satz ${i + 1} endet bei ${ende.toFixed(2)} s, der nächste beginnt bei ${naechster} s`);
}
const mass = (datei, filter = "") => {
  const r = spawnSync(FF, ["-hide_banner", "-nostats", "-i", datei, "-af", `${filter}ebur128=peak=true`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const e = r.slice(r.lastIndexOf("Summary:"));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(e)[1]), spitze: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(e)[1]) };
};
const ORDNER = P("out", "anzeige", "stimme"), name = path.basename(ziel, ".mp4");
mkdirSync(ORDNER, { recursive: true });
// 1. Die Stimme allein: Sätze an ihre Zeit, Tiefen weg, etwas Klarheit, verdichtet, auf festen Pegel.
const ein = [], k = [];
SAETZE.forEach(([von, bis, zeit], i) => {
  const d = bis - von;
  ein.push("-ss", String(von), "-t", String(d), "-i", lesung);
  k.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,afade=t=in:d=0.012,afade=t=out:st=${(d - 0.05).toFixed(3)}:d=0.05,adelay=${Math.round(zeit * 1000)}:all=1[v${i}]`);
});
k.push(`${SAETZE.map((_, i) => `[v${i}]`).join("")}amix=inputs=${SAETZE.length}:normalize=0:duration=longest,highpass=f=90,equalizer=f=3200:t=q:w=1.1:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=2,apad=whole_dur=${L},atrim=0:${L},pan=stereo|c0=c0|c1=c0[st]`);
const stimme = path.join(ORDNER, `${name}-stimme.wav`);
execFileSync(FF, ["-y", "-v", "error", ...ein, "-filter_complex", k.join(";"), "-map", "[st]", "-c:a", "pcm_f32le", stimme]);
const hebe = -15 - mass(stimme).lufs;
// 2. Unter jedem Satz weicht die Musik um 9 dB: 80 ms davor, 250 ms danach zurück.
const rampe = SAETZE.map(([von, bis, zeit]) => `clip(min((t-${(zeit - 0.08).toFixed(3)})/0.08,(${(zeit + bis - von + 0.25).toFixed(3)}-t)/0.25),0,1)`).reduce((x, y) => `max(${x},${y})`);
const roh = path.join(ORDNER, `${name}-roh.wav`), musik = P("public", "ton", "anzeige.wav"), vor = -16 - mass(musik).lufs;
execFileSync(FF, ["-y", "-v", "error", "-i", musik, "-i", stimme, "-filter_complex", `[0:a]aresample=48000,volume=${vor.toFixed(2)}dB,asetnsamples=n=64,volume='1-0.645*${rampe}':eval=frame[m];[1:a]volume=${hebe.toFixed(2)}dB[s];[m][s]amix=inputs=2:normalize=0,atrim=0:${L}[a]`, "-map", "[a]", "-c:a", "pcm_f32le", roh]);
let g = -14 - mass(roh).lufs;
const kette = () => `volume=${g.toFixed(2)}dB,aresample=192000,alimiter=limit=0.8:attack=3:release=60:level=false,aresample=48000`;
g += -14 - mass(roh, `${kette()},`).lufs;
execFileSync(FF, ["-y", "-v", "error", "-i", P("out", "anzeige", `${id}.mp4`), "-i", roh, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", kette(), "-c:a", "aac", "-b:a", "256k", "-t", String(L), "-movflags", "+faststart", ziel]);
console.log(path.basename(ziel), mass(ziel));
