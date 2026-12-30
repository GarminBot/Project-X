// Legt die Musik (public/ton/anzeige.wav) unter die stummen Bilder der Produkt-Anzeige (ANZEIGE.md).
//   node ton/baue-ton.mjs --anzeige && node ton/anzeige-mischen.mjs LebenHoch MontagHoch …
//   node ton/baue-ton.mjs --anzeige=lea && node ton/anzeige-mischen.mjs LeaHoch      (Filme mit Person: je einer)
// Ergebnis: out/anzeige/fertig/<name>.mp4, -14 LUFS, Spitze höchstens -1.2 dBTP. ffmpeg: $FFMPEG oder aus dem PATH.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DAUER, FOLGEN, FPS, PERSON } from "../src/anzeige/daten.ts";
const P = (...x) => path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ...x);
const FF = process.env.FFMPEG ?? "ffmpeg", [folge, film] = Object.entries(FOLGEN).find(([, x]) => process.argv.includes(x.id)) ?? [];
if (film && process.argv.length > 3) throw new Error("Ein Film mit Person hat eigene Musik: allein mischen");
const L = (film ? PERSON.dauer : DAUER) / FPS, wav = P("public", "ton", film ? `anzeige-${folge}.wav` : "anzeige.wav");
const NAMEN = { LebenHoch: "sniixx-anzeige-A-leben-9x16", MontagHoch: "sniixx-anzeige-B-montag-9x16", LebenFeed: "sniixx-anzeige-A-leben-4x5", MontagFeed: "sniixx-anzeige-B-montag-4x5", LebenQuer: "sniixx-anzeige-A-leben-16x9", ...Object.fromEntries(Object.values(FOLGEN).map((x) => [x.id, x.datei])) };
const mass = (datei, filter = "") => {
  const r = spawnSync(FF, ["-hide_banner", "-nostats", "-i", datei, "-af", `${filter}ebur128=peak=true`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const e = r.slice(r.lastIndexOf("Summary:"));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(e)[1]), spitze: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(e)[1]) };
};
let g = -14 - mass(wav).lufs;
const kette = () => `volume=${g.toFixed(2)}dB,aresample=192000,alimiter=limit=0.8:attack=3:release=60:level=false,aresample=48000`;
g += -14 - mass(wav, `${kette()},`).lufs;
mkdirSync(P("out", "anzeige", "fertig"), { recursive: true });
for (const id of process.argv.slice(2)) {
  const ziel = P("out", "anzeige", "fertig", `${NAMEN[id]}.mp4`);
  execFileSync(FF, ["-y", "-v", "error", "-i", P("out", "anzeige", `${id}.mp4`), "-i", wav, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", kette(), "-c:a", "aac", "-b:a", "256k", "-t", String(L), "-movflags", "+faststart", ziel]);
  console.log(path.basename(ziel), mass(ziel));
}
