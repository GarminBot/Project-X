// Die Bilder der Website (Phase 2, AUFTRAG-MARKETING-SEITE.md Abschnitt 4):
// jede Flaeche hat ein Bild in beiden Themen, das Manifest stimmt mit den
// Dateien ueberein, nichts liegt auf Vorrat, die hellen Bilder aller Seiten
// zusammen bleiben unter dem Budget einer einzelnen Seite, und die
// Vorschaukarte samt Icons liegt in den Massen vor, die das Layout nennt.
// Kein Bild zeigt echte Daten: die Serie kommt aus dem Demo-Konto "Mara
// Wensch" — der Test haelt fest, dass keine Datei einen echten Namen traegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const BILDER = path.join(SITE, "public", "bilder");
const BUDGET_JE_SEITE = 1.5 * 1024 * 1024;

function manifest() {
  const ts = readFileSync(path.join(SITE, "lib", "bilder.ts"), "utf8");
  const m = {};
  for (const t of ts.matchAll(/"([a-z0-9-]+)": \{ breite: (\d+), hoehe: (\d+) \}/g)) m[t[1]] = { breite: Number(t[2]), hoehe: Number(t[3]) };
  return m;
}

/** Breite und Hoehe aus dem WebP-Kopf — alle drei Formen, die ein Encoder schreibt. */
function webpMasse(buf) {
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.toString("ascii", 8, 12), "WEBP");
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { breite: 1 + buf.readUIntLE(24, 3), hoehe: 1 + buf.readUIntLE(27, 3) };
  if (chunk === "VP8 ") return { breite: buf.readUInt16LE(26) & 0x3fff, hoehe: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === "VP8L") {
    const b = buf.readUInt32LE(21);
    return { breite: (b & 0x3fff) + 1, hoehe: ((b >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`unbekannter WebP-Chunk ${chunk}`);
}

function pngMasse(buf) {
  assert.equal(buf.toString("ascii", 1, 4), "PNG");
  return { breite: buf.readUInt32BE(16), hoehe: buf.readUInt32BE(20) };
}

function quelltexte(dir, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "node_modules" || name === ".next" || name === "out") continue;
      quelltexte(p, aus);
    } else if (/\.tsx?$/.test(name)) aus.push(p);
  }
  return aus;
}
const QUELLEN = [...quelltexte(path.join(SITE, "app")), ...quelltexte(path.join(SITE, "components"))].map((f) => readFileSync(f, "utf8")).join("\n");

test("jedes Bild im Manifest liegt hell und dunkel vor, beide so gross wie eingetragen", () => {
  const m = manifest();
  assert.ok(Object.keys(m).length >= 10, "das Manifest ist leer oder unvollstaendig");
  for (const [name, masse] of Object.entries(m)) {
    for (const thema of ["hell", "dunkel"]) {
      const datei = path.join(BILDER, `${name}-${thema}.webp`);
      assert.ok(existsSync(datei), `${name}-${thema}.webp fehlt`);
      assert.deepEqual(webpMasse(readFileSync(datei)), masse, `${name}-${thema}.webp hat andere Masse als lib/bilder.ts`);
    }
  }
});

test("jede Datei unter public/bilder steht im Manifest — nichts auf Vorrat", () => {
  const m = manifest();
  for (const f of readdirSync(BILDER)) {
    const t = /^([a-z0-9-]+)-(hell|dunkel)\.webp$/.exec(f);
    assert.ok(t, `${f}: nicht nach dem Muster <name>-hell|dunkel.webp benannt`);
    assert.ok(m[t[1]], `${f} liegt vor, steht aber nicht im Manifest`);
  }
});

test("jedes Manifest-Bild wird auf einer Seite gebraucht", () => {
  // Gebraucht heisst: der Quelltext einer Seite nennt es, oder ein
  // Wissensartikel zeigt es (Kopffeld appBild) — wie bei den Fotos
  // (tests/fotos.test.mjs). Seit dem 01.12.2026 stehen die drei Bilder der
  // vier Schritte nicht mehr auf der Startseite, aber in Artikeln.
  const wissen = path.join(SITE, "content", "wissen");
  const imArtikel = new Set(
    readdirSync(wissen)
      .filter((n) => n.endsWith(".md"))
      .map((n) => /^appBild:\s*"?([a-z0-9-]+)"?\s*$/m.exec(readFileSync(path.join(wissen, n), "utf8"))?.[1])
      .filter(Boolean),
  );
  assert.ok(imArtikel.size > 0, "kein Artikel nennt ein appBild — liest der Test das Feld noch?");
  for (const name of Object.keys(manifest())) {
    assert.ok(QUELLEN.includes(`"${name}"`) || imArtikel.has(name), `${name} steht im Manifest, aber keine Seite und kein Artikel zeigt es`);
  }
});

test("die hellen Bilder aller Seiten zusammen bleiben unter dem Budget einer Seite", () => {
  let summe = 0;
  for (const f of readdirSync(BILDER)) if (f.endsWith("-hell.webp")) summe += statSync(path.join(BILDER, f)).size;
  assert.ok(summe < BUDGET_JE_SEITE, `${Math.round(summe / 1024)} KB — ueber 1.5 MB`);
});

test("kein Platzhalter mehr: keine Flaeche wartet auf Phase 2", () => {
  assert.ok(!existsSync(path.join(SITE, "components", "Platzhalter.tsx")), "Platzhalter.tsx gibt es noch");
  assert.ok(!/Phase 2 —/.test(QUELLEN), "eine Flaeche traegt noch einen Phase-2-Hinweis");
});

test("kein Bild traegt einen echten Namen — die Serie kommt aus dem Demo-Konto", () => {
  for (const f of readdirSync(BILDER)) assert.ok(!/fynn|erich|noe|christof/i.test(f), `${f} sieht nach einem echten Konto aus`);
  // Die nachgestellten Nachrichten sprechen die Demo-Athletin an.
  const nachrichten = readFileSync(path.join(SITE, "lib", "nachrichten.ts"), "utf8");
  assert.ok(nachrichten.includes("Mara"), "die Morgennachricht gehoert zum Demo-Konto Mara");
  assert.ok(!/fynn|erich|christof/i.test(nachrichten), "ein echter Name in den nachgestellten Nachrichten");
});

test("Vorschaukarte und Icons liegen in den Massen vor, die das Layout nennt", () => {
  const layout = readFileSync(path.join(SITE, "app", "layout.tsx"), "utf8");
  // Seit dem 24.09.2026 steht die Karte in lib/metadaten.ts (vorschau()), weil
  // jede Seite sie mit ihrer eigenen Adresse traegt; das Layout nimmt sie von dort.
  const metadaten = readFileSync(path.join(SITE, "lib", "metadaten.ts"), "utf8");
  assert.ok(metadaten.includes('url: "/og.png", width: 1200, height: 630'), "vorschau() nennt og.png nicht mit 1200x630");
  assert.ok(layout.includes("openGraph: vorschau()"), "das Layout nimmt die Karte nicht aus vorschau()");
  assert.deepEqual(pngMasse(readFileSync(path.join(SITE, "public", "og.png"))), { breite: 1200, hoehe: 630 });
  assert.deepEqual(pngMasse(readFileSync(path.join(SITE, "public", "apple-touch-icon.png"))), { breite: 180, hoehe: 180 });
  assert.deepEqual(pngMasse(readFileSync(path.join(SITE, "public", "favicon-32.png"))), { breite: 32, hoehe: 32 });
  for (const s of ['"/favicon.svg"', '"/favicon-32.png"', '"/apple-touch-icon.png"']) assert.ok(layout.includes(s), `${s} fehlt in den Icons`);
});

test("jedes Bild hat einen Alt-Text, und die App-Ansichten stehen in der dunklen Fassung", () => {
  const bild = readFileSync(path.join(SITE, "components", "Bild.tsx"), "utf8");
  // Bis zum 22.12.2026 folgte die Quelle dem Systemthema. Der Monster-Stil ist
  // immer schwarz (website-vorlage/ANLEITUNG.md): ein heller Screenshot, nur
  // weil das Handy hell gestellt ist, waere ein Fehler.
  assert.ok(bild.includes('thema = "dunkel"'), "ohne Angabe muss die dunkle Fassung stehen");
  assert.ok(!bild.includes("prefers-color-scheme"), "die Website ist immer dunkel, die Bilder folgen nicht dem System");
  assert.ok(/alt: string/.test(bild) && !/alt\?:/.test(bild), "alt ist Pflicht");
  // Jede Verwendung nennt einen Alt-Text — ein leerer waere ein Bild ohne Worte.
  for (const t of QUELLEN.matchAll(/<Bild\b[^>]*?alt=\{?"([^"]*)"/g)) assert.ok(t[1].length > 20, `Alt-Text zu kurz: ${t[1]}`);
});

// Die Startseite stellt zwei Bilder nebeneinander und behauptet, es sei
// dieselbe Zahl: die Wochen-Kilometer im Dashboard und die Antwort des Coachs
// im Chat. Genau das ist einmal auseinandergelaufen — die Saat zieht ihre
// Zufallswerte aus EINER Folge, und acht zusaetzliche Wochen davor haben jede
// spaetere Ziehung verschoben; im Bild stand 91.3 km, in der Beschreibung 83.2.
//
// Zwei Bildbeschreibungen miteinander zu vergleichen haette das NICHT gefangen:
// wer beide von Hand auf denselben Wert setzt, macht den Test gruen, ohne ein
// Bild anzufassen. Deshalb kommt die Zahl aus lib/demoZahlen.ts, das dieselbe
// Saat schreibt, die auch die Daten fuer die Bilder erzeugt.
test("die Zahl in den Bildbeschreibungen kommt aus der Saat, nicht aus der Hand", () => {
  const q = readFileSync(path.join(SITE, "components", "DieselbeZahl.tsx"), "utf8");
  assert.match(q, /from "@\/lib\/demoZahlen"/, "DieselbeZahl muss die Zahl aus lib/demoZahlen.ts lesen");
  const alts = [...q.matchAll(/alt=\{`([^`]+)`\}/g)].map((m) => m[1]);
  assert.equal(alts.length, 2, "erwartet zwei Bildbeschreibungen");
  for (const a of alts) {
    assert.ok(a.includes("${KM}"), "die Kilometerzahl gehoert interpoliert, nicht getippt");
    assert.doesNotMatch(a, /\d+[.,]\d+\s*Kilometer/, "getippte Kilometerzahl in der Bildbeschreibung");
  }
  const z = readFileSync(path.join(SITE, "lib", "demoZahlen.ts"), "utf8");
  for (const feld of ["wochenKm", "wochenLaufKm", "wochenRadKm", "wochenLaeufe"]) {
    assert.match(z, new RegExp(feld + ":"), feld + " fehlt in demoZahlen.ts");
  }
  assert.match(z, /ERZEUGT von werkzeug\/bilder\/seed-demo\.mjs/, "demoZahlen.ts muss als erzeugt gekennzeichnet sein");
});

// Die Saat schreibt die Datei — sonst steht sie irgendwann still daneben.
test("die Saat erzeugt lib/demoZahlen.ts", () => {
  const saat = readFileSync(path.join(SITE, "werkzeug", "bilder", "seed-demo.mjs"), "utf8");
  assert.match(saat, /lib\/demoZahlen\.ts/, "die Saat muss demoZahlen.ts schreiben");
  assert.match(saat, /wochenKm:/, "die Saat muss die Wochen-Kilometer hineinschreiben");
});

// Die Saat darf die Zahlen, die der Coach im Chat nennt, nicht tippen —
// sonst driften sie bei der naechsten Aenderung erneut lautlos weg.
test("die Saat rechnet die Zahlen des Chats aus den Einheiten", () => {
  const saat = readFileSync(path.join(SITE, "werkzeug", "bilder", "seed-demo.mjs"), "utf8");
  const chat = saat.slice(saat.indexOf("const msgs = ["), saat.indexOf("for (const m of msgs)"));
  assert.match(chat, /kmSatz/, "der Kilometer-Satz gehoert gerechnet");
  assert.match(chat, /tempoSatz/, "der Tempo-Satz gehoert gerechnet");
  assert.doesNotMatch(chat, /\d+\.\d+ km —/, "im Chat steht eine getippte Kilometerzahl");
});
