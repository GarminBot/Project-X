// Was der Coach ueber den Plan sagt, ohne «im Plan» zu sagen (lib/engines/planAussage.ts, R-145).
//
// Der Anlass (24.12.2026): auf die Frage nach der Schrittfrequenz antwortete er mit einem Ziel, das
// so nicht im Plan stand, und mit Wiederholungen an einem Tag, an dem ein langer Lauf geplant war.
// Alle Zahlen hier sind erfunden. Rein, ohne Datenbank. Uhr, Dauer und Protokoll: tests/zusagen.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { behauptetPlanStand, pruefePlanAussagen } = await import("../lib/engines/planAussage.ts");
const { kadenzSpannen } = await import("../lib/kadenz.ts");
const { saetzeMitStelle } = await import("../lib/engines/aussagen.ts");

/** Ein Mittwoch. */
const HEUTE = "2027-03-10";
const PLAN = [
  { date: "2027-03-10", title: "Schwelle: 3×12 Min", detail: "3×12 Min bei 4:20/km, dazwischen 3 Min traben.", sessionTyp: "schwelle", durationMin: 70 },
  { date: "2027-03-11", title: "Lockerer Lauf", detail: "40 Min locker. Kadenz 172–182 Schritte/min.", sessionTyp: "z1z2", durationMin: 40 },
  { date: "2027-03-12", title: "Ruhetag", sessionTyp: "ruhe" },
  { date: "2027-03-13", title: "Longrun", detail: "95 Min ruhig.", sessionTyp: "z1z2", durationMin: 95 },
  { date: "2027-03-14", title: "Dehnen (freiwillig)", detail: "20 Min.", sessionTyp: "z1z2", durationMin: 20 },
  { date: "2027-03-15", title: "Krafttraining", detail: "Beine und Rumpf.", sessionTyp: "kraft", durationMin: 45 },
  { date: "2027-03-16", title: "VO2max: 5 x 3 Min", detail: "5 x 3 Minuten hart.", sessionTyp: "hit", durationMin: 55 },
  { date: "2027-03-18", title: "Lockerer Lauf mit Antritten", detail: "35 Min, am Ende 6 x 200 m zügig.", sessionTyp: "z1z2", durationMin: 35 },
  { date: "2027-03-20", title: "Leistungstest 20 Min", detail: "Einlaufen, dann 20 Min.", sessionTyp: "schwelle", durationMin: 50 },
];
const pruefe = (text, tage = PLAN, heute = HEUTE) => pruefePlanAussagen(text, null, async () => ({ heute, tage, aenderungen: [] }));
const ohneBefund = async (texte, ...rest) => {
  for (const text of texte) assert.equal((await pruefe(text, ...rest))?.[0].hinweis ?? null, null, text);
};

test("ein Inhalt am falschen Tag wird gefunden, mit dem Tag, an dem er steht", async () => {
  const faelle = [
    // Wie am 24.12.2026: ein zweiter Tag im selben Satz, und kein «im Plan».
    ["Willst du die 200er am Samstag im Longrun prüfen, schau danach auf den Puls; dann hast du den Vergleich zu heute.", /Sa 13\.03\.: "Longrun" \(95 Min\)\. «200er» steht dort nicht, sondern am Do 18\.03\./],
    ["Der **Longrun** morgen bleibt stehen.", /Do 11\.03\.: "Lockerer Lauf" \(40 Min\)\. «longrun» steht dort nicht, sondern am Sa 13\.03\./],
    ["Morgen steht der lange Lauf an.", /«lange lauf» steht dort nicht/],
    ["Am Samstag stehen die 5×3 Min an.", /«5×3 min» steht dort nicht, sondern am Di 16\.03\./],
    ["Freitag kommt das Krafttraining.", /Fr 12\.03\.: "Ruhetag"\. «krafttraining» steht dort nicht, sondern am Mo 15\.03\./],
    ["Heute ist Ruhetag, lass es ruhig angehen.", /Mi 10\.03\.: "Schwelle: 3×12 Min" \(70 Min\)\. «ruhetag» steht dort nicht, sondern am Fr 12\.03\./],
    ["Morgen früh ist die Schwelle dran.", /«schwelle» steht dort nicht, sondern am Sa 20\.03\./],
    ["Am Freitag wartet der Leistungstest.", /«leistungstest» steht dort nicht, sondern am Sa 20\.03\./],
    ["Für die Intervalle am Samstag isst du mehr Kohlenhydrate.", /«intervalle» steht dort nicht, sondern am Di 16\.03\./],
  ];
  for (const [text, muster] of faelle) {
    assert.equal(behauptetPlanStand(text), true, `der Plan wird nicht gelesen: ${text}`);
    const befund = await pruefe(text);
    assert.equal(befund?.length, 1, text);
    assert.equal(befund[0].art, "plan");
    assert.match(befund[0].hinweis, muster, text);
    assert.doesNotMatch(befund[0].hinweis, /\.\./, text);
  }
});

test("eine lange Rad-Ausfahrt am falschen Tag, auch mit Bindestrich", async () => {
  const mitRad = PLAN.map((z) => (z.date === "2027-03-13" ? { ...z, title: "Rad lang", detail: "180 Min ruhig.", durationMin: 180, watchSport: "cycling" } : z));
  assert.match((await pruefe("Die lange Rad-Ausfahrt morgen bleibt stehen.", mitRad))?.[0].hinweis ?? "", /«lange rad-ausfahrt» steht dort nicht, sondern am Sa 13\.03\./);
});

test("was stimmt, bleibt stehen", async () => {
  await ohneBefund([
    "Der Longrun am Samstag bleibt stehen.",
    "Heute stehen die 3×12 Min an.",
    "Freitag ist Ruhetag und der Longrun folgt am Samstag.",
    "Heute ist die Schwelle dran, am Freitag ist Ruhetag.",
    // Etwas Freiwilliges am Ruhetag macht keinen Trainingstag daraus.
    "Sonntag ist Ruhetag.",
  ]);
  // Derselbe Satz ist oben falsch. Hat er die Einheit abgesagt, stimmt er.
  await ohneBefund(["Heute ist Ruhetag, lass es ruhig angehen."], PLAN.map((z) => (z.date === HEUTE ? { ...z, outcome: "ausgefallen" } : z)));
});

test("kein Befund, wo er nichts ueber den Stand behauptet", async () => {
  await ohneBefund([
    "Soll ich die 200er am Samstag einbauen?",
    "Wenn du magst, kommen die 200er am Samstag dazu.",
    "Die 200er am Samstag statt am Donnerstag wären zu viel.",
    "Ich habe den Longrun am Freitag gestrichen.",
    "Der Longrun am Freitag war stark.",
    // Schon erledigt, nicht geplant.
    "Das Krafttraining heute: 33 Min, sauber gemacht.",
    // Er steht an keinem anderen Tag: das kann ein Vorschlag sein.
    "Die 400er am Samstag laufen wir im Stadion.",
    // Ein anderer Samstag als der naechste.
    "Der Leistungstest am Samstag, 20. März, zeigt es.",
    "Die 200er am Freitag in einer Woche passen.",
    "[[knopf: Der Longrun morgen passt]]",
  ]);
  // Ein Puls-Deckel ist keine Strecke, auch wenn die Zahl an einem anderen Tag steht.
  await ohneBefund(["Morgen bleiben die 155er-Werte die Grenze."], PLAN.map((z) => (z.date === "2027-03-13" ? { ...z, detail: "95 Min unter 155 bpm." } : z)));
  // Am Montag ist «der Longrun am Samstag» der von vorgestern.
  await ohneBefund(["Der Longrun am Samstag steckt dir noch in den Beinen."], [...PLAN.filter((z) => z.date >= "2027-03-15"), { date: "2027-03-21", title: "Longrun", sessionTyp: "z1z2", durationMin: 100 }], "2027-03-15");
  // Am Samstag ist «am Samstag» heute oder in einer Woche.
  await ohneBefund(["Der Leistungstest am Freitag passt."], PLAN.map((z) => (z.date === "2027-03-20" ? { ...z, date: "2027-03-19" } : z)), "2027-03-12");
  // Fuer den Tag steht nichts im Plan.
  await ohneBefund(["Der Longrun morgen bleibt stehen."], PLAN.filter((z) => z.date !== "2027-03-11"));
});

// Am 24.12.2026 zaehlte er nach einer Aenderung zwei Einheiten auf, die sein Werkzeug gerade geloescht hatte.
const nachAenderung = (text, tage = PLAN, name = "edit_planned_workouts", { heute = HEUTE, antwort = "Direkt im Trainingsplan geändert" } = {}) =>
  pruefePlanAussagen(text, [{ name, text: antwort }], async () => ({ heute, tage, aenderungen: [] }));

test("nach einer Aenderung muss jede aufgezaehlte Einheit an ihrem Tag stehen, auch wenn sie nirgends steht", async () => {
  const NUR_DEHNEN = PLAN.map((z) => (z.date === "2027-03-13" || z.date === "2027-03-14" ? { ...z, title: "Dehnen", detail: "30 Min.", durationMin: 30 } : z)).filter((z) => z.date < "2027-03-15");
  const faelle = [
    ["Ist korrigiert: Samstag, 13.3. Krafttraining für den Rumpf (50 Min), Sonntag, 14.3. die lange Rad-Ausfahrt über 90 Min.", /Sa 13\.03\.: "Dehnen" \(30 Min\)\. «krafttraining» steht dort nicht\. Trag es jetzt ein/],
    ["Beides ist drin: Freitag bleibt Ruhetag, Sonntag 90 Min Rad ruhig.", /So 14\.03\.: "Dehnen" \(30 Min\)\. «rad» steht dort nicht/],
    ["Eingetragen. **Samstag** steht jetzt ein lockerer Lauf, 45 Min.", /«lauf» steht dort nicht/],
    ["Eingetragen. Samstag, 13. März: Schwelle, 40 Min.", /«schwelle» steht dort nicht/],
    ["Eingetragen: Sa 13.3. 50 Min Kraft, So 14.3. 90 Min Rad.", /Sa 13\.03\.: .* «kraft» steht dort nicht/],
    ["Eingetragen:\n- **Freitag** — Ruhetag\n- **Samstag** — Krafttraining, 50 Min", /Sa 13\.03\.: .* «krafttraining» steht dort nicht/],
    // Was im Satz danach kommt, macht die Zusage davor nicht unsicher.
    ["Ist korrigiert: Samstag Krafttraining für den Rumpf, das Dehnen habe ich gestrichen.", /Sa 13\.03\.: .* «krafttraining» steht dort nicht/],
    ["Eingetragen: Freitag lockerer Lauf, 40 Min.", /Fr 12\.03\.: "Ruhetag"\. «lauf» steht dort nicht/],
    // «So 50 Min» ist kein Sonntag, dafuer fehlt das Datum.
    ["Eingetragen: Samstag machst du so 50 Min Krafttraining.", /Sa 13\.03\.: .* «krafttraining» steht dort nicht/],
    ["Ich habe umgebaut, der Samstag bleibt. Sonntag ist jetzt der Longrun.", /So 14\.03\.: .* «longrun» steht dort nicht/],
  ];
  for (const [text, muster] of faelle) {
    const befund = await nachAenderung(text, NUR_DEHNEN);
    assert.match(befund?.[0].hinweis ?? "kein Befund", muster, text);
    // Ohne Aenderung in diesem Zug kann es ein Vorschlag sein, und ein Neuaufbau ist noch nicht fertig.
    assert.equal(await pruefe(text, NUR_DEHNEN), null, text);
    assert.equal(await nachAenderung(text, NUR_DEHNEN, "update_training_plan"), null, text);
    const beides = [{ name: "edit_planned_workouts", text: "Direkt im Trainingsplan geändert" }, { name: "update_training_plan", text: "Auftrag angenommen" }];
    assert.equal(await pruefePlanAussagen(text, beides, async () => ({ heute: HEUTE, tage: NUR_DEHNEN, aenderungen: [] })), null, text);
    // Hat das Werkzeug abgelehnt, ist nichts geaendert (dafuer gibt es eine eigene Pruefung).
    assert.equal(await nachAenderung(text, NUR_DEHNEN, "edit_planned_workouts", { antwort: "Nichts geändert. Dort steht schon eine Einheit." }), null, text);
  }
});

test("nach einer Aenderung bleibt stehen, was stimmt oder keine Zusage ist", async () => {
  for (const text of [
    "Ist korrigiert: Samstag, 13.3. der Longrun über 95 Min, Montag Krafttraining.",
    "Ist drin: Donnerstag locker laufen, Freitag Ruhetag, Dienstag die 5×3 Min.",
    // Das zweite Glied gehoert nicht zum Tag davor.
    "Steht so: der Longrun als Anker am Samstag, dazu eine Krafteinheit und Rad.",
    "Samstag fällt die Kraft weg, der Longrun bleibt.",
    "Am Samstag kannst du statt des Laufs aufs Rad.",
    "Du hast recht, im Plan stand am Samstag fälschlich Kraft.",
    "Dieselbe Einheit wie ursprünglich am Samstag — 5×3 Min, jetzt am Dienstag.",
    "So 3 Min Pause reichen dir.",
    "Freitag lieber keine Schwelle.",
    "Freitag bleibt ohne Schwelle, Samstag bleibt der Longrun.",
    "Passt Samstag Krafttraining besser?",
    "Erledigt. Mein Vorschlag für die Woche darauf: Samstag Krafttraining, Montag Rad.",
    "Möglich wäre auch Samstag Krafttraining, Montag Rad.",
    "Freitag schonst du die Beine für den Longrun.",
    "Samstag gehst du ausgeruht zum Krafttraining.",
    // Mit Datum zaehlt das Datum: an diesem Samstag steht der Test, am naechsten der Longrun.
    "Eingetragen: Samstag, 20. März, der Leistungstest.",
    "Eingetragen: Samstag, 20.3. der Leistungstest.",
    // So weit reicht der Plan nicht.
    "Eingetragen: Samstag, 3. April, Krafttraining.",
    // «So» ist nur mit einem Datum dahinter der Sonntag.
    "Ist drin. So bleibt die Schwelle der einzige harte Reiz.",
  ]) assert.equal((await nachAenderung(text))?.[0].hinweis ?? null, null, text);
  // Fuer den Freitag steht gar nichts im Plan, auch kein Ruhetag: dann wird er gerade erst gebaut.
  assert.equal(await nachAenderung("Eingetragen: Freitag lockerer Lauf, 40 Min.", PLAN.filter((z) => z.date !== "2027-03-12")), null);
  assert.match((await nachAenderung("Eingetragen: Samstag, 20. März, der Longrun."))?.[0].hinweis ?? "", /Sa 20\.03\.: "Leistungstest 20 Min".* «longrun» steht dort nicht/);
  // Am Samstag ist «Samstag» heute oder in einer Woche, mit Datum oder als «heute» ist es klar.
  const amSamstag = { heute: "2027-03-13" };
  assert.equal(await nachAenderung("Eingetragen: Samstag Krafttraining.", PLAN, undefined, amSamstag), null);
  assert.match((await nachAenderung("Eingetragen: Samstag, 13.3. Krafttraining.", PLAN, undefined, amSamstag))?.[0].hinweis ?? "", /«krafttraining» steht dort nicht/);
  assert.match((await nachAenderung("Eingetragen: heute Krafttraining.", PLAN, undefined, amSamstag))?.[0].hinweis ?? "", /«krafttraining» steht dort nicht/);
  // «Grundlage locker» nennt keine Sportart, die Zeile kann der Lauf sein. Das Dehnen ist keiner.
  const grundlage = PLAN.map((z) => (z.date === "2027-03-11" ? { ...z, title: "Grundlage locker", detail: "40 Min." } : z));
  assert.equal(await nachAenderung("Ist drin: Donnerstag 40 Min Lauf.", grundlage), null);
  // Ein Krafttraining nennt auch keine, ist aber sicher kein Lauf.
  const rumpf = PLAN.map((z) => (z.date === "2027-03-11" ? { ...z, title: "Rumpf und Oberkörper", detail: "40 Min.", sessionTyp: "kraft" } : z));
  assert.match((await nachAenderung("Ist drin: Donnerstag 40 Min Lauf.", rumpf))?.[0].hinweis ?? "", /«lauf» steht dort nicht/);
});

test("ein Datum mit Monatsnamen beendet keinen Satz", () => {
  const saetze = (text) => saetzeMitStelle(text).map((s) => s.satz);
  assert.deepEqual(saetze("Der Test am Samstag, 20. März, zeigt es. Danach Pause."), ["Der Test am Samstag, 20. März, zeigt es.", "Danach Pause."]);
  assert.deepEqual(saetze("Wir messen am 3. Mai. Danach Pause."), ["Wir messen am 3. Mai.", "Danach Pause."]);
  assert.deepEqual(saetze("Es waren 20. Maiskolben lagen da."), ["Es waren 20.", "Maiskolben lagen da."]);
  assert.deepEqual(saetze("Es waren 20. Martin lief mit."), ["Es waren 20.", "Martin lief mit."]);
  assert.deepEqual(saetze("Das war gut. Mai und Juni werden härter."), ["Das war gut.", "Mai und Juni werden härter."]);
});

test("aus der Spanne «172–182» wird kein Ziel «182»", async () => {
  const text = (satz) => `Deine Schrittfrequenz lag bei 178. ${satz}`;
  const knapp = text("Das ist knapp unter den 182, die ich dir als Ziel gesetzt habe.");
  assert.equal(behauptetPlanStand(knapp), true);
  assert.match((await pruefe(knapp))[0].hinweis, /im Plan die Spanne 172–182, nicht 182\. .* Liegt sein Wert darin, hat er sie getroffen/);
  assert.match((await pruefe(text("Das liegt über dem Ziel von 172.")))[0].hinweis, /Spanne 172–182, nicht 172/);
  await ohneBefund([
    text("Das liegt mitten in den 172–182, die ich dir als Ziel gesetzt habe."),
    text("Das ist knapp unter den 182 bpm, die ich dir als Ziel gesetzt habe."),
    text("Das Ziel von 190 war nie gemeint."),
    // Ohne ein Wort zur Kadenz ist 182 irgendeine Zahl.
    "Das ist knapp unter den 182, die ich dir als Ziel gesetzt habe.",
  ]);
  // Steht «182» auch allein im Plan, ist das Ziel richtig genannt.
  await ohneBefund([knapp], [...PLAN, { date: "2027-03-19", title: "Lauf", detail: "Kadenz 182 Schritte/min.", sessionTyp: "z1z2" }]);
  assert.equal((await pruefe(knapp))[0].hinweis.includes(".."), false);
  assert.deepEqual(kadenzSpannen("Kadenz 172–182, am Ende 90 U/min, nie unter 50 rpm"), [[172, 182], [90, 90]]);
});

test("eine Kadenz-Spanne, die so nicht im Plan steht, wird gefunden", async () => {
  const falsch = [
    "Die Schrittfrequenz war 168, also unter den 170–180, die im Plan stehen.",
    "Deine Kadenz lag mitten in den 170 bis 180, die ich dir vorgegeben habe.",
    "Für die Kadenz stehen im Plan 170–180 Schritte/min.",
    "Bei der Kadenz ist das Ziel 170-180 Schritte/min.",
    "Die 170–180 Schritte/min aus dem Plan gelten für deine lockeren Läufe.",
    "Laut Plan 170–180 Schritte/min, du warst bei 168.",
  ];
  for (const text of falsch) {
    assert.equal(behauptetPlanStand(text), true, `der Plan wird nicht gelesen: ${text}`);
    assert.match((await pruefe(text))?.[0].hinweis ?? "kein Befund", /Als Kadenz steht im Plan 172–182, nicht 170–180\. Nenn die ganze Spanne/, text);
  }
  await ohneBefund([
    "Die Schrittfrequenz war 168, also unter den 172–182, die im Plan stehen.",
    "Die 172–182 Schritte/min aus dem Plan gelten für deine lockeren Läufe.",
    "Die 170–180 Schritte/min sind ein guter Anhaltspunkt, einen Plan dafür brauchst du nicht.",
    // Ein Vorschlag, ein Puls und eine Spanne weit weg.
    "Mein Vorschlag für die Kadenz: als Ziel 174–184 Schritte/min.",
    "Deine Kadenz war gut, und der Puls lag in den 165–175 bpm, die im Plan stehen.",
    "Deine Kadenz war gut, und der Puls lag in den 135–148, die im Plan stehen.",
    // Ohne ein Wort zur Kadenz.
    "Du lagst mitten in den 170–180, die im Plan stehen.",
  ]);
  // Dieselbe Spanne steht im Plan, als Puls.
  await ohneBefund([falsch[0]], [...PLAN, { date: "2027-03-19", title: "Schwelle", detail: "3×10 Min bei 170–180 bpm.", sessionTyp: "schwelle" }]);
  // Steht gar keine Kadenz im Plan, gibt es nichts zu vergleichen.
  await ohneBefund([falsch[0]], PLAN.map((z) => ({ ...z, detail: "" })));
});
