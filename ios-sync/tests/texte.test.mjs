// Was Apple an der Sync-App sieht (24.09.2026): der Text im Health-Dialog, das
// Icon und der Weg zur Datenschutzerklaerung IN der App.
//
// Vorher: "Aktivitaet", "Koerperwerte" und "noetig" im Systemdialog, das Ziel
// hiess "dein eigener AI-Coach-Server", das Icon war Expos Platzhalter, und
// die App nannte weder die Datenschutzerklaerung noch die Auswertung durch
// ein KI-Modell (Richtlinien 5.1.1(i) und 5.1.2(i)).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { default: config } = await import("../app.config.ts");
const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

// Die Ersatzschreibungen, die in der App standen (und ihre Verwandten).
// Eine Liste statt einer Regel: "aktuell" und "neue" enthalten auch ein ue.
const ERSATZ = /Geraet|verfuegbar|pruef|gueltig|loesch|oeffn|Oeffn|fueg|Schluessel|Laeuf|Zurueck|bestaetig|Zustaend|Aktivitaet|Koerper|noetig|enthaelt|Zeitueberschreitung/;

test("Health-Dialog: echte Umlaute, das Ziel heisst Sniixx, und die KI steht drin", () => {
  const plugin = config.plugins.find((p) => Array.isArray(p) && p[0] === "@kingstinct/react-native-healthkit");
  assert.ok(plugin, "HealthKit-Plugin fehlt");
  const { NSHealthShareUsageDescription: lesen, NSHealthUpdateUsageDescription: schreiben } = plugin[1];
  for (const [name, t] of [["lesen", lesen], ["schreiben", schreiben]]) {
    for (const falsch of ["Aktivitaet", "Koerperwerte", "noetig", "enthaelt"]) assert.ok(!t.includes(falsch), `${name}: „${falsch}“`);
  }
  assert.match(lesen, /Aktivität/);
  assert.match(lesen, /Körperwerte/);
  assert.match(lesen, /Sniixx-Konto/);
  assert.match(lesen, /KI-Sprachmodell/, "dass ein KI-Modell auswertet, gehoert in den Dialog (5.1.2(i))");
  assert.doesNotMatch(lesen, /AI-Coach-Server/);
  assert.match(schreiben, /nötig/);
});

test("die App verlinkt die Datenschutzerklaerung — vor dem Koppeln UND danach", () => {
  const app = lies("App.tsx");
  assert.match(app, /const DATENSCHUTZ_URL = "https:\/\/sniixx\.com\/datenschutz";/);
  assert.match(app, /Linking\.openURL\(DATENSCHUTZ_URL\)/);
  assert.equal((app.match(/<DatenschutzLink c=\{c\} \/>/g) ?? []).length, 2, "der Link muss in der Kopplungs- und der Statusansicht stehen");
  assert.equal((app.match(/KI-Sprachmodell/g) ?? []).length, 2, "der KI-Hinweis muss in beiden Ansichten stehen");
});

test("sichtbare Texte ohne ae/oe/ue als Ersatz-Umlaut", () => {
  // Nur, was in JSX oder in Anfuehrungszeichen steht — Kommentare und
  // Bezeichner (setAnsicht, beschaeftigt) sind kein Text fuer den Athleten.
  const funde = [];
  for (const datei of ["App.tsx", "src/lauf.ts", "src/sync.ts"]) {
    // Kommentare raus: dort darf eine alte Meldung woertlich zitiert stehen.
    const q = lies(datei).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const texte = [...q.matchAll(/>([^<>{}]+)</g), ...q.matchAll(/"([^"\n]{3,})"/g), ...q.matchAll(/`([^`\n]{3,})`/g)].map((m) => m[1]);
    for (const t of texte) if (ERSATZ.test(t)) funde.push(`${datei}: „${t.slice(0, 70)}“`);
  }
  assert.deepEqual(funde, []);
});

test("das Icon ist nicht mehr Expos Platzhalter: 1024 px, ohne Alphakanal", () => {
  const png = readFileSync(new URL("../assets/icon.png", import.meta.url));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1024, 1024]);
  // Farbtyp im IHDR: 2 = RGB, 6 = RGBA. App Store Connect lehnt ein Icon mit
  // Alphakanal ab.
  assert.equal(png.readUInt8(25), 2, "das Icon traegt einen Alphakanal");
  assert.equal(config.icon, "./assets/icon.png");
});
