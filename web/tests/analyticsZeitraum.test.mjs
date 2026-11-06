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
 * Geprueft wird die ZUSAGE — die Auswahl sitzt bei dem, was sie veraendert,
 * und springt beim Klicken nicht weg —, nicht eine Formulierung.
 *
 * Seit dem 06.11.2026 stehen die Kapitel als Reiter (lib/analyseKapitel.ts,
 * KapitelReiter.tsx). Der Schalter gilt fuer alle Kapitel und steht deshalb
 * EINMAL ueber ihnen — unter den Zahlen von heute, die er nicht veraendert.
 * Bis dahin stand er in der Trainingslast; als Reiter waere er dort im
 * Kapitel Leistung oder Erholung nicht zu sehen gewesen.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANALYSE_KAPITEL, KAPITEL_ANKER, kapitelHref, STANDARD_WOCHEN, ZEITRAEUME } from "../lib/analyseKapitel.ts";

const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
const reiter = readFileSync(new URL("../components/analytics/klartext/KapitelReiter.tsx", import.meta.url), "utf8");

const stelle = (nadel, was, text = seite) => {
  const i = text.indexOf(nadel);
  assert.ok(i >= 0, `${was} nicht gefunden (${nadel})`);
  return i;
};

test("die Auswahl steht nicht im Kopf, sondern einmal ueber den Kapiteln, unter den Zahlen von heute", () => {
  // Auf der Seite selbst gibt es keine Auswahl mehr — nur in den Reitern.
  assert.equal(seite.includes('aria-label="Zeitraum"'), false, "die Seite rendert keine eigene Zeitraum-Auswahl (auch nicht im Kopf)");
  assert.equal((reiter.match(/aria-label="Zeitraum"/g) ?? []).length, 1, "die Reiter tragen genau eine");
  // In den Reitern: nach der Reiterzeile, vor den Kapiteln — sie gilt fuer alle.
  const zeile = stelle('role="tablist"', "die Reiterzeile", reiter);
  const nav = stelle('aria-label="Zeitraum"', "die Zeitraum-Auswahl", reiter);
  const kapitel = stelle('role="tabpanel"', "die Kapitel", reiter);
  assert.ok(zeile < nav && nav < kapitel, "Reiterzeile, dann Zeitraum, dann die Kapitel");
  // Auf der Seite: die Reiter kommen nach den Zahlen von heute.
  const ret = seite.lastIndexOf("\n  return (");
  const heute = stelle("{heuteAbschnitt}", "die Urteile von heute", seite.slice(ret)) + ret;
  const reiterAufruf = stelle("<KapitelReiter", "die Reiter", seite.slice(ret)) + ret;
  assert.ok(heute < reiterAufruf, "die Reiter samt Zeitraum stehen unter den Zahlen von heute");
});

test("jeder Zeitraum-Link behaelt das Kapitel und springt zu den Reitern", () => {
  // Ohne Kapitel landete der Klick im ersten Reiter, ohne Anker ganz oben —
  // dort, wo sich per Konstruktion nichts aendert. Genau der Eindruck, der
  // gemeldet wurde.
  for (const z of ZEITRAEUME) {
    for (const k of ANALYSE_KAPITEL) {
      const h = kapitelHref({ wochen: z.wochen, teil: k.id });
      const url = new URL(h, "http://x.test");
      assert.equal(url.pathname, "/analytics");
      assert.equal(url.searchParams.get("teil"), k.id, `${h}: das Kapitel fehlt`);
      assert.equal(url.searchParams.get("wochen"), z.wochen === STANDARD_WOCHEN ? null : String(z.wochen), `${h}: der Zeitraum fehlt`);
      assert.equal(url.hash, `#${KAPITEL_ANKER}`, `${h}: der Anker fehlt`);
    }
  }
  // Und die Links der Auswahl SIND diese Links, das Sprungziel steht an den Reitern.
  const nav = stelle('aria-label="Zeitraum"', "die Zeitraum-Auswahl", reiter);
  const block = reiter.slice(nav, reiter.indexOf("</nav>", nav));
  assert.match(block, /href=\{kapitelHref\(\{ wochen: z\.wochen, teil \}\)\}/, "die Links kommen aus kapitelHref mit dem offenen Kapitel");
  assert.match(reiter, /id=\{KAPITEL_ANKER\}/, "das Sprungziel steht an den Reitern");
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
