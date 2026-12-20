// Guard: es gibt genau EINEN Weg nach draussen zu einem Sprachmodell.
//
// ── WARUM ES DIESEN GUARD GIBT ──────────────────────────────────────────────
// Vor diesem Umbau instanziierten ZEHN Dateien ausserhalb von lib/llm/ ihren
// eigenen Anthropic-Client, und Modell-IDs standen an sieben Stellen. Die Folge
// war live messbar: eine einzelne Chat-Nachricht loeste Aufrufe bei ZWEI
// Anbietern aus, obwohl fuer den Chat ausdruecklich einer konfiguriert war —
// und die vier teuersten Pfade (Plan, Post-Workout, Naehrstoff, Bild)
// ignorierten die Modellwahl des Kontos stillschweigend.
//
// Ein Aufraeumen allein haelt nicht: der naechste "schnell mal hier direkt
// aufrufen" bringt es zurueck, und zwar unsichtbar. Deshalb dieser Guard.
//
// ── WO ER LAEUFT ────────────────────────────────────────────────────────────
// In `npm run build`, also bei JEDEM Vercel-Deploy. Ein Commit, der die Regel
// bricht, laesst das Deployment scheitern statt nur eine Warnung zu erzeugen.
// Das ist bewusst haerter als ein CI-Test: dieses Projekt hat keine CI mehr
// (die GitHub-Workflows sind entfernt), und ein Schutz, an den man sich
// erinnern muss, ist in diesem Projekt schon mehrfach verlorengegangen.
//
// ── WAS ER NICHT PRUEFT, UND WARUM ──────────────────────────────────────────
// TYP-Importe (`import type Anthropic from "@anthropic-ai/sdk"`) sind erlaubt.
// Sie erzeugen keinen Client und keinen Aufruf; das Paket ist nach dem
// Kompilieren gar nicht mehr referenziert. Die Werkzeug-Definitionen des Coachs
// sind durchgehend als `Anthropic.Tool` typisiert — sie zu verbieten hiesse,
// vierzehn Werkzeugdateien umzuschreiben, ohne dem eigentlichen Problem
// naeherzukommen.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const WURZEL = process.cwd();

/** Verzeichnisse, die gar nicht durchsucht werden. */
// "scratch" ist der Wegwerf-Ordner fuer Pruefskripte (in .gitignore), "tests"
// enthaelt die Nachweise selbst — an beiden Orten stehen Modell-IDs bewusst als
// Testdaten. Der Guard prueft den PRODUKTIONSCODE, nicht seine eigenen Tests;
// tests/guard.test.mjs prueft im Gegenzug, dass er wirklich anschlaegt.
const UEBERSPRINGEN = new Set(["node_modules", ".next", ".git", "public", "db", "scratch", "tests"]);

/**
 * Die Provider-Schicht. NUR hier darf das SDK instanziiert und eine Modell-ID
 * hingeschrieben werden.
 */
const PROVIDER_SCHICHT = ["lib", "llm"].join(sep) + sep;

/**
 * Zusaetzlich fuer MODELL-IDs erlaubt (nicht fuer SDK-Aufrufe):
 * die Preistabelle. Sie muss dieselben IDs kennen, um abzurechnen — und sie
 * bewusst doppelt zu fuehren ist richtig: modelle.ts entscheidet, was passieren
 * DARF, pricing.ts rechnet ab, was passiert IST.
 */
const MODELL_ID_AUSNAHMEN = [join("lib", "pricing.ts")];

/** Regeln. Jede meldet Datei, Zeile und was zu tun ist. */
const REGELN = [
  {
    name: "SDK-Client ausserhalb der Provider-Schicht",
    // Wert-Import des SDK (nicht `import type`) oder eine Instanziierung.
    muster: /^\s*import\s+(?!type\s)[\w{*][^;]*from\s+["']@anthropic-ai\/sdk["']|new\s+Anthropic\s*\(|require\(\s*["']@anthropic-ai\/sdk["']\s*\)/,
    erlaubt: (p) => p.startsWith(PROVIDER_SCHICHT),
    hinweis: "Ruf das Modell ueber lib/llm/ auf (frageModell, chatAufruf, strukturierterAufruf, batch).",
  },
  {
    name: "Direkter OpenRouter-Aufruf",
    muster: /openrouter\.ai\/api/,
    erlaubt: (p) => p.startsWith(PROVIDER_SCHICHT),
    hinweis: "Der Anbieter wird in lib/llm/ am Modellnamen bestimmt, nicht am Aufrufort.",
  },
  {
    name: "Importierte Anthropic-Modellkonstante ausserhalb des Routings",
    // Review-Befund Phase 4 (mitSparModell): `stark: SONNET` an drei
    // Aufrufstellen war eine ZWEITE Routing-Stelle neben route() — jeder
    // Fehlschlag landete automatisch und am Budget-Waechter vorbei bei
    // Anthropic. Die Regel "Hartkodierte Modell-ID" unten prueft nur
    // String-Literale; eine importierte Konstante ging durch. Ausnahme:
    // lib/phasePlan.ts (HAIKU fuer die budget_tokens-Denk-Form des
    // Batch-Requests, SONNET als PLAN_MODELL-Default des Anthropic-only-
    // Batch-Wegs — genutzt von measure-Route und Tests).
    // OHNE Herkunfts-Anker (Runde 3): mit `from ".../llm/modelle"` im Muster
    // liess sich die Regel ueber einen Re-Export umgehen — der tote
    // `export { HAIKU, SONNET }` in modelRouting.ts ist deshalb entfernt,
    // und die Regel prueft den NAMEN, egal woher er kommt. Bei diesen drei
    // Namen ist eine zufaellige Kollision unwahrscheinlich genug.
    // `ganzeDatei`: ein mehrzeiliger Import wuerde der zeilenweisen Pruefung
    // entgehen — diese Regel laeuft deshalb gegen den Dateiinhalt am Stueck.
    muster: /import\s*\{[^}]*\b(SONNET|HAIKU|PRO)\b[^}]*\}\s*from/,
    ganzeDatei: true,
    erlaubt: (p) => p.startsWith(PROVIDER_SCHICHT) || p === join("lib", "modelRouting.ts") || p === join("lib", "phasePlan.ts"),
    hinweis: "Das Modell kommt aus route()/routeFuerAthlet(); ein Rueckfall-Ziel aus rueckfallModellFuer().",
  },
  {
    name: "Hartkodierte Modell-ID",
    // Unsere echten IDs, nicht jedes Wort mit "claude" darin. Die Liste der
    // Praefixe ist eine POSITIVLISTE und veraltet still, wenn ein Modell einer
    // neuen Familie dazukommt (Review-Befund 27.08.: z-ai/ fehlte) —
    // tests/guard.test.mjs haelt sie deshalb gegen JEDE id aus MODELLE.
    muster: /["'`](claude-[a-z0-9][a-z0-9.-]*|deepseek\/[a-z0-9][a-z0-9.-]*|z-ai\/[a-z0-9][a-z0-9.-]*|minimax\/[a-z0-9][a-z0-9.-]*|mistralai\/[a-z0-9][a-z0-9.-]*|google\/[a-z0-9][a-z0-9.-]*)["'`]/,
    erlaubt: (p) => p.startsWith(PROVIDER_SCHICHT) || MODELL_ID_AUSNAHMEN.includes(p),
    hinweis: "Modell-IDs gehoeren in lib/llm/modelle.ts; das Modell kommt aus route()/routeFuerAthlet().",
  },
];

/** Zeilen, die eine Regel bewusst nennen duerfen (Kommentare, Doku). */
function istKommentar(zeile) {
  const t = zeile.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*");
}

function* dateien(verzeichnis) {
  for (const eintrag of readdirSync(verzeichnis)) {
    if (UEBERSPRINGEN.has(eintrag)) continue;
    const voll = join(verzeichnis, eintrag);
    if (statSync(voll).isDirectory()) {
      yield* dateien(voll);
    } else if (/\.(ts|tsx|mts|mjs|js)$/.test(eintrag)) {
      yield voll;
    }
  }
}

const funde = [];
for (const voll of dateien(WURZEL)) {
  const pfad = relative(WURZEL, voll);
  // Der Guard selbst nennt die Muster naturgemaess.
  if (pfad === join("scripts", "guard-llm.mjs")) continue;
  const inhalt = readFileSync(voll, "utf8");
  const zeilen = inhalt.split("\n");
  zeilen.forEach((zeile, i) => {
    if (istKommentar(zeile)) return;
    for (const regel of REGELN) {
      if (regel.ganzeDatei) continue;
      if (regel.muster.test(zeile) && !regel.erlaubt(pfad)) {
        funde.push({ pfad, zeile: i + 1, regel: regel.name, hinweis: regel.hinweis, text: zeile.trim().slice(0, 110) });
      }
    }
  });
  // ganzeDatei-Regeln laufen gegen den Inhalt am Stueck (mehrzeilige
  // Importe!), die Zeilennummer kommt aus dem Match-Index. Die zeilenweise
  // Kommentar-Ausnahme greift hier bewusst nicht — ein Import steht nicht in
  // einem Kommentar, und wer das Muster in Prosa nennt, schreibt es ohne
  // `from` dahinter.
  for (const regel of REGELN) {
    if (!regel.ganzeDatei || regel.erlaubt(pfad)) continue;
    const m = regel.muster.exec(inhalt);
    if (m) {
      const zeile = inhalt.slice(0, m.index).split("\n").length;
      funde.push({ pfad, zeile, regel: regel.name, hinweis: regel.hinweis, text: m[0].replace(/\s+/g, " ").slice(0, 110) });
    }
  }
}

if (funde.length === 0) {
  console.log("Guard: ein einziger Weg nach draussen — in Ordnung.");
  process.exit(0);
}

console.error(`\nGuard fehlgeschlagen: ${funde.length} Stelle(n) umgehen die Provider-Schicht.\n`);
for (const f of funde) {
  console.error(`  ${f.pfad}:${f.zeile}  [${f.regel}]`);
  console.error(`      ${f.text}`);
  console.error(`      -> ${f.hinweis}\n`);
}
process.exit(1);
