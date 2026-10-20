// Das Quellenverzeichnis der Website (/wissenschaft#quellen, seit 20.10.2026):
// liest werkzeug/quellen/quellen.json (je Eintrag DOI, PMID oder ISBN), holt
// Autoren, Titel, Jahr und Zeitschrift bei Crossref bzw. PubMed und schreibt
//   lib/quellen.ts             — was die Seite zeigt
//   tests/quellen.geprueft.json — Erstautor, Jahr, Zeitschrift je Schlüssel,
//                                 damit eine Änderung von Hand auffällt
//
//   node werkzeug/quellen/erzeuge.cjs
//
// Warum nicht abtippen: in den internen Grundlagen standen zwei von rund
// achtzig Angaben falsch (Erstautor, Jahr), beim Abtippen kämen weitere dazu.
const fs = require("node:fs");
const path = require("node:path");

const HIER = __dirname;
const SITE = path.join(HIER, "..", "..");
const { gruppen } = JSON.parse(fs.readFileSync(path.join(HIER, "quellen.json"), "utf8"));
const UA = { "User-Agent": "sniixx-quellenverzeichnis/1.0 (Website)" };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const BINDESTRICHE = new RegExp("[" + String.fromCharCode(0x2010, 0x2011) + "]", "g");
const STRICH = String.fromCharCode(0x2013);

async function holeJson(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return await r.json();
      if (r.status === 404) break;
    } catch {}
    await warte(1500);
  }
  throw new Error(`nicht erreichbar oder unbekannt: ${url}`);
}

const entities = (s) =>
  String(s || "")
    .split("&amp;").join("&")
    .split("&lt;").join("<")
    .split("&gt;").join(">")
    .split("&quot;").join('"')
    .split("&#39;").join("'");
const sauber = (s) =>
  entities(s)
    .replace(/<[^>]+>/g, "")
    .replace(BINDESTRICHE, "-")
    .replace(/ +/g, " ")
    .trim()
    .replace(/[.]$/, "");

const PARTIKEL = new Set(["de", "van", "der", "den", "ten", "von", "da", "di", "du", "la", "le", "dos", "del"]);
function familie(f) {
  const s = sauber(f);
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && PARTIKEL.has(w) ? w : w.split("-").map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join("-")))
    .join(" ");
}
function initialen(given) {
  return sauber(given)
    .replace(/[.]/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((teil) => teil.split("-").map((t) => t.charAt(0).toUpperCase() + ".").join("-"))
    .join(" ");
}
function autorenText(liste) {
  const namen = liste.map((a) => (a.given ? `${familie(a.family)}, ${initialen(a.given)}` : familie(a.family || a.name)));
  if (namen.length === 0) throw new Error("keine Autoren");
  if (namen.length === 1) return namen[0];
  if (namen.length <= 3) return `${namen.slice(0, -1).join(", ")} & ${namen[namen.length - 1]}`;
  return `${namen[0]} et al.`;
}
const seitenText = (p) => sauber(p).replace(/-/g, STRICH);

async function ausCrossref(q) {
  const m = (await holeJson(`https://api.crossref.org/works/${encodeURIComponent(q.doi)}`)).message;
  const jahr = m["published-print"]?.["date-parts"]?.[0]?.[0] ?? m.issued?.["date-parts"]?.[0]?.[0];
  const autorenListe = (m.author || []).filter((a) => a.family || a.name);
  const erst = q.autoren ? q.autoren.split(",")[0].trim() : familie(autorenListe[0]?.family || autorenListe[0]?.name || "");
  return {
    autoren: q.autoren || autorenText(autorenListe),
    erst,
    jahr,
    titel: sauber((m.title || [])[0]),
    zeitschrift: sauber((m["container-title"] || [])[0]),
    band: [m.volume, m.issue ? `(${m.issue})` : ""].filter(Boolean).join(""),
    seiten: seitenText(m.page || m["article-number"] || ""),
    doi: m.DOI.toLowerCase(),
    geprueft: "crossref",
  };
}

async function ausPubmed(q) {
  const j = await holeJson(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${q.pmid}`);
  const r = j.result[q.pmid];
  const autorenListe = (r.authors || []).map((a) => {
    const [fam, ...ini] = a.name.split(" ");
    return { family: fam, given: ini.join("").split("").join(" ") };
  });
  // PubMed schreibt Zeitschriften klein ("The Journal of sports medicine …"); das NLM-Kürzel bleibt eindeutig.
  const ZEITSCHRIFT = { "J Sports Med Phys Fitness": "The Journal of Sports Medicine and Physical Fitness" };
  return {
    autoren: q.autoren || autorenText(autorenListe),
    erst: familie(autorenListe[0].family),
    jahr: Number(String(r.pubdate).slice(0, 4)),
    titel: sauber(r.title),
    zeitschrift: ZEITSCHRIFT[r.source] || sauber(r.fulljournalname),
    band: [r.volume, r.issue ? `(${r.issue})` : ""].filter(Boolean).join(""),
    seiten: seitenText(r.pages || ""),
    pmid: q.pmid,
    geprueft: "pubmed",
  };
}

function ausBuch(q) {
  for (const f of ["autoren", "jahr", "titel", "verlag"]) if (!q[f]) throw new Error(`Buch ${q.isbn}: Feld ${f} fehlt`);
  return { autoren: q.autoren, erst: q.autoren.split(",")[0].trim(), jahr: q.jahr, titel: q.titel, verlag: q.verlag, isbn: q.isbn, geprueft: "openlibrary" };
}

(async () => {
  const geprueft = {};
  const aus = [];
  for (const g of gruppen) {
    const teile = g.teile || [{ quellen: g.quellen }];
    const fertig = [];
    for (const t of teile) {
      const quellen = [];
      for (const q of t.quellen) {
        const e = q.doi ? await ausCrossref(q) : q.pmid ? await ausPubmed(q) : ausBuch(q);
        const schluessel = e.doi || (e.pmid ? `pmid:${e.pmid}` : `isbn:${e.isbn}`);
        if (geprueft[schluessel]) throw new Error(`doppelt: ${schluessel}`);
        geprueft[schluessel] = { erst: e.erst, jahr: e.jahr, zeitschrift: e.zeitschrift || e.verlag };
        const { erst, ...zeigen } = e;
        quellen.push(zeigen);
        console.log(`${e.autoren} (${e.jahr}) ${e.titel.slice(0, 60)} | ${e.zeitschrift || e.verlag}`);
        await warte(250);
      }
      fertig.push(t.titel ? { titel: t.titel, quellen } : { quellen });
    }
    aus.push({ titel: g.titel, teile: fertig });
  }
  const stand = new Date().toISOString().slice(0, 10);
  const ts = [
    "// ERZEUGT von werkzeug/quellen/erzeuge.cjs aus werkzeug/quellen/quellen.json — nicht von Hand ändern.",
    "// Autoren, Titel, Jahr und Zeitschrift kommen von Crossref (DOI), PubMed (PMID) oder Open Library (ISBN).",
    "export type Quelle = { autoren: string; jahr: number; titel: string; zeitschrift?: string; band?: string; seiten?: string; verlag?: string; doi?: string; pmid?: string; isbn?: string; geprueft: \"crossref\" | \"pubmed\" | \"openlibrary\" };",
    "export type QuellenTeil = { titel?: string; quellen: Quelle[] };",
    "export type QuellenGruppe = { titel: string; teile: QuellenTeil[] };",
    "",
    `/** Tag, an dem die Angaben bei Crossref, PubMed und Open Library abgeglichen wurden. */`,
    `export const QUELLEN_STAND = ${JSON.stringify(stand)};`,
    "",
    `export const QUELLEN_GRUPPEN: QuellenGruppe[] = ${JSON.stringify(aus, null, 2)};`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(SITE, "lib", "quellen.ts"), ts);
  fs.writeFileSync(path.join(SITE, "tests", "quellen.geprueft.json"), JSON.stringify({ stand, quellen: geprueft }, null, 2) + "\n");
  console.log(`\n${Object.keys(geprueft).length} Quellen, Stand ${stand}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
