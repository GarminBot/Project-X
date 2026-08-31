// RF-01.3 gilt auch RUECKWIRKEND — und im Cron-Pfad.
//
// ── DIE LUECKE, DIE DIESER TEST SCHLIESST ──────────────────────────────────
//
// zweitsignalPflicht wurde in detectOverload eingebaut und von den beiden
// Kontext-Aufrufern gesetzt. Zwei WEITERE Aufrufer lagen in overload.ts selbst
// und bekamen ihn nicht:
//
//   flagWochenRueckblick — rechnet die Vorwochen nach und speist damit die
//   NFOR-Eskalation (12.2, drei Wochen in Folge -> Fachverweis). Ohne den
//   Durchgriff entstand genau diese Eskalation bei einer Athletin aus dem
//   Muster, das RF-01 als ERWARTBAR beschreibt: HRV faellt luteal um 3-9 %,
//   der Ruhepuls steigt um rund 3 %. Beides zusammen ist flagAktiv.
//
//   loadOverloadVerdict — der Pfad des plan-review-Cron, also die Stelle, an
//   der der Plan tatsaechlich zurueckgenommen wird.
//
// Beide Male haette RF-01 damit im Chat gegolten und in der Planung nicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const { flagWochenRueckblick } = await import("../lib/overload.ts");

const HEUTE = "2026-08-31";
const tag = (n) => new Date(Date.parse(`${HEUTE}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/**
 * 90 Tage Historie. Die Baseline (Tag 15+) ist ruhig, die letzten 15 Tage
 * zeigen das Lutealmuster: HRV deutlich unter der Norm, Ruhepuls darueber —
 * und einen Schlaf, der je nach Fall in Ordnung ist oder nicht.
 */
function verlauf({ schlafKurz }) {
  return Array.from({ length: 90 }, (_, i) => {
    const luteal = i < 15;
    return {
      date: tag(i),
      hrv: luteal ? 44 : 60,
      restingHr: luteal ? 54 : 46,
      restingHrMethod: "device",
      sleepHours: luteal && schlafKurz ? 5.5 : 8,
    };
  });
}

const LEER_LAST = new Map();
const KEINE_EINHEITEN = [];

const rueckblick = (days, zweitsignalPflicht) =>
  flagWochenRueckblick({
    days,
    dailyLoadByDate: LEER_LAST,
    activities: KEINE_EINHEITEN,
    today: HEUTE,
    zweitsignalPflicht,
  });

test("das Lutealmuster allein treibt die NFOR-Eskalation NICHT mehr", () => {
  const days = verlauf({ schlafKurz: false });

  // Gegenprobe im selben Test: ohne die Pflicht feuert genau dieses Muster.
  const ohne = rueckblick(days, false);
  assert.ok(ohne > 0, `Vorbedingung: ohne Zweitsignal-Pflicht muss das Muster ausloesen (war ${ohne})`);

  const mit = rueckblick(days, true);
  assert.equal(mit, 0, "HRV und Ruhepuls zusammen sind bei einer Athletin kein Eskalationsgrund");
});

test("mit einem echten Zweitsignal eskaliert es weiterhin", () => {
  // Der Schlaf liegt in `days` und ist damit auch im Rueckblick verfuegbar —
  // die Pflicht macht die Pruefung strenger, nicht wirkungslos.
  const mit = rueckblick(verlauf({ schlafKurz: true }), true);
  assert.ok(mit > 0, "kurzer Schlaf ist ein gueltiges Zweitsignal und muss durchgreifen");
});

test("fuer einen Mann aendert sich nichts", () => {
  const days = verlauf({ schlafKurz: false });
  assert.equal(rueckblick(days, false), rueckblick(days, undefined), "ohne Angabe gilt das bisherige Verhalten");
});

// ── Verdrahtungs-Waechter ─────────────────────────────────────────────────
//
// Die Tests oben pruefen die Funktion. Dieser prueft, dass sie auch so
// AUFGERUFEN wird — die eigentliche Fehlerklasse war ein fehlender Parameter
// an einer Aufrufstelle, nicht eine falsche Funktion.

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function dateien(ordner, raus = []) {
  for (const name of readdirSync(ordner)) {
    if (name === "node_modules" || name === ".next") continue;
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) dateien(pfad, raus);
    else if (/\.(ts|tsx)$/.test(name)) raus.push(pfad);
  }
  return raus;
}

/** Argumentblock eines Aufrufs, ueber Klammerzaehlung. */
function aufrufe(quelle, marke) {
  const raus = [];
  let i = quelle.indexOf(marke);
  while (i >= 0) {
    let tiefe = 0;
    let j = i + marke.length - 1;
    for (; j < quelle.length; j++) {
      const z = quelle[j];
      if (z === "{" || z === "(") tiefe++;
      else if (z === "}" || z === ")") {
        tiefe--;
        if (tiefe === 0) break;
      }
    }
    raus.push(quelle.slice(i, j + 1));
    i = quelle.indexOf(marke, j);
  }
  return raus;
}

test("jeder detectOverload- und flagWochenRueckblick-Aufruf uebergibt zweitsignalPflicht", () => {
  const fehlend = [];
  let gefunden = 0;
  for (const pfad of [...dateien(join(WURZEL, "lib")), ...dateien(join(WURZEL, "app"))]) {
    const rel = pfad.slice(WURZEL.length).split(String.fromCharCode(92)).join("/").replace(/^[/]/, "");
    const quelle = readFileSync(pfad, "utf8");
    for (const marke of ["detectOverload({", "flagWochenRueckblick({"]) {
      for (const [n, block] of aufrufe(quelle, marke).entries()) {
        gefunden++;
        if (!block.includes("zweitsignalPflicht")) fehlend.push(`${rel}: ${marke} (Aufruf ${n + 1})`);
      }
    }
  }
  assert.ok(gefunden >= 4, `nur ${gefunden} Aufrufe gefunden — die Suche greift nicht mehr`);
  assert.deepEqual(
    fehlend,
    [],
    "Diese Aufrufer setzen zweitsignalPflicht nicht. Dort gilt RF-01.3 nicht:\n  " + fehlend.join("\n  "),
  );
});

test("loadOverloadVerdict nimmt das Geschlecht entgegen und leitet es ab", () => {
  const quelle = readFileSync(join(WURZEL, "lib", "overload.ts"), "utf8");
  assert.match(quelle, /export async function loadOverloadVerdict\([\s\S]*?sex\?: string \| null,/);
  assert.match(quelle, /const zweitsignalPflicht = istAthletin\(sex\)/);
  // Und der einzige Aufrufer muss ihn auch mitgeben — sonst ist der Parameter
  // ein Angebot, das niemand annimmt.
  const cron = readFileSync(join(WURZEL, "app", "api", "cron", "plan-review", "route.ts"), "utf8");
  const block = aufrufe(cron, "loadOverloadVerdict(")[0] ?? "";
  assert.match(block, /profile\.sex/, "der plan-review-Cron gibt profile.sex nicht mit");
});
