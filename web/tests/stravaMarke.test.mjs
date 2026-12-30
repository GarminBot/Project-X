// Stravas Markenrichtlinien fuer Strava-Daten (lib/stravaMarke.ts, 24.09.2026):
// ein Link "View on Strava" zurueck zur Einheit und zum eigenen Konto, und
// "Powered by Strava" auch auf dem Handy. Vorher gab es keinen einzigen Link,
// und die Zuschreibung war unter 640 px ausgeblendet. Seit dem Abend des
// 24.09. sind Knopf und Logo Stravas eigene Grafiken, byte-gleich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { STRAVA_GRAFIK, STRAVA_ORANGE, VIEW_ON_STRAVA, stravaAktivitaetUrl, stravaAthletUrl } from "../lib/stravaMarke.ts";
import { stravaAuthorizeUrl } from "../lib/strava.ts";

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("der Link zur Einheit: nur fuer Strava-Einheiten, nur mit einer Ziffern-Kennung", () => {
  assert.equal(stravaAktivitaetUrl({ source: "Strava", externalId: "12345678901" }), "https://www.strava.com/activities/12345678901");
  assert.equal(stravaAktivitaetUrl({ source: "strava", externalId: " 42 " }), "https://www.strava.com/activities/42");
  // Eine Garmin-Einheit mit einer Zahl als Kennung ist KEINE Strava-Einheit.
  assert.equal(stravaAktivitaetUrl({ source: "Garmin", externalId: "12345678901" }), null);
  for (const id of ["", null, undefined, "12/../../evil", "javascript:alert(1)", "1e9", "abc"]) {
    assert.equal(stravaAktivitaetUrl({ source: "Strava", externalId: id }), null, `Kennung ${JSON.stringify(id)}`);
  }
});

test("der Link zum Konto: nur mit einer Ziffern-Kennung", () => {
  assert.equal(stravaAthletUrl("7788123"), "https://www.strava.com/athletes/7788123");
  for (const id of ["", null, undefined, "7788123?x=1", "demo"]) assert.equal(stravaAthletUrl(id), null, `Kennung ${JSON.stringify(id)}`);
});

test("Wortlaut und Farbe wie in Stravas Richtlinien", () => {
  assert.equal(VIEW_ON_STRAVA, "View on Strava");
  assert.equal(STRAVA_ORANGE, "#FC5200");
});

test("die Strava-Liste und die Strava-Karte benutzen die Links, und die Zuschreibung ist nicht ausgeblendet", () => {
  // Der einzige Ort mit Strava-Daten (lib/stravaGrenze.ts): dort steht der Link je Einheit.
  const liste = lies("components/StravaEinheiten.tsx");
  assert.match(liste, /const url = stravaAktivitaetUrl\(a\);/);
  assert.match(liste, /<a href=\{url\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>\s*\{VIEW_ON_STRAVA\}/);

  assert.match(lies("app/verbindungen/page.tsx"), /stravaAthletUrl\(connection\.externalId\)/);
  for (const seite of [liste, lies("app/verbindungen/page.tsx")]) zuschreibung(seite);
});

/** «Powered by Strava» ueberall, wo Strava-Daten oder die Verbindung stehen. */
function zuschreibung(seite) {
  // "Powered by Strava" als Logo: die Huelle darf auf keiner Breite
  // ausgeblendet sein (bis zum 24.09.2026 "hidden sm:block"), das helle Logo
  // zeigt sich ohne dark:, das weisse nur mit.
  const hell = seite.indexOf("src={STRAVA_GRAFIK.poweredHell.src}");
  const dunkel = seite.indexOf("src={STRAVA_GRAFIK.poweredDunkel.src}");
  assert.ok(hell > 0 && dunkel > hell, "das Logo „Powered by Strava“ fehlt");
  const huelle = seite.slice(seite.lastIndexOf("<span", hell), hell);
  assert.match(huelle, /<span className="shrink-0">/, "die Huelle des Logos ist nicht mehr auf jeder Breite sichtbar");
  const bild = (i) => seite.slice(i, seite.indexOf("/>", i));
  assert.match(bild(hell), /className="block h-3.5 w-auto dark:hidden"/);
  assert.match(bild(dunkel), /className="hidden h-3.5 w-auto dark:block"/);
  assert.doesNotMatch(seite, /\?\s*"Powered by Strava"|>\s*Powered by Strava\s*</, "der Text daneben waere eine zweite Zuschreibung");
}

// ── Die offiziellen Grafiken (24.09.2026) ────────────────────────────────

// Pruefsummen der Dateien, wie sie in Stravas Paketen liegen
// (developers.strava.com/downloads/1.1-Connect-with-Strava-Buttons.zip und
// 1.2-Strava-API-Logos.zip, geladen am 24.09.2026). Die Richtlinien verbieten
// jede Veraenderung. Die Dateien haben LF-Zeilenenden, passen also zu
// `* text=auto eol=lf` in .gitattributes; ein Umwandeln faellt hier auf.
const OFFIZIELL = {
  "btn_strava_connect_with_orange.svg": "cc5b78798ae02919cfde7c2d9f66a9298e51d2c0bb3e9523c9d9b1aec8a63857",
  "api_logo_pwrdBy_strava_horiz_black.svg": "439eb42c27d8d5a6caa1aaeb897819a811730854a824491073f73dd961980141",
  "api_logo_pwrdBy_strava_horiz_white.svg": "012cce4ad413ef5cf73ac17a41ad7c72f87fc3ac931f2053e54592630dbc02ea",
};

test("die Grafiken sind Stravas Dateien, unveraendert, und die Masse stimmen", () => {
  for (const g of Object.values(STRAVA_GRAFIK)) {
    const datei = g.src.replace(/^\/strava\//, "");
    const roh = readFileSync(new URL(`../public/strava/${datei}`, import.meta.url));
    assert.equal(createHash("sha256").update(roh).digest("hex"), OFFIZIELL[datei], `${datei} weicht von Stravas Datei ab`);
    const kopf = roh.toString("utf8").match(/<svg width="(\d+)" height="(\d+)"/);
    assert.deepEqual([Number(kopf[1]), Number(kopf[2])], [g.breite, g.hoehe], `${datei}: Masse in STRAVA_GRAFIK`);
    assert.doesNotMatch(roh.toString("utf8"), /<script|<foreignObject|href="https?:/i, `${datei} laedt oder fuehrt etwas aus`);
  }
  assert.equal(STRAVA_GRAFIK.verbinden.hoehe, 48, "die Richtlinien verlangen 48 px bei 1x");
});

test("der Knopf ist Stravas Grafik in 48 px und fuehrt zu Stravas Anmeldung — kein Nachbau mehr", () => {
  const seite = lies("app/verbindungen/page.tsx");
  const i = seite.indexOf("src={STRAVA_GRAFIK.verbinden.src}");
  assert.ok(i > 0, "der offizielle Knopf fehlt auf /verbindungen");
  const anker = seite.slice(seite.lastIndexOf("<a ", i), i);
  assert.match(anker, /href=\{anmelden\(p\.authorizeHref\)\}/, "der Knopf fuehrt nicht zur Anmeldung");
  assert.match(seite.slice(i, seite.indexOf("/>", i)), /className="block h-12 w-auto"/, "der Knopf ist nicht 48 px hoch");
  assert.doesNotMatch(seite, /#FC4C02/i, "der Nachbau im alten Orange steht noch da");
  assert.match(seite, /authorizeHref: "\/api\/connections\/strava\/authorize"/);
  // Die Route leitet dorthin, wohin die Richtlinien den Knopf verlangen.
  process.env.STRAVA_CLIENT_ID = "123";
  assert.match(stravaAuthorizeUrl("zustand"), /^https:\/\/www\.strava\.com\/oauth\/authorize\?/);
  assert.match(lies("app/api/connections/strava/authorize/route.ts"), /Response\.redirect\(stravaAuthorizeUrl\(state\)\)/);
});
