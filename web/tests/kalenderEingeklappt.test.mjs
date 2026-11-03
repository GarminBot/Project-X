// Waechter: der Kalender-Abschnitt auf /verbindungen ist zugeklappt.
//
// Fynn, 03.11.2026: „dieser ganze kalender abschnitt soll eingeklappt sein“.
// Geprueft am gerenderten HTML (tests/kalenderPanelRender.mjs), nicht am
// Quelltext: zugeklappt ist, was hinter der Klappe steht, nicht, was im Code
// irgendwo „details“ heisst. Offen steht er nur, wenn der Athlet genau dorthin
// kommt (lib/verbindungenKlartext.ts, kalenderAufgeklappt).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const { kalenderAufgeklappt } = await import("../lib/verbindungenKlartext.ts");
const html = JSON.parse(
  execFileSync(process.execPath, ["--import", "tsx", "tests/kalenderPanelRender.mjs"], { cwd: web, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }),
);

/** Die aeussere Klappe: ihre Attribute, der Kopf und alles, was erst nach dem Aufklappen zu sehen ist. */
function teile(roh) {
  // React haengt fuer die Formulare mit Server-Aktion ein Skript an (Formulare
  // vor der Hydrierung nachspielen) — es steht im Dokument, nicht in der Klappe.
  const h = roh.replace(/<script>[\s\S]*?<\/script>/g, "");
  const auf = /^<section aria-labelledby="kalender" class="abschnitt"><details([^>]*)>/.exec(h);
  assert.ok(auf, `der Abschnitt beginnt nicht mit seiner Klappe: ${h.slice(0, 120)}`);
  assert.ok(h.endsWith("</details></section>"), "nach der Klappe steht noch etwas — es waere auch zugeklappt sichtbar");
  const kopfEnde = h.indexOf("</summary>");
  assert.ok(kopfEnde > auf[0].length, "die Klappe hat keinen Kopf");
  return { attribute: auf[1], kopf: h.slice(auf[0].length, kopfEnde), dahinter: h.slice(kopfEnde) };
}

test("zugeklappt ist die Vorgabe: im Kopf nur Titel und Stand, alles andere dahinter", () => {
  const { attribute, kopf, dahinter } = teile(html.zu);
  assert.doesNotMatch(attribute, /\bopen\b/, "der Kalender-Abschnitt steht offen");
  assert.match(kopf, /Kalender/);
  assert.match(kopf, /1 von 2 freigegeben/);
  for (const t of ["Der Coach plant in freie Fenster", "Sichtprobe Arbeit", "Sichtprobe Familie", "Kalender hinzufügen", "Abo-Adresse"]) {
    assert.ok(!kopf.includes(t), `„${t}“ steht im Kopf, also auch zugeklappt sichtbar`);
    assert.ok(dahinter.includes(t), `„${t}“ fehlt hinter der Klappe`);
  }
  // Ohne Kalender genauso zu.
  assert.doesNotMatch(teile(html.leer).attribute, /\bopen\b/);
});

test("offen steht er nur, wenn die Seite es verlangt", () => {
  assert.match(teile(html.offen).attribute, /\bopen=""/);
});

test("die Klappe hat einen eigenen Gruppennamen — sonst dreht sie den Pfeil von „Kalender hinzufügen“ mit", () => {
  // Der Pfeil darunter dreht sich mit group-open: — das greift bei JEDEM
  // offenen Vorfahren mit der Klasse "group".
  const { attribute } = teile(html.zu);
  assert.match(attribute, /group\/kalender/);
  assert.doesNotMatch(attribute, /class="(?:[^"]*\s)?group(?:\s[^"]*)?"/);
});

test("kalenderAufgeklappt: offen nur, wenn der Athlet genau dorthin kommt", () => {
  assert.equal(kalenderAufgeklappt({}), false);
  assert.equal(kalenderAufgeklappt({ fokus: "garmin" }), false);
  assert.equal(kalenderAufgeklappt({ fokus: "google_calendar" }), false, "Google Kalender hat seine eigene Zeile unter den Geraeten");
  for (const f of ["kalender", "apple_calendar", "caldav", "ics_feed"]) assert.equal(kalenderAufgeklappt({ fokus: f }), true, f);
  // Zurueck von Google oder Microsoft: die neuen Kalender wollen freigegeben werden.
  for (const v of ["google_calendar", "microsoft_calendar"]) assert.equal(kalenderAufgeklappt({ verbunden: v }), true, v);
  assert.equal(kalenderAufgeklappt({ verbunden: "strava" }), false);
});

test("/verbindungen reicht das an den Abschnitt durch und springt dorthin", () => {
  const s = readFileSync(new URL("../app/verbindungen/page.tsx", import.meta.url), "utf8");
  assert.match(s, /const kalenderOffen = kalenderAufgeklappt\(\{ fokus, verbunden \}\);/);
  assert.match(s, /<CalendarAccessPanel [^>]*offen=\{kalenderOffen\} \/>/);
  assert.match(s, /\{kalenderOffen \? <ScrollZuAnbieter id="kalender" \/> :/);
});
