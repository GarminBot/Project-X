// Durchsicht eines fertigen Videos ohne Abspielen: zwei Bilder je Sekunde aus
// dem MP4, als Boegen zu je 16 Sekunden mit Zeitstempel. So wird geprueft,
// was wirklich im Video steht, nicht was die Standbilder versprechen.
//   node werkzeug/durchsicht.mjs out/sniixx-launch-quer.mp4 [bilder-je-sekunde]
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require("C:/Users/fynnz/dev/aicoach/launchvideo/web/node_modules/sharp");
const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const FFMPEG = path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe");
const video = path.resolve(process.argv[2]);
const jeSek = Number(process.argv[3] ?? 2);
const name = path.basename(video, ".mp4");
const ORDNER = path.join(WURZEL, "out", "durchsicht", name);
rmSync(ORDNER, { recursive: true, force: true });
mkdirSync(ORDNER, { recursive: true });
const hoch = /hoch|reel/.test(name);
const breite = hoch ? 270 : 480;
// Je Zeitpunkt ein exakter Sprung (-ss vor -i): "-r 2" als Ausgaberate zog die
// Bilder mit rund 0.6 s Versatz — der Einschlag bei 10.0 s stand dann bei 10.6 s.
const { execFileSync: ex } = await import("node:child_process");
const dauer = Number(ex(path.join(path.dirname(FFMPEG), "ffprobe.exe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]).toString().trim());
for (let i = 0; i < Math.floor(dauer * jeSek); i++) {
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-ss", (i / jeSek + 0.001).toFixed(3), "-i", video, "-frames:v", "1", "-vf", `scale=${breite}:-2`, "-q:v", "3", path.join(ORDNER, `b${String(i + 1).padStart(4, "0")}.jpg`)]);
}
const bilder = readdirSync(ORDNER).filter((f) => f.startsWith("b")).sort();
const proBogen = 16 * jeSek;
const spalten = hoch ? 8 : 4;
for (let bo = 0; bo * proBogen < bilder.length; bo++) {
  const teil = bilder.slice(bo * proBogen, (bo + 1) * proBogen);
  const m = await sharp(path.join(ORDNER, teil[0])).metadata();
  const w = m.width, h = m.height, rand = 22;
  const zeilen = Math.ceil(teil.length / spalten);
  const kacheln = [];
  for (let i = 0; i < teil.length; i++) {
    const idx = bo * proBogen + i;
    const sek = idx / jeSek;
    const x = (i % spalten) * (w + 6), y = Math.floor(i / spalten) * (h + rand + 6);
    kacheln.push({ input: path.join(ORDNER, teil[i]), left: x, top: y + rand });
    const txt = `${Math.floor(sek / 60)}:${(sek % 60).toFixed(1).padStart(4, "0")}  ·  Bild ${Math.round(sek * 30)}`;
    kacheln.push({ input: Buffer.from(`<svg width="${w}" height="${rand}"><rect width="100%" height="100%" fill="#222"/><text x="6" y="16" font-family="Arial" font-size="14" fill="#ddd">${txt}</text></svg>`), left: x, top: y });
  }
  const aus = path.join(WURZEL, "out", "durchsicht", `${name}-${String(bo + 1).padStart(2, "0")}.jpg`);
  await sharp({ create: { width: spalten * (w + 6), height: zeilen * (h + rand + 6), channels: 3, background: "#555" } }).composite(kacheln).jpeg({ quality: 82 }).toFile(aus);
  console.log(aus);
}
