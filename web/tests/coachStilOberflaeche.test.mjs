// Phase 4: die Auswahl auf /profil.
//
// Der erste Test hier hat einen echten Fehler gefangen, den weder Typecheck
// noch Lint sehen konnten: die Karte lag im FALSCHEN Formular. /profil hat
// zwei — updateProfile (Stammdaten) und submitAthleteKnowledgeAction
// (Wissen und Anweisungen). Die Karte stand im zweiten, das Speichern war im
// ersten: das Formular liess sich absenden, meldete Erfolg, und die Auswahl
// war weg. Aufgefallen ist es erst beim Klicken im Browser.
//
// Zweitens waere das falsche Formular auch inhaltlich falsch gewesen:
// submitAthleteKnowledgeAction stoesst eine PLAN-NEUPLANUNG an. Eine
// Tonaenderung haette damit zwei Wochen Trainingsinhalt neu schreiben lassen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COACH_STYLES,
  REPLY_LENGTHS,
  TRAINING_APPROACHES,
  COACH_STIL_ANZEIGE,
  REPLY_LENGTH_ANZEIGE,
  TRAINING_APPROACH_ANZEIGE,
} from "../lib/coachStil.ts";

// ZWEI Dateien seit dem 15.09.2026: Wer dich begleitet, wie ausfuehrlich und
// die Anweisungen stehen im Coach-Chat (components/coach/CoachEinstellungen.tsx),
// der Trainingsansatz weiterhin auf /profil — er steuert das Training, nicht
// den Bot. Die Zusagen dieses Tests gelten fuer die jeweilige Stelle; die
// Feldnamen bleiben dieselben, weil beide dieselbe Server Action rufen.
const profil = readFileSync(new URL("../app/profil/page.tsx", import.meta.url), "utf8");
const coachPanel = readFileSync(new URL("../components/coach/CoachEinstellungen.tsx", import.meta.url), "utf8");
const seite = profil + "\n" + coachPanel;
const aktionen = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");

test("die Auswahl wird auch wirklich geschrieben", () => {
  // ── DIESELBE ZUSAGE, ANDERE MECHANIK ────────────────────────────────────
  //
  // Frueher lagen die Radios in <form action={updateProfile}>, und der Test
  // pruefte ihre POSITION zwischen Formular-Anfang und -Ende. Seit dem
  // 04.09.2026 gibt es dieses Formular nicht mehr: jede Aenderung ruft
  // patchProfil mit dem Namen ihres Feldes. Die Zusage ist unveraendert —
  // was hier steht, muss gespeichert werden —, nur haengt sie jetzt am
  // Feldnamen statt an der Position.
  for (const feld of ["coachStyle", "replyLength", "trainingApproach"]) {
    assert.match(seite, new RegExp(`feld="${feld}"`), `${feld} steht nicht mehr auf der Seite`);
    assert.match(aktionen, new RegExp(`case "${feld}"`), `patchProfil behandelt ${feld} nicht — es wuerde still nicht gespeichert`);
  }

  // Und der Riegel dahinter: der default-Zweig zwingt den Compiler, jedes
  // Feld der Union zu behandeln. Ohne ihn faellt ein vergessener Fall durch
  // und meldet trotzdem Erfolg.
  assert.match(aktionen, /const unbehandelt: never = feld;/, "die Vollstaendigkeitspruefung fehlt");
});

test("die Server Action liest beide Felder und faellt weich zurueck", () => {
  const actions = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");
  const block = actions.slice(actions.indexOf("export async function updateProfile"), actions.indexOf("export async function generateLinkCode"));
  assert.match(block, /loeseCoachStyle\(formData\.get\("coachStyle"\)/);
  assert.match(block, /loeseReplyLength\(formData\.get\("replyLength"\)/);
  assert.match(block, /loeseTrainingApproach\(formData\.get\("trainingApproach"\)/);
  // Aufloesen, nicht werfen: ein manipuliertes Formular darf das Speichern der
  // uebrigen Felder nicht mitreissen — anders als bei sport/level, wo eine
  // falsche Angabe eine echte Fehlermeldung verdient.
  assert.ok(!/coachStyle[\s\S]{0,120}throw new Error/.test(block));
});

test("jeder Wert hat einen Anzeigenamen — sonst fehlt eine Karte", () => {
  assert.equal(COACH_STIL_ANZEIGE.length, COACH_STYLES.length);
  assert.equal(REPLY_LENGTH_ANZEIGE.length, REPLY_LENGTHS.length);
  for (const id of COACH_STYLES) {
    const e = COACH_STIL_ANZEIGE.find((x) => x.id === id);
    assert.ok(e, `kein Anzeigename fuer ${id}`);
    assert.ok(e.name.length > 1 && e.beschreibung.length > 20, `${id}: Name oder Beschreibung zu duenn`);
  }
  for (const id of REPLY_LENGTHS) assert.ok(REPLY_LENGTH_ANZEIGE.find((x) => x.id === id), `kein Anzeigename fuer ${id}`);
  assert.equal(TRAINING_APPROACH_ANZEIGE.length, TRAINING_APPROACHES.length);
  for (const id of TRAINING_APPROACHES) assert.ok(TRAINING_APPROACH_ANZEIGE.find((x) => x.id === id), `kein Anzeigename fuer ${id}`);
});

test("der Trainingsansatz sagt das GEGENTEIL — er aendert etwas, nur nicht die Grenzen", () => {
  // Bei den Charakteren steht "das aendert nur den Ton". Hier waere derselbe
  // Satz falsch: der Ansatz aendert sehr wohl den Plan. Ohne diese Zeile liest
  // sich "Maximal" als Schalter, der die Ueberlastungserkennung abstellt.
  assert.match(seite, /nicht die Grenzen/);
  assert.match(seite, /auch auf .Maximal. reduziert/);
  // Und ehrlich ueber den Zeitpunkt: ueber das Formular greift die Neuplanung
  // erst beim naechsten Aufbau, nicht sofort wie ueber das Werkzeug.
  assert.match(seite, /beim nächsten Aufbau/);
});

test("der Ansatz ist planungsrelevant — sonst merkt der Plan nichts davon", () => {
  // repo.ts setzt settingsChangedAt nur fuer Felder aus PLAN_RELEVANT, und
  // plan-review liest genau diesen Zeitstempel. Fehlt der Ansatz dort, wirkt
  // der Regler auf /profil bis zum Turnus-Ablauf gar nicht — das Formular
  // haette dann einen Knopf ohne Wirkung.
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  const i = repo.indexOf("const PLAN_RELEVANT");
  assert.ok(i > 0, "PLAN_RELEVANT nicht gefunden");
  assert.match(repo.slice(i, i + 220), /"trainingApproach"/, "trainingApproach fehlt in PLAN_RELEVANT");
  // Und die Vergleichsabfrage muss die Spalte auch lesen, sonst ist der
  // Vergleich immer wahr und jede Profil-Speicherung kostet einen Neuaufbau.
  assert.match(repo, /trainingApproach: athleteProfiles\.trainingApproach/);
});

test("KEINE Trainingsaggressivitaet in der Auswahl", () => {
  // Die Bildvorlage koppelt "AGGRESSIVE / BALANCED / EASY PUSH" an den
  // Charakter. Bei uns ist das eine eigene Achse (training_approach). Die
  // Zeile hier anzuzeigen wuerde etwas versprechen, das der Charakter nicht
  // tut — genau die Vermischung, die die Pruefung am 31.08. als kritischen
  // Befund zurueckgewiesen hat.
  for (const e of COACH_STIL_ANZEIGE) {
    assert.ok(
      !/push|aggressiv|intensit|volumen|hart|locker/i.test(e.beschreibung),
      `"${e.id}" verspricht eine Trainingswirkung: ${e.beschreibung}`,
    );
  }
  assert.ok(!/AGGRESSIVE PUSH|BALANCED PUSH|EASY PUSH/i.test(seite));
});

test("die Karte sagt dem Athleten, was NICHT passiert", () => {
  // Ohne diesen Satz liest sich die Auswahl wie eine Trainingseinstellung.
  assert.match(seite, /Das ändert nur den Ton/);
  assert.match(seite, /bei denselben Daten bekommst du dieselbe Empfehlung/);
  // Und der Vorrang des Freitexts, damit die beiden Felder sich nicht
  // stumm widersprechen.
  assert.match(seite, /Vorrang vor dem eingestellten Auftreten/);
});

test("die Namen stehen an EINER Stelle und speisen auch den Prompt", async () => {
  // Vier Stellen, nicht drei: die Auswahl auf /profil, der Prompt-Suffix
  // ("Du heisst Kai"), die Werkzeug-Beschreibung (damit "ich haette lieber
  // Mila" verstanden wird) und der Werkzeug-Katalog (damit der Coach das
  // Werkzeug ueberhaupt findet). Alle vier lesen aus COACH_STIL_ANZEIGE —
  // zwei Listen wuerden auseinanderlaufen, und der Coach hiesse in der
  // Oberflaeche anders als in seiner eigenen Vorstellung.
  const { nameFuerStil, stilSuffix, NAMEN_ZUORDNUNG } = await import("../lib/coachStil.ts");
  for (const e of COACH_STIL_ANZEIGE) {
    assert.equal(nameFuerStil(e.id), e.name);
    const suffix = stilSuffix({ style: e.id, length: "mittel", approach: "balanced" });
    assert.ok(suffix.includes(`Du heisst ${e.name}`), `der Suffix nennt den Namen ${e.name} nicht`);
    assert.ok(NAMEN_ZUORDNUNG.includes(`${e.name} = ${e.id}`), `die Zuordnung kennt ${e.name} nicht`);
  }
  // Das Werkzeug muss die Zuordnung ausgeben, sonst haelt der Coach einen
  // genannten Namen fuer einen Tippfehler.
  const w = readFileSync(new URL("../lib/settingsTool.ts", import.meta.url), "utf8");
  assert.match(w, /NAMEN_ZUORDNUNG/, "die Werkzeug-Beschreibung nennt die Namen nicht");
});

test("die Erste-Person-Regel steht im BASISBLOCK, nicht im Suffix", async () => {
  // Sie gilt fuer jeden Charakter — im Suffix wuerde sie den geteilten Cache
  // zersplittern. Und sie wird mit den Namen erst scharf: ein Modell mit
  // gegebenem Namen rutscht gern in die dritte Person ("Kai hat den Longrun
  // verschoben"), und die Ich-Form war eine ausdrueckliche Vorgabe.
  const c = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(c, /ersten Person von dir/, "die Regel fehlt im Basisblock");
  assert.match(c, /wenn du einen Namen traegst/, "die Regel deckt den Namensfall nicht ab");

  const { stilSuffix } = await import("../lib/coachStil.ts");
  const suffix = stilSuffix({ style: "director", length: "mittel", approach: "balanced" });
  assert.ok(!/ersten Person/.test(suffix), "die Regel steht doppelt — im Suffix kostet sie bei jeder Nachricht Tokens");
});

test("die Anzeigenamen tragen echte Umlaute", () => {
  // Die Prompt-Texte bleiben bewusst transliteriert (sie gehen ans Modell);
  // was der Athlet LIEST, darf das nicht. "Rueckschlag" stand hier schon.
  // Bewusst eine Liste konkreter Formen statt eines cleveren Musters: "ue"
  // steckt auch in "Umschweife" und "neu", ein allgemeines Muster waere
  // dauernd falsch-positiv und wuerde beim ersten Fehlschlag entschaerft
  // statt befolgt.
  const transliteriert = /Rueck|ueber|fuer|koenn|waer|maess|schlaege|aendert|naechst|zusaetz|Uebung|taeg/;
  for (const e of COACH_STIL_ANZEIGE) {
    assert.ok(!transliteriert.test(e.beschreibung), `${e.id}: transliterierter Umlaut im Anzeigetext — "${e.beschreibung}"`);
    assert.ok(!transliteriert.test(e.name), `${e.id}: transliterierter Umlaut im Namen`);
  }
  for (const e of REPLY_LENGTH_ANZEIGE) {
    assert.ok(!transliteriert.test(e.name), `${e.id}: transliterierter Umlaut im Namen`);
  }
});
