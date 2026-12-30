// R-146 (Auftrag «Gespraech und Glaubwuerdigkeit», Paket 6, 23.12.2026): ein Zustandswert wird nur
// geschrieben, wenn der Athlet ihn fuer genau dieses Feld genannt hat.
//
// Zwei Richtungen, beide gleich wichtig: ein erfundener Wert muss durchfallen, und ein genannter
// muss durchkommen — sonst fragt der Coach nach etwas, das der Athlet gerade gesagt hat.
import test from "node:test";
import assert from "node:assert/strict";

const { belegAus, istBelegt, testBelegt, nannteWert } = await import("../lib/wertBeleg.ts");

const sagt = (aktuell, verlauf = [], anhang = false) => ({ aktuell, verlauf, anhang });
const coach = (content) => ({ role: "assistant", content });
const er = (content) => ({ role: "user", content });

/** Tabelle: [Feld, Wert, Text, Verlauf?]. */
function alle(faelle, erwartet) {
  const falsch = faelle.filter(([feld, wert, text, verlauf]) => istBelegt(feld, wert, sagt(text, verlauf)) !== erwartet);
  assert.deepEqual(
    falsch.map(([f, w, t]) => `${f} ${w}: «${t}»`),
    [],
    erwartet ? "genannt, aber abgelehnt" : "nicht genannt, aber angenommen",
  );
}

test("ohne Zahl wird nichts belegt: Worte sind keine Zahl", () => {
  alle(
    [
      ["schmerz", 3, "Die Hüfte zieht noch ein wenig beim Laufen, aber nicht schlimm"],
      ["schmerz", 2, "leichtes Ziehen in der linken Wade"],
      ["rpe", 5, "War ganz okay, ging so"],
      ["rpe", 8, "Puh, das war richtig hart heute"],
      ["rpe", 3, "locker, alles easy"],
      ["stress", 7, "Viel Druck im Geschäft gerade, schlecht geschlafen deswegen"],
      ["muedigkeit", 4, "bin recht müde heute"],
      ["motivation", 5, "voll motiviert!"],
      ["schlaf", 6, "hab nicht so gut geschlafen"],
      ["gewicht", 72, "hab etwas zugenommen glaub ich"],
      ["schmerz", 3, "Ist es normal, dass die Hüfte nach so einem langen Lauf zieht?"],
    ],
    false,
  );
});

test("eine Zahl mit fremder Bedeutung belegt nichts", () => {
  alle(
    [
      ["schmerz", 3, "nach 3 km hat die Hüfte angefangen zu ziehen"],
      ["schmerz", 5, "die letzten 5 Minuten hat das Knie gezwickt"],
      ["schmerz", 2, "seit 2 Tagen zieht die Wade"],
      ["schmerz", 3, "seit dem 3. Dezember zieht die Wade"],
      ["schmerz", 3, "seit 3.11. zieht die Wade"],
      ["schmerz", 11, "seit dem 3.11. zieht die Wade"],
      ["schmerz", 3, "3.11.2026: Wade zieht"],
      ["schmerz", 3, "in der 3. Runde kam das Ziehen"],
      ["schmerz", 5, "in Runde 5 fing das Knie an"],
      ["rpe", 8, "Schlaf war 8/10, Training gut"],
      ["rpe", 6, "bin um 6:30 los, war gut"],
      ["rpe", 10, "10 km in 52 Minuten, gutes Gefühl"],
      ["rpe", 4, "4x4 Minuten geschafft, war gut"],
      ["rpe", 5, "hab 5 Sätze gemacht"],
      ["rpe", 2, "in Zone 2 geblieben, sehr angenehm"],
      ["schmerz", 4, "RPE 4, die Hüfte zieht ein bisschen"],
      ["schmerz", 4, "Hüfte zog ein bisschen, RPE war 4"],
      ["rpe", 3, "Hüfte 3/10, sonst gut"],
      ["stress", 7, "RPE 7 heute, dazu viel Stress im Büro"],
      ["ruhepuls", 52, "52 Minuten gelaufen"],
      ["hrv", 60, "60 Minuten auf dem Rad"],
      ["gewicht", 80, "80 Kniebeugen gemacht"],
      ["schlaf", 9, "von 23 bis 6 Uhr geschlafen"],
      ["muskelkater", 3, "Müdigkeit 3, Muskelkater weiss ich noch nicht"],
    ],
    false,
  );
});

test("eine genannte Zahl kommt durch, in jeder üblichen Schreibweise", () => {
  alle(
    [
      ["rpe", 7, "7"],
      ["rpe", 7, "RPE 7"],
      ["rpe", 4, "rpe4:10"],
      ["rpe", 4, "Rpe 4/10, alles gut"],
      ["rpe", 6, "Rpe 6-7"],
      ["rpe", 7, "Rpe 6-7"],
      ["rpe", 6, "war eine 6"],
      ["rpe", 7, "würde sagen sieben von zehn"],
      ["rpe", 7, "Sieben"],
      ["rpe", 8, "Anstrengung war eine 8. Danach noch Sauna"],
      ["rpe", 5, "RPE würd ich sagen 5/10"],
      ["rpe", 6, "6.5 ungefähr"],
      ["rpe", 7, "isch e sibni gsi"],
      ["rpe", 6, "Training 6/10, Schlaf 8/10"],
      ["rpe", 6, "4 bei der Hüfte, 6 RPE"],
      ["schmerz", 4, "4 bei der Hüfte, 6 RPE"],
      ["schmerz", 3, "Hüfte beim Laufen 3/10, im Alltag 1"],
      ["schmerz", 1, "Hüfte beim Laufen 3/10, im Alltag 1"],
      ["schmerz", 2, "Schmerz bei Belastung 2, RPE 6"],
      ["schmerz", 3, "eine 3 beim Laufen"],
      ["schmerz", 4, "So drei bis vier"],
      ["schmerz", 0, "kein Schmerz mehr"],
      ["schmerz", 0, "bin schmerzfrei gelaufen"],
      ["schmerz", 0, "tut gar nicht mehr weh"],
      ["schmerz", 0, "hab nichts mehr gespürt"],
      ["schmerz", 3, "RPE und Schmerz beide 3"],
      ["rpe", 3, "RPE und Schmerz beide 3"],
      ["stress", 7, "Stress so 7"],
      ["stress", 8, "Stress 4 von 5"],
      ["muedigkeit", 2, "2 1 3 4"],
      ["muskelkater", 1, "2,1,3,4"],
      ["motivation", 4, "2/1/3/4"],
      ["motivation", 5, "Müdigkeit 2, Muskelkater 1, Stress 3, Motivation 5"],
      ["muskelkater", 1, "kein Muskelkater, Rest 3"],
      ["muedigkeit", 3, "alles 3"],
      ["schlaf", 6.5, "sechseinhalb Stunden"],
      ["schlaf", 7.25, "7h15 geschlafen"],
      ["schlaf", 7, "von 23 bis 6 Uhr geschlafen"],
      ["schlaf", 7.5, "bin um 22:30 ins Bett und um 6 aufgestanden"],
      ["schlaf", 6.5, "Schlaf 6,5"],
      ["schlaf", 7.5, "7 bis 8 Stunden"],
      ["schlaf", 6.5, "6 Stunden 30 Minuten"],
      ["ruhepuls", 48, "Ruhepuls 48, HRV 62"],
      ["hrv", 62, "Ruhepuls 48, HRV 62"],
      ["hrv", 62, "HRV zweiundsechzig"],
      ["gewicht", 72.4, "zweiundsiebzig Komma vier"],
      ["gewicht", 72.4, "72,4 kg heute morgen"],
      ["gewicht", 72, "heute 72 auf der Waage"],
      ["puls", 145, "Puls zwischen 140 und 150, eher 145"],
      ["griff", 48, "links 48, rechts 51"],
      ["griff", 41, "Griffkraft links 48 vorher und 41 danach, Arm-Pump 7"],
      ["sprung", 32, "Sprünge: 31, 32 und 33 cm"],
      ["mxRpe", 7, "Arm-Pump 7, Luft 5"],
      // Eine Dezimalzahl am Satzende ist kein Datum.
      ["gewicht", 72.4, "Gewicht heute 72.4."],
      ["schlaf", 6.5, "Schlaf war 6.5. Sonst alles gut"],
      ["schlaf", 7.2, "7.2. Und Ruhepuls 48"],
    ],
    true,
  );
});

test("die Frage des Coachs entscheidet, wozu eine Zahl gehört", () => {
  const frageRpe = [coach("Starker Lauf! Wie anstrengend war es, 1 bis 10?")];
  const frageSchmerz = [coach("Wie stark ist der Schmerz bei Belastung, 0 bis 10?")];
  alle(
    [
      ["rpe", 6, "Hüfte zieht noch etwas, aber war eine 6", frageRpe],
      ["rpe", 8, "8/10, Schlaf war auch gut", frageRpe],
      ["schmerz", 2, "2, am Morgen gleich", frageSchmerz],
      ["schmerz", 2, "höchstens 2", frageSchmerz],
    ],
    true,
  );
  // Auch wenn der Coach nach dem RPE fragte: "Schlaf war 8/10" ist keines.
  alle([["rpe", 8, "Schlaf war 8/10", frageRpe]], false);
});

test("ein Ja auf die Zahl des Coachs ist eine Angabe, eine Behauptung des Coachs nicht", () => {
  const vorschlag = [coach("Soll ich für die Hüfte 3/10 eintragen?")];
  alle(
    [
      ["schmerz", 3, "Ja genau", vorschlag],
      ["schmerz", 3, "passt", vorschlag],
    ],
    true,
  );
  alle(
    [
      ["schmerz", 3, "Ja, die Hüfte zieht noch", [coach("Zieht die Hüfte noch?")]],
      ["schmerz", 5, "Ja genau", vorschlag],
      ["schmerz", 3, "Nein, weniger", vorschlag],
      ["schmerz", 3, "Hüfte wie gestern", [coach("Deine Hüfte lag gestern bei 3/10.")]],
    ],
    false,
  );
});

test("frühere Nachrichten zählen, wenn die Zahl dort zugeordnet war", () => {
  alle(
    [
      ["rpe", 7, "Trag das noch ein", [er("RPE 7, Beine schwer"), coach("Danke. Und die Hüfte?")]],
      ["rpe", 7, "Und jetzt?", [coach("Wie anstrengend war es, 1 bis 10?"), er("7"), coach("Notiert.")]],
      ["schmerz", 2, "sonst alles gut", [coach("Wie stark zieht die Wade, 0 bis 10?"), er("2"), coach("Danke!")]],
    ],
    true,
  );
  alle(
    [
      // Die 7 von vorhin war nicht zugeordnet und niemand hatte danach gefragt.
      ["schmerz", 7, "Hüfte zieht", [er("7"), coach("Meinst du 7 Uhr?")]],
      ["schmerz", 7, "Hüfte zieht", [coach("Wie anstrengend war es, 1 bis 10?"), er("7"), coach("Notiert.")]],
    ],
    false,
  );
});

test("Foto oder Dokument: Messwerte dürfen daraus stammen, ein Empfinden nicht", () => {
  assert.equal(istBelegt("gewicht", 71.8, sagt("Hier von heute", [], true)), true);
  assert.equal(istBelegt("schlaf", 6.9, sagt("", [], true)), true);
  assert.equal(istBelegt("rpe", 7, sagt("war zäh", [], true)), false);
  assert.equal(istBelegt("schmerz", 3, sagt("Knie zwickt", [], true)), false);
});

test("nach zwei Dingen zugleich gefragt: eine einzelne Zahl ohne Bezug belegt keines, mit Bezug das richtige", () => {
  const verlauf = [coach("Wie anstrengend war es, 1 bis 10? Und was macht das Knie?")];
  const b = (aktuell) => ({ aktuell, verlauf, doppelfrage: true });
  for (const t of ["3", "3/10 vor allem bei den Planks", "So eine 3", "3, morgen dann locker", "3 und morgen locker laufen?", "3, bin müde", "3, Wade ok"]) {
    assert.equal(istBelegt("schmerz", 3, b(t)), false, t);
    assert.equal(istBelegt("rpe", 3, b(t)), false, t);
  }
  assert.equal(istBelegt("schmerz", 3, b("Knie 3/10")), true);
  assert.equal(istBelegt("schmerz", 3, b("Das Knie zog etwas, würde sagen eine 3")), true, "das Wort davor sagt es");
  assert.equal(istBelegt("rpe", 3, b("3 RPE")), true, "das Wort direkt danach auch");
  assert.equal(istBelegt("schmerz", 0, b("Keine Schmerzen, morgen dann 1 Ruhetag")), true, "«keine Schmerzen» braucht keine Zahl");
  assert.equal(istBelegt("rpe", 3, b("Knie 3/10")), false);
  assert.equal(istBelegt("rpe", 6, b("Anstrengung 6, 2 beim Hinuntergehen")), true);
  assert.equal(istBelegt("schmerz", 2, b("Anstrengung 6, 2 beim Hinuntergehen")), true, "die andere ist vergeben");
  assert.equal(istBelegt("rpe", 6, b("6 und 2")), true, "zwei Fragen, zwei Zahlen");
  assert.equal(istBelegt("schmerz", 3, { ...b("3"), doppelfrage: false }), true, "nur eine Frage: wie bisher");
  assert.equal(istBelegt("gewicht", 72, b("72")), true, "andere Felder betrifft es nicht");
});

test("belegAus: die Nachricht dieses Zugs zählt einmal, ein Foto davor zählt als Beleg", () => {
  const verlauf = [coach("Wie war der Lauf?"), er("war eine 6\n\n📎 waage.jpg")];
  const b = belegAus("war eine 6", verlauf);
  assert.deepEqual(b.verlauf, [verlauf[0]], "die gespeicherte Nachricht dieses Zugs steht nicht nochmals im Verlauf");
  assert.equal(b.anhang, false, "der Anhang dieses Zugs kommt als Parameter, nicht aus dem Verlauf");
  assert.equal(belegAus("war eine 6", verlauf, true).anhang, true);

  // Das Bild kam eine Nachricht vorher: die Waage darf der Coach trotzdem eintragen.
  const spaeter = belegAus("Trag das bitte ein", [er("Schau mal\n\n📎 waage.jpg"), coach("Ich sehe 71.8 kg."), er("Trag das bitte ein")]);
  assert.equal(spaeter.anhang, true);
  assert.equal(spaeter.verlauf.length, 2);
  assert.equal(istBelegt("gewicht", 71.8, spaeter), true);

  // Steht die Nachricht noch nicht im Verlauf, faellt nichts weg.
  assert.equal(belegAus("neu", [er("alt"), coach("ja")]).verlauf.length, 2);
});

test("der Belastungstest braucht eine Erwähnung", () => {
  assert.equal(testBelegt(sagt("Alles gut heute")), false);
  assert.equal(testBelegt(sagt("Ja, geht", [coach("Kannst du zehnmal einbeinig hüpfen, ohne dass es zieht?")])), true);
  assert.equal(testBelegt(sagt("hab 10 Zehenstände gemacht, nichts gespürt")), true);
});

test("nannteWert: für die Prüfung von «du hast gesagt»", () => {
  assert.equal(nannteWert("schmerz", 3, ["Hüfte zieht noch etwas"]), false);
  assert.equal(nannteWert("schmerz", 3, ["Hüfte zieht noch etwas", "so 3 von 10"]), true);
  assert.equal(nannteWert(null, 7, ["RPE 7"]), true);
  assert.equal(nannteWert(null, 7, ["7 km gelaufen"]), false);
});
