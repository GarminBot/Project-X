// Waechter fuer den Text eines Wissensartikels (seit 13.10.2026): was der
// SEO-Experte vorschlaegt, muss die Website bauen koennen.
//
// Seit die Website auch die Artikel mit ihren Platzhaltern fuellt
// (site/lib/wissen.ts → fuelle), bricht ein unbekannter {{name}} den GANZEN
// Build von sniixx.com — alleArtikel() laeuft in der Fusszeile jeder Seite.
// Und eine getippte Probezeit oder ein getippter Preis macht
// site/tests/zusagen.test.mjs rot. Beides lehnt jetzt der Katalog beim
// Vorschlag ab (lib/marketing/artikelText.ts), und github.ts prueft vor dem
// Commit noch einmal.
//
// Geprueft wird gegen die ECHTE Liste der Website (site/lib/zahlen.ts) — nicht
// gegen eine Abschrift. Rein: keine Datenbank, kein Netz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const SITE = join(WEB, "..", "site");

// Alle Importe VOR dem ersten test().
const T = await import("../lib/marketing/artikelText.ts");
const { eintragVon } = await import("../lib/marketing/aktionen.ts");
const { artikelDatei } = await import("../lib/marketing/plattformen/github.ts");
const { PREISLISTE } = await import("../lib/marketing/preisliste.ts");
const { werkzeugeFuer, werkzeugName } = await import("../lib/marketing/werkzeuge.ts");
const { ROLLE_VON } = await import("../lib/marketing/rollen.ts");
// site/lib/zahlen.ts liest die Zahlen aus web/ (process.cwd()/../web) — die Tests laufen in web/.
const Z = await import("../../site/lib/zahlen.ts");
const { trenneKopf } = await import("../../site/lib/kopf.ts");

/** Wie site/lib/inhalte.ts extraPlatzhalter: die Website fuellt mit app_url dazu. */
const EXTRA = { app_url: "https://app.sniixx.com" };
/** Genau das, was site/lib/wissen.ts mit jedem Artikel tut. */
const wieDieWebsite = (s) => Z.fuelle(s, EXTRA);

// Die drei Regeln aus site/tests/zusagen.test.mjs („Preise und Probezeit
// stehen im Markdown nur als Platzhalter, nie getippt“), woertlich.
const ZUSAGEN = [/\d+(?:[.,]\d+)?\s*CHF/, /\b\d+\s*Tage\s+kostenlos/i, /\b\d+\s*(zusätzliche|extra)?\s*Probetage/i];

const t = PREISLISTE.probezeitTage;
const SCHLUSS = `Du kannst Sniixx Coach ${T.PROBEZEIT_SATZ} testen, ohne Karte. Die Probezeit beginnt nach Abschluss der Einrichtung.`;
const NUTZLAST = {
  slug: "tapering-marathon",
  titel: "Tapering vor dem Marathon: so viel, so wenig",
  beschreibung: "Wie lange, wie stark und mit welcher Intensität du vor dem Marathon reduzierst — aus dem Referenzdokument, mit Regel-Nummern und Beispielwoche.",
  suchbegriff: "tapering marathon",
  markdown: `${"Zehn Tage vor dem Rennen sinkt der Umfang, die Intensität bleibt. ".repeat(45)}\n\n${SCHLUSS}`,
  regeln: ["R-31"],
  bild: "hero",
};
const schema = () => eintragVon("website.artikel").schema;
const fehlerVon = (n) => {
  const r = schema().safeParse(n);
  return r.success ? [] : r.error.issues.map((i) => ({ feld: i.path.join("."), text: i.message }));
};

test("jeder Platzhalter, den ein Artikel benutzen darf, kennt die Website — und der Satz ergibt die Probezeit aus dem Code", () => {
  assert.ok(T.ARTIKEL_PLATZHALTER.length >= 1);
  for (const n of T.ARTIKEL_PLATZHALTER) assert.ok(Object.hasOwn(Z.PLATZHALTER, n), `{{${n}}} steht nicht in site/lib/zahlen.ts PLATZHALTER — die Website braeche beim Bauen ab`);
  assert.equal(wieDieWebsite(T.PROBEZEIT_SATZ), `${t} Tage kostenlos`);
  assert.equal(Z.ZAHLEN.probezeit_tage, t, "App und Website lesen dieselbe Probezeit");
});

test("ein gueltiger Vorschlag geht durch — und die Website baut ihn: kein Abbruch, kein Platzhalter bleibt, kein Waechter schlaegt an", () => {
  assert.deepEqual(fehlerVon(NUTZLAST), []);
  const datei = artikelDatei({ ...NUTZLAST, datum: "2026-10-13" });
  const { kopf, text } = trenneKopf(datei);
  for (const s of [kopf.titel, kopf.beschreibung, text]) {
    const fertig = wieDieWebsite(s);
    assert.ok(!/\{\{|\}\}/.test(fertig), `Platzhalter stehen geblieben: ${fertig.slice(0, 80)}`);
    for (const r of ZUSAGEN) assert.ok(!r.test(s), `site/tests/zusagen schlaegt an: ${r}`);
  }
  assert.match(wieDieWebsite(text), new RegExp(`${t} Tage kostenlos testen`));
});

test("ein unbekannter Platzhalter scheitert am Vorschlag — nicht am Build von sniixx.com", () => {
  const bekannt = { ...Z.PLATZHALTER, ...EXTRA };
  for (const falsch of ["{{gibtsnicht}}", "{{probezeit}}", "{{Probezeit_Tage}}", "{{ probezeit_tage }}", "{{preis_monat}}", "{{app_url}}", "{{probezeit_tage}", "probezeit_tage}}"]) {
    const n = { ...NUTZLAST, markdown: `${NUTZLAST.markdown}\n\nTeste ${falsch} Tage.` };
    const f = fehlerVon(n);
    assert.ok(f.length > 0, `${falsch} ging durch das Schema`);
    assert.ok(f.every((x) => x.feld === "markdown"), JSON.stringify(f));
    assert.ok(f.some((x) => x.text.includes("{{probezeit_tage}}")), `die Meldung sagt nicht, was erlaubt ist: ${JSON.stringify(f)}`);
    // Gegenprobe: genau das haette die Website getroffen — Abbruch beim Bauen
    // (unbekannter Name) oder ein sichtbar stehengebliebenes {{ (zusagen-Waechter).
    const name = /^\{\{([a-z0-9_]+)\}\}$/.exec(falsch)?.[1];
    if (name && !Object.hasOwn(bekannt, name)) assert.throws(() => wieDieWebsite(n.markdown), /Unbekannter Platzhalter/);
    else if (!name) assert.match(wieDieWebsite(n.markdown), /\{\{|\}\}/);
  }
  // Auch in Titel und Beschreibung — die fuellt die Website genauso.
  assert.deepEqual(
    fehlerVon({ ...NUTZLAST, titel: "Tapering {{jahr}}: so viel, so wenig" }).map((x) => x.feld),
    ["titel"],
  );
  assert.deepEqual(
    fehlerVon({ ...NUTZLAST, beschreibung: `${NUTZLAST.beschreibung.slice(0, 130)} {{gibtsnicht}}` }).map((x) => x.feld),
    ["beschreibung"],
  );
});

test("Probezeit und Preise nie getippt: abgelehnt mit dem Satz, den das Modell schreiben soll — statt still umgeschrieben", () => {
  const b = PREISLISTE.bonusTage;
  const getippt = [
    `Teste Sniixx Coach ${t} Tage kostenlos.`,
    `Du kannst es ${t} Tage gratis ausprobieren.`,
    `Die ${t}-tägige Probezeit beginnt nach der Einrichtung.`,
    `Die Probezeit dauert ${t} Tage, ohne Karte.`,
    `Mit Empfehlung gibt es ${b} zusätzliche Probetage.`,
    `Das Abo kostet ${PREISLISTE.monatChf} CHF im Monat.`,
    `Im Jahr CHF ${PREISLISTE.jahrChf}.`,
  ];
  for (const s of getippt) {
    const f = T.artikelTextFehler(s);
    assert.ok(f.length > 0, `nicht abgelehnt: ${s}`);
    if (!/CHF/.test(s)) assert.ok(f.some((x) => x.includes(T.PROBEZEIT_SATZ)), `die Meldung nennt den Satz nicht: ${f}`);
    assert.ok(fehlerVon({ ...NUTZLAST, markdown: `${NUTZLAST.markdown}\n\n${s}` }).length > 0, `das Schema laesst durch: ${s}`);
  }
  // Jede Regel des Website-Waechters ist mit mindestens einem Fall abgedeckt.
  for (const r of ZUSAGEN) assert.ok(getippt.some((s) => r.test(s)), `kein Fall fuer ${r}`);
});

test("Trainingszahlen bleiben erlaubt — und die Artikel, die schon auf der Website stehen, gehen durch", () => {
  for (const s of [
    "Zehn Tage vor dem Rennen reduzierst du den Umfang um 40 bis 60 Prozent.",
    "Teste deine Schwelle alle 28 Tage neu, am besten auf derselben Strecke.",
    "Ein 7-tägiger Block mit drei harten Einheiten ist für Einsteiger zu viel.",
    "Die ersten 30 Tage nach dem Marathon läufst du nur locker.",
    "Zwei Ruhetage pro Woche sind kein Verlust, sondern gratis Erholung.",
    "Eine Einheit von 90 Minuten in Zone 1 kostet kaum Erholung.",
  ]) {
    assert.deepEqual(T.artikelTextFehler(s), [], s);
  }
  const ordner = join(SITE, "content", "wissen");
  const dateien = readdirSync(ordner).filter((f) => f.endsWith(".md"));
  assert.ok(dateien.length >= 2, "keine Artikel gefunden — greift die Suche noch?");
  for (const d of dateien) {
    const { kopf, text } = trenneKopf(readFileSync(join(ordner, d), "utf8"));
    for (const s of [kopf.titel ?? "", kopf.beschreibung ?? "", text]) assert.deepEqual(T.artikelTextFehler(s), [], `${d}: ${T.artikelTextFehler(s)}`);
  }
});

test("github.ts: eine vorher freigegebene Aktion mit „30 Tage kostenlos“ wird verlustfrei zum Platzhalter — alles andere geht nicht nach main", () => {
  const alt = artikelDatei({ ...NUTZLAST, markdown: `Teste ${t} Tage kostenlos. Oder ${t}  Tage   kostenlos.`, datum: "2026-10-13" });
  const { text } = trenneKopf(alt);
  assert.equal(text, "Teste {{probezeit_tage}} Tage kostenlos. Oder {{probezeit_tage}}  Tage   kostenlos.");
  assert.equal(wieDieWebsite(text), `Teste ${t} Tage kostenlos. Oder ${t}  Tage   kostenlos.`, "die Seite sagt dasselbe wie vorher");
  // Was sich nicht verlustfrei umschreiben laesst, schreibt github.ts nicht — die Aktion scheitert mit dem Grund.
  for (const [feld, wert] of [
    ["markdown", "Teste {{gibtsnicht}} heute."],
    ["markdown", `Teste ${t + 7} Tage kostenlos.`],
    ["markdown", `Teste 1${t} Tage kostenlos.`],
    ["markdown", `Das Abo kostet ${PREISLISTE.monatChf} CHF.`],
    ["titel", "Tapering {{jahr}}"],
    ["beschreibung", "Mit {{ probezeit_tage }} Tagen."],
  ]) {
    assert.throws(() => artikelDatei({ ...NUTZLAST, [feld]: wert, datum: "2026-10-13" }), /die Website nähme ihn nicht/, `${feld}: ${wert}`);
  }
});

test("Werkzeug, Auftrag und Anleitung sagen dem Modell denselben Satz", () => {
  const w = werkzeugeFuer("seo", 3, "takt").find((x) => x.definition.name === werkzeugName("website.artikel"));
  assert.ok(w, "der SEO-Experte hat kein vorschlag_website_artikel");
  assert.ok(w.definition.input_schema.properties.markdown.description.includes(T.PROBEZEIT_SATZ), "die Werkzeugbeschreibung nennt den Satz nicht");
  assert.ok(ROLLE_VON.seo.auftrag.includes(T.PROBEZEIT_SATZ), "der Auftrag des SEO-Experten nennt den Satz nicht");
  const seo = readFileSync(join(WEB, "..", "marketing-arbeiter", "rollen", "seo.md"), "utf8");
  assert.ok(seo.includes(T.PROBEZEIT_SATZ), "marketing-arbeiter/rollen/seo.md nennt den Satz nicht");
  // Und Marke & Recht verlangt im Artikel nicht die Zahl zurueck.
  assert.match(ROLLE_VON.recht.auftrag, /\{\{probezeit_tage\}\}/);
  assert.match(readFileSync(join(WEB, "..", "marketing-arbeiter", "rollen", "recht.md"), "utf8"), /\{\{probezeit_tage\}\}/);
});
