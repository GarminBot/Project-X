// Ein Text, der nicht in sein Feld passt, endet an einer sauberen Stelle (lib/textKuerzen.ts).
//
// Anlass (28.12.2026): der Ernaehrungsplan schnitt beim Zeichen ab. In 27 von 69 Plaenen stand ein
// halbes Wort oder eine offene Klammer, einmal auch in der Nachricht am Morgen. Die Saetze hier sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";

const { sauberGekuerzt } = await import("../lib/textKuerzen.ts");

const kuerzt = (text, max, soll, mindestens) => {
  assert.ok(text.length > max, `«${text}» passt in ${max} Zeichen, der Fall prueft nichts`);
  assert.equal(sauberGekuerzt(text, max, mindestens), soll);
};

test("Was passt, bleibt Zeichen fuer Zeichen stehen", () => {
  for (const t of ["", "Banane", "Reis mit Bohnen und", "halbes Wor"]) assert.equal(sauberGekuerzt(t, t.length), t);
  assert.equal(sauberGekuerzt("Langer Text ohne Grenze", Infinity), "Langer Text ohne Grenze");
});

test("Am liebsten am Satzende, auch wenn es klein weitergeht", () => {
  kuerzt("Am Montag Bohneneintopf dreifach kochen. Am Mittwoch reicht der Rest noch", 60, "Am Montag Bohneneintopf dreifach kochen.");
  kuerzt("Griessbrei für zwei Tage ansetzen (Milch, Zimt). griessbrei ohne kochen", 60, "Griessbrei für zwei Tage ansetzen (Milch, Zimt).");
  kuerzt("Reicht der Rest für morgen? Sonst nochmals Hirse kochen", 40, "Reicht der Rest für morgen?");
});

test("Der Punkt einer Abkuerzung, eines Datums oder in einer Klammer ist kein Satzende", () => {
  kuerzt("Hirsotto in rund 20 Min. Garzeit, dann zugedeckt ruhen lassen", 45, "Hirsotto in rund 20 Min. Garzeit.".slice(0, -1));
  kuerzt("Saisonfrüchte nehmen (z. B. Quitten oder Kaki), das passt gut", 50, "Saisonfrüchte nehmen (z. B. Quitten oder Kaki)");
  kuerzt("Zum Backen Obst nehmen, z. B. Quitten oder Birnen", 40, "Zum Backen Obst nehmen");
  kuerzt("Für das Rennen am 14. Februar schon jetzt genug Riegel kaufen", 44, "Für das Rennen am 14. Februar schon jetzt");
  kuerzt("Bowl mit Gemüse (Randen? nein, Fenchel und Lauch), dazu ein Spiegelei", 55, "Bowl mit Gemüse (Randen? nein, Fenchel und Lauch)");
});

test("Ohne ganzen Satz: vor dem Teilsatz, dem Einschub oder der Klammer", () => {
  kuerzt("Polenta mit Pilzen, dazu 250 g gekochte Bohnen", 34, "Polenta mit Pilzen");
  kuerzt("Hirsepfanne mit Lauch und Ei — doppelte Portion für morgen", 48, "Hirsepfanne mit Lauch und Ei");
  kuerzt("Saibling im Ofen mit Fenchel (rund 25 Minuten bei 180 Grad)", 45, "Saibling im Ofen mit Fenchel");
  kuerzt("Polenta mit gebratenen Pilzen, dazu Saibling im Ofen (rund 25 Minuten bei 180 Grad)", 65, "Polenta mit gebratenen Pilzen, dazu Saibling im Ofen");
  // Die Menge bleibt beim Lebensmittel.
  kuerzt("Hirse mit Lauch, Saibling (150 g) frisch vom Markt am Samstag", 45, "Hirse mit Lauch, Saibling (150 g)");
});

test("In der Klammer faellt nur der letzte Teil weg, und sie geht wieder zu", () => {
  kuerzt("Ofengemüse (Fenchel, Lauch, Pastinaken, 2 EL Rapsöl) mit Hirse", 45, "Ofengemüse (Fenchel, Lauch, Pastinaken)");
});

test("Sonst am letzten ganzen Wort, ohne haengendes «und», «mit» oder «250 g»", () => {
  kuerzt("Bohneneintopf mit Hirse und Kräuterquark", 30, "Bohneneintopf mit Hirse");
  kuerzt("Kartoffelstock mit Saibling und 250 g Fenchelgemüse", 40, "Kartoffelstock mit Saibling");
  kuerzt("Nach dem Lauf (gleich danach viel Trinken einplanen)", 40, "Nach dem Lauf");
});

test("Steht das Wichtige vorn, zaehlt schon ein frueher Teilsatz", () => {
  const t = "12:15 — die kleine Zwischenmahlzeit vor den beiden Einheiten";
  kuerzt(t, 40, "12:15", 0.05);
  kuerzt(t, 40, "12:15 — die kleine Zwischenmahlzeit");
});

test("Endete der ganze Text mit einem Punkt, endet auch der gekuerzte so", () => {
  kuerzt("Am Dienstag Dal doppelt kochen, am Freitag Eintopf doppelt, der Rest ist Aufwärmen.", 65, "Am Dienstag Dal doppelt kochen, am Freitag Eintopf doppelt.");
});

// Die Zusage selbst, bei jeder Laenge: nie laenger als das Feld, nie mitten im Wort, keine offene Klammer.
test("Bei jeder Laenge: nie mitten im Wort, nie eine offene Klammer, nie zu lang", () => {
  const texte = [
    "Griessbrei für zwei Tage ansetzen (2 Gläser: je 50 g Griess, 100 g Quark, Milch, ½ Birne, Zimt). griessbrei ohne kochen am Vorabend.",
    "Saibling (oder Forelle) in Folie mit 250 g Kartoffeln, 200 g Fenchel, 1 EL Rapsöl, Zitrone (ca. 25 Min. bei 180 Grad) — Rest für morgen",
    "Hirse am 14. Februar vorkochen, z. B. mit Lauch; das reicht bis Mittwoch. Am Donnerstag dann Reste? Nein: frisch kochen (20 Min.), dazu Salat.",
  ];
  let geprueft = 0;
  for (const t of texte) {
    for (let max = 20; max < t.length; max++) {
      const k = sauberGekuerzt(t, max);
      const wo = `bei ${max}: «${k}»`;
      assert.ok(k.length > 0 && k.length <= max, wo);
      assert.equal((k.match(/\(/g) ?? []).length, (k.match(/\)/g) ?? []).length, wo);
      const rumpf = k.replace(/[).]+$/, "");
      assert.ok(t.startsWith(rumpf), wo);
      assert.doesNotMatch(t[rumpf.length] ?? " ", /[\p{L}\d]/u, wo);
      assert.doesNotMatch(k, /[\s,;:(—–-]$/, wo);
      geprueft++;
    }
  }
  assert.ok(geprueft > 300);
});

test("Ein einziges Wort, laenger als das Feld: hier geht es nicht anders", () => {
  assert.equal(sauberGekuerzt("Donaudampfschifffahrt", 10), "Donaudampf");
});
