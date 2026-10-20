// Die Instagram-Beitraege im Bewertungs-Abschnitt (seit 20.10.2026): die
// Datei content/instagram.json und die Bilder unter public/instagram/ schreibt
// die App (web/lib/instagramWebsite.ts), die Website liest sie
// (lib/instagram.ts). Dieser Test haelt beide Seiten gleich — er erzeugt den
// Stand mit dem ECHTEN Code der App und prueft ihn mit dem Leser der Website.
//
// Entscheid des Inhabers: Platz B (bei den Bewertungen, die neusten vier),
// sichtbar ab drei, und nichts von Instagram laedt beim Besuch der Seite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { BILD_BREITEN, bildPfad, INSTAGRAM_MINDESTENS, leseInstagram, monatText, pruefeInstagram, START_HOECHSTENS, zeigeInstagram } from "../lib/instagram.ts";
import { BILD_BREITEN as APP_BREITEN, bildName, INSTAGRAM_MINDESTENS as APP_MINDESTENS, websiteDatei, websiteStand } from "../../web/lib/instagram.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

const zeile = (extra = {}) => ({
  id: randomUUID(),
  status: "frei",
  nutzer: "lea.laeuft",
  permalink: "https://instagram.com/reel/C1a2B3c4D5e?igsh=abc",
  art: "video",
  veroeffentlichtAm: new Date("2026-10-19T08:00:00Z"),
  gefundenAm: new Date("2026-10-19T09:00:00Z"),
  website: { bild: "x", breite: 960, hoehe: 1200, commit: "abc" },
  ...extra,
});
const ausDerApp = (zeilen, konto = "sniixx") => JSON.parse(websiteDatei(websiteStand(zeilen, konto)));

test("was die App schreibt, nimmt die Website an — und die Bilder liegen dort, wo die Website sie sucht", () => {
  const z = [zeile(), zeile({ art: "album", nutzer: "max_80" }), zeile({ status: "nicht", nutzer: null })];
  const gelesen = pruefeInstagram(ausDerApp(z));
  assert.equal(gelesen.konto, "sniixx");
  assert.equal(gelesen.beitraege.length, 2);
  assert.equal(gelesen.beitraege[0].link, "https://www.instagram.com/reel/C1a2B3c4D5e/");
  // Die App legt die Dateien als <id>-<breite>.webp unter site/public/instagram/ ab.
  for (const b of gelesen.beitraege) for (const w of BILD_BREITEN) assert.equal(bildPfad(b.id, w), `/instagram/${bildName(b.id, w)}`);
  // Auch ein leerer Stand (alles weggenommen) ist gueltig — und zeigt nichts.
  assert.equal(zeigeInstagram(pruefeInstagram(ausDerApp([]))), false);
  assert.equal(pruefeInstagram(ausDerApp([], null)).konto, null);
});

test("dieselben Zahlen wie die App: ab drei, dieselben Bildbreiten — auf der Startseite die neusten vier", () => {
  assert.equal(INSTAGRAM_MINDESTENS, APP_MINDESTENS);
  assert.deepEqual([...BILD_BREITEN], [...APP_BREITEN]);
  assert.equal(START_HOECHSTENS, 4);
  const zwei = pruefeInstagram(ausDerApp([zeile(), zeile()]));
  assert.equal(zeigeInstagram(zwei), false);
  assert.equal(zeigeInstagram(pruefeInstagram(ausDerApp([zeile(), zeile(), zeile()]))), true);
  assert.equal(zeigeInstagram(null), false);
});

test("eine kaputte Datei bricht laut — nie ein Bild mit falschem Namen oder ein Link irgendwohin", () => {
  const gut = ausDerApp([zeile()]);
  const b0 = gut.beitraege[0];
  assert.doesNotThrow(() => pruefeInstagram(gut));
  const mit = (b) => ({ ...gut, beitraege: [{ ...b0, ...b }] });
  assert.throws(() => pruefeInstagram(null), /kein Objekt/);
  assert.throws(() => pruefeInstagram({ ...gut, konto: "<script>" }), /konto/);
  assert.throws(() => pruefeInstagram({ ...gut, beitraege: "x" }), /beitraege fehlt/);
  assert.throws(() => pruefeInstagram(mit({ id: "../../etc" })), /\.id/);
  assert.throws(() => pruefeInstagram(mit({ nutzer: "lea laeuft" })), /nutzer/);
  assert.throws(() => pruefeInstagram(mit({ link: "https://www.instagram.com/lea.laeuft/" })), /link/, "ein Profil ist kein Beitrag");
  assert.throws(() => pruefeInstagram(mit({ link: "https://boese.example/p/C1a2B3c4D5e/" })), /link/);
  assert.throws(() => pruefeInstagram(mit({ monat: "Oktober" })), /monat/);
  assert.throws(() => pruefeInstagram(mit({ art: "story" })), /art/);
  assert.throws(() => pruefeInstagram(mit({ breite: 0 })), /breite/);
  assert.throws(() => pruefeInstagram({ ...gut, beitraege: [b0, b0] }), /doppelt/);
});

test("fehlt ein Bild unter public/, bricht der Bau — eine Zeile ohne Bild erscheint nie", () => {
  const wurzel = mkdtempSync(path.join(tmpdir(), "instagram-"));
  const inhalt = path.join(wurzel, "content");
  const oeffentlich = path.join(wurzel, "public");
  mkdirSync(path.join(oeffentlich, "instagram"), { recursive: true });
  mkdirSync(inhalt);
  assert.equal(leseInstagram(inhalt, oeffentlich), null, "ohne Datei keine Reihe");
  const stand = ausDerApp([zeile()]);
  writeFileSync(path.join(inhalt, "instagram.json"), JSON.stringify(stand));
  const id = stand.beitraege[0].id;
  writeFileSync(path.join(oeffentlich, "instagram", `${id}-400.webp`), "x");
  assert.throws(() => leseInstagram(inhalt, oeffentlich), new RegExp(`${id}-800\\.webp fehlt`));
  writeFileSync(path.join(oeffentlich, "instagram", `${id}-800.webp`), "x");
  assert.equal(leseInstagram(inhalt, oeffentlich)?.beitraege.length, 1);
});

test("die Reihe laedt nichts von Instagram — die Bilder kommen von hier, Instagram erst mit dem Klick", () => {
  const quelle = readFileSync(path.join(SITE, "components", "InstagramReihe.tsx"), "utf8");
  for (const verboten of [/<iframe/i, /<script/i, /instagram\.com\/embed/i, /embed\.js/i, /cdninstagram|fbcdn/i]) {
    assert.ok(!verboten.test(quelle), `InstagramReihe.tsx: ${verboten}`);
  }
  assert.match(quelle, /src=\{bildPfad\(/, "das Bild kommt aus public/instagram");
  assert.match(quelle, /loading="lazy"/, "weit unten auf der Seite: erst laden, wenn es kommt");
});

test("Platz B: die Reihe steht im Bewertungs-Abschnitt der Startseite und auf /bewertungen", () => {
  const start = readFileSync(path.join(SITE, "app", "page.tsx"), "utf8");
  const anfang = start.indexOf('<Abschnitt id="bewertungen"');
  assert.ok(anfang >= 0, "der Bewertungs-Abschnitt fehlt");
  const ende = start.indexOf("</Abschnitt>", anfang);
  assert.ok(ende > anfang);
  assert.match(start.slice(anfang, ende), /<InstagramReihe stand=\{instagram\} hoechstens=\{START_HOECHSTENS\} \/>/);
  assert.match(readFileSync(path.join(SITE, "app", "bewertungen", "page.tsx"), "utf8"), /<InstagramReihe stand=\{instagram\} \/>/);
});

test("der Monat in Worten", () => {
  assert.equal(monatText("2026-10"), "Oktober 2026");
});
