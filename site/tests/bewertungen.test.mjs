// Die Bewertungen auf der Startseite (seit 18.10.2026): die Datei
// content/bewertungen.json schreibt die App (web/lib/bewertungWebsite.ts), die
// Website liest sie (lib/bewertungen.ts). Dieser Test haelt beide Seiten
// gleich — er erzeugt den Stand mit dem ECHTEN Code der App und prueft ihn mit
// dem Leser der Website. Laeuft das auseinander, faellt es hier auf und nicht
// erst beim naechsten Bau von sniixx.com.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BEWERTUNGEN_MINDESTENS, leseBewertungen, monatText, pruefeBewertungen, zeigeBewertungen } from "../lib/bewertungen.ts";
import { WEBSITE_MINDESTENS, websiteStand } from "../../web/lib/bewertung.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

const zeile = (wert, zustimmung, freigabe, extra = {}) => ({ wert, text: null, zustimmung, freigabe, bewertetAm: new Date("2026-10-18T12:00:00Z"), vorname: "Mara", sportart: "Laufsport", ...extra });

test("was die App schreibt, nimmt die Website an", () => {
  const stand = websiteStand([
    zeile(5, "vorname", "frei", { text: "Der Plan passt." }),
    zeile(4, "anonym", "frei"),
    zeile(2, "nein", null),
    zeile(3, "vorname", "nicht"),
  ]);
  const gelesen = pruefeBewertungen(JSON.parse(JSON.stringify(stand)));
  assert.equal(gelesen.anzahl, 4);
  assert.equal(gelesen.schnitt, 3.5);
  assert.equal(gelesen.stimmen.length, 2);
  // Auch der leere Stand (alle Bewertungen geloescht) ist gueltig — und zeigt nichts.
  const leer = pruefeBewertungen(JSON.parse(JSON.stringify(websiteStand([]))));
  assert.equal(zeigeBewertungen(leer), false);
});

test("eine kaputte Datei bricht laut — nie eine Seite mit falschen Zahlen", () => {
  const gut = JSON.parse(JSON.stringify(websiteStand([zeile(5, "vorname", "frei"), zeile(4, "nein", null), zeile(4, "nein", null)])));
  assert.doesNotThrow(() => pruefeBewertungen(gut));
  assert.throws(() => pruefeBewertungen({ ...gut, schnitt: 4.9 }), /nicht der Schnitt/);
  assert.throws(() => pruefeBewertungen({ ...gut, anzahl: 7 }), /verteilung passt nicht/);
  assert.throws(() => pruefeBewertungen({ ...gut, stimmen: [{ ...gut.stimmen[0], wert: 6 }] }), /keine Note/);
  assert.throws(() => pruefeBewertungen({ ...gut, stimmen: [{ ...gut.stimmen[0], name: null }] }), /Sportart ohne Namen/);
  assert.throws(() => pruefeBewertungen({ ...gut, stimmen: [{ ...gut.stimmen[0], monat: "Oktober" }] }), /monat/);
  assert.throws(() => pruefeBewertungen(null), /kein Objekt/);
});

test("erst ab drei Bewertungen ein Abschnitt — dieselbe Grenze wie in der App", () => {
  assert.equal(BEWERTUNGEN_MINDESTENS, WEBSITE_MINDESTENS);
  const zwei = pruefeBewertungen(JSON.parse(JSON.stringify(websiteStand([zeile(5, "vorname", "frei"), zeile(5, "vorname", "frei")]))));
  assert.equal(zeigeBewertungen(zwei), false);
  const drei = pruefeBewertungen(JSON.parse(JSON.stringify(websiteStand([zeile(5, "vorname", "frei"), zeile(5, "vorname", "frei"), zeile(3, "nein", null)]))));
  assert.equal(zeigeBewertungen(drei), true);
  assert.equal(zeigeBewertungen(null), false);
});

test("ohne Datei kein Abschnitt; mit Datei nur eine gueltige", () => {
  const leer = mkdtempSync(path.join(tmpdir(), "bewertungen-"));
  assert.equal(leseBewertungen(leer), null);
  writeFileSync(path.join(leer, "bewertungen.json"), JSON.stringify({ anzahl: 1, schnitt: 5, verteilung: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 }, stimmen: [] }));
  assert.equal(leseBewertungen(leer)?.anzahl, 1);
  writeFileSync(path.join(leer, "bewertungen.json"), "{ kaputt");
  assert.throws(() => leseBewertungen(leer));
  // Liegt die echte Datei im Repo, muss sie gueltig sein.
  if (existsSync(path.join(SITE, "content", "bewertungen.json"))) assert.doesNotThrow(() => leseBewertungen());
});

test("der Monat steht ausgeschrieben", () => {
  assert.equal(monatText("2026-10"), "Oktober 2026");
});
