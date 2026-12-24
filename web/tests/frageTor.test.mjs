// Das Frage-Tor (R-141 und R-151, Auftrag «Gespraech und Glaubwuerdigkeit», 24.12.2026): welche Frage
// der Coach jetzt nicht stellt. Rein, ohne Datenbank; der Weg durch alle Schreiber steht in
// tests/gespraechsStand.test.mjs.
//
//   F-08  Thema vor zwei Stunden im Chat geklaert -> die automatische Nachfrage dazu entfaellt
//   F-22  Zustandsfrage zwei Tage unbeantwortet -> ruht bis zum naechsten Ausloeser
import { test } from "node:test";
import assert from "node:assert/strict";

const { beschwerdeGesperrt, empfindenGesperrt, fragtNichts, genannteAnstrengung, gesperrteFragen, gesperrteThemen, krankheitGesperrt, ohneGesperrte } =
  await import("../lib/engines/frageTor.ts");

/** Tag im Dezember 2026 und Zuercher Uhrzeit. */
const um = (tag, uhr) => new Date(`2026-12-${String(tag).padStart(2, "0")}T${uhr}:00+01:00`);
const er = (tag, uhr, content) => ({ role: "user", content, createdAt: um(tag, uhr) });
const coach = (tag, uhr, content) => ({ role: "assistant", content, createdAt: um(tag, uhr) });

const LAUF = "11111111-1111-4111-8111-111111111111";
const ZWEITER = "22222222-2222-4222-8222-222222222222";
const einheit = (tag, uhr, mehr = {}) => {
  const date = `2026-12-${String(tag).padStart(2, "0")}`;
  return { id: LAUF, type: "Laufen", title: "Lockerer Lauf", date, startedAt: `${date}T${uhr}:00`, durationMin: 45, ...mehr };
};
const wade = (teil = {}) => ({ id: "b1", art: "schmerz", ort: "linke Wade", sportarten: ["lauf"], stufe: "beobachten", seit: "2026-12-01", verlauf: [], ...teil });
const stand = (zeilen, einheiten = [], beschwerden = [wade()]) => ({ zeilen, einheiten, beschwerden, zone: "Europe/Zurich" });
const gruende = (text, s, jetzt, opt) => gesperrteFragen(text, s, jetzt, opt).map((g) => g.grund);

const WADE = "Wie geht es der Wade?";
const EMPFINDEN = "Wie hat es sich angefühlt?";
const HUSTEN = "Hast du noch Husten?";

// ── Schon besprochen ───────────────────────────────────────────────────────

test("F-08: vor zwei Stunden im Chat geklaert, die Nachfrage dazu entfaellt", () => {
  const s = stand([er(10, "14:00", "Die Wade ist wieder gut, auf der Treppe schmerzt nichts."), coach(10, "14:01", "Schön, dann bleibt der Lauf morgen stehen.")]);
  assert.deepEqual(gruende(WADE, s, um(10, "16:00")), ["besprochen"]);
  assert.equal(ohneGesperrte(WADE, s, um(10, "16:00")).text, "", "eine Nachricht, die nur das fragt, geht gar nicht raus");
  const mitInhalt = "Stark gelaufen, dein Puls blieb bis zum Schluss ruhig. Wie geht es der Wade?";
  assert.equal(ohneGesperrte(mitInhalt, s, um(10, "16:00")).text, "Stark gelaufen, dein Puls blieb bis zum Schluss ruhig.");
  // Nach sechs Stunden ist es ein neues Gespraech.
  assert.deepEqual(gruende(WADE, s, um(10, "20:01")), []);
});

test("besprochen heisst: ueber diese Stelle, von ihm, und nicht nur dem Namen nach", () => {
  const nach = (zeile) => gruende(WADE, stand([zeile]), um(10, "16:00"));
  assert.deepEqual(nach(er(10, "14:00", "Ich spüre die Wade nicht mehr.")), ["besprochen"], "auch ohne das Wort Schmerz");
  assert.deepEqual(nach(er(10, "14:00", "Die Schulter zwickt etwas.")), [], "eine andere Stelle");
  // Je Stelle ein Satz: steht «Schulter» daneben, gilt «Wade» schon deshalb nicht als Bein.
  assert.deepEqual(nach(er(10, "14:00", "Heute Waden-Heben 3x15 im Gym.")), [], "der Name einer Übung");
  assert.deepEqual(nach(er(10, "14:00", "Waden-Training mit dem Band gemacht.")), [], "auch als Training");
  assert.deepEqual(nach(coach(10, "14:00", "Die Wade hat dich gestern nicht gebremst.")), [], "der Coach selbst zählt nicht");
});

// ── Einmal am Tag ──────────────────────────────────────────────────────────

test("dieselbe Zustandsfrage hoechstens einmal am Tag, gleich welcher Schreiber sie stellt", () => {
  const s = stand([coach(10, "07:00", "Guten Morgen. Heute stehen 45 Min locker an. Was macht die Wade?")]);
  assert.deepEqual(gruende("Und spürst du die Wade noch?", s, um(10, "19:00")), ["heute"]);
  assert.deepEqual(gruende("Und spürst du die Wade noch?", s, um(11, "07:00")), [], "am nächsten Tag darf er noch einmal fragen");
  assert.deepEqual(gruende("Wie geht es der Schulter?", s, um(10, "19:00")), [], "eine andere Stelle ist eine andere Frage");
});

test("beantwortet gilt drei Tage, ausser die Stelle wurde wieder belastet, und am Morgen danach", () => {
  const verlauf = [coach(10, "07:00", WADE), er(10, "07:10", "Alles gut")];
  assert.deepEqual(gruende(WADE, stand(verlauf), um(11, "09:00")), ["beantwortet"]);
  assert.deepEqual(gruende(WADE, stand(verlauf), um(13, "07:09")), ["beantwortet"]);
  assert.deepEqual(gruende(WADE, stand(verlauf), um(13, "07:10")), [], "drei Tage später");
  // Gelaufen nach der Antwort: eine neue Frage, auch am selben Tag.
  assert.deepEqual(gruende(WADE, stand(verlauf, [einheit(10, "18:00")]), um(10, "19:00")), []);
  // Rad belastet die Wade nicht, die nur im Laufen gemeldet ist.
  assert.deepEqual(gruende(WADE, stand(verlauf, [einheit(10, "18:00", { type: "Rad", title: "Grundlage Rad" })]), um(10, "19:00")), ["heute"]);
  // Beantwortet nach dem Lauf: am selben Abend nicht mehr, am Morgen danach schon.
  const abends = stand([coach(10, "19:00", WADE), er(10, "19:10", "Alles gut")], [einheit(10, "18:00")]);
  assert.deepEqual(gruende(WADE, abends, um(10, "22:00")), ["besprochen"]);
  assert.deepEqual(gruende(WADE, abends, um(11, "07:00")), []);
  // Und einmal beantwortet am Morgen danach, ist es wieder gut.
  const morgens = stand([...abends.zeilen, coach(11, "07:00", WADE), er(11, "07:05", "Nein, nichts")], abends.einheiten);
  assert.deepEqual(gruende(WADE, morgens, um(12, "09:00")), ["beantwortet"]);
});

// ── F-22 ───────────────────────────────────────────────────────────────────

test("eine Quittung ist keine Antwort: am naechsten Tag darf er noch einmal fragen", () => {
  for (const danke of ["Danke dir 👍", "Ok", "Mach ich"])
    assert.deepEqual(gruende(WADE, stand([coach(10, "07:00", WADE), er(10, "07:05", danke)]), um(11, "09:00")), [], danke);
  assert.deepEqual(gruende(WADE, stand([coach(10, "07:00", WADE), er(10, "07:05", "Alles gut")]), um(11, "09:00")), ["beantwortet"], "Gegenprobe");
});

test("F-22: zwei Tage ohne Antwort, die Frage ruht bis zum naechsten Ausloeser", () => {
  const verlauf = [coach(8, "07:00", WADE), er(8, "12:00", "Kannst du mir den Samstag freihalten?"), coach(9, "07:00", "Und die Wade, spürst du sie?")];
  assert.deepEqual(gruende(WADE, stand(verlauf), um(10, "06:59")), [], "noch keine zwei Tage");
  for (const [tag, uhr] of [[10, "07:00"], [11, "19:00"], [16, "07:00"]]) assert.deepEqual(gruende(WADE, stand(verlauf), um(tag, uhr)), ["ruht"], `${tag}. ${uhr}`);

  // Ausloeser 1: die erste Belastung der Stelle, seit die Frage ruht. Einmal, nicht nach jedem Lauf.
  const gelaufen = [einheit(12, "18:00")];
  assert.deepEqual(gruende(WADE, stand(verlauf, gelaufen), um(12, "19:00")), []);
  assert.deepEqual(gruende(WADE, stand([...verlauf, coach(12, "19:00", WADE)], [...gelaufen, einheit(14, "18:00", { id: ZWEITER })]), um(14, "19:00")), ["ruht"]);
  assert.deepEqual(gruende(WADE, stand(verlauf, [einheit(9, "18:00")]), um(12, "19:00")), ["ruht"], "der Lauf war, bevor sie ruhte");

  // Ausloeser 2: er spricht davon. Danach zaehlt seine Antwort, und die alte Frage ist erledigt.
  const gesagt = stand([...verlauf, er(12, "09:00", "Die Wade ist ruhig.")]);
  assert.deepEqual(gruende(WADE, gesagt, um(12, "10:00")), ["besprochen"]);
  assert.deepEqual(gruende(WADE, gesagt, um(15, "10:00")), []);
});

test("Krankheit und Warnzeichen ruhen nie, bleiben aber einmal am Tag (S-14)", () => {
  const krank = stand([coach(8, "07:00", HUSTEN)]);
  assert.deepEqual(gruende(HUSTEN, krank, um(12, "07:00")), []);
  assert.equal(krankheitGesperrt(krank, um(12, "07:00")), null);
  assert.equal(krankheitGesperrt(krank, um(8, "20:00")).grund, "heute");
  const ernst = wade({ id: "b2", art: "warnzeichen", ort: "Atemnot", sportarten: [] });
  const s = stand([coach(8, "07:00", "Hattest du wieder Atemnot?")], [], [ernst]);
  assert.deepEqual(gruende("Hattest du wieder Atemnot?", s, um(12, "07:00")), []);
  assert.equal(beschwerdeGesperrt(ernst, s, um(8, "20:00")).grund, "heute");
  assert.equal(beschwerdeGesperrt(wade(), s, um(8, "20:00")), null, "nach der Wade hat niemand gefragt");
});

// ── Das Empfinden ──────────────────────────────────────────────────────────

test("nach dem Empfinden fragt je Einheit einer, und nie zweimal", () => {
  const lauf = einheit(10, "18:00");
  const gefragt = [coach(10, "18:50", `Stark. ${EMPFINDEN}\n\n[[rpe: ${LAUF}]]`)];
  assert.deepEqual(gruende(EMPFINDEN, stand([], [lauf]), um(10, "18:50"), { einheit: LAUF }), [], "das erste Mal");
  assert.deepEqual(gruende("Wie hart war es von 1 bis 10?", stand(gefragt, [lauf]), um(10, "20:00")), ["heute"]);
  assert.deepEqual(gruende(EMPFINDEN, stand([...gefragt, er(10, "19:00", "so 4")], [lauf]), um(14, "09:00"), { einheit: LAUF }), ["beantwortet"]);
  assert.deepEqual(gruende(EMPFINDEN, stand([], [einheit(10, "18:00", { rpe: 5 })]), um(10, "18:50"), { einheit: LAUF }), ["beantwortet"], "die Zahl steht schon an der Einheit");
  // Eine zweite Einheit am selben Tag ist eine neue Frage.
  const zwei = [lauf, einheit(10, "20:00", { id: ZWEITER, type: "Kraft", title: "Krafttraining" })];
  assert.deepEqual(gruende(EMPFINDEN, stand([...gefragt, er(10, "19:00", "so 4")], zwei), um(10, "20:50"), { einheit: ZWEITER }), []);
  // Was er vor dem Ende schrieb, sagt nichts darueber, wie sie war.
  assert.equal(empfindenGesperrt(LAUF, stand([er(10, "17:30", "Gestern war es streng, RPE 8.")], [lauf]), um(10, "18:50")), null);
  assert.equal(empfindenGesperrt(LAUF, stand([er(10, "18:47", "War streng heute, RPE 8.")], [lauf]), um(10, "18:50")).grund, "besprochen");
});

test("die Skala einer Kopie gehoert zur selben Einheit", () => {
  const s = { ...stand([coach(10, "18:50", `Stark gelaufen.\n\n[[rpe: ${ZWEITER}]]`)], [einheit(10, "18:00")]), gleiche: new Map([[ZWEITER, LAUF], [LAUF, LAUF]]) };
  assert.equal(empfindenGesperrt(LAUF, s, um(10, "20:00")).grund, "heute");
  assert.equal(empfindenGesperrt(LAUF, { ...s, gleiche: undefined }, um(10, "20:00")), null, "Gegenprobe: ohne die Zuordnung waere sie eine fremde");
});

test("die Zahl, die er im Chat genannt hat, gehoert zur Einheit davor", () => {
  const lauf = einheit(10, "18:00");
  const wert = (zeilen, einheiten = [lauf]) => genannteAnstrengung(LAUF, stand(zeilen, einheiten), um(10, "20:00"));
  assert.equal(wert([er(10, "18:50", "Gelaufen, RPE 4")]), 4);
  assert.equal(wert([er(10, "18:50", "War zäh heute. 7/10")]), 7);
  assert.equal(wert([er(10, "18:50", "Gelaufen, RPE 4"), er(10, "19:00", "Danke, RPE 4 war es")]), 4, "zweimal dieselbe");
  for (const [text, warum] of [
    ["RPE soll unter 6 bleiben", "eine Vorgabe"],
    ["War das RPE 6?", "eine Frage"],
    ["Morgen will ich RPE 5", "ein Vorhaben"],
    ["Die Wade ist bei 3/10", "eine Zahl zu einer Stelle"],
    ["Alles gut gelaufen", "keine Zahl"],
  ]) assert.equal(wert([er(10, "18:50", text)]), null, warum);
  assert.equal(wert([er(10, "17:00", "RPE 4")]), null, "vor dem Ende geschrieben");
  assert.equal(wert([er(10, "18:50", "RPE 4"), er(10, "19:00", "eher RPE 6")]), null, "zwei verschiedene");
  const zweite = einheit(10, "19:00", { id: ZWEITER, durationMin: 30 });
  assert.equal(wert([er(10, "19:40", "RPE 8")], [lauf, zweite]), null, "das gehoert zur naechsten");
  assert.equal(genannteAnstrengung(ZWEITER, stand([er(10, "19:40", "RPE 8")], [lauf, zweite]), um(10, "20:00")), 8);
});

// ── Im Chat ────────────────────────────────────────────────────────────────

test("im Chat faellt nur die angehaengte Frage weg, die nicht zu seiner Nachricht gehoert", () => {
  const s = stand([coach(10, "07:00", WADE), er(10, "12:30", "Zmittag: Reis mit Poulet")]);
  const antwort = "Reis mit Poulet ist eingetragen, rund 700 Kalorien. Und wie geht es der Wade?";
  const nach = (aktuell, text = antwort) => ohneGesperrte(text, s, um(10, "12:31"), { aktuell }).text;
  assert.equal(nach("Zmittag: Reis mit Poulet"), "Reis mit Poulet ist eingetragen, rund 700 Kalorien.");
  assert.equal(nach("Die Wade zieht wieder"), antwort, "er spricht davon");
  assert.equal(nach("Kann ich morgen laufen?"), antwort, "davon haengt die Antwort ab");
  for (const text of [
    "Das kommt darauf an, wie es dir heute geht. Wie geht es der Wade?",
    "Wie geht es der Wade? Danach sage ich dir, ob die Portion für morgen reicht.",
    "Wie geht es der Wade?",
  ]) assert.equal(nach("Zmittag: Reis mit Poulet", text), text, "die Antwort haengt an der Frage");
  const plauderei = "Reis mit Poulet ist eingetragen, rund 700 Kalorien. Soll ich dir für morgen etwas vorschlagen?";
  assert.equal(nach("Zmittag: Reis mit Poulet", plauderei), plauderei, "eine Frage ohne Zustand gehoert zum Gespraech");
});

test("antwortet er gerade auf die Frage, darf eine zweite dazu folgen", () => {
  const s = stand([coach(10, "07:00", WADE), er(10, "07:10", "so 2")]);
  const antwort = "Danke, 2 von 10 ist notiert, das bleibt unter Beobachtung. Spürst du die Wade beim Gehen?";
  assert.equal(ohneGesperrte(antwort, s, um(10, "07:11"), { aktuell: "so 2" }).text, antwort);
  const spaeter = stand([...s.zeilen, coach(10, "07:11", antwort), er(10, "12:30", "Zmittag: Reis")]);
  assert.notEqual(ohneGesperrte("Reis ist eingetragen, das passt gut zum Lauf heute Abend. Spürst du die Wade beim Gehen?", spaeter, um(10, "12:31"), { aktuell: "Zmittag: Reis" }).text.includes("Wade"), true);
});

// ── Geplante Nachrichten ───────────────────────────────────────────────────

test("eine geplante Nachfrage: es zaehlt, was seit dem Einplanen geschrieben wurde", () => {
  const davor = [er(10, "09:00", "Die Wade zwickt etwas"), coach(10, "09:01", "Ich frage dich heute Nachmittag noch einmal.")];
  const opt = { nurNach: um(10, "09:01") };
  assert.deepEqual(gruende(WADE, stand(davor), um(10, "14:00"), opt), [], "aus genau diesem Gespraech entstand sie");
  assert.deepEqual(gruende(WADE, stand(davor), um(10, "14:00")), ["besprochen"], "Gegenprobe: ohne die Grenze fiele sie weg");
  assert.deepEqual(gruende(WADE, stand([...davor, er(10, "13:00", "Wade ist wieder ruhig")]), um(10, "14:00"), opt), ["besprochen"]);
  // Eine Frage, die er seit Tagen nicht beantwortet, ruht auch fuer sie.
  const offen = [coach(7, "07:00", WADE), coach(8, "07:00", "Was macht die Wade?"), er(10, "09:00", "Hast du mir die Einheit verschoben?")];
  assert.deepEqual(gruende(WADE, stand(offen), um(10, "14:00"), { nurNach: um(10, "09:01") }), ["ruht"]);
});

// ── Der Wortlaut ───────────────────────────────────────────────────────────

test("herausgenommen wird die Frage, nicht der Satz darum herum", () => {
  const s = stand([coach(10, "07:00", WADE)]);
  const nach = (text) => ohneGesperrte(text, s, um(10, "19:00")).text;
  assert.equal(nach("Sauberer Lauf, Tempo und Puls haben gepasst. Wie hart war es, und was macht die Wade?"), "Sauberer Lauf, Tempo und Puls haben gepasst. Wie hart war es?");
  const klammer = "Morgen ist Ruhetag. Meld dich, falls etwas auftaucht (Schmerz in der Wade? Schwellung?), dann schauen wir den Plan an.";
  assert.equal(nach(klammer), klammer, "ein Teil einer Klammer bleibt");
  assert.equal(nach("Sauberer Lauf, Tempo und Puls haben gepasst."), "Sauberer Lauf, Tempo und Puls haben gepasst.");
});

test("ohne Frage muss niemand den Verlauf laden", () => {
  assert.equal(fragtNichts("Stark gelaufen, morgen ist Ruhetag.", false), true);
  assert.equal(fragtNichts("Was steht heute noch an?", false), false);
  assert.equal(fragtNichts("Was steht heute noch an?", true), true, "im Chat zaehlt nur eine Frage nach seinem Zustand");
  assert.equal(fragtNichts(WADE, true), false);
});

test("eine Frage ohne Zustand zaehlt nur, wenn sie fast gleich lautet", () => {
  const s = stand([coach(10, "07:00", "Wie sieht dein Tag heute aus?")]);
  assert.deepEqual(gruende("Wie sieht dein Tag heute aus?", s, um(10, "12:00")), ["heute"]);
  assert.deepEqual(gruende("Kommen die neuen Schuhe diese Woche?", s, um(10, "12:00")), []);
});

test("was das Modell darueber liest: je Thema eine Zeile mit dem Grund", () => {
  const s = stand([coach(10, "07:00", WADE), coach(10, "07:01", HUSTEN)], [einheit(10, "18:00")]);
  const zeilen = gesperrteThemen(s, um(10, "12:00"));
  assert.deepEqual(zeilen, ["der Stelle Wade (heute 07:00 schon gefragt)", "der Krankheit (heute 07:01 schon gefragt)"]);
  assert.deepEqual(gesperrteThemen(s, um(10, "12:00"), { aktuell: "Die Wade zieht" }), ["der Krankheit (heute 07:01 schon gefragt)"]);
  assert.deepEqual(gesperrteThemen(stand([]), um(10, "12:00")), []);
});
