// Kleinere Fassungen der fertigen Videos zum Verschicken (Messenger, Mail):
// H.264 CRF 21 mit Obergrenze 8 Mbit/s, Ton unveraendert kopiert.
// Fuer den Upload auf YouTube/Instagram/TikTok die Master-Dateien nehmen.
//   node werkzeug/teilen.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const FFMPEG = path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
mkdirSync(path.join(WURZEL, "out", "teilen"), { recursive: true });
for (const f of ["quer", "hoch"]) {
  const von = path.join(WURZEL, "out", `sniixx-launch-${f}.mp4`);
  if (!existsSync(von)) continue;
  const nach = path.join(WURZEL, "out", "teilen", `sniixx-launch-${f}-klein.mp4`);
  execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", "-i", von, "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", nach]);
  console.log(`${nach} — ${(statSync(nach).size / 1024 / 1024).toFixed(1)} MB`);
}
