// Die Wege zu den Wissensartikeln (seit 13.10.2026). Der Inhaber: „auch kann
// man diese Blogs noch nicht richtig finden, ausser man gibt oben exakt die
// richtige url ein“ — /wissen stand nur in der Fusszeile, kein Artikel
// verlinkte den naechsten. Seither fuehren vier Wege hin: das Menue oben
// (Desktop und Handy), „Aus dem Wissen“ auf der Startseite, „Weiterlesen“
// unter jedem Artikel und ein Abschnitt auf /wissenschaft. Die Sitemap nennt
// /wissen und jeden Artikel.
//
// Zwei Ebenen: die Regeln selbst (lib/navigation.ts `menue`,
// lib/wissenAuswahl.ts) mit null, einem und fuenf Artikeln — und nach dem
// Bauen der Export mit den Artikeln, die gerade im Repo liegen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trenneKopf } from "../lib/kopf.ts";
import { HAUPT_SEITEN, UEBER_SEITE, WISSEN_SEITE, menue } from "../lib/navigation.ts";
import { neuste, ordne, weitere } from "../lib/wissenAuswahl.ts";
import { artikelFoto } from "../lib/wissenBild.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WISSEN = path.join(SITE, "content", "wissen");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";
const lies = (rel) => readFileSync(path.join(SITE, rel), "utf8");

/**
 * Die veroeffentlichten Artikel, wie lib/wissen.ts sie liest (ohne titel,
 * gueltiges datum oder Text keiner) und ordnet (lib/wissenAuswahl.ts).
 */
function artikel() {
  if (!existsSync(WISSEN)) return [];
  const liste = readdirSync(WISSEN)
    .filter((f) => /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(f))
    .map((f) => ({ slug: f.slice(0, -3), ...trenneKopf(readFileSync(path.join(WISSEN, f), "utf8")) }))
    .filter((a) => a.kopf.titel && /^\d{4}-\d{2}-\d{2}$/.test(a.kopf.datum ?? "") && a.text)
    .map((a) => ({ ...a, titel: a.kopf.titel, datum: a.kopf.datum }));
  return ordne(liste);
}

/** Der Abschnitt mit dieser id, bis zu seinem Ende (die Abschnitte enthalten keine weiteren). */
function abschnitt(html, id) {
  const start = html.indexOf(`<section id="${id}"`);
  if (start < 0) return null;
  return html.slice(start, html.indexOf("</section>", start));
}

/** Die Artikel, auf die ein Stueck HTML verlinkt, in der Reihenfolge der Karten. */
const verlinkt = (html) => [...html.matchAll(/href="\/wissen\/([a-z0-9-]+)"/g)].map((m) => m[1]);

const htmlSeiten = () =>
  readdirSync(OUT, { recursive: true })
    .map((n) => String(n).split(path.sep).join("/"))
    .filter((n) => n.endsWith(".html") && !n.startsWith("_next/") && n !== "_not-found.html");

// --- Die Regeln ---------------------------------------------------------

test("das Menue: /wissen genau dann, wenn es Artikel gibt — die Hauptseiten bleiben die des Auftrags, „Über uns“ steht zuletzt", () => {
  assert.ok(!HAUPT_SEITEN.some((s) => s.pfad === "/wissen"), "/wissen gehoert nicht fest in die Hauptseiten, sonst steht es auch ohne Artikel im Menue");
  // „Über uns“ seit dem 18.10.2026 in der Kopfzeile (Entscheid Fynn), immer als letzter Punkt.
  assert.deepEqual(menue(false), [...HAUPT_SEITEN, UEBER_SEITE], "ohne Artikel: die Hauptseiten und „Über uns“");
  assert.deepEqual(menue(true), [...HAUPT_SEITEN, WISSEN_SEITE, UEBER_SEITE], "mit Artikeln: die Hauptseiten, Wissen, dann „Über uns“");
  assert.deepEqual(UEBER_SEITE, { pfad: "/ueber", titel: "Über uns" });
  assert.deepEqual(WISSEN_SEITE, { pfad: "/wissen", titel: "Wissen" });
  assert.equal(menue(true).filter((s) => s.pfad === "/wissen").length, 1);
});

test("Kopf- und Fusszeile fragen dieselbe Stelle, statt selbst zu zaehlen", () => {
  for (const datei of ["components/Kopf.tsx", "components/Fuss.tsx"]) {
    const roh = lies(datei);
    assert.ok(roh.includes("menueSeiten()"), `${datei} holt das Menue nicht aus menueSeiten()`);
    assert.ok(!roh.includes("alleArtikel"), `${datei} zaehlt die Artikel selbst — die Bedingung gehoert nach lib/wissen.ts`);
    assert.ok(!roh.includes('"/wissen"'), `${datei} traegt /wissen fest ein`);
    assert.ok(!/HAUPT_SEITEN\.map/.test(roh), `${datei} zeigt die Hauptseiten ohne Wissen`);
  }
  assert.ok(lies("lib/wissen.ts").includes("menue(alleArtikel().length > 0)"), "menueSeiten() entscheidet nicht mehr an der Zahl der Artikel");
});

test("die Auswahl: neuste zuerst, hoechstens drei, unter einem Artikel ohne ihn selbst", () => {
  const a = (slug, datum, titel = slug) => ({ slug, datum, titel });
  const fuenf = ordne([a("c", "2026-10-03"), a("a", "2026-10-01"), a("e", "2026-10-05"), a("d", "2026-10-04"), a("b", "2026-10-02")]);
  assert.deepEqual(
    fuenf.map((x) => x.slug),
    ["e", "d", "c", "b", "a"],
    "neuste zuerst",
  );
  assert.deepEqual(
    ordne([a("z", "2026-10-01", "Zonen"), a("h", "2026-10-01", "Halbmarathon")]).map((x) => x.slug),
    ["h", "z"],
    "am selben Tag nach dem Titel",
  );
  assert.deepEqual(
    neuste(fuenf, 3).map((x) => x.slug),
    ["e", "d", "c"],
  );
  assert.deepEqual(neuste([], 3), [], "ohne Artikel keine Karten — und damit kein Abschnitt");
  assert.deepEqual(
    weitere(fuenf, "e", 3).map((x) => x.slug),
    ["d", "c", "b"],
    "der neuste Artikel zeigt die drei naechsten",
  );
  assert.deepEqual(
    weitere(fuenf, "c", 3).map((x) => x.slug),
    ["e", "d", "b"],
    "ein Artikel in der Mitte: die neusten anderen, ohne sich selbst",
  );
  assert.deepEqual(
    weitere(ordne([a("b", "2026-10-02"), a("a", "2026-10-01")]), "b", 3).map((x) => x.slug),
    ["a"],
  );
  assert.deepEqual(weitere([a("allein", "2026-10-01")], "allein", 3), [], "nur ein Artikel: kein Weiterlesen");
});

// --- Der Export ---------------------------------------------------------

test("im Export: Wissen steht im Menue (Desktop und Handy) und in der Fusszeile jeder Seite — genau dann, wenn es Artikel gibt", { skip: ohneBau }, () => {
  const gibt = artikel().length > 0;
  const seiten = htmlSeiten();
  assert.ok(seiten.length >= 10, `nur ${seiten.length} Seiten im Export`);
  const falsch = [];
  for (const n of seiten) {
    const html = readFileSync(path.join(OUT, n), "utf8");
    const k = html.indexOf('<header class="kopf"');
    if (k < 0) {
      falsch.push(`${n}: keine Kopfzeile`);
      continue;
    }
    const kopf = html.slice(k, html.indexOf("</header>", k));
    const imKopf = (kopf.match(/href="\/wissen"/g) ?? []).length;
    // Einmal: seit dem 30.12.2026 steht das Menue nur noch im Aufklapper, vorher auch in der Zeile (components/Kopf.tsx).
    if (imKopf !== (gibt ? 1 : 0)) falsch.push(`${n}: ${imKopf}x /wissen in der Kopfzeile`);
    const f = html.indexOf('aria-label="Seiten"');
    const fuss = f < 0 ? "" : html.slice(f, html.indexOf("</nav>", f));
    const imFuss = (fuss.match(/href="\/wissen"/g) ?? []).length;
    if (imFuss !== (gibt ? 1 : 0)) falsch.push(`${n}: ${imFuss}x /wissen in der Fusszeile`);
  }
  assert.deepEqual(falsch, []);
});

// Seit dem 22.12.2026 steht vorne der Artikel aus content/start/wissen.md
// („Laufen zuerst“, Auftrag Fynn), dahinter die neusten zwei. Bis dahin waren es
// die neusten drei, und zuoberst stand „FTP steigern“.
test("im Export: die Startseite zeigt Joggen zuerst, dann die neusten zwei Artikel, und verweist auf alle", { skip: ohneBau }, () => {
  const liste = artikel();
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  const teil = abschnitt(html, "wissen");
  if (liste.length === 0) {
    assert.equal(teil, null, "ohne Artikel kein Abschnitt");
    return;
  }
  assert.ok(teil, "kein Abschnitt „Aus dem Wissen“ auf der Startseite");
  assert.ok(teil.includes("Aus dem Wissen"), "der Abschnitt nennt sich nicht „Aus dem Wissen“");
  const zuerst = /^zuerst: (\S+)$/m.exec(lies("content/start/wissen.md"))?.[1];
  const erwartet = [liste.find((a) => a.slug === zuerst), ...weitere(liste, zuerst, 2)];
  assert.ok(erwartet[0], `den Artikel „${zuerst}“ gibt es nicht`);
  assert.deepEqual(verlinkt(teil), erwartet.map((a) => a.slug), "nicht der feste Artikel und dahinter die neusten zwei");
  for (const a of erwartet) {
    const foto = artikelFoto({ bild: a.kopf.bild, suchbegriff: a.kopf.suchbegriff, titel: a.kopf.titel, slug: a.slug });
    assert.match(teil, new RegExp(`/fotos/${foto}-\\d+\\.webp`), `die Karte von ${a.slug} zeigt ihr Foto ${foto} nicht`);
  }
  assert.ok(teil.includes('href="/wissen"'), "kein Verweis auf alle Artikel");
  // Seit dem 01.12.2026 (Entscheid Fynn) nach Fragen und Team, vor dem
  // Schluss — vorher vor den Fragen. Sichtbar bleibt er (CLAUDE.md, „Wissensartikel nie ausser Sicht“).
  assert.ok(html.indexOf('<section id="wissen"') > html.indexOf('<section id="fragen"'), "der Abschnitt steht nicht nach den Fragen");
});

test("im Export: jeder Artikel endet mit „Weiterlesen“ — die anderen, hoechstens drei, neuste zuerst", { skip: ohneBau }, () => {
  const liste = artikel();
  for (const a of liste) {
    const html = readFileSync(path.join(OUT, "wissen", `${a.slug}.html`), "utf8");
    const teil = abschnitt(html, "weiterlesen");
    const erwartet = weitere(liste, a.slug, 3);
    if (erwartet.length === 0) {
      assert.equal(teil, null, `${a.slug}: der einzige Artikel zeigt ein leeres Weiterlesen`);
      continue;
    }
    assert.ok(teil, `${a.slug}: kein Abschnitt „Weiterlesen“`);
    assert.ok(teil.includes("Weiterlesen"), `${a.slug}: der Abschnitt heisst nicht „Weiterlesen“`);
    assert.deepEqual(verlinkt(teil), erwartet.map((x) => x.slug), `${a.slug}: nicht die anderen Artikel, neuste zuerst`);
    assert.ok(!verlinkt(teil).includes(a.slug), `${a.slug}: verweist auf sich selbst`);
    assert.ok(html.indexOf("</article>") < html.indexOf('<section id="weiterlesen"'), `${a.slug}: Weiterlesen steht nicht nach dem Artikel`);
  }
});

test("die Karten sind EINE Komponente: Uebersicht, Startseite und Weiterlesen", () => {
  for (const datei of ["app/wissen/page.tsx", "app/page.tsx", "app/wissen/[slug]/page.tsx"]) {
    const roh = lies(datei);
    assert.ok(roh.includes("<ArtikelKarten"), `${datei} setzt die Karten nicht ueber components/ArtikelKarten.tsx`);
    assert.ok(!/<Foto[^>]*a\.foto/.test(roh), `${datei} baut eine eigene Karte mit dem Artikelfoto`);
  }
});

test("im Export: /wissenschaft verweist auf die neusten Artikel — ohne Regelnummern", { skip: ohneBau }, () => {
  const liste = artikel();
  const html = readFileSync(path.join(OUT, "wissenschaft.html"), "utf8");
  const teil = abschnitt(html, "artikel");
  if (liste.length === 0) {
    assert.equal(teil, null, "ohne Artikel kein Abschnitt");
    return;
  }
  assert.ok(teil, "kein Abschnitt mit den Artikeln auf /wissenschaft");
  assert.ok(teil.includes('href="/wissen"'), "kein Verweis auf /wissen");
  const erwartet = neuste(liste, 5);
  assert.deepEqual(verlinkt(teil), erwartet.map((a) => a.slug), "nicht die neusten fuenf, neuste zuerst");
  // Die Trainingsgrundlagen sind seit dem 13.10.2026 intern: keine Regelnummer, kein Dokument.
  assert.doesNotMatch(teil, /(?<![\w-])RF?-\d{2}[a-z]?(?!\w)|Referenzdokument|Dokument/, "der Abschnitt nennt die internen Grundlagen");
});

test("im Export: die Sitemap nennt /wissen und jeden Artikel, nie den Platzhalter", { skip: ohneBau }, () => {
  const pfade = [...readFileSync(path.join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(pfade.includes("/wissen"), "/wissen fehlt in der Sitemap");
  for (const a of artikel()) assert.ok(pfade.includes(`/wissen/${a.slug}`), `/wissen/${a.slug} fehlt in der Sitemap`);
  assert.ok(!pfade.includes("/wissen/bald"), "der Platzhalter steht in der Sitemap");
});
