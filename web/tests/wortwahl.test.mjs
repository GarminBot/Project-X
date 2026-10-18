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
//   - lib/marketing/wortwahl.ts: die EINE Stelle, an der die Regel für die
//     Marketing-Rollen steht — dort steht das Wort als das, was man nicht
//     schreibt.
//
// Dazu die Marketing-Rollen (seit 18.10.2026): die Regel steht in den Regeln
// für alle Rollen, beim SEO-Experten, bei Marke & Recht und im Werkzeugkasten
// der Routinen (marketing-arbeiter/, wird in zwei eigene Repos veröffentlicht).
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

test("die Marketing-Rollen kennen die Wortwahl — in der App und in den Routinen", async () => {
  const { WORTWAHL_REGEL, SUCHBEGRIFFE } = await import("../lib/marketing/wortwahl.ts");
  const { FIRMENREGELN } = await import("../lib/marketing/prompt.ts");
  const { ROLLE_VON } = await import("../lib/marketing/rollen.ts");
  // Die Regeln für alle Rollen gehen auch an die Routinen über das Abo
  // (baueSystem in prompt.ts, abgeholt über /api/marketing/arbeiter/start).
  assert.ok(FIRMENREGELN.includes(WORTWAHL_REGEL), "die Regeln für alle Rollen nennen die Wortwahl nicht");
  assert.ok(ROLLE_VON.seo.auftrag.includes(SUCHBEGRIFFE), "der SEO-Experte kennt die Suchbegriffe nicht");
  assert.ok(ROLLE_VON.recht.auftrag.includes(WORTWAHL_REGEL), "Marke & Recht prüft die Wortwahl nicht");
  const arbeiter = (p) => readFileSync(path.join(WEB, "..", "marketing-arbeiter", p), "utf8");
  assert.ok(arbeiter("ANWEISUNG.md").includes(WORTWAHL_REGEL), "die Anweisung der Routinen nennt die Wortwahl nicht");
  assert.match(arbeiter("rollen/seo.md"), /Trainingsplan erstellen/, "das SEO-Handbuch nennt die Suchbegriffe nicht");
  assert.match(arbeiter("rollen/recht.md"), /nie „Begleiter“/, "das Handbuch von Marke & Recht prüft die Wortwahl nicht");
});

test("im Werkzeugkasten der Routinen heisst Sniixx nirgends Begleiter", () => {
  // Erlaubt ist das Wort nur in der Regel selbst, die sagt, dass man es nicht schreibt.
  const REGEL = /nie „Begleiter“ oder „Trainingsbegleiter“/g;
  const funde = [];
  for (const p of dateien(path.join(WEB, "..", "marketing-arbeiter"), /\.(md|html|mjs|css)$/)) {
    const text = readFileSync(p, "utf8").replace(REGEL, "");
    const m = text.match(BEGLEITER);
    if (m) funde.push(`${path.relative(path.join(WEB, ".."), p)}: „${text.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, " ")}“`);
  }
  assert.deepEqual(funde, []);
});
