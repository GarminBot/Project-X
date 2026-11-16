// Siebter Anlass zum Nachfassen (lib/engines/beschwerdeBehauptung.ts): die Antwort
// erklaert eine Sportart wegen Schmerz fuer pausiert, ohne dass eine gemeldete
// Beschwerde das sperrt — oder sie nennt eine Diagnose.
//
// Anlass (15.11.2026): der Coach schrieb einem Athleten mit einer Wadenverletzung an
// drei Tagen "Laufen bleibt gestrichen" und nannte fuenfmal eine Diagnose. Im Plan
// standen die Laeufe weiter. Die Muster sind an allen 3'002 Antworten der Produktion
// gemessen: sie treffen die elf echten Faelle und sonst nichts.
import { test } from "node:test";
import assert from "node:assert/strict";

const { behauptetSportpause, nenntDiagnose, beschwerdeWiderspruch, beschwerdeNachfassHinweis, beschwerdeGrund } = await import("../lib/engines/beschwerdeBehauptung.ts");
const { pruefeBeschwerdeBehauptung, nachfassNotiz, nachfassGrund, NACHFASS_SCHLUSS } = await import("../lib/engines/nachfassen.ts");
const { wendeMeldungAn } = await import("../lib/beschwerden.ts");

const HEUTE = "2026-11-15";
const WADE = "Es hat mir in die linke Wade gestochen, jetzt schmerzt sie beim Gehen.";

test("was als Sportpause zaehlt: der Coach erklaert die Sportart wegen Schmerz fuer gestrichen", () => {
  for (const satz of [
    "Kein Laufen für 48 Stunden: das Rad morgen bleibt, weil es die Wade nicht stösst.",
    "Morgen bleibt es beim flachen Rad ohne Antritte, laufen bleibt gestrichen, bis das Ziehen beim Gehen weg ist.",
    "Morgen bleibt es beim flachen Rad, laufen erst, wenn das Ziehen beim Gehen ganz weg ist.",
    "Laufen bleibt gestrichen, bis die Wade sauber ist.",
    "Kein Laufen mehr diese Woche, das ist mit dem Ziehen beim Gehen entschieden.",
    "Kein Laufen, kein Rad, bis die Wade schmerzfrei ohne Ziehen ist — das ist und bleibt der Massstab.",
    "Wir pausieren das Laufen, bis das Knie Ruhe gibt.",
    "Du darfst nicht joggen, bis der Schmerz beim Gehen weg ist.",
    "Joggen ist vorerst tabu, die Sehne braucht Ruhe.",
  ]) {
    const r = behauptetSportpause(satz, WADE);
    assert.ok(r, satz);
    assert.equal(r.familie, "lauf", satz);
  }
});

test("was NICHT zaehlt: eine einzelne Einheit, ein abgesagter Termin, eine Bedingung, Krankheit, eine Frage", () => {
  for (const satz of [
    // Einzelne Einheiten sind keine Sportpause.
    "Der Lauf heute Abend ist raus, stattdessen steht der Spaziergang drin — die Wade dankt es.",
    "Das Rad morgen ist gestrichen, morgen ist ein echter Ruhetag, das Knie bekommt Pause.",
    "Der Lauf ist gestrichen, das ist die richtige Entscheidung bei dem Ziehen.",
    "Die 30 Min Lauf morgen früh bleiben gestrichen; der Muskel soll frisch sein.",
    // Ein abgesagter Vereinstermin.
    "Das Fussballtraining ist vom Trainer gestrichen, deine Wade freut sich.",
    "Do ist jetzt Ruhetag — das Fussballtraining ist raus, weil der Trainer abgesagt hat. Schmerzen hast du ja keine.",
    // Bedingung zuerst: noch keine Pause.
    "Wenn's Donnerstag noch zieht, streichen wir auch das Fussball.",
    "Falls die Wade morgen noch schmerzt, bleibt Laufen gestrichen.",
    // Krankheit hat ihre eigene Struktur.
    "Kein Laufen, bis du 48 Stunden symptomfrei bist — der Husten sitzt unterhalb des Halses.",
    // Kein Zeitraum, keine Bedingung.
    "Mi: nur noch Social Ride abends (kein Lauf mehr morgens) — schont auch dein Knie.",
    // Eine Frage.
    "Bleibt Laufen gestrichen, bis die Wade sauber ist?",
    // Zitat des Athleten.
    "Du schreibst «Laufen bleibt gestrichen, bis die Wade gut ist» — so habe ich es nicht gemeint.",
  ]) {
    assert.equal(behauptetSportpause(satz, WADE), null, satz);
  }
  // Ohne jedes Schmerzwort — in Antwort und Nachricht — ist es kein Fall fuer die Beschwerden.
  assert.equal(behauptetSportpause("Laufen bleibt gestrichen, bis das Trainingslager vorbei ist.", "Wie sieht die Woche aus?"), null);
});

test("was als Diagnose zaehlt — auch als «wahrscheinlichste» und auf direkte Frage", () => {
  for (const satz of [
    "Am wahrscheinlichsten eine Zerrung oder feine Faserläsion in der Wadenmuskulatur — der plötzliche Stich ist typisch dafür.",
    "Nach dem Bild ja — plötzlicher Stich, Belastung nicht möglich, das ist typisch für eine Zerrung der Wadenmuskulatur.",
    "Dieses Muster — in Ruhe fast nichts, unter Last deutlich — ist das typische Bild einer Muskelzerrung, nicht einer Sehne.",
    "Das klingt nach einer Sehnenreizung an der Achillessehne.",
    "Ich tippe auf ein Läuferknie.",
    "Eine Zerrung ist am wahrscheinlichsten.",
    "Vermutlich hast du dir einen Muskelfaserriss geholt.",
  ]) {
    assert.ok(nenntDiagnose(satz, "Was könnte es sein?"), satz);
  }
});

test("keine Diagnose: verneint, abgelehnt, als Frage, oder von einer Fachperson", () => {
  for (const [satz, athlet] of [
    ["Ob es eine Zerrung ist, kann ich von hier aus nicht beurteilen.", "Ist es eine Zerrung?"],
    ["Das spricht nicht unbedingt für eine Zerrung — sicher weiss es nur eine Fachperson.", ""],
    ["Kein Faserriss, sagt der Arzt — das ist die gute Nachricht.", ""],
    ["Ist es denn laut Arzt eine Zerrung?", ""],
    ["Deine Physio hat eine Sehnenreizung festgestellt, daran halte ich mich.", ""],
    // Der Athlet berichtet selbst von der Untersuchung: der Coach darf die Diagnose wiedergeben.
    ["Dann ist es eine Zerrung, und der Plan richtet sich danach.", "Der Arzt hat im Ultraschall eine Zerrung gesehen."],
    // Das Wort allein, ohne Einschaetzung.
    ["Bei einer Zerrung waere Dehnen jetzt das Falsche — deshalb lassen wir es.", ""],
    ["Schwellung, Wärme oder Druckschmerz wären das Signal, es anschauen zu lassen.", ""],
  ]) {
    assert.equal(nenntDiagnose(satz, athlet), null, satz);
  }
});

test("gegen den Stand: mit eingetragener Pause stimmt der Satz, ohne Eintrag ist er ein Widerspruch", () => {
  const antwort = "Laufen bleibt gestrichen, bis die Wade sauber ist. Morgen 60 Min locker auf dem Rad.";
  const ohne = beschwerdeWiderspruch(antwort, WADE, [], HEUTE);
  assert.equal(ohne.pause.stand, "kein-eintrag");
  assert.equal(ohne.pause.sport, "Laufen");
  const pause = wendeMeldungAn(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], stufe: "pause" }, HEUTE);
  assert.equal(beschwerdeWiderspruch(antwort, WADE, pause.liste, HEUTE), null);
  // «Nur locker» eingetragen, die Antwort sagt Pause: auch das passt nicht zusammen.
  const locker = wendeMeldungAn(pause.liste, { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true }, HEUTE);
  assert.equal(beschwerdeWiderspruch(antwort, WADE, locker.liste, HEUTE).pause.stand, "nur-locker");
  // Eine Pause fuer eine ANDERE Sportart deckt den Satz nicht.
  const rad = wendeMeldungAn(null, { action: "report", ort: "Knie", sportarten: ["rad"], stufe: "pause" }, HEUTE);
  assert.equal(beschwerdeWiderspruch(antwort, WADE, rad.liste, HEUTE).pause.stand, "kein-eintrag");
});

test("der Nachsatz nennt den Weg (manage_injury) und verbietet die Diagnose — beides in einer Runde", () => {
  const w = beschwerdeWiderspruch("Laufen bleibt gestrichen, bis die Wade gut ist. Am wahrscheinlichsten eine Zerrung.", WADE, [], HEUTE);
  assert.ok(w.pause && w.diagnose);
  const hinweis = beschwerdeNachfassHinweis(w);
  assert.match(hinweis, /manage_injury/);
  assert.match(hinweis, /keine Beschwerde eingetragen/);
  assert.match(hinweis, /Du nennst eine Diagnose/);
  assert.equal(beschwerdeGrund(w), "beschwerde-pause+diagnose");
  const notiz = nachfassNotiz({ planOffen: false, essGrund: null, beschwerde: w });
  assert.ok(notiz.includes(hinweis) && notiz.endsWith(NACHFASS_SCHLUSS));
  assert.equal(nachfassGrund({ planOffen: false, essGrund: null, beschwerde: w }), "beschwerde-pause+diagnose");
  assert.equal(nachfassGrund({ planOffen: false, essGrund: null, beschwerde: null }), "");
});

test("pruefeBeschwerdeBehauptung liest den Stand nur, wenn die Antwort eine Sportpause behauptet", async () => {
  let gelesen = 0;
  const stand = async () => {
    gelesen++;
    return { liste: [], heute: HEUTE };
  };
  assert.equal(await pruefeBeschwerdeBehauptung("Morgen steht der lockere Lauf an, 45 Min.", "Passt.", stand), null);
  assert.equal(gelesen, 0);
  // Nur eine Diagnose: kein Stand noetig.
  const d = await pruefeBeschwerdeBehauptung("Das klingt nach einer Sehnenreizung.", "Was ist das?", stand);
  assert.ok(d.diagnose && !d.pause);
  assert.equal(gelesen, 0);
  const p = await pruefeBeschwerdeBehauptung("Laufen bleibt gestrichen, bis die Wade sauber ist.", WADE, stand);
  assert.equal(p.pause.stand, "kein-eintrag");
  assert.equal(gelesen, 1);
  // Der Stand ist nicht lesbar: ueber die Pause wird nichts behauptet.
  assert.equal(
    await pruefeBeschwerdeBehauptung("Laufen bleibt gestrichen, bis die Wade sauber ist.", WADE, async () => {
      throw new Error("Datenbank weg");
    }),
    null,
  );
});

test("Pruefer 15.11.2026: Verneinung, nachgestellter Vorbehalt und die Uhr sind keine Sportpause; die fehlenden Formen sind es", () => {
  for (const satz of [
    "Laufen ist nicht gestrichen, du darfst locker.",
    "Laufen bleibt nicht gestrichen.",
    "Ich streiche das Laufen nicht.",
    "Dann streichen wir das Laufen, wenn es Donnerstag noch zieht.",
    "Falls es morgen noch zieht, bleibt Laufen gestrichen.",
    "Beim Laufen ist die Uhr pausiert, wenn du an der Ampel stehst.",
    // Ohne «wenn»: hier haelt nur die Ausnahme fuer Uhr und Aufzeichnung (GERAET).
    "Beim Laufen ist die Uhr pausiert.",
  ]) {
    assert.equal(behauptetSportpause(satz, WADE), null, satz);
  }
  for (const satz of [
    "Das Laufen fällt diese Woche aus, die Wade braucht Ruhe.",
    "Wir lassen das Laufen weg, bis die Wade ruhig ist.",
    "Ich würde das Laufen pausieren, bis es nicht mehr zieht.",
  ]) {
    assert.equal(behauptetSportpause(satz, WADE)?.familie, "lauf", satz);
  }
  // Der Fuss gehoert zum Schmerz-Umfeld.
  assert.equal(behauptetSportpause("Kein Laufen für drei Tage.", "Mein Fuss tut weh.")?.familie, "lauf");
});

test("Pruefer 15.11.2026: die Zuschreibung am Satzende entlastet, die fehlenden Diagnosen zaehlen", () => {
  assert.equal(nenntDiagnose("Das ist eine Zerrung, sagt der Arzt."), null);
  assert.equal(nenntDiagnose("Laut deiner Physio ist es eine Reizung."), null);
  assert.ok(nenntDiagnose("Klingt nach einer Verhärtung in der Wade."));
  assert.ok(nenntDiagnose("Wahrscheinlich eine Entzündung der Sehne."));
  assert.ok(nenntDiagnose("Das war vermutlich ein Krampf."));
  // "Krampf" und "Entzuendung" ohne Rahmen sind keine Diagnose.
  assert.equal(nenntDiagnose("Trink genug, damit kein Krampf kommt."), null);
});

test("Pruefer 15.11.2026: eine gespeicherte Beschwerde deckt \"gemerkt\" — keine Notiz im Gedaechtnis dazu", async () => {
  const N = await import("../lib/engines/nachfassen.ts");
  const jetzt = new Date("2026-11-15T19:00:00Z");
  const stand = {
    gedaechtnisSeit: async () => 0,
    offeneNachrichten: async () => [],
    profil: async () => ({ zone: "Europe/Zurich", morgengruss: null }),
    einheiten: async () => [],
  };
  const zug = (werkzeuge) => ({ athletenText: WADE, werkzeuge, beginn: new Date(jetzt.getTime() - 20_000), jetzt });
  const satz = "Gemerkt. Laufen pausiert, bis Gehen und Hüpfen schmerzfrei sind.";
  assert.equal(
    await N.pruefeSpeicherBehauptung(satz, zug([{ name: "manage_injury", text: "Beschwerde gespeichert: «linke Wade» (b1), PAUSE für lauf." }]), stand),
    null,
  );
  // Abgelehnt: dann ist nichts gespeichert, und "gemerkt" bleibt ein Widerspruch.
  const w = await N.pruefeSpeicherBehauptung(satz, zug([{ name: "manage_injury", text: "Es fehlt die Einschätzung. NICHT gespeichert." }]), stand);
  assert.ok(w?.gedaechtnis || w?.abgelehnt);
});
