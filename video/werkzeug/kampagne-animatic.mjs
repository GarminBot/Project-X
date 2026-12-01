// Ein Animatic zu einem Drehbuch der Kampagne (KAMPAGNE.md): pro Einstellung eine
// Karte, genau so lange wie im Drehbuch, darunter der eigene Track. Zum Anhören
// und Mitzählen vor dem Drehen, und um zu sehen, ob die Schnitte auf der Musik sitzen.
//
//   node ton/baue-ton.mjs --kampagne=KINO-LA-1        (zuerst der Track)
//   node werkzeug/kampagne-animatic.mjs KINO-LA-1      -> out/kampagne/kino-la-1-animatic.mp4
import { createRequire } from "node:module";
import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = (() => {
  try {
    return require("C:/Users/fynnz/.claude/skills/playwright-skill/node_modules/playwright");
  } catch {
    return createRequire(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "noop.js"))("playwright");
  }
})();

const HIER = path.dirname(fileURLToPath(import.meta.url));
const VIDEO = path.join(HIER, "..");
const id = process.argv[2];
if (!id) { console.error("Aufruf: node werkzeug/kampagne-animatic.mjs <VIDEO-ID>"); process.exit(2); }
const K = await import(pathToFileURL(path.join(VIDEO, "kampagne/index.mjs")).href);
const v = K.VIDEOS.find((x) => x.id === id);
if (!v?.takt) throw new Error(`${id}: kein Video mit Feld «takt» (zuerst der Track)`);
const ton = path.join(VIDEO, "public/ton", v.takt.ton);
if (!fs.existsSync(ton)) throw new Error(`${ton} fehlt: zuerst node ton/baue-ton.mjs --kampagne=${id}`);

const ziel = path.join(VIDEO, "out/kampagne");
const bilder = path.join(ziel, `animatic-${id.toLowerCase()}`);
fs.mkdirSync(bilder, { recursive: true });

const b64 = (datei) => fs.readFileSync(path.join(VIDEO, datei)).toString("base64");
const SCHRIFT = `@font-face{font-family:S;src:url(data:font/woff2;base64,${b64("public/fonts/schibsted.woff2")}) format("woff2");font-weight:400 900}`;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const zitate = (s) => [...String(s ?? "").matchAll(/«([^»]+)»/g)].map((m) => m[1]);
const satz = v.satz?.[0]?.text;
const gesamt = Number(v.shots[v.shots.length - 1][1]);

// Zeichen und Wortmarke aus den Bausteinen (dieselben Pfade wie die Website)
const zq = fs.readFileSync(path.join(VIDEO, "src/bausteine/Zeichen.tsx"), "utf8");
const wq = fs.readFileSync(path.join(VIDEO, "src/bausteine/Wortmarke.tsx"), "utf8");
const pfade = (n) => [...new RegExp(`export const ${n} = \\[([^\\]]+)\\]`).exec(zq)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const wort = (n) => new RegExp(`const ${n} =\\s*"([^"]+)"`).exec(wq)[1];
const ZEICHEN = `<svg viewBox="18 14 64 70" class="z">${[...pfade("STRICHE"), ...pfade("PUNKTE")].map((d) => `<path d="${d}"/>`).join("")}</svg>`;
const WORTMARKE = `<svg viewBox="50 -1951 5974.1 1981" class="w"><path d="${wort("SN")}"/><path fill-rule="evenodd" d="${wort("II")}"/><path transform="translate(187.5 0)" d="${wort("XX")}"/></svg>`;

function karte(s, i) {
  const von = Number(s[0]), bis = Number(s[1]);
  const leiste = v.shots.map((x, j) => `<i style="flex-grow:${(Number(x[1]) - Number(x[0])).toFixed(2)}" class="${j === i ? "jetzt" : j < i ? "vorbei" : ""}"></i>`).join("");
  if (/^Endkarte/.test(s[2])) {
    return `<div class="ende">${ZEICHEN}${WORTMARKE}<p>14 Tage kostenlos testen</p><div class="leiste">${leiste}</div></div>`;
  }
  const imBild = [];
  if (von < 3) imBild.push("Absender oben links");
  if (/ersetzt den Satz/.test(s[6]) && satz) {
    const schrift = zitate(s[6]).map((z) => `«${z}»`).join(" ");
    // Beginnt der Shot erst mit dem Schriftzug, steht der Satz in ihm gar nicht mehr
    imBild.push(von < v.takt.schriftzug - 1e-6 ? `Satz «${satz}» bis ${v.takt.schriftzug.toFixed(2)} s, dann ${schrift}` : `${schrift} (statt des Satzes)`);
  } else {
    for (const z of zitate(s[6])) imBild.push(`«${z}»`);
    const ab = /ab ([\d.]+) s Satz/.exec(s[6]);
    if (ab && satz) imBild.push(`Satz ab ${ab[1]} s: «${satz}»`);
    else if (/Satz \(|Satz steht/.test(s[6]) && satz) imBild.push(`Satz: «${satz}»`);
  }
  return `<div class="karte${/^Ziel/.test(s[2]) ? " hell" : ""}">
<p class="kopf"><span>${esc(v.id)} · ${esc(v.titel)}</span><span>Shot ${i + 1} / ${v.shots.length}</span></p>
<p class="zeit">${von.toFixed(2)} – ${bis.toFixed(2)} s</p>
<h1>${esc(s[2])}</h1>
<p class="kamera">${esc(s[3])}</p>
<p class="was">${esc(s[4])}</p>
<p class="ton"><b>Ton</b> ${esc(s[5])}</p>
${imBild.length ? `<p class="bild"><b>Im Bild</b> ${imBild.map(esc).join(" · ")}</p>` : ""}
<div class="leiste">${leiste}</div>
</div>`;
}

const CSS = `${SCHRIFT}
*{box-sizing:border-box;margin:0}
html,body{width:540px;height:960px;background:#1a0f0e;color:#f7efee;font-family:S,system-ui,sans-serif}
.karte{position:relative;height:960px;padding:56px 40px 0;display:flex;flex-direction:column;gap:18px}
.kopf{display:flex;justify-content:space-between;font-size:15px;font-weight:600;color:#bba9a6}
.zeit{font-size:44px;font-weight:800;letter-spacing:-0.02em;color:#ff5a4f;font-variant-numeric:tabular-nums;margin-top:10px}
h1{font-size:34px;line-height:1.08;font-weight:800;letter-spacing:-0.02em}
.kamera{font-size:19px;line-height:1.35;color:#bba9a6}
.was{font-size:23px;line-height:1.35;font-weight:500}
.ton,.bild{font-size:18px;line-height:1.35;color:#e2d4d2}
.ton b,.bild b{display:inline-block;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#bba9a6;margin-right:8px}
.bild{border-left:3px solid #ff5a4f;padding-left:12px}
.leiste{position:absolute;left:40px;right:40px;bottom:64px;display:flex;gap:3px;height:14px}
.leiste i{flex-basis:0;border-radius:3px;background:#3a2a28}
.leiste i.vorbei{background:#6b5552}
.leiste i.jetzt{background:#ff5a4f}
.karte.hell{background:#faf7f6;color:#1c1414}
.karte.hell .kopf,.karte.hell .kamera,.karte.hell .ton b,.karte.hell .bild b{color:#62585a}
.karte.hell .ton,.karte.hell .bild{color:#3b3132}
.karte.hell .zeit{color:#d92b20}
.karte.hell .leiste i{background:#e8dedc}
.karte.hell .leiste i.vorbei{background:#b0a2a0}
.karte.hell .leiste i.jetzt{background:#d92b20}
.ende{position:relative;height:960px;background:#d92b20;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px}
.ende .z{width:120px;height:131px;fill:#fff}
.ende .w{width:260px;height:auto;fill:#fff}
.ende p{font-size:22px;font-weight:600}
.ende .leiste i{background:rgba(255,255,255,.35)}
.ende .leiste i.vorbei{background:rgba(255,255,255,.6)}
.ende .leiste i.jetzt{background:#fff}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
const liste = [];
for (const [i, s] of v.shots.entries()) {
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${karte(s, i)}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const datei = path.join(bilder, `${String(i + 1).padStart(2, "0")}.png`);
  await page.screenshot({ path: datei });
  liste.push({ datei, dauer: Number(s[1]) - Number(s[0]) });
}
await browser.close();

const konkat = path.join(bilder, "liste.txt");
fs.writeFileSync(konkat, liste.map((x) => `file '${x.datei}'\nduration ${x.dauer.toFixed(2)}`).join("\n") + `\nfile '${liste[liste.length - 1].datei}'\n`);
const aus = path.join(ziel, `${id.toLowerCase()}-animatic.mp4`);
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", konkat, "-i", ton,
  "-vf", "fps=25,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "192k",
  "-t", gesamt.toFixed(2), "-movflags", "+faststart", aus]);
console.log(`geschrieben: ${path.relative(process.cwd(), aus)} (${(fs.statSync(aus).size / 1e6).toFixed(1)} MB, ${gesamt} s)`);
