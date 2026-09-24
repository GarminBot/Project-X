// Stravas Markenrichtlinien fuer Strava-Daten (lib/stravaMarke.ts, 24.09.2026):
// ein Link "View on Strava" zurueck zur Einheit und zum eigenen Konto, und
// "Powered by Strava" auch auf dem Handy. Vorher gab es keinen einzigen Link,
// und die Zuschreibung war unter 640 px ausgeblendet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STRAVA_ORANGE, VIEW_ON_STRAVA, stravaAktivitaetUrl, stravaAthletUrl } from "../lib/stravaMarke.ts";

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

test("die Detailansicht und die Strava-Karte benutzen die Links, und die Zuschreibung ist nicht ausgeblendet", () => {
  const panel = lies("components/ActivitiesPanel.tsx");
  assert.match(panel, /const stravaLink = stravaAktivitaetUrl\(activity\);/);
  assert.match(panel, /<a href=\{stravaLink\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>\s*\{VIEW_ON_STRAVA\}/);

  const seite = lies("app/verbindungen/page.tsx");
  assert.match(seite, /stravaAthletUrl\(connection\.externalId\)/);
  // Die Spanne mit "Powered by Strava" darf fuer Strava nicht "hidden" sein.
  const i = seite.indexOf('"Powered by Strava"');
  assert.ok(i > 0, "„Powered by Strava“ steht nicht mehr auf /verbindungen");
  const spanne = seite.slice(seite.lastIndexOf("<span", i), i);
  assert.match(spanne, /p\.id === "strava" \? "" : "hidden sm:block"/, "die Zuschreibung ist wieder auf allen Breiten gleich behandelt");
  assert.doesNotMatch(spanne.replace(/"hidden sm:block"/, ""), /\bhidden\b/, "die Zuschreibung ist fuer Strava ausgeblendet");
});
