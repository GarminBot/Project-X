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

const { behauptetWiedereinstieg, phasenWiderspruch, phasenNachfassHinweis } = await import("../lib/engines/phasenBehauptung.ts");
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
  assert.match(hinweis, /manage_memory 'forget'/);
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
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(s, /const phase = nachgefasst\s*\?\s*null\s*:\s*await pruefePhasenBehauptung\(rundenText, \(\) =>\s*wiedereinstiegAus\(\s*activities\.map\(\(a\) => a\.date\),\s*todayIsoZurich\(\),\s*\),\s*\);/, datei);
    assert.match(s, /\(planOffen \|\| essOffen \|\| skelett \|\| speicher \|\| phase\)/, datei);
    assert.match(s, /nachfassGrund\(\{ planOffen, essGrund, skelett, speicher, phase \}\)/, datei);
    assert.match(s, /nachfassNotiz\(\{ planOffen, essGrund, skelett, speicher, phase \}\)/, datei);
  }
});
