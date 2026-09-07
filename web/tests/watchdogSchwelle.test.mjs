// Die Watchdog-Schwelle muss zum Zeitplan passen — und der Zeitplan steht in
// vercel.json, nicht in einem Kommentar.
//
// ── DIE GESCHICHTE ─────────────────────────────────────────────────────────
// Die Schwelle lag einmal UNTER der kleinsten zulaessigen Luecke: 36 h bei
// einem taeglichen Lauf mit bis zu 59 Minuten Streuung. Ein einziger
// verpasster Lauf erzeugt bis zu 49 h, der Alarm fiel also GARANTIERT — belegt
// durch drei Alarme in acht Tagen, jedes Mal bei gesundem Takt. Ein Alarm,
// der alle paar Tage ohne Handlungsbedarf eintrifft, bringt einem bei, Alarme
// zu ignorieren — und beschaedigt damit genau den einen, auf den es ankommt.
//
// Deshalb wird die Schwelle hier AUS DEM ZEITPLAN nachgerechnet, statt eine
// Zahl festzunageln: aendert jemand vercel.json, ohne die Schwelle
// mitzuziehen, faellt dieser Test.
//
// Seit dem Pro-Tarif (07.09.2026) laeuft der Watchdog stuendlich, ein Eintrag
// statt zweier Attrappen mit eigenem Pfad.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { WATCHDOG_GRENZE_MIN, TAKT_GRENZE_MIN } = await import("../lib/heartbeat.ts");

const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const watchdogs = vercel.crons.filter((c) => c.path.startsWith("/api/cron/watchdog"));

/**
 * Groesstes Intervall (Minuten) zwischen zwei Laeufen eines Cron-Ausdrucks.
 * Getragen werden die Formen, die dieses Projekt benutzt: "M * * * *"
 * (stuendlich), "*\/N * * * *" (alle N Minuten) und "M h1,h2,... * * *"
 * (feste Stunden am Tag).
 */
function intervallMin(schedule) {
  const [minute, stunde] = schedule.split(" ");
  if (stunde === "*" && /^\d+$/.test(minute)) return 60;
  const alleN = minute.match(/^\*\/(\d+)$/);
  if (alleN && stunde === "*") return Number(alleN[1]);
  if (/^\d+$/.test(minute) && /^[\d,]+$/.test(stunde)) {
    const h = stunde.split(",").map(Number).sort((a, b) => a - b);
    if (h.length === 1) return 24 * 60;
    let max = 0;
    for (let i = 0; i < h.length; i++) {
      const naechste = i + 1 < h.length ? h[i + 1] : h[0] + 24;
      max = Math.max(max, (naechste - h[i]) * 60);
    }
    return max;
  }
  throw new Error(`Cron-Ausdruck nicht getragen: ${schedule}`);
}

/** Vercel Pro trifft die Minute; etwas Luft bleibt fuer Start und Laufzeit. */
const STREUUNG_MIN = 15;
/** Groesste Luecke, die bei `ausgelassen` verpassten Laeufen entstehen kann. */
const groessteLuecke = (intervall, ausgelassen) => (ausgelassen + 1) * intervall + STREUUNG_MIN;

test("der Watchdog steht genau einmal in vercel.json", async (t) => {
  await t.test("ein Eintrag, kein Attrappen-Pfad mehr", () => {
    assert.equal(watchdogs.length, 1, "genau ein Watchdog-Eintrag");
    assert.equal(watchdogs[0].path, "/api/cron/watchdog");
  });

  await t.test("und laeuft mindestens stuendlich", () => {
    // Der externe Takt wird nach 60 Minuten als tot gemeldet; ein Watchdog,
    // der seltener nachsieht, meldet zu spaet.
    assert.ok(intervallMin(watchdogs[0].schedule) <= 60, `${watchdogs[0].schedule} ist seltener als stuendlich`);
  });
});

test("die Schwelle passt zum Zeitplan", async (t) => {
  const intervall = intervallMin(watchdogs[0].schedule);
  // Dasselbe Mass wie TAKT_GRENZE_MIN fuer den 10-Minuten-Takt: fuenf
  // ausgelassene Laeufe sind Toleranz, der sechste ist ein Ausfall.
  const TOLERIERT = 5;

  await t.test(`${TOLERIERT} ausgelassene Laeufe loesen KEINEN Alarm aus`, () => {
    assert.ok(
      WATCHDOG_GRENZE_MIN > groessteLuecke(intervall, TOLERIERT),
      `${WATCHDOG_GRENZE_MIN} Min liegt unter ${groessteLuecke(intervall, TOLERIERT)} Min`,
    );
  });

  await t.test(`${TOLERIERT + 1} ausgelassene melden sich aber`, () => {
    assert.ok(
      WATCHDOG_GRENZE_MIN < groessteLuecke(intervall, TOLERIERT + 1),
      `${WATCHDOG_GRENZE_MIN} Min liegt ueber ${groessteLuecke(intervall, TOLERIERT + 1)} Min — ein Ausfall bliebe zu lange stumm`,
    );
  });

  await t.test("die alte Tages-Schwelle wuerde diesen Test nicht bestehen", () => {
    // Gegenprobe: der Test prueft wirklich etwas. 52 h passten zu zwei
    // Tageslaeufen, nicht zu einem stuendlichen.
    assert.ok(52 * 60 > groessteLuecke(intervall, TOLERIERT + 1), "die Rechnung selbst ist falsch aufgesetzt");
  });

  await t.test("die Intervall-Rechnung kennt die drei Formen dieses Projekts", () => {
    assert.equal(intervallMin("0 * * * *"), 60);
    assert.equal(intervallMin("*/30 * * * *"), 30);
    assert.equal(intervallMin("0 1,12 * * *"), 13 * 60);
    assert.equal(intervallMin("30 3,11,19 * * *"), 8 * 60);
    assert.equal(intervallMin("0 12 * * *"), 24 * 60);
  });
});

test("die Gegenrichtung bleibt unangetastet", async (t) => {
  await t.test("der externe Takt wird weiterhin nach 60 Minuten als tot gemeldet", () => {
    // Er laeuft alle 10 Minuten — fuenf ausgelassene Laeufe sind reichlich
    // Toleranz, und ein echter Ausfall faellt am selben Tag auf.
    assert.equal(TAKT_GRENZE_MIN, 60);
  });
});
