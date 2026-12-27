// Sechster Anlass zum Nachfassen: die Antwort behauptet einen laufenden
// Wiedereinstieg, den es gerechnet nicht gibt (lib/engines/phasenBehauptung.ts).
//
// Anlass (Audit Erich, 10.11.2026, F1/F9): der Coach begruendete den einen
// Qualitaetsreiz pro Woche mit dem "Wiedereinstieg" — das Wort kam aus zwei
// Gedaechtnis-Eintraegen vom August, der Athlet hatte seit Mai keine Pause von 14
// Tagen. Nichts pruefte die Aussage gegen die Trainingstage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { ausblickOhneWiedereinstieg, behauptetWiedereinstieg, phasenWiderspruch, phasenNachfassHinweis, phasenTextOhneWiedereinstieg } = await import("../lib/engines/phasenBehauptung.ts");
const { pruefePhasenBehauptung, nachfassNotiz, nachfassGrund, NACHFASS_SCHLUSS } = await import("../lib/engines/nachfassen.ts");
const { wiedereinstiegAus } = await import("../lib/wiedereinstieg.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-11";
const alleZweiTage = (von, bis) => {
  const t = [];
  for (let i = bis; i <= von; i += 2) t.push(shiftIsoDate(HEUTE, -i));
  return t;
};
const KEINER = wiedereinstiegAus(alleZweiTage(190, 0), HEUTE);
const LAEUFT = wiedereinstiegAus([...alleZweiTage(60, 26), ...alleZweiTage(4, 0)], HEUTE);
const PAUSE = wiedereinstiegAus(alleZweiTage(60, 20), HEUTE);

test("was als Behauptung zaehlt: der Athlet SEI im Wiedereinstieg", () => {
  for (const satz of [
    "Du bist noch im Wiedereinstieg, deshalb bleibt es bei einem Reiz pro Woche.",
    "Wegen deines Wiedereinstiegs halten wir die Intensität bewusst zurück.",
    "In der Wiedereinstiegsphase gilt die Verteilung 2:2.",
    "Der Wiedereinstieg läuft noch bis Mitte Dezember.",
    "Als Wiedereinsteiger brauchst du zuerst Volumen.",
    "Dein Wiedereinstieg ist noch nicht abgeschlossen, darum nur ein Qualitätstag.",
    "Das war Absicht: im Wiedereinstieg kommt zuerst der Umfang.",
  ]) {
    assert.ok(behauptetWiedereinstieg(satz), satz);
  }
});

test("was KEINE Behauptung ist: Verneinung, Vergangenes, eine Regel, zitierte Worte", () => {
  for (const satz of [
    "Du bist nicht mehr im Wiedereinstieg.",
    "Ein Wiedereinstieg ist gerechnet nicht aktiv, du trainierst seit Mai durch.",
    "Der Wiedereinstieg ist abgeschlossen, jetzt gilt der normale Zyklus.",
    "Im August warst du im Wiedereinstieg, das ist vorbei.",
    "Nach einer Pause von 14 Tagen würde ein Wiedereinstieg beginnen.",
    "Wenn du zwei Wochen pausierst, beginnt der Wiedereinstieg bei 60 % des Umfangs.",
    "Du schreibst «ich bin doch noch im Wiedereinstieg» — dazu habe ich nachgerechnet.",
    'Im Gedächtnis stand "Athlet ist im Wiedereinstieg", das habe ich entfernt.',
    "Morgen locker 45 Minuten, übermorgen Schwelle.",
    // Der Konjunktiv ist keine Behauptung (normalisiert "waerst", "wuerdest" — nicht "waere", "wuerde").
    "Wärst du im Wiedereinstieg, würde ich 60 % ansetzen.",
    "Würdest du im Wiedereinstieg stecken, sähe der Plan anders aus.",
    "Hättest du pausiert, wären wir jetzt im Wiedereinstieg.",
  ]) {
    assert.equal(behauptetWiedereinstieg(satz), null, satz);
  }
});

test("Widerspruch nur, wenn gerechnet KEINER laeuft — in der Pause und waehrend er laeuft stimmt die Aussage", () => {
  const antwort = "Das passt so. Du bist noch im Wiedereinstieg, deshalb bleibt es bei einem Reiz pro Woche.";
  const w = phasenWiderspruch(antwort, KEINER);
  assert.equal(w.art, "wiedereinstieg");
  assert.equal(w.zitat, "Du bist noch im Wiedereinstieg, deshalb bleibt es bei einem Reiz pro Woche.");
  assert.match(w.stand, /^Nicht aktiv\. In den aufgezeichneten Einheiten .* keine Trainingspause von 14 Tagen oder mehr\.$/);
  assert.doesNotMatch(w.stand, /gilt NUR, wenn/, "der Stand ohne die angehaengte Regel");
  assert.equal(LAEUFT.lage, "laeuft");
  assert.equal(phasenWiderspruch(antwort, LAEUFT), null);
  assert.equal(PAUSE.lage, "pause");
  assert.equal(phasenWiderspruch(antwort, PAUSE), null);
  assert.equal(phasenWiderspruch("Morgen locker.", KEINER), null);

  const hinweis = phasenNachfassHinweis(w);
  assert.match(hinweis, /Du schreibst: "Du bist noch im Wiedereinstieg/);
  assert.match(hinweis, /gerechnet aus den Trainingstagen gilt aber: Nicht aktiv\./);
  assert.match(hinweis, /Schreib die Antwort ohne diese Begruendung neu/);
  // Kein Loeschauftrag: bei einem Fehlalarm haette er einen gueltigen Eintrag getroffen. Ueberholte
  // Notizen laufen von selbst ab (lib/engines/episodisch.ts).
  assert.doesNotMatch(hinweis, /forget|manage_memory/);
});

test("die Pruefung liest den Stand nur, wenn die Antwort das Wort nennt — und behauptet nichts, wenn er nicht lesbar ist", async () => {
  let gelesen = 0;
  const lade = () => {
    gelesen++;
    return KEINER;
  };
  assert.equal(await pruefePhasenBehauptung("Morgen locker 45 Minuten.", lade), null);
  assert.equal(gelesen, 0);
  assert.ok(await pruefePhasenBehauptung("Du bist noch im Wiedereinstieg.", lade));
  assert.equal(gelesen, 1);
  assert.equal(
    await pruefePhasenBehauptung("Du bist noch im Wiedereinstieg.", () => {
      throw new Error("Datenbank weg");
    }),
    null,
  );
});

test("der Nachsatz und die Spur kennen den neuen Anlass", () => {
  const phase = phasenWiderspruch("Du bist noch im Wiedereinstieg.", KEINER);
  const notiz = nachfassNotiz({ planOffen: null, essGrund: null, phase });
  assert.match(notiz, /gerechnet aus den Trainingstagen gilt aber/);
  assert.ok(notiz.endsWith(NACHFASS_SCHLUSS), "der Schluss mit [unveraendert] steht einmal am Ende");
  assert.equal(nachfassGrund({ planOffen: null, essGrund: null, phase }), "phase");
  assert.equal(nachfassGrund({ planOffen: true, essGrund: null, phase }), "plan+phase");
});

test("beide Chat-Schleifen pruefen die Behauptung — gegen dieselben Einheiten, aus denen der Kontext gebaut ist", () => {
  for (const [datei, konto] of [["../lib/chatbot.ts", "userId"], ["../app/api/coach/route.ts", "user.sub"]]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    // Der kurze Wiedereinstieg aus denselben Einheiten, die Fundamentphase aus dem Profil
    // NACH den Werkzeugen des Zuges (frisch gelesen) und denselben Trainingstagen. Seit dem
    // 27.12.2026 liest auch der kurze Wiedereinstieg dieses Profil: haelt der Coach im selben
    // Zug fest, dass es keine Pause war (ohnePauseBis), gilt es schon fuer diese Pruefung.
    const k = konto.replace(".", "\\.");
    assert.match(
      s,
      new RegExp(
        String.raw`const phase = nachgefasst\s*\?\s*null\s*:\s*await pruefePhasenBehauptung\(rundenText, async \(\) => \{\s*` +
          String.raw`const profil = await getAthleteProfile\(${k}\);\s*const trainingsTage = activities\.map\(\(a\) => a\.date\);\s*return \{\s*` +
          String.raw`\.\.\.wiedereinstiegAus\(trainingsTage, todayIsoZurich\(\), profil\.fundament\?\.ohnePauseBis \?\? null\),\s*` +
          String.raw`fundament: fundamentStandFuerPruefung\(\{ profile: profil, heute: todayIsoZurich\(\), trainingsTage \}\),\s*\};\s*\}\);`,
      ),
      datei,
    );
    // Seit dem 15.11.2026 mit dem siebten Anlass (lib/engines/beschwerdeBehauptung.ts),
    // seit dem 23.12.2026 mit dem achten (lib/ausgabeFilter.ts) und dem neunten (lib/aussagenPruefung.ts).
    assert.match(s, /if \(!nachgefasst && \([^)]*\bphase\b[^)]*\)\)/, datei);
    assert.match(s, /nachfassGrund\(\{[^}]*\bphase\b[^}]*\}\)/, datei);
    assert.match(s, /nachfassNotiz\(\{[^}]*\bphase\b[^}]*\}\)/, datei);
  }
});

test("reichen die Daten nicht weit genug zurueck, wird dem Athleten nicht widersprochen", () => {
  // Ein Konto mit drei Wochen Verlauf: ob davor zwei Jahre Pause lagen, wissen die Daten nicht.
  const jung = wiedereinstiegAus(alleZweiTage(20, 0), HEUTE);
  assert.equal(jung.lage, "keiner");
  assert.equal(jung.datenKurz, true);
  assert.equal(phasenWiderspruch("Du bist noch im Wiedereinstieg, deshalb bleibt es locker.", jung), null);
});

test("Phasen-Label und Makro-Ausblick des Neuaufbaus behaupten keinen Wiedereinstieg, den es gerechnet nicht gibt", () => {
  const ohne = (label, focus = "") => phasenTextOhneWiedereinstieg({ label, focus }, KEINER);
  assert.deepEqual(ohne("Wiedereinstieg – Grundlagenaufbau", "Umfang zuerst. Wiedereinstieg: Intensität zurückhalten. Kraft bleibt."), {
    label: "Grundlagenaufbau",
    focus: "Umfang zuerst. Kraft bleibt.",
  });
  assert.equal(ohne("Wiedereinstiegsphase").label, "Aufbau", "bleibt nichts uebrig, heisst die Phase Aufbau");
  assert.equal(ohne("Aufbau (Wiedereinstieg)").label, "Aufbau");
  assert.equal(ohne("Aufbau nach Wiedereinstieg").label, "Aufbau nach", "ein Rest bleibt lesbar stehen — das Wort ist weg");
  // Andere Texte bleiben dieselben Objekte, auch weitere Felder (weekOffset im Makro-Ausblick).
  const lit = { weekOffset: 1, label: "LIT-Woche", focus: "Grundlage" };
  assert.equal(phasenTextOhneWiedereinstieg(lit, KEINER), lit);
  assert.equal(phasenTextOhneWiedereinstieg({ weekOffset: 2, label: "Wiedereinstieg", focus: "" }, KEINER).weekOffset, 2);
  // Laeuft einer, besteht eine Pause oder reichen die Daten nicht: der Text stimmt oder ist nicht pruefbar.
  const text = { label: "Wiedereinstieg", focus: "Wiedereinstieg bei 60 %." };
  assert.equal(phasenTextOhneWiedereinstieg(text, LAEUFT), text);
  assert.equal(phasenTextOhneWiedereinstieg(text, PAUSE), text);
  assert.equal(phasenTextOhneWiedereinstieg(text, wiedereinstiegAus(alleZweiTage(20, 0), HEUTE)), text);
  // Verdrahtet: der Neuaufbau schreibt Phase und Ausblick durch diese Pruefung.
  const s = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(s, /const f = netz\.fundament;/, "die Fundamentphase aus demselben Pruef-Kontext wie das Netz");
  assert.match(s, /phasenTextOhneWiedereinstieg\(result\.currentPhase, w, f\)/);
  assert.match(s, /result\.macroOutlook\.map\(\(m\) => phasenTextOhneWiedereinstieg\(m, w, f\)\)/);
  // Seit dem 17.11.2026 mit dem Montag der Woche, die das Label meint (plan_phase_woche) — der Anker bleibt "stand".
  assert.match(s, /await recordRegenerationOutcome\(userId, null, phase, ausblick, stand, wochenMontag\(von\) === von \? von : null\);/);
  const netz = readFileSync(new URL("../lib/wochenvertragNetz.ts", import.meta.url), "utf8");
  assert.match(netz, /fundament: pruef\.fundament \}/, "das Netz gibt die Steuerung seines Pruef-Kontexts zurueck");
  assert.match(netz, /wiedereinstieg: null, fundament: null \}/, "und ohne Rechnung keine");
});

// ── DIE FUNDAMENTPHASE (11.11.2026) ─────────────────────────────────────────

const { behauptetFundamentphase } = await import("../lib/engines/phasenBehauptung.ts");
const { fundamentStandFuerPruefung } = await import("../lib/fundament.ts");

const LANG_WIEDER = { laeuft: true, art: "wiedereinstieg" };
const NEULING = { laeuft: true, art: "einsteiger" };
const KEINE = { laeuft: false, art: null };

test("was als Behauptung einer Fundamentphase zaehlt: der Athlet SEI in ihr", () => {
  for (const satz of [
    "Du bist noch in der Fundamentphase, deshalb nur eine Schwelleneinheit.",
    "In deiner Vorsichtsphase halten wir die Intensität zurück.",
    "Wegen deiner Fundamentphase bleibt es bei der linearen Steigerung.",
    "Die Fundamentphase läuft noch bis Ende Januar.",
    "Deine Vorsichtsphase ist noch nicht abgeschlossen.",
    "Während der Fundamentphase gibt es keinen Blockzyklus.",
  ]) {
    assert.ok(behauptetFundamentphase(satz), satz);
  }
});

test("was KEINE Behauptung einer Fundamentphase ist: das Wort allein, Verneinung, Vergangenes, Bedingung, Zitat", () => {
  for (const satz of [
    // Der einzige Satz der Produktion mit dem Wort (gemessen am 11.11.2026), sinngemaess.
    "Die Fundamentphase hast du selbst an Markern festgemacht: Schlaf und HRV.",
    "Wir legen jetzt ein solides Fundament für den Frühling.",
    "Das Fundament ist die Grundlage, darauf baut die Schwelle auf.",
    "Du bist nicht in einer Fundamentphase.",
    "Die Fundamentphase läuft nicht mehr, seit Montag gilt der normale Zyklus.",
    "Deine Fundamentphase ist abgeschlossen.",
    "Die Vorsichtsphase hast du hinter dir.",
    "Wärst du in der Fundamentphase, gäbe es nur eine Schwelle pro Woche.",
    "Wenn du länger als zwölf Wochen pausierst, beginnt eine Fundamentphase.",
    "Du schreibst «ich bin doch in der Fundamentphase» — dazu habe ich nachgerechnet.",
    "Morgen locker 45 Minuten.",
  ]) {
    assert.equal(behauptetFundamentphase(satz), null, satz);
  }
  // Dieselbe Verneinung NACH dem Wort gilt jetzt auch beim Wiedereinstieg.
  assert.equal(behauptetWiedereinstieg("Der Wiedereinstieg läuft nicht mehr, du trainierst wieder voll."), null);
  assert.ok(behauptetWiedereinstieg("Der Wiedereinstieg läuft noch bis Mitte Dezember."));
});

test("eine laufende Fundamentphase der Art Wiedereinstieg macht 'du bist im Wiedereinstieg' wahr — die eines Neulings nicht", () => {
  const antwort = "Du bist noch im Wiedereinstieg, deshalb bleibt es bei einem Reiz pro Woche.";
  assert.equal(phasenWiderspruch(antwort, KEINER, LANG_WIEDER), null);
  assert.equal(phasenWiderspruch(antwort, KEINER, NEULING)?.art, "wiedereinstieg");
  assert.equal(phasenWiderspruch(antwort, KEINER, KEINE)?.art, "wiedereinstieg");
  assert.equal(phasenWiderspruch(antwort, KEINER, null)?.art, "wiedereinstieg", "ohne Stand wie bisher");
});

test("eine behauptete Fundamentphase, die gerechnet nicht laeuft, ist ein Widerspruch — ohne Stand wird nichts behauptet", () => {
  const antwort = "Klar. Du bist noch in der Fundamentphase, deshalb nur eine Schwelleneinheit.";
  const w = phasenWiderspruch(antwort, KEINER, KEINE);
  assert.equal(w.art, "fundament");
  assert.equal(w.zitat, "Du bist noch in der Fundamentphase, deshalb nur eine Schwelleneinheit.");
  assert.match(w.stand, /^Es laeuft keine Fundamentphase/);
  assert.equal(phasenWiderspruch(antwort, KEINER, LANG_WIEDER), null);
  assert.equal(phasenWiderspruch(antwort, KEINER, NEULING), null);
  assert.equal(phasenWiderspruch(antwort, KEINER, null), null, "ohne Stand nichts");
  // Ein laufender kurzer Wiedereinstieg aendert an der Fundamentphase nichts.
  assert.equal(phasenWiderspruch(antwort, LAEUFT, KEINE)?.art, "fundament");

  const hinweis = phasenNachfassHinweis(w);
  assert.match(hinweis, /Du schreibst: "Du bist noch in der Fundamentphase/);
  assert.match(hinweis, /gerechnet gilt aber: Es laeuft keine Fundamentphase/);
  assert.match(hinweis, /Block "## Fundamentphase" sie als AKTIV fuehrt, nie aus dem Gedaechtnis oder einem Phasen-Label/);
  assert.match(hinweis, /Schreib die Antwort ohne diese Begruendung neu/);
  assert.doesNotMatch(hinweis, /forget|manage_memory|R-\d/);
  assert.equal(nachfassGrund({ planOffen: null, essGrund: null, phase: w }), "phase");
  assert.ok(nachfassNotiz({ planOffen: null, essGrund: null, phase: w }).endsWith(NACHFASS_SCHLUSS));
});

test("die Pruefung liest den Stand auch fuer das Wort Fundamentphase — und nur dann", async () => {
  let gelesen = 0;
  const lade = (fundament) => () => {
    gelesen++;
    return { ...KEINER, fundament };
  };
  assert.equal(await pruefePhasenBehauptung("Ein solides Fundament für den Frühling.", lade(KEINE)), null);
  assert.equal(gelesen, 0, "das Wort Fundament allein liest nichts");
  assert.equal((await pruefePhasenBehauptung("Du bist in der Fundamentphase.", lade(KEINE)))?.art, "fundament");
  assert.equal(await pruefePhasenBehauptung("Du bist in der Vorsichtsphase.", lade(NEULING)), null);
  assert.equal(await pruefePhasenBehauptung("Du bist noch im Wiedereinstieg.", lade(LANG_WIEDER)), null);
  assert.equal(gelesen, 3);
  // Ein asynchroner Stand (das Profil frisch aus der Datenbank) geht genauso.
  assert.equal((await pruefePhasenBehauptung("Du bist in der Fundamentphase.", async () => ({ ...KEINER, fundament: KEINE })))?.art, "fundament");
});

test("Phasen-Label: laeuft eine Fundamentphase der Art Wiedereinstieg, bleibt das Wort stehen", () => {
  const text = { label: "Wiedereinstieg – Grundlage", focus: "Wiedereinstieg: eine Schwelle pro Woche." };
  assert.equal(phasenTextOhneWiedereinstieg(text, KEINER, LANG_WIEDER), text);
  assert.equal(phasenTextOhneWiedereinstieg(text, KEINER, NEULING).label, "Grundlage");
  assert.equal(phasenTextOhneWiedereinstieg(text, KEINER, null).label, "Grundlage", "ohne Stand wie bisher");
});

test("der Ausblick der letzten Planung faellt ganz weg, wenn er einen Wiedereinstieg nennt, den es nicht gibt", () => {
  const ausblick = [
    { weekOffset: 0, label: "Wiedereinstieg – Grundlage", focus: "" },
    { weekOffset: 1, label: "Aufbau", focus: "Umfang hält an der Grenze von rund 180 Min." },
  ];
  assert.deepEqual(ausblickOhneWiedereinstieg(ausblick, KEINER), [], "auch die Woche ohne das Wort: ihre Zahl haengt an ihm");
  assert.deepEqual(ausblickOhneWiedereinstieg(ausblick, KEINER, NEULING), []);
  // Er laeuft, die Pause besteht, die Daten reichen nicht, oder die Fundamentphase IST einer: alles bleibt stehen.
  for (const [w, f] of [[LAEUFT, null], [PAUSE, null], [wiedereinstiegAus(alleZweiTage(20, 0), HEUTE, null), null], [KEINER, LANG_WIEDER]])
    assert.equal(ausblickOhneWiedereinstieg(ausblick, w, f), ausblick);
  const ohneWort = ausblick.slice(1);
  assert.equal(ausblickOhneWiedereinstieg(ohneWort, KEINER), ohneWort);
  assert.deepEqual(ausblickOhneWiedereinstieg([], KEINER), []);
});

test("der Stand der Fundamentphase fuer die Pruefung: laufend, abgeleitet, beendet, oder schon angekuendigt", () => {
  const setup = new Date("2026-05-04T08:00:00Z");
  const tage = alleZweiTage(150, 0);
  // Ohne Eintrag, Amateur: keine.
  assert.deepEqual(fundamentStandFuerPruefung({ profile: { level: "amateur", setupCompletedAt: setup }, heute: HEUTE, trainingsTage: tage }), KEINE);
  // Ein Einsteiger ohne Eintrag: die Phase ab der Einrichtung (wie im Kontext).
  assert.deepEqual(fundamentStandFuerPruefung({ profile: { level: "einsteiger", setupCompletedAt: setup }, heute: HEUTE, trainingsTage: tage }), NEULING);
  // Gespeichert und laufend.
  const wieder = { art: "wiedereinstieg", beginn: "2026-10-01", quelle: "daten", pauseWochen: 14 };
  assert.deepEqual(fundamentStandFuerPruefung({ profile: { level: "amateur", setupCompletedAt: setup, fundament: wieder }, heute: HEUTE, trainingsTage: tage }), LANG_WIEDER);
  // Beendet: keine mehr.
  const beendet = { ...wieder, ende: { am: "2026-11-02", grund: "kriterien" } };
  assert.deepEqual(fundamentStandFuerPruefung({ profile: { level: "amateur", setupCompletedAt: setup, fundament: beendet }, heute: HEUTE, trainingsTage: tage }), KEINE);
  // Eine lange Pause nach dem Kontostart, die der Kontext schon ankuendigt: gilt als laufend.
  const mitPause = [...alleZweiTage(190, 110), ...alleZweiTage(6, 0)];
  assert.deepEqual(fundamentStandFuerPruefung({ profile: { level: "amateur", setupCompletedAt: new Date("2026-04-20T08:00:00Z") }, heute: HEUTE, trainingsTage: mitPause }), LANG_WIEDER);
});
