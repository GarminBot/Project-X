// R-130 und R-146 (Paket 6, 23.12.2026): passt die eingegebene Anstrengung zum Puls, und von wem
// stammt sie? Rein, ohne Datenbank.
import test from "node:test";
import assert from "node:assert/strict";

const P = await import("../lib/rpePruefung.ts");
const { urteileUeberlastung } = await import("../lib/overload.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const S = { lthrRun: 180, lthrRide: 170 };
const lauf = (mehr = {}) => ({ type: "Lauf", title: "Lauf", durationMin: 45, avgHr: 140, rpe: null, rpeSource: null, garminDetail: { maxHr: 155 }, ...mehr });

test("höchste Anstrengung bei Grundlagenpuls wird gefragt, eine passende Zahl nicht", () => {
  assert.deepEqual(P.rpeGegenPuls(lauf({ rpe: 10 }), S), { richtung: "hoch", rpe: 10, avgHr: 140 });
  assert.deepEqual(P.rpeGegenPuls(lauf({ rpe: 9 }), S), { richtung: "hoch", rpe: 9, avgHr: 140 });
  assert.equal(P.rpeGegenPuls(lauf({ rpe: 8 }), S), null, "8 ist noch keine höchste Anstrengung");
  assert.equal(P.rpeGegenPuls(lauf({ rpe: 10, avgHr: 172, garminDetail: { maxHr: 184 } }), S), null, "nahe der Schwelle passt die 10");
});

test("umgekehrt: sehr locker nahe der Schwelle", () => {
  assert.deepEqual(P.rpeGegenPuls(lauf({ rpe: 1, avgHr: 171 }), S), { richtung: "tief", rpe: 1, avgHr: 171 });
  assert.equal(P.rpeGegenPuls(lauf({ rpe: 3, avgHr: 171 }), S), null);
  assert.equal(P.rpeGegenPuls(lauf({ rpe: 1, avgHr: 171, durationMin: 10 }), S), null, "zehn Minuten sagen nichts");
});

test("im Zweifel nicht fragen", () => {
  const hoch = { rpe: 10 };
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, durationMin: 200 }), S), null, "nach drei Stunden ist auch ein tiefer Puls am Limit");
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, garminDetail: { maxHr: 188 } }), S), null, "Intervalle: Spitze über der Schwelle");
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, avgHr: null }), S), null, "ohne Puls");
  assert.equal(P.rpeGegenPuls(lauf(hoch), { lthrRide: 170 }), null, "die Schwelle vom Rad gilt nicht für den Lauf");
  assert.equal(P.rpeGegenPuls(lauf(hoch), null), null, "ohne Schwelle");
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, type: "Fussball" }), S), null, "Fussball");
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, type: "Kraft" }), S), null, "Kraft");
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, type: "Motocross", title: "Motocross" }), S), null, "Motocross");
  assert.equal(P.rpeGegenPuls(lauf({ ...hoch, garminDetail: null }), S)?.richtung, "hoch", "ohne Maximalpuls zählt der Schnitt");
});

test("eine unbestätigte Zahl wirkt nicht, eine bestätigte schon", () => {
  const e = lauf({ rpe: 10, rpeSource: "uhr" });
  assert.equal(P.wirksamesRpe(e, S), null);
  assert.equal(P.wirksamesRpe({ ...e, rpeSource: "bestaetigt" }, S), 10);
  assert.equal(P.wirksamesRpe(lauf({ rpe: 4 }), S), 4);
  assert.equal(P.wirksamesRpe(lauf(), S), null);
});

test("einmal fragen: nennt er dieselbe Zahl nochmals, gilt sie", () => {
  const leer = lauf();
  assert.equal(P.neueRpeQuelle(leer, 10, "knopf", S), "knopf");
  const nachFrage = lauf({ rpe: 10, rpeSource: "knopf" });
  assert.equal(P.neueRpeQuelle(nachFrage, 10, "knopf", S), "bestaetigt");
  assert.equal(P.neueRpeQuelle(nachFrage, 9, "chat", S), "bestaetigt", "auch eine andere unpassende Zahl ist seine Antwort");
  assert.equal(P.neueRpeQuelle(nachFrage, 3, "knopf", S), "knopf", "eine passende Zahl braucht keine Bestätigung");
  assert.equal(P.neueRpeQuelle(lauf({ rpe: 10, rpeSource: "uhr" }), 10, "chat", S), "bestaetigt", "nach der Rückfrage unter der Nachricht zum Training");
  assert.equal(P.neueRpeQuelle(nachFrage, 10, "app", S), "app", "eine KI-App bestätigt nichts für ihn");
  assert.equal(P.neueRpeQuelle(nachFrage, 10, "uhr", S), "uhr");
});

test("die Rückfrage ist neutral und nennt die Skala nicht als Vorwurf", () => {
  for (const u of [{ richtung: "hoch", rpe: 10, avgHr: 140 }, { richtung: "tief", rpe: 1, avgHr: 171 }]) {
    const t = P.rpeRueckfrage(u);
    assert.match(t, /Stimmt die Zahl\?/);
    assert.match(t, new RegExp(String.raw`\b${u.avgHr}\b`));
    assert.doesNotMatch(t, /nehme ich dir nicht ab|glaub|kann nicht sein|unmöglich|falsch|RPE/i);
    assert.doesNotMatch(t, /—/);
  }
});

test("im Kontext: mit Herkunft, und eine unbestätigte Zahl begründet nichts", () => {
  assert.equal(P.rpeImKontext(lauf({ rpe: 6, rpeSource: "chat" }), S), "RPE 6/10 laut ihm");
  assert.equal(P.rpeImKontext(lauf({ rpe: 6, rpeSource: "knopf" }), S), "RPE 6/10 laut ihm");
  assert.equal(P.rpeImKontext(lauf({ rpe: 6, rpeSource: "uhr" }), S), "RPE 6/10 auf seiner Uhr eingegeben");
  assert.equal(P.rpeImKontext(lauf({ rpe: 6 }), S), "RPE 6/10", "alte Werte: Herkunft unbekannt, nichts behaupten");
  assert.equal(P.rpeImKontext(lauf({ rpe: 6, rpeSource: "app" }), S), "RPE 6/10");
  assert.match(P.rpeImKontext(lauf({ rpe: 10, rpeSource: "uhr" }), S), /UNBESTÄTIGT, passt nicht zum Puls .*nichts daraus ableiten/);
  assert.equal(P.rpeImKontext(lauf(), S), "");
  assert.deepEqual(["chat", "knopf", "uhr", "bestaetigt", "app", null, undefined].map(P.vonIhmGenannt), [true, true, true, true, false, false, false]);
});

test("eine unbestätigte 10 lässt das Empfinden nicht steigen, eine bestätigte schon", () => {
  const heute = todayIsoZurich();
  const e = (vor, mehr) => ({ id: `e${vor}`, date: shiftIsoDate(heute, -vor), distanceKm: 8, source: "Garmin", ...lauf(mehr) });
  const einheiten = (quelle) => [e(1, { rpe: 10, rpeSource: quelle }), e(3, { rpe: 4 }), e(5, { rpe: 3 }), e(7, { rpe: 3 })];
  const steigt = (quelle) =>
    urteileUeberlastung({ activities: einheiten(quelle), healthDays: [], performanceSettings: S, today: heute, geplant: [] }).signals.find((x) => /RPE|Empfinden/.test(x.label)).active;
  assert.equal(steigt("uhr"), false);
  assert.equal(steigt("bestaetigt"), true);

  // Dasselbe im Kontext des Coachs, der sein Urteil selbst rechnet.
  const kontext = (quelle) =>
    buildAthleteContext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), performanceSettings: S, timezone: "Europe/Zurich", secondarySports: [] },
      memory: [], activities: einheiten(quelle), healthDays: [], races: [], plan: [], compact: true,
    });
  assert.match(kontext("uhr"), /RPE 10\/10 UNBESTÄTIGT/);
  // Und der erste Schwellenreiz nach einem Test: eine unbestätigte 10 nimmt keine Schwelle zurück.
  const nachTest = (quelle) =>
    buildAthleteContext({
      profile: {
        sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), timezone: "Europe/Zurich", secondarySports: [],
        performanceSettings: { ...S, thresholdPaceMinPerKm: 5, testVerlauf: [{ datum: shiftIsoDate(heute, -10), feld: "thresholdPaceMinPerKm", wert: 5, protokoll: "20min_lauf" }] },
      },
      memory: [], activities: [{ ...e(1, { rpe: 10, rpeSource: quelle }), title: "Schwelle 3 x 10 Min" }], healthDays: [], races: [], plan: [], compact: true,
    });
  assert.doesNotMatch(nachTest("uhr"), /Schwelle nach dem Test zu hoch/);
  assert.match(nachTest("bestaetigt"), /Schwelle nach dem Test zu hoch/);
  const block = (q) => /## Ueberlastung \(gerechnet\)[\s\S]*?(?=\n## )/.exec(kontext(q))[0];
  assert.doesNotMatch(block("uhr"), /RPE/);
  assert.match(block("bestaetigt"), /RPE/);
});
