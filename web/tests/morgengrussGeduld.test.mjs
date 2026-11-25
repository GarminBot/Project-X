// Der Morgengruss wartet auf die Nacht: vollstaendig vor puenktlich (lib/engines/wake.ts).
//
// Entscheid Fynn, 25.11.2026: "Jetzt bekomm ich immer eine nachricht ohne schlaf weil ich noch
// am schlafen war ... ändere das wieder zurück dass wir halt später die nachricht bekommen dafür
// mit allen infos. So wie es vorher war."
//
// Vom 17.11. bis 25.11. wartete der Gruss hoechstens eine Stunde nach der Wunschzeit auf die
// Nacht und nach fuenf spaeten Naechten in sieben Tagen gar nicht mehr («puenktlich vor
// vollstaendig», Entscheid ueber die Koordination). Seit dem 25.11. gilt wieder der Stand davor:
// ohne fertige Nacht geht der Gruss erst, wenn seit der Wunschzeit 3 h vorbei sind UND das
// Morgenfenster in einer Stunde schliesst. Bei einer Wunschzeit bis 08:00 ist das 11:00.
// Dieser Waechter haelt das fest. Wird er rot, zuerst REGELN.md lesen, nicht den Test anpassen.
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeAufwachen } = await import("../lib/engines/wake.ts");
const { STANDARD_ENGINE_SETTINGS, GRENZEN } = await import("../lib/engines/settings.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-25";
// Zuerich im November: UTC+1.
const utc = (hh, mm = 0) => new Date(`${HEUTE}T${String(hh - 1).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`);
/** Ein Lauf der Aufwach-Pruefung um hh:mm Ortszeit, Wunschzeit [Stunde, Minute]. */
const lauf = ([wunschStunde, wunschMinute], hh, mm, mehr = {}) =>
  pruefeAufwachen({
    sleepHours: null,
    todayIso: HEUTE,
    aktuelleStunde: hh,
    aktuelleMinute: mm,
    wunschStunde,
    wunschMinute,
    schlafSignalMoeglich: true,
    zeitzone: "Europe/Zurich",
    vorher: { date: HEUTE, sleepHours: null, seenAt: utc(5).toISOString() },
    jetzt: utc(hh, mm),
    ...mehr,
  });

test("ohne Nacht kein Gruss eine Stunde nach der Wunschzeit: er schlaeft vielleicht noch", () => {
  // Wunschzeit 07:00: das Fenster schliesst um 12:00, die Notbremse greift eine Stunde davor.
  const r0800 = lauf([7, 0], 8, 0);
  assert.equal(r0800.bereit, false, "um 08:00 wird gewartet (vom 17.11. bis 25.11. ging er hier ohne Schlaf)");
  assert.match(r0800.grund, /schläft vermutlich noch/);
  assert.equal(lauf([7, 0], 10, 0).bereit, false, "3 h allein reichen nicht, das Fenster ist noch zwei Stunden offen");
  assert.equal(lauf([7, 0], 10, 59).bereit, false);
  const r1100 = lauf([7, 0], 11, 0);
  assert.equal(r1100.bereit, true, "um 11:00 geht er, damit er sicher kommt");
  assert.match(r1100.grund, /ohne Schlafzahlen/);

  // Wunschzeit 08:30: das Fenster reicht bis 12:30, die Notbremse greift um 11:30.
  assert.equal(lauf([8, 30], 9, 30).bereit, false, "eine Stunde nach der Wunschzeit wird weiter gewartet");
  assert.equal(lauf([8, 30], 11, 29).bereit, false);
  assert.equal(lauf([8, 30], 11, 30).bereit, true);
});

test("schlaeft er laenger, kommt der Gruss nach dem Aufstehen, mit der ganzen Nacht", () => {
  // Wunschzeit 07:00, wach um 09:30, Garmin schreibt die Nacht um 09:40 fertig.
  const nacht = { sleepHours: 8.9, sleepStatus: "enhanced_confirmed_final", sleepEndAt: utc(9, 30) };
  assert.equal(lauf([7, 0], 8, 0).bereit, false, "um 08:00 schlaeft er noch");
  const kurzWach = lauf([7, 0], 9, 40, nacht);
  assert.equal(kurzWach.bereit, false);
  assert.match(kurzWach.grund, /erst seit 10 Min wach/);
  const wach = lauf([7, 0], 9, 50, {
    ...nacht,
    vorher: { date: HEUTE, sleepHours: 8.9, sleepStatus: "enhanced_confirmed_final", seenAt: utc(9, 40).toISOString() },
  });
  assert.equal(wach.bereit, true, wach.grund);
  assert.match(wach.grund, /Schlaf 8\.9 h abgeschlossen, seit 20 Min wach/);
  assert.equal(wach.vorbehalt, undefined, "eine bestaetigte Nacht steht ohne Vorbehalt im Gruss");
});

test("liefert die Uhr die Nacht erst spaet, wartet der Gruss auf sie statt ohne sie zu gehen", () => {
  // Das Konto, fuer das am 17.11. gekuerzt wurde: Wunschzeit 08:30, wach seit 07:11, die Uhr
  // schickt die Nacht erst gegen 10:40 zu Garmin.
  assert.equal(lauf([8, 30], 9, 30).bereit, false);
  const r = lauf([8, 30], 10, 40, { sleepHours: 7.2, sleepStatus: "enhanced_confirmed_final", sleepEndAt: utc(7, 11) });
  assert.equal(r.bereit, true, r.grund);
  assert.match(r.grund, /Schlaf 7\.2 h abgeschlossen/);
});

test("die Liste der spaeten Naechte aus dem 17.-25.11. aendert nichts und verschwindet am naechsten Tag", () => {
  // In der Produktion steht sie noch in manchem wake_state. Sie darf den Gruss nicht mehr
  // puenktlich ohne Nacht ausloesen.
  const tage = Array.from({ length: 7 }, (_, i) => shiftIsoDate(HEUTE, -(i + 1)));
  const alt = { date: HEUTE, sleepHours: null, seenAt: utc(5).toISOString(), spaeteNaechte: tage };
  assert.equal(lauf([8, 30], 8, 30, { vorher: alt }).bereit, false, "nicht sofort zur Wunschzeit");
  assert.equal(lauf([8, 30], 9, 30, { vorher: alt }).bereit, false, "und auch nicht nach einer Stunde");
  const morgen = shiftIsoDate(HEUTE, 1);
  const n = pruefeAufwachen({
    sleepHours: null,
    todayIso: morgen,
    aktuelleStunde: 6,
    aktuelleMinute: 0,
    wunschStunde: 8,
    wunschMinute: 30,
    schlafSignalMoeglich: true,
    vorher: alt,
    jetzt: new Date(`${morgen}T05:00:00Z`),
  });
  assert.ok(n.neuerZustand, "ein neuer Tag beginnt mit einem neuen Zustand");
  assert.equal("spaeteNaechte" in n.neuerZustand, false);
});

test("Einstellungen: 3 h Geduld, bis 12 h einstellbar, und die Notbremse vor Fensterende wirkt", () => {
  assert.equal(STANDARD_ENGINE_SETTINGS.wakeGeduldStunden, 3);
  assert.deepEqual(GRENZEN.wakeGeduldStunden, [0, 12]);
  assert.equal(STANDARD_ENGINE_SETTINGS.wakeLetzteChanceMinuten, 60);
  // Die «letzte Chance» zaehlt wieder: mit 120 Minuten greift die Notbremse schon um 10:00.
  assert.equal(lauf([7, 0], 10, 0).bereit, false);
  assert.equal(lauf([7, 0], 10, 0, { letzteChanceMinuten: 120 }).bereit, true);
  // Eine kurze Geduld allein holt den Gruss nicht vor: beide Bedingungen muessen erfuellt sein.
  assert.equal(lauf([7, 0], 8, 0, { geduldStunden: 1 }).bereit, false);
});

test("ohne Schlafaufzeichnung entscheidet die Uhrzeit", () => {
  const r = lauf([7, 0], 7, 0, { schlafSignalMoeglich: false });
  assert.equal(r.bereit, true);
  assert.match(r.grund, /Uhrzeit entscheidet/);
});
