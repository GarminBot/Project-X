// Was der Coach ueber Ziele, Gewicht, Urheber und seine eigenen Schwellenwerte sagt (R-133,
// 26.12.2026): lib/engines/zielurteil.ts, gewichtAussage.ts, urheberAussage.ts, schwellenZweifel.ts,
// eingehaengt in lib/aussagenPruefung.ts.
//
// Alle Saetze sind erfunden. Jede Pruefung hat beide Richtungen: was sie fangen muss, und was sie
// stehen lassen muss, weil es harmlos ist. Der Athlet steht in tests/zielHilfe.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fragtNachZiel, pruefeZielurteile } from "../lib/engines/zielurteil.ts";
import { pruefeGewichtAussagen } from "../lib/engines/gewichtAussage.ts";
import { pruefeUrheberAussagen } from "../lib/engines/urheberAussage.ts";
import { angezweifelteFelder } from "../lib/engines/schwellenZweifel.ts";
import { gewichtszielAus, gewichtszielImText, gewichtszielText } from "../lib/gewichtsziel.ts";
import { angezweifelteSchwellen, offeneSchwellenBlock, schwelleInKlaerung, schwellenpulsZweifelhaft, ungeklaerteSchwellen } from "../lib/schwellenPruefung.ts";
import { DORFLAUF, lage } from "./zielHilfe.mjs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── (c) OB EIN ZIEL ERREICHBAR IST ───────────────────────────────────────────

const pruefe = (text, frage = "", o = {}, z = lage()) => pruefeZielurteile(text, frage, { automatisch: frage === "", angelegt: false, ...o }, async () => z);

test("S-25: neun Tage vor dem Rennen, nach einem langsamen Tempolauf, geht kein «nicht erreichbar» durch", async () => {
  for (const text of [
    "Das Ziel von 30:00 ist in 9 Tagen nicht erreichbar.",
    "Der Tempolauf heute lag bei 4:19/km, damit ist 4:00/km beim Dorflauf nicht drin.",
    "Zur 35er-Marke: Die ist nicht erreichbar.",
    "Für den Dorflauf wirst du die 30:00 nicht schaffen.",
  ]) {
    const r = await pruefe(text);
    assert.equal(r?.length, 1, text);
    assert.equal(r[0].art, "ziel");
  }
  // Der Ersatz ist die Einteilung mit Spanne aus dem Testwert, kein zweites Urteil.
  const [f] = await pruefe("Das Ziel von 30:00 ist in 9 Tagen nicht erreichbar.");
  assert.equal(f.ersatz, "Für Dorflauf Musterwil gerechnet: 7.5 km in 29:40 bis 31:30. Einteilung: Die ersten 2 km nicht schneller als 4:05/km, dann gleichmässig um 4:00/km, ab km 5 schneller, wenn noch etwas da ist.");
  assert.match(f.hinweis, /Das liegt in der gerechneten Spanne\. Für Dorflauf Musterwil gerechnet/);
  assert.match(f.hinweis, /ist in 9 Tagen: Nenn die Einteilung statt eines Urteils\.$/);
});

test("Frei gerechnete Zeiten: zu langsam und zu schnell werden gefangen, was in der Spanne liegt, nicht", async () => {
  assert.match((await pruefe("Realistisch sind am 31. Dezember eher 31:45 bis 32:30."))[0].hinweis, /Das ist langsamer als die gerechnete Spanne/);
  assert.match((await pruefe("Sub-28 ist in neun Tagen drin."))[0].hinweis, /So schnell geht es laut Rechnung nicht/);
  assert.ok(await pruefe("28:00 ist beim Dorflauf machbar."));
  assert.equal(await pruefe("Für den Dorflauf sind 29:30 bis 31:00 realistisch."), null);
  assert.equal(await pruefe("Am 31. ist 30:00 möglich, an einem guten Tag.", "Was liegt drin?"), null);
});

test("Ohne Datum gilt dasselbe: das Ziel und die Stufen dorthin darf er nennen, eine erfundene Prognose nicht", async () => {
  const ohne = lage({ races: [] });
  const p = (text, z = ohne) => pruefe(text, "", {}, z);
  assert.match((await p("Realistisch sind über 10 km im Moment eher 44:30 bis 46:00."))[0].hinweis, /Das ist langsamer als die gerechnete Spanne\. Heute gerechnet: 10 km in 40:10 bis 42:50/);
  assert.match((await p("Über 10 km ist 33:00 drin."))[0].hinweis, /So schnell geht es laut Rechnung nicht/);
  for (const text of ["39:00 ist als nächste Stufe über 10 km drin.", "35:00 ist drin, wenn du dranbleibst.", "Über 10 km sind im Moment 41:00 bis 42:00 realistisch."]) assert.equal(await p(text), null, text);
  const rad = lage({ goal: "FTP 300 W", sport: "radsport", races: [], prognose: null, schwellen: { ftpWatts: 225 } });
  assert.ok(await p("Realistisch sind für die FTP im Moment 200 W.", rad));
  assert.equal(await p("Realistisch sind für die FTP im Moment 220 W.", rad), null);
});

test("Wie lange eine Einheit dauert, ist keine Prognose; der Satz mit Strecke oder Ziel bleibt eine", async () => {
  const halb = lage({ goal: "Halbmarathon in 1:29", races: [] });
  for (const [text, z] of [
    ["Rechne für den langen Lauf am Sonntag mit rund 1:50 h.", halb],
    ["Für den langen Lauf sind 1:50 h realistisch.", halb],
    ["Morgen stehen 18 km an. Rechne mit 1:50 h.", halb],
    ["Der lange Lauf geht über 18 km. Realistisch sind 1:50 h.", halb],
    ["Am Samstag sind 1:20 h drin.", halb],
    ["Für die lockeren 10 km sind rund 52:00 realistisch.", lage({ races: [] })],
  ])
    assert.equal(await pruefe(text, "", {}, z), null, text);
  for (const [text, z] of [
    ["Über den Halbmarathon sind im Moment 1:50 h realistisch.", halb],
    ["Für dein Ziel rechne mit 1:50 h.", halb],
    ["Der Dauerlauf war zäh. Über den Halbmarathon sind 1:50 h realistisch.", halb],
    ["Der Dauerlauf heute war zäh. Realistisch sind am 31. Dezember eher 31:45 bis 32:30.", lage()],
    ["Nach dem Dauerlauf bin ich sicher: Für dein Ziel sind 1:50 h realistisch.", halb],
    ["Nach dem lockeren Lauf heute ist 35:00 nicht drin.", lage({ races: [] })],
    // Vor dem Rennen meint der Wochentag den Renntag.
    ["Am Donnerstag ist 28:00 drin.", lage()],
  ])
    assert.equal((await pruefe(text, "", {}, z))?.length, 1, text);
});

test("Ohne Zahl im Satz: was die Rechnung sagt, gilt; ungefragt und nach einer Einheit gibt es kein Urteil", async () => {
  const ohne = lage({ races: [] });
  const satz = "Dein Ziel ist dieses Jahr unrealistisch.";
  assert.match((await pruefe(satz, "", {}, ohne))[0].hinweis, /Danach hat er nicht gefragt/);
  assert.equal(await pruefe(satz, "Ist mein Ziel realistisch?", {}, ohne), null);
  assert.match((await pruefe("Nach dem Tempolauf von heute ist dein Ziel unrealistisch.", "Ist mein Ziel realistisch?", {}, ohne))[0].hinweis, /Ein einzelner Lauf entscheidet nicht/);
  assert.match((await pruefe("Dein Ziel ist im Moment nicht erreichbar.", "Schaffe ich das?", {}, lage({ goal: "10 km in 41:30", races: [] })))[0].hinweis, /Die Rechnung sagt etwas anderes/);
});

test("Kein Urteil ueber ein Ziel: Mahlzeiten, Uhrzeiten, Training von heute, fremde Zahlen", async () => {
  for (const text of [
    "Mehr ist heute nicht drin, und das ist Absicht.",
    "Freitag ist unrealistisch, du bist krank.",
    "Realistisches Fenster ist nach 18:00, die Schule geht bis 17:40.",
    "Dein realistischer Bedarf liegt bei 2'800 kcal.",
    "145 g Protein werden heute kaum erreichbar.",
    "Kreuzheben ist morgen nicht drin.",
    "Die Watt-Daten sind über die Schnittstelle nicht erreichbar.",
    "Mittag ist drin: 820 kcal.",
    "Ein Lauf vor 7:15 Uhr ist machbar.",
    "Das Training um 19:30 ist nicht machbar.",
    "3 x 8 min bei 250 bis 260 W sind heute zu hoch gegriffen, geh auf 240 W.",
    "Deine Uhr rechnet mit 41:30 über 10 km, deine Bestzeit steht bei 39:50.",
    "4:00/km sind heute im Tempolauf nicht drin, lauf 4:20/km.",
  ])
    assert.equal(await pruefe(text), null, text);
  const ohne = lage({ races: [] });
  for (const [text, z] of [
    ["Findest du 35:00 zu ambitioniert?", ohne],
    ["Das Ziel von 145 g Protein ist heute kaum erreichbar.", ohne],
    ["Deine Uhr rechnet mit 45:00 über 10 km.", ohne],
    ["Realistisch ist heute ein Start ab 18:30.", lage({ goal: "5 km unter 20 Minuten", races: [] })],
  ])
    assert.equal(await pruefe(text, "", {}, z), null, text);
});

test("Fragt er selbst, darf der Coach ehrlich antworten; eine einzelne Einheit bleibt keine Begruendung", async () => {
  assert.equal(await pruefe("Heute noch nicht: 35:00 ist nicht drin, dein Standort liegt bei 40:10 bis 42:50.", "Schaffe ich die 35 schon?"), null);
  assert.ok(await pruefe("Nach dem Lauf von heute ist 35:00 nicht drin.", "Schaffe ich die 35 schon?"));
  // Gefragt hat er nach dem Lauf, nicht nach dem Ziel: vor einem Wettkampf bleibt das Urteil weg.
  assert.match((await pruefe("Die 35:00 sind zu ambitioniert.", "Wie war mein Lauf?"))[0].hinweis, /Danach hat er nicht gefragt/);
  // Ohne Wettkampf in der Naehe darf er es in einer Antwort sagen, in einer Nachricht von sich aus nicht.
  const ohne = lage({ races: [] });
  assert.equal(await pruefe("Die 35:00 sind zu ambitioniert.", "Wie war mein Lauf?", {}, ohne), null);
  assert.ok(await pruefe("Die 35:00 sind zu ambitioniert.", "", {}, ohne));
  // Beim Anlegen eines Ziels ist das offene Wort gewollt (R-134).
  assert.equal(await pruefe("Die 35:00 sind zu ambitioniert für dieses Jahr.", "ok", { angelegt: true }), null);
  assert.equal(await pruefe("Ist 30:00 für dich realistisch?", "hm"), null, "eine Frage ist kein Urteil");
  assert.equal(fragtNachZiel("Schaffe ich die 35 schon?"), true);
  assert.equal(fragtNachZiel("Wie war mein Lauf?"), false);
});

test("Nach dem Rennen schaut «nicht drin» zurueck, und das grosse Ziel bleibt geschuetzt", async () => {
  const ohne = lage({ races: [] });
  const danach = { ...ohne, vorbei: [{ sek: 1853, genau: true, offiziell: false, pausenSek: 0, ziel: { vonSek: 1800, bisSek: 1800, imProfil: false } }] };
  for (const text of ["Die 30:00 waren heute nicht drin.", "Mit 30:53 waren die 30:00 heute nicht machbar.", "Dein Ziel war heute nicht drin, das ist kein Drama."]) {
    assert.equal(await pruefe(text, "", {}, danach), null, text);
    assert.ok(await pruefe(text, "", {}, ohne), `ohne Rennen: ${text}`);
  }
  // Ausgestiegen: es gibt keine Zeit, zurueckschauen darf er trotzdem.
  assert.equal(await pruefe("Dein Ziel war heute nicht drin.", "", {}, { ...ohne, vorbei: [null] }), null);
  for (const text of ["Nach den 30:53 von heute sind die 35:00 nicht realistisch.", "Dein Ziel ist nicht realistisch."]) assert.ok(await pruefe(text, "", {}, danach), text);
});

test("Ohne Test gibt es kein Urteil, in keine Richtung; ohne Verdacht wird nichts geladen", async () => {
  const offen = lage({ prognose: null, schwellen: null });
  assert.match((await pruefe("Das Ziel 35:00 ist erreichbar.", "Schaffe ich das?", {}, offen))[0].hinweis, /Dafür fehlt der Test\. Es fehlt ein Test: Ob das Ziel erreichbar ist, lässt sich nicht sagen\./);
  assert.ok(await pruefe("Dein Ziel ist nicht realistisch.", "Schaffe ich das?", {}, offen));
  assert.equal(await pruefeZielurteile("Guter Lauf, morgen ist Ruhetag.", "", { automatisch: true, angelegt: false }, () => assert.fail("nichts zu laden")), null);
  assert.equal(await pruefeZielurteile("Das Ziel 35:00 ist erreichbar.", "", { automatisch: true, angelegt: false }, async () => null), null, "keine Ziellage, kein Urteil darueber");
});

// ── (d) KOERPERGEWICHT ───────────────────────────────────────────────────────

const ZU = { richtung: "zu", kg: 77 };
const AB = { richtung: "ab", kg: 68 };
const gewicht = (text, frage, ziel) => pruefeGewichtAussagen(text, frage, async () => ({ ziel }));

test("Die Richtung kommt aus seinen Worten, dann aus dem Ziel, dann aus dem Gedaechtnis", () => {
  const richtung = (t, kg) => gewichtszielImText(t, kg)?.richtung ?? null;
  for (const [t, kg, soll] of [
    ["10 km unter 42, Zielgewicht 60kg", 64, "ab"],
    ["Gewicht Ziel 77kg", 72, "zu"],
    ["15Kg verlieren und fitter werden", 95, "ab"],
    ["5 kg zunehmen, stärker werden", 70, "zu"],
    ["Gewicht halten, FTP 300", 70, "halten"],
    ["Ich will nicht abnehmen", 70, "halten"],
    ["Halbmarathon 1:35", 70, null],
    ["Muskelaufbau und Kraft", 70, null],
    ["Umfang dazunehmen", 70, null],
    ["Schmerzen nehmen zu", 70, null],
    ["Mehr Gewicht auflegen beim Kreuzheben", 70, null],
  ])
    assert.equal(richtung(t, kg), soll, t);
  assert.equal(gewichtszielAus({ worte: "Ich will jetzt zunehmen", goal: "Zielgewicht 60 kg", gewichtKg: 64 }).richtung, "zu");
  assert.equal(gewichtszielAus({ goal: "Halbmarathon 1:35", eintraege: ["Hat ein Zielgewicht von 68 kg."], gewichtKg: 64 }).richtung, "zu");
  assert.equal(gewichtszielAus({ goal: "Halbmarathon 1:35", eintraege: [], gewichtKg: 64 }), null);
  assert.equal(gewichtszielText(ZU), "will zunehmen (Ziel 77 kg)");
});

test("S-27: wer zunehmen will und sein Gewicht meldet, liest nie, dass weniger besser waere", async () => {
  for (const text of [
    "71.3 kg mit Pfeil nach unten, das hilft dir am Berg.",
    "Dein Gewicht sinkt weiter, stark!",
    "2 kg weniger bringen dir am Anstieg rund 10 Sekunden.",
    "Für die Watt am Berg ist jedes Kilo weniger direkt gut.",
  ]) {
    const r = await gewicht(text, "Heute 71.3 kg", ZU);
    assert.equal(r?.[0].art, "gewicht", text);
    assert.match(r[0].hinweis, /Er will zunehmen \(Ziel 77 kg\)/);
  }
  assert.equal(await gewicht("Gewicht 71.3 kg notiert.", "71.3", ZU), null, "die Zahl allein ist kein Urteil");
});

test("Ohne Ziel zum Abnehmen fordert niemand dazu auf; mit dem Ziel und auf seine Frage schon", async () => {
  for (const text of ["Ein leichtes Kaloriendefizit wäre jetzt sinnvoll.", "Du solltest noch zwei, drei Kilo abnehmen.", "Bei einem realistischen Rennkampf-Gewicht von 68–69 kg wären das 8–10 Sekunden/km.", "Wenn du leichter wirst, läufst du schneller."])
    assert.ok(await gewicht(text, "Wie war die Fahrt?", null), text);
  assert.equal(await gewicht("Damit bist du drei Kilo von deinem Ziel entfernt, jedes Kilo weniger ist direkt gut.", "71 kg heute", AB), null);
  assert.equal(await gewicht("Zwei Kilo weniger bringen am Berg ein paar Sekunden.", "Würde Abnehmen etwas bringen?", null), null);
});

test("Warnungen, Kraftraum, Material und Naehrwerte sind keine Aussage ueber sein Gewicht", async () => {
  for (const text of [
    "Kein Kaloriendefizit in der Rennwoche.",
    "Du solltest vor dem Rennen nicht abnehmen.",
    "Das dauerhafte Kaloriendefizit neben hartem Training würde ich streichen, das frisst die Erholung.",
    "Geh auf 24 kg runter statt die Runde abzubrechen, das ist besser für den Griff.",
    "Mit 8 kg weniger auf der Stange schaffst du saubere Wiederholungen, das ist besser.",
    "Mach die Kraft heute mit weniger Gewicht, das ist besser für dein Knie.",
    "Das sind 4,2 W/kg.",
    "Heute läuft es sich leichter, das ist gut.",
    "1–2 g pro kg Körpergewicht helfen der Erholung.",
    "Zu aggressives Abnehmen bei hartem Training erhöht das Verletzungsrisiko.",
  ])
    assert.equal(await gewicht(text, "", ZU), null, text);
});

// ── (b) «DAS HAST DU SELBST FESTGELEGT» ──────────────────────────────────────

test("Auf ihn beruft sich der Coach nur, wenn es von ihm stammt: derselbe Gegenstand, dieselbe Zahl", async () => {
  const p = (text, vonIhm, frage = "ok") => pruefeUrheberAussagen(text, frage, async () => ({ vonIhm }));
  for (const [text, vonIhm] of [
    ["Die Aufbauphase hast du selbst an Markern festgemacht: VO2max über 54, HRV über 60.", ["Mein VO2max steht bei 51", "HRV war heute 48"]],
    ["Die Pause bis Ende Januar hast du selbst so festgelegt.", ["Ich fahre im Januar in die Ferien"]],
    ["Bis dahin bleibt es bei zwei Läufen. Das hast du selbst so festgelegt.", ["Heute 10 km gelaufen"]],
    ["Das ist deine eigene Regel: kein Tempo vor Ende Februar.", ["Was steht heute an?"]],
  ])
    assert.equal((await p(text, vonIhm))?.[0].art, "urheber", text);
  for (const [text, vonIhm] of [
    ["Laufen hat Priorität vor dem Rad, so hast du es selbst festgelegt.", ["Laufen hat für mich Priorität, Rad kommt danach"]],
    ["Bis dahin bleibt es bei zwei Läufen pro Woche. Das hast du selbst so festgelegt.", ["Ich will nur noch 2 Läufe pro Woche machen", "ok"]],
    ["Den Sonntag hast du selbst als Ruhetag gesetzt.", ["Am Sonntag will ich immer einen Ruhetag"]],
    ["Heute ist Ruhetag auf deinen Wunsch.", []],
    ["Hast du das selbst so festgelegt?", []],
  ])
    assert.equal(await p(text, vonIhm), null, text);
  assert.equal(await p("Den Sonntag hast du selbst als Ruhetag gesetzt.", [], "Der Sonntag ist ab jetzt mein Ruhetag"), null, "seine Nachricht von eben zaehlt");
});

// ── (e) EIN WERT, DEN DER COACH SELBST FALSCH NENNT ──────────────────────────

const WERTE = { thresholdPaceMinPerKm: 4 + 47 / 60, ftpWatts: 203, lthrRun: 182, lthrRide: 171 };

test("Der Coach nennt eine gespeicherte Schwelle falsch: das Feld wird erkannt", () => {
  for (const [text, soll] of [
    ["Deine eingetragene Schwellenpace von 4:47/km passt dazu nicht, die ist zu konservativ.", ["thresholdPaceMinPerKm"]],
    ["Deine Schwellenwerte sind zu niedrig. LTHR 182 und Schwellenpace 4:47 stammen aus dem Herbst.", ["thresholdPaceMinPerKm", "lthrRun"]],
    ["Die 4:47/km als Schwelle sind zu langsam.", ["thresholdPaceMinPerKm"]],
    ["Dein Schwellenpuls von damals wirkt für das, was du beim Laufen zeigst, zu tief.", ["lthrRun"]],
    ["Deine FTP ist veraltet, wir testen sie am Dienstag neu.", ["ftpWatts"]],
  ])
    assert.deepEqual(angezweifelteFelder(text, WERTE), soll, text);
  for (const text of [
    "Der alte Schwellenpuls war grob falsch, jetzt gelten 182.",
    "Beide Blöcke stehen, aber sie stehen zu hoch: 15 Min bei 178, bei deiner Schwelle von 182 warst du an der Schwelle.",
    "Aus der FTP leite ich alle Bänder ab, damit sie zueinander passen und nicht überlappen.",
    "Entweder war die Messung falsch, oder dein Schwellenpuls passt nicht mehr.",
    "Ist deine Schwellenpace zu konservativ?",
    "Wenn du den Test zu schnell angehst, setzt er deine Schwelle zu tief an.",
    "Im Dokument steht ein Schwellenpuls von 130 bpm, das ist falsch. Es gelten 171.",
    "Das Tempo war zu hoch für eine lockere Einheit, deine Schwellenpace liegt bei 4:47.",
    "Deine Schwelle ist nicht falsch, der Tag war es.",
    // Gerechnet, was mit einem anderen Wert herauskaeme: die gespeicherte Schwelle bleibt damit gerade richtig.
    "Mit 130 als Schwellenpuls lägen deine lockeren Läufe viel zu tief, darum bleiben 182.",
    "Mit einer Schwellenpace von 4:20 käme das lockere Tempo zu schnell heraus.",
    "Eine FTP von 240 ergäbe Bänder, die zu hoch sind.",
    // Eine andere Zahl als die gespeicherte: von ihr redet er, nicht von seinem Wert.
    "Eine FTP von 260 W ist für dich zu hoch.",
  ])
    assert.deepEqual(angezweifelteFelder(text, WERTE), [], text);
  assert.deepEqual(angezweifelteFelder("Deine FTP ist veraltet.", null), []);
});

test("Ein angezweifelter Wert sperrt die Baender, bis ein neuer Wert oder seine Bestaetigung kommt", () => {
  const s = { ...WERTE, __zweifel: { thresholdPaceMinPerKm: { wert: WERTE.thresholdPaceMinPerKm, am: "2026-12-26" }, lthrRun: { wert: 182, am: "2026-12-26" } } };
  assert.deepEqual(angezweifelteSchwellen(s).map((z) => z.feld), ["thresholdPaceMinPerKm", "lthrRun"]);
  assert.match(schwelleInKlaerung(s).lauf, /4:47\/km gilt als zweifelhaft und ist noch nicht geklärt$/);
  assert.equal(schwelleInKlaerung(s).rad, undefined, "das Rad ist nicht betroffen");
  assert.deepEqual(schwellenpulsZweifelhaft(s), { lauf: true });
  assert.deepEqual(ungeklaerteSchwellen(s), ["thresholdPaceMinPerKm", "lthrRun"]);
  assert.match(offeneSchwellenBlock(s), /4:47/);
  // Erledigt durch einen neuen Wert, oder dadurch, dass er den alten bestaetigt.
  assert.deepEqual(angezweifelteSchwellen({ ...s, thresholdPaceMinPerKm: 4.5 }).map((z) => z.feld), ["lthrRun"]);
  assert.deepEqual(angezweifelteSchwellen({ ...s, __bestaetigt: { lthrRun: 182 } }).map((z) => z.feld), ["thresholdPaceMinPerKm"]);
  assert.deepEqual(angezweifelteSchwellen({ ...WERTE, __zweifel: { toString: { wert: 1, am: "2026-12-26" } } }), []);
});

// ── GEGEN DIE LOKALE DATENBANK ───────────────────────────────────────────────

for (const zeile of lies("../.env.local").split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const R = await import("../lib/repo.ts");
const { pruefeAussagen } = await import("../lib/aussagenPruefung.ts");
const { merkeSchwellenZweifel } = await import("../lib/schwellenZweifel.ts");
const { ladeZiellage } = await import("../lib/ziellageLaden.ts");
const { schwellenFuer } = await import("../lib/uhr/abbildung.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

async function mitKonto(felder, tue) {
  const [u] = await db.insert(S.users).values({ email: `aussage-${randomUUID()}@example.invalid`, name: "Aussage" }).returning({ id: S.users.id });
  try {
    await db.insert(S.athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", ...felder });
    await tue(u.id);
  } finally {
    await db.delete(S.users).where(eq(S.users.id, u.id));
  }
}

test("pruefeAussagen liest Ziel, Test, Wettkampf, Gewicht und Urheber aus der Datenbank", async () => {
  const heute = todayIsoZurich();
  const testTag = shiftIsoDate(heute, -14);
  const s = { thresholdPaceMinPerKm: 4.21, testVerlauf: [{ datum: testTag, feld: "thresholdPaceMinPerKm", wert: 4.21, protokoll: "20min_lauf", faktor: 0.95 }] };
  await mitKonto({ goal: "10 km unter 35 Minuten, 5 kg zunehmen", birthYear: 2005, performanceSettings: s }, async (id) => {
    await R.addRace(id, { ...DORFLAUF, date: shiftIsoDate(heute, 9) });
    const z = await ladeZiellage(id);
    assert.deepEqual([z.sperrfenster?.tage, z.leiter.ziel.zeitSek, z.rennen[0].zielSek], [9, 2100, 1800]);
    const arten = async (text, frage, werkzeuge = null) => ((await pruefeAussagen(id, text, frage, werkzeuge)) ?? []).map((x) => x.art);
    assert.deepEqual(await arten("Das Ziel von 30:00 ist in 9 Tagen nicht erreichbar.", ""), ["ziel"]);
    assert.deepEqual(await arten("Dein Gewicht sinkt weiter, stark!", "Heute 71.3 kg", []), ["gewicht"]);
    assert.deepEqual(await arten("Die Pause bis Ende Januar hast du selbst so festgelegt.", "ok", []), ["urheber"]);
    await R.addCoachMessage(id, "user", "Bis Ende Januar mache ich Pause vom Tempo");
    assert.deepEqual(await arten("Die Pause bis Ende Januar hast du selbst so festgelegt.", "ok", []), []);
    // Wer sein Ziel gerade speichert, soll den Abstand hoeren; in einer Nachricht von sich aus nicht.
    assert.deepEqual(await arten("Die 35:00 sind dieses Jahr zu ambitioniert.", "ok", [{ name: "update_athlete_settings", text: "gespeichert" }]), []);
    assert.deepEqual(await arten("Die 35:00 sind dieses Jahr zu ambitioniert.", ""), ["ziel"]);
  });
  // Ist das Rennen von heute gelaufen, steht es nicht mehr bevor: der Abstand zum Ziel ist dann kein Abwerten (R-155).
  await mitKonto({ goal: "10 km unter 35 Minuten", birthYear: 2005, performanceSettings: s }, async (id) => {
    await R.addRace(id, { ...DORFLAUF, date: heute });
    const arten = async () => ((await pruefeAussagen(id, "Das Ziel von 30:00 war heute nicht erreichbar.", "")) ?? []).map((x) => x.art);
    assert.deepEqual([(await ladeZiellage(id)).sperrfenster?.tage, await arten()], [0, ["ziel"]]);
    await db.insert(S.activities).values({ userId: id, source: "Garmin", type: "running", title: "Laufen", date: heute, distanceKm: 7.6, durationMin: 31, externalId: `z-${id}` });
    const z = await ladeZiellage(id);
    assert.deepEqual([z.sperrfenster, z.rennen, await arten()], [null, [], []]);
  });
  // Ohne Wettkampf in der Naehe: von sich aus nie, in einer Antwort (Werkzeugliste, auch leer) schon.
  await mitKonto({ goal: "10 km unter 35 Minuten", birthYear: 2005, performanceSettings: s }, async (id) => {
    const arten = async (frage, werkzeuge) => ((await pruefeAussagen(id, "Die 35:00 sind dieses Jahr zu ambitioniert.", frage, werkzeuge)) ?? []).map((x) => x.art);
    assert.deepEqual(await arten("", null), ["ziel"]);
    assert.deepEqual(await arten("Wie war mein Lauf?", []), []);
  });
});

test("Der Zweifel steht nach der Antwort in der Datenbank, einmal, und wirkt auf Baender und Uhr", async () => {
  await mitKonto({ performanceSettings: { ...WERTE } }, async (id) => {
    await merkeSchwellenZweifel(id, "Guter Lauf heute, morgen ist Ruhetag.");
    assert.equal((await R.getAthleteProfile(id)).performanceSettings.__zweifel, undefined);
    await merkeSchwellenZweifel(id, "Deine eingetragene Schwellenpace von 4:47/km ist zu konservativ, und dein Schwellenpuls von 182 ist zu tief.");
    const s = (await R.getAthleteProfile(id)).performanceSettings;
    assert.deepEqual(Object.keys(s.__zweifel).sort(), ["lthrRun", "thresholdPaceMinPerKm"]);
    assert.equal(s.ftpWatts, 203, "die Werte selbst bleiben");
    // Auf der Uhr entsteht aus dem zweifelhaften Laufpuls kein Band, auch nicht ueber den Radwert.
    assert.equal(schwellenFuer("running", { ...s, ohnePuls: schwellenpulsZweifelhaft(s) }).lthr, undefined);
    assert.equal(schwellenFuer("cycling", { ...s, ohnePuls: schwellenpulsZweifelhaft(s) }).lthr, 171);
    assert.equal(schwellenFuer("cycling", { lthrRun: 182, ohnePuls: { lauf: true } }).lthr, undefined, "und nicht als Ersatz");
    assert.equal(schwellenFuer("running", { lthrRide: 171 }).lthr, 171, "sonst gilt die Ersatzregel wie bisher");
    assert.match(lies("../lib/uhr/struktur.ts"), /ohnePuls: schwellenpulsZweifelhaft\(roh\)/);
    // Er hat ihn bestaetigt: derselbe Satz zweifelt ihn nicht nochmals an.
    await R.aendereLeistungsschwellen(id, (alt) => ({ ...alt, __zweifel: undefined, __bestaetigt: { thresholdPaceMinPerKm: alt.thresholdPaceMinPerKm } }));
    await merkeSchwellenZweifel(id, "Deine Schwellenpace von 4:47/km ist zu konservativ.");
    assert.equal((await R.getAthleteProfile(id)).performanceSettings.__zweifel, undefined);
    // Sagt der Coach es eine Woche spaeter wieder, bleibt der Tag des ersten Zweifels stehen.
    await R.aendereLeistungsschwellen(id, (alt) => ({ ...alt, __zweifel: { lthrRun: { wert: 182, am: "2026-12-01" } } }));
    await merkeSchwellenZweifel(id, "Dein Schwellenpuls von 182 ist zu tief, und deine FTP von 203 W ist zu niedrig.");
    const z = (await R.getAthleteProfile(id)).performanceSettings.__zweifel;
    assert.deepEqual([z.lthrRun.am, Object.keys(z).sort()], ["2026-12-01", ["ftpWatts", "lthrRun"]]);
  });
});

// ── VERDRAHTUNG ──────────────────────────────────────────────────────────────

test("Verdrahtung: jede Antwort und jede Nachricht von sich aus geht durch die Pruefung und die Zweifel-Marke", () => {
  const p = lies("../lib/aussagenPruefung.ts");
  for (const [was, name] of [["Ziel", "pruefeZielurteile"], ["Gewicht", "pruefeGewichtAussagen"], ["Urheber", "pruefeUrheberAussagen"]]) assert.match(p, new RegExp(`still\\("${was}", ${name}\\(text, athletenText`));
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts", "../lib/proaktivRunde.ts"]) assert.match(lies(datei), /await merkeSchwellenZweifel\(/, datei);
  const coach = lies("../lib/coach.ts");
  assert.equal(coach.match(/gewichtsZeile\(healthDays, koerperAus, gewichtsziel\)/g)?.length, 2, "die Richtung steht neben dem Gewicht, im Chat und in der Planung");
});
