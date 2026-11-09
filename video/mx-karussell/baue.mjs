// Das Karussell des ersten Motocross-Posts (MX.md): Folien aus folien.json im
// Vollbild-Stil (marketing-arbeiter/design/signalrot.css), gerendert und
// geprueft mit marketing-arbeiter/werkzeug/render.mjs, dann als JPEG
// (Instagram nimmt nur JPEG).
//
//   node mx-karussell/baue.mjs            alle Folien nach out/mx-karussell/
//   node mx-karussell/baue.mjs 3          nur Folie 3
//
// Die Fotos liegen unter public/mx/ (nicht versioniert, MX.md sagt woher).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.join(HIER, "..");
const REPO = path.join(WURZEL, "..");
const OUT = path.join(WURZEL, "out", "mx-karussell");
mkdirSync(OUT, { recursive: true });
const CSS = pathToFileURL(path.join(REPO, "marketing-arbeiter", "design", "signalrot.css")).href;
const RENDER = path.join(REPO, "marketing-arbeiter", "werkzeug", "render.mjs");
const FFMPEG = ["/usr/bin/ffmpeg", path.join(WURZEL, "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"), path.join(WURZEL, "node_modules", "@remotion", "compositor-linux-x64-gnu", "ffmpeg")].find((s) => existsSync(s));

// Die Wortmarke: dieselben Pfade wie die Vorlagen (design/beispiele/vollbild-foto.html).
const vorlage = readFileSync(path.join(REPO, "marketing-arbeiter", "design", "beispiele", "vollbild-foto.html"), "utf8");
const WORTMARKE = vorlage.match(/<svg class="wortmarke"[\s\S]*?<\/svg>/)[0];
const PFEIL = '<span class="pfeil"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg></span>';

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** `*rot*` → Hellrot, `|` → Zeilenumbruch (wie im Reel). */
const satz = (s) => esc(s).replace(/\*([^*]+)\*/g, '<span class="akzent">$1</span>').replace(/\|/g, "<br />");

const EXTRA = `
  .zahl-riesig { font-size: var(--zahl, 250px); font-weight: 800; line-height: 0.86; letter-spacing: -0.03em; color: var(--hellrot); white-space: nowrap; }
  .quelle { font-size: 36px; font-weight: 400; line-height: 1.25; color: rgba(250, 247, 246, 0.72); }
  .dach { align-self: flex-start; display: inline-flex; align-items: center; gap: 14px; padding: 10px 24px; border-radius: 999px; background: var(--signalrot); color: #fff; font-size: 36px; font-weight: 600; line-height: 1; letter-spacing: 0.01em; }
  .textblock.oben { top: 190px; bottom: auto; }
  .textblock.mitte { top: 50%; bottom: auto; transform: translateY(-50%); }
  .balken { position: absolute; left: var(--rand); right: var(--rand); top: 200px; display: flex; flex-direction: column; gap: 34px; }
  .balken p { font-size: 38px; font-weight: 600; line-height: 1; color: rgba(250, 247, 246, 0.86); margin-bottom: 16px; }
  .balken .spur { display: flex; height: 92px; border-radius: 12px; overflow: hidden; background: rgba(250, 247, 246, 0.08); }
  .balken .voll { background: var(--papier); }
  .balken .weg { background: repeating-linear-gradient(-55deg, var(--hellrot) 0 10px, transparent 10px 22px); box-shadow: inset 0 0 0 3px var(--hellrot); border-radius: 0 12px 12px 0; }
  .liste { display: flex; flex-direction: column; gap: 18px; font-size: 44px; font-weight: 600; line-height: 1.2; color: var(--papier); }
  .liste li { list-style: none; display: flex; gap: 22px; align-items: baseline; }
  .liste li::before { content: ""; flex: none; width: 22px; height: 22px; border-radius: 5px; background: var(--hellrot); transform: translateY(-4px) skewX(-11deg); }
`;

function folieHtml(f) {
  const bild = f.foto
    ? `<img class="vollbild-bild" src="${pathToFileURL(path.join(WURZEL, "public", "mx", f.foto)).href}" alt="" style="${f.bildStil ?? `--bild-hoehe: ${f.bildHoehe ?? "100%"}; --bild-x: ${f.bildX ?? "50%"}; --bild-y: ${f.bildY ?? "50%"}`}" />`
    : "";
  const verlaufUnten = f.verlauf === false ? "" : `<div class="verlauf-unten" style="--verlauf-von: ${f.verlaufVon ?? "52%"}; --verlauf-bis: ${f.verlaufBis ?? "74%"}"></div>`;
  // Ein Messbalken ohne Foto: Papier fuer das, was bleibt, Hellrot schraffiert fuer den Verlust (Rot heisst nie «gut»).
  const balken = f.balken
    ? `<div class="balken" aria-hidden="true">${f.balken.map((b) => `<div><p>${esc(b.text)}</p><div class="spur"><span class="voll" style="width:${b.wert}%"></span>${b.weg ? `<span class="weg" style="width:${b.weg}%"></span>` : ""}</div></div>`).join("")}</div>`
    : "";
  const teile = [
    f.dach ? `<p class="dach">${esc(f.dach)}</p>` : "",
    f.zahl ? `<p class="zahl-riesig" style="--zahl: ${f.zahlGroesse ?? 250}px">${esc(f.zahl)}</p>` : "",
    f.schlagzeile ? `<h1 class="schlagzeile-gross" style="--schlagzeile: ${f.schlagzeileGroesse ?? 104}px">${satz(f.schlagzeile)}</h1>` : "",
    f.liste ? `<ul class="liste">${f.liste.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "",
    f.unterzeile ? `<p class="unterzeile">${satz(f.unterzeile)}</p>` : "",
    f.angebot ? `<p class="angebot">${satz(f.angebot)}</p>` : "",
    f.knopf ? `<p class="knopf-signalrot">${esc(f.knopf)}${PFEIL}</p>` : "",
    f.quelle ? `<p class="quelle">${esc(f.quelle)}</p>` : "",
  ].join("\n        ");
  return `<!doctype html>
<html lang="de-CH">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="${CSS}" />
    <style>${EXTRA}${f.css ?? ""}</style>
  </head>
  <body>
    <div class="folie vollbild"${f.foto ? "" : " data-ohne-bild"}>
      ${bild}
      <div class="verlauf-oben" style="--verlauf-hoehe: ${f.obenHoehe ?? 300}px; --verlauf-staerke: ${f.obenStaerke ?? 0.6}"></div>
      ${verlaufUnten}
      ${WORTMARKE}
      ${balken}
      <div class="textblock${f.textOben ? " oben" : ""}${f.mitte ? " mitte" : ""}">
        ${teile}
      </div>
    </div>
  </body>
</html>
`;
}

const FOLIEN = JSON.parse(readFileSync(path.join(HIER, "folien.json"), "utf8"));
const nur = process.argv[2] ? Number(process.argv[2]) : null;
for (const [i, f] of FOLIEN.entries()) {
  const nr = i + 1;
  if (nur && nr !== nur) continue;
  const html = path.join(OUT, `folie-${nr}.html`);
  writeFileSync(html, folieHtml(f), "utf8");
  const png = path.join(OUT, `folie-${nr}.png`);
  // Jedes Foto nur einmal (CLAUDE.md): render.mjs traegt das Foto fuer diese Folie ein und sperrt es fuer alle anderen.
  const bericht = execFileSync(process.execPath, [RENDER, html, "hoch", png, "--beitrag=mx-karussell", `--folie=${nr}`], { encoding: "utf8" });
  console.log(`── Folie ${nr} ──\n${bericht.trim()}`);
  // Instagram nimmt nur JPEG: hohe Qualitaet, 4:2:0 wie die App es schickt
  execFileSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", "-i", png, "-q:v", "2", path.join(OUT, `sniixx-mx-${nr}.jpg`)]);
}
