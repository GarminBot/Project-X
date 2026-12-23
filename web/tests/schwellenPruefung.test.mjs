// Eine neue Schwelle wird geprueft, bevor sie gilt (lib/schwellenPruefung.ts, R-126, 23.12.2026).
//
// Abnahme S-18: 20-Minuten-Lauftest, das Tempo wird durch 0.95 geteilt; steigt die Leistung und
// faellt der Schwellenpuls dabei deutlich, wird der Puls nicht uebernommen, sondern erfragt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const p = await import("../lib/schwellenPruefung.ts");
const { zielbaenderAus, zielwertBefunde, zielbaenderBlock } = await import("../lib/zielBaender.ts");
const { executePerformanceTool } = await import("../lib/performanceTool.ts");
const { uebernehmeSchwellenwerte } = await import("../lib/garminMetrics.ts");
const { ftpAusApple } = await import("../lib/healthkit/stammdaten.ts");
const { addCoachMessage, getAthleteProfile, aendereLeistungsschwellen } = await import("../lib/repo.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

const HEUTE = "2026-12-23";
const pruefe = (feld, neu, bisher, mehr = {}) => p.pruefeNeueSchwelle({ feld, neu, bisher, heute: HEUTE, ...mehr });

test("Abweichung zum Vorwert: mehr als 5 % oder mehr als 5 Schlaege heisst nachfragen", () => {
  assert.equal(pruefe("ftpWatts", 210, { ftpWatts: 200 }), null, "genau 5 % gilt noch");
  assert.match(pruefe("ftpWatts", 211, { ftpWatts: 200 }), /200 W auf 211 W.*5\.5 %/);
  assert.match(pruefe("ftpWatts", 189, { ftpWatts: 200 }), /Unterschied/);
  assert.equal(pruefe("lthrRun", 165, { lthrRun: 170 }), null);
  assert.match(pruefe("lthrRun", 164, { lthrRun: 170 }), /6 Schläge/);
  assert.match(pruefe("thresholdPaceMinPerKm", 4.5, { thresholdPaceMinPerKm: 5 }), /5:00.*4:30/);
  assert.equal(pruefe("ftpWatts", 250, {}), null, "ohne Vorwert gibt es nichts zu vergleichen");
  assert.equal(pruefe("ftpWatts", 250, null), null);
});

test("gegen die Richtung der Leistung: schneller, aber der Schwellenpuls faellt", () => {
  const bisher = { thresholdPaceMinPerKm: 5, lthrRun: 170 };
  assert.match(pruefe("lthrRun", 166, bisher, { gleichzeitig: { thresholdPaceMinPerKm: 4.9, lthrRun: 166 } }), /obwohl die Leistung im selben Test gestiegen/);
  assert.match(pruefe("lthrRun", 174, bisher, { gleichzeitig: { thresholdPaceMinPerKm: 5.1, lthrRun: 174 } }), /gesunken/);
  // Zwei Schlaege sind Rauschen, dieselbe Richtung passt.
  assert.equal(pruefe("lthrRun", 168, bisher, { gleichzeitig: { thresholdPaceMinPerKm: 4.9, lthrRun: 168 } }), null);
  assert.equal(pruefe("lthrRun", 174, bisher, { gleichzeitig: { thresholdPaceMinPerKm: 4.9, lthrRun: 174 } }), null);
  assert.equal(pruefe("lthrRun", 166, bisher), null, "ohne Leistung aus demselben Test kein Urteil ueber die Richtung");
  assert.match(pruefe("lthrRide", 160, { ftpWatts: 200, lthrRide: 164 }, { gleichzeitig: { ftpWatts: 206, lthrRide: 160 } }), /gestiegen/);
});

test("ein Vorwert aus dem alten 20-Minuten-Faktor wird umgerechnet, bevor verglichen wird", () => {
  // 4:51 pro km (4.85) gelaufen: damals ÷ 0.98 = 4.95, heute ÷ 0.95 = 5.11. Derselbe Test ist kein Einbruch.
  const alt = { thresholdPaceMinPerKm: 4.95, paceProtokoll: { protokoll: "20min_lauf", wert: 4.95 } };
  assert.equal(p.vergleichbarerVorwert(alt, "thresholdPaceMinPerKm"), 5.11);
  assert.equal(pruefe("thresholdPaceMinPerKm", 5.11, alt), null);
  assert.equal(pruefe("thresholdPaceMinPerKm", 5.3, alt), null, "3.7 % langsamer als der umgerechnete Vorwert");
  // Wird doch gefragt, steht der Wert da, den er aus der App kennt, und der umgerechnete daneben.
  assert.match(pruefe("thresholdPaceMinPerKm", 4.7, alt), /^Schwellenpace von 4:57\/km \(mit der heutigen Umrechnung des Tests 5:07\/km\) auf 4:42\/km: /);
  assert.match(pruefe("thresholdPaceMinPerKm", 5.3, { thresholdPaceMinPerKm: 4.95 }), /Unterschied/, "ohne das alte Protokoll gilt der Wert, wie er ist");
  const neu = { thresholdPaceMinPerKm: 5.11, paceProtokoll: { protokoll: "20min_lauf", wert: 5.11, faktor: 0.95 } };
  assert.equal(p.vergleichbarerVorwert(neu, "thresholdPaceMinPerKm"), 5.11, "mit dem neuen Faktor nicht noch einmal");
});

test("gegen die eigenen Leistungen der letzten acht Wochen", () => {
  // Ein langer Lauf mit einem Schnittpuls deutlich ueber der neuen Schwelle widerlegt sie.
  const lauf = { date: "2026-12-10", type: "running", title: "Lauf", durationMin: 75, avgHr: 172, avgPaceMinPerKm: 5.5 };
  const grund = pruefe("lthrRun", 150, {}, { einheiten: [lauf] });
  assert.ok(grund, "75 Minuten mit Puls 172 widersprechen einer Schwelle von 150");
  assert.equal(pruefe("lthrRun", 150, {}, { einheiten: [{ ...lauf, date: "2026-09-10" }] }), null, "aelter als acht Wochen zaehlt nicht");
});

test("offene Fragen: nur solange der Vorwert derselbe ist; nur ein Test sperrt die Baender", () => {
  const offen = (quelle, vorwert = 5) => ({ wert: 4.5, vorwert, seit: "2026-12-23T10:00:00.000Z", quelle, grund: "Schwellenpace von 5:00/km auf 4:30/km: 10 % Unterschied" });
  const s = { thresholdPaceMinPerKm: 5, __offen: { thresholdPaceMinPerKm: offen("test") } };
  assert.equal(p.offeneSchwellen(s).length, 1);
  assert.equal(p.offeneSchwellen({ ...s, thresholdPaceMinPerKm: 4.9 }).length, 0, "der Vorwert ist ein anderer: erledigt");
  assert.ok(p.schwelleInKlaerung(s).lauf);
  assert.deepEqual(p.schwelleInKlaerung({ thresholdPaceMinPerKm: 5, __offen: { thresholdPaceMinPerKm: offen("garmin") } }), {});
  assert.ok(p.schwelleInKlaerung({ ftpWatts: 200 }, ["ftpWatts"]).rad, "auch ein widersprochener gespeicherter Wert sperrt");
  assert.match(p.offeneSchwellenBlock(s), /NICHT übernommen[\s\S]*neuerWertBestaetigt/);
  assert.equal(p.offeneSchwellenBlock({ ftpWatts: 200 }), "");
  assert.equal(p.ohneOffene(s, ["thresholdPaceMinPerKm"]).__offen, undefined);
});

test("Validator 26: aus einem Wert in Klaerung gibt es keine Baender, und jede Zahl daraus ist ein Befund", () => {
  const b = zielbaenderAus({ thresholdPaceMinPerKm: 5, ftpWatts: 200 }, { lauf: "Schwellenpace in Klärung" });
  assert.equal(b.lauf, null);
  assert.ok(b.rad, "das Rad bleibt unberuehrt");
  const z = (detail) => ({ date: "2026-12-24", title: "Schwellenlauf", detail, sessionTyp: "schwelle", watchSport: "running" });
  const opts = { ab: HEUTE, hauptFamilie: "lauf" };
  assert.equal(zielwertBefunde([z("3x10 Min bei 5:00/km, dazwischen 2 Min locker")], b, opts).length, 1);
  assert.equal(zielwertBefunde([z("3x10 Min bei RPE 7, dazwischen 2 Min locker")], b, opts).length, 0);
  assert.match(zielbaenderBlock(b), /Laufen: KEINE Pace/);
  // Gegenprobe: ohne Sperre ist dieselbe Zeile in Ordnung.
  assert.equal(zielwertBefunde([z("3x10 Min bei 5:00/km, dazwischen 2 Min locker")], zielbaenderAus({ thresholdPaceMinPerKm: 5 }), opts).length, 0);
});

test("der erste Schwellenreiz nach dem Test muss mit Anstrengung 6 bis 7 machbar sein", () => {
  const s = { thresholdPaceMinPerKm: 5, testVerlauf: [{ datum: "2026-12-10", feld: "thresholdPaceMinPerKm", wert: 5, protokoll: "20min_lauf" }] };
  const reiz = (date, rpe) => ({ date, sport: "lauf", rpe });
  assert.deepEqual(p.ersterReizZuHart(s, [reiz("2026-12-14", 7)]), []);
  const [zuHart] = p.ersterReizZuHart(s, [reiz("2026-12-08", 9), reiz("2026-12-14", 9), reiz("2026-12-18", 6)]);
  assert.equal(zuHart.date, "2026-12-14", "der erste NACH dem Test zaehlt");
  assert.ok(zuHart.vorschlag >= 5 * 1.02 && zuHart.vorschlag <= 5 * 1.03, `${zuHart.vorschlag}`);
  assert.deepEqual(p.ersterReizZuHart(s, [reiz("2026-12-14", 7), reiz("2026-12-18", 9)]), [], "der zweite Reiz zaehlt nicht mehr");
  assert.deepEqual(p.ersterReizZuHart({ ...s, thresholdPaceMinPerKm: 5.12 }, [reiz("2026-12-14", 9)]), [], "schon zurueckgenommen");
  assert.match(p.ersterReizBlock([zuHart]), /5:00.*zurücknehmen/s);
  assert.equal(p.ersterReizBlock([]), "");
  const reize = p.schwellenReizeAus(
    [{ date: "2026-12-14", type: "running", title: "Morgenlauf", rpe: 8 }, { date: "2026-12-15", type: "running", title: "Locker", rpe: 3 }, { date: "2026-12-16", type: "cycling", title: "Schwelle 3x10", rpe: null }],
    [{ date: "2026-12-14", title: "Schwellenlauf", sessionTyp: "schwelle" }],
  );
  assert.deepEqual(reize, [{ date: "2026-12-14", sport: "lauf", rpe: 8 }, { date: "2026-12-16", sport: "rad", rpe: null }]);
});

async function konto(performanceSettings) {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `pruefung-${id}@test.invalid`, name: "Pruefung" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", performanceSettings });
  return id;
}
const stand = async (id) => (await getAthleteProfile(id)).performanceSettings;
const weg = (id) => db.delete(users).where(eq(users.id, id));

test("S-18: 20-Minuten-Lauftest — Tempo durch 0.95 gilt, der Puls gegen die Richtung wartet auf seine Antwort", async () => {
  const id = await konto({ thresholdPaceMinPerKm: 5, lthrRun: 170 });
  try {
    // Schneller als vorher (4:40 gelaufen → 4:55 Schwelle), aber Puls 168 → 165: fuenf Schlaege tiefer.
    const antwort = await executePerformanceTool(id, { thresholdPaceMinPerKm: "4:40", lthrRun: 168, testProtokoll: "20min_lauf", reasoning: "20-Minuten-Test" });
    assert.match(antwort, /Schwellenpace → 4:55/);
    assert.match(antwort, /4:40\/km roh ÷ 0\.95/);
    assert.match(antwort, /NICHT uebernommen, zuerst nachfragen: Schwellenpuls Laufen 165 bpm.*gestiegen/);
    let s = await stand(id);
    assert.equal(s.lthrRun, 170, "der alte Puls gilt weiter");
    assert.equal(s.thresholdPaceMinPerKm, 4.91);
    assert.equal(s.paceProtokoll.faktor, 0.95);
    assert.equal(s.__offen.lthrRun.wert, 165);

    // Der Coach kann sich die Bestaetigung nicht selbst geben.
    const zuFrueh = await executePerformanceTool(id, { neuerWertBestaetigt: ["lthrRun"], reasoning: "bestaetigt" });
    assert.match(zuFrueh, /Nichts geaendert\..*noch nicht geantwortet/);
    assert.equal((await stand(id)).lthrRun, 170);

    await new Promise((r) => setTimeout(r, 5));
    await addCoachMessage(id, "user", "Doch, das stimmt, ich hatte den Brustgurt an.");
    const ja = await executePerformanceTool(id, { neuerWertBestaetigt: ["lthrRun"], reasoning: "von ihm bestaetigt" });
    assert.match(ja, /LTHR Lauf → 165bpm \(von ihm bestaetigt\)/);
    s = await stand(id);
    assert.equal(s.lthrRun, 165);
    assert.equal(s.__offen, undefined, "die Frage ist erledigt");
    assert.equal(s.__bestaetigt?.lthrRun, 165, "sonst fragt der Hinweis zum Widerspruch dasselbe noch einmal");
  } finally {
    await weg(id);
  }
});

test("Werkzeug: ein Sprung wartet, der alte Wert kann ausdruecklich bleiben", async () => {
  const id = await konto({ ftpWatts: 200 });
  try {
    const antwort = await executePerformanceTool(id, { ftpWatts: 260, testProtokoll: "20min_rad", reasoning: "Test" });
    assert.match(antwort, /^Nichts geaendert\. NICHT uebernommen, zuerst nachfragen: FTP 247 W/);
    assert.equal((await stand(id)).ftpWatts, 200);
    assert.equal((await stand(id)).ftpProtokoll, undefined, "das Protokoll gehoert zum Wert, der nicht gilt");
    assert.equal((await stand(id)).testVerlauf, undefined, "ein Wert in Klaerung steht nicht im Verlauf der Tests");
    const bleibt = await executePerformanceTool(id, { schwelleBestaetigt: ["ftpWatts"], reasoning: "will die alte behalten" });
    assert.doesNotMatch(bleibt, /^Nichts/);
    const s = await stand(id);
    assert.equal(s.ftpWatts, 200);
    assert.equal(s.__offen, undefined);
  } finally {
    await weg(id);
  }
});

test("Garmin: ein kleiner Schritt zieht nach, ein Sprung wartet und friert nichts ein", async () => {
  const id = await konto({ ftpWatts: 200, __garmin: { ftpWatts: 200 } });
  const garmin = (snap) => uebernehmeSchwellenwerte(id, snap, aendereLeistungsschwellen);
  try {
    await garmin({ ftpWatts: 206 });
    assert.equal((await stand(id)).ftpWatts, 206, "3 % uebernimmt er still");
    await garmin({ ftpWatts: 240 });
    let s = await stand(id);
    assert.equal(s.ftpWatts, 206);
    assert.equal(s.__offen.ftpWatts.quelle, "garmin");
    assert.equal(s.__garmin.ftpWatts, 206, "die Marke bleibt, sonst gaelte 206 als von Hand gesetzt");
    await garmin({ ftpWatts: 210 });
    s = await stand(id);
    assert.equal(s.ftpWatts, 210, "liegt Garmin wieder nahe, zieht der Wert nach");
    assert.equal(s.__offen, undefined, "und die Frage ist erledigt");
    // Von Hand gesetzt: Garmin aendert weiterhin nichts, auch nicht als Frage.
    await aendereLeistungsschwellen(id, (alt) => ({ ...alt, ftpWatts: 230 }));
    await garmin({ ftpWatts: 180 });
    assert.equal((await stand(id)).ftpWatts, 230);
  } finally {
    await weg(id);
  }
});

test("Apple: dieselbe Grenze", () => {
  assert.equal(ftpAusApple(206, { ftpWatts: 200, __apple: { ftpWatts: 200 } }).ftpWatts, 206);
  const offen = ftpAusApple(240, { ftpWatts: 200, __apple: { ftpWatts: 200 } });
  assert.equal(offen.ftpWatts, 200);
  assert.equal(offen.__offen.ftpWatts.quelle, "apple");
  assert.equal(ftpAusApple(240, offen), null, "dieselbe Frage nicht noch einmal");
  assert.equal(ftpAusApple(240, null).ftpWatts, 240, "ohne Vorwert gilt der erste");
});
