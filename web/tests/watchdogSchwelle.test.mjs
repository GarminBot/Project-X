// Die Watchdog-Schwelle lag UNTER der kleinsten zulaessigen Luecke.
//
// Der Watchdog laeuft taeglich ueber Vercel Cron, und Vercel streut den
// Zeitpunkt um bis zu 59 Minuten. Daraus ergeben sich die groessten
// LEGITIMEN Luecken zwischen zwei erfolgreichen Laeufen:
//
//   0 ausgelassen -> bis 25 h
//   1 ausgelassen -> bis 49 h
//   2 ausgelassen -> bis 73 h
//
// Die Schwelle stand auf 36 h, mit dem Kommentar, das lasse "einen
// ausgelassenen Tageslauf zu". Das ist arithmetisch unmoeglich: ein einziger
// verpasster Lauf erzeugt bis zu 49 h, der Alarm faellt also GARANTIERT — und
// zwar rund zwoelf Stunden bevor der naechste Lauf ueberhaupt faellig waere.
//
// Belegt durch drei Alarme in acht Tagen (19.08., 21.08. 02:41, 26.08. 02:20),
// jeder exakt 36 h nach dem letzten Lauf, und jedes Mal war der 10-Minuten-Takt
// nachweislich gesund.
//
// Warum das mehr ist als Kosmetik: ein Alarm, der alle paar Tage ohne
// Handlungsbedarf eintrifft, bringt einem bei, Alarme zu ignorieren — und
// beschaedigt damit genau den einen, auf den es ankommt. lib/opsAlarm.ts sagt
// das selbst ("bis niemand mehr hinsieht").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { WATCHDOG_GRENZE_MIN, TAKT_GRENZE_MIN } = await import("../lib/heartbeat.ts");

/** Groesste Luecke, die bei `ausgelassen` verpassten Tageslaeufen entstehen kann. */
const groessteLuecke = (ausgelassen) => (ausgelassen + 1) * 24 * 60 + 59;

test("die Schwelle passt zum Zeitplan", async (t) => {
  await t.test("ein ausgelassener Tageslauf loest KEINEN Alarm aus", () => {
    // Das ist die Zusage, die der alte Kommentar gemacht und der alte Wert
    // gebrochen hat.
    assert.ok(
      WATCHDOG_GRENZE_MIN > groessteLuecke(1),
      `${WATCHDOG_GRENZE_MIN} Min liegt unter ${groessteLuecke(1)} Min — ein einzelner verpasster Lauf alarmiert`,
    );
  });

  await t.test("zwei ausgelassene melden sich aber", () => {
    // Sonst waere die Schwelle so weit oben, dass ein echter Ausfall tagelang
    // unbemerkt bliebe.
    assert.ok(
      WATCHDOG_GRENZE_MIN < groessteLuecke(2),
      `${WATCHDOG_GRENZE_MIN} Min liegt ueber ${groessteLuecke(2)} Min — zwei verpasste Laeufe blieben stumm`,
    );
  });

  await t.test("der alte Wert wuerde diesen Test nicht bestehen", () => {
    // Gegenprobe: der Test prueft wirklich etwas.
    assert.ok(36 * 60 < groessteLuecke(1), "die Rechnung selbst ist falsch aufgesetzt");
  });
});

test("der zweite taegliche Anlauf existiert", async (t) => {
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const watchdogs = vercel.crons.filter((c) => c.path.startsWith("/api/cron/watchdog"));

  await t.test("es sind zwei", () => {
    // Ein Aussetzer zaehlt damit nicht mehr als ausgelassener Tag: Vercel
    // muesste BEIDE Stunden verpassen.
    assert.equal(watchdogs.length, 2, "der zweite Anlauf fehlt");
  });

  await t.test("zu deutlich verschiedenen Stunden", () => {
    const stunden = watchdogs.map((c) => Number(c.schedule.split(" ")[1])).sort((a, b) => a - b);
    const abstand = Math.min(stunden[1] - stunden[0], 24 - (stunden[1] - stunden[0]));
    assert.ok(abstand >= 6, `nur ${abstand} h auseinander — ein Ausfallfenster traefe beide`);
  });

  await t.test("jeder mit EIGENEM Pfad", () => {
    // Ob Vercel zwei Eintraege mit demselben Pfad als zwei Jobs akzeptiert,
    // ist nicht dokumentiert — und ein Irrtum bricht das GESAMTE Deployment,
    // nicht nur den Cron. Das ist hier schon einmal passiert.
    assert.equal(new Set(watchdogs.map((c) => c.path)).size, 2);
  });

  await t.test("und laeuft taeglich, wie Hobby es verlangt", () => {
    // Haeufigere Ausdruecke lassen das Deployment scheitern.
    for (const c of watchdogs) {
      assert.match(c.schedule, /^0 \d+ \* \* \*$/, `${c.path}: ${c.schedule} laeuft oefter als taeglich`);
    }
  });

  await t.test("die zweite Route ist ein reiner Re-Export", () => {
    const s = readFileSync(new URL("../app/api/cron/watchdog-2/route.ts", import.meta.url), "utf8");
    assert.match(s, /export \{ GET \} from "\.\.\/watchdog\/route";/);
    // runtime und maxDuration muessen statisch lesbare Literale sein — ein
    // Re-Export laesst den Build fehlschlagen.
    assert.match(s, /export const runtime = "nodejs";/);
    assert.match(s, /export const maxDuration = 60;/);
  });
});

test("die Gegenrichtung bleibt unangetastet", async (t) => {
  await t.test("der externe Takt wird weiterhin nach 60 Minuten als tot gemeldet", () => {
    // Er laeuft alle 10 Minuten — fuenf ausgelassene Laeufe sind reichlich
    // Toleranz, und ein echter Ausfall faellt am selben Tag auf.
    assert.equal(TAKT_GRENZE_MIN, 60);
  });
});
