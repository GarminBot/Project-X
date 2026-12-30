// Welche Zielgroesse fuehrt eine Einheit, und woran misst die Auswertung? (R-145, R-149, R-150,
// 24.12.2026; lib/fuehrendeVorgabe.ts und lib/massstab.ts). Rein, ohne Datenbank.
//
// Der gemeldete Fall (F-20): Tempo und Pulsgrenze zugleich, das Tempo gehalten, und der Coach
// schrieb «zu hart». F-21: ein Urteil zur Kadenz, die gar nicht aufgezeichnet war.
import test from "node:test";
import assert from "node:assert/strict";

const V = await import("../lib/fuehrendeVorgabe.ts");
const { massstabFakten } = await import("../lib/massstab.ts");

const kurz = (text) => V.zielAngaben(text).map((a) => [a.groesse, a.von, a.bis]);

test("Zielwerte im Text: Tempo, Watt, Puls — und was keiner ist", () => {
  assert.deepEqual(kurz("45 Min locker, 5:20-5:50/km, Puls unter 135 bpm"), [["tempo", 320, 350], ["puls", null, 135]]);
  assert.deepEqual(kurz("90 Min bei 126–169 W"), [["watt", 126, 169]]);
  assert.deepEqual(kurz("Puls-Deckel 166 bpm"), [["puls", null, 166]]);
  assert.deepEqual(kurz("Dein Puls bleibt überall unter ca. 150."), [["puls", null, 150]]);
  // Ein Wort wie «Pulskorridor» oder «HF-Band» ist auch ein Puls. Prozent vom Maximalpuls sind keiner: bis zum
  // 25.12.2026 wurde aus «90-95 % HFmax» der Puls 90.
  assert.deepEqual(kurz("45 Min im HF-Band 118–130"), [["puls", 118, 130]]);
  assert.deepEqual(kurz("Pulskorridor 120–135, Herzfrequenzbereich 121-134, HF-Obergrenze 150"), [["puls", 120, 135], ["puls", 121, 134], ["puls", null, 150]]);
  for (const t of ["4×4 Min, Puls nahe 90-95 % HFmax", "Puls bei 90 – 95 % vom Maximum", "HF 85-90%"]) assert.deepEqual(kurz(t).filter(([g]) => g === "puls"), [], t);
  // Eine Obergrenze ist kein Zielpunkt, auch bei Watt und mit «nicht über»; «nie unter» ist eine Untergrenze.
  for (const t of ["Puls nicht über 150 bpm", "Puls nie über 150", "Puls bleibt unter 150 bpm", "Pulsdeckel 150"]) assert.deepEqual(kurz(t), [["puls", null, 150]], t);
  for (const t of ["unter 180 W", "höchstens 180 Watt", "max. 180 W", "nicht über 180 W", "bis 180 W"]) assert.deepEqual(kurz(`60 Min locker, ${t}.`), [["watt", null, 180]], t);
  assert.deepEqual(kurz("Puls nie unter 120 bpm"), [["puls", 120, null]]);
  assert.deepEqual(kurz("5×4 Min bei 230–250 W"), [["watt", 230, 250]]);
  for (const t of ["Start um 18:30", "Trittfrequenz 85-95 U/min", "Ziel sind 3.2 W/kg", "Rund 1200 kcal", "10 km locker nach Gefühl"]) {
    assert.deepEqual(kurz(t), [], t);
  }
});

test("Watt mit dem Wort davor und ohne Einheit dahinter (29.12.2026): ein Kontrollwert, kein Ziel", () => {
  // Vier Laeufe steuerten auf der Uhr nach Watt, weil diese Schreibweise niemand las.
  const text = "35 Min locker bei 5:50–6:10/km. Watt 260–280 zur Kontrolle.";
  assert.deepEqual(kurz(text), [["tempo", 350, 370], ["watt", 260, 280]]);
  assert.equal(V.zielAngaben(text)[1].kontrolle, true);
  assert.equal(V.fuehrtLautText(text), "tempo");
  assert.deepEqual(kurz("Locker laufen, Laufleistung unter 270."), [["watt", null, 270]]);
  // Dieselbe Zahl mit Einheit bleibt EINE Angabe, und eine Dauer oder ein Prozentwert ist keine Leistung.
  assert.deepEqual(kurz("Watt: 210–222 W im Sweet Spot."), [["watt", 210, 222]]);
  assert.deepEqual(kurz("Leistung über 60 Min halten, Leistung bei 90 % der Schwelle."), []);
});

test("Einlaufen, Pausen und Kontrollwerte sind keine Zielwerte der Einheit", () => {
  const [ein, haupt, pause] = V.zielAngaben("12 Min einrollen bei 100-140 W, 3×10 Min bei 240-250 W, dazwischen 3 Min bei 110 W");
  assert.deepEqual([ein.nebenteil, haupt.nebenteil, pause.nebenteil], [true, false, true]);
  assert.equal(V.zielAngaben("50 Min bei 5:30/km (zur Kontrolle Puls unter 150)")[1].kontrolle, true);
});

test("Genau eine Groesse fuehrt: seine Festlegung, dann der Text, dann die Uhr, dann die erste Zahl", () => {
  const z = { title: "Dauerlauf", detail: "50 Min bei 5:20-5:50/km, Puls unter 135 bpm." };
  const f = V.fuehrung(z);
  assert.equal(f.groesse, "tempo");
  assert.deepEqual(f.kontrolle.map((k) => k.groesse), ["puls"]);
  assert.equal(V.fuehrung(z, "puls").groesse, "puls", "seine Festlegung gewinnt");
  assert.equal(V.fuehrung({ ...z, detail: `${z.detail} Steuerung nach Puls.` }).groesse, "puls", "der Text sagt es");
  const uhr = { steps: [{ kind: "step", stepType: "interval", target: { type: "heart_rate" } }] };
  assert.equal(V.fuehrung({ ...z, watchPlan: uhr }).groesse, "puls", "die Uhr zeigt den Puls");
  assert.equal(V.fuehrung({ title: "Dauerlauf", detail: "50 Min ganz locker." }).groesse, "gefuehl");
});

test("Ein Zielwert faellt aus dem Text, der Rest bleibt lesbar — oder es gibt keinen Text", () => {
  assert.equal(V.ohneZielwerte("45 Min locker, 6:00-6:30/km, Puls unter 142 bpm.", ["tempo", "watt"]), "45 Min locker, Puls unter 142 bpm.");
  assert.equal(V.ohneZielwerte("60 Min Grundlage bei 150-180 W, Kadenz 90.", ["watt"]), "60 Min Grundlage, Kadenz 90.");
  // Das Wort davor geht mit, auch wenn es zusammengesetzt ist oder eine Grenze nennt.
  for (const t of ["HF-Band 118–130", "Pulskorridor 120–135 bpm", "HF-Obergrenze 150", "Puls nicht über 150 bpm", "der Puls bleibt unter 150 bpm", "Herzfrequenzbereich 121–134"]) {
    assert.equal(V.ohneZielwerte(`45 Min locker, ${t}, Kadenz 170–180.`, ["puls"]), "45 Min locker, Kadenz 170–180.", t);
  }
  for (const t of ["unter 180 W", "nicht über 180 Watt", "über 180 W", "mindestens 180 W"]) assert.equal(V.ohneZielwerte(`60 Min locker, ${t}, Kadenz 90.`, ["watt"]), "60 Min locker, Kadenz 90.", t);
  assert.equal(V.ohneZielwerte("Ganz ruhig laufen, sodass wenn bleibt unter 5:30/km.", ["tempo"]), null, "ein kaputter Satz wird nicht geschrieben");
  assert.equal(V.ohneZielwerte("45 Min locker, 6:00-6:30/km.", ["tempo"]), "45 Min locker.", "auch ein kurzer Text");
  assert.equal(V.ohneZielwerte("5:30/km", ["tempo"]), null, "nichts bleibt uebrig");
  const ohne = "45 Min locker, nach Gefühl.";
  assert.equal(V.ohneZielwerte(ohne, ["tempo"]), ohne);
});

test("Auf der Uhr faellt das Ziel auch in der Wiederholung weg, die Schritte bleiben", () => {
  const plan = { sport: "running", name: "x", steps: [
    { kind: "step", stepType: "warmup", target: { type: "heart_rate" } },
    { kind: "repeat", iterations: 3, steps: [{ kind: "step", stepType: "interval", target: { type: "pace" } }, { kind: "step", stepType: "recovery" }] },
  ] };
  const neu = V.schritteOhneZiele(plan, ["tempo"]);
  assert.equal(neu.steps[1].steps.length, 2);
  assert.equal(neu.steps[1].steps[0].target, undefined);
  assert.deepEqual(neu.steps[0].target, { type: "heart_rate" });
  assert.equal(V.schritteOhneZiele(neu, ["tempo"]), null, "nichts mehr zu tun");
  assert.deepEqual(V.uhrGroessen(plan, true), ["tempo", "puls"]);
});

// ── Woran gemessen wird ────────────────────────────────────────────────────

const lauf = { title: "Lockerer Dauerlauf", sessionTyp: "z1z2", detail: "50 Min bei 5:20-5:50/km, Puls unter 135 bpm." };
const gelaufen = { durationMin: 50, distanceKm: 9, avgHr: 148, avgPaceMinPerKm: 5.55, hoehenmeter: 30 };
const fakten = (plan, g, o) => massstabFakten(plan, g, o).join("\n");

test("F-20: Tempo fuehrt und ist gehalten, der Puls liegt ueber dem Kontrollwert — kein Tadel, der Fehler lag am Plan", () => {
  const t = fakten(lauf, gelaufen);
  assert.match(t, /Es führt Tempo: 5:20-5:50\/km\. Schnitt 5:33.*EINGEHALTEN.*kein Tadel/);
  assert.match(t, /Puls \(Puls unter 135 bpm|Puls \(unter 135 bpm/);
  assert.match(t, /Puls lag mit 148 bpm über dem Kontrollwert .*passten nicht zusammen, das lag am Plan/);
  assert.doesNotMatch(t, /härter als vorgegeben/);
  // Passt beides, steht nichts vom Widerspruch da.
  assert.doesNotMatch(fakten(lauf, { ...gelaufen, avgHr: 133 }), /passten nicht zusammen/);
});

test("Haerter und ruhiger werden an der fuehrenden Groesse erkannt, mit Toleranz", () => {
  assert.match(fakten(lauf, { ...gelaufen, avgPaceMinPerKm: 5 }), /härter als vorgegeben/);
  assert.match(fakten(lauf, { ...gelaufen, avgPaceMinPerKm: 6.4 }), /ruhiger als vorgegeben.*in Ordnung/);
  assert.match(fakten(lauf, { ...gelaufen, avgPaceMinPerKm: 5.3 }), /EINGEHALTEN/, "zwei Sekunden daneben sind eingehalten");
  const rad = { title: "Grundlage Rad", sessionTyp: "z1z2", detail: "90 Min bei 150-180 W." };
  assert.match(fakten(rad, { durationMin: 90, distanceKm: 45, avgWatts: 185 }), /EINGEHALTEN/);
  assert.match(fakten(rad, { durationMin: 90, distanceKm: 45, avgWatts: 215 }), /härter als vorgegeben/);
});

test("Huegel und Intervalle: kein Urteil am Schnitt", () => {
  assert.match(fakten(lauf, { ...gelaufen, avgPaceMinPerKm: 6.8, hoehenmeter: 400 }), /hügelig.*kein Urteil/);
  const iv = { title: "Intervalle", sessionTyp: "hit", detail: "6×800 m bei 4:00-4:10/km." };
  assert.match(fakten(iv, gelaufen), /an den Runden der Belastung, nicht am Schnitt/);
  assert.doesNotMatch(fakten(iv, gelaufen), /EINGEHALTEN|härter/);
});

test("F-21: Kadenz vorgegeben, aber nicht aufgezeichnet — kein Urteil dazu", () => {
  const plan = { ...lauf, detail: "50 Min locker, Kadenz 175-180 Schritte/Min, nach Gefühl." };
  assert.match(fakten(plan, gelaufen), /Kadenz: vorgegeben, aber nicht aufgezeichnet\. Kein Urteil/);
  assert.equal(fakten(plan, { ...gelaufen, kadenz: 176 }), "");
});

test("Fehlt der Messwert zur fuehrenden Groesse, oder ist die Schwelle zweifelhaft, gibt es kein Urteil", () => {
  assert.match(fakten({ ...lauf, detail: "50 Min, Puls unter 135 bpm." }, { ...gelaufen, avgHr: null }), /aufgezeichnet ist davon nichts\. Kein Urteil/);
  const t = fakten({ ...lauf, detail: "50 Min, Puls unter 135 bpm." }, gelaufen, { zweifel: "Schwelle und Bestzeit passen nicht zusammen" });
  assert.match(t, /nenn die Einheit nicht zu hart/);
  assert.match(t, /darüber, aber ohne Urteil/);
  assert.doesNotMatch(t, /härter als vorgegeben/);
});

test("Seine Festlegung: Gefuehl heisst kein Urteil an Zahlen; Test, Kraft und Match haben keinen Massstab", () => {
  assert.match(fakten(lauf, gelaufen, { festgelegt: "gefuehl" }), /sein Gefühl.*Kein Urteil an Puls, Tempo oder Watt/);
  for (const plan of [{ ...lauf, title: "Feldtest 20 Min" }, { ...lauf, sessionTyp: "kraft" }, { ...lauf, sessionTyp: "fix" }, null]) {
    assert.deepEqual(massstabFakten(plan, gelaufen), []);
  }
});

// ── Bis auf die Uhr ────────────────────────────────────────────────────────

test("Steuert er nach Puls, sieht auch der Uhr-Generator nur den Schwellenpuls — ohne Regel alles", async () => {
  const { vorgabeFuer } = await import("../lib/uhr/struktur.ts");
  const lage = { schwellen: { lthrRun: 168, lthrRide: 160, thresholdPaceMinPerKm: 4.6, ftpWatts: 250 }, text: "ALLES", regeln: [{ id: "x", art: "vorgabe", einheit: "lauf", nur: "locker", fuehrt: "puls" }] };
  const row = { date: "2026-12-28", title: "Lockerer Lauf", detail: "45 Min locker.", sessionTyp: "z1z2", watchSport: "running", watchPlan: null };
  const puls = vorgabeFuer(lage, row);
  assert.equal(puls.fuehrt, "puls");
  assert.match(puls.text, /168/);
  assert.doesNotMatch(puls.text, /4:36|250 W/);
  assert.deepEqual(vorgabeFuer(lage, { ...row, title: "Schwellenlauf", sessionTyp: "schwelle" }), { fuehrt: null, text: "ALLES" });
  assert.match(vorgabeFuer({ ...lage, regeln: [{ id: "x", art: "vorgabe", einheit: "lauf", fuehrt: "gefuehl" }] }, row).text, /KEINE Zielbereiche/);
});
