// Die Wissensartikel (seit 13.10.2026): jeder hat ein Foto, und es liegt
// wirklich unter public/fotos. Die ersten zwei standen live ohne Bild und als
// schmale Spalte am linken Rand — der Inhaber: „das darf nicht passieren“.
//
// Geprueft wird die Regel selbst (lib/wissenBild.ts: genannt, sonst nach dem
// Thema, sonst der Hero), jede Datei unter content/wissen, und — nach dem
// Bauen — der Export: jede Artikelseite und jede Karte der Uebersicht traegt
// ihr Foto, die Seite die genannte App-Ansicht, und der Text steht in der
// Lesespalte in der Mitte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { datumFeld, trenneKopf } from "../lib/kopf.ts";
import { ARTIKEL_APP_BILDER, ARTIKEL_FOTOS, artikelAppBild, artikelFoto } from "../lib/wissenBild.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const FOTOS = path.join(SITE, "public", "fotos");
const BILDER = path.join(SITE, "public", "bilder");
const WISSEN = path.join(SITE, "content", "wissen");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";

const fotoDa = (name) => readdirSync(FOTOS).some((f) => f.startsWith(`${name}-`) && /^\d+\.webp$/.test(f.slice(name.length + 1)));

function artikelDateien() {
  if (!existsSync(WISSEN)) return [];
  return readdirSync(WISSEN)
    .filter((f) => /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(f))
    .map((f) => ({ slug: f.slice(0, -3), ...trenneKopf(readFileSync(path.join(WISSEN, f), "utf8")) }));
}

test("jedes Foto der Artikel-Liste liegt unter public/fotos, jede App-Ansicht hell und dunkel unter public/bilder", () => {
  assert.ok(ARTIKEL_FOTOS.length >= 10, "die Liste der Artikel-Fotos ist leer oder unvollstaendig");
  for (const n of ARTIKEL_FOTOS) assert.ok(fotoDa(n), `${n}: kein Foto unter public/fotos`);
  for (const [n, alt] of Object.entries(ARTIKEL_APP_BILDER)) {
    for (const t of ["hell", "dunkel"]) assert.ok(existsSync(path.join(BILDER, `${n}-${t}.webp`)), `${n}-${t}.webp fehlt`);
    assert.ok(alt.length > 20, `${n}: Bildtext zu kurz`);
  }
});

test("die Regel: das genannte Foto, sonst nach dem Thema, sonst der Hero — nie keines", () => {
  assert.equal(artikelFoto({ bild: "panorama", titel: "Marathon" }), "panorama", "ein genanntes Foto gilt");
  assert.equal(artikelFoto({ bild: " geraete " }), "geraete", "Leerzeichen um den Namen stoeren nicht");
  // Unbekannt oder leer: nach dem Thema.
  assert.equal(artikelFoto({ bild: "gibts-nicht", titel: "Halbmarathon-Trainingsplan" }), "sport-laufsport");
  assert.equal(artikelFoto({ bild: "hero-hoch", suchbegriff: "laufen" }), "sport-laufsport", "hero-hoch ist kein Motiv, sondern der Hero im Hochformat");
  assert.equal(artikelFoto({ suchbegriff: "Trainingszonen Laufen" }), "sport-laufsport");
  assert.equal(artikelFoto({ suchbegriff: "langlauf skating technik" }), "sport-langlauf", "Langlauf vor Lauf");
  assert.equal(artikelFoto({ titel: "Triathlon: Wechsel vom Rad zum Laufen" }), "sport-triathlon", "Triathlon vor Rad und Lauf");
  assert.equal(artikelFoto({ titel: "Hyrox Training in der Schweiz" }), "sport-hyrox");
  assert.equal(artikelFoto({ slug: "mtb-intervalle" }), "sport-mountainbike");
  assert.equal(artikelFoto({ titel: "Rennrad: FTP bestimmen" }), "sport-radsport");
  assert.equal(artikelFoto({ titel: "Velo im Winter" }), "sport-radsport");
  assert.equal(artikelFoto({ titel: "Fussball und Ausdauer" }), "sport-fussball");
  assert.equal(artikelFoto({ titel: "Krafttraining für Ausdauersportler" }), "sport-fitness");
  assert.equal(artikelFoto({ titel: "Motocross: Kondition für den Lauf" }), "sport-motocross");
  // „rad“ nur am Wortanfang: Grad und gerade sind kein Velo.
  assert.equal(artikelFoto({ titel: "Ein Grad zu warm, gerade richtig" }), "hero");
  assert.equal(artikelFoto({ titel: "Schlaf und Erholung" }), "hero", "ohne Thema der Hero");
  assert.equal(artikelFoto({}), "hero", "ohne alles der Hero");
  for (const a of [{}, { bild: "x" }, { titel: "Laufen" }, { titel: "Rad" }]) assert.ok(fotoDa(artikelFoto(a)), "jede Wahl der Regel liegt als Datei vor");
});

test("die App-Ansicht: nur eine bekannte, mit Bildtext — sonst keine", () => {
  assert.deepEqual(artikelAppBild("plan-saison"), { name: "plan-saison", alt: ARTIKEL_APP_BILDER["plan-saison"] });
  assert.equal(artikelAppBild("plan-woche-hell.webp")?.name, "plan-woche", "mit Thema und Endung genannt");
  assert.equal(artikelAppBild("chat-zahl"), null, "chat-zahl gehoert zum Paar mit derselben Zahl, nicht in einen Artikel");
  assert.equal(artikelAppBild("toString"), null, "kein geerbter Name");
  assert.equal(artikelAppBild(""), null);
  assert.equal(artikelAppBild(undefined), null);
});

test("Datumsfelder des Kopfs: datum und geaendert gehen durch dieselbe Pruefung, und die nimmt nur JJJJ-MM-TT", () => {
  // Am 12.11.2026 stand fuer `geaendert` eine zweite Pruefung ohne Backslashes
  // in lib/wissen.ts: sie nahm "dddd-dd-dd" an und jedes echte Datum nicht.
  assert.equal(datumFeld("2026-11-10"), "2026-11-10");
  assert.equal(datumFeld("dddd-dd-dd"), null, "Buchstaben sind kein Datum — fehlen der Pruefung die Backslashes?");
  assert.equal(datumFeld("10.11.2026"), null);
  assert.equal(datumFeld("2026-11-10T08:00"), null, "nur das Datum, keine Uhrzeit");
  assert.equal(datumFeld(""), null);
  assert.equal(datumFeld(undefined), null);
  // Beide Felder lesen die eine Funktion; eine zweite Regex daneben waere die
  // Stelle, an der es wieder auseinanderlaeuft.
  const quelle = readFileSync(path.join(SITE, "lib", "wissen.ts"), "utf8");
  assert.match(quelle, /datumFeld\(kopf\.datum\)/, "datum geht nicht durch datumFeld");
  assert.match(quelle, /datumFeld\(kopf\.geaendert\)/, "geaendert geht nicht durch datumFeld");
  assert.doesNotMatch(quelle, /d\{4\}-\\?d\{2\}/, "lib/wissen.ts prueft ein Datum mit einer eigenen Regex");
});

test("ein Artikel nennt als Platzhalter nur die Probezeit — Preise stehen auf /preise, nicht im Artikel", () => {
  // web/lib/marketing/artikelText.ts haelt das fuer die SEO-Rolle fest. Ein von
  // Hand geschriebener Artikel ging daran vorbei: {{preis_monat}} fuellt die
  // Website klaglos, der Bau bricht nur bei einem UNBEKANNTEN Namen ab
  // (Gegenprobe des Testers, 12.11.2026).
  const liste = artikelDateien();
  assert.ok(liste.length >= 1, "kein Artikel gefunden — greift die Suche noch?");
  for (const a of liste) {
    const alles = `${Object.values(a.kopf).join("\n")}\n${a.text}`;
    const fremd = [...alles.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi)].map((m) => m[1]).filter((n) => n !== "probezeit_tage");
    assert.deepEqual(fremd, [], `${a.slug}: Platzhalter ${fremd.join(", ")} — erlaubt ist nur {{probezeit_tage}}`);
  }
});

test("kein Wissensartikel und keine Sportart-Seite uebernimmt Wortlaut aus den internen Grundlagen", () => {
  // Die Marketing-Pruefung der App sperrt jede woertliche Uebernahme ab acht
  // Woertern am Stueck (web/lib/marketing/grundlagenSchutz.ts). Ein von Hand
  // geschriebener Text geht an ihr vorbei. Am 12.11.2026 standen in zwei von
  // zwoelf Entwuerfen Saetze der Grundlagen fast wortgleich: die Zahlen zu
  // Verletzungen im Fussball-Artikel und eine Kraftregel im Hyrox-Artikel.
  // Dieselbe Schwelle und dieselbe Normalisierung wie dort.
  const wurzel = path.resolve(SITE, "..");
  const schutz = readFileSync(path.join(wurzel, "web", "lib", "marketing", "grundlagenSchutz.ts"), "utf8");
  const ab = Number(/WOERTLICH_AB = (\d+)/.exec(schutz)?.[1]);
  assert.ok(ab >= 6 && ab <= 12, "WOERTLICH_AB steht nicht mehr in grundlagenSchutz.ts");
  const woerter = (t) =>
    t
      .toLowerCase()
      .normalize("NFC")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(" ")
      .filter(Boolean);
  const docs = path.join(wurzel, "web", "docs");
  const quellen = readdirSync(docs).filter((f) => /^TRAININGSWISSENSCHAFT.*\.md$/.test(f));
  assert.ok(quellen.length >= 2, "die Grundlagen unter web/docs sind nicht mehr zu finden");
  const dw = woerter(quellen.map((f) => readFileSync(path.join(docs, f), "utf8")).join("\n"));
  const schindeln = new Set();
  for (let i = 0; i + ab <= dw.length; i++) schindeln.add(dw.slice(i, i + ab).join(" "));
  assert.ok(schindeln.size > 20000, "die Grundlagen sind fast leer gelesen");
  const uebernommen = (text) => {
    const w = woerter(text);
    const funde = new Set();
    for (let i = 0; i + ab <= w.length; i++) {
      const g = w.slice(i, i + ab).join(" ");
      if (schindeln.has(g)) funde.add(g);
    }
    return [...funde];
  };
  // Selbstprobe: ein Stueck aus den Grundlagen wird erkannt, auch mit anderer Zeichensetzung.
  const probe = dw.slice(5000, 5000 + ab + 2).join(", ");
  assert.ok(uebernommen(`Vorher. ${probe.toUpperCase()}! Nachher.`).length >= 1, "die Pruefung erkennt einen uebernommenen Satz nicht");
  assert.deepEqual(uebernommen("Der lange Lauf bleibt ruhig und wächst mit Mass, Woche für Woche ein wenig."), []);

  const treffer = [];
  let gelesen = 0;
  for (const ordner of ["wissen", "sportarten"]) {
    const dir = path.join(SITE, "content", ordner);
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      gelesen++;
      for (const g of uebernommen(readFileSync(path.join(dir, f), "utf8"))) treffer.push(`${ordner}/${f}: «${g}»`);
    }
  }
  assert.ok(gelesen >= 20, `nur ${gelesen} Texte gelesen — greift die Suche noch?`);
  assert.deepEqual(treffer, [], `Wortlaut aus den internen Grundlagen (ab ${ab} Wörtern am Stück):\n${treffer.join("\n")}`);
});

test("jeder Artikel unter content/wissen hat ein Foto, das es gibt, und nennt es ausdruecklich", () => {
  const liste = artikelDateien();
  for (const a of liste) {
    // Die Regel faengt einen fehlenden Kopf auf — aber ein Artikel im Repo
    // waehlt sein Bild selbst, damit es nicht vom Zufall eines Wortes abhaengt.
    assert.ok(a.kopf.bild, `${a.slug}: kein bild im Kopf`);
    assert.ok(ARTIKEL_FOTOS.includes(a.kopf.bild), `${a.slug}: bild „${a.kopf.bild}“ ist kein Foto der Liste`);
    const foto = artikelFoto({ bild: a.kopf.bild, suchbegriff: a.kopf.suchbegriff, titel: a.kopf.titel, slug: a.slug });
    assert.ok(fotoDa(foto), `${a.slug}: ${foto} liegt nicht unter public/fotos`);
    // trenneKopf schreibt Feldnamen klein.
    if (a.kopf.appbild) assert.ok(artikelAppBild(a.kopf.appbild), `${a.slug}: appBild „${a.kopf.appbild}“ ist keine App-Ansicht der Liste`);
  }
});

test("die Sitemap nennt bei einem geaenderten Artikel das Aenderungsdatum, sonst das Erscheinungsdatum", { skip: ohneBau }, () => {
  // Bis zum 13.11.2026 stand dort immer `datum`: sechs am Vortag geaenderte
  // Artikel meldeten Google den 12.11., obwohl die strukturierten Daten den
  // 13.11. nannten.
  const karte = readFileSync(path.join(OUT, "sitemap.xml"), "utf8");
  const liste = artikelDateien().filter((a) => a.kopf.titel && datumFeld(a.kopf.datum));
  assert.ok(liste.some((a) => datumFeld(a.kopf.geaendert)), "kein Artikel mit geaendert — der Test prueft dann nur die eine Haelfte");
  for (const a of liste) {
    const soll = datumFeld(a.kopf.geaendert) ?? datumFeld(a.kopf.datum);
    const m = new RegExp(`<loc>[^<]*/wissen/${a.slug}</loc>\\s*<lastmod>([^<]+)</lastmod>`).exec(karte);
    assert.ok(m, `${a.slug}: kein Eintrag mit lastmod in der Sitemap`);
    assert.equal(m[1].slice(0, 10), soll, `${a.slug}: lastmod ${m[1]} statt ${soll}`);
  }
});

test("der Export: jede Artikelseite mit ihrem Foto im Kopf und der Lesespalte, die Uebersicht mit einem Foto je Karte", { skip: ohneBau }, () => {
  const liste = artikelDateien().filter((a) => a.kopf.titel && /^\d{4}-\d{2}-\d{2}$/.test(a.kopf.datum ?? ""));
  assert.ok(liste.length >= 1, "kein Artikel gefunden — greift die Suche noch?");
  const uebersicht = readFileSync(path.join(OUT, "wissen.html"), "utf8");
  for (const a of liste) {
    const foto = artikelFoto({ bild: a.kopf.bild, suchbegriff: a.kopf.suchbegriff, titel: a.kopf.titel, slug: a.slug });
    const html = readFileSync(path.join(OUT, "wissen", `${a.slug}.html`), "utf8");
    assert.match(html, new RegExp(`src="/fotos/${foto}-\\d+\\.webp"`), `${a.slug}: das Foto ${foto} fehlt im Kopf`);
    assert.match(html, /<h1[^>]*>/, `${a.slug}: kein Titel`);
    // Die Lesespalte in der Mitte — nicht wieder links im Raster.
    assert.ok(html.includes("mx-auto w-full max-w-[47rem]"), `${a.slug}: der Text steht nicht in der Lesespalte`);
    // Keine Regelnummer, kein Dokument: die Trainingsgrundlagen sind seit dem
    // 13.10.2026 intern (tests/zusagen.test.mjs prueft die Quellen, hier der Export).
    assert.doesNotMatch(html, /(?<![\w-])RF?-\d{2}[a-z]?(?!\w)|Steht auf (der|den) Regel|Referenzdokument/, `${a.slug}: nennt die internen Grundlagen`);
    const app = artikelAppBild(a.kopf.appbild);
    if (app) {
      // Nur die dunkle Fassung: die Website ist seit dem 22.12.2026 immer schwarz (components/Bild.tsx).
      assert.ok(html.includes(`/bilder/${app.name}-dunkel.webp`), `${a.slug}: die App-Ansicht ${app.name} fehlt`);
      assert.ok(html.includes("App-Ansicht aus dem Demo-Konto"), `${a.slug}: die App-Ansicht ohne Hinweis`);
    }
    // Die Karte der Uebersicht zeigt dasselbe Foto und verlinkt den Artikel.
    assert.ok(uebersicht.includes(`href="/wissen/${a.slug}"`), `/wissen: keine Karte fuer ${a.slug}`);
    assert.match(uebersicht, new RegExp(`/fotos/${foto}-\\d+\\.webp`), `/wissen: die Karte von ${a.slug} zeigt ihr Foto ${foto} nicht`);
  }
});
