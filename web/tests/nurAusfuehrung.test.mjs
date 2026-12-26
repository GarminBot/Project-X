// Die Beschreibung einer Planeinheit ohne Begruendung und ohne Bezug auf andere
// Tage (lib/nurAusfuehrung.ts). Die Faelle sind die echten Texte aus Fynns Plan
// vom 23.11.2026 (Woche 23.–29.11.): jeder davon wurde falsch, sobald ein
// anderer Tag sich bewegte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nurAusfuehrung, hatBegruendung } from "../lib/nurAusfuehrung.ts";

test("Bossi am Dienstag: Begruendung und Doppeltag-Satz fallen, Aufbau und Mahlzeit bleiben", () => {
  const roh =
    "Ankereinheit. 10 Min einlaufen + Steigerungen, dann 5x5 Min: Grundlast ~VO2max-Ziel (440–460 W bzw. RPE 8) mit je 3x30 s Surges drin, 3–4 Min Trab dazwischen, 8 Min auslaufen. Echte Arbeitszeit ~25 Min. Warum abends Doppeltag: Di faellt aus (Matchli Mi nur 24 h spaeter), also rutscht der Reiz auf heute Abend — mind. 48 h nach dem Feldtest am Samstag, und zum Matchli morgen liegen es ~50 h. Der Morgenlauf ist der fixe Termin, deshalb laeuft die harte Einheit danach, nicht davor — dafuer ist der Morgen bewusst ganz locker gehalten. Meal-Abstand vor dem Magen-Thema: letzte Mahlzeit 2–3 h vorher, nichts Fettiges/Faserreiches.";
  assert.equal(
    nurAusfuehrung(roh),
    "10 Min einlaufen + Steigerungen, dann 5x5 Min: Grundlast ~VO2max-Ziel (440–460 W bzw. RPE 8) mit je 3x30 s Surges drin, 3–4 Min Trab dazwischen, 8 Min auslaufen. Echte Arbeitszeit ~25 Min. Meal-Abstand vor dem Magen-Thema: letzte Mahlzeit 2–3 h vorher, nichts Fettiges/Faserreiches.",
  );
});

test("Kraft am Dienstagabend: Tagesabschnitt am Anfang, Bezug auf die Bossi-Einheit und die Begruendung fallen", () => {
  const roh =
    "Abends 30 Min leicht: Rumpf (Unterarmstütz, Seitstütz, Dead Bug statt Pallof — kein Kabelgerät), Beinachs-Stabilität, Mobilität Hüfte/Sprunggelenk. Keine schwere Beinkraft — die liegt nie in den 24 h vor oder direkt nach der Bossi-Einheit am Vormittag. Zwischen den Einheiten vollständige Mahlzeit mit Kohlenhydraten UND Protein. Kraft bleibt drin, weil sie dein Verletzungsschutz Nr. 1 ist: sie senkt Überlastungsverletzungen fast um die Hälfte.";
  assert.equal(
    nurAusfuehrung(roh),
    "30 Min leicht: Rumpf (Unterarmstütz, Seitstütz, Dead Bug statt Pallof — kein Kabelgerät), Beinachs-Stabilität, Mobilität Hüfte/Sprunggelenk.",
  );
});

test("Ruhetag am Mittwoch: alles war Begruendung — es bleibt nichts", () => {
  const roh =
    "Matchli bewusst nicht eingeplant: die Bossi-Einheit gestern und ein Match heute wären nur 24 h auseinander — der Abstand harter Tage geht vor. Wenn es passt und die Beine frisch sind, kannst du trotzdem hin; dann leg nach dem Match vor dem Longrun am Sonntag einen lockereren Tag ein.";
  assert.equal(nurAusfuehrung(roh), "");
});

test("Grundlage am Donnerstag: 'vor der Schwelleneinheit morgen' faellt", () => {
  assert.equal(
    nurAusfuehrung("40 Min gleichmässig locker, 5:50–6:15/km, Puls unter 155, Kadenz 170–180 Schritte/min. Volle Erholung vor der Schwelleneinheit morgen."),
    "40 Min gleichmässig locker, 5:50–6:15/km, Puls unter 155, Kadenz 170–180 Schritte/min.",
  );
});

test("Rad am Freitag: 'Am Tag vor der Schwelle' faellt, die Ausfuehrung bleibt", () => {
  const roh =
    "Kadenz-Bloecke: 45 Min Rad, davon 4x5 Min mit 95–105 U/min, dazwischen frei — die Variante hebt die Trittfrequenz, ohne aus der Erhaltungsfahrt einen harten Tag zu machen. 112–150 W, Puls locker. Am Tag vor der Schwelle bewusst nur Erhaltung.";
  assert.equal(
    nurAusfuehrung(roh),
    "Kadenz-Bloecke: 45 Min Rad, davon 4x5 Min mit 95–105 U/min, dazwischen frei — die Variante hebt die Trittfrequenz, ohne aus der Erhaltungsfahrt einen harten Tag zu machen. 112–150 W, Puls locker.",
  );
});

test("Schwelle am Samstag: 'letztes Mal' kuerzt den Satz auf die Messgroesse", () => {
  const roh =
    "Cruise-Intervalle: 15 Min einlaufen mit 3 Steigerungen, dann 4x8 Min an der Schwelle, Pause je 1.5 Min (4:05–4:14/km), 10 Min auslaufen. Arbeitszeit 32 Min — letztes Mal liefest du 3x8; die Arbeitszeit wächst, bevor die Intensität steigt. Kurze Pausen halten Laktat und Puls oben: genau der Abbau-Reiz für die 4:00/km in Gippingen.";
  assert.equal(
    nurAusfuehrung(roh),
    "Cruise-Intervalle: 15 Min einlaufen mit 3 Steigerungen, dann 4x8 Min an der Schwelle, Pause je 1.5 Min (4:05–4:14/km), 10 Min auslaufen. Arbeitszeit 32 Min. Kurze Pausen halten Laktat und Puls oben: genau der Abbau-Reiz für die 4:00/km in Gippingen.",
  );
});

test("Kraft am Sonntag: 'Abends' an einer Einheit am Morgen und 'nach dem Longrun' fallen", () => {
  const roh =
    "Abends 30 Min Kraftausdauer/Umwandlung: Ausfallschritte mit Sprung-Kniebeuge-Ansatz in kontrollierter Ausführung, 2–3 Sätze zu 12–15 Wiederholungen, kürzere Pausen, dazu Rumpf und Dead Bug. Plyometrie-Baustein 10 Min, Stufe 1 (beidbeinige Landungen, Sprungseil, ~30 Bodenkontakte) — Stufe 2 wäre zeitlich drin, sagt aber: war die letzte Woche komplett beschwerdefrei? Dann wechseln wir nächsten Zyklus. Mindestens 6 h nach dem Longrun.";
  assert.equal(
    nurAusfuehrung(roh),
    "30 Min Kraftausdauer/Umwandlung: Ausfallschritte mit Sprung-Kniebeuge-Ansatz in kontrollierter Ausführung, 2–3 Sätze zu 12–15 Wiederholungen, kürzere Pausen, dazu Rumpf und Dead Bug. Plyometrie-Baustein 10 Min, Stufe 1 (beidbeinige Landungen, Sprungseil, ~30 Bodenkontakte).",
  );
});

test("Longrun am Sonntag: Vergleich mit dem fruehern Longrun und Pause zur Krafteinheit fallen, Fueling bleibt", () => {
  const roh =
    "Ankereinheit. Fahrtspiel im Z2-Deckel: ca. 78–80 Min, Grundtempo 5:55–6:15/km, zwischendurch locker ins Gelände spielen — der Puls-Deckel 155 bpm bleibt, keine Abschnitte in die Schwelle. Das ist über 10 % über deinem Longrun von 73 Min, also bleiben wir bei ~80 Min statt zu springen; die Grenze von 13.6 km hältst du so bei rund 13.5 km. Fueling: ab Minute 45–60 beginnt die Kohlenhydratzufuhr, danach alle 15–20 Min eine kleine Portion. Abends Mind. 6 h Pause zur Krafteinheit.";
  assert.equal(
    nurAusfuehrung(roh),
    "Fahrtspiel im Z2-Deckel: ca. 78–80 Min, Grundtempo 5:55–6:15/km, zwischendurch locker ins Gelände spielen — der Puls-Deckel 155 bpm bleibt, keine Abschnitte in die Schwelle. Fueling: ab Minute 45–60 beginnt die Kohlenhydratzufuhr, danach alle 15–20 Min eine kleine Portion.",
  );
});

test("was nur die Einheit beschreibt, bleibt Zeichen fuer Zeichen", () => {
  const faelle = [
    "Lockere Grundlage mit Antritten am Ende, ca. 40 Min.",
    "15 Min einlaufen, dann 6x800 m in 3:40/km mit 400 m Trab, 10 Min auslaufen.",
    "Ruhig, Puls unter 145. Nach der Einheit 0.4 g/kg Protein.",
    "Hier steht nichts im Plan. Wenn du an dem Tag trainieren willst, sag mir Bescheid — dann trage ich etwas ein.",
    "3 Sätze zu 8 Wdh. Kniebeuge bei 75 %, z. B. mit Langhantel. Pause 2 Min.",
    "Plan B: Bei Regen 60 Min auf der Rolle, Z2.",
    "Im Wechsel 2 Min zügig und 2 Min locker, vor dem nächsten Block 3 Min Trab.",
    "",
  ];
  for (const f of faelle) {
    assert.equal(nurAusfuehrung(f), f, f);
    assert.equal(hatBegruendung(f), false, f);
  }
  assert.equal(nurAusfuehrung(null), null);
});

test("ein Datum vor einer Klammer beendet keinen Satz (volle Suite 23.11.2026: \"Testblock..\")", () => {
  assert.equal(
    nurAusfuehrung("10 Min einlaufen, dann 20 Min im Testblock — zieh gleichmässig durch, orientier dich an deinem Wert vom 21.10. (4:30/km bei 160 bpm). 10 Min auslaufen."),
    "10 Min einlaufen, dann 20 Min im Testblock. 10 Min auslaufen.",
  );
});

test("ein Bezug in einer Klammer nimmt nur die Klammer mit", () => {
  assert.equal(nurAusfuehrung("4x8 Min an der Schwelle (wie am Samstag), 2 Min Trab."), "4x8 Min an der Schwelle, 2 Min Trab.");
  assert.equal(nurAusfuehrung("Rumpf (Seitstütz, Dead Bug), 3x10 Ausfallschritte."), "Rumpf (Seitstütz, Dead Bug), 3x10 Ausfallschritte.");
});

test("ein Zweck am Satzende faellt, die Anweisung bleibt", () => {
  assert.equal(nurAusfuehrung("Kadenz 90 U/min, damit die Belastung aufs Herz-Kreislauf-System geht."), "Kadenz 90 U/min.");
});

test("Bezuege, die der Filter kennt", () => {
  const weg = [
    // Je Muster ein Satz, der NUR dieses trifft — in Fynns Woche traf jeder Satz mehrere.
    "Kurz und locker, morgen kommt mehr.",
    "Länger als dein Longrun von 73 Min.",
    "Mindestens 48 h Abstand halten.",
    "Am Samstag steht der Feldtest.",
    "Nach dem Longrun vom 14.11. ist die Wade noch müde.",
    "Die harte Einheit liegt am Do.",
    "Volle Erholung vor dem Match.",
    "Das ist die einzige harte Einheit der Woche.",
    "Nächste Woche wird es länger.",
    "Zuletzt war der Puls zu hoch.",
    "Lockerer als am Vortag.",
    "Abstand zur Krafteinheit mindestens 6 h.",
    "Grund: die Woche ist voll.",
  ];
  for (const s of weg) assert.equal(nurAusfuehrung(s), "", s);
});

test("Zeilenumbrueche bleiben, eine leere Zeile faellt", () => {
  assert.equal(nurAusfuehrung("10 Min einlaufen\n4x8 Min Schwelle\nVolle Erholung vor dem Longrun am Sonntag.\n10 Min auslaufen"), "10 Min einlaufen\n4x8 Min Schwelle\n10 Min auslaufen");
});

test("Der Planungsprompt und das Edit-Werkzeug verlangen nur die Ausfuehrung — keine der alten Aufforderungen zu Begruendungen", async () => {
  const { planSystemRahmen, PLAN_SCHEMA } = await import("../lib/phasePlan.ts");
  const { PLAN_EDIT_TOOL } = await import("../lib/planEditTool.ts");
  const { DETAIL_REGEL } = await import("../lib/nurAusfuehrung.ts");
  const rahmen = planSystemRahmen();
  assert.ok(rahmen.includes(DETAIL_REGEL), "die Regel steht im Planungsprompt");
  // Aus «3-4 Uebungen mit je 2-3 Saetzen» baut der Code keine Schritte fuer die Uhr (R-135).
  assert.match(DETAIL_REGEL, /Kraft je Uebung Saetze und Wiederholungen oder Haltezeit/);
  for (const alt of [
    /schreib den Grund (?:dann )?in(?:s| das) ["']?detail/i,
    /schreibst den Grund ins detail/i,
    /nach deinem Longrun am Samstag/i,
    /warum diese Form heute dran ist\./i,
    /an den Anfang ihres detail/i,
    /begruende ihn dem Athleten auch so/i,
    /Mahlzeit mit Kohlenhydraten UND Protein dazwischen/i,
  ]) {
    assert.doesNotMatch(rahmen, alt);
  }
  assert.match(PLAN_SCHEMA.properties.workouts.items.properties.detail.description, /keine Begründung, kein Bezug auf andere Tage/);
  const detail = PLAN_EDIT_TOOL.input_schema.properties.operations.items.properties.detail.description;
  assert.match(detail, /Keine Begruendung, kein Bezug auf andere Tage/);
});
