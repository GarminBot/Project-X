// Der Morgengruss wartet hoechstens eine Stunde auf die Nacht (lib/engines/wake.ts).
//
// Anlass (Analyse aller Chats, 15.11.2026; Entscheid 17.11.2026 ueber die Koordination:
// «puenktlich vor vollstaendig»): ein Konto mit Wunschzeit 08:30 bekam den Gruss an 7 von 7
// Tagen erst zwischen 11:00 und 11:31. Er war um 7 Uhr wach, aber seine Uhr schickte die
// Nacht erst gegen 11 Uhr zu Garmin, und der Gruss wartete 3 Stunden plus «letzte Chance».
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeAufwachen, GEDULD_HOECHSTENS_STUNDEN, SPAET_MIN_TAGE, SPAET_FENSTER_TAGE } = await import("../lib/engines/wake.ts");
const { ENGINE_DEFAULTS, ENGINE_BEREICHE } = await import("../lib/engines/settings.ts").then((m) => ({
  ENGINE_DEFAULTS: m.ENGINE_DEFAULTS ?? m.DEFAULT_ENGINE_SETTINGS ?? m.STANDARD,
  ENGINE_BEREICHE: m.ENGINE_BEREICHE ?? m.BEREICHE,
}));
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-17";
// Zuerich im November: UTC+1.
const um = (hh, mm = 0) => new Date(`${HEUTE}T${String(hh - 1).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`);
const lauf = (hh, mm, mehr = {}) =>
  pruefeAufwachen({
    sleepHours: null,
    todayIso: HEUTE,
    aktuelleStunde: hh,
    aktuelleMinute: mm,
    wunschStunde: 8,
    wunschMinute: 30,
    schlafSignalMoeglich: true,
    zeitzone: "Europe/Zurich",
    vorher: { date: HEUTE, sleepHours: null, seenAt: um(5).toISOString() },
    jetzt: um(hh, mm),
    ...mehr,
  });

test("ohne Nacht wartet der Gruss hoechstens eine Stunde nach der Wunschzeit, nicht bis 11:30", () => {
  assert.equal(GEDULD_HOECHSTENS_STUNDEN, 1);
  assert.equal(lauf(8, 30).bereit, false, "um 08:30 wird noch gewartet");
  assert.equal(lauf(9, 29).bereit, false);
  const r = lauf(9, 30);
  assert.equal(r.bereit, true, "um 09:30 geht er ohne Schlafzahlen raus");
  assert.match(r.grund, /ohne Schlafzahlen/);
  // Auch eine hoehere Einstellung macht es nicht laenger.
  assert.equal(lauf(9, 30, { geduldStunden: 3 }).bereit, true);
  // Eine kuerzere gilt.
  assert.equal(lauf(9, 0, { geduldStunden: 0.5 }).bereit, true);
});

test("ist die Nacht vor Ablauf der Geduld fertig da, geht der Gruss mit ihr", () => {
  const r = lauf(9, 10, {
    sleepHours: 7.4,
    sleepStatus: "enhanced_confirmed_final",
    sleepEndAt: um(7, 5),
    vorher: { date: HEUTE, sleepHours: null, seenAt: um(5).toISOString() },
  });
  assert.equal(r.bereit, true);
  assert.equal(r.neuerZustand?.spaeteNaechte?.includes(HEUTE) ?? false, false, "nicht spaet");
});

test("eine spaete Nacht wird gemerkt, und sie geht ueber den Tageswechsel mit", () => {
  const r = lauf(9, 30);
  assert.deepEqual(r.neuerZustand?.spaeteNaechte, [HEUTE], "um 09:30 noch keine Nacht: heute ist spaet");
  assert.equal(r.neuerZustand?.seenAt, um(5).toISOString(), "nur die Liste aendert sich, seenAt bleibt");
  // Vor Ablauf der Geduld ist heute noch nicht spaet.
  assert.equal(lauf(9, 0).neuerZustand, null);
  // Am naechsten Tag: die Liste bleibt, der Tageszustand faengt neu an.
  const morgen = shiftIsoDate(HEUTE, 1);
  const n = pruefeAufwachen({
    sleepHours: null,
    todayIso: morgen,
    aktuelleStunde: 6,
    aktuelleMinute: 0,
    wunschStunde: 8,
    wunschMinute: 30,
    schlafSignalMoeglich: true,
    vorher: { date: HEUTE, sleepHours: null, seenAt: um(9, 30).toISOString(), spaeteNaechte: [HEUTE], gemeldetStunden: 7, korrekturGesendet: true },
    jetzt: new Date(`${morgen}T05:00:00Z`),
  });
  assert.deepEqual(n.neuerZustand?.spaeteNaechte, [HEUTE]);
  assert.equal(n.neuerZustand?.gemeldetStunden, undefined);
  assert.equal(n.neuerZustand?.korrekturGesendet, undefined);
  // Was aelter als eine Woche ist, faellt weg.
  const alt = lauf(9, 0, { vorher: { date: HEUTE, sleepHours: null, seenAt: um(5).toISOString(), spaeteNaechte: [shiftIsoDate(HEUTE, -9), shiftIsoDate(HEUTE, -2)] } });
  assert.deepEqual(alt.neuerZustand?.spaeteNaechte, [shiftIsoDate(HEUTE, -2)]);
});

test(`kam die Nacht an ${SPAET_MIN_TAGE} der letzten ${SPAET_FENSTER_TAGE} Tage zu spaet, wird gar nicht gewartet`, () => {
  const tage = (n) => Array.from({ length: n }, (_, i) => shiftIsoDate(HEUTE, -(i + 1)));
  const chronisch = { date: HEUTE, sleepHours: null, seenAt: um(5).toISOString(), spaeteNaechte: tage(SPAET_MIN_TAGE) };
  assert.equal(lauf(8, 30, { vorher: chronisch }).bereit, true, "puenktlich um 08:30, ohne zu warten");
  assert.equal(lauf(8, 29, { vorher: chronisch }).bereit, false, "nie vor der Wunschzeit");
  const knapp = { ...chronisch, spaeteNaechte: tage(SPAET_MIN_TAGE - 1) };
  assert.equal(lauf(8, 30, { vorher: knapp }).bereit, false, "bei vier von sieben wird noch gewartet");
});

test("ohne Schlafaufzeichnung zaehlt keine Nacht als spaet", () => {
  const r = lauf(9, 30, { schlafSignalMoeglich: false });
  assert.equal(r.bereit, true);
  assert.equal(r.neuerZustand?.spaeteNaechte?.length ?? 0, 0);
});

test("die Einstellung erlaubt hoechstens eine Stunde, Standard ist eine", async () => {
  const quelle = (await import("node:fs")).readFileSync(new URL("../lib/engines/settings.ts", import.meta.url), "utf8");
  assert.match(quelle, /wakeGeduldStunden: 1,/);
  assert.match(quelle, /wakeGeduldStunden: \[0, 1\],/);
  void ENGINE_DEFAULTS;
  void ENGINE_BEREICHE;
});
