// "Noch nie gelaufen" ist kein Beleg fuer einen Ausfall.
//
// Der erste ops-Alarm dieses Projekts war ein Fehlalarm — und zwar aus dem
// Code, der die Alarme ueberhaupt erst eingefuehrt hat. Die Puls-Tabelle wurde
// am 18.08. angelegt; der Watchdog laeuft ueber Vercel Cron einmal taeglich um
// 12:00. Der erste externe Tick am 19.08. um 09:21 fand keine Watchdog-Zeile,
// las das als "tot" und meldete es (dedup_key watchdog-tot-2026-08-19,
// nachgelesen in der Produktions-DB).
//
// Der Watchdog selbst hat fuer genau diese Lage eine Fehlalarm-Bremse: er
// verlangt einen ZWEITEN, unabhaengigen Beleg, bevor er alarmiert. Die
// Gegenrichtung hatte keine. Ein Fehlalarm am ersten Tag ist teurer als er
// aussieht — er bringt dem Betreiber bei, ops-Nachrichten wegzuwischen.
//
// Geprueft wird hier die reine Entscheidungslogik gegen die vier Lagen, die
// real vorkommen. Die Route selbst braucht dafuer keine Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alterMinuten, WATCHDOG_GRENZE_MIN } from "../lib/heartbeat.ts";

const MIN = 60_000;

/**
 * Die Entscheidung aus app/api/cron/activity-check/route.ts, isoliert.
 *
 * Rueckgabe: was der Tick tut — nichts, die Uhr starten, oder alarmieren.
 */
function entscheide({ watchdog, erwartetSeit }, jetzt) {
  let bezug = watchdog;
  let gesetzt = false;
  if (!watchdog) {
    if (!erwartetSeit) {
      gesetzt = true;
      bezug = null;
    } else {
      bezug = erwartetSeit;
    }
  }
  const alter = alterMinuten(bezug, jetzt);
  return { alarm: alter !== null && alter > WATCHDOG_GRENZE_MIN, uhrGestartet: gesetzt, alter };
}

const JETZT = new Date("2026-08-19T09:21:00Z").getTime();
const vor = (min) => ({ at: new Date(JETZT - min * MIN), note: null });

test("Watchdog-Gegenprobe", async (t) => {
  await t.test("der reale Fehlalarm vom 19.08. tritt nicht mehr auf", () => {
    // Tabelle frisch, Watchdog noch nie gelaufen, keine Marke.
    const e = entscheide({ watchdog: null, erwartetSeit: null }, JETZT);
    assert.equal(e.alarm, false, "meldet den Watchdog weiterhin als tot");
    assert.equal(e.uhrGestartet, true, "die Verfallsuhr wurde nicht gestartet");
  });

  await t.test("die Uhr wird nur EINMAL gestartet, danach laeuft sie", () => {
    // Zweiter Tick, 10 Minuten spaeter: die Marke steht, kein Alarm, kein
    // erneutes Setzen — sonst liefe die Uhr nie ab.
    const e = entscheide({ watchdog: null, erwartetSeit: vor(10) }, JETZT);
    assert.equal(e.uhrGestartet, false, "die Marke wird aufgefrischt");
    assert.equal(e.alarm, false);
    assert.equal(e.alter, 10);
  });

  await t.test("bleibt der Watchdog wirklich aus, feuert der Alarm — ab der Marke gemessen", () => {
    const knappDrunter = entscheide({ watchdog: null, erwartetSeit: vor(WATCHDOG_GRENZE_MIN) }, JETZT);
    assert.equal(knappDrunter.alarm, false, "die Grenze selbst darf noch nicht ausloesen");
    const drueber = entscheide({ watchdog: null, erwartetSeit: vor(WATCHDOG_GRENZE_MIN + 1) }, JETZT);
    assert.equal(drueber.alarm, true, "ueber der Schwelle fehlt der Alarm");
  });

  await t.test("ein paar ausgelassene Stundenlaeufe alarmieren nicht", () => {
    // Die Lehre aus der Tages-Zeit dieses Watchdogs: die Schwelle stand mit
    // 36 h UNTER der Luecke, die ein einziger verpasster Tageslauf erzeugt
    // (bis 49 h) — und alarmierte dreimal in acht Tagen bei gesundem Takt.
    // Seit dem Pro-Tarif laeuft der Watchdog stuendlich; die Regel ist
    // dieselbe, nur kleiner: fuenf Aussetzer sind Toleranz (siehe
    // lib/heartbeat.ts, tests/watchdogSchwelle.test.mjs rechnet es nach).
    const e = entscheide({ watchdog: vor(4 * 60), erwartetSeit: null }, JETZT);
    assert.equal(e.alarm, false, "vier verpasste Stundenlaeufe alarmieren schon");
  });

  await t.test("ein echter Ausfall wird weiterhin gemeldet (Regression)", () => {
    // Acht Stunden: mehr, als die tolerierten Aussetzer erklaeren koennen —
    // hier ist wirklich etwas kaputt. Und er faellt am selben Tag auf, nicht
    // erst nach zweien wie bei zwei Tageslaeufen.
    const e = entscheide({ watchdog: vor(8 * 60), erwartetSeit: null }, JETZT);
    assert.equal(e.alarm, true);
    assert.equal(e.uhrGestartet, false, "bei vorhandener Watchdog-Zeile wird keine Marke gesetzt");
  });

  await t.test("ein normaler Stundenlauf loest nichts aus (Regression)", () => {
    // 65 Minuten: ein Lauf, der ein paar Minuten spaet dran ist — Normalfall.
    const e = entscheide({ watchdog: vor(65), erwartetSeit: null }, JETZT);
    assert.equal(e.alarm, false, `65 Min alter Lauf hat alarmiert (alter ${e.alter})`);
  });

  await t.test("laeuft der Watchdog nach der Marke doch noch, gewinnt sein Puls", () => {
    // Sonst haette die alte Marke Vorrang und wuerde nach Ablauf der Schwelle alarmieren,
    // obwohl der Watchdog gerade eben gelaufen ist.
    const e = entscheide({ watchdog: vor(30), erwartetSeit: vor(50 * 60) }, JETZT);
    assert.equal(e.alarm, false);
    assert.equal(e.alter, 30, "die veraltete Marke hat den frischen Puls verdraengt");
  });
});

// Die Pruefungen oben laufen gegen eine Nachbildung der Entscheidung, weil die
// Route eine Datenbank braucht. Damit beide nicht auseinanderlaufen, wird die
// Route selbst auf die drei Eigenschaften geprueft, an denen der Fehlalarm hing.
test("die Route selbst", async (t) => {
  const { readFileSync } = await import("node:fs");
  const quelle = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
  const code = quelle
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//"))
    .join("\n");

  await t.test("alarmiert nicht mehr bei fehlender Zeile", () => {
    assert.ok(
      !/alter === null \|\| alter > WATCHDOG_GRENZE_MIN/.test(code),
      'die alte Bedingung "alter === null ||" steht wieder in der Route',
    );
    assert.ok(/alter !== null && alter > WATCHDOG_GRENZE_MIN/.test(code), "die neue Bedingung fehlt");
  });

  await t.test("startet stattdessen die Verfallsuhr", () => {
    assert.ok(code.includes('lesePuls("watchdog-erwartet-seit")'), "die Marke wird nicht gelesen");
    assert.ok(code.includes('merkePuls("watchdog-erwartet-seit"'), "die Marke wird nicht gesetzt");
  });

  await t.test("taeuscht dabei keinen Watchdog-Lauf vor", () => {
    // In die Watchdog-Zeile zu schreiben wuerde einen echten Ausfall
    // dauerhaft verdecken.
    assert.ok(!/merkePuls\("watchdog"/.test(code), "die Route schreibt in die Watchdog-Zeile");
  });
});
