// Die Fassung fuer die Website (sniixx.com, components/Film.tsx): aus den
// Master-Dateien (CRF 16, ~100 MB) neu kodiert, H.264 High 4.1 + AAC 128 kbit/s,
// moov vorn (+faststart), damit der Browser abspielt, bevor alles geladen ist.
//   node werkzeug/netzfassung.mjs <quer|hoch> <fassung> [--crf=24] [--breite=1080]
// Schreibt out/netz/sniixx-film-<format>-<fassung>.mp4 und das Titelbild
// out/netz/sniixx-film-<format>-<fassung>.webp (Bild bei --titel=<sekunden>).
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const FFMPEG = path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const sharp = createRequire(import.meta.url)("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const args = process.argv.slice(2);
const [format, fassung] = args.filter((a) => !a.startsWith("--"));
const opt = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.split("=")[1] ?? d;
if (!["quer", "hoch"].includes(format) || !fassung) throw new Error("Aufruf: netzfassung.mjs <quer|hoch> <fassung>");
const quelle = path.join(WURZEL, "out", `sniixx-launch-${format}.mp4`);
const ziel = path.join(WURZEL, "out", "netz", `sniixx-film-${format}-${fassung}.mp4`);
const crf = opt("crf", "24");
const breite = opt("breite", format === "quer" ? "1920" : "1080");
// Farben: die Master kommen aus Remotion als yuvj420p im VOLLEN Bereich mit BT.601-Matrix und
// ohne Primaries. Chrome und Edge lesen das als BT.709 im begrenzten Bereich — Signalrot wurde
// dort #F93311, Russ wurde Schwarz (gemessen in Edge, 18.10.2026). Deshalb hier in den begrenzten
// Bereich mit BT.709 umrechnen UND alle vier Farbangaben setzen; nur taggen genuegt nicht.
const skala = `scale=${breite}:-2:flags=lanczos:in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709`;
execFileSync(FFMPEG, [
  "-y", "-hide_banner", "-loglevel", "error", "-i", quelle,
  "-vf", skala, "-c:v", "libx264", "-preset", "slow", "-crf", crf,
  "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p",
  // Die Angaben muessen in den Datenstrom (VUI), daher x264-params: die -color_*-Schalter allein
  // setzten Primaries und Transfer nicht (ffprobe: unknown). Nachgemessen in Edge: Signalrot
  // [214,42,29] statt [249,51,17].
  "-x264-params", "colorprim=bt709:transfer=bt709:colormatrix=bt709:range=tv",
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-maxrate", "8M", "-bufsize", "16M",
  "-c:a", "libfdk_aac", "-b:a", "128k", "-movflags", "+faststart", ziel,
]);
console.log(`${path.basename(ziel)}: ${(statSync(ziel).size / 1024 / 1024).toFixed(1)} MB (CRF ${crf}, Breite ${breite})`);
const titel = opt("titel", null);
if (titel !== null) {
  const jpg = ziel.replace(/\.mp4$/, ".titel.jpg");
  execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", "-ss", titel, "-i", quelle, "-frames:v", "1", "-q:v", "2", jpg]);
  const webp = ziel.replace(/\.mp4$/, ".webp");
  await sharp(jpg).resize(format === "quer" ? 1600 : 900).webp({ quality: 74 }).toFile(webp);
  console.log(`${path.basename(webp)}: ${(statSync(webp).size / 1024).toFixed(0)} KB (Bild bei ${titel} s)`);
}
