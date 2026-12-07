// Die Marke: EIN Zeichen und EIN Name je Ding (entschieden am 24.09.2026).
//
// Vorher trug die Website das ii (site/public/favicon.svg) und die App ein
// geometrisches S (public/marke/sniixx.svg, Kopfzeile, Offline-Seite, Icons,
// iOS-App) — zwei Zeichen fuer eine Firma, und fuer Google-Logo, App-Icon und
// Bot-Bild haette jemand raten muessen, welches gilt. Die Sync-App hiess
// „AI-Coach Sync", der Rest „Sniixx". Jetzt: das ii ueberall, die iOS-App
// heisst „Sniixx Sync". Seit dem 25.09.2026 in Signalrot (Vorlage „B2 ·
// Signalrot"); die App zuerst, Website und Sync-App in einer zweiten Runde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { SYNC_APP_NAME } from "../lib/syncAppLink.ts";

const pfad = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const lies = (rel) => readFileSync(pfad(rel), "utf8");

/** Kachel und Pfade einer Zeichnung, Leerraum vereinheitlicht — in Reihenfolge. */
const zeichnung = (text) =>
  [...text.matchAll(/<(rect|path)\b[^>]*\/>/g)].map((m) =>
    m[0].replace(/\s+/g, " ").replace(/\s*\/>$/, "/>").replace(/fill-rule=|fillRule=/g, "fill-rule="),
  );

// Seit dem 25.09.2026 (Vorlage „B2 · Signalrot"): Kachel in Signalrot, die
// beiden i weiss und geneigt (Form 3 „Schräg"), 100er-Raster statt 64er.
const ZEICHEN = lies("public/marke/sniixx.svg");
const farbe = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
const KACHEL = farbe(ZEICHEN.match(/<rect width="100" height="100" rx="[\d.]+" fill="#([0-9a-f]{6})"/i)[1]);
const I_FARBE = farbe(ZEICHEN.match(/<path d="[^"]+" fill="#([0-9a-f]{6})"/i)[1]);

test("das Zeichen ist Signalrot mit weissen i, Form Schräg", () => {
  assert.deepEqual(KACHEL, farbe("d92b20"), "die Kachel ist nicht Signalrot");
  assert.deepEqual(I_FARBE, farbe("ffffff"), "die i sind nicht weiss");
  // Die Neigung: die Unterkante des linken Stamms liegt links von der Oberkante.
  assert.match(ZEICHEN, /M32\.39 47L45\.39 47L39\.36 78L26\.36 78Z/,"Stamm des linken i nicht in der Form Schräg");
});

test("ein Zeichen: SVG, Kopfzeile und Offline-Seite zeichnen dieselbe Kachel und dieselben Pfade", () => {
  const soll = zeichnung(ZEICHEN);
  assert.equal(soll.length, 3, "Kachel, Staemme, Punkte");
  for (const datei of ["components/Zeichen.tsx", "public/offline.html"]) {
    assert.deepEqual(zeichnung(lies(datei)), soll, `${datei} zeichnet ein anderes Zeichen als public/marke/sniixx.svg`);
  }
});

// Die Website ist seit der zweiten Runde (25.09.2026) umgestellt; ihr Logo
// (site/components/Wortmarke.tsx) zeichnet Kachel und i mit denselben Pfaden.
test("die Website zeichnet dasselbe Zeichen — Favicon und Logo der Kopfzeile", () => {
  assert.deepEqual(zeichnung(lies("../site/public/favicon.svg")), zeichnung(ZEICHEN));
  const logo = lies("../site/components/Wortmarke.tsx");
  for (const teil of zeichnung(ZEICHEN)) {
    assert.ok(zeichnung(logo).includes(teil), `site/components/Wortmarke.tsx zeichnet ${teil.slice(0, 60)} nicht`);
  }
  // Und die Wortmarke selbst: dieselben Pfade wie in der App.
  const pfade = (t) => [...t.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
  const app = pfade(lies("components/Wortmarke.tsx"));
  assert.equal(app.length, 3);
  for (const d of app) assert.ok(pfade(logo).includes(d), "die Wortmarke der Website weicht von der der App ab");
});

// Das Bild nach der Einheit (lib/einheitBild.ts) zeichnet Zeichen und
// Wortmarke als SVG-Zeichenkette — Satori kennt keine React-Komponente aus
// components/. Dieselben Pfade, sonst traegt jedes geteilte Trainingsbild ein
// zweites Logo.
test("das Bild nach der Einheit zeichnet dasselbe Zeichen und dieselbe Wortmarke", () => {
  const bild = lies("lib/einheitBild.ts");
  assert.deepEqual(zeichnung(bild).slice(0, 3), zeichnung(ZEICHEN), "lib/einheitBild.ts zeichnet ein anderes Zeichen");
  const pfade = (t) => [...t.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
  for (const d of pfade(lies("components/Wortmarke.tsx"))) {
    assert.ok(pfade(bild).includes(d), "die Wortmarke im Bild weicht von components/Wortmarke.tsx ab");
  }
});

test("die Kopfzeile zeigt Zeichen und Wortmarke, nirgends mehr der S-Bogen", () => {
  const nav = lies("components/Nav.tsx");
  assert.match(nav, /import Zeichen from "\.\/Zeichen";/);
  assert.match(nav, /import Wortmarke from "\.\/Wortmarke";/);
  assert.match(nav, /<Zeichen className="[^"]*h-7 w-7/);
  assert.match(nav, /<Wortmarke className="/);
  assert.doesNotMatch(nav, /^\s*S\s*$/m,"der Buchstabe S steht noch als Kachel in der Kopfzeile");
  for (const datei of ["components/Nav.tsx", "components/Zeichen.tsx", "public/offline.html", "public/marke/sniixx.svg"]) {
    assert.doesNotMatch(lies(datei), /A 140 140/, `${datei}: der Bogen des alten S`);
  }
  // Die i der Wortmarke sind Signalrot in BEIDEN Fassungen — so steht es in
  // der Vorlage auf hellem wie auf dunklem Grund.
  assert.match(lies("components/Wortmarke.tsx"), /fill="#d92b20"/);
});

/** Ein Pixel an einer Stelle der 100er-Zeichnung, als [r,g,b]. */
async function punkt(datei, x100, y100) {
  const { data, info } = await sharp(datei).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const x = Math.floor((x100 / 100) * info.width);
  const y = Math.floor((y100 / 100) * info.height);
  const i = (y * info.width + x) * info.channels;
  return Array.from(data.subarray(i, i + 3));
}
const nah = (ist, soll) => ist.every((v, i) => Math.abs(v - soll[i]) <= 6);

/** Prueft an vier Stellen, dass das Bild das ii zeigt und nicht veraltet ist. */
async function zeigtDasZeichen(datei, name) {
  for (const [x, y, soll, was] of [
    [35.9, 62.5, I_FARBE, "Stamm des linken i"],
    [65.9, 26.5, I_FARBE, "Punkt des rechten i"],
    [47.4, 62.5, KACHEL, "zwischen den beiden i"],
    [50, 10, KACHEL, "ueber den Punkten"],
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
];

test("jede Rasterfassung der App zeigt das ii in den Farben der SVG", async () => {
  for (const rel of RASTER) await zeigtDasZeichen(pfad(rel), rel);
});

// Seit dem 07.12.2026 scharf: bis dahin trug die Sync-App das gruene ii von
// vor dem 25.09. und dieser Test stand als „todo".
test("das Icon der iOS-App zeigt dasselbe ii", async () => {
  await zeigtDasZeichen(pfad("../ios-sync/assets/icon.png"), "../ios-sync/assets/icon.png");
  // Android legt das Bild auf eine eigene Flaeche: dieselbe Farbe wie die Kachel.
  const kachelHex = ZEICHEN.match(/<rect width="100" height="100" rx="[\d.]+" fill="(#[0-9a-f]{6})"/i)[1];
  assert.ok(
    lies("../ios-sync/app.config.ts").includes(`adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "${kachelHex}" }`),
    `app.config.ts: der Grund des Android-Icons ist nicht die Kachelfarbe ${kachelHex}`,
  );
});

// Die Sync-App ist keine Web-Seite und kennt die CSS-Tokens nicht. Ihre Farben
// stehen in ios-sync/src/farben.ts und sind dieselben wie die der App — sonst
// laeuft sie beim naechsten Farbwechsel wieder allein weiter (vom 25.09. bis
// 07.12.2026 war sie gruen, waehrend alles andere rot war).
test("die Sync-App traegt die Farben der App, auf dem iPhone und auf Android", async () => {
  const { HELL, DUNKEL } = await import("../../ios-sync/src/farben.ts");
  const css = lies("app/globals.css");
  // Jedes Token steht zuerst im hellen :root, danach im dunklen Block.
  const token = (name) => [...css.matchAll(new RegExp(`^\\s*--${name}: (#[0-9a-f]{6});`, "gm"))].map((m) => m[1]);
  for (const [feld, name] of [
    ["bg", "background"],
    ["text", "foreground"],
    ["leise", "muted"],
    ["linie", "hairline"],
    ["brand", "brand"],
    ["flaeche", "brand-fill"],
  ]) {
    const [hell, dunkel] = token(name);
    assert.ok(hell && dunkel, `--${name} steht nicht hell und dunkel in globals.css`);
    assert.equal(HELL[feld], hell, `farben.ts HELL.${feld} ist nicht --${name}`);
    assert.equal(DUNKEL[feld], dunkel, `farben.ts DUNKEL.${feld} ist nicht --${name} (dunkel)`);
  }
  for (const datei of ["../ios-sync/App.tsx", "../ios-sync/AppAndroid.tsx"]) {
    const q = lies(datei);
    assert.ok(q.includes('import { DUNKEL, HELL, type Farben } from "./src/farben";'), `${datei} nimmt die Farben nicht aus src/farben.ts`);
    assert.doesNotMatch(q, /const (HELL|DUNKEL)\b/, `${datei} fuehrt eine eigene Farbliste`);
    // Weiss steht nur auf der Flaeche (Signalrot): ein gefuellter Knopf in
    // `brand` waere dunkel Weiss auf Hellrot, 3.1:1.
    const knoepfe = q.match(/<Knopf [^\n]*\/>/g) ?? [];
    assert.ok(knoepfe.length >= 5, `${datei}: Knoepfe nicht gefunden — prueft dieser Test noch etwas?`);
    for (const k of knoepfe) {
      const gefuellt = !k.includes(" leicht");
      assert.equal(k.includes("farbe={c.flaeche}"), gefuellt, `${datei}: ${k.slice(0, 60)} — gefuellt heisst c.flaeche, Umriss nie`);
    }
  }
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
  assert.match(lies("app/start/page.tsx"), />Sniixx Coach · [^<]+</);
  assert.match(lies("../site/content/start/hero.md"), /^untertitel: Sniixx Coach /m);
  // Die strukturierten Daten der Website baut seit dem 12.11.2026 lib/strukturdaten.ts.
  assert.match(lies("../site/lib/strukturdaten.ts"), /alternateName: "Sniixx Coach"/);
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
