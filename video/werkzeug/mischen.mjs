// Legt einen neuen Ton unter ein fertiges Video, ohne es neu zu rendern:
// Bildspur kopiert, Ton aus public/ton/ton.wav als AAC 320 kbit/s (libfdk).
//   node werkzeug/mischen.mjs out/sniixx-launch-quer.mp4 [ziel.mp4]
//   node werkzeug/mischen.mjs out/sniixx-reel.mp4 --ton=public/ton/reel.wav
import { execFileSync } from "node:child_process";
import { renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const FFMPEG = path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const args = process.argv.slice(2);
const ton = args.find((a) => a.startsWith("--ton="))?.slice(6);
const [quelle, ausgabe] = args.filter((a) => !a.startsWith("--"));
const video = path.resolve(quelle);
const ziel = ausgabe ? path.resolve(ausgabe) : video;
const zwischen = ziel.replace(/\.mp4$/, ".misch.mp4");
execFileSync(FFMPEG, [
  "-y", "-hide_banner", "-loglevel", "error",
  "-i", video, "-i", ton ? path.resolve(ton) : path.join(WURZEL, "public", "ton", "ton.wav"),
  "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "libfdk_aac", "-b:a", "320k", "-shortest",
  "-movflags", "+faststart", zwischen,
]);
renameSync(zwischen, ziel);
console.log(`gemischt: ${ziel}`);
