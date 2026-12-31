// Die Zeit eines Rennens und ihr Abstand zum Ziel (R-155, 31.12.2026): Rechnung, Satz, und dass beides sicher in
// der Nachricht steht. Der Ablauf mit Datenbank steht in renntagRueckmeldung.test.mjs. Alle Rennen sind erfunden.
import assert from "node:assert/strict";
import { test } from "node:test";
import { gestoppteZeit } from "../lib/gestoppteZeit.ts";
import { rennzeitAus, renntagStand } from "../lib/renntagAufzeichnung.ts";
import { mitRennzeit, pruefeRennzeit, rennzeitFakt, rennzeitSatz, zielAbstand } from "../lib/rennzeit.ts";

const TAG = "2026-11-15";
const LAEUFER = { sport: "laufsport", level: "amateur" };
const rennen = (name, mehr = {}) => ({ name, date: TAG, sport: "laufsport", priority: "A", ...mehr });
const uhr = (distanceKm, sek, mehr = {}) => ({ title: "Laufen", type: "running", distanceKm, durationMin: Math.round(sek / 60), source: "Garmin", startedAt: `${TAG} 10:00:00`, garminDetail: { gesamtSek: sek }, ...mehr });
const ohneSekunden = { garminDetail: null };
const zeitVon = (r, a, { athlet = LAEUFER, zeile } = {}) => {
  const s = renntagStand({ datum: TAG, rennen: [r], zeilen: zeile ? [zeile] : [], athlet, amTag: [a] });
  return s && rennzeitAus(s, a);
};
const satz = (...x) => rennzeitSatz(zeitVon(...x));
const ZEHN = rennen("Herbstlauf 10 km", { note: "Ziel 42:00" });

// ── Wie lange lief die Uhr? ─────────────────────────────────────────────────

test("die Zeit auf die Sekunde: ganze Zeit, Runden, Verlauf, sonst nur Minuten", () => {
  const zeit = (durationMin, garminDetail, verlauf) => Object.values(gestoppteZeit({ durationMin, garminDetail }, verlauf));
  assert.deepEqual(zeit(43, { gesamtSek: 2563 }), [2563, 0]);
  assert.deepEqual(zeit(43, { runden: [{ sekunden: 1280 }, { sekunden: 1283 }] }), [2563, 0]);
  // Die Runden sind einzeln gerundet: um eine Sekunde anders, gilt die ganze Zeit.
  assert.deepEqual(zeit(43, { gesamtSek: 2563, runden: [{ sekunden: 1281 }, { sekunden: 1283 }] }), [2563, 0]);
  // Die ganze Zeit laeuft auch weiter, wenn die Uhr steht.
  assert.deepEqual(zeit(43, { gesamtSek: 2640, runden: [{ sekunden: 1280 }, { sekunden: 1283 }] }), [2563, 77]);
  assert.deepEqual(zeit(43, null, 2561), [2561, 0]);
  assert.deepEqual(zeit(43, null), [null, 0]);
  // Runden einer abgebrochenen Uebertragung gehoeren nicht zur Einheit.
  assert.deepEqual(zeit(43, { runden: [{ sekunden: 900 }] }), [null, 0]);
});

// ── Was der Athlet liest ────────────────────────────────────────────────────

test("ueber dem Ziel, darunter, und so knapp, dass es erst die offizielle Zeit sagt", () => {
  assert.equal(satz(ZEHN, uhr(10.12, 2563)), "Deine Zeit laut Uhr: 42:43, 43 Sekunden über deinem Ziel von 42:00. Es zählt die offizielle Zeit.");
  assert.equal(satz(ZEHN, uhr(10.12, 2489)), "Deine Zeit laut Uhr: 41:29, 31 Sekunden unter deinem Ziel von 42:00. Es zählt die offizielle Zeit.");
  for (const sek of [2517, 2520, 2525]) assert.match(satz(ZEHN, uhr(10.12, sek)), /^Deine Zeit laut Uhr: 4[12]:\d\d\. Ob das für dein Ziel von 42:00 reicht, sagt die offizielle Zeit\.$/);
  assert.match(satz(ZEHN, uhr(10.12, 2526)), /42:06, 6 Sekunden über deinem Ziel/);
});

test("die Uhr misst mehr als die Strecke: ihr Tempo laege im Ziel, die Zeit nicht", () => {
  const a = uhr(10.2, 2563);
  assert.ok(2563 / 10.2 < 252, "4:11/km laut Uhr, Ziel 4:12/km");
  assert.equal(zielAbstand(zeitVon(ZEHN, a)).art, "drueber");
});

test("ueber eine Stunde: Zeit und Abstand mit Minuten und Sekunden", () => {
  assert.match(satz(rennen("Stadt-Marathon", { note: "Zielzeit 3:30 h" }), uhr(42.5, 12912)), /^Deine Zeit laut Uhr: 3:35:12, 5:12 Minuten über deinem Ziel von 3:30 h\./);
});

test("ohne Ziel nur die Zeit und der Hinweis", () => {
  assert.equal(satz(rennen("Herbstlauf 10 km"), uhr(10.12, 2563)), "Deine Zeit laut Uhr: 42:43. Es zählt die offizielle Zeit.");
  // Am Berg gilt ein Ziel aus dem Profil nicht, eines am Rennen schon.
  const goal = { athlet: { ...LAEUFER, goal: "10 km unter 42 Minuten" } };
  assert.match(satz(rennen("Herbstlauf 10 km"), uhr(10.12, 2563), goal), /Ziel von 42:00/);
  assert.doesNotMatch(satz(rennen("Berglauf 10 km"), uhr(10.12, 3563), goal), /Ziel/);
  assert.match(satz(rennen("Berglauf 10 km", { note: "Ziel 58:00" }), uhr(10.12, 3563), goal), /1:23 Minuten über deinem Ziel von 58:00/);
});

test("ein Ziel aus dem Profil galt nicht diesem Rennen: was noch fehlt, nicht «verpasst»", () => {
  const goal = { athlet: { ...LAEUFER, goal: "Halbmarathon unter 1:45" } };
  const halb = rennen("Seelauf Halbmarathon");
  assert.equal(satz(halb, uhr(21.3, 6730), goal), "Deine Zeit laut Uhr: 1:52:10. Bis zu deinem Ziel von 1:45 h fehlen noch 7:10 Minuten. Es zählt die offizielle Zeit.");
  assert.match(satz(halb, uhr(21.3, 6210), goal), /1:43:30, 1:30 Minuten unter deinem Ziel von 1:45 h/);
});

test("eine eigene Zielpace ist ein Bereich, und liegt die Zeit der Notiz darin, gilt sie", () => {
  const pace = (mehr) => rennen("Herbstlauf 10 km", { wettkampfDaten: { renntag: { zielPace: { vonSek: 250, bisSek: 255 }, gesetztAm: TAG } }, ...mehr });
  assert.match(satz(pace(), uhr(10.12, 2530)), /42:10, in deinem Zielbereich von 41:40 bis 42:30\. Es zählt die offizielle Zeit\./);
  assert.match(satz(pace(), uhr(10.12, 2563)), /13 Sekunden über deinem Zielbereich von 41:40 bis 42:30/);
  assert.match(satz(pace({ note: "Ziel 42:00" }), uhr(10.12, 2563)), /43 Sekunden über deinem Ziel von 42:00/);
  assert.match(satz(pace({ note: "Ziel 45:00" }), uhr(10.12, 2563)), /Zielbereich von 41:40 bis 42:30/);
});

test("kennt die Aufzeichnung nur Minuten, steht «rund» da und kein Urteil unter einer halben Minute", () => {
  assert.equal(satz(ZEHN, uhr(10.12, 2583, ohneSekunden)), "Deine Zeit laut Uhr: rund 43 Minuten, rund eine Minute über deinem Ziel von 42:00. Es zählt die offizielle Zeit.");
  assert.match(satz(ZEHN, uhr(10.12, 2520, ohneSekunden)), /rund 42 Minuten\. Ob das für dein Ziel von 42:00 reicht/);
});

test("stand die Uhr still und das Ziel liegt dazwischen, gibt es kein Urteil", () => {
  const mitPause = (sek, ganz) => uhr(10.12, sek, { garminDetail: { gesamtSek: ganz, runden: [{ sekunden: 1240 }, { sekunden: sek - 1240 }] } });
  const z = zeitVon(ZEHN, mitPause(2485, 2540));
  assert.match(rennzeitSatz(z), /^Deine Zeit laut Uhr: 41:25\. Ob das für dein Ziel von 42:00 reicht, sagt die offizielle Zeit\.$/);
  assert.match(rennzeitFakt(z), /stand dazwischen 0:55 still/);
  // Auch mit der Pause noch unter dem Ziel.
  assert.match(satz(ZEHN, mitPause(2485, 2505)), /35 Sekunden unter deinem Ziel/);
});

test("die offizielle Zeit geht vor, und dann zaehlt jede Sekunde", () => {
  const offiziell = (gesamtSek) => rennen("Herbstlauf 10 km", { note: "Ziel 42:00", wettkampfDaten: { resultat: { gesamtSek, segmente: [], erfasstAm: TAG } } });
  assert.equal(satz(offiziell(2561), uhr(10.12, 2563)), "Deine offizielle Zeit: 42:41, 41 Sekunden über deinem Ziel von 42:00.");
  assert.equal(satz(offiziell(2521), uhr(10.12, 2563)), "Deine offizielle Zeit: 42:01, 1 Sekunde über deinem Ziel von 42:00.");
  assert.equal(satz(offiziell(2520), uhr(10.12, 2563)), "Deine offizielle Zeit: 42:00. Das ist genau dein Ziel.");
});

test("Hyrox, Rad und Triathlon messen sich nur am Zeitziel des Rennens", () => {
  const hyrox = rennen("Hyrox Basel", { sport: "hyrox", wettkampfDaten: { zeitbudget: { zielSek: 4500 } } });
  assert.match(satz(hyrox, { ...uhr(8.4, 4655), type: "hiit" }, { athlet: { sport: "hyrox", level: "amateur" } }), /1:17:35, 2:35 Minuten über deinem Ziel von 1:15 h/);
  const rad = rennen("Radmarathon 100 km", { sport: "rad" });
  assert.equal(satz(rad, { ...uhr(101, 12912), type: "cycling" }, { athlet: { sport: "rad", level: "amateur" } }), "Deine Zeit laut Uhr: 3:35:12. Es zählt die offizielle Zeit.");
});

test("keine Zeit, wo die Dauer nicht die des Rennens ist", () => {
  assert.equal(zeitVon(ZEHN, uhr(12.4, 3463)), null, "Einlaufen und Rennen in einer Aufzeichnung");
  assert.equal(zeitVon(ZEHN, uhr(8.1, 2100)), null, "ausgestiegen oder zu frueh gestoppt");
  assert.equal(zeitVon(ZEHN, uhr(10, 2563, { source: "Manuell", garminDetail: null })), null, "von Hand eingetragen");
  const mx = { ...uhr(18, 1500), type: "motocross" };
  assert.equal(zeitVon(rennen("Motocross Wohlen", { sport: "mx" }), mx, { athlet: { sport: "mx", level: "amateur" } }), null, "im Motocross zaehlt der Rang");
  // Im Hyrox sagt es keine Strecke: 36 Minuten bei einem Ziel von 75 waren das Aufwaermen, 58 ein schnelles Rennen.
  const hyrox = rennen("Hyrox Basel", { sport: "hyrox", wettkampfDaten: { zeitbudget: { zielSek: 4500 } } });
  const inHyrox = (sek) => zeitVon(hyrox, { ...uhr(4.1, sek), type: "hiit" }, { athlet: { sport: "hyrox", level: "amateur" } });
  assert.deepEqual([inHyrox(2160), inHyrox(3480)?.sek], [null, 3480]);
});

test("die Strecke steht nicht am Rennen: sie kommt aus dem Plan oder aus Tempo und Zeit der Notiz", () => {
  const ohne = (note) => rennen("Herbstlauf", { note });
  const zeile = (detail) => ({ zeile: { title: "Herbstlauf", sessionTyp: "wettkampf", durationMin: 60, detail } });
  assert.match(satz(ohne("Ziel: Durchschnitt 4:12/km (ca. 42:00)"), uhr(10.12, 2563)), /43 Sekunden über deinem Ziel von 42:00/);
  assert.match(satz(ohne("Ziel 42:00"), uhr(10.12, 2563), zeile("Rennen über 10 km: die ersten 2 km verhalten.")), /43 Sekunden über deinem Ziel von 42:00/);
  // Ein Abschnitt ist nicht die Strecke.
  assert.equal(satz(ohne(null), uhr(10.12, 2563), zeile("Die ersten 2 km verhalten, dann steigern.")), "Deine Zeit laut Uhr: 42:43. Es zählt die offizielle Zeit.");
});

// ── Steht es in der Nachricht? ──────────────────────────────────────────────

const drueber = zeitVon(ZEHN, uhr(10.12, 2563));
const drunter = zeitVon(ZEHN, uhr(10.12, 2489));
const offen = zeitVon(ZEHN, uhr(10.12, 2523));

test("was in der Nachricht fehlt, haengt der Code an, und nur das", () => {
  const ganz = "Deine Zeit laut Uhr: 42:43, 43 Sekunden über deinem Ziel von 42:00. Es zählt die offizielle Zeit.";
  assert.equal(mitRennzeit("Starkes Rennen!\n\nMorgen locker.", drueber), `Starkes Rennen! ${ganz}\n\nMorgen locker.`);
  assert.equal(mitRennzeit("Gut eingeteilt.\n\nDu warst nach 42:43 im Ziel.\n\nMorgen locker.", drueber), "Gut eingeteilt.\n\nDu warst nach 42:43 im Ziel. Das sind laut Uhr 43 Sekunden über deinem Ziel von 42:00. Es zählt die offizielle Zeit.\n\nMorgen locker.");
  assert.equal(mitRennzeit("42:43, das sind 43 Sekunden mehr als geplant.", drueber), "42:43, das sind 43 Sekunden mehr als geplant. Es zählt die offizielle Zeit.");
  assert.equal(mitRennzeit("Stark! Es zählt die Zeit auf der Rangliste.", drueber), "Stark! Es zählt die Zeit auf der Rangliste. Deine Zeit laut Uhr: 42:43, 43 Sekunden über deinem Ziel von 42:00.");
  assert.equal(mitRennzeit("42:43 warst du unterwegs. Das sind 43 Sekunden über dem Ziel. Die Einteilung war gut.", drueber), "42:43 warst du unterwegs. Das sind 43 Sekunden über dem Ziel. Es zählt die offizielle Zeit. Die Einteilung war gut.");
  assert.equal(mitRennzeit("42:03 laut Uhr. Morgen locker.", offen), "42:03 laut Uhr. Ob das für dein Ziel von 42:00 reicht, sagt die offizielle Zeit. Morgen locker.");
  // Eine Frage bleibt am Schluss: auf sie antwortet er.
  assert.equal(mitRennzeit("Stark gelaufen. Wie hat es sich angefühlt?", drueber), `Stark gelaufen. ${ganz} Wie hat es sich angefühlt?`);
  assert.equal(mitRennzeit("Wie war das Rennen?", drueber), `${ganz} Wie war das Rennen?`);
  assert.equal(mitRennzeit("", drueber), "", "aus nichts wird keine Nachricht");
});

test("steht alles da, bleibt die Nachricht, auch gerundet oder ausgeschrieben", () => {
  for (const t of [
    "**42:43** laut Uhr, 43 Sekunden über deinem Ziel. Es zählt die offizielle Zeit.",
    "42:43, knapp 44 Sekunden über den 42:00. Die offizielle Zeit kann noch abweichen.",
    "42 Minuten und 43 Sekunden, also 0:43 über dem Ziel. Schau auf die Rangliste.",
  ]) assert.equal(mitRennzeit(t, drueber), t);
  const lang = zeitVon(rennen("Seelauf Halbmarathon", { note: "Ziel 1:45 h" }), uhr(21.3, 6730));
  for (const abstand of ["7:10 Minuten", "gut 7 Minuten", "7 Min 10 s"]) {
    const t = `1:52:10 laut Uhr, ${abstand} über deinem Ziel. Offiziell zählt die Zeitmessung.`;
    assert.equal(mitRennzeit(t, lang), t);
  }
  // Eine aehnliche Zahl ist nicht seine Zeit.
  assert.match(mitRennzeit("Ziel war 1:42:43.", drueber), /Deine Zeit laut Uhr: 42:43/);
});

// ── Widerspricht der Text der Zeit? ─────────────────────────────────────────

const falsch = (text, z) => pruefeRennzeit(text, z).map((f) => f.satz);

test("ein Urteil, das die Rechnung nicht hergibt, faellt auf", () => {
  for (const t of [
    "Du hast dein Ziel erreicht.",
    "Damit hast du dein Ziel von 42:00 geschafft!",
    "Mit 4:11/km im Schnitt hast du dein Ziel getroffen.",
    "Du bist 10 Sekunden unter deinem Ziel geblieben.",
    "Du hast dein Ziel nicht nur erreicht, sondern unterboten.",
  ]) assert.deepEqual(falsch(`Starkes Rennen. ${t} Morgen locker.`, drueber), [t]);
  for (const t of ["Dein Ziel hast du leider verpasst.", "Du hast dein Ziel nicht ganz erreicht.", "Du lagst knapp über dem Ziel."]) assert.deepEqual(falsch(t, drunter), [t]);
  for (const t of ["Du hast dein Ziel erreicht.", "Du hast dein Ziel verpasst."]) assert.deepEqual(falsch(t, offen), [t], "zu knapp fuer beides");
});

test("die falsche Zahl Sekunden neben dem Ziel faellt auch auf", () => {
  assert.deepEqual(falsch("Du lagst 25 Sekunden über deinem Ziel.", drueber), ["Du lagst 25 Sekunden über deinem Ziel."]);
  for (const t of ["Du lagst 43 Sekunden über deinem Ziel.", "Du lagst rund 45 Sekunden über deinem Ziel.", "Du hast dein Ziel um 43 Sekunden verpasst, die zweite Hälfte war 12 Sekunden schneller."]) assert.deepEqual(falsch(t, drueber), []);
});

test("was nicht von der Zeit im Ziel spricht, bleibt stehen", () => {
  for (const t of [
    "Du hast dein Ziel um 43 Sekunden verpasst.",
    "Dein Ziel hast du nicht erreicht.",
    "Bei Kilometer 3 lagst du noch 5 Sekunden unter dem Ziel.",
    "Die erste Hälfte war schneller als dein Ziel.",
    "Das Ziel, den Puls ruhig zu halten, hast du erreicht.",
    "Dein Tempo lag laut Uhr unter dem Ziel.",
    "Dein Wochenziel hast du damit erreicht.",
    "Trotz 43 Sekunden über dem Ziel hast du das Rennen geschafft.",
    "Hast du dein Ziel erreicht?",
    "Wenn du so weitermachst, hast du dein Ziel bald erreicht.",
  ]) assert.deepEqual(falsch(t, drueber), [], t);
  for (const t of ["Du hast dein Ziel nicht nur erreicht, sondern unterboten.", "Bei dem Wind war das kein leichtes Rennen, und du hast dein Ziel trotzdem unterboten."]) assert.deepEqual(falsch(t, drunter), [], t);
  assert.deepEqual(falsch("Du hast dein Ziel erreicht.", zeitVon(rennen("Herbstlauf 10 km"), uhr(10.12, 2563))), [], "ohne Zielzeit ist es nicht unseres");
});
