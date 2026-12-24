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
