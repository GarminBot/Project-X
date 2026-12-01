// Prüft die Drehbücher der Kampagne (KAMPAGNE.md) mit der echten Prüfung der App
// (web/lib/marketing/pruefung.ts): jeden Text im Bild, jeden Untertitel, jede
// Beschriftung. Dazu den Aufbau: Zeiten lückenlos, Länge stimmt, Verweise
// existieren, Haken und Satz kurz genug. Endet mit Exit 1 bei jedem Befund.
//
//   cd web && node --experimental-strip-types --import ./tests/register.mjs ../video/werkzeug/kampagne-pruefen.mjs
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const lade = (rel) => import(pathToFileURL(path.join(HIER, rel)).href);
const { pruefeText, urteil } = await lade("../../web/lib/marketing/pruefung.ts");
const K = await lade("../kampagne/index.mjs");

const fehler = [];
const melde = (wo, was) => fehler.push(`${wo}: ${was}`);
let geprueft = 0;

const pruefe = (wo, text, art) => {
  geprueft++;
  const b = pruefeText(text, { art });
  if (urteil(b) !== "freigeben") melde(wo, `${urteil(b)} – ${b.map((x) => `${x.regel} [${x.stelle}]`).join("; ")} – «${text.slice(0, 80)}»`);
};

const ids = new Set();
const drehtage = new Set(K.DREHTAGE.map((d) => d.id));
const richtungen = new Set(K.RICHTUNGEN.map((r) => r.id));
const PFLICHT = ["id", "richtung", "sport", "titel", "idee", "warum", "laenge", "drehtag", "besetzung", "ort", "licht", "kleidung", "musik", "shots", "regie", "beschriftung", "titelbild"];

for (const v of K.VIDEOS) {
  for (const f of PFLICHT) if (v[f] == null || v[f] === "") melde(v.id ?? "?", `Feld «${f}» fehlt`);
  if (ids.has(v.id)) melde(v.id, "doppelte Kennung");
  ids.add(v.id);
  if (!richtungen.has(v.richtung)) melde(v.id, `unbekannte Richtung ${v.richtung}`);
  if (!["Laufen", "Hybrid", "Multisport"].includes(v.sport)) melde(v.id, `unbekannte Sportart ${v.sport}`);
  if (!v.id.startsWith(v.richtung.toUpperCase() + "-")) melde(v.id, "Kennung passt nicht zur Richtung");
  for (const d of String(v.drehtag).split(/\s*\+\s*/)) {
    if (!["alle", "Gelegenheit"].includes(d) && !drehtage.has(d)) melde(v.id, `unbekannter Drehtag ${d}`);
  }
  if (!(v.haken?.length || v.satz?.length)) melde(v.id, "weder Haken noch Satz");

  // Zeiten: lückenlos und steigend, die letzte Zeit ist die Länge
  const zahlen = v.shots.every((s) => /^\d+(\.\d+)?$/.test(s[0]) && /^\d+(\.\d+)?$/.test(s[1]));
  if (zahlen) {
    let vorher = 0;
    for (const s of v.shots) {
      const von = Number(s[0]), bis = Number(s[1]);
      if (Math.abs(von - vorher) > 1e-9) melde(v.id, `Lücke oder Überlappung bei ${s[0]} (vorher endete ${vorher})`);
      if (!(bis > von)) melde(v.id, `Shot ${s[0]}–${s[1]} hat keine Dauer`);
      vorher = bis;
    }
    const laenge = Number(String(v.laenge).replace(/\s*s$/, ""));
    if (Math.abs(laenge - vorher) > 1e-9) melde(v.id, `Länge ${v.laenge}, die Shots enden bei ${vorher}`);
  }
  for (const s of v.shots) if (s.length !== 7) melde(v.id, `Shot ${s[0]} hat ${s.length} statt 7 Spalten`);

  // Musik im Raster: jeder Schnitt nach dem Drop auf einem Schlag und auf einem ganzen Bild (25 fps)
  if (v.takt) {
    const { schlag, drop, stopp, schriftzug } = v.takt;
    const raster = v.takt.raster ?? schlag; // Schnitte auf dem Raster (Schlag oder ein Teil davon)
    const aufSchlag = (x) => Math.abs((x - drop) / raster - Math.round((x - drop) / raster)) < 1e-6;
    const aufBild = (x) => Math.abs(x * 25 - Math.round(x * 25)) < 1e-6;
    if (Math.abs(v.takt.bpm - 60 / schlag) > 1e-9) melde(v.id, "takt: bpm passt nicht zu schlag");
    for (const sh of v.shots) {
      const von = Number(sh[0]);
      if (!aufBild(von)) melde(v.id, `Schnitt bei ${sh[0]} s liegt nicht auf einem ganzen Bild`);
      if (von > drop && !aufSchlag(von)) melde(v.id, `Schnitt bei ${sh[0]} s liegt nicht auf ${v.takt.raster ? `dem Raster der Musik (${raster} s)` : "einem Schlag"}`);
    }
    for (const [name, x] of [["Drop", drop], ["Stopp", stopp], ["Schriftzug", schriftzug], ["Stille", v.takt.stille], ["Zurück", v.takt.zurueck]]) {
      if (x == null) continue;
      if (!aufBild(x) || !aufSchlag(x)) melde(v.id, `${name} bei ${x} s liegt nicht auf Raster und Bild`);
    }
  }

  // Kurz genug: Haken höchstens 7 Wörter (ausser der Frage-Karte), Satz höchstens 64 Zeichen
  for (const h of v.haken ?? []) {
    const woerter = h.text.replace(/\{\{[^}]*\}\}/g, "X").split(/\s+/).filter(Boolean).length;
    if (v.id !== "STIMME-MS-1" && woerter > 7) melde(v.id, `Haken ${h.id} hat ${woerter} Wörter: «${h.text}»`);
  }
  for (const s of v.satz ?? []) if (s.text.length > 64) melde(v.id, `Satz ${s.id} ist ${s.text.length} Zeichen lang`);

  // Manifest: Was in der Ton-Spalte gesprochen wird, ist genau der Sprechtext,
  // und jedes grosse Wort steht im Sprechtext und als GROSS im Bild.
  if (v.sprechtext?.length) {
    const norm = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const gesprochen = v.shots.flatMap((sh) => [...String(sh[5]).matchAll(/«([^»]+)»/g)].map((m) => m[1])).join(" ");
    if (norm(gesprochen) !== norm(v.sprechtext.join(" "))) melde(v.id, `Ton-Spalte und Sprechtext weichen ab: «${norm(gesprochen)}» gegen «${norm(v.sprechtext.join(" "))}»`);
    const imBild = new Set(v.shots.flatMap((sh) => [...String(sh[6]).matchAll(/GROSS «([^»]+)»/g)].map((m) => m[1])));
    for (const w of v.grosseWoerter ?? []) {
      if (!norm(v.sprechtext.join(" ")).split(" ").includes(norm(w))) melde(v.id, `grosses Wort «${w}» kommt im Sprechtext nicht vor`);
      if (!imBild.has(w)) melde(v.id, `grosses Wort «${w}» steht in keinem Shot als GROSS`);
    }
    for (const w of imBild) if (!(v.grosseWoerter ?? []).includes(w)) melde(v.id, `GROSS «${w}» fehlt in grosseWoerter`);
  }

  // Die Prüfung der App
  for (const t of K.texteImBild(v)) pruefe(`${v.id} ${t.wo}`, t.text, "allgemein");
  pruefe(`${v.id} Beschriftung`, v.beschriftung, "instagram");
  const tags = v.beschriftung.match(/#[\p{L}\d_]+/gu) ?? [];
  if (tags.length < 3) melde(v.id, `nur ${tags.length} Hashtags (3 bis 5)`);
}

for (const id of K.RUNDE_1) if (!ids.has(id)) melde("RUNDE_1", `unbekanntes Video ${id}`);
const proRichtung = {};
for (const id of K.RUNDE_1) proRichtung[id.split("-")[0]] = (proRichtung[id.split("-")[0]] ?? 0) + 1;
for (const r of K.RICHTUNGEN) if ((proRichtung[r.id.toUpperCase()] ?? 0) !== 3) melde("RUNDE_1", `${r.name}: ${proRichtung[r.id.toUpperCase()] ?? 0} statt 3 Videos`);
for (const d of K.DREHTAGE) {
  for (const eintrag of d.videos) {
    const id = eintrag.split(" ")[0];
    if (/^[A-Z]+-[A-Z]{2}-\d$/.test(id) && !ids.has(id)) melde(d.id, `unbekanntes Video ${id}`);
  }
}
for (const t of ["Link in der Bio", "14 Tage kostenlos testen"]) pruefe("Endkarte", t, "allgemein");

const proSport = {};
for (const v of K.VIDEOS) proSport[v.sport] = (proSport[v.sport] ?? 0) + 1;
console.log(`${K.VIDEOS.length} Videos (${Object.entries(proSport).map(([s, n]) => `${s} ${n}`).join(", ")}), ${geprueft} Texte durch pruefeText.`);
if (fehler.length) {
  console.log(`\n${fehler.length} Befunde:`);
  for (const f of fehler) console.log("- " + f);
  process.exit(1);
}
console.log("Alles freigegeben.");
