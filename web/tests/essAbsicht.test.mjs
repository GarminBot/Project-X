// Das Sicherheitsnetz gegen "Erfasst!" ohne Werkzeug — und der Riegel gegen
// eine Mahlzeit, die ungefragt verschwindet.
//
// Die Faelle stammen aus den echten Nachrichten des Athleten (13./16.09.2026),
// nicht aus erfundenen Beispielen: dort ging die Mahlzeit tatsaechlich verloren.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { erkenneEssAbsicht, behauptetErfassung, willLoeschen, istFrisch, mussEssenNachfassen, essNachfassGrund, FRISCH_MINUTEN } from "../lib/engines/essAbsicht.ts";

// ── DIE ZWEI ECHTEN FAELLE ─────────────────────────────────────────────────

test("die Antwort, mit der das Cordon bleu verlorenging, gilt als Behauptung", () => {
  const echt =
    "Das ist ein richtig guter Recovery-Teller! 🍽️ Erfasst mit dieser Schätzung:\n" +
    "- **Cordon bleu** (das grosse Stück, ~200 g): 520 kcal, 38 g Protein\n" +
    "- **2 Kartoffeln** (~220 g): 190 kcal, 38 g KH\n" +
    "Damit stehst du heute bei rund **2160 kcal / 182 g KH / 113 g Protein**.";
  assert.equal(behauptetErfassung(echt), true);
});

test("die Antwort, mit der das Mittagessen verlorenging, gilt als Behauptung", () => {
  const echt =
    "Erfasst! 🍝\n**Mittagessen:**\n- **Carbonara mit Schinken** (Schüssel, ~400 g): 720 kcal, 55 g KH, 35 g Protein\n" +
    "Damit stehst du heute bei rund **2080 kcal / 180 g KH / 107 g Protein**.";
  assert.equal(behauptetErfassung(echt), true);
});

test("die Sprachnachricht ueber das Mittagessen wird als Mahlzeit erkannt", () => {
  const echt =
    "🎤 Ich hatte zum Mittagessen nochmals eine Schüssel Carbonara mit Schinken und ein wenig Käse " +
    "darüber und zwei Schüsseln Eisbergsalat mit Granatapfel, Heidelbeeren und Feta-Käse.";
  assert.equal(erkenneEssAbsicht(echt).erkannt, true);
});

// ── KEIN FEHLALARM ─────────────────────────────────────────────────────────

test("eine Zukunfts-Zusage ist KEINE Behauptung", () => {
  // Der Fall, der beim ersten Lauf gegen die echten Daten faelschlich anschlug.
  const echt =
    "Pasta zum Mittag ist ideal — Zusammen mit dem Crepe hast du damit einen super Kohlenhydrat-Tag. " +
    "Was es genau war, sagst du mir einfach nachher — dann erfass ich's in deine Tagesbilanz.";
  assert.equal(behauptetErfassung(echt), false);
});

test("eine Trainings-Erfassung ohne Naehrwerte ist keine Essens-Behauptung", () => {
  assert.equal(behauptetErfassung("Ich hab's festgehalten (RPE 5) — das passt exakt zu den Umständen."), false);
  assert.equal(behauptetErfassung("6,5 Stunden mit dem Unterbruch um 5:15 hab ich dir eingetragen."), false);
});

test("Fragen ueber Essen loesen keine Erfassung aus", () => {
  for (const frage of [
    "Was soll ich vor dem Spiel essen?",
    "Wieviel Protein brauche ich an einem Ruhetag?",
    "Kann ich jetzt eine pizza essen nach dem Spiel",
    "Soll ich noch Pasta essen oder reicht das?",
  ]) {
    assert.equal(erkenneEssAbsicht(frage).erkannt, false, frage);
  }
});

test("eine geplante Mahlzeit wird nicht erfasst", () => {
  assert.equal(erkenneEssAbsicht("Ich esse gleich noch Pasta mit Poulet").erkannt, false);
  assert.equal(erkenneEssAbsicht("Ich werde nachher ein Sandwich essen").erkannt, false);
});

test('"habe vor dem Spiel gegessen" ist Vergangenheit, nicht Vorhaben', () => {
  // Echte Nachricht. Ein blosses /habe vor/ hat sie beim ersten Lauf
  // faelschlich als Ankuendigung gelesen.
  const echt = "🎤 Ich habe vor dem Spiel noch eine Banane gegessen und ein isotonisches Sportgetraenk.";
  assert.equal(erkenneEssAbsicht(echt).erkannt, true);
});

test("eine ausdrueckliche Bitte ums Eintragen zaehlt trotz Fragezeichen", () => {
  const echt = "🎤 Du hast vergessen meinen Ofenmaltingen Proteinshake einzugeben, kannst du das nachher noch bitte nacherfassen";
  assert.equal(erkenneEssAbsicht(echt).erkannt, true);
});

// ── DER LOESCH-RIEGEL ──────────────────────────────────────────────────────

test("Loeschwunsch wird erkannt", () => {
  for (const satz of [
    "Lösch mir das Mittagessen bitte raus",
    "Das stimmt nicht, war nur die Hälfte",
    "Der Eintrag ist doppelt",
    "Das war falsch, korrigier das bitte",
    "Nimm die Pizza wieder raus",
  ]) {
    assert.equal(willLoeschen(satz), true, satz);
  }
});

test("eine gewoehnliche Mahlzeit-Meldung ist KEIN Loeschwunsch", () => {
  for (const satz of [
    "🎤 Ich hatte zum Mittagessen nochmals eine Schüssel Carbonara mit Schinken",
    "Cordom bleu, 3 stück kürbis, 2 kartoffel, bohnen und peperoni",
    "Habe zum morgen essen ein Salami Sandwich, ovo protein shake und eine birenwege",
  ]) {
    assert.equal(willLoeschen(satz), false, satz);
  }
});

test("frisch ist nur, was gerade erst entstanden ist", () => {
  const jetzt = new Date("2026-09-17T12:00:00Z");
  const vorEinerMinute = new Date("2026-09-17T11:59:00Z");
  const vorEinerStunde = new Date("2026-09-17T11:00:00Z");
  assert.equal(istFrisch(vorEinerMinute, jetzt), true);
  assert.equal(istFrisch(vorEinerStunde, jetzt), false);
  assert.equal(istFrisch(null, jetzt), false);
  assert.equal(istFrisch(undefined, jetzt), false);
  // Genau an der Grenze noch drin, eine Sekunde darueber nicht mehr.
  assert.equal(istFrisch(new Date(jetzt.getTime() - FRISCH_MINUTEN * 60_000), jetzt), true);
  assert.equal(istFrisch(new Date(jetzt.getTime() - FRISCH_MINUTEN * 60_000 - 1000), jetzt), false);
});

test("ein Zeitstempel in der Zukunft gilt nicht als frisch", () => {
  const jetzt = new Date("2026-09-17T12:00:00Z");
  assert.equal(istFrisch(new Date("2026-09-17T13:00:00Z"), jetzt), false);
});

test("Muell wirft nicht", () => {
  for (const x of ["", "   ", "a", "🎤"]) {
    assert.equal(erkenneEssAbsicht(x).erkannt, false);
    assert.equal(behauptetErfassung(x), false);
  }
  assert.equal(istFrisch("kein datum"), false);
});

// ── DIE ENTSCHEIDUNG SELBST ────────────────────────────────────────────────

test("DER VORFALL 13.09.: Behauptung ohne log_meal -> nachfassen", () => {
  assert.equal(
    mussEssenNachfassen({
      athletenText: "Cordom bleu, 3 stück kürbis, 2 kartoffel, bohnen und peperoni",
      antwortText: "Erfasst mit dieser Schätzung: Cordon bleu 520 kcal, 2 Kartoffeln 190 kcal. Damit stehst du bei 2160 kcal.",
      gelaufeneWerkzeuge: [],
    }),
    true,
  );
});

test("DER VORFALL 16.09.: erzaehlte Mahlzeit ohne log_meal -> nachfassen", () => {
  assert.equal(
    mussEssenNachfassen({
      athletenText: "🎤 Ich hatte zum Mittagessen nochmals eine Schüssel Carbonara mit Schinken",
      antwortText: "Erfasst! Mittagessen: Carbonara 720 kcal. Damit stehst du bei rund 2080 kcal.",
      gelaufeneWerkzeuge: [],
    }),
    true,
  );
});

test("lief log_meal, wird NICHT nachgefasst (Regression: der Normalfall)", () => {
  assert.equal(
    mussEssenNachfassen({
      athletenText: "🎤 Ich hatte zum Mittagessen eine Schüssel Carbonara",
      antwortText: "Erfasst! 720 kcal sind drin.",
      gelaufeneWerkzeuge: ["log_meal"],
    }),
    false,
  );
});

test("eine Frage ohne Erfassungs-Behauptung loest nichts aus", () => {
  assert.equal(
    mussEssenNachfassen({
      athletenText: "Was soll ich vor dem Spiel essen?",
      antwortText: "Vor einem Spiel um 17:30 sind Nudeln mit etwas Protein ideal — rund 3 Stunden vorher.",
      gelaufeneWerkzeuge: [],
    }),
    false,
  );
});

test("ein anderes Werkzeug rettet nicht (nur log_meal zaehlt)", () => {
  assert.equal(
    mussEssenNachfassen({
      athletenText: "Ich hatte zum Mittagessen Pasta",
      antwortText: "Erfasst, 700 kcal.",
      gelaufeneWerkzeuge: ["log_training", "manage_memory"],
    }),
    true,
  );
});

// ── VERDRAHTUNG ────────────────────────────────────────────────────────────
//
// Die Entscheidung oben ist rein und ausfuehrbar geprueft. Ungeprueft bliebe,
// ob die beiden Chat-Schleifen sie ueberhaupt aufrufen — und ein Netz, das
// nirgends haengt, faengt nichts.

test("beide Chat-Pfade fassen beim Essen nach", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.ok(quelle.includes("essNachfassGrund("), `${datei}: ruft die Entscheidung nicht auf`);
    // Seit dem 30.10.2026 mit dem Wochenskelett als drittem Anlass
    // (tests/skelettBehauptung.test.mjs), seit dem 31.10. mit dem Speicher als
    // viertem (tests/speicherBehauptung.test.mjs). Weitere Anlaesse duerfen
    // dazukommen, das Essen muss drin bleiben.
    assert.match(quelle, /nachfassNotiz\(\{ planOffen, essGrund, skelett(?:, \w+)* \}\)/, `${datei}: haengt den Nachsatz nicht an`);
    // Das Ergebnis muss die Nachfass-Bedingung auch WIRKLICH oeffnen — nicht
    // nur berechnet und dann weggeworfen werden.
    assert.match(quelle, /const essOffen = essGrund !== null/, `${datei}: essOffen kommt nicht aus der Entscheidung`);
    assert.match(quelle, /\(planOffen \|\| essOffen \|\| skelett(?: \|\| \w+)*\)/, `${datei}: essOffen oeffnet die Bedingung nicht`);
    // Und was danach hinausgeht, entscheidet dieselbe Funktion in beiden Pfaden —
    // mit dem Wissen, ob seit dem Hinweis ein Werkzeug lief.
    assert.match(
      quelle,
      /antwortNachNachfassen\(vorNachfassen, rundenText, turnLog\.tools\.length - werkzeugeBeimHinweis\)/,
      `${datei}: "[unveraendert]" wird nicht aufgeloest`,
    );
    // Auch der Abschluss-Aufruf liest den Hinweis mit: das Zeichen faellt dort heraus.
    assert.ok(quelle.includes("ohneUnveraendert("), `${datei}: der Abschluss-Aufruf filtert das Zeichen nicht`);
    // Das Nachfassen nimmt einer gerissenen Frist ihre Wiederholungsrunde nicht weg.
    assert.doesNotMatch(quelle, /extraRunden = 1;/, `${datei}: extraRunden wird ueberschrieben statt erhoeht`);
  }
});

// ── DER VORFALL 29.10.: EINE TRAININGS-BESTAETIGUNG IST KEINE MAHLZEIT ─────
//
// Sabrina: "Bis auf die Krafteinheit am Montag habe ich alles nachholen
// gemacht. Am Dienstag war ja mein Ruhetag. Also Plan nicht ändern." Der Coach
// trug den Lauf von gestern ein (log_training) und bestaetigte es; dazu sein
// Esstipp nach Handmass. Das blosse Wort "Kohlenhydrat" zaehlte als Naehrwert,
// und die Nachfass-Runde ersetzte die Bestaetigung durch "Ich habe von dir
// gerade keine Mahlzeit notiert". Die Antworten unten sind nachgebaut — die
// echte der zweiten Runde ist nirgends gespeichert.

const SABRINA = "Bis auf die Krafteinheit am Montag habe ich alles nachholen gemacht. Am Dienstag war ja mein Ruhetag. Also Plan nicht ändern.";

test("29.10.: Trainings-Bestaetigung plus Esstipp nach Handmass ist keine Essens-Behauptung", () => {
  for (const antwort of [
    "Danke, Sabrina — das Joggen von gestern habe ich nachgetragen. Der Plan bleibt, wie er ist. Heute: 40 Min Gehen am Morgen, abends 30 Min Athletik. Zwischen den Einheiten eine halbe Faust Kohlenhydrat mit etwas Protein.",
    "Notiert, der Plan bleibt.\n\nEssen heute: mittags deine Reste mit einer Handfläche Protein und einer Faust Kohlenhydraten.",
    "Eingetragen ✓ — und Kalorien zählen musst du heute nicht.",
  ]) {
    assert.equal(behauptetErfassung(antwort), false, antwort);
    assert.equal(mussEssenNachfassen({ athletenText: SABRINA, antwortText: antwort, gelaufeneWerkzeuge: ["log_training"] }), false, antwort);
  }
});

test("29.10., Fynn: 'die Einheit ist drin' auf die hochgeladene Einheit loest kein Nachfassen aus", () => {
  // Derselbe Abend, ein zweites Konto: "Hab dir ja sogar eine einheit
  // hochgeladen diesmal vom fussballtraining." An ihn ging nach dem Nachfassen
  // "Nichts einzutragen, weil noch keine Mahlzeit genannt wurde. Also: was
  // gibt's jetzt?". Die erste Antwort ist nicht gespeichert, nachgebaut im
  // Ton seines Verlaufs.
  const antwort =
    "Stimmt, die Einheit ist drin — 86 Minuten auf dem Platz, 79 TSS, und die RPE 3 habe ich eingetragen.\n\n" +
    "Jetzt noch eine Portion mit Kohlenhydraten und eine Handfläche Protein, damit die Speicher für morgen stehen.";
  const n = antwort.toLowerCase();
  assert.ok(/\bist drin\b/.test(n) && /kohlenhydrat/.test(n), "vor dem 29.10. haette das angeschlagen");
  assert.equal(
    mussEssenNachfassen({ athletenText: "Hab dir ja sogar eine einheit hochgeladen diesmal vom fussballtraining.", antwortText: antwort, gelaufeneWerkzeuge: [] }),
    false,
  );
});

test("eine Empfehlung mit Satz ist kein erfasster Naehrwert", () => {
  for (const antwort of [
    "Lauf notiert. Nimm beim Longrun 30–60 g Kohlenhydrate pro Stunde mit.",
    "Eingetragen. Dein Ziel bleibt 1.6 g Protein je kg Körpergewicht.",
    "Erfasst: 10 km in 58 Minuten. Du brauchst heute rund 2'400 kcal am Tag.",
    "Eingetragen. Gel: 25 g KH/h.",
  ]) {
    assert.equal(behauptetErfassung(antwort), false, antwort);
  }
});

test("echte Erfassungs-Antworten bleiben Behauptungen — auch mit Schweizer Zahlen, Spannen und ausgeschriebenen Gramm", () => {
  for (const antwort of [
    "Erfasst! Rösti mit Spiegelei, ~650 kcal. Damit stehst du heute bei rund 2'160 kcal.",
    "Ist drin: Müesli 380–420 kcal, 14 g Protein.",
    "Nachgetragen — Banane und Riegel, zusammen 52 g KH.",
    "Eingetragen: rund 40 Gramm Protein und 80 Gramm Kohlenhydrate.",
  ]) {
    assert.equal(behauptetErfassung(antwort), true, antwort);
  }
});

test("eine Leerzeile zwischen 'Erfasst!' und der Liste mit den Werten schaltet das Netz nicht ab (Pruefer-Befund 29.10.)", () => {
  // Die Antwort vom 13.09., wie sie mit Markdown vor einer Aufzaehlung aussieht.
  // Mit einer Absatz-Grenze fiel sie durch, und die Mahlzeit ginge wieder verloren.
  for (const antwort of [
    "Das ist ein richtig guter Recovery-Teller! 🍽️ Erfasst mit dieser Schätzung:\n\n" +
      "- **Cordon bleu** (~200 g): 520 kcal, 38 g Protein\n- **2 Kartoffeln** (~220 g): 190 kcal, 38 g KH\n\n" +
      "Damit stehst du heute bei rund **2160 kcal**.",
    "Erfasst! 🍝\n\n**Mittagessen:**\n- **Carbonara mit Schinken** (Schüssel, ~400 g): 720 kcal, 55 g KH, 35 g Protein",
    "Alles klar, ist eingetragen:\n\n- Carbonara: 720 kcal",
    "Erfasst! 📸\n\n**Pasta mit Poulet**\n- 720 kcal",
  ]) {
    assert.equal(behauptetErfassung(antwort), true, antwort);
    assert.equal(essNachfassGrund({ athletenText: "", antwortText: antwort, gelaufeneWerkzeuge: [] }), "behauptet", antwort);
  }
});

test("essNachfassGrund unterscheidet erzaehlt und behauptet", () => {
  assert.equal(
    essNachfassGrund({ athletenText: "Ich hatte zum Mittagessen Pasta", antwortText: "Klingt gut.", gelaufeneWerkzeuge: [] }),
    "erzaehlt",
  );
  assert.equal(
    essNachfassGrund({ athletenText: "Cordom bleu, 3 stück kürbis", antwortText: "Erfasst, 700 kcal.", gelaufeneWerkzeuge: [] }),
    "behauptet",
  );
  assert.equal(
    essNachfassGrund({ athletenText: SABRINA, antwortText: "Nachgetragen, der Plan bleibt. Eine Faust Kohlenhydrat am Mittag.", gelaufeneWerkzeuge: ["log_training"] }),
    null,
  );
  assert.equal(
    essNachfassGrund({ athletenText: "Ich hatte zum Mittagessen Pasta", antwortText: "Erfasst, 700 kcal.", gelaufeneWerkzeuge: ["log_meal"] }),
    null,
  );
});

test("die Athleten-Nachricht erreicht das Mahlzeiten-Werkzeug", () => {
  // Ohne sie kann der Loesch-Riegel nicht wissen, ob der Athlet es verlangt
  // hat — er wuerde dann JEDE Loeschung ablehnen.
  const dispatch = readFileSync(new URL("../lib/coachTools.ts", import.meta.url), "utf8");
  assert.match(dispatch, /executeMealTool\(userId, toolUse\.input as MealToolInput, athletenText\)/);
  // Seit dem 28.09.2026 rufen beide Chat-Schleifen ueber dispatchMitBeilagen
  // (Dateien an die Antwort, lib/chatMarker.ts) — die Nachricht muss auch
  // durch diese Stufe hindurch.
  assert.match(dispatch, /trenneBeilagen\(await dispatchCoachTool\(userId, toolUse, athletenText(?:, anhang)?\)\)/, "dispatchMitBeilagen reicht die Nachricht weiter");
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(quelle, /dispatchMitBeilagen\([^,)]+,\s*toolUse,\s*[^,)]+(?:\?\?\s*"")?,\s*beilagen(?:, [\w.]+ > 0)?\)/, `${datei}: reicht die Nachricht nicht durch`);
  }
});
