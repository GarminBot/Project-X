// «Dein Ziel» auf der Analyse-Seite (lib/zielAnsicht.ts, R-134): dieselben Zahlen wie im Chat, und
// in den Tagen vor einem Wettkampf kein ungefragtes Urteil ueber das Ziel (R-133).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mitSpannen, zielansicht, zielGrundlage } from "../lib/zielAnsicht.ts";
import { zielleiterBlock } from "../lib/ziellage.ts";
import { STARTWERTE } from "../lib/startwerte.ts";
import { DORFLAUF, lage, prognose } from "./zielHilfe.mjs";

const HALB = { ...DORFLAUF, name: "Halbmarathon Musterstadt", date: "2027-04-18", note: "Zielzeit 1:29" };
const text = (k) => [k.titel, ...k.zellen.flatMap((z) => [z.label, z.wert, z.einheit, z.notiz, z.leerGrund]), ...k.saetze].filter(Boolean).join(" ");
const zelle = (k, label) => k.zellen.find((z) => z.label === label);
/** Was ein Ziel abwertet oder auf den Abstand zeigt. */
const ABWERTUNG = /fehl(?:en|t) rund|Stufe|nicht erreichbar|zu (?:langsam|schnell|weit)|vor dem schnellen Ende|schneller als/i;

test("Ein Ziel ohne Datum steht da, auch ohne Wettkampf: Ziel, Standort, naechste Stufe, dieselben Zahlen wie im Chat", () => {
  // Bis zum 26.12.2026 fiel es im ersten Entwurf weg: ohne Datum war «kein Renntag» gleich «derselbe Tag wie kein Rennen».
  const z = lage({ races: [] });
  const { karten, hinweis } = zielansicht(z);
  assert.deepEqual([karten.length, hinweis, karten[0].titel], [1, null, null]);
  assert.deepEqual(karten[0].zellen, [
    { label: "Ziel", wert: "35:00", notiz: "10 km, ohne Datum" },
    { label: "Standort heute", wert: "40:10–42:50", notiz: "aus deinem Test vom 05.12." },
    { label: "Nächste Stufe", wert: "39:00", notiz: "in 2 bis 8 Monaten" },
  ]);
  const chat = zielleiterBlock(z);
  for (const satz of karten[0].saetze) assert.ok(chat.includes(satz), `nicht im Chat: ${satz}`);
  assert.ok(chat.includes("40:10 bis 42:50"));
});

test("Mit Datum kommt der Renntag dazu; Stunden und Watt stehen als Einheit neben der Zahl", () => {
  const [k] = zielansicht(lage({ goal: "Halbmarathon am 16.05.27 in 1:29", races: [] })).karten;
  assert.deepEqual(k.zellen.map((z) => z.label), ["Ziel", "Standort heute", "Nächste Stufe", "Am Renntag"]);
  assert.deepEqual([zelle(k, "Ziel").wert, zelle(k, "Ziel").einheit, zelle(k, "Ziel").notiz], ["1:29", "h", "Halbmarathon am 16.05."]);
  assert.match(zelle(k, "Am Renntag").wert, /^1:\d\d–1:\d\d$/);
  const [rad] = zielansicht(lage({ goal: "FTP 300 W", sport: "radsport", races: [], prognose: null, schwellen: { ftpWatts: 225 } })).karten;
  assert.deepEqual([zelle(rad, "Ziel").wert, zelle(rad, "Ziel").einheit], ["300", "W"]);
  // Zu weit weg zum Rechnen: das wird gesagt, statt dass die Zelle still fehlt.
  const [fern] = zielansicht(lage({ goal: "Marathon am 16.10.27 in 3:15", races: [] })).karten;
  assert.equal(zelle(fern, "Am Renntag"), undefined);
  assert.match(fern.saetze.join(" "), /noch zu früh für eine Hochrechnung/);
});

test("Vor einem Wettkampf: erwartete Zeit und Einteilung zuerst, zum Ziel kein Abstand und keine Stufe", () => {
  const z = lage({ races: [DORFLAUF, HALB] });
  const { karten } = zielansicht(z);
  assert.deepEqual(karten.map((k) => k.titel), ["Dorflauf Musterwil, 31.12. (in 9 Tagen)", null, "Halbmarathon Musterstadt, 18.04."]);
  assert.equal(zelle(karten[0], "Zu erwarten").wert, "29:40–31:30");
  assert.match(karten[0].saetze[0], /^Einteilung: Die ersten 2 km nicht schneller als \d:\d\d\/km, dann gleichmässig um/);
  for (const k of karten.slice(1)) assert.doesNotMatch(text(k), ABWERTUNG, k.titel ?? "Dein Ziel");
  // Ein Ziel vor dem schnellen Ende der Spanne: die Seite nennt beide Zahlen und sagt nichts dazu.
  const [eilig] = zielansicht(lage({ races: [{ ...DORFLAUF, note: "7.5 km, Zielzeit 26:00" }] })).karten;
  assert.equal(zelle(eilig, "Ziel").wert, "26:00");
  assert.doesNotMatch(text(eilig).replace(/Einteilung:.*$/, ""), ABWERTUNG);
  // Einen Tag nach der Frist ist die Leiter wieder ganz da.
  const spaeter = zielansicht(lage({ races: [{ ...DORFLAUF, date: "2027-01-06" }] })).karten;
  assert.equal(STARTWERTE.zielleiter.sperrfensterTage, 14);
  assert.match(text(spaeter[0]), /fehlen rund 18 %/);
});

test("Nennt der Zieltext das Datum des Rennens, steht es einmal da", () => {
  const { karten } = zielansicht(lage({ goal: "Dorflauf am 31.12.26, 7.5 km in 30:00", races: [DORFLAUF] }));
  assert.deepEqual(karten.map((k) => k.titel), ["Dorflauf Musterwil, 31.12. (in 9 Tagen)"]);
});

test("Hat der Wettkampf dasselbe Ziel wie der Zieltext, stehen Standort und Stufen einmal da, beim Rennen nur der Renntag", () => {
  const fruehling = { ...DORFLAUF, name: "Frühlingslauf", date: "2027-04-25", priority: "B", note: "10 km" };
  const [ziel, rennen, ...mehr] = zielansicht(lage({ races: [fruehling] })).karten;
  assert.deepEqual([ziel.titel, rennen.titel, mehr.length], [null, "Frühlingslauf, 25.04.", 0]);
  assert.deepEqual(ziel.zellen.map((z) => z.label), ["Ziel", "Standort heute", "Nächste Stufe"]);
  assert.match(ziel.saetze.join(" "), /fehlen rund 18 %.*Stufen: /);
  assert.deepEqual([rennen.zellen.map((z) => z.label), rennen.saetze], [["Ziel", "Am Renntag"], []]);
  assert.match(zelle(rennen, "Am Renntag").wert, /^3\d:\d\d–\d\d:\d\d$/);
  // Zu weit weg zum Rechnen: das wird gesagt. Zu nah: die Karte haette nichts Neues, also keine.
  const fern = zielansicht(lage({ races: [{ ...fruehling, date: "2027-10-10" }] })).karten[1];
  assert.deepEqual(fern.zellen.map((z) => z.label), ["Ziel"]);
  assert.match(fern.saetze.join(" "), /noch zu früh für eine Hochrechnung/);
  assert.equal(zielansicht(lage({ races: [{ ...fruehling, date: "2027-01-15" }] })).karten.length, 1);
  // Eine andere Zeit ueber dieselbe Strecke ist ein anderes Ziel.
  const anders = zielansicht(lage({ races: [{ ...fruehling, note: "10 km, Zielzeit 39:30" }] })).karten[1];
  assert.deepEqual([zelle(anders, "Ziel").wert, zelle(anders, "Standort heute")?.wert], ["39:30", "40:10–42:50"]);
});

test("Fehlt die Strecke, die Hoehe oder die Grundlage, steht es da, ohne Zeit", () => {
  const eine = (o) => zielansicht(lage({ goal: "", ...o })).karten[0];
  assert.match(eine({ races: [{ ...DORFLAUF, name: "Silvesterlauf", note: null }] }).saetze[0], /^Die Strecke steht noch nicht fest\. Schreib dem Coach Distanz und Zielzeit/);
  const berg = eine({ races: [{ ...DORFLAUF, eckdaten: { distanzKm: 12, hmAuf: 480 } }] });
  assert.equal(zelle(berg, "Zu erwarten"), undefined);
  assert.match(berg.saetze[0], /Höhenmetern gibt es keine gerechnete Zeit\..*nach Anstrengung/);
  const leer = eine({ races: [DORFLAUF], prognose: { ok: false, grund: "zu wenig" }, schwellen: null });
  assert.match(leer.saetze[0], /fehlt noch eine Grundlage\..*nach Anstrengung/);
  const offen = zielansicht(lage({ races: [], prognose: { ok: false, grund: "zu wenig" }, schwellen: null })).karten[0];
  assert.deepEqual([zelle(offen, "Standort heute").wert, zelle(offen, "Standort heute").leerGrund], [null, "Test fehlt"]);
  assert.deepEqual(offen.saetze, ["Für den Standort braucht es zuerst einen Test."]);
});

test("Ohne Ziel und bei einem vorbeien Datum ein Hinweis; bei einem Gewichtsziel nichts", () => {
  assert.deepEqual(zielansicht(lage({ goal: "", races: [] })), { karten: [], hinweis: "Du hast noch kein Ziel eingetragen. Sag dem Coach, worauf du hinarbeitest." });
  assert.match(zielansicht(lage({ goal: "Halbmarathon am 16.11.26", races: [] })).hinweis, /Datum, das vorbei ist \(16\.11\.\)/);
  // Ohne Zieltext, aber mit Wettkampf: der Wettkampf ist das Ziel, kein Hinweis.
  assert.equal(zielansicht(lage({ goal: "", races: [HALB] })).hinweis, null);
  // Das Gewicht hat seinen Ort (Koerper), und es kann ausgeblendet sein (RF-12).
  assert.deepEqual(zielansicht(lage({ goal: "77 kg wiegen", races: [] })), { karten: [], hinweis: null });
});

test("Woher die Zahlen kommen: aus den Laeufen, aus der FTP, oder aus nichts", () => {
  assert.deepEqual(zielGrundlage(lage({ races: [] })), { laeufe: true, ftp: false });
  assert.deepEqual(zielGrundlage(lage({ goal: "FTP 300 W", sport: "radsport", races: [], prognose: null, schwellen: { ftpWatts: 225 } })), { laeufe: false, ftp: true });
  assert.deepEqual(zielGrundlage(lage({ goal: "", races: [] })), { laeufe: false, ftp: false });
});

test("Die Prognose-Zellen tragen ihre Spanne vor dem Vergleich, und nur mit einer heutigen Prognose", () => {
  const zellen = [
    { key: "race10kSec", label: "10 km", wert: "41:28", notiz: "vor 4 Wochen 41:50 · 22 s schneller" },
    { key: "raceMarathonSec", label: "Marathon", wert: null, notiz: null },
  ];
  const [zehn, marathon] = mitSpannen(zellen, prognose());
  assert.equal(zehn.notiz, "40:10 bis 42:50 · vor 4 Wochen 41:50 · 22 s schneller");
  assert.equal(marathon.notiz, null, "ohne Wert keine Spanne");
  assert.deepEqual(mitSpannen(zellen, { ok: false, grund: "zu wenig Läufe" }), zellen);
});

test("Die Seite rechnet aus ihren eigenen Daten, also bis zur Sichtgrenze, und zeigt das Ziel zuerst", () => {
  const seite = readFileSync(new URL("../app/analytics/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /ziellageVon\(\{ heute: todayIso, profil: profile, races, prognose: eigene\.lage, einheiten: activities \}\)/);
  assert.doesNotMatch(seite, /ladeZiellage/, "der eigene Lader kennt keine Sichtgrenze");
  assert.match(seite, /const leistungTeil = \(\s*<>\s*\{zielAbschnitt\}/);
  assert.match(seite, /zellenAus\(mitSpannen\(prognoseKennzahlen\(eigene\.verlauf, todayIso\), eigene\.lage\)\)/);
  // Garmins eigene Zahlen bekommen keine Spanne: die kennen wir nicht.
  assert.match(seite, /const prognoseZellen = zellenAus\(prognoseKennzahlen\(prognoseZeilen, todayIso\)\);/);
});
