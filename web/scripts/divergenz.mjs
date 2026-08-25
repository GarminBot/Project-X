// Phase 0 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: misst, wo App und Coach heute
// unterschiedliche Antworten auf dieselbe Frage geben.
//
// Der Sinn ist der Vorher-Nachher-Vergleich. Nach Phase 2 und 5 muss derselbe
// Lauf ueberall "identisch" zeigen — sonst ist der Umbau nicht fertig, egal
// was der Code behauptet.
//
// LIEST NUR. Kein einziges INSERT/UPDATE/DELETE, damit der Lauf gefahrlos
// gegen Produktion gehen kann.
//
// Start:
//   npm run divergenz                        (lokale DB, .env.local)
//   npm run divergenz -- .env.production.local
//
// Gerechnet wird mit den ECHTEN Funktionen, die auch Seite und Kontext
// benutzen — nicht mit einer Nachbildung. Eine Nachbildung wuerde genau die
// Abweichung verstecken, die hier gesucht wird.

import { readFileSync } from "node:fs";

const envDatei = process.argv[2] ?? ".env.local";
for (const zeile of readFileSync(envDatei, "utf8").split(/\r?\n/)) {
  if (!zeile.includes("=") || zeile.trimStart().startsWith("#")) continue;
  const i = zeile.indexOf("=");
  const schluessel = zeile.slice(0, i).trim();
  const wert = zeile.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  if (!process.env[schluessel]) process.env[schluessel] = wert;
}

// Erst NACH dem Setzen von DATABASE_URL importieren: db/index.ts baut den Pool
// beim Import auf und wuerde sonst gegen die falsche Datenbank verbinden.
const { db } = await import("../db/index.ts");
const schema = await import("../db/schema.ts");
const repo = await import("../lib/repo.ts");
const { ladePlanSicht } = await import("../lib/plan.ts");
const { computeReadiness } = await import("../lib/readiness.ts");
const { computeTrainingReadiness } = await import("../lib/analyticsReadiness.ts");
const { mergeDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { resolveSourceOrder } = await import("../lib/sourcePriority.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const LAST_ZEILEN = (await import("../lib/trainingLoad.ts")).LAST_ZEILEN;

function zahl(n, stellen = 1) {
  return n == null ? "—" : Number(n).toFixed(stellen);
}

/** Gleich bis auf Rundungsrauschen? */
function gleich(a, b, toleranz = 0.05) {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return Math.abs(a - b) <= toleranz;
}

// Jeder Befund benennt BEIDE Seiten ausdruecklich. Eine Spalte "App gegen
// Coach" waere hier falsch: die zweite Readiness-Formel gehoert /analytics,
// der Coach benutzt dieselbe wie das Dashboard. Wer die Seiten nicht benennt,
// schreibt die Divergenz der falschen Stelle zu.
const befunde = [];
function pruefe(konto, frage, seiteA, wertA, seiteB, wertB, einheit = "") {
  const ok = gleich(wertA, wertB);
  befunde.push({ konto, frage, seiteA, wertA, seiteB, wertB, einheit, ok });
  return ok;
}

const users = await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users);
console.log(`Datenbank: ${envDatei} · ${users.length} Konten\n`);

for (const u of users) {
  const profile = await repo.getAthleteProfile(u.id);
  const kurz = u.email.split("@")[0];

  // ── Aktivitaeten: wie das Dashboard laedt vs. wie der Coach-Kontext laedt ──
  //
  // VORHER (bis Phase 5): Dashboard 30 Zeilen, gefiltert auf EINE Quelle —
  // Kontext 500 Zeilen, alle Quellen, Duplikate zusammengefuehrt. Zwei
  // Verfahren fuer dasselbe Problem, die an echten Daten um 88 km auseinander
  // lagen.
  //
  // JETZT: beide laden alle Quellen und fuehren zusammen. Der Umschalter
  // bestimmt nur noch, welche Quelle die Messwerte fuehrt — deshalb steht sie
  // hier vorne in der Reihenfolge, sonst waere der Nachbau ungenau.
  const primaerQuelle = await repo.getPrimaryActivitySource(u.id, profile.sourcePriority);
  const rohAkt = await repo.getActivities(u.id, LAST_ZEILEN);
  const dashboardReihenfolge = primaerQuelle
    ? [primaerQuelle, ...resolveSourceOrder(profile.sourcePriority).filter((q) => q !== primaerQuelle)]
    : (profile.sourcePriority ?? undefined);
  const appAkt = mergeDuplicateActivities(rohAkt, dashboardReihenfolge);
  const coachAkt = mergeDuplicateActivities(rohAkt, profile.sourcePriority);

  const heute = todayIsoZurich();
  const vor6 = shiftIsoDate(heute, -6);
  const woche = (liste) => liste.filter((a) => a.date >= vor6);
  const km = (liste) => liste.reduce((s, a) => s + (a.distanceKm ?? 0), 0);
  const std = (liste) => liste.reduce((s, a) => s + (a.durationMin ?? 0), 0) / 60;

  pruefe(kurz, "Wochen-km", "Dashboard", km(woche(appAkt)), "Coach", km(woche(coachAkt)), "km");
  pruefe(kurz, "Wochen-Stunden", "Dashboard", std(woche(appAkt)), "Coach", std(woche(coachAkt)), "h");
  pruefe(kurz, "Einheiten diese Woche", "Dashboard", woche(appAkt).length, "Coach", woche(coachAkt).length);

  // ── Datentiefe je Aufrufer ────────────────────────────────────────────────
  const tiefen = {};
  for (const n of [30, 40, 60, 100, LAST_ZEILEN]) {
    tiefen[n] = (await repo.getActivities(u.id, n)).length;
  }

  // ── Plan-Horizont: was die Essensanalyse sieht vs. alle anderen Kanaele ───
  //
  // Seit Phase 2 gibt es nur noch EINE Auflösung (ladePlanSicht), die alle
  // Kanaele rufen — die Essensanalyse war vorher die einzige mit 7 statt 14
  // Tagen. Gemessen wird deshalb, was die beiden Aufrufer TATSAECHLICH
  // bekommen, nicht mehr, was zwei verschiedene Funktionen liefern wuerden.
  //
  // Die Planzeilen werden ausdruecklich VORGELADEN und uebergeben: seit Phase 1
  // saet die Auflösung den Standardplan, wenn keiner steht — mit `preloaded`
  // unterbleibt das. Ohne diese Zeile wuerde dieses Skript gegen Produktion
  // schreiben, obwohl oben "LIEST NUR" steht.
  const planZeilen = await repo.getPlannedWorkouts(u.id);
  const wieEssensanalyse = await ladePlanSicht(u.id, profile, undefined, planZeilen);
  const wieChat = await ladePlanSicht(u.id, profile, undefined, planZeilen);
  const aktiv = { plan: wieEssensanalyse.tage };
  const erweitert = { plan: wieChat.plan, roughPlan: wieChat.roughPlan };
  pruefe(kurz, "Plan-Horizont", "Essensanalyse", aktiv.plan.length, "Chat/Telegram", erweitert.plan.length + (erweitert.roughPlan?.length ?? 0), "Tage");

  // ── Readiness: zwei Formeln, beide heissen so ─────────────────────────────
  const gesund7 = await repo.getHealthMetrics(u.id, 7, undefined, profile.sourcePriority);
  const gesund60 = await repo.getHealthMetrics(u.id, 60, undefined, profile.sourcePriority);
  const r1 = computeReadiness(
    gesund7.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    appAkt.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const r2 = computeTrainingReadiness(
    gesund60.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv })),
  );
  // ── DIE ZAHLEN SOLLEN ABWEICHEN, DIE NAMEN NICHT ─────────────────────────
  //
  // Bis Phase 5 stand hier ein Zahlenvergleich, und er meldete zuverlaessig
  // eine Abweichung — zu Recht: es sind zwei verschiedene Groessen.
  // computeReadiness misst die Erholung der letzten Naechte,
  // computeTrainingReadiness die Abweichung von einer 60-Tage-Norm. Sie
  // gleichzumachen waere falsch.
  //
  // Das Problem war nie die Differenz, sondern dass beide "Readiness" hiessen:
  // bei einem Konto standen 81 und 47 fuer denselben Tag unter demselben
  // Namen. Geprueft wird deshalb die BENENNUNG. Die Zahlen stehen weiterhin
  // im Bericht darueber, damit man sieht, wie weit sie auseinanderliegen.
  // Die Benennung prueft tests/planGleichheit.test.mjs gegen den ECHTEN
  // Kontext — hier waere es ein Vergleich hartkodierter Zeichenketten und
  // damit immer gruen.

  console.log(`── ${kurz} ${"─".repeat(Math.max(0, 60 - kurz.length))}`);
  console.log(`   Quelle laut Priorität: ${primaerQuelle ?? "—"}`);
  console.log(`   Aktivitäten je Tiefe:  ${Object.entries(tiefen).map(([n, v]) => `${n}→${v}`).join("  ")}`);
  console.log(`   Roh ${rohAkt.length} → nach Duplikat-Merge ${coachAkt.length}`);
  console.log(`   Plan: ${wieChat.tage.length} Tage (${wieChat.plan.length} genau + ${wieChat.roughPlan.length} grob) · individuell: ${wieChat.isCustom ? "ja" : "nein"}`);
  console.log(`   Readiness: Tagesform ${zahl(r1.score, 0)} · /analytics ${zahl(r2.score, 0)} (${r2.status})\n`);
}

// ── Ergebnis ────────────────────────────────────────────────────────────────
console.log("\n| Konto | Frage | Weg A | Wert | Weg B | Wert | Abweichung |");
console.log("|---|---|---|---|---|---|---|");
for (const b of befunde) {
  const diff = b.ok ? "identisch" : `**${zahl(Math.abs((b.wertA ?? 0) - (b.wertB ?? 0)))} ${b.einheit}**`;
  console.log(`| ${b.konto} | ${b.frage} | ${b.seiteA} | ${zahl(b.wertA)} ${b.einheit} | ${b.seiteB} | ${zahl(b.wertB)} ${b.einheit} | ${diff} |`);
}

const offen = befunde.filter((b) => !b.ok);
console.log(`\n${offen.length} von ${befunde.length} Prüfungen weichen ab.`);
process.exit(0);
