// Die Marke: EIN Zeichen und EIN Name je Ding (entschieden am 24.09.2026).
//
// Vorher trug die Website das ii (site/public/favicon.svg) und die App ein
// geometrisches S (public/marke/sniixx.svg, Kopfzeile, Offline-Seite, Icons,
// iOS-App) — zwei Zeichen fuer eine Firma, und fuer Google-Logo, App-Icon und
// Bot-Bild haette jemand raten muessen, welches gilt. Die Sync-App hiess
// „AI-Coach Sync", der Rest „Sniixx". Jetzt: das ii ueberall, die iOS-App
// heisst „Sniixx Sync".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { SYNC_APP_NAME } from "../lib/syncAppLink.ts";

const pfad = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const lies = (rel) => readFileSync(pfad(rel), "utf8");

/** Die Rechtecke einer Zeichnung, Leerraum vereinheitlicht. */
const rechtecke = (text) => [...text.matchAll(/<rect\b[^>]*\/>/g)].map((m) => m[0].replace(/\s+/g, " ").replace(/\s*\/>$/, "/>"));

const ZEICHEN = lies("public/marke/sniixx.svg");
const farbe = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
const KACHEL = farbe(ZEICHEN.match(/<rect width="64" height="64" rx="[\d.]+" fill="#([0-9a-f]{6})"/i)[1]);
const I_FARBE = farbe(ZEICHEN.match(/<rect x="19" y="27"[^>]* fill="#([0-9a-f]{6})"/i)[1]);

test("ein Zeichen: App, Website, Kopfzeile und Offline-Seite zeichnen dieselben Rechtecke", () => {
  const soll = rechtecke(ZEICHEN);
  assert.equal(soll.length, 5, "Kachel und vier Teile der beiden i");
  for (const datei of ["../site/public/favicon.svg", "components/Zeichen.tsx", "public/offline.html"]) {
    assert.deepEqual(rechtecke(lies(datei)), soll, `${datei} zeichnet ein anderes Zeichen als public/marke/sniixx.svg`);
  }
});

test("das S ist weg: die Kopfzeile zeigt das Zeichen, nirgends mehr der S-Bogen", () => {
  const nav = lies("components/Nav.tsx");
  assert.match(nav, /import Zeichen from "\.\/Zeichen";/);
  assert.match(nav, /<Zeichen className="[^"]*h-7 w-7/);
  assert.doesNotMatch(nav, /^\s*S\s*$/m, "der Buchstabe S steht noch als Kachel in der Kopfzeile");
  for (const datei of ["components/Nav.tsx", "components/Zeichen.tsx", "public/offline.html", "public/marke/sniixx.svg"]) {
    assert.doesNotMatch(lies(datei), /A 140 140/, `${datei}: der Bogen des alten S`);
  }
});

/** Ein Pixel an einer Stelle der 64er-Zeichnung, als [r,g,b]. */
async function punkt(datei, x64, y64) {
  const { data, info } = await sharp(datei).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const x = Math.floor((x64 / 64) * info.width);
  const y = Math.floor((y64 / 64) * info.height);
  const i = (y * info.width + x) * info.channels;
  return Array.from(data.subarray(i, i + 3));
}
const nah = (ist, soll) => ist.every((v, i) => Math.abs(v - soll[i]) <= 6);

/** Prueft an vier Stellen, dass das Bild das ii zeigt und nicht veraltet ist. */
async function zeigtDasZeichen(datei, name) {
  for (const [x, y, soll, was] of [
    [23.5, 38.5, I_FARBE, "Stamm des linken i"],
    [40.5, 18.5, I_FARBE, "Punkt des rechten i"],
    [32, 38, KACHEL, "zwischen den beiden i"],
    [32, 8, KACHEL, "ueber den Punkten"],
  ]) {
    const ist = await punkt(datei, x, y);
    assert.ok(nah(ist, soll), `${name}: ${was} ist ${ist.join(",")} statt ${soll.join(",")} — Bild veraltet? (npm run marke)`);
  }
}

const RASTER = [
  "app/icon.png",
  "app/apple-icon.png",
  ...[102, 120, 144, 192, 300, 512, 1024].map((px) => `public/marke/sniixx-${px}.png`),
  "public/marke/sniixx-maskable-512.png",
  "public/marke/sniixx-voll-120.png",
  "public/marke/sniixx-voll-512.png",
  "../ios-sync/assets/icon.png",
];

test("jede Rasterfassung zeigt das ii in den Farben der SVG — auch das Icon der iOS-App", async () => {
  for (const rel of RASTER) await zeigtDasZeichen(pfad(rel), rel);
});

test("die Bilder zum Hochladen sind quadratisch, ohne Alphakanal, und die Checkliste nennt sie", async () => {
  const liste = readFileSync(new URL("../../RELEASE-CHECKLISTE.md", import.meta.url), "utf8");
  for (const [rel, px] of [
    ["public/marke/sniixx-voll-120.png", 120],
    ["public/marke/sniixx-voll-512.png", 512],
    ["../ios-sync/assets/icon.png", 1024],
  ]) {
    const m = await sharp(pfad(rel)).metadata();
    assert.deepEqual([m.width, m.height], [px, px], rel);
    assert.equal(m.hasAlpha, false, `${rel} traegt einen Alphakanal (Telegram macht daraus Schwarz, Apple lehnt ab)`);
  }
  for (const datei of ["sniixx-voll-120.png", "sniixx-voll-512.png"]) {
    assert.ok(liste.includes(datei), `RELEASE-CHECKLISTE.md nennt ${datei} nicht — sonst weiss niemand, was wohin gehoert`);
  }
});

test("favicon.ico traegt das ii (48 px)", async () => {
  const b = readFileSync(pfad("app/favicon.ico"));
  const anzahl = b.readUInt16LE(4);
  const eintraege = Array.from({ length: anzahl }, (_, i) => ({
    px: b.readUInt8(6 + 16 * i) || 256,
    laenge: b.readUInt32LE(6 + 16 * i + 8),
    versatz: b.readUInt32LE(6 + 16 * i + 12),
  }));
  const e48 = eintraege.find((e) => e.px === 48);
  assert.ok(e48, "kein 48-px-Eintrag");
  await zeigtDasZeichen(b.subarray(e48.versatz, e48.versatz + e48.laenge), "favicon.ico 48 px");
});

// ── Der Name nach aussen ─────────────────────────────────────────────────

test("„Sniixx Coach“ steht auf beiden Startseiten — Googles Markenpruefung vergleicht ihn mit dem Anmeldefenster", async () => {
  const { BOT_NAME } = await import("../lib/telegramProfil.ts");
  const name = "Sniixx Coach";
  assert.equal(BOT_NAME, name, "Telegram heisst anders als Google und die Startseite");
  // Heute ist /start der App die Startseite von sniixx.com, nach dem Wechsel
  // die Website — beide muessen den Namen sichtbar tragen.
  assert.match(lies("app/start/page.tsx"), />Sniixx Coach · Trainingsbegleiter</);
  assert.match(lies("../site/content/start/hero.md"), /^untertitel: Sniixx Coach /m);
  assert.match(lies("../site/lib/metadaten.ts"), /alternateName: "Sniixx Coach"/);
});

// ── Der Name der iOS-App ─────────────────────────────────────────────────

test("die iOS-App heisst Sniixx Sync — auf dem iPhone, in der App, im Health-Dialog und in den Texten", () => {
  assert.equal(SYNC_APP_NAME, "Sniixx Sync");
  const config = lies("../ios-sync/app.config.ts");
  assert.match(config, /^\s*name: "Sniixx Sync",$/m, "app.config.ts: der Name auf dem Home-Bildschirm");
  assert.match(config, /"Sniixx Sync liest deine Health-Daten/, "der Freigabedialog nennt die App beim alten Namen");
  assert.match(lies("../ios-sync/App.tsx"), />Sniixx Sync</, "Titel in der App");
  // Wer die App meint, nennt sie beim neuen Namen. Ausgenommen sind nur
  // Stellen, die den gleichnamigen Apple-Kurzbefehl von frueher meinen
  // (.env.example, die Ingest-Route) — der heisst auf den iPhones so.
  for (const datei of [
    "../ios-sync/app.config.ts",
    "../ios-sync/App.tsx",
    "content/impressum.md",
    "content/agb.md",
    "content/datenschutz.md",
    "../site/content/geraete.md",
    "lib/syncAppLink.ts",
  ]) {
    assert.doesNotMatch(lies(datei), /AI-Coach Sync/, `${datei} nennt noch „AI-Coach Sync"`);
  }
  for (const datei of ["content/impressum.md", "content/agb.md", "content/datenschutz.md"]) {
    assert.match(lies(datei), /„Sniixx Sync"/, `${datei} nennt die iOS-App nicht`);
  }
});
