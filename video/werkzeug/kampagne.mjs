// Baut aus den Drehbüchern der Kampagne (video/kampagne/) die Markdown-Fassung
// fürs Repo (video/KAMPAGNE.md) und die Seite zum Drehen (eine HTML-Datei,
// gemacht fürs Handy am Set: Filter, Häkchen pro Einstellung, Vorschau).
//
//   node werkzeug/kampagne.mjs --md
//   node werkzeug/kampagne.mjs --html=<datei>
//
// Die Texte prüft werkzeug/kampagne-pruefen.mjs (braucht web/, siehe KAMPAGNE.md).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const VIDEO = path.join(HIER, "..");
const K = await import(pathToFileURL(path.join(VIDEO, "kampagne/index.mjs")).href);

const args = process.argv.slice(2);
const mdZiel = args.includes("--md") ? path.join(VIDEO, "KAMPAGNE.md") : null;
const htmlArg = args.find((a) => a.startsWith("--html="));
const htmlZiel = htmlArg ? path.resolve(htmlArg.slice("--html=".length)) : null;
if (!mdZiel && !htmlZiel) {
  console.error("Aufruf: node werkzeug/kampagne.mjs --md [--html=<datei>]");
  process.exit(2);
}

const RICHTUNG = Object.fromEntries(K.RICHTUNGEN.map((r) => [r.id, r]));
const DREHTAG = Object.fromEntries(K.DREHTAGE.map((d) => [d.id, d]));
const runde = (id) => (K.RUNDE_1.includes(id) ? 1 : 2);
const anker = (id) => id.toLowerCase();
const UTM = (id) => `https://sniixx.com/?utm_source=meta&utm_medium=paid&utm_campaign=drehbuch-winter-2026&utm_content=${anker(id)}`;
const zahl = (s) => (/^\d+(\.\d+)?$/.test(String(s)) ? Number(s) : null);
const SPORTARTEN = ["Laufen", "Hybrid", "Multisport"];
const proSport = Object.fromEntries(SPORTARTEN.map((s) => [s, K.VIDEOS.filter((v) => v.sport === s).length]));
const drehtageVon = (v) => String(v.drehtag).split(/\s*\+\s*/);

// ── Markdown ───────────────────────────────────────────────────────────────
function markdown() {
  const z = [];
  const zelle = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const liste = (xs) => xs.map((x) => `- ${x}`);

  z.push(`# Kampagne Winter 2026: ${K.VIDEOS.length} Drehbücher`, "");
  z.push(
    `Stand ${K.STAND}. Auftrag von Fynn (25.11.2026): Videos, die einem Runna-Film auf Instagram «sehr sehr ähnlich» sind, dazu Formate, die auf Instagram sonst viele Aufrufe holen. Für Laufen, Hybrid und die Multisport-Auswahl, mindestens 20, ganz genau beschrieben, mit Kleidung. Danach eine Werbekampagne, und von der Richtung, die gewinnt, gibt es mehr. Am selben Abend kam ein zweites Video dazu (kuuttiaku); daraus ist die Richtung Manifest entstanden. Am 01.12.2026 kam Fynns Idee «Ziel zuerst» dazu (KINO-LA-5, in Runde 1 statt KINO-MS-2).`,
    "",
    `**${K.VIDEOS.length} Videos:** ${SPORTARTEN.map((s) => `${proSport[s]} ${s}`).join(", ")}, in ${K.RICHTUNGEN.length} Richtungen. ${K.RUNDE_1.length} davon sind Runde 1 (drei je Richtung), der Rest Runde 2.`,
    "",
    "Die Daten stehen in [kampagne/](kampagne/). Daraus baut `node werkzeug/kampagne.mjs --md` diese Datei und `--html=<datei>` die Seite zum Drehen. Jeder Text im Bild, jeder Untertitel und jede Beschriftung läuft durch die Prüfung der App (unten, «Bauen und prüfen»).",
    "",
  );

  z.push("## Übersicht", "", "| Video | Titel | Richtung | Sport | Länge | Drehtag | Runde |", "|---|---|---|---|---|---|---|");
  for (const v of K.VIDEOS) z.push(`| [${v.id}](#${anker(v.id)}) | ${zelle(v.titel)} | ${RICHTUNG[v.richtung].name} | ${v.sport} | ${zelle(v.laenge)} | ${zelle(v.drehtag)} | ${runde(v.id)} |`);
  z.push("");

  z.push("## Die Richtungen", "", "Die Kampagne soll zeigen, welche Richtung bei uns wirkt. Deshalb ist jede Richtung eine klare Wette mit eigener Hypothese.", "");
  for (const r of K.RICHTUNGEN) z.push(`- **${r.name}** (${r.kurz}). ${r.hypothese} *Risiko:* ${r.risiko}`);
  z.push("");

  z.push("## Die Vorlagen", "");
  K.VORLAGEN.forEach((vl, n) => {
    z.push(`### ${n + 1}. ${vl.titel}`, "", ...liste(vl.eckdaten), "", "| # | Zeit | Einstellung | Was passiert | Ton und Text |", "|---|---|---|---|---|");
    vl.shots.forEach((s, i) => z.push(`| ${i + 1} | ${s[0]}–${s[1]} | ${zelle(s[2])} | ${zelle(s[3])} | ${zelle(s[4])} |`));
    z.push("", "**Was das Video ausmacht**", "", ...liste(vl.merkmale), "", "**Was wir übernehmen**", "", ...liste(vl.uebernehmen), "", "**Was wir anders machen**", "", ...liste(vl.andersMachen), "");
  });

  z.push("## Für jedes Video", "");
  for (const g of K.GRUNDLAGEN) z.push(`### ${g.titel}`, "", ...liste(g.punkte), "");

  z.push("## Kleidung", "", K.KLEIDUNG.warum, "", "**Grundgarderobe**", "", ...liste(K.KLEIDUNG.grund), "", "**Je Sportart**", "");
  for (const s of K.KLEIDUNG.sport) z.push(`- **${s.sport}:** ${s.text}`);
  z.push("", "**Nie**", "", ...liste(K.KLEIDUNG.nie), "", "**Mitbringen**", "", ...liste(K.KLEIDUNG.mitbringen), "");

  z.push("## Drehtage", "");
  for (const d of K.DREHTAGE) {
    z.push(`### ${d.id} ${d.name}`, "", `**Wann:** ${d.wann}. **Wo:** ${d.wo}. **Wer:** ${d.leute}.`, "", `**Videos:** ${d.videos.join(", ")}`, "", "**Ablauf**", "", ...liste(d.ablauf), "", "**Packliste**", "", ...liste(d.packliste), "");
  }

  z.push("## Die Videos", "", "Ein Shot: Zeit in Sekunden (25 fps), Bild, Kamera (Position, Höhe, Objektiv, Bewegung), was passiert, Ton, Text im Bild. «…» ist wörtlich, {{…}} füllst du nach dem Dreh aus dem, was wirklich passiert ist. Bei den Haken und Sätzen gilt A in Runde 1; B und C sind die neuen Anfänge für Phase 2.", "");
  for (const v of K.VIDEOS) {
    z.push(`<a id="${anker(v.id)}"></a>`, "", `### ${v.id} «${v.titel}»`, "");
    z.push(`**${RICHTUNG[v.richtung].name} · ${v.sport} · ${v.laenge} · Drehtag ${v.drehtag} · Runde ${runde(v.id)}**`, "");
    z.push(v.idee, "", `*Warum:* ${v.warum}`, "");
    z.push("| | |", "|---|---|");
    z.push(`| Besetzung | ${zelle(v.besetzung)} |`, `| Ort | ${zelle(v.ort)} |`, `| Licht | ${zelle(v.licht)} |`, `| Kleidung | ${zelle(v.kleidung)} |`);
    if (v.requisiten?.length) z.push(`| Requisiten | ${zelle(v.requisiten.join("; "))} |`);
    z.push(`| Musik | ${zelle(v.musik)} |`, `| Ziel-Adresse (Anzeige) | ${UTM(v.id)} |`, "");
    z.push("| # | Zeit | Bild | Kamera | Was passiert | Ton | Text im Bild |", "|---|---|---|---|---|---|---|");
    v.shots.forEach((s, i) => z.push(`| ${i + 1} | ${zelle(s[0])}–${zelle(s[1])} | ${zelle(s[2])} | ${zelle(s[3])} | ${zelle(s[4])} | ${zelle(s[5])} | ${zelle(s[6])} |`));
    z.push("");
    if (v.satz?.length) z.push(`**Satz nach zwei Dritteln:** ${v.satz.map((s, i) => `${s.id} «${s.text}»${i === 0 ? " (Runde 1)" : ""}`).join(" · ")}`, "");
    if (v.slam) z.push(`**Schriftzug:** «${v.slam}»`, "");
    if (v.haken?.length) z.push(`**Haken:** ${v.haken.map((h, i) => `${h.id} «${h.text}»${i === 0 ? " (Runde 1)" : ""}`).join(" · ")}`, "");
    if (v.fragen?.length) z.push("**Fragen**", "", ...liste(v.fragen), "");
    if (v.sprechtext?.length) z.push("**Stimme (Hochdeutsch, ruhig):**", "", ...v.sprechtext.map((t) => `> ${t}`), "", `**Grosse Wörter:** ${v.grosseWoerter.map((w) => `«${w}»`).join(" · ")}`, "");
    z.push("**Regie**", "", ...liste(v.regie), "");
    z.push("**Beschriftung**", "", "```text", v.beschriftung, "```", "");
    z.push(`**Titelbild:** ${v.titelbild}`, "");
    if (v.achtung?.length) z.push(`**Achtung:** ${v.achtung.join(" ")}`, "");
  }

  z.push("## Kampagne: so testen wir", "");
  for (const p of K.TESTPLAN.phasen) z.push(`### ${p.titel}`, "", ...liste(p.punkte), "");
  z.push("### Kennzahlen", "", "| Kennzahl | Formel | Richtwert |", "|---|---|---|");
  for (const k of K.TESTPLAN.kennzahlen) z.push(`| ${k.name} | ${zelle(k.formel)} | ${zelle(k.richtwert)} |`);
  z.push("", "### Wann wir entscheiden", "", ...liste(K.TESTPLAN.regeln), "", "### Meta", "", ...liste(K.TESTPLAN.meta), "");

  z.push("## Quellen der Recherche (25.11.2026)", "", "Herstellerzahlen (Virlo, Motion, Billo) sind nicht unabhängig geprüft. Instagram selbst war ohne Login nicht lesbar; die Zahlen stammen aus TikTok, YouTube und Artikeln.", "");
  for (const q of K.QUELLEN) z.push(`- ${q.was}: ${q.url}`);
  z.push("");

  z.push(
    "## Bauen und prüfen",
    "",
    "```bash",
    "cd video",
    "node werkzeug/kampagne.mjs --md                         # diese Datei",
    "node werkzeug/kampagne.mjs --html=out/kampagne.html     # die Seite zum Drehen",
    "cd ../web && node --experimental-strip-types --import ./tests/register.mjs ../video/werkzeug/kampagne-pruefen.mjs",
    "cd ../video",
    "node ton/baue-ton.mjs --kampagne=KINO-LA-1             # der eigene Track (public/ton/, nicht versioniert)",
    "node werkzeug/kampagne-animatic.mjs KINO-LA-1          # Animatic mit Musik (out/kampagne/)",
    "node ton/baue-ton.mjs --kampagne=KINO-LA-5             # ebenso für «Ziel zuerst»",
    "node werkzeug/kampagne-animatic.mjs KINO-LA-5",
    "```",
    "",
    `Eigene Musik haben bisher: ${K.VIDEOS.filter((v) => v.takt).map((v) => v.id).join(", ")} (Feld \`takt\`, Arrangements in \`ton/kampagne-kino.js\`). Dort verlangt die Prüfung jeden Schnitt auf einem ganzen Bild (25 fps) und nach dem Drop auf dem Raster der Musik (\`takt.raster\`, sonst ein Schlag; bei KINO-LA-5 ein Sechzehntel, 3 Bilder), dazu Drop, Stopp, Stille, Wiedereinsatz und Schriftzug. Wer bei KINO-LA-1 Schnitte verschiebt, verschiebt die Abschnitte im Arrangement mit (sie stehen dort in Schlägen). KINO-LA-5 liest seine Abschnitte (Ziel, Training, Endkarte) aus dem Drehbuch, dort genügt das Drehbuch.`,
    "",
    "Die Prüfung schickt jeden Text in «…» aus Ton und Text im Bild, jeden Satz, Schriftzug, Haken und jede Frage durch `pruefeText` (art «allgemein») und jede Beschriftung durch `pruefeText` (art «instagram», höchstens 5 Hashtags). Dazu: Zeiten lückenlos und steigend, die Länge stimmt, Haken höchstens 7 Wörter, Satz höchstens 64 Zeichen, drei Videos je Richtung in Runde 1, jeder Drehtag und jedes Video existiert. Ein Befund heisst Exit 1. Ändert sich die Probezeit (`PROBEZEIT_TAGE`) oder eine gesperrte Aussage, meldet sie das.",
    "",
    "Was die Prüfung nicht kann: ob ein Satz zu dem passt, was die App in deinem Konto wirklich tut. Darum stehen bei jedem Video die Bedingungen in der Regie («stimmt nur, wenn …»), und alles mit {{…}} wird nach dem Dreh aus dem Echten gefüllt und noch einmal geprüft.",
    "",
  );
  return z.join("\n");
}

// ── HTML ─────────────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");

// Zeichen und Wortmarke aus den Bausteinen des Video-Projekts (dieselben Pfade wie Website und App)
const zeichenQuelle = fs.readFileSync(path.join(VIDEO, "src/bausteine/Zeichen.tsx"), "utf8");
const wortQuelle = fs.readFileSync(path.join(VIDEO, "src/bausteine/Wortmarke.tsx"), "utf8");
const pfade = (name) => {
  const m = new RegExp(`export const ${name} = \\[([^\\]]+)\\]`).exec(zeichenQuelle);
  if (!m) throw new Error(`${name} nicht in Zeichen.tsx gefunden`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
};
const wort = (name) => {
  const m = new RegExp(`const ${name} =\\s*"([^"]+)"`).exec(wortQuelle);
  if (!m) throw new Error(`${name} nicht in Wortmarke.tsx gefunden`);
  return m[1];
};
const ZEICHEN_PFADE = [...pfade("STRICHE"), ...pfade("PUNKTE")];
// Einmal als Symbol in der Seite, sonst nur Verweise: die Pfade der Wortmarke sind lang.
const SYMBOLE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="sx-zeichen" viewBox="18 14 64 70">${ZEICHEN_PFADE.map((d) => `<path d="${d}"/>`).join("")}</symbol><symbol id="sx-wortmarke" viewBox="50 -1951 5974.1 1981"><path d="${wort("SN")}"/><path fill-rule="evenodd" d="${wort("II")}"/><path transform="translate(187.5 0)" d="${wort("XX")}"/></symbol></svg>`;
const zeichenSvg = (klasse) => `<svg class="${klasse}" viewBox="0 0 64 70" aria-hidden="true"><use href="#sx-zeichen"/></svg>`;
const wortmarkeSvg = (klasse) => `<svg class="${klasse}" viewBox="0 0 5974.1 1981" aria-hidden="true"><use href="#sx-wortmarke"/></svg>`;
const ZEICHEN = zeichenSvg("zeichen");
const WORTMARKE = wortmarkeSvg("wortmarke");

function zeitleiste(shots, opts = {}) {
  const t = shots.map((s) => [zahl(s[0]), zahl(s[1])]);
  if (t.some(([a, b]) => a == null || b == null)) return "";
  const gesamt = t[t.length - 1][1];
  const teile = shots.map((s, i) => {
    const dauer = t[i][1] - t[i][0];
    const art = /^Endkarte/.test(s[2]) ? " ist-ende" : /Schriftzug/.test(s[6] ?? s[4] ?? "") ? " ist-slam" : /^Training/.test(s[2]) ? " ist-training" : "";
    const titel = `${i + 1} · ${s[0]}–${s[1]} s · ${s[2]}`;
    return `<span class="takt${art}" style="flex-grow:${dauer.toFixed(2)}" title="${esc(titel)}">${i + 1}</span>`;
  });
  // Liegen zwei Marken nah beieinander, steht die zweite Beschriftung eine Zeile höher (sonst überlappen sie auf dem Handy)
  const marken = (opts.marken ?? []).map((m, i, alle) => `<span class="marke${m.t / gesamt > 0.6 ? " rechts" : ""}${i > 0 && (m.t - alle[i - 1].t) / gesamt < 0.22 ? " hoch" : ""}" style="left:${((m.t / gesamt) * 100).toFixed(2)}%"><i>${esc(m.text)}</i></span>`).join("");
  return `<div class="zeitleiste" role="img" aria-label="Zeitleiste: ${shots.length} Einstellungen in ${gesamt} Sekunden">${teile.join("")}${marken}</div><div class="skala"><span>0 s</span>${shots.some((s) => /^Training/.test(s[2])) ? "<span>schraffiert: Training</span>" : ""}<span>${gesamt} s</span></div>`;
}

const kurzZitat = (s) => (String(s).match(/«([^»]+)»/) ?? [])[1];

function vorschau(v) {
  const haken = v.haken?.[0]?.text;
  const satz = v.satz?.[0]?.text;
  const bilder = [];
  bilder.push(`<figure class="bild"><div class="rahmen film"><span class="absender">${ZEICHEN}${WORTMARKE}</span>${haken ? `<span class="haken-vs">${esc(haken)}</span>` : ""}</div><figcaption>0 s: ${haken ? "Absender und Haken" : "Absender"}</figcaption></figure>`);
  if (v.grosseWoerter?.length) {
    bilder.push(`<figure class="bild"><div class="rahmen film"><span class="gross-vs">${esc(v.grosseWoerter[0])}</span></div><figcaption>erstes grosses Wort</figcaption></figure>`);
    bilder.push(`<figure class="bild"><div class="rahmen film sw"><span class="gross-vs">${esc(v.grosseWoerter[v.grosseWoerter.length - 1])}</span></div><figcaption>letztes Wort, schwarzweiss</figcaption></figure>`);
  }
  if (satz) bilder.push(`<figure class="bild"><div class="rahmen film"><span class="satz-vs">${esc(satz)}</span></div><figcaption>Satz nach zwei Dritteln</figcaption></figure>`);
  if (v.slam) bilder.push(`<figure class="bild"><div class="rahmen film"><span class="slam-vs">${esc(v.slam).replace(" ", "<br>")}</span></div><figcaption>Schriftzug</figcaption></figure>`);
  bilder.push(`<figure class="bild"><div class="rahmen ende">${zeichenSvg("zeichen gross")}${wortmarkeSvg("wortmarke gross")}<span class="ende-text">Link in der Bio</span></div><figcaption>Endkarte</figcaption></figure>`);
  return `<div class="vorschau" aria-label="Vorschau der Texte im Bild">${bilder.join("")}</div>`;
}

function videoKarte(v) {
  const r = RICHTUNG[v.richtung];
  const tage = drehtageVon(v);
  const shots = v.shots
    .map((s, i) => {
      const key = `${v.id}/${i + 1}`;
      const ton = s[5] ? `<p class="ton"><span class="etikett">Ton</span>${inline(s[5])}</p>` : "";
      const text = s[6] ? `<p class="txt"><span class="etikett">Bild-Text</span>${inline(s[6])}</p>` : "";
      return `<li class="shot${/^Endkarte/.test(s[2]) ? " endkarte" : ""}">
  <label class="haeckchen"><input type="checkbox" id="g-${anker(v.id)}-${i + 1}" data-key="${esc(key)}"><span class="nr">${i + 1}</span></label>
  <span class="tc">${esc(s[0])}–${esc(s[1])}</span>
  <div class="bildspalte"><p class="einst">${inline(s[2])}</p><p class="kamera">${inline(s[3])}</p></div>
  <div class="wasspalte"><p class="was">${inline(s[4])}</p>${ton}${text}</div>
</li>`;
    })
    .join("\n");
  const marken = [];
  const satzShot = v.shots.find((s) => /Satz/.test(s[6]) && zahl(s[0]) != null);
  if (satzShot) {
    const ab = /ab ([\d.]+) s Satz/.exec(satzShot[6]); // «ab 8.64 s Satz»: mitten im Shot
    marken.push({ t: ab ? Number(ab[1]) : zahl(satzShot[0]), text: "Satz" });
  }
  const slamShot = v.shots.find((s) => /Schriftzug/.test(s[6]) && zahl(s[0]) != null);
  if (slamShot) marken.push({ t: zahl(slamShot[0]) + 0.2, text: "Schriftzug" });
  const varianten = (liste, art) =>
    liste?.length
      ? `<div class="varianten"><h4>${art}</h4><ol>${liste.map((x, i) => `<li><span class="vid">${esc(x.id)}</span> «${esc(x.text)}» <span class="runde-${i === 0 ? 1 : 2}">${i === 0 ? "Runde 1" : "Phase 2"}</span></li>`).join("")}</ol></div>`
      : "";
  const fragen = v.fragen?.length ? `<div class="varianten"><h4>Fragen</h4><ul>${v.fragen.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>` : "";
  return `<article class="video" id="${anker(v.id)}" data-richtung="${v.richtung}" data-sport="${esc(v.sport)}" data-drehtag="${esc(tage.join(" "))}" data-runde="${runde(v.id)}">
<header class="kopf">
  <p class="kennung"><span class="vid">${esc(v.id)}</span>${runde(v.id) === 1 ? '<span class="pille rot">Runde 1</span>' : '<span class="pille">Runde 2</span>'}</p>
  <h3>${esc(v.titel)}</h3>
  <p class="eckdaten"><span>${esc(r.name)}</span><span>${esc(v.sport)}</span><span>${esc(v.laenge)}</span><span>Drehtag ${esc(v.drehtag)}</span><span class="fortschritt" data-video="${esc(v.id)}"></span></p>
</header>
<p class="idee">${inline(v.idee)}</p>
<p class="warum"><span class="etikett">Warum</span>${inline(v.warum)}</p>
<dl class="steckbrief">
  <div><dt>Besetzung</dt><dd>${inline(v.besetzung)}</dd></div>
  <div><dt>Ort</dt><dd>${inline(v.ort)}</dd></div>
  <div><dt>Licht</dt><dd>${inline(v.licht)}</dd></div>
  <div><dt>Kleidung</dt><dd>${inline(v.kleidung)}</dd></div>
  ${v.requisiten?.length ? `<div><dt>Requisiten</dt><dd><ul>${v.requisiten.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></dd></div>` : ""}
  <div><dt>Musik</dt><dd>${inline(v.musik)}</dd></div>
</dl>
${v.sprechtext?.length ? `<div class="stimme"><h4>Stimme, Hochdeutsch und ruhig</h4><blockquote>${v.sprechtext.map((t) => `<p>${esc(t)}</p>`).join("")}</blockquote><p class="gross-woerter" aria-label="Grosse Wörter">${v.grosseWoerter.map((w) => `<span>${esc(w)}</span>`).join("")}</p></div>` : ""}
${vorschau(v)}
${zeitleiste(v.shots, { marken })}
<ol class="shots">
${shots}
</ol>
<div class="texte">${varianten(v.satz, "Satz nach zwei Dritteln")}${v.slam ? `<div class="varianten"><h4>Schriftzug</h4><p class="slam">${esc(v.slam)}</p></div>` : ""}${varianten(v.haken, "Haken")}${fragen}</div>
<div class="regie"><h4>Regie</h4><ul>${v.regie.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></div>
<div class="beschriftung"><div class="zeile"><h4>Beschriftung</h4><button type="button" class="kopieren" data-ziel="b-${anker(v.id)}">Kopieren</button></div><pre id="b-${anker(v.id)}">${esc(v.beschriftung)}</pre></div>
<div class="beschriftung"><div class="zeile"><h4>Ziel-Adresse für die Anzeige</h4><button type="button" class="kopieren" data-ziel="u-${anker(v.id)}">Kopieren</button></div><pre id="u-${anker(v.id)}" class="adresse">${esc(UTM(v.id))}</pre></div>
<p class="fuss"><span class="etikett">Titelbild</span>${inline(v.titelbild)}</p>
${v.achtung?.length ? `<p class="fuss achtung"><span class="etikett">Achtung</span>${v.achtung.map(inline).join(" ")}</p>` : ""}
</article>`;
}

function sichererBereich() {
  // 1080 × 1920, dieselben Zahlen wie in den Grundlagen («Text im Bild»)
  return `<figure class="sicher">
<svg viewBox="0 0 1080 1920" role="img" aria-label="Sicherer Bereich im Hochformat 1080 mal 1920">
  <rect x="0" y="0" width="1080" height="1920" rx="60" class="s-grund"/>
  <rect x="0" y="0" width="1080" height="270" class="s-zu"/>
  <rect x="850" y="270" width="230" height="980" class="s-zu"/>
  <rect x="0" y="1250" width="1080" height="670" class="s-zu"/>
  <rect x="60" y="290" width="300" height="48" rx="10" class="s-absender"/>
  <rect x="60" y="380" width="790" height="180" rx="16" class="s-haken"/>
  <rect x="60" y="840" width="790" height="130" rx="16" class="s-satz"/>
  <text x="540" y="150" class="s-t">Kopf von Instagram</text>
  <text x="965" y="760" class="s-t s-vert" transform="rotate(90 965 760)">Knöpfe</text>
  <text x="540" y="1600" class="s-t">Beschriftung, Ton, Knöpfe</text>
  <text x="76" y="325" class="s-k">Absender 0–3 s</text>
  <text x="455" y="485" class="s-k s-mitte">Haken ab Bild 1</text>
  <text x="455" y="918" class="s-k s-mitte">Satz nach zwei Dritteln</text>
  <text x="455" y="1180" class="s-k s-mitte">Schriftzug: Mitte, zwei Zeilen</text>
</svg>
<figcaption>Text nur im hellen Feld: 270 bis 1250 px von oben, links 60 px, rechts 230 px frei.</figcaption>
</figure>`;
}

function html() {
  const richtungsKnoepfe = K.RICHTUNGEN.map((r) => `<button type="button" class="filter" data-gruppe="richtung" data-wert="${r.id}" aria-pressed="false">${esc(r.name)}</button>`).join("");
  const sportKnoepfe = SPORTARTEN.map((s) => `<button type="button" class="filter" data-gruppe="sport" data-wert="${s}" aria-pressed="false">${s}</button>`).join("");
  const tagKnoepfe = K.DREHTAGE.map((d) => `<button type="button" class="filter" data-gruppe="drehtag" data-wert="${d.id}" aria-pressed="false" title="${esc(d.name)}">${d.id}</button>`).join("");
  const uebersicht = K.VIDEOS.map(
    (v) => `<tr><td><a href="#${anker(v.id)}" class="vid">${esc(v.id)}</a></td><td>${esc(v.titel)}</td><td>${esc(RICHTUNG[v.richtung].name)}</td><td>${esc(v.sport)}</td><td class="zahl">${esc(v.laenge)}</td><td>${esc(v.drehtag)}</td><td class="zahl">${runde(v.id)}</td></tr>`,
  ).join("");
  const vorlagen = K.VORLAGEN.map((vl, n) => {
    const zeilen = vl.shots.map((s, i) => `<tr><td class="zahl">${i + 1}</td><td class="zahl tc">${s[0]}–${s[1]}</td><td>${esc(s[2])}</td><td>${esc(s[3])}</td><td>${esc(s[4])}</td></tr>`).join("");
    const leiste = zeitleiste(vl.shots.map((s) => [s[0], s[1], s[2], "", s[3], s[4], ""]), { marken: vl.marken ?? [] });
    return `<section class="vorlage" id="vorlage-${n + 1}"><h3 class="vorlage-titel"><span class="vid">${n + 1}</span> ${esc(vl.titel)}</h3>
<ul>${vl.eckdaten.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>
${leiste}
<div class="tabelle" style="margin-top:1rem"><table><thead><tr><th>#</th><th>Zeit</th><th>Einstellung</th><th>Was passiert</th><th>Ton und Text</th></tr></thead><tbody>${zeilen}</tbody></table></div>
<div class="vorlage-merkmale">
  <section class="block"><h3>Was das Video ausmacht</h3><ul>${vl.merkmale.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>
  <section class="block"><h3>Was wir übernehmen</h3><ul>${vl.uebernehmen.map((x) => `<li>${inline(x)}</li>`).join("")}</ul><h3 style="margin-top:1rem">Was wir anders machen</h3><ul>${vl.andersMachen.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>
</div></section>`;
  }).join("");
  const grundlagen = K.GRUNDLAGEN.map((g) => `<section class="block" id="g-${g.id}"><h3>${esc(g.titel)}</h3><ul>${g.punkte.map((p) => `<li>${inline(p)}</li>`).join("")}</ul></section>`).join("");
  const drehtage = K.DREHTAGE.map(
    (d) => `<article class="drehtag" id="tag-${anker(d.id)}"><h3><span class="vid">${esc(d.id)}</span> ${esc(d.name)}</h3>
<dl class="steckbrief eng"><div><dt>Wann</dt><dd>${esc(d.wann)}</dd></div><div><dt>Wo</dt><dd>${esc(d.wo)}</dd></div><div><dt>Wer</dt><dd>${esc(d.leute)}</dd></div></dl>
<p class="tagvideos">${d.videos.map((x) => { const id = x.split(" ")[0]; return K.VIDEOS.some((v) => v.id === id) ? `<a href="#${anker(id)}">${esc(x)}</a>` : `<span>${esc(x)}</span>`; }).join("")}</p>
<div class="zwei"><div><h4>Ablauf</h4><ul>${d.ablauf.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div><h4>Packliste</h4><ul>${d.packliste.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></div></article>`,
  ).join("");
  const phasen = K.TESTPLAN.phasen.map((p) => `<section class="block"><h3>${esc(p.titel)}</h3><ul>${p.punkte.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>`).join("");
  const kennzahlen = K.TESTPLAN.kennzahlen.map((k) => `<tr><th scope="row">${esc(k.name)}</th><td>${esc(k.formel)}</td><td>${esc(k.richtwert)}</td></tr>`).join("");
  const quellen = K.QUELLEN.map((q) => `<li><a href="${esc(q.url)}" rel="noopener" target="_blank">${esc(q.was)}</a></li>`).join("");
  const richtungen = K.RICHTUNGEN.map((r) => `<div class="richtung"><h3>${esc(r.name)}</h3><p class="kurz">${esc(r.kurz)}</p><p>${esc(r.hypothese)}</p><p class="risiko"><span class="etikett">Risiko</span>${esc(r.risiko)}</p><p class="anzahl">${K.VIDEOS.filter((v) => v.richtung === r.id).length} Videos</p></div>`).join("");

  return `<title>Drehbücher Winter 2026</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600&family=Schibsted+Grotesk:wght@400;500;600;700;800&display=swap">
<style>
/* Eine Lesespalte fürs Handy am Set; oben die Übersicht, dann Vorlage, Grundlagen,
   Kleidung, Drehtage, die Videos mit klebender Filterleiste, zum Schluss der Testplan.
   Farben und Schrift wie die App (web/app/globals.css): Signalrot, Russ, Schibsted Grotesk. */
:root {
  --bg: #faf7f6; --bg-alt: #f4efee; --flaeche: #ffffff; --flaeche-2: #f5f0ef; --linie: #e8dedc; --regel: #dacdca;
  --tinte: #1c1414; --tinte-weich: #3b3132; --grau: #62585a;
  --rot: #d92b20; --rot-flaeche: #d92b20; --auf-rot: #ffffff; --rot-toenung: #fbe4e1;
  --film: #1f1514; --auf-film: #f7efee; --zone-zu: #e9dfdd; --zone-frei: #ffffff;
  --schrift: "Schibsted Grotesk", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --mono: "IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --r-s: 10px; --r-m: 16px; --r-pille: 999px;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #1a0f0e; --bg-alt: #211514; --flaeche: #231715; --flaeche-2: #2b1e1c; --linie: #3a2a28; --regel: #4a3835;
    --tinte: #f7efee; --tinte-weich: #e2d4d2; --grau: #bba9a6;
    --rot: #ff5a4f; --rot-flaeche: #d92b20; --auf-rot: #ffffff; --rot-toenung: #3f1c19;
    --film: #120a09; --auf-film: #f7efee; --zone-zu: #3a2a28; --zone-frei: #2b1e1c;
    color-scheme: dark;
  }
}
:root[data-theme="dark"] {
  --bg: #1a0f0e; --bg-alt: #211514; --flaeche: #231715; --flaeche-2: #2b1e1c; --linie: #3a2a28; --regel: #4a3835;
  --tinte: #f7efee; --tinte-weich: #e2d4d2; --grau: #bba9a6;
  --rot: #ff5a4f; --rot-flaeche: #d92b20; --auf-rot: #ffffff; --rot-toenung: #3f1c19;
  --film: #120a09; --auf-film: #f7efee; --zone-zu: #3a2a28; --zone-frei: #2b1e1c;
  color-scheme: dark;
}
* { box-sizing: border-box; }
body { background: var(--bg); color: var(--tinte); font-family: var(--schrift); font-size: 16px; line-height: 1.55; margin: 0; }
.seite { max-width: 72rem; margin: 0 auto; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 1.5rem 4rem; }
a { color: var(--rot); text-underline-offset: 2px; }
a:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--rot); outline-offset: 2px; }
h1, h2, h3, h4 { text-wrap: balance; margin: 0; }
h1 { font-size: clamp(2rem, 6vw, 3.4rem); font-weight: 800; letter-spacing: -0.035em; line-height: 0.98; }
h2 { font-size: clamp(1.5rem, 3.6vw, 2.1rem); font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; margin-block: 3.2rem 1rem; padding-top: 1.2rem; border-top: 2px solid var(--tinte); }
h3 { font-size: 1.2rem; font-weight: 700; letter-spacing: -0.01em; line-height: 1.25; }
h4 { font-size: 0.78rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--grau); }
p, ul, ol, dl { margin: 0; }
ul, ol { padding-left: 1.2rem; }
li + li { margin-top: 0.35rem; }
.zahl, .tc, .vid { font-variant-numeric: tabular-nums; }
.seite p, .seite li, .seite dd, .seite pre { overflow-wrap: anywhere; }
.vid, .tc { font-family: var(--mono); font-weight: 600; font-size: 0.86em; }
.etikett { display: inline-block; font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--grau); margin-right: 0.5rem; }
.kopfbereich { display: grid; gap: 1rem; padding-block: 1rem 0.5rem; }
.kopfbereich .dach { display: flex; align-items: center; gap: 0.6rem; color: var(--grau); font-weight: 600; font-size: 0.9rem; }
.kopfbereich .dach .zeichen { width: 22px; height: 24px; fill: var(--auf-rot); background: var(--rot-flaeche); border-radius: 6px; padding: 3px; }
.kopfbereich .lead { max-width: 44rem; font-size: 1.08rem; color: var(--tinte-weich); }
.zahlen { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.zahlen span { background: var(--flaeche); border: 1px solid var(--linie); border-radius: var(--r-pille); padding: 0.3rem 0.8rem; font-size: 0.9rem; font-weight: 600; }
.zahlen b { font-weight: 800; }
.inhalt { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; margin-top: 1rem; font-weight: 600; font-size: 0.95rem; }
.tabelle { overflow-x: auto; border: 1px solid var(--linie); border-radius: var(--r-m); background: var(--flaeche); }
table { border-collapse: collapse; width: 100%; font-size: 0.92rem; }
th, td { text-align: left; vertical-align: top; padding: 0.55rem 0.75rem; border-bottom: 1px solid var(--linie); }
thead th { font-size: 0.72rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--grau); background: var(--flaeche-2); white-space: nowrap; }
tbody tr:last-child td, tbody tr:last-child th { border-bottom: 0; }
.richtungen { display: grid; grid-template-columns: repeat(auto-fit, minmax(13.5rem, 1fr)); gap: 0.75rem; }
.richtung { background: var(--flaeche); border: 1px solid var(--linie); border-radius: var(--r-m); padding: 1rem; display: grid; gap: 0.5rem; align-content: start; }
.richtung .kurz { font-weight: 700; }
.richtung .risiko, .richtung .anzahl { font-size: 0.92rem; color: var(--grau); }
.vorlage-merkmale { display: grid; grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr)); gap: 1.25rem; margin-top: 1.25rem; }
.block { display: grid; gap: 0.6rem; }
.grundlagen { display: grid; grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr)); gap: 1.6rem 2rem; }
.grundlagen .block ul { font-size: 0.96rem; }
.mit-bild { display: grid; grid-template-columns: minmax(0, 1fr) 15rem; gap: 2rem; align-items: start; }
@media (max-width: 760px) { .mit-bild { grid-template-columns: minmax(0, 1fr); } }
.sicher { margin: 0; display: grid; gap: 0.5rem; justify-items: center; }
.sicher svg { width: 100%; max-width: 15rem; height: auto; }
.sicher figcaption { font-size: 0.85rem; color: var(--grau); text-align: center; }
.s-grund { fill: var(--zone-frei); stroke: var(--regel); stroke-width: 6; }
.s-zu { fill: var(--zone-zu); }
.s-absender { fill: var(--rot-toenung); stroke: var(--rot); stroke-width: 4; }
.s-haken, .s-satz { fill: none; stroke: var(--tinte); stroke-width: 5; stroke-dasharray: 18 12; }
.s-t { fill: var(--grau); font: 600 46px var(--schrift); text-anchor: middle; }
.s-k { fill: var(--tinte); font: 700 40px var(--schrift); }
.s-mitte { text-anchor: middle; }
.farben { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-block: 0.5rem 1rem; }
.farbe { display: flex; align-items: center; gap: 0.5rem; background: var(--flaeche); border: 1px solid var(--linie); border-radius: var(--r-pille); padding: 0.3rem 0.8rem 0.3rem 0.35rem; font-size: 0.9rem; font-weight: 600; }
.farbe i { width: 1.4rem; height: 1.4rem; border-radius: 50%; border: 1px solid rgba(0,0,0,0.12); }
.drehtage { display: grid; gap: 1rem; }
.drehtag { background: var(--flaeche); border: 1px solid var(--linie); border-radius: var(--r-m); padding: 1rem 1.1rem; display: grid; gap: 0.8rem; }
.zwei { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 1rem 1.5rem; }
.zwei ul, .drehtag ul { font-size: 0.94rem; }
.tagvideos { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.tagvideos a, .tagvideos span { font-size: 0.84rem; font-weight: 600; border: 1px solid var(--linie); border-radius: var(--r-pille); padding: 0.15rem 0.6rem; background: var(--flaeche-2); color: var(--tinte); text-decoration: none; }
.tagvideos a:hover { border-color: var(--rot); }
.filterleiste { position: sticky; top: env(safe-area-inset-top, 0px); z-index: 5; background: var(--bg); padding-block: 0.6rem; border-bottom: 1px solid var(--linie); display: grid; gap: 0.45rem; }
body::before { content: ""; position: fixed; inset: 0 0 auto; height: env(safe-area-inset-top, 0px); z-index: 10; background: var(--bg); }
.filtergruppe { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
@media (max-width: 760px) { .filterleiste { position: static; } .video { scroll-margin-top: 1rem; } }
.filtergruppe .etikett { min-width: 4.6rem; }
.filter { font: 600 0.85rem var(--schrift); color: var(--tinte); background: var(--flaeche); border: 1px solid var(--regel); border-radius: var(--r-pille); padding: 0.28rem 0.75rem; cursor: pointer; }
.filter[aria-pressed="true"] { background: var(--tinte); color: var(--bg); border-color: var(--tinte); }
.filterstand { font-size: 0.85rem; color: var(--grau); }
.filterstand button { font: inherit; color: var(--rot); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.videos { display: grid; gap: 1.5rem; margin-top: 1.25rem; }
.video { background: var(--flaeche); border: 1px solid var(--linie); border-radius: var(--r-m); padding: 1.2rem 1.2rem 1.3rem; display: grid; gap: 1rem; scroll-margin-top: 12rem; }
.kopf { display: grid; gap: 0.35rem; }
.kennung { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; }
.kopf h3 { font-size: 1.6rem; font-weight: 800; letter-spacing: -0.025em; }
.eckdaten { display: flex; flex-wrap: wrap; gap: 0.3rem 0.9rem; color: var(--grau); font-size: 0.92rem; font-weight: 600; }
.pille { font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; border: 1px solid var(--regel); border-radius: var(--r-pille); padding: 0.1rem 0.55rem; color: var(--grau); }
.pille.rot { background: var(--rot-flaeche); border-color: var(--rot-flaeche); color: var(--auf-rot); }
.fortschritt:empty { display: none; }
.fortschritt { color: var(--tinte); }
.idee { font-size: 1.08rem; font-weight: 500; max-width: 48rem; }
.warum { color: var(--tinte-weich); max-width: 52rem; font-size: 0.96rem; }
.steckbrief { display: grid; grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr)); gap: 0.6rem 1.5rem; background: var(--flaeche-2); border-radius: var(--r-s); padding: 0.9rem 1rem; }
.steckbrief.eng { background: none; padding: 0; }
.steckbrief div { min-width: 0; }
.steckbrief dt { font-size: 0.7rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--grau); }
.steckbrief dd { margin: 0.15rem 0 0; font-size: 0.94rem; }
.steckbrief dd ul { padding-left: 1.05rem; }
.vorschau { display: flex; flex-wrap: wrap; gap: 0.75rem; }
.bild { margin: 0; display: grid; gap: 0.3rem; width: 6.4rem; }
.bild figcaption { font-size: 0.72rem; color: var(--grau); line-height: 1.25; }
.rahmen { position: relative; aspect-ratio: 9 / 16; max-width: 100%; border-radius: 10px; overflow: hidden; display: grid; place-items: center; padding: 0.4rem; }
.rahmen.film { background: radial-gradient(120% 80% at 30% 20%, #4a3a36 0%, var(--film) 70%); color: var(--auf-film); }
.rahmen.ende { background: var(--rot-flaeche); color: var(--auf-rot); align-content: center; gap: 0.35rem; }
.absender { position: absolute; top: 13%; left: 8%; display: flex; align-items: center; gap: 3px; }
.absender .zeichen { width: 8px; height: 9px; fill: var(--auf-film); }
.absender .wortmarke { height: 6px; width: auto; fill: var(--auf-film); }
.haken-vs { position: absolute; top: 22%; left: 8%; right: 20%; font-weight: 800; font-size: 0.56rem; line-height: 1.15; }
.satz-vs { font-weight: 600; font-size: 0.5rem; text-align: center; line-height: 1.2; }
.gross-vs { font-weight: 800; font-size: 0.78rem; line-height: 0.95; text-align: center; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.rahmen.film.sw { background: radial-gradient(120% 80% at 30% 20%, #5a5a5a 0%, #121212 70%); }
.stimme { display: grid; gap: 0.5rem; }
.stimme blockquote { margin: 0; padding: 0.2rem 0 0.2rem 1rem; border-left: 3px solid var(--tinte); display: grid; gap: 0.25rem; }
.stimme blockquote p { font-size: 1.12rem; font-weight: 600; letter-spacing: -0.01em; }
.gross-woerter { display: flex; flex-wrap: wrap; gap: 0.35rem; }
.gross-woerter span { font-weight: 800; font-size: 0.78rem; letter-spacing: 0.02em; background: var(--film); color: var(--auf-film); border-radius: 6px; padding: 0.15rem 0.45rem; }
.vorlagen { display: grid; gap: 2.4rem; }
.vorlage { display: grid; gap: 0.8rem; }
.vorlage-titel { font-size: 1.35rem; font-weight: 800; letter-spacing: -0.02em; }
.slam-vs { font-weight: 800; font-size: 0.88rem; line-height: 0.92; text-align: center; letter-spacing: -0.02em; }
.zeichen.gross { width: 1.9rem; height: 2.1rem; fill: var(--auf-rot); }
.wortmarke.gross { width: 4rem; height: auto; fill: var(--auf-rot); }
.ende-text { font-size: 0.5rem; font-weight: 600; }
.zeitleiste { position: relative; display: flex; gap: 2px; height: 1.7rem; margin-top: 0.4rem; }
.takt { flex-basis: 0; min-width: 0; background: var(--flaeche-2); border: 1px solid var(--regel); border-radius: 4px; font: 600 0.66rem var(--mono); color: var(--grau); display: grid; place-items: center; overflow: hidden; }
.takt.ist-slam { background: var(--film); color: var(--auf-film); border-color: var(--film); }
.takt.ist-ende { background: var(--rot-flaeche); color: var(--auf-rot); border-color: var(--rot-flaeche); }
.takt.ist-training { background: repeating-linear-gradient(135deg, var(--flaeche-2) 0 3px, var(--regel) 3px 5px); color: var(--tinte); }
.marke { position: absolute; top: -0.25rem; bottom: -0.25rem; width: 2px; background: var(--rot); }
.marke i { position: absolute; top: -1.15rem; left: 3px; font: 600 0.66rem var(--schrift); font-style: normal; color: var(--rot); white-space: nowrap; }
.marke.rechts i { left: auto; right: 3px; }
.zeitleiste:has(.marke) { margin-top: 1.4rem; }
.marke.hoch i { top: -2.15rem; }
.zeitleiste:has(.marke.hoch) { margin-top: 2.35rem; }
.skala { display: flex; justify-content: space-between; font: 500 0.7rem var(--mono); color: var(--grau); }
.shots { list-style: none; padding: 0; margin: 0; border-top: 1px solid var(--linie); }
.shot { display: grid; grid-template-columns: 2.4rem 6.2rem minmax(0, 1fr) minmax(0, 1.25fr); gap: 0.4rem 1rem; padding-block: 0.75rem; border-bottom: 1px solid var(--linie); margin: 0; }
.shot.endkarte { background: var(--rot-toenung); border-radius: var(--r-s); padding-inline: 0.5rem; border-bottom: 0; margin-top: 0.4rem; }
.haeckchen { display: flex; align-items: flex-start; gap: 0.3rem; cursor: pointer; }
.haeckchen input { width: 1.05rem; height: 1.05rem; margin: 0.2rem 0 0; accent-color: var(--tinte); }
.nr { font: 600 0.78rem var(--mono); color: var(--grau); padding-top: 0.15rem; }
.shot .tc { padding-top: 0.12rem; color: var(--tinte); }
.einst { font-weight: 700; }
.kamera { color: var(--grau); font-size: 0.9rem; margin-top: 0.15rem; }
.wasspalte { display: grid; gap: 0.3rem; }
.ton, .txt { font-size: 0.92rem; }
.txt { color: var(--tinte); }
.shot:has(input:checked) .bildspalte, .shot:has(input:checked) .wasspalte { opacity: 0.45; }
@media (max-width: 760px) {
  .shot { grid-template-columns: 2.4rem minmax(0, 1fr); }
  .shot .tc { grid-column: 2; grid-row: 1; }
  .shot .bildspalte, .shot .wasspalte { grid-column: 2; }
}
.texte { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 1rem 1.5rem; }
.varianten { display: grid; gap: 0.45rem; align-content: start; }
.varianten ol, .varianten ul { padding-left: 0; list-style: none; display: grid; gap: 0.35rem; }
.varianten li { margin: 0; font-size: 0.96rem; }
.varianten .vid { margin-right: 0.35rem; }
.runde-1, .runde-2 { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; margin-left: 0.3rem; }
.runde-1 { color: var(--rot); }
.runde-2 { color: var(--grau); }
.slam { font-weight: 800; font-size: 1.6rem; letter-spacing: -0.02em; line-height: 1; }
.regie ul { font-size: 0.96rem; display: grid; gap: 0.3rem; margin-top: 0.4rem; }
.regie li + li { margin-top: 0; }
.beschriftung { display: grid; gap: 0.4rem; }
.beschriftung .zeile { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.beschriftung pre { margin: 0; white-space: pre-wrap; word-break: break-word; font: 400 0.9rem/1.5 var(--schrift); background: var(--flaeche-2); border-radius: var(--r-s); padding: 0.8rem 0.9rem; }
.beschriftung pre.adresse { font: 500 0.8rem/1.45 var(--mono); }
.kopieren { font: 600 0.8rem var(--schrift); color: var(--tinte); background: var(--flaeche); border: 1px solid var(--regel); border-radius: var(--r-pille); padding: 0.25rem 0.8rem; cursor: pointer; }
.kopieren.ok { border-color: var(--tinte); }
.fuss { font-size: 0.92rem; color: var(--tinte-weich); }
.achtung { color: var(--tinte); }
.kennzahlen th[scope="row"] { white-space: nowrap; font-weight: 700; }
.quellen { columns: 2 20rem; column-gap: 2rem; font-size: 0.92rem; }
.quellen li { break-inside: avoid; }
.leer { display: none; color: var(--grau); padding: 1rem 0; }
.leer.sichtbar { display: block; }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
</style>
${SYMBOLE}
<div class="seite">
<header class="kopfbereich">
  <p class="dach">${zeichenSvg("zeichen")}Sniixx · Kampagne Winter 2026 · Stand ${esc(K.STAND)}</p>
  <h1>${K.VIDEOS.length} Drehbücher für Reels und Anzeigen</h1>
  <p class="lead">Nah am Runna-Film und am Video von kuuttiaku, dazu die Formate, die auf Instagram sonst am meisten holen. Jede Einstellung mit Zeit, Bild, Kamera, Handlung, Ton und Text, dazu Kleidung, Drehtage und der Plan, wie die Kampagne entscheidet, welche Richtung gewinnt.</p>
  <p class="zahlen"><span><b>${K.VIDEOS.length}</b> Videos</span>${SPORTARTEN.map((s) => `<span><b>${proSport[s]}</b> ${s}</span>`).join("")}<span><b>${K.RICHTUNGEN.length}</b> Richtungen</span><span><b>${K.DREHTAGE.length}</b> Drehtage</span><span><b>${K.RUNDE_1.length}</b> in Runde 1</span></p>
  <nav class="inhalt" aria-label="Inhalt"><a href="#uebersicht">Übersicht</a><a href="#vorlage">Vorlagen</a><a href="#grundlagen">Für jedes Video</a><a href="#kleidung">Kleidung</a><a href="#drehtage">Drehtage</a><a href="#videos">Videos</a><a href="#kampagne">Kampagne</a><a href="#quellen">Quellen</a></nav>
</header>

<h2 id="uebersicht">Übersicht</h2>
<div class="richtungen">${richtungen}</div>
<div class="tabelle" style="margin-top:1rem"><table><thead><tr><th>Video</th><th>Titel</th><th>Richtung</th><th>Sport</th><th>Länge</th><th>Drehtag</th><th>Runde</th></tr></thead><tbody>${uebersicht}</tbody></table></div>

<h2 id="vorlage">Die Vorlagen</h2>
<div class="vorlagen">${vorlagen}</div>

<h2 id="grundlagen">Für jedes Video</h2>
<div class="mit-bild"><div class="grundlagen">${grundlagen}</div>${sichererBereich()}</div>

<h2 id="kleidung">Kleidung</h2>
<p class="lead" style="max-width:48rem">${inline(K.KLEIDUNG.warum)}</p>
<p class="farben"><span class="farbe"><i style="background:#efe6d6"></i>Ecru oben</span><span class="farbe"><i style="background:#2b3242"></i>Navy, Anthrazit oder Schwarz unten</span><span class="farbe"><i style="background:#d92b20"></i>Signalrot: nur die Socken</span><span class="farbe"><i style="background:#f4f2ee"></i>helle Schuhe</span></p>
<div class="zwei">
  <section class="block"><h3>Grundgarderobe</h3><ul>${K.KLEIDUNG.grund.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>
  <section class="block"><h3>Je Sportart</h3><ul>${K.KLEIDUNG.sport.map((s) => `<li><strong>${esc(s.sport)}:</strong> ${inline(s.text)}</li>`).join("")}</ul><h3 style="margin-top:1rem">Nie</h3><ul>${K.KLEIDUNG.nie.map((x) => `<li>${inline(x)}</li>`).join("")}</ul><h3 style="margin-top:1rem">Mitbringen</h3><ul>${K.KLEIDUNG.mitbringen.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>
</div>

<h2 id="drehtage">Drehtage</h2>
<div class="drehtage">${drehtage}</div>

<h2 id="videos">Die Videos</h2>
<p style="max-width:52rem">«…» ist wörtlich, {{…}} füllst du nach dem Dreh aus dem, was wirklich passiert ist. Bei Satz und Haken gilt A in Runde 1, B und C sind die neuen Anfänge für Phase 2. Die Häkchen merkt sich nur dieses Gerät.</p>
<div class="filterleiste" role="region" aria-label="Filter">
  <div class="filtergruppe"><span class="etikett">Richtung</span>${richtungsKnoepfe}</div>
  <div class="filtergruppe"><span class="etikett">Sport</span>${sportKnoepfe}</div>
  <div class="filtergruppe"><span class="etikett">Drehtag</span>${tagKnoepfe}<button type="button" class="filter" data-gruppe="runde" data-wert="1" aria-pressed="false">nur Runde 1</button></div>
  <p class="filterstand" aria-live="polite"><span id="stand">${K.VIDEOS.length} von ${K.VIDEOS.length} Videos</span> · <button type="button" id="zuruecksetzen">alle zeigen</button></p>
</div>
<div class="videos">
${K.VIDEOS.map(videoKarte).join("\n")}
<p class="leer" id="leer">Kein Video passt zu diesen Filtern.</p>
</div>

<h2 id="kampagne">Kampagne: so testen wir</h2>
<div class="grundlagen">${phasen}</div>
<h3 style="margin-block:1.6rem 0.6rem">Kennzahlen</h3>
<div class="tabelle"><table class="kennzahlen"><thead><tr><th>Kennzahl</th><th>Formel</th><th>Richtwert</th></tr></thead><tbody>${kennzahlen}</tbody></table></div>
<div class="zwei" style="margin-top:1.6rem">
  <section class="block"><h3>Wann wir entscheiden</h3><ul>${K.TESTPLAN.regeln.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>
  <section class="block"><h3>Meta</h3><ul>${K.TESTPLAN.meta.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></section>
</div>

<h2 id="quellen">Quellen der Recherche</h2>
<p style="max-width:52rem;margin-bottom:0.8rem">Stand 25.11.2026. Herstellerzahlen (Virlo, Motion, Billo) sind nicht unabhängig geprüft. Instagram selbst war ohne Login nicht lesbar; die Zahlen stammen aus TikTok, YouTube und Artikeln.</p>
<ul class="quellen">${quellen}</ul>
</div>
<script>
(function () {
  var SPEICHER = "sx-drehbuch-winter-2026";
  function lies() { try { return JSON.parse(localStorage.getItem(SPEICHER) || "{}") || {}; } catch (e) { return {}; } }
  function schreib(d) { try { localStorage.setItem(SPEICHER, JSON.stringify(d)); } catch (e) {} }
  var daten = lies();
  daten.gedreht = daten.gedreht || {};
  daten.filter = daten.filter || {};

  // Häkchen pro Einstellung
  var kaesten = document.querySelectorAll(".haeckchen input");
  function fortschritt() {
    document.querySelectorAll(".fortschritt").forEach(function (el) {
      var id = el.getAttribute("data-video");
      var alle = document.querySelectorAll('.haeckchen input[data-key^="' + id + '/"]');
      var fertig = 0;
      alle.forEach(function (k) { if (k.checked) fertig++; });
      el.textContent = fertig ? fertig + " von " + alle.length + " gedreht" : "";
    });
  }
  kaesten.forEach(function (k) {
    k.checked = !!daten.gedreht[k.getAttribute("data-key")];
    k.addEventListener("change", function () {
      if (k.checked) daten.gedreht[k.getAttribute("data-key")] = 1; else delete daten.gedreht[k.getAttribute("data-key")];
      schreib(daten); fortschritt();
    });
  });
  fortschritt();

  // Filter
  var karten = Array.prototype.slice.call(document.querySelectorAll(".video"));
  var knoepfe = document.querySelectorAll(".filter");
  function anwenden() {
    var f = daten.filter;
    var sichtbar = 0;
    karten.forEach(function (k) {
      var ok = (!f.richtung || k.getAttribute("data-richtung") === f.richtung)
        && (!f.sport || k.getAttribute("data-sport") === f.sport)
        && (!f.drehtag || (" " + k.getAttribute("data-drehtag") + " ").indexOf(" " + f.drehtag + " ") >= 0 || k.getAttribute("data-drehtag") === "alle")
        && (!f.runde || k.getAttribute("data-runde") === f.runde);
      k.hidden = !ok;
      if (ok) sichtbar++;
    });
    knoepfe.forEach(function (b) { b.setAttribute("aria-pressed", String(f[b.getAttribute("data-gruppe")] === b.getAttribute("data-wert"))); });
    document.getElementById("stand").textContent = sichtbar + " von " + karten.length + " Videos";
    document.getElementById("leer").classList.toggle("sichtbar", sichtbar === 0);
  }
  knoepfe.forEach(function (b) {
    b.addEventListener("click", function () {
      var g = b.getAttribute("data-gruppe"), w = b.getAttribute("data-wert");
      daten.filter[g] = daten.filter[g] === w ? "" : w;
      schreib(daten); anwenden();
    });
  });
  document.getElementById("zuruecksetzen").addEventListener("click", function () { daten.filter = {}; schreib(daten); anwenden(); });
  anwenden();

  // Kopieren
  document.querySelectorAll(".kopieren").forEach(function (b) {
    b.addEventListener("click", function () {
      var ziel = document.getElementById(b.getAttribute("data-ziel"));
      var text = ziel.textContent;
      function markieren() { var r = document.createRange(); r.selectNodeContents(ziel); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = "Markiert"; }
      try {
        navigator.clipboard.writeText(text).then(function () { b.textContent = "Kopiert"; b.classList.add("ok"); setTimeout(function () { b.textContent = "Kopieren"; b.classList.remove("ok"); }, 1600); }, markieren);
      } catch (e) { markieren(); }
    });
  });

  // Ein Link auf ein Video zeigt es auch, wenn ein Filter es versteckt
  function zeigeAnker() {
    var id = location.hash.slice(1);
    var k = id && document.getElementById(id);
    if (k && k.classList.contains("video") && k.hidden) { daten.filter = {}; schreib(daten); anwenden(); k.scrollIntoView(); }
  }
  window.addEventListener("hashchange", zeigeAnker);
  zeigeAnker();
})();
</script>
`;
}

if (mdZiel) {
  fs.writeFileSync(mdZiel, markdown());
  console.log(`geschrieben: ${path.relative(process.cwd(), mdZiel)}`);
}
if (htmlZiel) {
  fs.mkdirSync(path.dirname(htmlZiel), { recursive: true });
  fs.writeFileSync(htmlZiel, html());
  console.log(`geschrieben: ${htmlZiel} (${Math.round(fs.statSync(htmlZiel).size / 1024)} KB)`);
}
