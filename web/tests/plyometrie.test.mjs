// R-67 / Abschnitt 8.6 — Plyometrie-Stufen, Bodenkontakte, Stufenwechsel.

import test from "node:test";
import assert from "node:assert/strict";

import {
  PLYO_STUFEN,
  STUFENWECHSEL_MIN_WOCHEN,
  STUFENWECHSEL_MIN_WOCHEN_MASTERS,
  istPlyoEinheit,
  kontakteAus,
  plyoBlock,
  plyoLage,
  plyoRahmen,
  plyoStufeAus,
} from "../lib/plyometrie.ts";

test("die Stufen tragen die Kontaktzahlen aus 8.6", () => {
  assert.equal(PLYO_STUFEN[1].kontakteMax, null, "8.6 nennt fuer Stufe 1 keine Zahl — dann wird keine geprueft");
  assert.equal(PLYO_STUFEN[2].kontakteMax, 60);
  assert.equal(PLYO_STUFEN[3].kontakteMax, 100);
});

test("Rahmen: Einsteiger nur 1-2, Masters langsamer, Stufe 3 nicht gesperrt", () => {
  assert.equal(plyoRahmen({ level: "einsteiger", alter: 30 }).maxStufe, 2);
  assert.equal(plyoRahmen({ level: "amateur", alter: 30 }).maxStufe, 3);
  assert.equal(plyoRahmen({ level: "amateur", alter: 30 }).wechselNachWochen, STUFENWECHSEL_MIN_WOCHEN);
  const m = plyoRahmen({ level: "amateur", alter: 55 });
  assert.equal(m.maxStufe, 3, "Masters werden nicht bevormundet — Stufe 3 bleibt moeglich");
  assert.equal(m.wechselNachWochen, STUFENWECHSEL_MIN_WOCHEN_MASTERS);
  assert.match(m.hinweis, /Sehnengewebe/);
});

test("Erkennung am Text — und die Fehlalarm-Fallen", () => {
  assert.equal(istPlyoEinheit("Athletik", "Plyometrie Stufe 2, 50 Bodenkontakte"), true);
  assert.equal(istPlyoEinheit("Sprungseil und Landungen"), true);
  assert.equal(istPlyoEinheit("Huerdenspruenge niedrig"), true);
  assert.equal(istPlyoEinheit("Kraft Grunduebungen 3x5"), false);
  assert.equal(istPlyoEinheit("Longrun 90 Min"), false);
  assert.equal(plyoStufeAus("Stufe 2, 50 Bodenkontakte"), 2);
  assert.equal(plyoStufeAus("Plyo ohne Angabe"), null);
  assert.equal(kontakteAus("Stufe 2, 50 Bodenkontakte"), 50);
  assert.equal(kontakteAus("80 Kontakte einbeinig"), 80);
  assert.equal(kontakteAus("6x800m"), null);
});

test("Lage aus dem Verlauf: hoechste Stufe, Wochen darin, Wechsel erst nach der Frist", () => {
  const rahmen = plyoRahmen({ level: "amateur", alter: 30 });
  const heute = "2026-09-14";
  const verlauf = [
    { date: "2026-08-10", title: "Athletik", detail: "Plyo Stufe 1, Landungen" },
    { date: "2026-08-24", title: "Athletik", detail: "Plyo Stufe 2, 40 Bodenkontakte" },
    { date: "2026-09-07", title: "Athletik", detail: "Plyo Stufe 2, 50 Bodenkontakte" },
    { date: "2026-09-10", title: "Longrun", detail: "" },
  ];
  const l = plyoLage(verlauf, heute, rahmen);
  assert.equal(l.stufe, 2);
  assert.equal(l.wochenInStufe, 3);
  assert.equal(l.wechselErlaubt, true);

  // Erst eine Woche in Stufe 2: kein Wechsel.
  const frisch = plyoLage([{ date: "2026-09-08", title: "Plyo Stufe 2, 40 Bodenkontakte" }], heute, rahmen);
  assert.equal(frisch.wochenInStufe, 0);
  assert.equal(frisch.wechselErlaubt, false);

  // Auf der hoechsten erlaubten Stufe gibt es keinen Wechsel mehr.
  const oben = plyoLage([{ date: "2026-08-01", title: "Plyo Stufe 3, 80 Kontakte" }], heute, rahmen);
  assert.equal(oben.wechselErlaubt, false);

  // Kein Verlauf: null — der Block sagt dann "mit Stufe 1 beginnen".
  assert.equal(plyoLage([], heute, rahmen), null);
  // Aelter als acht Wochen zaehlt nicht mehr.
  assert.equal(plyoLage([{ date: "2026-06-01", title: "Plyo Stufe 3" }], heute, rahmen), null);
});

test("der Block nennt Stufe, Frische-Regel und die Dosierungsgroesse", () => {
  const rahmen = plyoRahmen({ level: "amateur", alter: 30 });
  const ohne = plyoBlock(rahmen, null);
  assert.match(ohne, /Stufe 1 beginnen/);
  assert.match(ohne, /FRISCH/);
  assert.match(ohne, /Bodenkontakte/);
  const mit = plyoBlock(rahmen, { stufe: 2, wochenInStufe: 3, wechselErlaubt: true });
  assert.match(mit, /Stufe 3 ist zeitlich moeglich/);
  assert.match(mit, /beschwerdefrei/);
  const einsteiger = plyoBlock(plyoRahmen({ level: "einsteiger", alter: 30 }), null);
  assert.match(einsteiger, /Hoechste erlaubte Stufe: 2/);
});
