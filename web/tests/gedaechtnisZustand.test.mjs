// Zustaende mit Ende laufen im Gedaechtnis ab (lib/engines/episodisch.ts).
//
// Anlass (Audit Erich, 10.11.2026, F1): "coach-memo verfaellt nie, auch nicht ueber
// ein Datum". Das war fuer Fakten gebaut und galt genauso fuer Zustaende: der
// Eintrag vom 18.08. sagte "naechste 8 Wochen" und war am 10.11. noch Pflichtmenge
// (17'640 Zeichen, 29 % des Kontexts), drei Eintraege vom 10.08. nannten ihn
// "Wiedereinsteiger" — und begruendeten im November noch den Plan. In drei
// weiteren Konten standen "Infekt noch aktiv (Stand 26.09.)" und "Wadenkontusion
// Tag 2 (23.09.)", die nie ausliefen.
//
// Und die Gegenrichtung (Pruefer-Befunde 11.11.2026): die erste Fassung der Regeln
// traf auch dauerhafte Abmachungen, Gewohnheiten und Vergangenes. Ein gueltiger
// Eintrag, der aus der Pflichtmenge faellt, ist der schwerere Fehler — deshalb
// stehen hier mehr Gegenbeispiele als Beispiele.
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeEpisodisch, eigeneDauerTage, ZUSTAND_VERFALL_TAGE } = await import("../lib/engines/episodisch.ts");
const { planungsGedaechtnis } = await import("../lib/engines/memory.ts");
const { gespraechsGedaechtnis, passendesGedaechtnis } = await import("../lib/engines/gedaechtnisGespraech.ts");

const tag = (iso) => new Date(`${iso}T00:00:00Z`).getTime();
const am = (iso) => new Date(`${iso}T09:00:00Z`);
const pruefe = (inhalt, quelle, erstellt, jetzt) => pruefeEpisodisch(inhalt, quelle, am(erstellt), tag(jetzt));

test("eigeneDauerTage: nur die ausdrueckliche Dauer ab jetzt — kein Rhythmus, keine Vergangenheit, kein Termin, keine Gewohnheit", () => {
  assert.equal(eigeneDauerTage("Verteilung 2:2 für die nächsten 8 Wochen, dann neu beurteilen"), 56);
  assert.equal(eigeneDauerTage("In den kommenden 6-8 Wochen nur locker"), 56, "bei einer Spanne die laengere");
  assert.equal(eigeneDauerTage("Die folgenden zwei Monate kein Wettkampf"), 60);
  assert.equal(eigeneDauerTage("In den nächsten 10 Tagen keine Intervalle"), 10);
  for (const keine of [
    "VO2max-Reiz alle 2-3 Wochen",
    "Seit 3 Wochen Schmerzen in der Wade",
    "Vor 2 Wochen war der Halbmarathon",
    "In 12 Wochen ist der Marathon",
    "Nächste Woche ist er in den Ferien",
    "Schläft meist 6 Stunden",
    "Trainiert seit 20 Jahren",
    // "N Wochen lang" beschreibt Vergangenes und Gewohnheiten — es ist keine Gueltigkeit.
    "2024 hatte ich 6 Wochen lang einen Ermüdungsbruch (Mittelfuss)",
    "Bevorzugter Zyklus: 3 Wochen lang aufbauen, 1 Woche entlasten",
    "Reaktion auf Nüsse hält 2 Tage lang an",
    // Eine Regel gilt jedes Mal wieder.
    "Nach jedem Wettkampf die nächsten 3 Tage nur locker",
    "Immer die nächsten 2 Tage nach einem Long Run kein Tempo",
  ]) {
    assert.equal(eigeneDauerTage(keine), null, keine);
  }
});

test("A: ein Eintrag mit eigener Dauer laeuft ab — auch als coach-memo (Erichs 'naechste 8 Wochen' vom 18.08.)", () => {
  const eintrag = "[deal] Wiedereinstiegsphase: Verteilung 2:2 für die nächsten 8 Wochen, Ausstieg bei VO2max 54+.";
  const imNovember = pruefe(eintrag, "coach-memo", "2026-08-18", "2026-11-10");
  assert.equal(imNovember.abgelaufen, true);
  // Innerhalb der acht Wochen gilt er (auch die Wiedereinstiegs-Regel laesst ihn bis sechs Wochen stehen).
  assert.equal(pruefe(eintrag, "coach-memo", "2026-08-18", "2026-09-20").abgelaufen, false);

  const ohnePhase = "[deal] Verteilung 2:2 für die nächsten 8 Wochen, dann neu beurteilen.";
  assert.match(pruefe(ohnePhase, "coach-memo", "2026-08-18", "2026-11-10").grund, /nennt selbst eine Dauer von 56 Tagen/);
  assert.equal(pruefe(ohnePhase, "coach-memo", "2026-08-18", "2026-10-13").abgelaufen, false, "der letzte Tag plus die drei Tage Nachlauf");
  // Die Dauer ist die genauere Angabe: ein vergangenes Datum im selben Satz laesst ihn nicht frueher verfallen.
  assert.equal(pruefe("Ab 18.08. die nächsten 8 Wochen nur ein Reiz pro Woche", "manual", "2026-08-18", "2026-09-01").abgelaufen, false);
  assert.equal(pruefe("Ab 18.08. die nächsten 8 Wochen nur ein Reiz pro Woche", "manual", "2026-08-18", "2026-11-10").abgelaufen, true);
  // Sie laeuft ab dem genannten Beginn, wenn der in der Zukunft liegt.
  const spaeter = "Ab 15.12. die nächsten 8 Wochen Aufbaublock";
  assert.equal(pruefe(spaeter, "manual", "2026-11-11", "2027-01-20").abgelaufen, false, "am 20.01. laeuft der Block noch");
  assert.equal(pruefe(spaeter, "manual", "2026-11-11", "2027-02-20").abgelaufen, true);
  // Eine aerztliche Einschraenkung laeuft nie von selbst ab — sie wird ausdruecklich aufgehoben.
  assert.equal(pruefe("Die nächsten 6 Wochen kein Laufen, nur Rad", "arzt", "2026-08-18", "2026-11-10").abgelaufen, false);
  // Eine dauerhafte Abmachung laeuft nicht ueber eine Zahl ab, die nur in ihr vorkommt.
  for (const dauerhaft of [
    "Ab sofort nach jedem Wettkampf 3 Tage lang nur locker",
    "Ab sofort nach einem Wettkampf die nächsten 3 Tage nur locker",
    "Bevorzugter Zyklus: 3 Wochen lang aufbauen, 1 Woche entlasten",
    "2024 hatte ich 6 Wochen lang einen Ermüdungsbruch (Mittelfuss)",
  ]) {
    assert.equal(pruefe(dauerhaft, "coach-memo", "2026-08-18", "2026-11-10").abgelaufen, false, dauerhaft);
    assert.equal(pruefe(dauerhaft, "manual", "2026-08-18", "2026-11-10").abgelaufen, false, dauerhaft);
  }
});

test("B: eine Zustandsnotiz des Coachs gilt 14 Tage ab ihrem Stand — ein gemerkter FAKT mit Datum weiter fuer immer", () => {
  assert.equal(ZUSTAND_VERFALL_TAGE, 14);
  const infekt = "[gesundheit] Infekt noch aktiv (Stand 26.09.), kein Training bis symptomfrei.";
  assert.equal(pruefe(infekt, "coach-memo", "2026-09-26", "2026-10-05").abgelaufen, false);
  const spaeter = pruefe(infekt, "coach-memo", "2026-09-26", "2026-10-20");
  assert.equal(spaeter.abgelaufen, true);
  assert.match(spaeter.grund, /Zustandsnotiz, Stand vor 24 Tagen/);
  const wade = "[gesundheit] Wadenkontusion Tag 2 (23.09.) — nur lockeres Rad.";
  assert.equal(pruefe(wade, "coach-memo", "2026-09-23", "2026-10-01").abgelaufen, false);
  assert.equal(pruefe(wade, "coach-memo", "2026-09-23", "2026-10-20").abgelaufen, true);

  // DER FALL, FUER DEN DIE AUSNAHME GEBAUT WURDE, bleibt: das Datum ist die Begruendung, nicht die Gueltigkeit.
  const fakt = "[protokoll][verhalten] Fueling-Info bei Rennwochenenden IMMER proaktiv im Morgenbericht mitschicken. Coach hat das einmal vergessen (07.08.26).";
  assert.equal(pruefe(fakt, "coach-memo", "2026-08-07", "2026-11-10").abgelaufen, false);

  // KEINE Zustandsnotiz — die Gegenbeispiele der Pruefer:
  for (const dauerfakt of [
    "[praeferenz] Ruhetag 2 Mal pro Woche fest (seit 01.09.)",
    "[gesundheit] Asthma, Spray vor harten Einheiten (seit 2019)",
    "[ernaehrung] Hydration: jeden Tag 2-3 Liter, pro Tag 3 Mahlzeiten (seit 01.09.)",
    "[sport] Fussballverein: spielt noch aktiv, Training Di und Do",
    "Erkältung noch aktiv", // ohne Datum keine Momentaufnahme, die sich datieren liesse
    "[regel] Ab sofort kein Alkohol mehr, Tag 1 (01.09.)", // eine Daueraussage gewinnt
  ]) {
    assert.equal(pruefe(dauerfakt, "coach-memo", "2026-09-01", "2026-11-10").abgelaufen, false, dauerfakt);
  }
  // Der Stand ist nie aelter als der Eintrag: heute geschrieben, mit einem alten Datum im Text.
  const heute = "[gesundheit] Wade Tag 4; Kontrolle am 20.10. war unauffällig.";
  assert.equal(pruefe(heute, "coach-memo", "2026-11-11", "2026-11-11").abgelaufen, false);
  assert.equal(pruefe(heute, "coach-memo", "2026-11-11", "2026-11-20").abgelaufen, false);
  assert.equal(pruefe(heute, "coach-memo", "2026-11-11", "2026-11-30").abgelaufen, true);
});

test("C: eine Notiz ueber den Wiedereinstieg ueberlebt ihn nicht — sechs Wochen, dann zaehlt nur noch die Rechnung", () => {
  const notiz = "Athlet ist Wiedereinsteiger nach längerer Pause, vorsichtig aufbauen.";
  assert.equal(pruefe(notiz, "chat", "2026-08-10", "2026-09-01").abgelaufen, false);
  const imNovember = pruefe(notiz, "chat", "2026-08-10", "2026-11-10");
  assert.equal(imNovember.abgelaufen, true);
  assert.match(imNovember.grund, /spricht von einem Wiedereinstieg, 92 Tage alt/);
  assert.equal(pruefe("[phase] Wiedereinstieg: Intensität zurückhalten.", "coach-memo", "2026-09-05", "2026-11-10").abgelaufen, true);
  // Auch mit "ab sofort": ueber den Wiedereinstieg entscheidet die Rechnung, nicht die Notiz.
  assert.equal(pruefe("Wiedereinsteiger — ab sofort nur ein Reiz pro Woche.", "coach-memo", "2026-08-10", "2026-11-10").abgelaufen, true);
  // "Noch nicht abgeschlossen" ist KEINE abgeschlossene Tatsache.
  assert.equal(pruefe("Wiedereinstieg noch nicht abgeschlossen, Volumen zuerst.", "coach-memo", "2026-08-10", "2026-11-10").abgelaufen, true);

  // Was abgeschlossen ist, ist eine Tatsache — so soll der Ersatz-Eintrag aus dem Audit stehen bleiben.
  const ersatz = "Wiedereinstieg abgeschlossen (spätestens Mitte September). 20+ Jahre Trainingsvorgeschichte, Marathon 2:36.";
  assert.equal(pruefe(ersatz, "coach-memo", "2026-11-11", "2027-06-01").abgelaufen, false);
  // Was der Athlet selbst hinterlegt hat, bleibt: dort steht oft seine Geschichte dabei.
  assert.equal(pruefe("Ich bin Wiedereinsteigerin nach der Schwangerschaft", "manual", "2026-01-10", "2026-11-10").abgelaufen, false);
  // Eine Auflage oder ein Vorhaben ist kein laufender Zustand — die Gegenbeispiele der Pruefer.
  assert.equal(pruefe("Wiedereinstieg ins Fussballtraining erst nach Arztfreigabe (Kreuzband)", "chat", "2026-11-10", "2027-03-01").abgelaufen, false);
  assert.equal(pruefe("Wiedereinstieg Fussball ab 15.01.2027", "chat", "2026-11-10", "2026-12-28").abgelaufen, false, "vor dem genannten Datum");
});

test("Planung: ein Ueberholter verdraengt keinen, der gilt, und Ersetztes kommt nicht", () => {
  const planung = planungsGedaechtnis(
    [
      { id: "vorbei", source: "coach-memo", createdAt: am("2026-10-20"), content: "Longrun am Samstag, vorerst nur 90 Minuten. Gilt bis 01.11.2026." },
      { id: "gilt", source: "coach-memo", createdAt: am("2026-09-05"), content: "Longrun am Samstag." },
      { id: "ersetzt", source: "coach-memo", createdAt: am("2026-08-05"), content: "Intervalle am Dienstag.", ersetztAm: "2026-09-05" },
    ],
    tag("2026-11-10"),
  );
  // Jedes Wort des Gueltigen steht auch im neueren, abgelaufenen: es ist trotzdem keine Wiederholung.
  assert.deepEqual(planung.eintraege.map((e) => e.id), ["vorbei", "gilt"]);
  assert.doesNotMatch(planung.text, /Intervalle/);
});

test("ein ueberholter Eintrag, der noch mitkommt, traegt seine Marke — in der Pflichtmenge steht er nicht mehr", () => {
  const eintraege = [
    { id: "a", source: "coach-memo", createdAt: am("2026-08-18"), content: "[deal] Verteilung 2:2 für die nächsten 8 Wochen, Ausstieg bei VO2max 54+." },
    { id: "b", source: "coach-memo", createdAt: am("2026-09-05"), content: "[praeferenz] Lange Laeufe am Samstag, nie am Sonntag." },
  ];
  // Die Planung fuellt ihr Restbudget mit Ueberholtem auf — vorher ohne jedes Zeichen, dass es nicht mehr gilt.
  const planung = planungsGedaechtnis(eintraege, tag("2026-11-10"));
  const zeilen = planung.text.split("\n");
  const alt = zeilen.find((z) => z.includes("Verteilung 2:2"));
  assert.ok(alt, "der Eintrag kommt in der Planung noch mit");
  assert.match(alt, /\[UEBERHOLT, gilt nicht mehr als Stand: nennt selbst eine Dauer von 56 Tagen/);
  assert.doesNotMatch(zeilen.find((z) => z.includes("Lange Laeufe")), /UEBERHOLT/);
  assert.equal(planung.abgelaufen, 1);

  // Im Chat ohne passende Frage kommt er gar nicht mehr mit, auf eine Frage hin mit seiner Marke.
  const chat = gespraechsGedaechtnis(eintraege, tag("2026-11-10"));
  assert.doesNotMatch(chat.text, /Verteilung 2:2/);
  assert.match(chat.text, /Lange Laeufe am Samstag/);
  assert.equal(passendesGedaechtnis(eintraege, "wie war mein Schlaf?", tag("2026-11-10")), "");
  assert.match(passendesGedaechtnis(eintraege, "Gilt die Verteilung 2:2 noch bis zum Ausstieg?", tag("2026-11-10")), /Verteilung 2:2.*\[UEBERHOLT/);
  // Innerhalb der acht Wochen war er Pflicht und ohne Marke.
  const damals = gespraechsGedaechtnis(eintraege, tag("2026-09-20"));
  assert.match(damals.text, /Verteilung 2:2/);
  assert.doesNotMatch(damals.text, /UEBERHOLT/);
});
