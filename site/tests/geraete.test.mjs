// Die Geraete auf der Website: verfuegbar oder bald, aus EINER Liste.
//
// Bis zum 29.10.2026 stand der Stand je Geraet getippt in content/ — „im
// Einsatz (Beta)“, „vorbereitet“, „beantragt“, „gebaut, aber noch bei
// niemandem in Betrieb“. Fynn: „es steht teilweise, dass es möglich ist zu
// verbinden, aber noch niemand das benutzt oder dass apple health beta ist...
// das ist falsch so“. Seither kommt der Stand aus web/lib/geraeteStand.ts:
// verfuegbar heisst, ein echtes Konto hat geliefert; alles andere ist bald.
//
// Die Website liest die Liste per Regex (lib/zahlen.ts), weil sie die Module
// der App nicht importieren kann. Dieser Test importiert sie und haelt die
// gelesene Liste an der echten — und die Texte an der Liste.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GERAETE, baldOhneBald, namenMitStand, suchworte } from "../../web/lib/geraeteStand.ts";
import { fuelle, PLATZHALTER, ZAHLEN } from "../lib/zahlen.ts";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { appUrl } from "../lib/app.ts";

const EXTRA = { app_url: appUrl() };
const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const CONTENT = path.join(SITE, "content");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "geraete.html")) ? false : "out/ fehlt — erst `npm run build`";

const roh = (rel) => readFileSync(path.join(CONTENT, rel), "utf8");
/** Der Text, wie er auf der Seite steht: Platzhalter gefuellt. */
const gerendert = (rel) => fuelle(roh(rel), EXTRA);

function alleTexte(dir = CONTENT, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) alleTexte(p, aus);
    else if (name.endsWith(".md")) aus.push(p);
  }
  return aus;
}

/**
 * Was ein Besucher nicht als Stand lesen soll. „im Einsatz“ gehoert dazu: es
 * war die erste Stufe einer Treppe, die es nicht mehr gibt, und es behauptet
 * Nutzung — Polar und Intervals.icu sind verfuegbar, aber nicht „im Einsatz“.
 */
const STANDWOERTER = [
  /(?<![a-zäöü])beta(?![a-zäöü])/i,
  /vorbereitet/i,
  /beantragt/i,
  /in betrieb/i,
  /bei niemandem/i,
  /noch niemand/i,
  /bei keinem/i,
  /gebaut, aber/i,
  /nicht freigeschaltet/i,
  /im einsatz/i,
];
const standWorte = (text) => STANDWOERTER.filter((w) => w.test(text)).map((w) => w.source);

test("die Website liest dieselbe Liste wie die App — Namen, Stufen und Folge", () => {
  // Faellt dieser Test, hat jemand die Form der Eintraege in
  // web/lib/geraeteStand.ts geaendert (name und stand muessen zuerst stehen),
  // und lib/zahlen.ts liest etwas anderes, als die App benutzt.
  assert.ok(GERAETE.length >= 10, `nur ${GERAETE.length} Eintraege importiert`);
  assert.deepEqual(ZAHLEN.geraete_verfuegbar, namenMitStand("verfuegbar"));
  assert.deepEqual(ZAHLEN.geraete_bald, namenMitStand("bald"));
  assert.ok(ZAHLEN.geraete_bald.length > 0, "keine Geraete unter Bald gelesen — dann waere {{geraete_bald}} leer");
});

test("die Platzhalter sind ganze Saetze: „A, B und C“", () => {
  const v = namenMitStand("verfuegbar");
  assert.equal(PLATZHALTER.geraete_verfuegbar, `${v.slice(0, -1).join(", ")} und ${v.at(-1)}`);
  const b = namenMitStand("bald");
  assert.equal(PLATZHALTER.geraete_bald, `${b.slice(0, -1).join(", ")} und ${b.at(-1)}`);
});

test("/geraete: die Tabelle nennt genau die verfuegbaren Geraete, in der Folge der Liste — ohne Spalte Stand", () => {
  const { einleitung } = abschnitte(trenneKopf(gerendert("geraete.md")).text);
  const zeilen = einleitung.split(/\r?\n/).filter((z) => z.startsWith("|"));
  assert.ok(zeilen.length >= 3, "die Tabelle unter dem Kopf fehlt");
  assert.doesNotMatch(zeilen[0], /Stand/, "die Tabelle hat wieder eine Spalte Stand");
  const namen = zeilen.slice(2).map((z) => z.split("|")[1].trim());
  assert.deepEqual(namen, namenMitStand("verfuegbar"));
});

test("/geraete: was bald kommt, steht unter der Tabelle — aus der Liste, nicht getippt", () => {
  const t = roh("geraete.md");
  assert.match(t, /\*\*Bald dazu:\*\* \{\{geraete_bald\}\}\./, "die Zeile „Bald dazu“ mit dem Platzhalter fehlt");
  // Getippt darf kein Geraet unter Bald dastehen: sonst bleibt es dort stehen,
  // wenn es in web/lib/geraeteStand.ts auf verfuegbar wechselt. In jeder
  // Schreibweise und unter jedem Namen („Whoop“, „Fitbit“ — Pruefer, 29.10.).
  for (const g of GERAETE.filter((x) => x.stand === "bald")) {
    for (const wort of suchworte(g)) {
      const muster = new RegExp(`(?<![a-zäöü])${wort.replace(/\s+/g, "[\\s-]")}`, "i");
      assert.ok(!muster.test(t), `content/geraete.md tippt „${wort}“ — nur ueber {{geraete_bald}}`);
    }
  }
});

test("die Texte zu Geraeten nennen keinen Stand ausser verfuegbar und bald", () => {
  for (const rel of ["geraete.md", path.join("faq", "geraete.md")]) {
    const treffer = standWorte(gerendert(rel));
    assert.deepEqual(treffer, [], `${rel}: ${treffer.join(", ")}`);
  }
});

test("keine Textdatei der Website nennt ein Geraet unter Bald, als liesse es sich verbinden", () => {
  // Ersetzt die Wortsperre fuer „suunto“ und „wahoo“ (tests/zusagen.test.mjs
  // bis zum 29.10.2026): gesperrt ist die Aussage, nicht der Name.
  const treffer = [];
  for (const datei of alleTexte()) {
    for (const t of baldOhneBald(fuelle(readFileSync(datei, "utf8"), EXTRA))) {
      treffer.push(`${path.relative(SITE, datei)}: ${t.name} — „${t.satz.slice(0, 90)}“`);
    }
  }
  assert.deepEqual(treffer, [], treffer.join("\n"));
});

test("GEGENPROBE: die Pruefung faengt ein Geraet, das als verfuegbar dasteht", () => {
  // Ohne diese Probe waere eine Pruefung, die nie etwas findet, von einer
  // richtigen nicht zu unterscheiden.
  assert.equal(baldOhneBald("Verbinde deine Suunto, und los geht es.").length, 1);
  assert.equal(baldOhneBald("| WHOOP, Oura | vorbereitet | gebaut und geprüft |").length, 2);
  assert.equal(baldOhneBald("Der Oura-Ring liefert direkt in deinen Plan.").length, 1, "Bindestrich");
  assert.deepEqual(baldOhneBald("Bald dazu: WHOOP, Oura und COROS."), []);
  assert.deepEqual(baldOhneBald("Suunto folgt demnächst."), []);
  // Die Faelle des Pruefers vom 29.10.: ein „bald“ hinten deckt nicht, was
  // vorn als verbindbar steht; Genitiv, Plural und Bindestrich zaehlen mit;
  // eine Abkuerzung beendet keinen Satz.
  assert.equal(baldOhneBald("COROS und Suunto verbindest du heute, bald auch WHOOP.").length, 2);
  assert.equal(baldOhneBald("Heute: Garmin, COROS; bald: Oura.").length, 1);
  assert.equal(baldOhneBald("WHOOPs Strain und Ouras Readiness.").length, 2);
  assert.deepEqual(baldOhneBald("Bald kommen weitere Uhren dazu, z. B. COROS und Suunto."), []);
  assert.deepEqual(baldOhneBald("WHOOP lässt sich noch nicht verbinden."), []);
  // Ein verfuegbares Geraet ist kein Treffer, auch ohne „bald“ — seit dem
  // 03.11.2026 auch Wahoo, Google Health (Fitbit), Zwift und MyWhoosh.
  assert.deepEqual(baldOhneBald("Verbinde Garmin oder Polar."), []);
  assert.deepEqual(baldOhneBald("Wahoo, Fitbit, Zwift und MyWhoosh verbindest du heute."), []);
});

// Seit dem 23.12.2026: Strava hat zehn Plaetze fuer die ganze App, alle sind
// vergeben, und mehr hat Strava zweimal abgelehnt. „Laedt deine Uhr zu Strava
// hoch, reicht das“ schickte neue Athleten an einen Knopf, den es nicht gibt.
const STRAVA_ALS_WEG = /(?<![a-zäöü])(über|zu|bleibt|bliebe|kommen über [^.]*)\s+Strava(?![a-zäöü])|Uhr, Strava|[a-zäöü], Strava(,| oder )/i;

test("kein Text der Website nennt Strava als Weg fuer neue Athleten, und /geraete nennt die begrenzten Plaetze", () => {
  const treffer = alleTexte().flatMap((datei) =>
    readFileSync(datei, "utf8")
      .split(/(?<=[.!?])\s+|\r?\n/)
      .filter((satz) => STRAVA_ALS_WEG.test(satz))
      .map((satz) => `${path.relative(SITE, datei)}: ${satz.slice(0, 100)}`),
  );
  assert.deepEqual(treffer, [], treffer.join("\n"));
  assert.match(roh("geraete.md"), /^\| Strava \|.*begrenzte Plätze/m, "die Tabelle nennt die begrenzten Plaetze nicht");
  assert.match(roh(path.join("faq", "geraete.md")), /Bei Strava sind die Plätze begrenzt/);
  assert.match(readFileSync(path.join(SITE, "app", "page.tsx"), "utf8"), /Strava: begrenzte Plätze\./, "die Zeile unter dem Hero");
  // Gegenprobe an den Saetzen, die bis dahin auf der Website standen.
  for (const alt of [
    "Lädt deine Uhr automatisch zu Strava hoch, reicht das als Weg für deine Trainings.",
    "Dann bliebe Strava als Weg für deine Trainings.",
    "Trainings kommen dann über Strava, Apple Health oder von Hand im Chat.",
    "Uhr, Strava, Kalender, Telegram oder WhatsApp",
    "Deine Fahrten kommen über Garmin, Strava, Wahoo oder Zwift.",
  ]) assert.match(alt, STRAVA_ALS_WEG);
});

test("die FAQ nennt heute und bald aus der Liste", () => {
  const t = roh(path.join("faq", "geraete.md"));
  assert.match(t, /\{\{geraete_verfuegbar\}\} lassen sich heute verbinden/);
  assert.match(t, /Bald kommen \{\{geraete_bald\}\} dazu/);
});

// Bis zum 01.12.2026 stand die Liste als vierte Zahl im Zahlenband der
// Startseite; seither als Zeile „Funktioniert mit …“ unter dem Hero.
test("die Zeile „Funktioniert mit“ unter dem Hero nennt die Liste aus der App", () => {
  const seite = readFileSync(path.join(SITE, "app", "page.tsx"), "utf8");
  assert.match(seite, /Funktioniert mit<\/span> \{`\$\{PLATZHALTER\.geraete_verfuegbar\}\.`\}/);
  assert.ok(!existsSync(path.join(CONTENT, "start", "geraete.md")), "content/start/geraete.md ist zurueck — die getippte Liste im_einsatz gibt es nicht mehr");
});

test("im Export: /geraete und die Startseite zeigen den Stand aus der Liste", { skip: ohneBau }, () => {
  // React setzt im Export „<!-- -->“ zwischen benachbarte Textteile.
  const text = (datei) =>
    readFileSync(path.join(OUT, datei), "utf8")
      .split("<!-- -->")
      .join("")
      .replace(/<script[\s\S]*?<\/script>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ");
  const geraete = text("geraete.html");
  assert.ok(geraete.includes(`Bald dazu: ${PLATZHALTER.geraete_bald}.`), "die Bald-Zeile steht nicht auf /geraete");
  assert.deepEqual(standWorte(geraete.slice(0, geraete.indexOf("Ohne Uhr"))), []);
  const start = text("index.html");
  assert.ok(start.includes(`Funktioniert mit ${PLATZHALTER.geraete_verfuegbar}.`), "die Zeile unter dem Hero nennt die Liste nicht");
  assert.ok(start.includes(`Bald kommen ${PLATZHALTER.geraete_bald} dazu.`), "die FAQ auf der Startseite nennt Bald nicht");
});
