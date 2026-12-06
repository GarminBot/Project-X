// Drehzettel zum Ausdrucken (A4) für einen Drehtag der Kampagne (KAMPAGNE.md):
// welche Shots an diesem Tag gehen, nach Wetter und Licht geordnet, mit drei
// Kästchen je Shot für die Takes. Die Auswahl steht in kampagne/drehzettel/ und
// nennt nur Kennungen, Shot-Nummern und was für den Tag dazukommt. Bild, Kamera,
// Handlung, Ton, Text, Wer, Ort, Licht, Kleider und Regie kommen wörtlich aus den
// Drehbüchern, «Vor dem Losgehen» aus CHECKLISTE (grundlagen.mjs).
//
//   node werkzeug/kampagne-drehzettel.mjs kampagne/drehzettel/2026-12-06-longrun.mjs
//     -> out/kampagne/drehzettel-2026-12-06-longrun.pdf (daneben die .html)
//
// Seite 1 ist die Übersicht mit den Seiten jedes Videos, dann «Vor dem Losgehen»,
// dann die Videos. Ein kurzes Video steht nie über zwei Seiten. Gepackt wird in
// Fächer, die je auf einer neuen Seite beginnen: zuerst ein Fach je langes Video
// (mehr als eine Seite), dann kommt jedes kurze Video, das grösste zuerst, ins
// erste Fach, in dem es auf der letzten Seite noch Platz hat, sonst in ein neues.
// So füllen die kurzen die halb leeren Schlussseiten der langen. Ein langes Video trägt oben auf jeder
// Seite seines Fachs seinen Namen (benannte Seite mit Randfeld), damit auch ein
// einzeln gedrucktes Blatt sagt, wozu es gehört. Alle Seitenzahlen kommen aus
// Probedrucken mit Chromium, nicht aus einer Schätzung.
// Braucht nur Playwright, mit Chromium ab 131 (Randfelder von @page).
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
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
const datei = process.argv[2];
if (!datei) {
  console.error("Aufruf: node werkzeug/kampagne-drehzettel.mjs kampagne/drehzettel/<datum>-<name>.mjs");
  process.exit(2);
}
const K = await import(pathToFileURL(path.join(VIDEO, "kampagne/index.mjs")).href);
const T = (await import(pathToFileURL(path.resolve(datei)).href)).default;
const AUS = path.join(VIDEO, "out/kampagne", `drehzettel-${path.basename(datei, ".mjs")}.pdf`);

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const md = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
const cssText = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const gross = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const text = (x) => (Array.isArray(x) ? x.join(" ") : x);
const dauer = (a, b) => {
  const d = Math.round((Number(b) - Number(a)) * 100) / 100;
  return Number.isInteger(Math.round(d * 100) / 10) ? d.toFixed(1) : d.toFixed(2);
};

// ── Auswahl prüfen ───────────────────────────────────────────────────────────
const VIDEOS = new Map(K.VIDEOS.map((v) => [v.id, v]));
const R1 = new Set(K.RUNDE_1);
// Nummern wie auf der Seite zum Drehen: 1 = erste Einstellung; die Endkarte baue ich, die dreht niemand
const drehbar = (v) => v.shots.map((s, i) => (/^Endkarte/.test(s[2]) ? 0 : i + 1)).filter(Boolean);

if (!T?.titel || !T.datum || !T.gruppen?.length) throw new Error(`${datei}: titel, datum und gruppen fehlen`);
const EINTRAEGE = T.gruppen.flatMap((g, gi) => {
  if (!g.titel || !g.wann || !g.videos?.length) throw new Error(`${datei}: Gruppe ${gi + 1} braucht titel, wann und videos`);
  return g.videos.map((e) => {
    const v = VIDEOS.get(e.id);
    if (!v) throw new Error(`${e.id} steht in keinem Drehbuch`);
    const nummern = drehbar(v);
    const shots = e.shots === "alle" ? nummern : e.shots;
    if (!Array.isArray(shots) || !shots.length) throw new Error(`${e.id}: shots ist eine Liste von Nummern oder "alle"`);
    for (const n of shots) if (!nummern.includes(n)) throw new Error(`${e.id}: Shot ${n} gibt es nicht oder ist die Endkarte (drehbar: ${nummern.join(", ")})`);
    if (!e.was || !e.wer) throw new Error(`${e.id}: was und wer fehlen`);
    if (e.kleider !== "egal" && !T.kleider?.[e.kleider]) throw new Error(`${e.id}: Kleider «${e.kleider}» stehen nicht unter kleider`);
    return { ...e, gruppe: gi, shots, wann: e.wann ?? g.wann };
  });
});
for (const [id, je] of Object.entries(T.zusatz ?? {}))
  for (const n of Object.keys(je))
    if (!EINTRAEGE.some((e) => e.id === id && e.shots.includes(Number(n)))) throw new Error(`zusatz ${id} Shot ${n}: der Shot ist nicht ausgewählt`);
for (const id of Object.keys(T.hinweise ?? {}))
  if (!EINTRAEGE.some((e) => e.id === id)) throw new Error(`hinweise ${id}: das Video ist nicht ausgewählt`);
const IDS = [...new Set(EINTRAEGE.map((e) => e.id))];

// ── Bausteine ────────────────────────────────────────────────────────────────
const chip = (id) => (R1.has(id) ? `<span class="chip">Runde 1</span>` : `<span class="chip grau">Runde 2</span>`);
const kaesten = (n = 1) => `<span class="kaesten">${'<i class="box"></i>'.repeat(n)}</span>`;
const tag = (t) => `<span class="tag">${esc(t)}</span>`;

function uebersicht(seiten) {
  const zeilen = T.gruppen.map((g, gi) => `<tbody><tr class="gruppe"><td colspan="5">${esc(g.titel)}</td></tr>${EINTRAEGE.filter((e) => e.gruppe === gi).map((e) => {
    const s = seiten[e.id];
    return `<tr><td class="k">${kaesten()}</td>
<td class="v"><span class="zeile"><span class="vid">${esc(e.id)}</span> ${chip(e.id)}</span><b>${esc(VIDEOS.get(e.id).titel)}</b></td>
<td>${esc(e.was)}</td><td class="wer">${esc(e.wer)}</td>
<td class="s">${esc(e.kleider)}<br><span class="seite">S. ${s.von}${s.bis > s.von ? `–${s.bis}` : ""}</span></td></tr>`;
  }).join("")}</tbody>`).join("");
  const fuer = (k) => [...new Set(EINTRAEGE.filter((e) => e.kleider === k).map((e) => e.id))];
  const wahl = Object.keys(T.kleider ?? {}).filter((k) => k !== "egal" && fuer(k).length);
  const egal = fuer("egal");
  const kleider = `<div class="outfit"><p><b>${wahl.length > 1 ? `Zuerst entscheiden: ${wahl.join(" oder ")}.` : "Kleider."}</b>${wahl.length > 1 ? " Beides zusammen geht nicht." : ""}</p>
${wahl.map((k) => `<p>${wahl.length > 1 ? `${kaesten()} ` : ""}${esc(gross(k))}: ${esc(T.kleider[k])}<br><span class="klein">für ${esc(fuer(k).join(", "))}</span></p>`).join("")}
${egal.length ? `<p class="klein">Egal, solange die Socken rot sind: ${esc(egal.join(", "))}${T.kleider?.egal ? ` (${esc(T.kleider.egal)})` : ""}.</p>` : ""}</div>`;
  const ab = Math.min(...Object.values(seiten).map((s) => s.von));
  return `<section class="uebersicht">
<p class="dach">Sniixx · Kampagne Winter 2026 · Drehzettel</p>
<h1>${esc(T.titel)}, ${esc(T.datum)}</h1>
<p class="lead">${esc(T.einleitung ?? "Was du heute drehen kannst, nach Wetter und Licht geordnet. Kreuz an, was passt, und dreh das. Musst du wählen: zuerst die roten (Runde 1).")} Die Shots stehen ab Seite ${ab} im Wortlaut der Drehbücher.</p>
${kleider}
<table class="liste"><thead><tr><th></th><th>Video</th><th>Was heute</th><th>Wer</th><th>Kleider</th></tr></thead>${zeilen}</table>
</section>`;
}

function vorDemLos() {
  const abschnitt = (a) => `<h3>${esc(a.titel)}</h3>${a.abhaken
    ? `<ul class="check">${a.punkte.map((x) => `<li>${kaesten()}<span>${md(x)}</span></li>`).join("")}</ul>`
    : `<ul class="punkte">${a.punkte.map((x) => `<li>${md(x)}</li>`).join("")}</ul>`}`;
  const spalte = (n) => K.CHECKLISTE.filter((a) => a.spalte === n).map(abschnitt).join("");
  return `<section class="vorher"><h2 class="abschnitt">Vor dem Losgehen</h2>
<div class="spalten"><div>${spalte(1)}</div><div>${spalte(2)}<h3>Mitnehmen</h3><p>${md(T.mitnehmen ?? K.KLEIDUNG.mitbringen.join(" "))}</p></div></div></section>`;
}

function block(id, { neu = false, name = null } = {}) {
  const v = VIDEOS.get(id);
  const eintraege = EINTRAEGE.filter((e) => e.id === id);
  const wann = new Map();
  for (const e of eintraege) for (const n of e.shots) wann.set(n, [...(wann.get(n) ?? []), e.wann]);
  for (const [n, t] of Object.entries(T.zusatz?.[id] ?? {})) wann.get(Number(n)).push(t);
  const zeilen = [...wann.keys()].sort((a, b) => a - b).map((n) => {
    const [von, bis, bild, kamera, was, ton, schrift] = v.shots[n - 1];
    return `<tr><td class="nr"><span class="oben"><b>${n}</b>${kaesten(3)}</span><span class="zeit">${esc(von)}–${esc(bis)} s</span><span class="zeit">${dauer(von, bis)} s im Video</span></td>
<td><p class="bild">${esc(bild)}</p><p class="kamera">${esc(kamera)}</p></td>
<td><p>${esc(was)}</p>${ton ? `<p class="ton"><b>Ton</b> ${esc(ton)}</p>` : ""}${schrift ? `<p class="text"><b>Im Bild später</b> ${esc(schrift)}</p>` : ""}</td>
<td class="wann">${[...new Set(wann.get(n))].map(tag).join("")}</td></tr>`;
  }).join("");
  const eck = [["Wer", v.besetzung], ["Ort", v.ort], ["Licht", v.licht], ["Kleider", v.kleidung], ["Dabei", (v.requisiten ?? []).join(" · ")]]
    .filter(([, x]) => x).map(([k, x]) => `<dt>${k}</dt><dd>${esc(text(x))}</dd>`).join("");
  const hinweise = [
    ...(T.hinweise?.[id] ?? []).map((x) => `<li class="heute-h">${md(x)}</li>`),
    ...(v.achtung ?? []).map((x) => `<li class="achtung">${md(x)}</li>`),
    ...(v.regie ?? []).map((x) => `<li>${md(x)}</li>`),
  ].join("");
  return `<section class="video${neu ? " neu" : ""}"${name ? ` style="page:${name}"` : ""}>
<div class="kopf"><p><span class="vid">${esc(id)}</span> ${chip(id)}</p><h2>${esc(v.titel)}</h2>
<p class="heute"><b>Heute:</b> ${eintraege.map((e) => `${esc(e.was)} ${tag(e.wann)}`).join(" · ")}</p>
<dl class="eck">${eck}</dl></div>
<table class="shots"><thead><tr><th>Shot</th><th>Bild und Kamera</th><th>Was passiert</th><th>Wann</th></tr></thead><tbody>${zeilen}</tbody></table>
${hinweise ? `<ul class="regie">${hinweise}</ul>` : ""}
</section>`;
}

const SCHRIFT = fs.readFileSync(path.join(VIDEO, "public/fonts/schibsted.woff2")).toString("base64");
const RAND = "font-family:S,Arial,sans-serif;font-size:7pt;color:#62585a";
const CSS = `@font-face{font-family:S;src:url(data:font/woff2;base64,${SCHRIFT}) format("woff2");font-weight:400 900}
@page{size:A4;margin:12mm 12mm 14mm 12mm;
@bottom-left{content:${cssText(`Sniixx · Drehzettel ${T.titel} · ${T.datum} · aus den Drehbüchern in video/kampagne`)};${RAND}}
@bottom-right{content:"Seite " counter(page) " von " counter(pages);${RAND}}}
*{box-sizing:border-box;margin:0;padding:0}
html{font-family:S,Arial,sans-serif;font-size:8.6pt;line-height:1.3;color:#1c1414;-webkit-print-color-adjust:exact;print-color-adjust:exact}
b{font-weight:700}
.dach{font-size:7.5pt;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#62585a}
h1{font-size:22pt;font-weight:800;letter-spacing:-.02em;line-height:1.05;margin:1.5mm 0 2mm}
.lead{font-size:9.6pt;line-height:1.38;max-width:180mm;margin-bottom:3mm}
.klein{font-size:7.8pt;color:#62585a}
.chip{display:inline-block;border:.8pt solid #d92b20;color:#d92b20;border-radius:99px;padding:.1mm 1.6mm;font-size:6.6pt;font-weight:800;letter-spacing:.05em;text-transform:uppercase;vertical-align:.6pt}
.chip.grau{border-color:#a39694;color:#62585a}
.vid{font-weight:800;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.kaesten{display:inline-flex;gap:1.2mm}
.box{display:inline-block;width:3.3mm;height:3.3mm;border:.9pt solid #1c1414;border-radius:.6mm;vertical-align:-.7mm;flex:none}
.outfit{border:.8pt solid #dacdca;border-radius:2.5mm;padding:2.2mm 3.2mm;margin-bottom:3mm;display:grid;gap:1.3mm}
.outfit p{font-size:8.8pt}
.outfit .box{margin-right:1.2mm}
table{width:100%;border-collapse:collapse}
thead th{font-size:6.8pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#62585a;text-align:left;padding:0 1.6mm 1.2mm;border-bottom:1pt solid #1c1414}
td{vertical-align:top;padding:1.7mm 1.6mm;border-bottom:.6pt solid #dacdca}
tr{break-inside:avoid}
.liste tbody{break-inside:avoid}
.liste td{padding:1.25mm 1.6mm}
.liste .gruppe td{background:#f4efee;font-weight:800;font-size:8.8pt;padding:1.2mm 1.6mm}
.liste td.k{width:6mm}
.liste td.v{width:50mm}
.liste td.v .zeile{display:block;white-space:nowrap}
.liste td.wer{width:46mm;color:#3b3132}
.liste td.s{width:15mm;font-weight:700}
.seite{font-weight:600;color:#62585a;font-size:7.6pt;white-space:nowrap}
.vorher{margin-top:5mm;break-inside:avoid}
.abschnitt{font-size:13pt;font-weight:800;letter-spacing:-.01em;margin-bottom:2mm}
.spalten{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
h3{font-size:7.4pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#d92b20;margin:2.4mm 0 1.2mm}
.check{list-style:none;display:grid;gap:1.1mm}
.check li{display:grid;grid-template-columns:5mm 1fr;align-items:start}
.check .kaesten{margin-top:.3mm}
.punkte{padding-left:4mm;display:grid;gap:.8mm}
.video{margin-top:6mm;break-inside:avoid}
.video+.video{border-top:1.4pt solid #1c1414;padding-top:3mm}
.video.neu{break-before:page;margin-top:0;border-top:0;padding-top:0}
.kopf{break-inside:avoid;break-after:avoid}
.kopf h2{font-size:16pt;font-weight:800;letter-spacing:-.02em;line-height:1.1;margin:.6mm 0 1.4mm}
.heute{font-size:9pt;margin-bottom:2mm}
.tag{display:inline-block;background:#f4efee;border:.6pt solid #dacdca;border-radius:99px;padding:0 1.5mm;font-size:6.8pt;font-weight:700;margin:0 .6mm .6mm 0;white-space:nowrap}
.eck{display:grid;grid-template-columns:14mm 1fr;column-gap:2mm;row-gap:.8mm;font-size:8pt;margin-bottom:2.6mm;color:#3b3132}
.eck dt{font-size:6.6pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#62585a;padding-top:.4mm}
.shots td.nr{width:23mm}
.shots td.nr .oben{display:flex;align-items:center;justify-content:space-between;margin-bottom:.8mm}
.shots td.nr b{font-size:13pt;font-weight:800;line-height:1}
.shots td.nr .zeit{display:block;font-size:6.9pt;color:#62585a;font-variant-numeric:tabular-nums;white-space:nowrap}
.shots td:nth-child(2){width:60mm}
.shots td.wann{width:17mm}
.bild{font-weight:700}
.kamera{color:#62585a;font-size:7.8pt;margin-top:.4mm}
.ton,.text{font-size:7.8pt;color:#3b3132;margin-top:.6mm}
.ton b,.text b{font-size:6.4pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#62585a;margin-right:1mm}
.regie{margin-top:2.2mm;padding-left:4mm;font-size:7.9pt;color:#3b3132;display:grid;gap:.7mm;break-inside:avoid}
.regie .heute-h{color:#1c1414;font-weight:700}
.regie .achtung{color:#a3211a}`;

// Ein Fach beginnt auf einer neuen Seite. Das Fach eines langen Videos ist eine
// benannte Seite: oben links steht sein Name, auf jeder Seite des Fachs.
const kopfzeile = (f) => `@page ${f.name}{@top-left{content:${cssText(`${f.bloecke[0]} · ${VIDEOS.get(f.bloecke[0]).titel}`)};font-family:S,Arial,sans-serif;font-size:7.4pt;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#d92b20}}`;
const dokument = ({ vorne = "", faecher = [] }) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Drehzettel ${esc(T.titel)} ${esc(T.datum)}</title><style>${CSS}
${faecher.filter((f) => f.name).map(kopfzeile).join("\n")}</style></head><body>
${vorne}${faecher.flatMap((f) => f.bloecke.map((id, i) => block(id, { neu: i === 0, name: f.name }))).join("\n")}</body></html>`;

// ── Drucken ──────────────────────────────────────────────────────────────────
const browser = await chromium.launch();
if (Number(browser.version().split(".")[0]) < 131) throw new Error(`Chromium ${browser.version()}: Kopf- und Fusszeile brauchen Chromium 131 oder neuer`);
const page = await browser.newPage();
let drucke = 0;
const drucken = async (html) => {
  drucke++;
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  return page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
};
// Chromium schreibt jede Seite als eigenes, unkomprimiertes Objekt «/Type /Page»
const seitenzahl = (pdf) => (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
const gemerkt = new Map();
const seitenVon = async (fach) => {
  const schluessel = JSON.stringify(fach);
  if (!gemerkt.has(schluessel)) gemerkt.set(schluessel, seitenzahl(await drucken(dokument({ faecher: [fach] }))));
  return gemerkt.get(schluessel);
};

// 1. Wie viele Seiten jedes Video allein braucht: mehr als eine heisst «lang»
const allein = new Map();
for (const id of IDS) allein.set(id, await seitenVon({ bloecke: [id], name: null }));

// 2. Packen: ein Fach je langes Video, dann jedes kurze, das grösste zuerst, ins
//    erste Fach, in dem die Seitenzahl gleich bleibt. Ob es passt, sagt ein
//    Probedruck; die Höhe auf dem Bildschirm (Druckbreite) bestimmt nur die
//    Reihenfolge. Die Fächer sind unabhängig, weil jedes auf einer neuen Seite
//    beginnt; gedruckt werden sie nach ihrem ersten Video wie in der Übersicht.
await page.emulateMedia({ media: "print" });
await page.setViewportSize({ width: Math.round((186 / 25.4) * 96), height: 1200 });
await page.setContent(dokument({ faecher: IDS.map((id) => ({ bloecke: [id], name: null })) }), { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const hoehe = new Map((await page.$$eval("section.video", (els) => els.map((e) => e.getBoundingClientRect().height))).map((h, i) => [IDS[i], h]));
const faecher = IDS.filter((id) => allein.get(id) > 1).map((id) => ({ bloecke: [id], name: `lang${IDS.indexOf(id) + 1}`, seiten: allein.get(id) }));
for (const id of IDS.filter((x) => allein.get(x) === 1).sort((a, b) => hoehe.get(b) - hoehe.get(a))) {
  let fach = null;
  for (const f of faecher) {
    if ((await seitenVon({ bloecke: [...f.bloecke, id], name: f.name })) === f.seiten) { fach = f; break; }
  }
  if (fach) fach.bloecke.push(id);
  else faecher.push({ bloecke: [id], name: null, seiten: 1 });
}
//    Im Fach das lange Video zuerst, sonst wie in der Übersicht
const nachUebersicht = (a, b) => IDS.indexOf(a) - IDS.indexOf(b);
for (const f of faecher) f.bloecke = f.name ? [f.bloecke[0], ...f.bloecke.slice(1).sort(nachUebersicht)] : f.bloecke.sort(nachUebersicht);
faecher.sort((a, b) => nachUebersicht(a.bloecke[0], b.bloecke[0]));
//    Gegenprobe: jedes Fach so, wie es gedruckt wird
for (const f of faecher) {
  const m = await seitenVon({ bloecke: f.bloecke, name: f.name });
  if (m !== f.seiten) throw new Error(`Fach ${f.bloecke.join(", ")}: ${m} Seiten statt ${f.seiten}`);
}
//    Seiten ab 1 = erste Seite der Videos: das lange Video über das ganze Fach,
//    die kurzen auf dessen letzter Seite
const lage = new Map();
let n = 0;
for (const f of faecher) {
  f.bloecke.forEach((id, i) => lage.set(id, i === 0 ? { von: n + 1, bis: n + allein.get(id) } : { von: n + f.seiten, bis: n + f.seiten }));
  n += f.seiten;
}
const reihe = faecher.flatMap((f) => f.bloecke);

// 3. Vorne Übersicht und «Vor dem Losgehen»; deren Länge verschiebt alle Seitenzahlen
let vorneSeiten = 1;
let vorne = "";
for (let runde = 0; ; runde++) {
  const seiten = Object.fromEntries(reihe.map((id) => [id, { von: vorneSeiten + lage.get(id).von, bis: vorneSeiten + lage.get(id).bis }]));
  vorne = uebersicht(seiten) + vorDemLos();
  const m = seitenzahl(await drucken(dokument({ vorne })));
  if (m === vorneSeiten) break;
  if (runde === 3) throw new Error("die Länge der Übersicht kommt nicht zur Ruhe");
  vorneSeiten = m;
}

// 4. Alles zusammen
const html = dokument({ vorne, faecher });
const pdf = await drucken(html);
await browser.close();
const gesamt = seitenzahl(pdf);
if (gesamt !== vorneSeiten + n) throw new Error(`${gesamt} Seiten statt ${vorneSeiten} vorne und ${n} für die Videos`);
fs.mkdirSync(path.dirname(AUS), { recursive: true });
fs.writeFileSync(AUS, pdf);
fs.writeFileSync(AUS.replace(/\.pdf$/, ".html"), html);
console.log(`${path.relative(process.cwd(), AUS)}: ${gesamt} Seiten (${drucke} Probedrucke)`);
for (const id of reihe) {
  const l = lage.get(id);
  console.log(`  S. ${vorneSeiten + l.von}${l.bis > l.von ? `–${vorneSeiten + l.bis}` : ""}  ${id}`);
}
