// Warum keine Morgennachricht kam, stand nur auf /admin.
//
// Von vier Konten kommt genau eines dorthin (requireAdmin antwortet fuer alle
// anderen mit 404). Die uebrigen drei sahen auf /profil nur den Schalter und
// das Uhrzeitfeld — also die Eingabe, nie das Ergebnis. Blieb die Nachricht
// aus, war das von aussen ununterscheidbar von "der Coach hatte heute nichts
// zu sagen".
//
// Die Ableitung liegt jetzt in lib/briefingLage.ts und wird von BEIDEN Seiten
// gerufen. Zwei Kopien waeren die falsche Loesung: sie driften auseinander,
// und dann widersprechen sich ausgerechnet die beiden Seiten, die dieselbe
// Frage beantworten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { briefingLage, alterInMinuten, alterText, tonKlasse } = await import("../lib/briefingLage.ts");

const HEUTE = "2026-08-25";
const JETZT = Date.parse("2026-08-25T12:00:00Z");
const basis = { aktiv: true, datum: null, reserviertSeit: null, lauf: null };

test("die vier Zustaende, die der Athlet unterscheiden muss", async (t) => {
  await t.test("heute gesendet", () => {
    const l = briefingLage({ ...basis, datum: HEUTE }, HEUTE, JETZT);
    assert.equal(l.text, "heute gesendet");
    assert.equal(l.ton, "gut");
  });

  await t.test("ausgeschaltet — kein Fehler, sondern eine Entscheidung", () => {
    const l = briefingLage({ ...basis, aktiv: false }, HEUTE, JETZT);
    assert.equal(l.text, "ausgeschaltet");
    assert.equal(l.ton, undefined, "grau, nicht rot");
  });

  await t.test("laeuft gerade", () => {
    const l = briefingLage({ ...basis, reserviertSeit: new Date(JETZT - 2 * 60000) }, HEUTE, JETZT);
    assert.equal(l.text, "läuft gerade");
  });

  await t.test("verpasst — heute kommt garantiert nichts mehr, also rot", () => {
    const l = briefingLage(
      { ...basis, lauf: { at: new Date(JETZT - 40 * 60000).toISOString(), briefing: "verpasst", briefingGrund: "Morgenfenster ist zu (seit 11:04)" } },
      HEUTE,
      JETZT,
    );
    assert.match(l.text, /verpasst — Morgenfenster ist zu/);
    assert.equal(l.ton, "schlecht", "'offen' wuerde suggerieren, es koennte noch kommen");
  });

  await t.test("wartet — gelb, weil sie noch kommen kann", () => {
    const l = briefingLage(
      { ...basis, lauf: { at: new Date(JETZT - 5 * 60000).toISOString(), briefing: "wartet", briefingGrund: "Schlaf noch vorlaeufig" } },
      HEUTE,
      JETZT,
    );
    assert.match(l.text, /offen — Schlaf noch vorlaeufig/);
    assert.equal(l.ton, "warn");
  });

  await t.test("Fehler wird im Klartext genannt", () => {
    const l = briefingLage(
      { ...basis, lauf: { at: new Date(JETZT).toISOString(), briefing: "fehler", briefingGrund: "Telegram hat abgelehnt" } },
      HEUTE,
      JETZT,
    );
    assert.match(l.text, /Fehler: Telegram hat abgelehnt/);
    assert.equal(l.ton, "schlecht");
  });
});

test("die Reihenfolge der Pruefungen", async (t) => {
  await t.test("gesendet schlaegt jeden Lauf-Grund", () => {
    // Sonst stuende "verpasst" da, obwohl die Nachricht angekommen ist —
    // das Protokoll ist aelter als der Versand.
    const l = briefingLage(
      { ...basis, datum: HEUTE, lauf: { at: new Date(JETZT).toISOString(), briefing: "verpasst", briefingGrund: "egal" } },
      HEUTE,
      JETZT,
    );
    assert.equal(l.ton, "gut");
  });

  await t.test("ausgeschaltet schlaegt alles", () => {
    const l = briefingLage({ ...basis, aktiv: false, datum: HEUTE }, HEUTE, JETZT);
    assert.equal(l.text, "ausgeschaltet");
  });

  await t.test("eine abgelaufene Reservierung gilt nicht mehr als 'laeuft'", () => {
    // Nach 10 Minuten uebernimmt der naechste Lauf sie (CLAIM_TIMEOUT_MS) —
    // "laeuft gerade" waere dann eine Behauptung ueber einen toten Lauf.
    const l = briefingLage({ ...basis, reserviertSeit: new Date(JETZT - 30 * 60000) }, HEUTE, JETZT);
    assert.notEqual(l.text, "läuft gerade");
  });

  await t.test("ohne jeden Lauf ist der Takt selbst verdaechtig", () => {
    const l = briefingLage(basis, HEUTE, JETZT);
    assert.match(l.text, /noch kein Hintergrund-Lauf/);
    assert.equal(l.ton, "schlecht");
  });
});

test("das Datum wird in der Zone des Athleten verglichen", async (t) => {
  await t.test("ein Versand von gestern gilt nicht als heute", () => {
    const l = briefingLage({ ...basis, datum: "2026-08-24" }, HEUTE, JETZT);
    assert.notEqual(l.ton, "gut");
  });

  await t.test("und der Aufrufer bestimmt, was 'heute' ist", () => {
    // morningBriefingLastSentDate wird im ORTSDATUM geschrieben. Ein
    // UTC-Vergleich waere zwischen Mitternacht und 02 Uhr Sommerzeit einen
    // Tag daneben — deshalb ist `heute` ein Parameter, kein Aufruf im Rumpf.
    assert.equal(briefingLage({ ...basis, datum: "2026-08-24" }, "2026-08-24", JETZT).ton, "gut");
  });
});

test("beide Seiten rufen dieselbe Funktion", async (t) => {
  const admin = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
  // Seit dem 15.09.2026 zeigt der Coach-Chat den Zustand, nicht mehr /profil.
  const coach = readFileSync(new URL("../app/coach/page.tsx", import.meta.url), "utf8");

  await t.test("/admin hat keine eigene Kopie mehr", () => {
    assert.equal(/function briefingLage\(/.test(admin), false, "eigene Definition auf /admin");
    assert.match(admin, /from "@\/lib\/briefingLage"/);
  });

  await t.test("der Coach-Chat zeigt den Zustand ueberhaupt", () => {
    assert.match(coach, /from "@\/lib\/briefingLage"/);
    assert.match(coach, /briefingLage\(/);
  });

  await t.test("und vergleicht mit dem Ortsdatum, nicht dem Serverdatum", () => {
    // heuteIso ist todayIsoIn(zone) — dieselbe Zone, die der Chat fuer die
    // Tages-Trenner nimmt. Ein UTC-Vergleich waere zwischen Mitternacht und
    // 02 Uhr Sommerzeit einen Tag daneben.
    assert.match(coach, /const heuteIso = todayIsoIn\(zone\)/);
    const i = coach.indexOf("briefingLage(");
    assert.match(coach.slice(i, i + 400), /heuteIso/);
  });
});

test("die Hilfsfunktionen", async (t) => {
  await t.test("alterText", () => {
    assert.equal(alterText(null), "nie");
    assert.equal(alterText(0), "gerade eben");
    assert.equal(alterText(45), "vor 45 Min");
    assert.equal(alterText(120), "vor 2 Std");
    assert.equal(alterText(60 * 72), "vor 3 Tagen");
  });

  await t.test("alterInMinuten nimmt Date und ISO-Text", () => {
    assert.equal(alterInMinuten(new Date(JETZT - 5 * 60000), JETZT), 5);
    assert.equal(alterInMinuten(new Date(JETZT - 5 * 60000).toISOString(), JETZT), 5);
    assert.equal(alterInMinuten(null, JETZT), null);
    assert.equal(alterInMinuten("kein Datum", JETZT), null);
  });

  await t.test("tonKlasse trifft jeden Ton", () => {
    assert.match(tonKlasse("gut"), /emerald/);
    assert.match(tonKlasse("warn"), /amber/);
    assert.match(tonKlasse("schlecht"), /rose/);
    // Neutral ist seit Signalrot (25.09.2026) das warme Token, nicht mehr zinc.
    assert.match(tonKlasse(undefined), /text-faint/);
  });
});

// ── /coach fuer ein neues Konto (Chlauslauf-Audit, 01.12.2026) ─────────────
test("ein neues Konto liest auf /coach keine Betriebssprache in Rot — /admin behaelt die Diagnose", () => {
  const neu = { aktiv: true, datum: null, reserviertSeit: null, lauf: null };
  const athlet = briefingLage(neu, HEUTE, JETZT, "athlet");
  assert.doesNotMatch(athlet.text, /Hintergrund-Lauf/);
  assert.notEqual(athlet.ton, "schlecht");
  assert.equal(athlet.ton, undefined);
  // Dieselbe Lage auf /admin/technik: die Diagnose bleibt.
  assert.deepEqual(briefingLage(neu, HEUTE, JETZT), { text: "offen — noch kein Hintergrund-Lauf", ton: "schlecht" });
  // Ein Konto, das schon Morgengruesse bekam und keinen Lauf hat: auch auf /coach rot.
  const bestehend = briefingLage({ ...neu, datum: "2026-11-20" }, HEUTE, JETZT, "athlet");
  assert.equal(bestehend.ton, "schlecht");
  const coach = readFileSync(new URL("../app/coach/page.tsx", import.meta.url), "utf8");
  assert.match(coach, /heuteIso,\s*undefined,\s*"athlet",\s*\);/, "/coach fragt nicht in der Sicht des Athleten");
});
