/**
 * Der Zeitraum-Schalter auf /analytics steht dort, wo er wirkt.
 *
 * Der Anlass (gemeldet am 20.09.2026): "was aendert sich, wenn ich dort die
 * zeit aendere? ich sehe auf den ersten blick kein grosser unterschied bei den
 * ersten zahlen oben?" — und das stimmte: die Kennzahlen oben sind
 * Momentaufnahmen von HEUTE (Fitness, Ermuedung und Form rechnen mit vollem
 * Anlauf ab der aeltesten Einheit, gemessen bitgleich ueber alle vier
 * Zeitraeume). Der Schalter stand trotzdem ganz oben daneben.
 *
 * Geprueft wird die ZUSAGE — die Auswahl sitzt beim ersten Abschnitt, den sie
 * veraendert, und springt beim Klicken nicht weg —, nicht eine Formulierung.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");

const stelle = (nadel, was) => {
  const i = seite.indexOf(nadel);
  assert.ok(i >= 0, `${was} nicht gefunden (${nadel})`);
  return i;
};

test("die Auswahl steht nicht mehr im Kopf, sondern im Trainingslast-Abschnitt", () => {
  const nav = stelle('aria-label="Zeitraum"', "die Zeitraum-Auswahl");
  const kopfEnde = stelle("</header>", "das Ende des Kopfbereichs");
  const last = stelle('id="last-titel"', "der Trainingslast-Abschnitt");
  const danach = stelle('id="wochen-titel"', "der Abschnitt nach der Trainingslast");
  assert.ok(nav > kopfEnde, "die Auswahl liegt hinter dem Kopfbereich");
  assert.ok(nav > last && nav < danach, "und innerhalb des Trainingslast-Abschnitts");
});

test("jeder Zeitraum-Link haelt die Seite an Ort und Stelle", () => {
  // Ohne Anker springt die Seite nach dem Klick nach oben — dorthin, wo sich
  // per Konstruktion nichts aendert. Genau der Eindruck, der gemeldet wurde.
  const nav = stelle('aria-label="Zeitraum"', "die Zeitraum-Auswahl");
  const ende = seite.indexOf("</nav>", nav);
  assert.ok(ende > nav, "die Auswahl ist ein geschlossener Block");
  const block = seite.slice(nav, ende);
  const hrefs = [...block.matchAll(/href=\{([^}]+)\}/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 0, "die Auswahl hat Links");
  for (const h of hrefs) assert.match(h, /#last-titel/, `dieser Link traegt keinen Anker: ${h}`);
});

test("der Untertitel verspricht den Zeitraum nicht mehr fuer die ganze Seite", () => {
  // Ab dem <header>, nicht ab Dateianfang: Abschnitte, die vor dem return als
  // Konstanten stehen (Prognose, Rad-Leistung — Reihenfolge je Sportart),
  // tragen ihren Zeitraum zu Recht und stehen nicht im Kopf.
  const kopf = seite.slice(stelle("<header", "der Kopfbereich"), stelle("</header>", "das Ende des Kopfbereichs"));
  assert.doesNotMatch(kopf, /\{zeitraumText\}/, "der Kopf behauptet keinen Zeitraum mehr");
  assert.match(kopf, /heutiger Stand/, "und sagt stattdessen, was oben steht");
});

test("das Jahresfenster rechnet Monate, die kuerzeren Wochen", () => {
  assert.match(seite, /const proMonat = wochen === 52/, "das Jahr ist der Sonderfall");
  assert.match(seite, /proMonat \? computeMonthlyVolume/, "und bekommt Monatsbalken");
  assert.doesNotMatch(seite, /Math\.min\(wochen, 26\)/, "der alte 26er-Deckel ist weg");
});

test("der Gewichts-Abschnitt nennt seine wirkliche Spanne", () => {
  // 90 Tage Mindestspanne bleiben (darunter hat eine Trendlinie keine
  // Aussage) — aber sie stehen jetzt in der Kopfzeile.
  assert.match(seite, /const gewichtTage = Math\.max\(fensterTage, 90\)/, "die Mindestspanne bleibt");
  const def = stelle("gewichtSpanneText =", "die Spannen-Beschriftung");
  const zeilenende = seite.indexOf(String.fromCharCode(10), def);
  assert.match(seite.slice(def, zeilenende), /Mindestspanne/, "im Sonderfall steht der Grund dabei");
  // Und sie muss AUCH ANGEZEIGT werden: eine Definition ohne Leser ist von
  // einer fehlenden nicht zu unterscheiden (in der Gegenprobe gefunden).
  const abschnitt = stelle('id="gewicht-titel"', "der Gewichts-Abschnitt");
  const metaAb = seite.indexOf("meta=", abschnitt);
  assert.ok(metaAb > abschnitt, "der Abschnitt hat eine Kopfzeile");
  assert.match(seite.slice(metaAb, metaAb + 400), /gewichtSpanneText/, "die Kopfzeile zeigt die Spanne");
});

test("der Abschnittstitel nennt, was die Balken zeigen", () => {
  // Selbst gefunden beim Ansehen: die Balken waren Monate, der Titel sagte
  // weiter "Woche für Woche". Ein Titel, der etwas anderes behauptet als das
  // Bild darunter, ist schlimmer als ein unspezifischer.
  assert.match(seite, /titel=\{proMonat \? "Monat für Monat" : "Woche für Woche"\}/);
});
