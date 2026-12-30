// Misst den fertigen Film: Länge, Bewegung ab Bild 0, Stillstand, schwarze Bilder, Lautheit.
//   node anzeige/pruefe-film.mjs <film.mp4> …      ffmpeg: $FFMPEG oder aus dem PATH. Exit 1 bei einem Befund.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { DAUER, FOLGEN, PERSON } from "../src/anzeige/daten.ts";
const FF = process.env.FFMPEG ?? "ffmpeg", B = 90, H = 90, N = B * H;
let schlecht = 0;
for (const datei of process.argv.slice(2)) {
  const soll = Object.values(FOLGEN).some((x) => path.basename(datei).startsWith(x.datei)) ? PERSON.dauer : DAUER;
  const roh = spawnSync(FF, ["-v", "error", "-i", datei, "-vf", `scale=${B}:${H}:flags=area,format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 }).stdout;
  const n = Math.floor(roh.length / N);
  const diff = (a, b) => { let s = 0; for (let i = 0; i < N; i++) s += Math.abs(roh[a * N + i] - roh[b * N + i]); return s / N; };
  const hell = (a) => { let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, roh[a * N + i]); return m; };
  const still = []; for (let i = 0; i + 30 < n; i++) if (diff(i, i + 30) < 0.12) still.push(i);
  const schwarz = []; for (let i = 0; i < n; i++) if (hell(i) < 60) schwarz.push(i);
  const e = spawnSync(FF, ["-hide_banner", "-nostats", "-i", datei, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const z = e.slice(e.lastIndexOf("Summary:")), lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(z)?.[1]), spitze = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(z)?.[1]);
  const masse = /Video:.*?(\d{3,4}x\d{3,4}).*?([\d.]+) fps/.exec(e);
  const befund = [n !== soll && `${n} statt ${soll} Bilder`, diff(0, 1) < 0.05 && "Bild 0 steht", still.length && `steht ab Bild ${still[0]} (${still.length}x)`, schwarz.length && `schwarz ${schwarz[0]}`, !(Math.abs(lufs + 14) <= 0.6) && `${lufs} LUFS`, !(spitze <= -1) && `Spitze ${spitze}`].filter(Boolean);
  if (befund.length) schlecht++;
  console.log(path.basename(datei), masse?.[1], masse?.[2], "fps", `Bild 0→1 ${diff(0, 1).toFixed(2)}`, `${lufs} LUFS`, `${spitze} dBTP`, befund.length ? "BEFUND: " + befund.join(", ") : "in Ordnung");
}
process.exitCode = schlecht ? 1 : 0;
