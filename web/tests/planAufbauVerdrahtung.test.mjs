// Waechter fuer den Aufbau auf /plan (23.09.2026) — sie pruefen ZUSAGEN, nicht
// Formulierungen (siehe tests/uhrSchritteVerdrahtung.test.mjs fuer das Muster).
//
//  1. Der Aufbau kommt aus der EINEN Aufloesung (ladePlanSicht) und aus der
//     gespeicherten Uhr-Struktur — keine zweite Quelle.
//  2. HANDY UND LAPTOP ZEIGEN DENSELBEN AUFBAU. Zuerst nur auf dem Handy
//     gebaut (Regel seit dem 04.09.2026), am 23.09.2026 vom Betreiber fuer
//     beide gewollt ("gleich wie auf dem handy"). Die Waechter halten fest,
//     dass keine Breite ihn wieder ausblendet und das Erzeugen nicht an der
//     Bildschirmbreite haengt.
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
  // Seit dem 16.11.2026 ohne Zielwert im Test (lib/uhr/testZiel.ts): Seite und Uhr sagen dasselbe.
  assert.match(plan, /aufbau: w\.watchEligible \? baueAufbau\(w\.watchPlan \? uhrTestOhneZiel\(w\.watchPlan, w\.title\)\.plan : null\) : null/);
  assert.match(klartext, /aufbau: p\.aufbau \?\? null/);
});

/** Die Karte von ihrer Signatur bis zur naechsten Funktion — nicht eine feste Laenge. */
function karteQuelle() {
  const start = band.indexOf("function Karte(");
  assert.ok(start >= 0, "Karte nicht gefunden");
  const ende = band.indexOf("\nfunction ", start + 1);
  return band.slice(start, ende > start ? ende : undefined);
}

/** Alle className-Werte der Elemente, die `stelle` im JSX umschliessen (offene Tags davor). */
function umschliessendeKlassen(quelle, stelle) {
  const davor = quelle.slice(0, stelle);
  const offen = [];
  for (const m of davor.matchAll(/<(\/?)([a-z][a-z0-9]*)\b([^>]*?)(\/?)>/g)) {
    const [, zu, tag, attrs, selbst] = m;
    if (selbst) continue;
    if (zu) {
      const i = offen.map((o) => o.tag).lastIndexOf(tag);
      if (i >= 0) offen.splice(i);
    } else {
      offen.push({ tag, klasse: /className="([^"]*)"/.exec(attrs)?.[1] ?? "" });
    }
  }
  return offen.map((o) => o.klasse);
}

test("2: die Karte zeigt den Aufbau auf jeder Breite — kein Rahmen blendet ihn aus", () => {
  const karte = karteQuelle();
  const i = karte.indexOf("<EinheitAufbau");
  assert.ok(i >= 0, "die Karte muss den Aufbau zeigen");
  for (const k of umschliessendeKlassen(karte, i)) {
    assert.doesNotMatch(k, /(^|\s)(hidden|md:hidden|sm:hidden|lg:hidden)(\s|$)/, `ein umschliessendes Element blendet den Aufbau aus: "${k}"`);
  }
  // Der Text des Coachs steht EINMAL — im Aufbau unter "Ausfuehrlich vom
  // Coach", nicht zusaetzlich als eigene Laptop-Fassung in der Karte.
  assert.doesNotMatch(karte, /\{e\.detail\b/, "e.detail gehoert in den Aufbau, nicht als zweite Fassung in die Karte");
});

test("4: der Aufbau haengt an der Einheit — beim Wechsel verfallen Fehler, offenes Video und Einwilligung", () => {
  // Im Browser gesehen (24.09.2026): die Karte bleibt beim Wechsel innerhalb
  // einer Woche stehen. Ohne key trug die Krafteinheit die Fehlermeldung der
  // zuvor geoeffneten Rennrad-Einheit, und "Video laden" fuer Position B haette
  // in der naechsten Einheit ein anderes Video ohne Einwilligung geladen.
  const karte = karteQuelle();
  const tag = /<EinheitAufbau\b[^>]*>/.exec(karte)?.[0];
  assert.ok(tag, "die Karte muss den Aufbau zeigen");
  assert.match(tag, /\bkey=\{[^}]*\be\.id\b/, "der Aufbau braucht einen key aus der Einheit");
});

test("2: erzeugt wird auf jeder Breite — keine Bildschirmpruefung vor dem Aufruf", () => {
  const effekt = ab(aufbauUi, "useEffect(() => {\n    if (aufbau", 700);
  const aufruf = effekt.indexOf("aufbauAction(");
  assert.ok(aufruf >= 0, "der Aufruf muss im Effekt stehen");
  assert.doesNotMatch(effekt.slice(0, aufruf), /matchMedia|innerWidth|screen\.width/, "der Laptop braucht denselben Aufbau");
  assert.doesNotMatch(aufbauUi, /matchMedia/, "keine Breitenweiche in der Komponente");
});

test("2: der Struktur-Hinweis steht genau einmal — im Aufbau, sonst an der Uhr-Zeile", () => {
  const uhr = ab(band, "function UhrZeile(", 6000);
  assert.match(uhr, /\{e\.uhrStrukturHinweis && !e\.aufbau \? \(/, "an der Uhr-Zeile nur ohne Aufbau");
  const zweig = ab(uhr, "{e.uhrStrukturHinweis && !e.aufbau ? (", 200);
  assert.doesNotMatch(zweig, /(^|\s|")(hidden|md:block|md:hidden)(\s|")/, "der Rueckfall-Hinweis gilt auf jeder Breite");
  assert.match(aufbauUi, /\{e\.uhrStrukturHinweis && aufbau \? \(/, "im Aufbau nur mit Aufbau");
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
  // Seit dem 25.12.2026 durch gespeicherterText: ein Werkzeug-Aufruf oder Feldname darin steht sonst auf der Karte.
  assert.match(gen, /kurz: fuerDieUhr\(generated\.kurz\)/, "ensureWatchPlan muss kurz in den WatchPlan schreiben");
  assert.match(gen, /const fuerDieUhr = \(t: string\) => mitUmlauten\(gespeicherterText\(t\)\);/);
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

test("4: 'Video laden' gilt fuer DIESES Video — an seiner ID, nicht an der Position", () => {
  // Im Browser gemessen (23.09.2026): mit einer kartenweiten Zustimmung lud
  // ein einziges "Video laden" die Vorschaubilder aller Uebungen von Google.
  // Seit dem 24.09. wechselt das Video an einer Position, wenn jemand ein
  // anderes waehlt — eine Einwilligung an der Position haette das NEUE Video
  // ohne Nachfrage geladen.
  const regel = ab(aufbauUi, "function darfSpielen(", 300);
  assert.match(regel, /v\.gemerkt \|\| v\.einmal\.has\(video\.id\)/, "die einmalige Zustimmung haengt an der Video-ID");
  const erlauben = ab(aufbauUi, "const erlauben = (videoId: string, merken: boolean) =>", 250);
  assert.match(erlauben, /new Set\(alt\)\.add\(videoId\)/);
  const zeile = ab(aufbauUi, "function Zeile(", 3000);
  const kachel = ab(zeile, "<VideoKachel", 300);
  assert.match(kachel, /erlaubt=\{v\.gemerkt\}/, "die Kachel zeigt ein Vorschaubild nur bei gemerkter Einwilligung");
  assert.match(zeile, /<VideoBereich z=\{z\} darfSpielen=\{darfSpielen\(z, v\)\}/);
});

test("4: Suchtreffer zeigen Vorschaubilder nur mit gemerkter Einwilligung", () => {
  const wahl = ohneKommentare(lies("../components/plan/VideoWahl.tsx"));
  const i = wahl.indexOf("vorschauAdresse(t.id)");
  assert.ok(i >= 0, "die Trefferliste zeigt Vorschaubilder");
  assert.match(wahl.slice(Math.max(0, i - 250), i), /\{gemerkt \? \(/, "das Vorschaubild nur, wenn gemerkt");
});

test("5: der Spieler steht genau EINMAL im Dokument — auf dem Handy unter der Uebung, auf dem Laptop rechts", () => {
  // Ein ausgeblendeter <iframe> laedt trotzdem: haette die Karte den Spieler
  // an beiden Stellen und blendete per CSS aus, ginge das Video zweimal an Google.
  const zeile = ab(aufbauUi, "function Zeile(", 3000);
  assert.match(zeile, /\{offen && !v\.breit \? \(\s*<VideoBereich/, "unter der Uebung nur, wenn NICHT breit");
  const seite = ab(aufbauUi, '<aside className="hidden min-w-0 lg:block"', 800);
  assert.match(seite, /\{breit && offeneZeile \? \(/, "rechts nur, wenn breit");
  // Tailwind v4: lg = 64rem. Mit 1024px fielen beide bei geaenderter
  // Standard-Schrift auseinander (Pruefer-Runde vom 24.09.2026).
  assert.match(ohneKommentare(lies("../components/plan/breite.ts")), /\(min-width: 64rem\)/, "breit = lg, dieselbe Grenze UND Einheit wie das lg:grid");
  assert.match(aufbauUi, /lg:grid lg:grid-cols-/, "ab lg zwei Spalten");
});

test("5: die Breite ordnet nur an — das Erzeugen haengt nicht an ihr", () => {
  const effekt = ab(aufbauUi, "useEffect(() => {\n    if (aufbau", 500);
  const ende = effekt.indexOf("}, [e.id]);");
  assert.ok(ende > 0);
  assert.doesNotMatch(effekt.slice(0, ende), /breit|matchMedia/);
});

test("6: jede Video-Aktion prueft zuerst die Anmeldung und reicht die EIGENE ID weiter", () => {
  const aktionen = ohneKommentare(lies("../lib/uebungVideoActions.ts"));
  const namen = [...aktionen.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual(namen.sort(), ["ablehnungZuruecknehmenAction", "videoAblehnenAction", "videoGesehenAction", "videoSuchenAction", "videoWaehlenAction"]);
  for (const n of namen) {
    const koerper = ab(aktionen, `export async function ${n}(`, 700);
    const anmeldung = koerper.indexOf("await requireUser()");
    const kern = koerper.search(/lehneVideoAb|merkeVideoGesehen|nimmAblehnungZurueck|sucheVideos|waehleVideoFuerAlle/);
    assert.ok(anmeldung >= 0 && kern > anmeldung, `${n}: erst anmelden, dann handeln`);
    if (n !== "videoSuchenAction") assert.match(koerper, /\(user\.sub, /, `${n}: mit der eigenen ID, nie einer aus der Eingabe`);
  }
});

test("6: ein eben ausgeblendetes Video verschwindet sofort — nicht erst mit der Antwort des Servers", () => {
  // Im Browser gesehen (24.09.2026): unter "ist ausgeblendet" lief das Video
  // noch eine Sekunde weiter, bis die neue Wahl vom Server kam.
  const wahl = ohneKommentare(lies("../components/plan/VideoWahl.tsx"));
  const bereich = ab(wahl, "export function VideoBereich(", 2500);
  assert.match(bereich, /const video = z\.video && z\.video\.id !== ausgeblendet\?\.id \? z\.video : null;/);
  const danach = bereich.slice(bereich.indexOf("\n", bereich.indexOf("const video =")));
  assert.doesNotMatch(danach, /\bz\.video\b/, "danach nur noch `video`, nie wieder z.video");
});

test("7: /plan zeigt das Band MIT der gemeinsamen Wahl", () => {
  const seite = ohneKommentare(lies("../app/plan/page.tsx"));
  assert.match(seite, /const band = mitVideoWahl\(bandRoh, await ladeVideoLageSicher\(schluesselIm\(bandRoh\)\)/);
  assert.match(seite, /<Wochenband band=\{band\}/);
  assert.doesNotMatch(seite, /<Wochenband band=\{bandRoh\}/);
});
