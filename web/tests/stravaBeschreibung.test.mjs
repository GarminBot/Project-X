// Die Zeile in der Strava-Beschreibung — die reinen Regeln (lib/stravaBeschreibung.ts).
//
// Entschieden am 28.09.2026: nach dem Training steht in der Strava-Beschreibung
//     Longrun Zone 1-2 · Trainingsplan von Sniixx Coach
//     sniixx.com
// Die Beschreibung gehoert dem Athleten. Geprueft wird deshalb vor allem, was
// NICHT passieren darf: fremder Text geht verloren, ein zweiter Block kommt
// dazu, ein privater Plan-Titel landet oeffentlich auf Strava.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  baueBlock,
  hatSchreibrecht,
  MAX_ZUSATZ,
  oeffentlicherPlanTitel,
  pruefeZusatz,
  scopeAusRueckleitung,
  setzeBlock,
  SIGNATUR_NAME,
} from "../lib/stravaBeschreibung.ts";
import { STRAVA_SCOPE, stravaAuthorizeUrl } from "../lib/strava.ts";

const BLOCK = "Longrun Zone 1-2 · Trainingsplan von Sniixx Coach\nsniixx.com";

test("der Block: Einheit und Signatur, ohne Einheit die allgemeine Zeile, der Zusatz darueber", () => {
  assert.equal(baueBlock("Longrun Zone 1-2"), BLOCK);
  assert.equal(baueBlock(null), "Trainiert mit Sniixx Coach\nsniixx.com");
  assert.equal(baueBlock("Longrun Zone 1-2", "Mit Robin am Stausee."), `Mit Robin am Stausee.\n\n${BLOCK}`);
  // Ein leerer Zusatz ist kein Zusatz — sonst stuende eine Leerzeile obendrauf.
  assert.equal(baueBlock("Longrun Zone 1-2", "   "), BLOCK);
});

test("der Name in der Signatur ist derselbe wie der des Telegram-Bots", () => {
  // Nicht importiert: lib/telegramProfil.ts zieht die Datenbank mit.
  const quelle = readFileSync(new URL("../lib/telegramProfil.ts", import.meta.url), "utf8");
  const bot = /export const BOT_NAME = "([^"]+)"/.exec(quelle)?.[1];
  assert.ok(bot, "BOT_NAME nicht gefunden");
  assert.equal(SIGNATUR_NAME, bot);
});

test("Plan-Titel: was privat ist, faellt auf die allgemeine Zeile", () => {
  for (const privat of [
    "Lockerer Lauf nach Infekt",
    "Ruhetag (Infekt-Verdacht)",
    "Reha-Lauf",
    "Lauf ohne Knieschmerzen",
    "Erkältung: nur locker",
    "Physio-Übungen Hüfte",
    "Wiedereinstieg nach Krankheit",
    "Entzündung Achillessehne – Rad statt Lauf",
    "Locker trotz Menstruation",
    "Radfahrt nach der Operation",
    "Diät-Woche: lockerer Lauf",
  ]) {
    assert.equal(oeffentlicherPlanTitel(privat), null, `"${privat}" darf nicht auf Strava`);
  }
});

test("Plan-Titel: Trainingswoerter, die wie Koerperwoerter aussehen, bleiben", () => {
  // Die Gegenrichtung zur Liste oben — ein zu gieriges Muster haette diese
  // Titel still durch die allgemeine Zeile ersetzt.
  for (const bleibt of [
    "Kniebeugen und Ausfallschritte",
    "Fussballtraining",
    "Mesozyklus-Test 20 min",
    "Wettkampfperiode: Schwelle 3×10 min",
    "Kraft mit Gewichten",
    "Longrun Zone 1-2",
    "Rehearsal-Lauf Renntempo",
  ]) {
    assert.equal(oeffentlicherPlanTitel(bleibt), bleibt, `"${bleibt}" wurde verworfen`);
  }
});

test("Plan-Titel: interne Markierung weg, Leerraum aufgeraeumt, lange Titel an der Wortgrenze gekuerzt", () => {
  assert.equal(oeffentlicherPlanTitel("Fussballtraining (fix)"), "Fussballtraining");
  assert.equal(oeffentlicherPlanTitel("  Lockeres   Rad  "), "Lockeres Rad");
  assert.equal(oeffentlicherPlanTitel(""), null);
  assert.equal(oeffentlicherPlanTitel(null), null);
  assert.equal(oeffentlicherPlanTitel("(fix)"), null);
  const lang = "Schwelle 3×10 min mit progressivem Aufbau und kurzen Steigerungen am Ende";
  const kurz = oeffentlicherPlanTitel(lang);
  assert.ok(kurz.endsWith("…"), kurz);
  assert.ok(kurz.length <= 60, `${kurz.length} Zeichen`);
  assert.ok(lang.startsWith(kurz.slice(0, -1)), "gekuerzt, aber nicht umgeschrieben");
  // Mitten im Wort waere "…kurze…" — die Kuerzung endet auf einem ganzen Wort.
  assert.ok(lang.split(" ").includes(kurz.slice(0, -1).split(" ").at(-1)), `endet nicht auf einem ganzen Wort: ${kurz}`);
});

test("Zusatz: aufgeraeumt, zu lang wird abgelehnt statt gekuerzt", () => {
  assert.deepEqual(pruefeZusatz("  Mit Robin.  "), { ok: true, text: "Mit Robin." });
  assert.deepEqual(pruefeZusatz(""), { ok: true, text: null });
  assert.deepEqual(pruefeZusatz(null), { ok: true, text: null });
  assert.deepEqual(pruefeZusatz("a\r\n\r\n\r\n\r\nb\u0007"), { ok: true, text: "a\n\nb" });
  const lang = pruefeZusatz("x".repeat(MAX_ZUSATZ + 1));
  assert.equal(lang.ok, false);
  assert.match(lang.grund, /301 Zeichen/);
  assert.equal(pruefeZusatz("x".repeat(MAX_ZUSATZ)).ok, true);
});

test("setzeBlock: leere Beschreibung bekommt nur unseren Block", () => {
  assert.deepEqual(setzeBlock("", null, BLOCK), { text: BLOCK, gefunden: false, geaendert: true });
  assert.deepEqual(setzeBlock(null, null, BLOCK), { text: BLOCK, gefunden: false, geaendert: true });
});

test("setzeBlock: fremder Text bleibt Zeichen fuer Zeichen, unser Block kommt dahinter", () => {
  const wetter = "☀️ 18 °C, Wind 10 km/h aus West — via klimat.app";
  const r = setzeBlock(wetter, null, BLOCK);
  assert.equal(r.text, `${wetter}\n\n${BLOCK}`);
  assert.ok(r.text.startsWith(wetter));
});

test("setzeBlock: ersetzt genau unseren alten Block, auch zwischen fremdem Text", () => {
  const alt = BLOCK;
  const neu = `Mit Robin.\n\n${BLOCK}`;
  const vorher = `Eigene Notiz: Beine schwer.\n\n${alt}\n\nHöhenprofil: 50 Hm (via veloviewer)`;
  const r = setzeBlock(vorher, alt, neu);
  assert.equal(r.text, `Eigene Notiz: Beine schwer.\n\n${neu}\n\nHöhenprofil: 50 Hm (via veloviewer)`);
  assert.equal(r.gefunden, true);
});

test("setzeBlock: entfernen laesst nur den fremden Text stehen, ohne Leerzeilen-Rest", () => {
  assert.equal(setzeBlock(`Eigene Notiz.\n\n${BLOCK}`, BLOCK, null).text, "Eigene Notiz.");
  assert.equal(setzeBlock(BLOCK, BLOCK, null).text, "");
  assert.equal(setzeBlock(`A\n\n${BLOCK}\n\nB`, BLOCK, null).text, "A\n\nB");
});

test("setzeBlock: hat der Athlet unseren Block umgeschrieben, fassen wir ihn nicht an", () => {
  const umgeschrieben = "Longrun mit Sniixx, lief super!";
  const entfernen = setzeBlock(umgeschrieben, BLOCK, null);
  assert.deepEqual(entfernen, { text: umgeschrieben, gefunden: false, geaendert: false });
  // Ausdruecklich neu schreiben: seiner bleibt, unserer kommt dahinter.
  const neu = setzeBlock(umgeschrieben, BLOCK, BLOCK);
  assert.equal(neu.text, `${umgeschrieben}\n\n${BLOCK}`);
});

test("setzeBlock: steht der neue Block schon da (Abbruch nach dem Schreiben), kommt kein zweiter", () => {
  const vorher = `Eigene Notiz.\n\n${BLOCK}`;
  const r = setzeBlock(vorher, null, BLOCK);
  assert.deepEqual(r, { text: vorher, gefunden: true, geaendert: false });
  // Und mit einem alten Stand, der nicht mehr dasteht, ebenso.
  assert.equal(setzeBlock(vorher, "Trainiert mit Sniixx Coach\nsniixx.com", BLOCK).geaendert, false);
});

test("setzeBlock: Stravas Zeilenenden stoeren den Vergleich nicht", () => {
  const vorher = `Notiz\r\n\r\n${BLOCK.replace("\n", "\r\n")}`;
  const r = setzeBlock(vorher, BLOCK, null);
  assert.equal(r.text, "Notiz");
  assert.equal(r.gefunden, true);
});

test("Schreibrecht: nur mit erteiltem activity:write — eine alte Verbindung hat es nie", () => {
  assert.equal(hatSchreibrecht({ scope: "read,activity:write,activity:read_all,profile:read_all" }), true);
  assert.equal(hatSchreibrecht({ scope: "read activity:write" }), true);
  assert.equal(hatSchreibrecht({ scope: "read,activity:read_all,profile:read_all" }), false, "Haken abgewaehlt");
  assert.equal(hatSchreibrecht({ name: "Fynn Zumstein" }), false, "vor dem 28.09. verbunden: kein scope vermerkt");
  assert.equal(hatSchreibrecht(null), false);
  assert.equal(hatSchreibrecht({ scope: "read,activity:write", schreibrechtFehlt: "2026-09-28T10:00:00Z" }), false, "Strava hat trotzdem abgelehnt");
  // Ein Scope, der activity:write nur ENTHAELT, zaehlt nicht.
  assert.equal(hatSchreibrecht({ scope: "read,activity:write_all" }), false);
});

test("der Webhook schreibt die Zeile nach dem Abruf und VOR der Rueckmeldung", () => {
  // Nicht ausfuehrbar ohne Next (after() braucht den Anfragekontext), deshalb
  // am Quelltext: im after()-Block muss der Aufruf zwischen dem Strava-Abruf
  // und der Rueckmeldung stehen. Die Rueckmeldung braucht bis zu einer halben
  // Minute Modellzeit, und after() teilt sich das Zeitbudget der Function —
  // dahinter liefe die Zeile Gefahr, abgeschnitten zu werden. Der Weg ueber
  // den Cron ist in tests/stravaBeschreibungFluss.test.mjs ausgefuehrt.
  const quelle = readFileSync(new URL("../app/api/webhooks/strava/route.ts", import.meta.url), "utf8");
  const start = quelle.indexOf("after(async () => {");
  assert.ok(start >= 0, "after()-Block nicht gefunden");
  const block = quelle.slice(start);
  const stellen = {
    abruf: block.indexOf("syncStravaForUser(userId)"),
    zeile: block.indexOf("await schreibeStravaBeschreibungen(userId);"),
    rueckmeldung: block.indexOf("await sendPostWorkoutFeedback(userId);"),
  };
  for (const [name, stelle] of Object.entries(stellen)) assert.ok(stelle >= 0, `${name} fehlt im after()-Block`);
  assert.ok(stellen.abruf < stellen.zeile && stellen.zeile < stellen.rueckmeldung, "Reihenfolge: Abruf, Zeile, Rueckmeldung");
});

test("die Migration 0111 ist additiv und steht im Journal nach allen frueheren", () => {
  // Additiv heisst hier: kein DROP, und jedes NOT NULL mit einer Vorgabe —
  // sonst scheitert das ALTER an den bestehenden Zeilen, oder der alte Code
  // (der die Spalte nicht kennt) kann keine Zeile mehr anlegen.
  const sql = readFileSync(new URL("../db/migrations/0111_strava_beschreibung.sql", import.meta.url), "utf8")
    .split("\n")
    .filter((z) => !z.startsWith("--"))
    .join("\n");
  assert.doesNotMatch(sql, /DROP/i);
  for (const anweisung of sql.split("--> statement-breakpoint")) {
    if (/NOT NULL/i.test(anweisung)) assert.match(anweisung, /DEFAULT/i, `NOT NULL ohne Vorgabe: ${anweisung.trim()}`);
  }
  assert.match(sql, /"activities" ADD COLUMN IF NOT EXISTS "strava_beschreibung" jsonb/);
  assert.match(sql, /"athlete_profiles" ADD COLUMN IF NOT EXISTS "strava_beschreibung_an" boolean DEFAULT true NOT NULL/);
  const journal = JSON.parse(readFileSync(new URL("../db/migrations/meta/_journal.json", import.meta.url), "utf8"));
  const e = journal.entries.find((x) => x.tag === "0111_strava_beschreibung");
  assert.ok(e, "Journal-Eintrag fehlt");
  assert.ok(e.when > Math.max(...journal.entries.filter((x) => x.idx < e.idx).map((x) => x.when)), "`when` nach allen frueheren, sonst ueberspringt der Migrator sie");
});

test("wir bitten Strava um das Schreibrecht, und der Rueckgabewert wird beschnitten", () => {
  assert.ok(STRAVA_SCOPE.split(",").includes("activity:write"));
  assert.ok(STRAVA_SCOPE.split(",").includes("activity:read_all"), "Nur-ich-Aktivitaeten lesen und bearbeiten braucht read_all");
  const url = new URL(stravaAuthorizeUrl("zustand"));
  assert.equal(url.searchParams.get("scope"), STRAVA_SCOPE);
  assert.equal(scopeAusRueckleitung("read,activity:write,profile:read_all"), "read,activity:write,profile:read_all");
  assert.equal(scopeAusRueckleitung("read<script>"), "readscript");
  assert.equal(scopeAusRueckleitung(""), null);
  assert.equal(scopeAusRueckleitung(null), null);
});
