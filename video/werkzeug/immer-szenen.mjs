// Bereitet die drei Higgsfield-Szenen der Anzeige «Irgendwas ist immer» (IMMER.md) für Remotion auf.
//   node werkzeug/immer-szenen.mjs <Ordner mit baelle.mp4, bett.mp4, krete.mp4> [Zielordner]
// Aus 720×1280 mit 24 Bildern wird 1080×1920 mit 30: jedes Bild bleibt, die Szene läuft 1.25-mal so schnell.
// Jedes Bild ist ein Schlüsselbild (-g 1), damit Remotion auf jedes Bild springen kann.
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const los = (...a) => promisify(execFile)("ffmpeg", ["-y", "-v", "error", ...a.flat()]);
const quelle = process.argv[2];
if (!quelle) throw new Error("Ordner mit baelle.mp4, bett.mp4 und krete.mp4 angeben");
const ZIEL = process.argv[3] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "immer");
mkdirSync(ZIEL, { recursive: true });
const film = (cas) => `scale=1080:1920:flags=lanczos,cas=${cas},setpts=N/30/TB,fps=30,format=yuv420p`;
const X264 = ["-an", "-c:v", "libx264", "-preset", "fast", "-crf", "15", "-g", "1", "-bf", "0", "-movflags", "+faststart"];
// Im Kies der Ball-Szene liegt ein feines Schraffurmuster des Modells: bis Bild 72 leicht weichzeichnen, danach decken es die Bälle
const kies = "[0:v]split[a][b];[b]crop=720:460:0:820,gblur=sigma=1.0:enable='lt(n,72)'[c];[a][c]overlay=0:820,";

await Promise.all([
  los("-i", path.join(quelle, "baelle.mp4"), "-filter_complex", kies + film(0.35), X264, path.join(ZIEL, "baelle.mp4"))
    .then(() => los("-i", path.join(ZIEL, "baelle.mp4"), "-vf", "reverse", X264, path.join(ZIEL, "baelle-zurueck.mp4"))),
  ...["bett", "krete"].map((n) => los("-i", path.join(quelle, `${n}.mp4`), "-vf", film(0.45), X264, path.join(ZIEL, `${n}.mp4`))),
  ...["baelle", "bett", "krete"].map((n) => los("-i", path.join(quelle, `${n}.mp4`), "-vn", "-c", "copy", path.join(ZIEL, `${n}.m4a`))),
]);
console.log(`fertig: ${ZIEL}`);
