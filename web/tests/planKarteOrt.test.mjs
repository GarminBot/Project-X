// Waechter fuer den Ort der Karte auf /plan (19.10.2026) — sie pruefen
// ZUSAGEN, nicht Formulierungen (Muster: tests/planAufbauVerdrahtung.test.mjs).
//
// Gemeldet mit Screenshot: "wenn ich auf eine einheit klicke kommt die detail
// ansicht einfach nach dieser woche … sollte direkt unterhalb der
// angeklickten einheit erscheinen". Seither gilt:
//
//  1. Es gibt genau EINE Karte. Zwei hiessen zwei Aufbauten, die beim Oeffnen
//     je eine Struktur holen, und ein Spieler, der per CSS versteckt trotzdem
//     laedt (EinheitAufbau.tsx).
//  2. In der Agenda (Handy) steht sie im angetippten Tag, unter seiner Zeile —
//     nicht mehr unter der ganzen Woche. Im Band bleibt sie unter der Woche.
//  3. Der Ort haengt daran, WO getippt wurde, nicht an der Bildschirmbreite:
//     ein gedrehtes Handy wechselt bei 768 px zum Band, und eine wandernde
//     Karte laedt ihr Video neu. Ab md blendet deshalb kein Rahmen die offene
//     Karte der Agenda aus.
//  4. Die angetippte Zeile bleibt unter dem Finger, auch wenn weiter oben eine
//     Karte wegfaellt (im Browser gemessen: sonst 931 px Sprung, auch in
//     Chrome) — nachgemessen VOR dem Malen.
//
// Das Verhalten selbst ist im Browser geprueft (Eintrag in CLAUDE-HISTORIE.md);
// die Testsuite startet keinen Browser, also halten diese Waechter die Stellen
// fest, an denen es haengt.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ohneKommentare = (s) =>
  s
    .split("\n")
    .filter((z) => !z.trim().startsWith("//") && !z.trim().startsWith("*") && !z.trim().startsWith("/*") && !z.trim().startsWith("{/*"))
    .join("\n");

const band = ohneKommentare(readFileSync(new URL("../components/plan/Wochenband.tsx", import.meta.url), "utf8"));

/** Eine Funktion von ihrer Signatur bis zur naechsten — der Anker MUSS existieren. */
function funktion(name) {
  const start = band.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `function ${name} nicht gefunden — der Waechter wuerde ins Leere pruefen`);
  const ende = band.indexOf("\nfunction ", start + 1);
  return band.slice(start, ende > start ? ende : undefined);
}

test("1: genau EINE Karte im Wochenband", () => {
  const ausserhalb = band.replace(funktion("Karte"), "");
  const karten = ausserhalb.match(/<Karte\b/g) ?? [];
  assert.equal(karten.length, 1, "eine zweite <Karte> hiesse zwei Aufbauten und einen versteckten Spieler, der trotzdem laedt");
});

test("2: in der Agenda steht die Karte im angetippten Tag, unter seiner Zeile", () => {
  const woche = funktion("Woche");
  const tagZeile = /<TagZeile\b[\s\S]*?\/>/.exec(woche)?.[0];
  assert.ok(tagZeile, "die Agenda muss ihre Tage mit TagZeile zeichnen");
  assert.match(tagZeile, /karte=\{eintrag\.t\.date === tagMitKarte \? karte : null\}/, "nur der angetippte Tag bekommt die Karte");

  const zeile = funktion("TagZeile");
  assert.match(zeile, /<\/div>\s*\{karte\}\s*<\/li>/, "die Karte steht im Tag, nach seiner Zeile");
});

test("2: im Band bleibt die Karte unter der Woche — und nur dort, wo im Band getippt wurde", () => {
  const woche = funktion("Woche");
  const bandListe = woche.indexOf('<ol className="hidden gap-x-2 gap-y-1 md:grid md:grid-cols-7">');
  assert.ok(bandListe >= 0, "das Band nicht gefunden");
  const nachBand = woche.indexOf("{tagMitKarte ? null : karte}");
  assert.ok(nachBand > bandListe, "unter dem Band steht die Karte, wenn nicht in der Agenda getippt wurde");
  assert.equal(woche.split("{tagMitKarte ? null : karte}").length, 2, "genau eine Stelle unter dem Band");
});

test("3: der Ort haengt am Tipp, nicht an der Bildschirmbreite", () => {
  assert.doesNotMatch(band, /from "\.\/breite"|useBreit\(/, "keine Breitenweiche fuer den Ort der Karte");
  const abfragen = band.split("matchMedia(").length - 1;
  const bewegung = band.split('matchMedia("(prefers-reduced-motion: reduce)")').length - 1;
  assert.equal(abfragen, bewegung, "matchMedia nur fuer weniger Bewegung, nicht fuer den Ort der Karte");
  const woche = funktion("Woche");
  assert.match(woche, /const tagMitKarte = gewaehlt && offen\?\.ansicht === "agenda" \? gewaehlt\.t\.date : null;/);
  // Beide Wege sagen, woher der Tipp kam.
  assert.match(woche, /waehle\(key, "agenda", el\)/);
  assert.match(woche, /onClick=\{\(ev\) => waehle\(key, "band", ev\.currentTarget\)\}/);
});

test("3: ab md blendet kein Rahmen die offene Karte der Agenda aus (gedrehtes Handy)", () => {
  const woche = funktion("Woche");
  assert.match(woche, /<ol className=\{tagMitKarte \? "(?![^"]*md:hidden)[^"]*" : "md:hidden"\}>/, "die Agenda ist ab md nur ohne Karte ausgeblendet");

  const zeile = funktion("TagZeile");
  const li = /<li className=\{([^}]*)\}>/.exec(zeile)?.[1];
  assert.ok(li, "das <li> des Tags nicht gefunden");
  assert.match(li, /karte \? "(?![^"]*md:hidden)[^"]*" : "md:hidden"/, "der Tag mit der Karte bleibt ab md sichtbar");
  assert.equal((li.match(/md:hidden/g) ?? []).length, 1, "md:hidden nur im Zweig ohne Karte");
});

test("4: die angetippte Zeile bleibt stehen — nachgemessen vor dem Malen", () => {
  const wurzel = funktion("Wochenband");
  const effekt = /useLayoutEffect\(\(\) => \{[\s\S]*?\}, \[offen\]\);/.exec(wurzel)?.[0];
  assert.ok(effekt, "der Ausgleich gehoert in useLayoutEffect (useEffect malte den Sprung erst)");
  assert.match(effekt, /const verschoben = t\.el\.getBoundingClientRect\(\)\.top - t\.oben;/);
  assert.match(effekt, /window\.scrollBy\(0, verschoben\)/);
  assert.match(wurzel, /tipp\.current = \{ el, oben: el\.getBoundingClientRect\(\)\.top, ansicht \};/, "die Lage wird beim Tipp gemerkt");
  // Die Karte der Agenda reicht sich selbst weiter, nicht nur ihren Schluessel
  // (seit 23.11.2026 eine Tageskarte, EinheitKarte, vorher die Zeile EinheitZeile).
  assert.match(funktion("EinheitKarte"), /onClick=\{\(ev\) => waehle\(ev\.currentTarget\)\}/);
});
