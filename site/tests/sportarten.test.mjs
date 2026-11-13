// Die Seiten je Sportart unter /trainingsplan (seit dem 12.11.2026, Entscheid
// des Inhabers: „ja das ist eine gute idee... mach das“).
//
// Die Zusagen:
// - jede Sportart der App hat genau eine Seite, und der Bau bricht, sobald
//   das nicht mehr stimmt (dieselbe Prüfung wie hier, lib/sportRegeln.ts);
// - nur „erprobt“ zeigt einen Satz zum Stand, und kein Text der Website
//   sagt, eine Sportart sei noch nicht getestet (Entscheid des Inhabers,
//   13.11.2026: „das mit dem noch nicht getestet raus“);
// - kein Verweis in einem Text zeigt auf eine Seite, die es nicht gibt;
// - im Export hat jede Sportart ihre Seite mit Titel, Foto, dem Weg ins
//   Konto, dem Stand bei „erprobt“ und Verweisen auf die anderen; die
//   Übersicht, die Kacheln der Startseite, die Fusszeile und die Sitemap
//   führen hin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trenneKopf } from "../lib/kopf.ts";
import { SPORT_SEITE, alleSeiten } from "../lib/navigation.ts";
import { BESCHREIBUNG_MAX, SEITENTITEL_MAX, SPORT_STAENDE, artikelAdressen, inAppReihenfolge, sportFehler } from "../lib/sportRegeln.ts";
import { fuelle, ZAHLEN } from "../lib/zahlen.ts";
import { appUrl } from "../lib/app.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = path.join(SITE, "out");
const ORDNER = path.join(SITE, "content", "sportarten");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";
const EXTRA = { app_url: appUrl() };

const lies = (...teile) => readFileSync(path.join(SITE, ...teile), "utf8");
const seite = (n) => readFileSync(path.join(OUT, n), "utf8");
// Der Text, wie ihn ein Besucher liest: ohne die leeren Kommentare, die
// React zwischen eine Zahl und ihr Wort setzt ("14<!-- --> Tage").
const entitaeten = (t) =>
  t
    .replace(/<!-- -->/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** Die Seiten, gelesen wie in lib/sportarten.ts — Kopf mit gefüllten Platzhaltern. */
function seiten() {
  return readdirSync(ORDNER)
    .filter((n) => n.endsWith(".md"))
    .map((n) => {
      const { kopf, text } = trenneKopf(readFileSync(path.join(ORDNER, n), "utf8"));
      const f = (name) => fuelle(kopf[name] ?? "", EXTRA).trim();
      return {
        slug: n.slice(0, -3),
        sportart: f("sportart"),
        titel: f("titel"),
        seitentitel: f("seitentitel"),
        beschreibung: f("beschreibung"),
        untertitel: f("untertitel"),
        kachel: f("kachel"),
        stand: f("stand"),
        hinweis: f("hinweis"),
        artikel: artikelAdressen(kopf.artikel),
        text: fuelle(text, EXTRA),
      };
    });
}

const inReihenfolge = () => inAppReihenfolge(seiten(), ZAHLEN.sportarten);

/** Das Foto je Sportart, aus der einen Zuordnung im Quelltext (components/grafik/Sportarten.tsx). */
function fotoZuordnung() {
  const roh = lies("components", "grafik", "Sportarten.tsx");
  const block = /const FOTO[^=]*=\s*\{([\s\S]*?)\n\};/.exec(roh)?.[1] ?? "";
  const m = {};
  for (const t of block.matchAll(/(?:"([^"]+)"|([A-Za-z]+)):\s*"(sport-[a-z]+)"/g)) m[t[1] ?? t[2]] = t[3];
  return m;
}

const GUT = {
  slug: "laufen",
  sportart: "Laufsport",
  titel: "Trainingsplan Laufen",
  seitentitel: "Trainingsplan Laufen: individuell, täglich angepasst",
  beschreibung: "Ein Trainingsplan fürs Laufen, der zwei Wochen voraus reicht und jeden Tag nachgerechnet wird.",
  untertitel: "Ein Satz unter dem Titel.",
  kachel: "Ein Satz auf der Karte.",
  stand: "erprobt",
};

// --- Die Regeln (reine Funktionen) ----------------------------------------

test("sportFehler: eine vollständige Seite je Sportart ist in Ordnung — eine fehlende, doppelte oder fremde nicht", () => {
  const rad = { ...GUT, slug: "rennrad", sportart: "Radsport", stand: "gebaut" };
  assert.deepEqual(sportFehler([GUT, rad], ["Laufsport", "Radsport"]), []);

  const fehlt = sportFehler([GUT], ["Laufsport", "Radsport"]);
  assert.equal(fehlt.length, 1);
  assert.match(fehlt[0], /„Radsport“ hat keine Seite/);

  const doppelt = sportFehler([GUT, { ...GUT, slug: "joggen" }, rad], ["Laufsport", "Radsport"]);
  assert.ok(doppelt.some((f) => /„Laufsport“ hat 2 Seiten: laufen, joggen/.test(f)), doppelt.join(" | "));

  const fremd = sportFehler([GUT, rad, { ...GUT, slug: "golf", sportart: "Golf" }], ["Laufsport", "Radsport"]);
  assert.ok(fremd.some((f) => /golf\.md: „Golf“ ist keine Sportart der App/.test(f)), fremd.join(" | "));
});

test("sportFehler: jedes Pflichtfeld, der Stand, die Länge von Titel und Beschreibung, die Adresse", () => {
  const nur = (aenderung) => sportFehler([{ ...GUT, ...aenderung }], ["Laufsport"]);
  for (const feld of ["titel", "seitentitel", "beschreibung", "untertitel", "kachel"]) {
    assert.ok(nur({ [feld]: "  " }).some((f) => f.includes(`das Feld ${feld} fehlt`)), `leeres Feld ${feld} fällt nicht auf`);
  }
  assert.ok(nur({ stand: "getestet" }).some((f) => /stand ist „getestet“/.test(f)), "ein unbekannter Stand fällt nicht auf");
  assert.deepEqual([...SPORT_STAENDE], ["erprobt", "gebaut"]);

  const genau = "x".repeat(SEITENTITEL_MAX);
  assert.deepEqual(nur({ seitentitel: genau }), [], `${SEITENTITEL_MAX} Zeichen sind erlaubt`);
  assert.ok(nur({ seitentitel: `${genau}x` }).some((f) => /seitentitel hat 54 Zeichen/.test(f)), "ein zu langer Titel fällt nicht auf");
  assert.equal(SEITENTITEL_MAX + " · Sniixx".length, 62, "mit der angehängten Marke genau die Grenze von tests/strukturdaten.test.mjs");
  assert.ok(nur({ seitentitel: "Trainingsplan Laufen von Sniixx" }).some((f) => /nennt die Marke/.test(f)), "die Marke im Seitentitel stünde doppelt im Suchergebnis");

  assert.ok(nur({ beschreibung: "y".repeat(BESCHREIBUNG_MAX + 1) }).some((f) => /beschreibung hat 161 Zeichen/.test(f)));
  assert.deepEqual(nur({ beschreibung: "y".repeat(BESCHREIBUNG_MAX) }), []);
  assert.ok(nur({ slug: "Trainingsplan Laufen" }).some((f) => /keine Adresse/.test(f)), "ein Dateiname mit Leerzeichen wäre eine kaputte Adresse");
});

test("Reihenfolge wie in der App, und die Artikel-Liste des Kopfs ohne Leeres und Doppeltes", () => {
  const a = [{ sportart: "Hyrox" }, { sportart: "Laufsport" }, { sportart: "Radsport" }];
  assert.deepEqual(
    inAppReihenfolge(a, ["Laufsport", "Radsport", "Hyrox"]).map((s) => s.sportart),
    ["Laufsport", "Radsport", "Hyrox"],
  );
  assert.deepEqual(artikelAdressen(" a-b, c ,, a-b "), ["a-b", "c"]);
  assert.deepEqual(artikelAdressen(undefined), []);
});

// --- Die Inhalte ----------------------------------------------------------

test("jede Sportart der App hat genau eine vollständige Seite — und der Bau prüft dasselbe", () => {
  const liste = seiten();
  assert.equal(liste.length, ZAHLEN.sportarten.length, "so viele Seiten wie Sportarten in der App");
  assert.deepEqual(sportFehler(liste, ZAHLEN.sportarten), []);
  // Der Bau ruft dieselbe Funktion und bricht mit ihren Befunden ab.
  const leser = lies("lib", "sportarten.ts");
  assert.ok(leser.includes("sportFehler(seiten, ZAHLEN.sportarten)"), "lib/sportarten.ts prüft die Seiten nicht mehr gegen die Sportarten der App");
  assert.match(leser, /if \(fehler\.length > 0\) throw new Error/, "lib/sportarten.ts bricht bei einem Befund nicht ab");
});

test("jede Seite hat Abschnitte mit Text, und keine wiederholt den Satz einer anderen im Kopf", () => {
  const liste = seiten();
  for (const s of liste) {
    const teile = s.text.split(/^## /m).slice(1);
    assert.ok(teile.length >= 4, `${s.slug}: nur ${teile.length} Abschnitte`);
    for (const t of teile) assert.ok(t.split("\n").slice(1).join("\n").trim().length > 120, `${s.slug}: der Abschnitt „${t.split("\n")[0]}“ ist fast leer`);
  }
  for (const feld of ["titel", "seitentitel", "beschreibung", "untertitel", "kachel"]) {
    const werte = liste.map((s) => s[feld]);
    assert.equal(new Set(werte).size, werte.length, `zwei Seiten mit demselben ${feld} — für Google wären es Doppel`);
  }
});

// Was am 13.11.2026 überall herauskam: Startseite, Seiten je Sportart und drei
// Artikel sagten, eine Sportart sei „noch von niemandem eine Saison lang
// gefahren“ oder nur drei seien „im Alltag getestet“.
const NOCH_NICHT_GETESTET = [
  /noch von niemandem/,
  /saison lang (gefahren|gespielt|trainiert)/,
  /noch nicht (im alltag )?(getestet|erprobt)/,
  /im alltag getestet sind/,
  /gebaut und geprüft, aber/,
];
const sagtNochNichtGetestet = (text) => {
  const t = text.toLowerCase().replace(/\s+/g, " ");
  return NOCH_NICHT_GETESTET.filter((m) => m.test(t)).map((m) => (t.match(m) ?? [""])[0]);
};

test("kein Text der Website sagt, eine Sportart sei noch nicht getestet", () => {
  // Die Prüfung erkennt die alten Sätze, sonst wäre sie hohl.
  for (const alt of [
    "Ehrlich dazu: Die Trainingslogik für diese Sportart ist gebaut und geprüft, aber noch von niemandem eine Saison lang gefahren.",
    "Ehrlich dazu: Im Alltag getestet sind heute Laufen, Rad und Motocross.",
    "Die Trainingslogik für Fussball ist bei Sniixx gebaut und geprüft, aber noch von niemandem eine ganze Saison lang gespielt.",
  ])
    assert.ok(sagtNochNichtGetestet(alt).length > 0, `nicht erkannt: ${alt}`);
  assert.deepEqual(sagtNochNichtGetestet("Im Alltag erprobt: In dieser Sportart wird heute mit Sniixx trainiert."), []);

  const texte = (dir, aus = []) => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (statSync(p).isDirectory()) texte(p, aus);
      else if (n.endsWith(".md")) aus.push(p);
    }
    return aus;
  };
  const liste = texte(path.join(SITE, "content"));
  assert.ok(liste.length >= 40, `nur ${liste.length} Texte gefunden — greift die Suche noch?`);
  const funde = liste.flatMap((d) => sagtNochNichtGetestet(readFileSync(d, "utf8")).map((f) => `${path.relative(SITE, d)}: „${f}“`));
  assert.deepEqual(funde, []);
});

test("nur „erprobt“ zeigt einen Satz zum Stand, „gebaut“ keinen", () => {
  const quelle = lies("app", "trainingsplan", "[sport]", "page.tsx");
  assert.match(quelle, /erprobt: "Im Alltag erprobt: [^"]+"/, "der Satz für „erprobt“ fehlt");
  assert.match(quelle, /gebaut: null/, "„gebaut“ zeigt wieder einen Satz");
  assert.ok(seiten().some((s) => s.stand === "erprobt") && seiten().some((s) => s.stand === "gebaut"), "beide Stände kommen vor — sonst prüft der Export nur einen");
});

test("die Artikel zum Weiterlesen gibt es, und kein Verweis in einem Text zeigt ins Leere", () => {
  const artikel = new Set(readdirSync(path.join(SITE, "content", "wissen")).filter((n) => n.endsWith(".md")).map((n) => n.slice(0, -3)));
  const sport = new Set(seiten().map((s) => s.slug));
  for (const s of seiten()) for (const a of s.artikel) assert.ok(artikel.has(a), `${s.slug}: der Artikel „${a}“ im Kopf existiert nicht`);

  const gibtEs = (ziel) => {
    const pfad = ziel.split("#")[0].replace(/\/+$/, "");
    if (pfad === "") return true;
    const w = /^\/wissen\/([a-z0-9-]+)$/.exec(pfad);
    if (w) return artikel.has(w[1]);
    const t = new RegExp(`^${SPORT_SEITE.pfad}/([a-z0-9-]+)$`).exec(pfad);
    if (t) return sport.has(t[1]);
    return existsSync(path.join(SITE, "app", pfad.slice(1), "page.tsx"));
  };
  const texte = (dir, aus = []) => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (statSync(p).isDirectory()) texte(p, aus);
      else if (n.endsWith(".md")) aus.push(p);
    }
    return aus;
  };
  const tot = [];
  let gezaehlt = 0;
  for (const datei of texte(path.join(SITE, "content"))) {
    for (const m of readFileSync(datei, "utf8").matchAll(/\]\((\/[^)\s]*)\)/g)) {
      gezaehlt++;
      if (!gibtEs(m[1])) tot.push(`${path.relative(SITE, datei)}: ${m[1]}`);
    }
  }
  assert.ok(gezaehlt >= 10, `nur ${gezaehlt} interne Verweise gefunden — greift die Suche noch?`);
  assert.deepEqual(tot, []);
});

// --- Der Export -----------------------------------------------------------

test("im Export: jede Sportart hat ihre Seite — Titel, Foto, Weg ins Konto, Stand bei „erprobt“, die anderen Sportarten", { skip: ohneBau }, () => {
  const liste = inReihenfolge();
  const foto = fotoZuordnung();
  const start = /rel="canonical" href="([^"]+)"/.exec(seite("index.html"))?.[1];
  assert.ok(start, "die Startseite hat ein canonical");
  for (const s of liste) {
    const datei = `trainingsplan/${s.slug}.html`;
    assert.ok(existsSync(path.join(OUT, datei)), `${datei} fehlt im Export`);
    const html = entitaeten(seite(datei));
    assert.match(html, new RegExp(`<h1[^>]*>${s.titel}</h1>`), `${s.slug}: der Titel steht nicht als h1`);
    assert.ok(html.includes(`<title>${s.seitentitel} · Sniixx</title>`), `${s.slug}: der Seitentitel fehlt`);
    assert.ok(foto[s.sportart], `${s.sportart}: kein Foto in der Zuordnung`);
    assert.match(html, new RegExp(`src="/fotos/${foto[s.sportart]}-\\d+\\.webp"`), `${s.slug}: das Foto ${foto[s.sportart]} fehlt`);
    // Zweimal auf der Seite selbst, dazu die Knöpfe der Kopfzeile.
    assert.ok((html.match(/\/login\?neu=1"/g) ?? []).length >= 4, `${s.slug}: der Weg ins Konto fehlt im Kopf oder am Ende der Seite`);
    assert.ok(html.includes(`${ZAHLEN.probezeit_tage} Tage kostenlos testen`), `${s.slug}: die Probezeit aus dem Code fehlt`);
    if (s.stand === "erprobt") assert.ok(html.includes("Im Alltag erprobt"), `${s.slug}: erprobt, aber die Seite sagt es nicht`);
    else assert.ok(!html.includes("Im Alltag erprobt"), `${s.slug}: gebaut, aber die Seite sagt „Im Alltag erprobt“`);
    assert.deepEqual(sagtNochNichtGetestet(html.replace(/<[^>]+>/g, " ")), [], `${s.slug}: die Seite sagt, die Sportart sei noch nicht getestet`);
    assert.ok(html.includes("Gut zu wissen"), `${s.slug}: der Abschnitt am Ende fehlt`);
    if (s.hinweis) assert.ok(html.includes(s.hinweis), `${s.slug}: der Hinweis aus dem Kopf fehlt auf der Seite`);
    assert.ok(html.includes("ersetzt keine Ärztin und keinen Arzt"), `${s.slug}: die Grenze zur Medizin fehlt`);
    for (const a of liste.filter((x) => x.slug !== s.slug)) {
      assert.ok(html.includes(`href="${SPORT_SEITE.pfad}/${a.slug}"`), `${s.slug}: kein Verweis auf ${a.slug}`);
    }
    assert.ok(!html.includes(`<a class="link-nav" href="${SPORT_SEITE.pfad}/${s.slug}"`), `${s.slug}: verweist unter „Weitere Sportarten“ auf sich selbst`);
    // Brotkrumen: Startseite, Sportarten, die Seite.
    const listen = [...seite(datei).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).filter((k) => k["@type"] === "BreadcrumbList");
    assert.equal(listen.length, 1, `${s.slug}: ${listen.length} BreadcrumbList`);
    assert.deepEqual(
      listen[0].itemListElement.map((e) => [e.name, e.item]),
      [
        ["Startseite", start],
        [SPORT_SEITE.titel, `${start}${SPORT_SEITE.pfad}`],
        [s.titel, `${start}${SPORT_SEITE.pfad}/${s.slug}`],
      ],
    );
  }
});

test("im Export: die Übersicht zeigt jede Sportart einmal als Karte, in der Reihenfolge der App", { skip: ohneBau }, () => {
  assert.ok(alleSeiten().some((s) => s.pfad === SPORT_SEITE.pfad), "/trainingsplan fehlt in der Seitenliste — ohne Eintrag fehlt die Seite in der Sitemap");
  const html = entitaeten(seite("trainingsplan.html"));
  const inhalt = html.slice(html.indexOf('<main id="inhalt"'), html.indexOf("</main>"));
  const karten = [...inhalt.matchAll(new RegExp(`href="${SPORT_SEITE.pfad}/([a-z0-9-]+)"`, "g"))].map((m) => m[1]);
  const liste = inReihenfolge();
  assert.deepEqual(karten, liste.map((s) => s.slug));
  for (const s of liste) {
    assert.ok(inhalt.includes(s.titel), `die Karte von ${s.slug} nennt den Titel nicht`);
    assert.ok(inhalt.includes(s.kachel), `die Karte von ${s.slug} nennt ihren Satz nicht`);
  }
  assert.ok((inhalt.match(/\/login\?neu=1"/g) ?? []).length >= 1, "die Übersicht hat keinen Weg ins Konto");
});

test("im Export: jede Kachel der Startseite führt auf ihre Sportart, und ein Knopf auf die Übersicht", { skip: ohneBau }, () => {
  const html = seite("index.html");
  const start = html.indexOf('<section id="fuer-wen"');
  assert.ok(start >= 0, "der Abschnitt „Für wen“ fehlt");
  const teil = html.slice(start, html.indexOf("</section>", start));
  const ziele = [...teil.matchAll(new RegExp(`href="${SPORT_SEITE.pfad}/([a-z0-9-]+)"`, "g"))].map((m) => m[1]);
  assert.deepEqual(ziele, inReihenfolge().map((s) => s.slug), "nicht jede Kachel führt auf ihre Seite, in der Reihenfolge der App");
  assert.ok(teil.includes(`href="${SPORT_SEITE.pfad}"`), "kein Verweis auf die Übersicht");
});

test("im Export: die Fusszeile jeder Seite führt zu den Sportarten, die Sitemap nennt Übersicht und jede Seite", { skip: ohneBau }, () => {
  const dateien = readdirSync(OUT, { recursive: true })
    .map((n) => String(n).split(path.sep).join("/"))
    .filter((n) => n.endsWith(".html") && !n.startsWith("_next/") && n !== "_not-found.html");
  assert.ok(dateien.length >= 25, `nur ${dateien.length} Seiten im Export`);
  const ohne = dateien.filter((n) => {
    const html = seite(n);
    const f = html.indexOf('aria-label="Seiten"');
    const fuss = f < 0 ? "" : html.slice(f, html.indexOf("</nav>", f));
    return (fuss.match(new RegExp(`href="${SPORT_SEITE.pfad}"`, "g")) ?? []).length !== 1;
  });
  assert.deepEqual(ohne, [], "in der Fusszeile fehlt der Verweis auf die Sportarten");

  const pfade = [...seite("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(pfade.includes(SPORT_SEITE.pfad), "/trainingsplan fehlt in der Sitemap");
  for (const s of seiten()) assert.ok(pfade.includes(`${SPORT_SEITE.pfad}/${s.slug}`), `${SPORT_SEITE.pfad}/${s.slug} fehlt in der Sitemap`);
});
