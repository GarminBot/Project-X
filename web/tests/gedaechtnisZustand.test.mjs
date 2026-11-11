// Zustaende mit Ende laufen im Gedaechtnis ab (lib/engines/episodisch.ts).
//
// Anlass (Audit Erich, 10.11.2026, F1): "coach-memo verfaellt nie, auch nicht ueber
// ein Datum". Das war fuer Fakten gebaut und galt genauso fuer Zustaende: der
// Eintrag vom 18.08. sagte "naechste 8 Wochen" und war am 10.11. noch Pflichtmenge
// (17'640 Zeichen, 29 % des Kontexts), drei Eintraege vom 10.08. nannten ihn
// "Wiedereinsteiger" — und begruendeten im November noch den Plan. In drei
// weiteren Konten standen "Infekt noch aktiv (Stand 26.09.)" und "Wadenkontusion
// Tag 2 (23.09.)", die nie ausliefen.
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeEpisodisch, eigeneDauerTage, ZUSTAND_VERFALL_TAGE } = await import("../lib/engines/episodisch.ts");
const { selectRelevantMemory } = await import("../lib/engines/memory.ts");

const tag = (iso) => new Date(`${iso}T00:00:00Z`).getTime();
const am = (iso) => new Date(`${iso}T09:00:00Z`);
const pruefe = (inhalt, quelle, erstellt, jetzt) => pruefeEpisodisch(inhalt, quelle, am(erstellt), tag(jetzt));

test("eigeneDauerTage: nur ausdrueckliche Dauern ab jetzt — kein Rhythmus, keine Vergangenheit, kein Termin", () => {
  assert.equal(eigeneDauerTage("Verteilung 2:2 für die nächsten 8 Wochen, dann neu beurteilen"), 56);
  assert.equal(eigeneDauerTage("In den kommenden 6-8 Wochen nur locker"), 56, "bei einer Spanne die laengere");
  assert.equal(eigeneDauerTage("Die folgenden zwei Monate kein Wettkampf"), 60);
  assert.equal(eigeneDauerTage("In den nächsten 10 Tagen keine Intervalle"), 10);
  assert.equal(eigeneDauerTage("Er kann 3 Wochen lang nicht schwimmen"), 21);
  for (const keine of [
    "VO2max-Reiz alle 2-3 Wochen",
    "Seit 3 Wochen Schmerzen in der Wade",
    "Vor 2 Wochen war der Halbmarathon",
    "In 12 Wochen ist der Marathon",
    "Nächste Woche ist er in den Ferien",
    "Schläft meist 6 Stunden",
    "Trainiert seit 20 Jahren",
  ]) {
    assert.equal(eigeneDauerTage(keine), null, keine);
  }
});

test("A: ein Eintrag mit eigener Dauer laeuft ab — auch als coach-memo (Erichs 'naechste 8 Wochen' vom 18.08.)", () => {
  const eintrag = "[deal] Wiedereinstiegsphase: Verteilung 2:2 für die nächsten 8 Wochen, Ausstieg bei VO2max 54+.";
  const imNovember = pruefe(eintrag, "coach-memo", "2026-08-18", "2026-11-10");
  assert.equal(imNovember.abgelaufen, true);
  assert.match(imNovember.grund, /nennt selbst eine Dauer von 56 Tagen/);
  // Innerhalb der acht Wochen gilt er.
  assert.equal(pruefe(eintrag, "coach-memo", "2026-08-18", "2026-09-20").abgelaufen, false);
  assert.equal(pruefe(eintrag, "coach-memo", "2026-08-18", "2026-10-13").abgelaufen, false, "der letzte Tag plus die drei Tage Nachlauf");
  // Die Dauer ist die genauere Angabe: ein vergangenes Datum im selben Satz laesst ihn nicht frueher verfallen.
  assert.equal(pruefe("Ab 18.08. die nächsten 8 Wochen nur ein Reiz pro Woche", "manual", "2026-08-18", "2026-09-01").abgelaufen, false);
  assert.equal(pruefe("Ab 18.08. die nächsten 8 Wochen nur ein Reiz pro Woche", "manual", "2026-08-18", "2026-11-10").abgelaufen, true);
  // Eine aerztliche Einschraenkung laeuft nie von selbst ab — sie wird ausdruecklich aufgehoben.
  assert.equal(pruefe("6 Wochen lang kein Laufen, nur Rad", "arzt", "2026-08-18", "2026-11-10").abgelaufen, false);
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
  // Ohne Datum im Text zaehlt der Tag des Eintrags.
  assert.equal(pruefe("Erkaeltung noch aktiv", "coach-memo", "2026-09-23", "2026-10-20").abgelaufen, true);

  // DER FALL, FUER DEN DIE AUSNAHME GEBAUT WURDE, bleibt: das Datum ist die Begruendung, nicht die Gueltigkeit.
  const fakt = "[protokoll][verhalten] Fueling-Info bei Rennwochenenden IMMER proaktiv im Morgenbericht mitschicken. Coach hat das einmal vergessen (07.08.26).";
  assert.equal(pruefe(fakt, "coach-memo", "2026-08-07", "2026-11-10").abgelaufen, false);
  // "Ruhetag 2" ist kein "Tag 2", und eine dauerhafte Gesundheitsangabe keine Zustandsnotiz.
  assert.equal(pruefe("[praeferenz] Ruhetag 2 Mal pro Woche fest (seit 01.09.)", "coach-memo", "2026-09-01", "2026-11-10").abgelaufen, false);
  assert.equal(pruefe("[gesundheit] Asthma, Spray vor harten Einheiten (seit 2019)", "coach-memo", "2026-09-01", "2026-11-10").abgelaufen, false);
});

test("C: eine Notiz ueber den Wiedereinstieg ueberlebt ihn nicht — sechs Wochen, dann zaehlt nur noch die Rechnung", () => {
  const notiz = "Athlet ist Wiedereinsteiger nach längerer Pause, vorsichtig aufbauen.";
  assert.equal(pruefe(notiz, "chat", "2026-08-10", "2026-09-01").abgelaufen, false);
  const imNovember = pruefe(notiz, "chat", "2026-08-10", "2026-11-10");
  assert.equal(imNovember.abgelaufen, true);
  assert.match(imNovember.grund, /spricht von einem Wiedereinstieg, 92 Tage alt/);
  assert.equal(pruefe("[phase] Wiedereinstieg: Intensität zurückhalten.", "coach-memo", "2026-09-05", "2026-11-10").abgelaufen, true);
  // Was abgeschlossen ist, ist eine Tatsache — so soll der Ersatz-Eintrag aus dem Audit stehen bleiben.
  const ersatz = "Wiedereinstieg abgeschlossen (spätestens Mitte September). 20+ Jahre Trainingsvorgeschichte, Marathon 2:36.";
  assert.equal(pruefe(ersatz, "coach-memo", "2026-11-11", "2027-06-01").abgelaufen, false);
  // Was der Athlet selbst hinterlegt hat, bleibt: dort steht oft seine Geschichte dabei.
  assert.equal(pruefe("Ich bin Wiedereinsteigerin nach der Schwangerschaft", "manual", "2026-01-10", "2026-11-10").abgelaufen, false);
});

test("ein ueberholter Eintrag, der noch mitkommt, traegt seine Marke — in der Pflichtmenge steht er nicht mehr", () => {
  const eintraege = [
    { id: "a", source: "coach-memo", createdAt: am("2026-08-18"), content: "[deal] Verteilung 2:2 für die nächsten 8 Wochen, Ausstieg bei VO2max 54+." },
    { id: "b", source: "coach-memo", createdAt: am("2026-09-05"), content: "[praeferenz] Lange Laeufe am Samstag, nie am Sonntag." },
  ];
  // Die Planung fuellt ihr Restbudget mit Ueberholtem auf — vorher ohne jedes Zeichen, dass es nicht mehr gilt.
  const planung = selectRelevantMemory(eintraege, "", { jetzt: tag("2026-11-10"), pflichtAlle: true, abgelaufeneAuffuellen: true, fassung: "planung" });
  const zeilen = planung.text.split("\n");
  const alt = zeilen.find((z) => z.includes("Verteilung 2:2"));
  assert.ok(alt, "der Eintrag kommt in der Planung noch mit");
  assert.match(alt, /\[UEBERHOLT, gilt nicht mehr als Stand: nennt selbst eine Dauer von 56 Tagen/);
  assert.doesNotMatch(zeilen.find((z) => z.includes("Lange Laeufe")), /UEBERHOLT/);
  assert.equal(planung.abgelaufen, 1);

  // Im Chat ohne passende Frage kommt er gar nicht mehr mit.
  const chat = selectRelevantMemory(eintraege, "wie war mein Schlaf?", { jetzt: tag("2026-11-10"), pflichtAlle: true });
  assert.doesNotMatch(chat.text, /Verteilung 2:2/);
  assert.match(chat.text, /Lange Laeufe am Samstag/);
  // Innerhalb der acht Wochen war er Pflicht und ohne Marke.
  const damals = selectRelevantMemory(eintraege, "", { jetzt: tag("2026-09-20"), pflichtAlle: true });
  assert.match(damals.text, /Verteilung 2:2/);
  assert.doesNotMatch(damals.text, /UEBERHOLT/);
});
