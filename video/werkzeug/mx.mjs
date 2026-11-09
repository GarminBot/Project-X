// Der erste Motocross-Reel (MX.md): vorbereiten, Standbilder, Video, Titelbild.
//
//   node werkzeug/mx.mjs --vorbereiten=<quelle.mp4>   hochrechnen nach public/mx/video-1080.mp4 (+ originalton.wav)
//   node werkzeug/mx.mjs --standbilder=0.5,3,7.2       Bilder aus dem Reel nach out/mx-standbilder/
//   node werkzeug/mx.mjs --titel                       out/sniixx-mx-reel-titel.jpg
//   node werkzeug/mx.mjs --video                       out/sniixx-mx-reel-{originalton,eigener-ton,ohne-musik}.mp4
//   node werkzeug/mx.mjs --video --nur-ton             nur den Ton neu unter out/mx-reel-stumm.mp4 legen
//   (Ton vorher: node ton/baue-ton.mjs --mx  und  node ton/baue-ton.mjs --mx --ohne-musik)
//
// Das Bild entsteht stumm (wie beim Reel, REEL.md: Remotions Tonspur lag 42.7 ms
// daneben); den Ton legt ffmpeg danach darunter.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const OUT = path.join(WURZEL, "out");
const MX = path.join(WURZEL, "public", "mx");
mkdirSync(OUT, { recursive: true });
mkdirSync(MX, { recursive: true });

// Der Chrome-Headless-Shell aus dem Playwright-Cache: unter Windows bei Fynn, sonst der der Umgebung.
const SHELLS = [
  "C:/Users/fynnz/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe",
  "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell",
];
const SHELL = SHELLS.find((s) => existsSync(s));
const FFMPEG = [
  path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"),
  "/usr/bin/ffmpeg",
  path.join(WURZEL, "node_modules", "@remotion", "compositor-linux-x64-gnu", "ffmpeg"),
].find((s) => existsSync(s));
const ff = (args) => execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });

const args = process.argv.slice(2);
const wert = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const hat = (n) => args.includes(`--${n}`);

const vorbereiten = wert("vorbereiten");
if (vorbereiten) {
  // Leicht entrauschen (die Quelle ist stark komprimiert), Lanczos auf 1080×1920,
  // sanft nachschaerfen. Ohne B-Frames und mit kurzer GOP: Remotions Compositor
  // findet sonst einzelne Bilder nicht (GLEICHE-FRAGE.md, Fallen).
  const q = path.resolve(vorbereiten);
  const info = execFileSync(FFMPEG.replace(/ffmpeg(\.exe)?$/, "ffprobe$1"), ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", q]).toString().trim();
  const [w, h] = info.split(",").map(Number);
  const s = Math.max(1080 / w, 1920 / h);
  const sw = Math.ceil((w * s) / 2) * 2;
  const sh = Math.ceil((h * s) / 2) * 2;
  const scharf = s > 1.4 ? ",unsharp=5:5:0.55:5:5:0" : "";
  const rauschen = s > 1.4 ? "hqdn3d=1.2:1.2:3:3," : "";
  ff(["-i", q, "-vf", `${rauschen}scale=${sw}:${sh}:flags=lanczos,crop=1080:1920${scharf},format=yuv420p`, "-r", "25", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-bf", "0", "-g", "15", "-an", path.join(MX, "video-1080.mp4")]);
  // In Gleitkomma: die Quelle ist bis 0 dBFS begrenzt, als 16 Bit wuerden ihre Spitzen gekappt
  ff(["-i", q, "-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_f32le", path.join(MX, "originalton.wav")]);
  console.log(`vorbereitet: ${w}×${h} → 1080×1920 (Faktor ${s.toFixed(2)}), public/mx/video-1080.mp4 und originalton.wav`);
}

if (wert("standbilder") || hat("titel") || hat("video")) {
  const t0 = Date.now();
  const serveUrl = await bundle({ entryPoint: path.join(WURZEL, "src", "index.ts"), publicDir: path.join(WURZEL, "public") });
  console.log(`gebuendelt in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const opts = { serveUrl, browserExecutable: SHELL, chromiumOptions: { gl: "angle" }, timeoutInMilliseconds: 120000 };

  if (wert("standbilder")) {
    const comp = await selectComposition({ ...opts, id: "MxReel" });
    const ordner = path.join(OUT, "mx-standbilder");
    mkdirSync(ordner, { recursive: true });
    for (const t of wert("standbilder").split(",").map(Number)) {
      const frame = Math.min(comp.durationInFrames - 1, Math.round(t * comp.fps));
      const datei = path.join(ordner, `mx-${t.toFixed(2)}s.jpg`);
      await renderStill({ ...opts, composition: comp, frame, output: datei, imageFormat: "jpeg", jpegQuality: 92 });
      console.log(datei);
    }
  }

  if (hat("titel")) {
    // Jedes Foto nur einmal (CLAUDE.md): das Foto des Titelbilds eintragen; steht es schon in einem anderen Beitrag, kein Titelbild.
    const fotoSperre = path.join(WURZEL, "..", "marketing-arbeiter", "werkzeug", "fotos.mjs");
    const titelFoto = path.join(WURZEL, "public", (await import("../src/mx/daten.ts")).TITEL.bild);
    try {
      console.log(execFileSync(process.execPath, [fotoSperre, "eintragen", titelFoto, "--beitrag=mx-reel", "--folie=titelbild"], { encoding: "utf8" }).trim());
    } catch (err) {
      console.error(`${err.stdout ?? ""}${err.stderr ?? ""}`.trim());
      process.exit(2);
    }
    const comp = await selectComposition({ ...opts, id: "MxTitel" });
    const datei = path.join(OUT, "sniixx-mx-reel-titel.jpg");
    await renderStill({ ...opts, composition: comp, frame: 0, output: datei, imageFormat: "jpeg", jpegQuality: 95 });
    console.log(`Titelbild: ${datei}`);
  }

  if (hat("video")) {
    const comp = await selectComposition({ ...opts, id: "MxReel" });
    const stumm = path.join(OUT, "mx-reel-stumm.mp4");
    let zuletzt = -1;
    const t1 = Date.now();
    if (!hat("nur-ton")) await renderMedia({
      // bt709 wie die Quelle; sonst verschob sich das Video (Rot heller und oranger, Gruen dunkler,
      // gemessen bei der Pruefung am 07.11.). PNG statt JPEG fuer genaue Farben (Remotion-Doku).
      ...opts, composition: comp, codec: "h264", outputLocation: stumm, crf: 17, muted: true, pixelFormat: "yuv420p",
      colorSpace: "bt709", imageFormat: "png", concurrency: Math.min(6, (await import("node:os")).cpus().length), x264Preset: "slow",
      onProgress: ({ progress }) => {
        const p = Math.floor(progress * 10);
        if (p !== zuletzt) { zuletzt = p; process.stdout.write(`MxReel ${p * 10}% (${((Date.now() - t1) / 1000).toFixed(0)} s)\n`); }
      },
    });
    // Drei Fassungen, derselbe Schnitt. AAC 320 kbit/s, Ton so lang wie das Bild.
    const fassungen = [
      ["originalton", path.join(MX, "originalton.wav")],
      ["eigener-ton", path.join(WURZEL, "public", "ton", "mx-phonk.wav")],
      ["ohne-musik", path.join(WURZEL, "public", "ton", "mx-klaenge.wav")],
    ];
    for (const [name, ton] of fassungen) {
      const ziel = path.join(OUT, `sniixx-mx-reel-${name}.mp4`);
      if (ton && !existsSync(ton)) { console.log(`uebersprungen: ${name} (${path.relative(WURZEL, ton)} fehlt)`); continue; }
      const eingang = ton ? ["-i", ton] : ["-f", "lavfi", "-t", String(comp.durationInFrames / comp.fps), "-i", "anullsrc=r=48000:cl=stereo"];
      // Der Originalton bricht bei 29.81 s mitten in der Phrase hart ab und ist bis 0 dBFS
      // begrenzt: 2 dB leiser und ab dem letzten Takt kurz ausblenden (MX.md).
      // Kurz einblenden (sonst knackt es bei jeder Schleife) und auf -1 dBTP begrenzen.
      // latency=1: der Limiter gleicht seinen Vorlauf (5 ms) aus, sonst laege der Ton daneben.
      // Die Musik setzt bei 0.04 s ein: dort einblenden.
      const filter = name === "originalton" ? ["-af", "volume=-2dB,afade=t=in:st=0.035:d=0.008,afade=t=out:st=28.95:d=0.8,alimiter=limit=0.84:level=false:latency=1"] : [];
      ff(["-i", stumm, ...eingang, ...filter, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-t", String(comp.durationInFrames / comp.fps), "-movflags", "+faststart", ziel]);
      console.log(`${name}: ${ziel} — ${(statSync(ziel).size / 1024 / 1024).toFixed(1)} MB`);
    }
  }
}
