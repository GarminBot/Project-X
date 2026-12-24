// Was der Coach ihm in den letzten sechs Stunden schon gesagt hat (R-141, Auftrag «Gespraech und
// Glaubwuerdigkeit», 24.12.2026): dieselben Werte der Nacht und derselbe Essens-Hinweis kommen nicht
// noch einmal. Rein, ohne Datenbank; der Morgengruss selbst steht in tests/gespraechsStand.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { essenBesprochen, luckeBesprochen, nachtBesprochen, nachtwerteIm, nochNichtGenannt, ohneSchonGenanntes, schonGenannt, schonGenanntZeile, vonHeute, wertGenannt } =
  await import("../lib/engines/besprochen.ts");

const ZONE = "Europe/Zurich";
const um = (tag, uhr) => new Date(`2026-12-${tag}T${uhr}:00+01:00`);
const er = (tag, uhr, content) => ({ role: "user", content, createdAt: um(tag, uhr) });
const coach = (tag, uhr, content) => ({ role: "assistant", content, createdAt: um(tag, uhr) });
const JETZT = um(10, "09:00");
const NACHT = { sleepHours: 7.4, restingHr: 52, hrv: 61 };
const werte = (text) => nachtwerteIm(text).map((w) => `${w.art} ${w.wert}`);

test("welche Werte der Nacht ein Text nennt", () => {
  for (const [text, soll] of [
    ["7.4 h Schlaf, Score 81, Ruhepuls 52, HRV 61.", ["schlaf 7.4", "score 81", "ruhepuls 52", "hrv 61"]],
    ["Du hast 7 h 24 geschlafen.", ["schlaf 7.4"]],
    ["Schlaf 7:24, das ist mehr als sonst.", ["schlaf 7.4"]],
    ["Geschlafen hast du rund 8 Stunden.", ["schlaf 8.0"]],
    // Die Zahl davor gehoert zum Ruhepuls, nicht zum Schlaf.
    ["Ruhepuls 46, Schlaf 9.7 h.", ["schlaf 9.7", "ruhepuls 46"]],
    // Ein Vergleich dahinter ist kein zweiter Wert.
    ["Dein Ruhepuls liegt bei 52, deine Norm ist 49.", ["ruhepuls 52"]],
    ["Der Lauf ging 45 Min bei Puls 141.", []],
    ["Schlaf ist heute das Wichtigste.", []],
    ["Um 22:30 gehst du heute ins Bett.", []],
  ]) assert.deepEqual(werte(text), soll, text);
});

test("genannt zaehlt sechs Stunden lang und nur, was der Coach gesagt hat", () => {
  const zeilen = [coach(10, "02:59", "HRV 61."), coach(10, "07:00", "7 h 24 Schlaf, Ruhepuls 52."), er(10, "07:05", "Meine Uhr zeigt HRV 61"), coach(10, "08:00", "Schlaf 7.4 h, wie gesagt.")];
  assert.deepEqual(schonGenannt(zeilen, JETZT), [{ art: "schlaf", wert: "7.4" }, { art: "ruhepuls", wert: "52" }]);
  assert.equal(wertGenannt(zeilen, "ruhepuls", 52, JETZT), true);
  assert.equal(wertGenannt(zeilen, "ruhepuls", 53, JETZT), false);
  assert.equal(wertGenannt(zeilen, "schlaf", 7.48, JETZT), true, "eine Zehntelstunde ist kein neuer Wert");
  assert.equal(wertGenannt(zeilen, "hrv", 61, JETZT), false, "das sagte die Uhr, und vor mehr als sechs Stunden der Coach");
  assert.match(schonGenanntZeile(zeilen, JETZT), /in den letzten 6 Stunden schon genannt.*: Schlaf 7\.4 h, Ruhepuls 52\.$/);
  assert.equal(schonGenanntZeile([], JETZT), null);
});

test("die Nacht ist besprochen, wenn zwei ihrer Werte gefallen sind, oder der einzige", () => {
  const nach = (text, nacht = NACHT) => nachtBesprochen([coach(10, "08:00", text)], nacht, JETZT);
  assert.equal(nach("7.4 h Schlaf und Ruhepuls 52, das passt."), true);
  assert.equal(nach("Trotz Ruhepuls 52 bleibt der Lauf locker."), false, "ein Wert nebenbei ist kein Gespraech ueber die Nacht");
  assert.equal(nach("7.4 h Schlaf, das passt.", { sleepHours: 7.4, restingHr: null, hrv: null }), true, "mehr gibt es nicht zu sagen");
  assert.equal(nach("6.1 h Schlaf und Ruhepuls 58."), false, "das war eine andere Nacht");
  assert.equal(nach("7.4 h Schlaf und Ruhepuls 52.", null), false);
});

test("was gestern stand, zaehlt fuer die Nacht von heute nicht", () => {
  const zeilen = [coach(10, "22:30", "Ruhepuls 52, HRV 61."), coach(11, "00:20", "Schlaf gut.")];
  const frueh = um(11, "04:00");
  assert.equal(nachtBesprochen(zeilen, NACHT, frueh), true, "Gegenprobe: sechs Stunden reichen bis gestern Abend");
  assert.deepEqual(vonHeute(zeilen, frueh, ZONE).map((z) => z.content), ["Schlaf gut."]);
  assert.equal(nachtBesprochen(vonHeute(zeilen, frueh, ZONE), NACHT, frueh), false);
  // In New York ist es dann noch gestern.
  assert.equal(vonHeute(zeilen, frueh, "America/New_York").length, 2);
});

test("ein nachgereichter oder korrigierter Wert bleibt neu", () => {
  const zahlen = ["Schlaf 7.4 h (Schnitt 7.1)", "Schlafscore 81", "Ruhepuls 52 (Schnitt 50)", "HRV 61 ms (Schnitt 58)"];
  const zeilen = [coach(10, "07:00", "7.4 h Schlaf und Ruhepuls 55.")];
  assert.deepEqual(nochNichtGenannt(zahlen, zeilen, JETZT), ["Ruhepuls 52 (Schnitt 50)", "HRV 61 ms (Schnitt 58)"]);
  assert.deepEqual(nochNichtGenannt(zahlen, [coach(10, "07:00", "7.4 h Schlaf, Ruhepuls 52, HRV 61.")], JETZT), [], "der Schlafscore allein ist keine Neuigkeit");
});

test("wiederholt der fertige Text zwei genannte Werte, faellt der Satz weg", () => {
  const zeilen = [coach(10, "08:00", "7.4 h Schlaf, Ruhepuls 52, HRV 61, das ist eine gute Nacht.")];
  const nach = (text) => ohneSchonGenanntes(text, zeilen, JETZT);
  assert.equal(nach("Guten Morgen. Zur Vollständigkeit: 7.4 h Schlaf und Ruhepuls 52. Heute stehen 45 Minuten locker im Plan, am Abend wird es kühl."), "Guten Morgen. Heute stehen 45 Minuten locker im Plan, am Abend wird es kühl.");
  const einer = "Guten Morgen. Mit Ruhepuls 52 passt der lockere Lauf heute, am Abend wird es kühl.";
  assert.equal(nach(einer), einer, "ein einzelner Wert mit anderem Inhalt darf stehen");
  const neu = "Guten Morgen. Nachgereicht: Ruhepuls 49 und HRV 64. Heute stehen 45 Minuten locker im Plan.";
  assert.equal(nach(neu), neu, "andere Werte sind neu");
  // Auch mit genug Text daneben: ein einzelner Wert, und ein bekannter neben einem neuen.
  const lang = " Am Abend wird es kühl, nimm eine Jacke mit und geh früh los. Der Weg am Fluss ist wieder offen.";
  for (const satz of ["Mit Ruhepuls 52 passt der lockere Lauf heute.", "Ruhepuls 52 und HRV 64, die HRV ist nachgereicht."])
    assert.equal(nach(satz + lang), satz + lang, satz);
  assert.equal(nach("Ruhepuls 52 und HRV 61, wie gesagt." + lang), lang.trim(), "Gegenprobe: zwei bekannte fallen");
  const nur = "7.4 h Schlaf und Ruhepuls 52.";
  assert.equal(nach(nur), nur, "ganz leer wird keine Nachricht");
});

test("ging es eben ums Essen?", () => {
  const ja = [
    [coach(10, "08:00", "Iss vor dem Lauf eine Banane.")],
    [er(10, "07:30", "Zmorge: Müesli mit Joghurt"), coach(10, "07:31", "Ist eingetragen.")],
  ];
  for (const z of ja) assert.equal(essenBesprochen(z, JETZT), true, z[0].content);
  for (const z of [
    [er(10, "07:30", "Zmorge: Müesli mit Joghurt")],
    [coach(10, "02:00", "Iss vor dem Lauf eine Banane.")],
    [er(10, "07:30", "Bin gelaufen"), coach(10, "07:31", "Stark, der Puls blieb ruhig.")],
  ]) assert.equal(essenBesprochen(z, JETZT), false, z[0].content);
});

test("dass heute Energie fehlt, sagt der Coach einmal", () => {
  assert.equal(luckeBesprochen([coach(10, "08:00", "Dir fehlen heute noch rund 60 g Kohlenhydrate.")], JETZT), true);
  assert.equal(luckeBesprochen([coach(10, "08:00", "Iss heute noch eine Portion Reis.")], JETZT), true);
  assert.equal(luckeBesprochen([coach(10, "08:00", "Das Müesli ist eingetragen.")], JETZT), false);
  assert.equal(luckeBesprochen([er(10, "08:00", "Mir fehlen noch 60 g Kohlenhydrate")], JETZT), false, "das sagte er");
  assert.equal(luckeBesprochen([coach(10, "02:00", "Dir fehlen heute noch rund 60 g Kohlenhydrate.")], JETZT), false);
});
