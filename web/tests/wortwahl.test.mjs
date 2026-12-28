// Kein «Begleiter» in den Texten der App (18.10.2026, Fynn: "nach Begleiter
// sucht niemand. Ersetzen durch Wörter, welche benutzt werden, wie
// Trainingsplan"). Gemessen: Google schlägt zu «trainingsbegleiter» nichts
// vor, zu «trainingsplan» Dutzende Varianten. Die Website prüft dasselbe in
// site/tests/sprache.test.mjs.
//
// Geprüft wird, was jemand liest: Seiten, Komponenten und Bibliotheken ohne
// Kommentare (Titel, Manifest, Mails, Prompts) und die Inhalte unter content/.
// Drei Ausnahmen, alle mit Grund:
//   - content/agb.md und content/datenschutz.md: dort steht, was der Athlet
//     unterschrieben hat; ein Wort für die Suche ist kein Grund, einen
//     Vertragstext zu ändern (und die Einwilligungsfassung hängt am Stand).
//   - lib/marketing/pruefung.ts: das Wort steht dort in Suchmustern, die es
//     (und Superlative wie "der einzige Trainingsbegleiter") in Werbetexten
//     fangen — kein Text, den jemand zu sehen bekommt.
//   - lib/marketing/wortwahl.ts: dort steht das Wort als das, was man nicht
//     schreibt.
//
// Dazu die Folien-Vorlagen in marketing-arbeiter/ (seit 18.10.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.DATABASE_URL ??= "postgresql://x:y@localhost:5432/ungenutzt";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const WEB = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const AUSNAHMEN = new Set(["content/agb.md", "content/datenschutz.md", "lib/marketing/pruefung.ts", "lib/marketing/wortwahl.ts"]);
// Nur das Nomen: „Begleiterscheinung“ ist ein anderes Wort.
const BEGLEITER = /begleiter(?:in|innen)?(?![a-zäöüß])/i;

function dateien(dir, muster, aus = []) {
  if (!existsSync(dir)) return aus;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) dateien(p, muster, aus);
    else if (muster.test(name)) aus.push(p);
  }
  return aus;
}

/** Kommentare raus: was im Quelltext erklärt wird, sieht niemand. */
function ohneKommentare(text) {
  return text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

test("kein «Begleiter» in den Texten der App (ausser AGB und Datenschutz)", () => {
  const liste = [
    ...["app", "components", "lib"].flatMap((d) => dateien(path.join(WEB, d), /\.tsx?$/)),
    ...dateien(path.join(WEB, "content"), /\.md$/),
  ];
  assert.ok(liste.length > 100, `nur ${liste.length} Dateien gefunden — stimmt der Pfad?`);
  const funde = [];
  for (const p of liste) {
    const rel = path.relative(WEB, p).replace(/\\/g, "/");
    if (AUSNAHMEN.has(rel)) continue;
    const roh = readFileSync(p, "utf8");
    const text = rel.endsWith(".md") ? roh.replace(/^#(?!#).*$/gm, "") : ohneKommentare(roh);
    const m = text.match(BEGLEITER);
    if (m) funde.push(`${rel}: „${text.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, " ")}“`);
  }
  assert.deepEqual(funde, []);
});

test("die Startseite der App trägt den Namen und den Suchbegriff", () => {
  // "Sniixx Coach" verlangt Googles Markenprüfung (tests/marke.test.mjs),
  // "Trainingsplan" ist der Begriff, nach dem gesucht wird.
  assert.match(readFileSync(path.join(WEB, "app/start/page.tsx"), "utf8"), />Sniixx Coach · [^<]*Trainingsplan[^<]*</);
  const layout = readFileSync(path.join(WEB, "app/layout.tsx"), "utf8");
  assert.match(layout, /default: "Sniixx — [^"]*Trainingsplan[^"]*"/, "der Titel ohne eigene Seite nennt den Trainingsplan nicht");
});

test("im Folien-Werkzeugkasten heisst Sniixx nirgends Begleiter", () => {
  const liste = dateien(path.join(WEB, "..", "marketing-arbeiter"), /\.(md|html|mjs|css)$/);
  assert.ok(liste.length > 5, `nur ${liste.length} Dateien gefunden — stimmt der Pfad?`);
  const funde = [];
  for (const p of liste) {
    const text = readFileSync(p, "utf8");
    const m = text.match(BEGLEITER);
    if (m) funde.push(`${path.relative(path.join(WEB, ".."), p)}: „${text.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, " ")}“`);
  }
  assert.deepEqual(funde, []);
});
