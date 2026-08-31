// Phase 1: aus der Einstellung wird Ton.
//
// Die wichtigste Zusage steht ganz unten und heisst REGRESSION: alle
// Bestandskonten stehen auf partner/mittel (Migration 0078), und die beiden
// zusammen muessen den Ton ergeben, den der Coach vorher hatte. Sonst aendert
// Phase 1 fuer jeden bestehenden Athleten das Verhalten, ohne dass er etwas
// eingestellt hat.
//
// Der zweite Block prueft die Trennung: der Basisblock des System-Prompts —
// der Teil mit dem geteilten 1h-Cache-Breakpoint — muss ueber ALLE
// Kombinationen byte-identisch bleiben. Auf OpenRouter, wo die Bloecke heute
// zu einem String zusammengefuegt werden, ist das folgenlos; scharf wird es in
// dem Moment, in dem jemand ueber /admin oder COACH_CHAT_MODEL zurueck auf
// Anthropic schaltet. Der Test schuetzt also den dokumentierten Not-Schalter.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COACH_STYLES,
  REPLY_LENGTHS,
  STIL_TEXTE,
  LAENGEN_TEXTE,
  stilSuffix,
  stilFuer,
  PFLICHT_UNBERUEHRT,
} from "../lib/coachStil.ts";
import { coachSystemBlocks, coachSystemPrompt } from "../lib/coach.ts";

test("jeder Charakter und jede Laenge hat einen Text", () => {
  for (const s of COACH_STYLES) {
    assert.ok(STIL_TEXTE[s]?.trim().length > 40, `Text fuer ${s} fehlt oder ist zu duenn`);
  }
  for (const l of REPLY_LENGTHS) {
    assert.ok(LAENGEN_TEXTE[l]?.trim().length > 20, `Text fuer ${l} fehlt oder ist zu duenn`);
  }
});

test("die drei Charaktere unterscheiden sich wirklich", () => {
  const texte = COACH_STYLES.map((s) => STIL_TEXTE[s]);
  assert.equal(new Set(texte).size, 3, "zwei Charaktere haben denselben Text");
  // Und sie treffen ihre Rolle — auf der TON-Achse, nicht auf der
  // Entscheidungs-Achse: director ist direkt und benennt Risiken, partner ist
  // warm, companion nimmt Druck raus. Wer hier eine Formulierung ergaenzt, die
  // regelt WER entscheidet, faellt im Test darunter durch.
  assert.match(STIL_TEXTE.director, /Direkt statt warm/i);
  assert.match(STIL_TEXTE.director, /Risiken/i);
  assert.match(STIL_TEXTE.partner, /Warm, aber nicht kitschig/i);
  assert.match(STIL_TEXTE.companion, /ohne Druck/i);
  // Die Waerme-Achse muss sich zwischen den Enden wirklich umdrehen.
  assert.ok(/direkt/i.test(STIL_TEXTE.director) && !/^Warm/i.test(STIL_TEXTE.director));
  assert.ok(/warm/i.test(STIL_TEXTE.companion));
});

test("die drei Laengen unterscheiden sich wirklich", () => {
  const texte = REPLY_LENGTHS.map((l) => LAENGEN_TEXTE[l]);
  assert.equal(new Set(texte).size, 3, "zwei Laengen haben denselben Text");
  const suffixe = REPLY_LENGTHS.map((l) => stilSuffix({ style: "partner", length: l, approach: "balanced" }));
  assert.equal(new Set(suffixe).size, 3, "die Laenge schlaegt nicht bis in den Suffix durch");
});

test("kurz kuerzt die Prosa, aber NICHT die Werkzeug-Aufrufe", () => {
  // Ein mitten im JSON abgeschnittener Werkzeug-Aufruf liefert WEDER Text NOCH
  // eine Aenderung — genau die Fehlerklasse, die diesem Projekt schon einmal
  // tagelang Planaenderungen gekostet hat.
  //
  // Der Vorbehalt stand zuerst nur in "kurz". Die Pruefung hat gezeigt, dass
  // er dort zu eng sitzt: er schuetzte die Werkzeuge, aber nicht die
  // Pflichtansagen — und "lang" braucht ihn genauso, weil auch dort ein
  // Charakter die Ausfuehrung nicht verhandeln darf. Jetzt in jedem Suffix.
  assert.match(stilSuffix({ style: "partner", length: "kurz", approach: "balanced" }), /Werkzeug/i);
  assert.match(stilSuffix({ style: "director", length: "lang", approach: "balanced" }), /Werkzeug/i);
});

test("DIE TRENNUNG: kein Stil-Text steht im gecachten Basisblock", () => {
  // Die erste Fassung dieses Tests verglich neunmal coachSystemBlocks(...)[0]
  // mit sich selbst — und konnte damit gar nicht fehlschlagen: `basis` wird
  // aus Modul-Konstanten gebaut und benutzt den suffix-Parameter nirgends.
  // Ein Test, der Sicherheit ueber eine Eigenschaft erzeugt, die er nicht
  // misst, ist schlimmer als keiner. Geprueft wird jetzt das, worauf es
  // ankommt: dass die charakterabhaengigen Texte NICHT im geteilten
  // 1h-Cache-Eintrag landen.
  const basis = coachSystemBlocks("")[0];
  assert.ok(basis.cache_control, "der Basisblock muss den 1h-Breakpoint tragen");
  for (const style of COACH_STYLES) {
    assert.ok(
      !basis.text.includes(STIL_TEXTE[style]),
      `der Charakter-Text "${style}" steht im gecachten Basisblock — damit zersplittert der geteilte Eintrag.`,
    );
  }
  for (const length of REPLY_LENGTHS) {
    if (length === "mittel") continue; // steht bewusst als Standard im Basisblock
    assert.ok(!basis.text.includes(LAENGEN_TEXTE[length]), `der Laengen-Text "${length}" steht im Basisblock`);
  }

  // Und der Stil kommt als eigener Block OHNE eigenen Breakpoint dazu.
  let geprueft = 0;
  for (const style of COACH_STYLES) {
    for (const length of REPLY_LENGTHS) {
      const bloecke = coachSystemBlocks(stilSuffix({ style, length, approach: "balanced" }));
      assert.equal(bloecke.length, 2);
      assert.equal(bloecke[0].text, basis.text, `Basisblock weicht ab bei ${style}/${length}`);
      assert.equal(bloecke[1].cache_control, undefined, "der Stil-Block darf keinen eigenen Breakpoint bekommen");
      assert.match(bloecke[1].text, /## Wie du auftrittst/);
      geprueft++;
    }
  }
  assert.equal(geprueft, 9);
});

test("REGRESSION: der Standard-Ton BLEIBT im Basisblock", () => {
  // Der erste Entwurf hatte diese vier Saetze aus dem Basisblock ENTFERNT und
  // in den Suffix verschoben. Das war ein Fehler mit Ansage: den Suffix
  // bekommen nur die zwei Chat-Kanaele — Morgengruss, Post-Workout und
  // Gesundheitsalarm rufen coachSystemBlocks() ohne ihn. Fuer sie waeren die
  // Saetze ersatzlos geloescht gewesen, nicht verschoben. Gefunden von der
  // adversarischen Pruefung am 31.08.2026.
  for (const satz of [
    "Warm aber nicht kitschig",
    "Laenge nach Frage, kein Limit und kein Aufblasen",
    "normalerweise hoechstens zwei",
    "Fortschritte konkret feiern",
  ]) {
    assert.ok(
      coachSystemPrompt.includes(satz),
      `"${satz}" fehlt im Basisblock — die drei proaktiven Kanaele verlieren ihn damit ersatzlos.`,
    );
  }
});

test("REGRESSION: partner + mittel sagt dasselbe wie der Standard-Ton", () => {
  // Alle Bestandskonten stehen auf partner/mittel. Der Suffix ersetzt den
  // Standard-Ton — er muss also dieselben Aussagen tragen, sonst aendert
  // Phase 1 das Verhalten von Athleten, die nie etwas eingestellt haben.
  const suffix = stilSuffix(stilFuer(null)); // null => die Standardwerte
  for (const satz of [
    "Warm, aber nicht kitschig",
    "Fortschritte feierst du konkret",
    "hoechstens zwei",
    "Laenge nach Frage, kein Limit und kein Aufblasen",
  ]) {
    assert.ok(suffix.includes(satz), `"${satz}" fehlt im Standard-Suffix`);
  }
});

test("die Ersetzung ist ausgesprochen, nicht der Position ueberlassen", () => {
  // Ohne diesen Satz stuenden zwei Laengenangaben unaufgeloest nebeneinander
  // ("kein Limit" im Basisblock gegen "zwei bis vier Saetze" im Suffix).
  assert.match(coachSystemPrompt, /## Wie du auftrittst", ERSETZT er/);
  assert.match(coachSystemPrompt, /RANGFOLGE/);
  // Die Rangfolge muss alle vier konkurrierenden Quellen benennen.
  for (const teil of ["## Anweisungen des Athleten", "## Kurzfassung", "Kanal", "## Wie du auftrittst"]) {
    assert.ok(coachSystemPrompt.includes(teil), `die Rangfolge nennt "${teil}" nicht`);
  }
});

test("KERNZUSAGE: jeder Suffix traegt den Vorbehalt fuer Pflichtansagen", () => {
  // Der schwerste Befund der Pruefung: der Basisblock verlangt bei
  // Ueberlastungsurteil REDUZIEREN die AUSFUEHRUNG per Werkzeug. Ein
  // Charakter, der "die Wahl lassen" sagt, veraendert damit die Zeile in
  // planned_workouts — die Trainingsentscheidung haenge dann am Tonfall.
  for (const style of COACH_STYLES) {
    for (const length of REPLY_LENGTHS) {
      const s = stilSuffix({ style, length, approach: "balanced" });
      assert.ok(s.includes(PFLICHT_UNBERUEHRT), `${style}/${length} traegt den Vorbehalt nicht`);
    }
  }
  assert.match(PFLICHT_UNBERUEHRT, /per Werkzeug ausfuehrst/);
  assert.match(PFLICHT_UNBERUEHRT, /ungefragt ansprechen/);
  assert.match(PFLICHT_UNBERUEHRT, /Sicherheitsansage/);
});

test("KERNZUSAGE: kein Charakter regelt, WER entscheidet oder ob ausgefuehrt wird", () => {
  // "Wer entscheidet, wer vorschlaegt" stand im ersten Entwurf ausdruecklich
  // als Charakter-Achse im Auftragsdokument. Das war falsch: es ist eine
  // Entscheidungs-Achse, keine Ton-Achse. Belegt an zwei Stellen —
  // coach.ts:471 verlangt bei REDUZIEREN die Ausfuehrung, gating.ts liefert
  // bei R-15/R-16 bewusst ein ANGEBOT statt einer Anweisung.
  const verboten = [
    "entscheiden darf er",
    "die Wahl",
    "Auswahlliste",
    "Moeglichkeiten",
    "richtest dich nach seinem Alltag",
    "erzwing",
  ];
  for (const style of COACH_STYLES) {
    for (const wort of verboten) {
      assert.ok(
        !STIL_TEXTE[style].toLowerCase().includes(wort.toLowerCase()),
        `"${wort}" steht in ${style} — das regelt die Entscheidung, nicht den Ton.`,
      );
    }
  }
  // Gegenprobe: die Liste trifft den urspruenglichen, fehlerhaften Wortlaut.
  assert.ok(
    verboten.some((w) => "Du zeigst ihm die Moeglichkeiten — entscheiden darf er.".toLowerCase().includes(w.toLowerCase())),
    "die Verbotsliste haette den urspruenglichen Fehler nicht gefangen",
  );
});

test("was universal ist, BLEIBT im Basisblock", () => {
  // Sprache, Ehrlichkeit und Sicherheit sind keine Stilfrage — sie duerfen
  // nicht in einen charakterabhaengigen Teil rutschen.
  for (const satz of [
    "Hochdeutsch, per Du",
    "KEIN Dialekt",
    '"ss" statt "ß"',
    "Zuerst auf das Erlebte reagieren",
    "nenn die echten Werte",
    "Uebertraining und zu ambitionierte Ziele klar ansprechen",
  ]) {
    assert.ok(coachSystemPrompt.includes(satz), `"${satz}" fehlt im Basisblock`);
  }
  // Und keiner dieser Saetze darf in einem Stil-Text auftauchen.
  for (const s of COACH_STYLES) {
    assert.ok(!STIL_TEXTE[s].includes("Hochdeutsch"), `${s} wiederholt eine universale Regel`);
    assert.ok(!STIL_TEXTE[s].includes("Uebertraining"), `${s} traegt eine Sicherheitsregel — die gehoert in den Basisblock`);
  }
});

test("die Erste-Person-Regel steht im Basisblock — sie gilt fuer jeden Charakter", () => {
  // Steht im Suffix spaeter "Du heisst Ada" (Phase 4), ist "Ada hat den
  // Longrun verschoben" ein realistisches Modellverhalten. Die Gegenregel
  // gehoert deshalb dorthin, wo sie unabhaengig vom Charakter gilt.
  assert.match(coachSystemPrompt, /ersten Person/i);
  assert.match(coachSystemPrompt, /nie ueber dich selbst in der dritten/i);
});

test("die Vorrangregel steht im Basisblock und nennt den Block so, wie er im Kontext heisst", () => {
  // Bis Phase 1 zitierte der Prompt "Anweisungen an den Coach" — eine
  // Zeichenfolge, die im Kontext nirgends vorkommt (dort heisst der Block
  // "## Anweisungen des Athleten"). Das Modell musste die Verbindung selbst
  // herstellen.
  assert.ok(coachSystemPrompt.includes("## Anweisungen des Athleten"));
  assert.ok(!coachSystemPrompt.includes('"Anweisungen an den Coach"'));
  assert.match(coachSystemPrompt, /STICHT dein eingestelltes Auftreten/);
});

test("VERDRAHTUNG: in beiden Kanaelen steht der Stil VOR der Budget-Drossel", () => {
  // Die Drossel muss den Laengen-Text stechen koennen — sonst hebelt eine
  // Stileinstellung die Kostenbremse aus. Geprueft am Quelltext, weil die
  // Reihenfolge dort entsteht.
  for (const datei of ["../app/api/coach/route.ts", "../lib/chatbot.ts"]) {
    const q = readFileSync(new URL(datei, import.meta.url), "utf8");
    const stil = q.indexOf("stilSuffix(stilFuer(profile))");
    // Die VERWENDUNG suchen, nicht die Import-Zeile: die steht ganz oben und
    // laege immer vor dem Stil. (Erste Fassung dieses Tests ist genau darueber
    // gefallen — der Code war richtig, die Messung nicht.)
    const drossel = q.indexOf("routing.kurz ? KURZFASSEN_SUFFIX");
    assert.ok(stil > 0, `${datei}: der Stil ist gar nicht verdrahtet`);
    assert.ok(drossel > 0, `${datei}: die Verwendung von KURZFASSEN_SUFFIX nicht gefunden`);
    assert.ok(stil < drossel, `${datei}: der Stil steht NACH der Budget-Drossel — sie kann ihn dann nicht mehr stechen`);
  }
});

test("VERDRAHTUNG: die Messroute misst den Prompt, den der Athlet wirklich bekommt", () => {
  const q = readFileSync(new URL("../app/api/internal/measure/route.ts", import.meta.url), "utf8");
  assert.ok(
    !/coachSystemBlocks\(\)/.test(q),
    "die Messroute ruft coachSystemBlocks() ohne Suffix — sie wiese damit einen Prefix aus, den kein Athlet bekommt",
  );
});

test("der Stil kostet wenig — die Zahl steht hier, damit ein Zuwachs auffaellt", () => {
  // Grob nach der Konvention der Messroute: Zeichen / 3.6.
  const groessen = COACH_STYLES.flatMap((style) =>
    REPLY_LENGTHS.map((length) => stilSuffix({ style, length, approach: "balanced" }).length),
  );
  const max = Math.max(...groessen);
  // 800 -> 900 am 31.08., als die Namen dazukamen: der Suffix traegt jetzt
  // "Du heisst Kai — sag das, wenn er dich fragt ...". Das sind rund 30
  // Tokens pro Nachricht, und sie sind der Preis dafuer, dass der Coach
  // ueberhaupt einen Namen hat.
  //
  // Die Grenze wandert nur mit einer Begruendung. Wer sie das naechste Mal
  // anhebt, soll erst nachsehen, ob der Zuwachs wirklich noetig ist — der
  // Suffix geht bei JEDER Nachricht mit und liegt hinter allen Cache-Grenzen,
  // wird also nie gecacht.
  assert.ok(max < 900, `der groesste Stil-Suffix hat ${max} Zeichen (~${Math.round(max / 3.6)} Tokens) — das ist mehr als geplant`);
});
