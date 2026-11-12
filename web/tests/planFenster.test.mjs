// Die eine Regel fuer genau und Vorschau (lib/planFenster.ts): Kalenderwochen, die
// Wochenplanung ab Sonntag 18 Uhr Zuerich, Nachholen bis Dienstag 18 Uhr.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fensterLaenge,
  fensterTage,
  genauBisAm,
  planFenster,
  planungsWoche,
  sonntagDerWoche,
  wochenplanungAb,
  wochenplanungFaellig,
  WOCHENPLANUNG_AB_STUNDE,
  WOCHENPLANUNG_NACHHOLEN_STUNDEN,
} from "../lib/planFenster.ts";

// Zuercher Ortszeit im November 2026 ist UTC+1.
const um = (isoUtc) => new Date(isoUtc);

test("mitten in der Woche: genau bis Sonntag, danach eine Woche Vorschau", () => {
  // Do 12.11.2026, 10:00 Zuerich
  const f = planFenster(um("2026-11-12T09:00:00Z"));
  assert.deepEqual(f, { von: "2026-11-12", genauBis: "2026-11-15", bis: "2026-11-22" });
  assert.equal(fensterLaenge(f), 11);
  assert.deepEqual(fensterTage(f).slice(0, 2), ["2026-11-12", "2026-11-13"]);
  assert.equal(fensterTage(f).at(-1), "2026-11-22");
  // Die Wochenplanung kennt dieselbe Woche — sie ist mitten in der Woche ja nicht dran.
  assert.deepEqual(planFenster(um("2026-11-12T09:00:00Z"), "wochenplanung"), f);
});

test("Sonntag vor 18 Uhr gehoert noch zur laufenden Woche, ab 18 Uhr ist die naechste dran", () => {
  const vorher = planFenster(um("2026-11-15T16:59:00Z")); // So 17:59
  assert.deepEqual(vorher, { von: "2026-11-15", genauBis: "2026-11-15", bis: "2026-11-22" });
  assert.equal(fensterLaenge(vorher), 8);

  const neuaufbau = planFenster(um("2026-11-15T17:00:00Z")); // So 18:00
  assert.deepEqual(neuaufbau, { von: "2026-11-15", genauBis: "2026-11-22", bis: "2026-11-29" });
  assert.equal(fensterLaenge(neuaufbau), 15);

  // Die Wochenplanung laesst den Sonntag stehen und schreibt ab Montag.
  const woche = planFenster(um("2026-11-15T17:00:00Z"), "wochenplanung");
  assert.deepEqual(woche, { von: "2026-11-16", genauBis: "2026-11-22", bis: "2026-11-29" });
  assert.equal(fensterLaenge(woche), 14);
  assert.equal(planungsWoche(um("2026-11-15T17:00:00Z")), "2026-11-16");
  assert.equal(planungsWoche(um("2026-11-15T16:59:59Z")), "2026-11-09");
});

test("am Montag nachgeholt: ab heute, die ganze Woche genau", () => {
  const f = planFenster(um("2026-11-16T03:30:00Z"), "wochenplanung"); // Mo 04:30
  assert.deepEqual(f, { von: "2026-11-16", genauBis: "2026-11-22", bis: "2026-11-29" });
});

test("18 Uhr Zuerich auch an den Umstellungstagen", () => {
  assert.equal(WOCHENPLANUNG_AB_STUNDE, 18);
  // 25.10.2026: Ende der Sommerzeit, abends gilt UTC+1.
  assert.equal(wochenplanungAb("2026-10-26").toISOString(), "2026-10-25T17:00:00.000Z");
  // 29.03.2026: Beginn der Sommerzeit, abends gilt UTC+2.
  assert.equal(wochenplanungAb("2026-03-30").toISOString(), "2026-03-29T16:00:00.000Z");
  // Ein gewoehnlicher Sommersonntag.
  assert.equal(wochenplanungAb("2026-07-13").toISOString(), "2026-07-12T16:00:00.000Z");
  assert.throws(() => wochenplanungAb("kein-datum"));
});

test("Sonntag der Woche: von jedem Tag aus derselbe", () => {
  for (const tag of ["2026-11-09", "2026-11-11", "2026-11-14", "2026-11-15"]) assert.equal(sonntagDerWoche(tag), "2026-11-15");
  assert.equal(sonntagDerWoche("2026-11-16"), "2026-11-22");
});

test("genau bis: der Sonntag dieser Woche, am Sonntag erst nach der Planung der naechsten", () => {
  assert.equal(genauBisAm("2026-11-12", null), "2026-11-15");
  assert.equal(genauBisAm("2026-11-12", um("2026-11-12T08:00:00Z")), "2026-11-15");
  assert.equal(genauBisAm("2026-11-15", null), "2026-11-15");
  assert.equal(genauBisAm("2026-11-15", um("2026-11-15T16:59:00Z")), "2026-11-15");
  assert.equal(genauBisAm("2026-11-15", um("2026-11-15T17:00:00Z")), "2026-11-22");
  // Montag: die Woche ist die laufende, gleich ob die Planung gestern gelang.
  assert.equal(genauBisAm("2026-11-16", um("2026-11-15T17:30:00Z")), "2026-11-22");
  assert.equal(genauBisAm("2026-11-16", um("2026-11-08T17:30:00Z")), "2026-11-22");
});

test("die Anzeige zeigt, was die Planung geschrieben hat — zu jeder Stunde, auch ueber die Umstellung", () => {
  // Nach einer gelungenen Planung zum Zeitpunkt t (Anker = t) muss die Anzeige am selben
  // Tag genau dort enden, wo die Planung genau geschrieben hat. Zwei Wochen stuendlich,
  // einmal ueber das Ende der Sommerzeit.
  const start = Date.parse("2026-10-19T00:00:00Z");
  for (let h = 0; h < 14 * 24; h++) {
    const t = new Date(start + h * 3_600_000);
    const heute = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
    for (const art of ["neuaufbau", "wochenplanung"]) {
      const f = planFenster(t, art);
      assert.equal(genauBisAm(heute, t), f.genauBis, `${t.toISOString()} ${art}`);
      assert.ok(f.von <= f.genauBis && f.genauBis < f.bis, `${t.toISOString()} ${art}`);
      assert.equal(new Date(`${f.genauBis}T12:00:00Z`).getUTCDay(), 0, "genau bis ist ein Sonntag");
      assert.equal(new Date(`${f.bis}T12:00:00Z`).getUTCDay(), 0, "die Vorschau endet am Sonntag");
      // Direkt nach einer Planung ist die Wochenplanung nie faellig.
      assert.equal(wochenplanungFaellig(t, t).faellig, false, `${t.toISOString()} ${art}`);
    }
  }
});

test("faellig ab Sonntag 18 Uhr, bis Dienstag 18 Uhr nachholbar — nicht mitten in der Woche", () => {
  assert.equal(WOCHENPLANUNG_NACHHOLEN_STUNDEN, 48);
  const letzte = um("2026-11-12T08:00:00Z"); // Do: ein Neuaufbau aus einem Ereignis

  // Ausgeliefert am Donnerstag: kein Konto wird sofort umgeplant.
  assert.equal(wochenplanungFaellig(um("2026-11-12T12:00:00Z"), um("2026-11-01T17:30:00Z")).faellig, false);
  // Sonntag 17:59 noch nicht, 18:00 schon.
  assert.equal(wochenplanungFaellig(um("2026-11-15T16:59:00Z"), letzte).faellig, false);
  const so = wochenplanungFaellig(um("2026-11-15T17:00:00Z"), letzte);
  assert.equal(so.faellig, true);
  assert.equal(so.woche, "2026-11-16");
  assert.equal(so.ab.toISOString(), "2026-11-15T17:00:00.000Z");
  // Gelungen um 18:10: erledigt, auch fuer die Laeufe danach.
  assert.equal(wochenplanungFaellig(um("2026-11-15T19:00:00Z"), um("2026-11-15T17:10:00Z")).faellig, false);
  assert.equal(wochenplanungFaellig(um("2026-11-16T09:00:00Z"), um("2026-11-15T17:10:00Z")).faellig, false);
  // Gescheitert: nachholen bis Dienstag 18 Uhr.
  assert.equal(wochenplanungFaellig(um("2026-11-16T09:00:00Z"), letzte).faellig, true);
  assert.equal(wochenplanungFaellig(um("2026-11-17T17:00:00Z"), letzte).faellig, true);
  assert.equal(wochenplanungFaellig(um("2026-11-17T17:01:00Z"), letzte).faellig, false);
  // Noch nie geplant (kein Anker): ebenso nur im Fenster.
  assert.equal(wochenplanungFaellig(um("2026-11-15T17:30:00Z"), null).faellig, true);
  assert.equal(wochenplanungFaellig(um("2026-11-19T12:00:00Z"), null).faellig, false);
});
