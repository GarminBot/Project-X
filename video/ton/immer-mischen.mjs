// Mischt den Ton der Anzeige «Irgendwas ist immer» (IMMER.md) und legt ihn unter das stumme Bild:
// eigene Musik (public/ton/immer-<f>.wav), die Originalgeräusche der Filmszenen und die Stimme.
//   node ton/baue-ton.mjs --immer=a && node ton/immer-mischen.mjs a
// Ergebnis: out/immer/sniixx-immer-<fassung>.mp4 und …-ohne-stimme.mp4 (-14 LUFS, Spitze höchstens -1.5 dBTP)
// Die Szenen laufen 1.25-mal so schnell (24er-Material Bild für Bild auf 30 fps), der Ton zieht mit.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { T, FPS, DAUER } from "../src/immer/daten.ts";

const WURZEL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const P = (...x) => path.join(WURZEL, ...x);
const f = process.argv[2];
if (f !== "a" && f !== "b") throw new Error("Fassung a oder b angeben");
const s = (bild) => bild / FPS;
const LAENGE = s(DAUER);
mkdirSync(P("out", "immer"), { recursive: true });

/** Geräusche: Datei, ab Quellbild (24 fps), Zeit im Film, Dauer im Film, Pegel in dB, rückwärts */
const krete = ["krete.m4a", 0, s(T.krete), s(T.schluss - T.krete), -10];
const zurueck = ["baelle.m4a", 30, s(T.antwort), 2.9, -15, true];
const GERAEUSCH = {
  a: [["baelle.m4a", 46, 0, 2.5, -5], ["bett.m4a", 16, 2.5, 1, -5], ["bett.m4a", 60, 3.5, 1, -5], zurueck, krete],
  b: [["bett.m4a", 0, 0, 2.5, -5], ["bett.m4a", 76, 2.5, 1, -5], ["baelle.m4a", 90, 3.5, 1, -5], zurueck, krete],
}[f];
/** Stimme: Datei, von, bis (Quelle), Zeit im Film */
const EN = [["stimme-a.mp3", 11.12, 12.78, 10.05], ["stimme-a.mp3", 13.03, 13.92, 11.62], ["stimme-a.mp3", 14.71, 17.02, 12.72]];
const STIMME = {
  a: [["stimme-a.mp3", 0, 1.28, 0.1], ["stimme-a.mp3", 1.82, 2.84, 1.36], ["stimme-a.mp3", 3.8, 5.17, 2.72], ["stimme-a.mp3", 5.79, 7.12, 4.6], ["stimme-a.mp3", 7.94, 8.89, 7.42], ["stimme-a.mp3", 9.21, 10.4, 8.4], ...EN],
  b: [["stimme-b.mp3", 0, 1.43, 0.1], ["stimme-b.mp3", 2.31, 3.29, 1.5], ["stimme-a.mp3", 3.8, 5.17, 2.72], ["stimme-b.mp3", 4.01, 5.21, 4.6], ["stimme-b.mp3", 5.85, 6.94, 7.6], ...EN],
}[f];
const TEMPO = 1.08;

function bauen(mitStimme) {
  const ein = ["-i", P("public", "ton", `immer-${f}.wav`)];
  const k = [`[0:a]aresample=48000,volume=0dB[musik]`];
  let n = 1;
  const g = [];
  for (const [datei, ab, zeit, dauer, db, rueck] of GERAEUSCH) {
    ein.push("-ss", String(ab / 24), "-t", String(dauer * 1.25), "-i", P("public", "immer", datei));
    k.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,atempo=1.25${rueck ? ",areverse" : ""},afade=t=in:d=0.02,afade=t=out:st=${dauer - 0.06}:d=0.06,volume=${db - (mitStimme && zeit < s(T.stopp) ? 4 : 0)}dB,adelay=${Math.round(zeit * 1000)}:all=1[g${n}]`);
    g.push(`[g${n}]`); n++;
  }
  k.push(`${g.join("")}amix=inputs=${g.length}:normalize=0:duration=longest[ger]`);
  if (mitStimme) {
    const v = [];
    for (const [datei, von, bis, zeit] of STIMME) {
      const d = (bis - von) / TEMPO;
      ein.push("-ss", String(von), "-t", String(bis - von), "-i", P("public", "immer", datei));
      k.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,atempo=${TEMPO},afade=t=in:d=0.012,afade=t=out:st=${(d - 0.04).toFixed(3)}:d=0.04,adelay=${Math.round(zeit * 1000)}:all=1[v${n}]`);
      v.push(`[v${n}]`); n++;
    }
    k.push(`${v.join("")}amix=inputs=${v.length}:normalize=0:duration=longest,highpass=f=90,equalizer=f=3200:t=q:w=1.1:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=7dB,pan=stereo|c0=c0|c1=c0,apad=whole_dur=${LAENGE}[st]`);
    // Unter der Stimme weicht das Bett um 10 dB: 80 ms vor jedem Satz, 200 ms danach zurück.
    // adelay immer mit all=1: ohne das verzögert ffmpeg nur links, rechts liegen alle Sätze übereinander bei 0 s.
    const rampe = STIMME.map(([, von, bis, zeit]) => `clip(min((t-${(zeit - 0.08).toFixed(3)})/0.08,(${(zeit + (bis - von) / TEMPO + 0.2).toFixed(3)}-t)/0.2),0,1)`).reduce((x, y) => `max(${x},${y})`);
    k.push(`[musik][ger]amix=inputs=2:normalize=0,apad=whole_dur=${LAENGE},asetnsamples=n=64,volume='1-0.684*${rampe}':eval=frame[bettd]`);
    k.push(`[bettd][st]amix=inputs=2:normalize=0,atrim=0:${LAENGE}[summe]`);
  } else k.push(`[musik][ger]amix=inputs=2:normalize=0,apad=whole_dur=${LAENGE},atrim=0:${LAENGE}[summe]`);
  const roh = P("out", "immer", `roh-${f}${mitStimme ? "" : "-ohne"}.wav`);
  execFileSync("ffmpeg", ["-y", "-v", "error", ...ein, "-filter_complex", k.join(";"), "-map", "[summe]", "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", roh]);
  return roh;
}
function mass(datei, filter = "") {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", datei, "-af", `${filter}ebur128=peak=true`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const e = r.slice(r.lastIndexOf("Summary:"));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(e)[1]), spitze: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(e)[1]) };
}
const bild = P("out", "immer", f === "a" ? "ImmerTurnier.mp4" : "ImmerNacht.mp4");
for (const mit of [true, false]) {
  const roh = bauen(mit);
  // Zwei Runden: der Begrenzer nimmt etwas Lautheit weg, die zweite Runde gleicht das aus
  let g = -14 - mass(roh).lufs;
  const kette = () => `volume=${g.toFixed(2)}dB,aresample=192000,alimiter=limit=0.79:attack=3:release=60:level=false,aresample=48000`;
  g += -14 - mass(roh, `${kette()},`).lufs;
  const ziel = P("out", "immer", `sniixx-immer-${f === "a" ? "turnier" : "nacht"}${mit ? "" : "-ohne-stimme"}.mp4`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", bild, "-i", roh, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", kette(), "-c:a", "aac", "-b:a", "256k", "-t", String(LAENGE), "-movflags", "+faststart", ziel]);
  const m = mass(ziel);
  console.log(`${path.basename(ziel)}: ${m.lufs} LUFS, Spitze ${m.spitze} dBTP, Verstärkung ${g.toFixed(1)} dB`);
}
