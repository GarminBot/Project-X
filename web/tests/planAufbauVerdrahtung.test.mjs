// Waechter fuer den Aufbau auf /plan (23.09.2026) — sie pruefen ZUSAGEN, nicht
// Formulierungen (siehe tests/uhrSchritteVerdrahtung.test.mjs fuer das Muster).
//
//  1. Der Aufbau kommt aus der EINEN Aufloesung (ladePlanSicht) und aus der
//     gespeicherten Uhr-Struktur — keine zweite Quelle.
//  2. NUR DIE HANDY-FASSUNG aendert sich (Regel seit dem 04.09.2026): die
//     Laptop-Karte zeigt weiter den Text, und das Erzeugen laeuft nur auf
//     schmalen Bildschirmen.
//  3. Erzeugt wird ueber denselben Weg wie beim Push (beschaffeStruktur) —
//     sonst zeigte die Seite etwas anderes, als spaeter auf der Uhr liegt.
//  4. Nichts geht an Google, bevor der Athlet tippt.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .split("\n")
    .filter((z) => !z.trim().startsWith("//") && !z.trim().startsWith("*") && !z.trim().startsWith("/*") && !z.trim().startsWith("{/*"))
    .join("\n");

const plan = ohneKommentare(lies("../lib/plan.ts"));
const klartext = ohneKommentare(lies("../lib/planKlartext.ts"));
const band = ohneKommentare(lies("../components/plan/Wochenband.tsx"));
const aufbauUi = ohneKommentare(lies("../components/plan/EinheitAufbau.tsx"));
const video = ohneKommentare(lies("../components/plan/UebungVideo.tsx"));
const aktion = ohneKommentare(lies("../lib/aufbauActions.ts"));
const gen = ohneKommentare(lies("../lib/watchStepGen.ts"));

/** Ein Ausschnitt ab einem Anker — der Anker MUSS existieren, sonst prueft der Test nichts. */
function ab(quelle, anker, laenge = 2000) {
  const i = quelle.indexOf(anker);
  assert.ok(i >= 0, `Anker "${anker}" nicht gefunden — der Waechter wuerde ins Leere pruefen`);
  return quelle.slice(i, i + laenge);
}

test("1: der Aufbau wird in der Aufloesung gerechnet und bis zum Band durchgereicht", () => {
  assert.match(plan, /aufbau: w\.watchEligible \? baueAufbau\(w\.watchPlan\) : null/);
  assert.match(klartext, /aufbau: p\.aufbau \?\? null/);
});

test("2: auf dem Laptop bleibt der Text, der Aufbau steht nur hinter md:hidden", () => {
  const karte = ab(band, "function Karte(", 3500);
  // Der Text: auf dem Handy aus, ab md sichtbar.
  const text = ab(karte, "{e.detail ? (", 400);
  assert.match(text, /className="[^"]*\bhidden\b[^"]*\bmd:block\b[^"]*"/, "der Laptop-Text muss ab md sichtbar bleiben");
  // Der Aufbau: nur in einem md:hidden-Rahmen.
  const i = karte.indexOf("<EinheitAufbau");
  assert.ok(i >= 0, "die Karte muss den Aufbau zeigen");
  const davor = karte.slice(Math.max(0, i - 120), i);
  assert.match(davor, /<div className="md:hidden">\s*$/, "der Aufbau darf nur auf dem Handy stehen");
});

test("2: erzeugt wird nur auf schmalen Bildschirmen — der Laptop ruft nichts auf", () => {
  const effekt = ab(aufbauUi, "useEffect(() => {\n    if (aufbau", 700);
  const pruefung = effekt.indexOf("window.matchMedia(HANDY).matches");
  const aufruf = effekt.indexOf("aufbauAction(");
  assert.ok(pruefung >= 0 && aufruf >= 0, "Pruefung und Aufruf muessen im Effekt stehen");
  assert.ok(pruefung < aufruf, "die Bildschirmpruefung muss VOR dem Aufruf stehen");
  assert.match(aufbauUi, /const HANDY = "\(max-width: 767\.98px\)"/, "md beginnt bei 768 px");
});

test("3: die Aktion geht ueber beschaffeStruktur, nur im genauen Horizont, und markiert eine veraltete Uhr", () => {
  const fn = ab(aktion, "export async function aufbauAction", 3000);
  assert.match(fn, /beschaffeStruktur\(user\.sub, w\)/, "derselbe Weg wie beim Push");
  assert.match(fn, /w\.date < heute \|\| w\.date > shiftIsoDate\(heute, 6\)/, "nur die naechsten sieben Tage");
  assert.match(fn, /getPlannedWorkoutById\(user\.sub, workoutId\)/, "nur eigene Einheiten");
  assert.match(fn, /markiereUhrVeraltet\(w\.id\)/, "eine neu gebaute Struktur macht die Uhr-Fassung veraltet");
});

test("3: der Generator liefert den Einzeiler und speichert ihn mit der Struktur", () => {
  const schema = ab(gen, "const STEPS_SCHEMA", 600);
  assert.match(schema, /required: \["steps", "kurz"\]/);
  assert.match(gen, /kurz: generated\.kurz/, "ensureWatchPlan muss kurz in den WatchPlan schreiben");
});

test("4: vor der Einwilligung laedt nichts von Google — weder Vorschaubild noch Spieler", () => {
  const kachel = ab(video, "export function VideoKachel", 2000);
  const bild = kachel.indexOf("vorschauAdresse(");
  assert.ok(bild >= 0, "die Kachel zeigt ein Vorschaubild");
  const vorBild = kachel.slice(Math.max(0, bild - 250), bild);
  assert.match(vorBild, /\{erlaubt \? \(/, "das Vorschaubild nur, wenn erlaubt");

  const flaeche = ab(video, "export function VideoFlaeche", 3000);
  const frueh = flaeche.indexOf("if (!erlaubt) {");
  const zweigEnde = flaeche.indexOf("\n  }\n", frueh);
  const spieler = flaeche.indexOf("einbettAdresse(");
  assert.ok(frueh >= 0 && zweigEnde > frueh && spieler >= 0);
  assert.ok(zweigEnde < spieler, "ohne Einwilligung muss die Flaeche VOR dem Spieler zurueckkehren");
  const hinweisZweig = flaeche.slice(frueh, zweigEnde);
  assert.match(hinweisZweig, /return \(/, "der Zweig muss selbst zurueckkehren");
  assert.doesNotMatch(hinweisZweig, /<iframe|<img/, "der Hinweis selbst laedt nichts");
});

test("4: der Spieler ist der erweiterte Datenschutzmodus mit Herkunft", () => {
  const vid = lies("../lib/uebungVideos.ts");
  assert.match(vid, /https:\/\/www\.youtube-nocookie\.com\/embed\//);
  assert.match(video, /referrerPolicy="strict-origin-when-cross-origin"/, "ohne Herkunft verweigert YouTube die Wiedergabe (Fehler 153)");
});

test("4: 'Video laden' gilt fuer DIESES Video — Vorschaubilder nur mit gemerkter Einwilligung", () => {
  // Im Browser gemessen (23.09.2026): mit einer kartenweiten Zustimmung lud
  // ein einziges "Video laden" die Vorschaubilder aller Uebungen von Google.
  const zeile = ab(aufbauUi, "function Zeile(", 2500);
  assert.match(zeile, /const darfSpielen = gemerkt \|\| einmal\.has\(schluessel\)/, "die einmalige Zustimmung haengt am Video");
  const kachel = ab(zeile, "<VideoKachel", 300);
  assert.match(kachel, /erlaubt=\{gemerkt\}/, "die Kachel zeigt ein Vorschaubild nur bei gemerkter Einwilligung");
  assert.match(zeile, /<VideoFlaeche video=\{z\.video\} erlaubt=\{darfSpielen\}/);
});
