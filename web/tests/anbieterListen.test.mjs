// Waechter: eine neue Datenquelle muss in JEDER Liste stehen, die sie braucht.
//
// ── WARUM ES DIESEN TEST GIBT ──────────────────────────────────────────────
//
// Ein neuer Anbieter ist in diesem Projekt nicht eine Aenderung, sondern acht.
// Die Kenntnis darueber, dass es ihn gibt, liegt in acht handgepflegten Listen,
// verteilt ueber fuenf Dateien. Vergisst man eine, entsteht KEIN Fehler — es
// entsteht ein stiller Teilausfall, und zwar je nach Liste ein anderer:
//
//   SYNCABLE_PROVIDERS fehlt   -> der Hintergrund-Cron besucht den Athleten nie.
//                                 Der Sync laeuft nur noch, wenn jemand die App
//                                 oeffnet. Sieht aus wie "der Dienst liefert
//                                 gerade nichts".
//   SOURCE_BY_PROVIDER fehlt   -> beim Trennen ueberleben Aktivitaeten und
//                                 Gesundheitswerte ihre Verbindung. Sie tauchen
//                                 danach ohne zugehoeriges Konto wieder auf —
//                                 ein Datenschutz-Versprechen, das bricht.
//   DEFAULT_SOURCE_PRIORITY    -> resolveSourceOrder wirft unbekannte Eintraege
//     kennt den Quellennamen      RAUS (bewusst, gegen Altbestand). Die Quelle
//     nicht                       waere damit im Umschalter unsichtbar und
//                                 koennte nie gewaehlt werden.
//   keine Karte auf             -> der Athlet kann sie weder verbinden noch
//     /verbindungen               trennen noch ihren Zustand sehen.
//
// Dieses Projekt hat diese Fehlerklasse mehrfach bezahlt. Der Kommentar an
// SOURCE_BY_PROVIDER warnt sogar ausdruecklich davor — eine Warnung, die nur
// liest, wer die Datei ohnehin offen hat. Ein Test liest sie fuer alle.
//
// ── WARUM UEBER DEN QUELLTEXT UND NICHT UEBER IMPORTE ──────────────────────
//
// Die Listen liegen in Modulen, die die halbe Anwendung mitziehen (lib/repo.ts
// zieht das Schema, app/verbindungen/page.tsx zieht React und die Server
// Actions). Sie zu importieren hiesse, fuer eine Listenpruefung eine Datenbank
// und einen Renderer zu brauchen. Derselbe Weg wie in den bestehenden
// Waechtern (tests/quellenLieferung.test.mjs, tests/modulzustand.test.mjs).
//
// ── DIE GEGENPROBE IST DER WICHTIGERE TEIL ─────────────────────────────────
//
// Ein Waechter, der nur bestaetigt, dass heute alles stimmt, ist von einem
// kaputten Waechter nicht zu unterscheiden. Deshalb laeuft jede Pruefung
// zusaetzlich gegen eine ABSICHTLICH beschaedigte Kopie des Quelltexts: erst
// wenn sie DORT anschlaegt, weiss man, dass sie ueberhaupt etwas misst.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const QUELLEN = {
  repo: lies("lib/repo.ts"),
  sync: lies("lib/sync.ts"),
  prio: lies("lib/sourcePriority.ts"),
  trennen: lies("lib/verbindungTrennen.ts"),
  seite: lies("app/verbindungen/page.tsx"),
};

/**
 * Schneidet den Textblock einer Deklaration heraus.
 *
 * Wirft, wenn der Anker fehlt — und das ist Absicht: benennt jemand eine Liste
 * um, soll dieser Test ROT werden statt eine leere Liste zu pruefen und gruen
 * zu bleiben. Ein Waechter, der bei einer Umbenennung stillschweigend nichts
 * mehr misst, ist schlimmer als keiner.
 */
function block(quelle, anker, ende) {
  const i = quelle.indexOf(anker);
  assert.ok(i >= 0, `Anker nicht gefunden: "${anker}" — wurde die Liste umbenannt?`);
  const j = quelle.indexOf(ende, i);
  assert.ok(j >= 0, `Ende nicht gefunden nach "${anker}"`);
  return quelle.slice(i, j);
}

const alle = (text, re) => [...text.matchAll(re)].map((m) => m[1]);

/** Liest alle acht Listen aus einem (echten oder manipulierten) Quelltext-Satz. */
function listen(q) {
  const union = alle(block(q.repo, "export type ConnectionProvider =", ";\n"), /\|\s*"([a-z_]+)"/g);
  const kalender = alle(block(q.repo, "export const CALENDAR_PROVIDERS", "] as const"), /"([a-z_]+)"/g);
  const syncers = alle(block(q.sync, "const SYNCERS:", "};"), /^ {2}([a-z_]+):/gm);
  const syncable = alle(block(q.repo, "const SYNCABLE_PROVIDERS", "] as const"), /"([a-z_]+)"/g);
  const quellenNamen = alle(block(q.prio, "export const DEFAULT_SOURCE_PRIORITY", "];"), /"([^"]+)"/g);
  const bySource = new Map(
    [...block(q.trennen, "export const SOURCE_BY_PROVIDER", "};").matchAll(/([a-z_]+):\s*"([^"]+)"/g)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  const karten = alle(block(q.seite, "const PROVIDERS: Provider[]", "\n];"), /^ {4}id: "([a-z_]+)"/gm);
  return { union, kalender, syncers, syncable, quellenNamen, bySource, karten };
}

/**
 * Die eigentliche Regel, als reine Funktion — damit sie auch gegen eine
 * beschaedigte Kopie laufen kann.
 *
 * Geprueft werden nur GERAETE-Syncer: Kalender haben keine Aktivitaeten, keine
 * Quellen-Prioritaet und keine eigene Karte (sie stehen in einem eigenen
 * Abschnitt der Seite). Sie hier zu verlangen waere ein Fehlalarm.
 */
function maengel(l) {
  const geraete = l.syncers.filter((p) => !l.kalender.includes(p));
  const out = [];
  for (const p of geraete) {
    if (!l.union.includes(p)) out.push(`${p}: fehlt in ConnectionProvider`);
    if (!l.syncable.includes(p)) out.push(`${p}: fehlt in SYNCABLE_PROVIDERS (Cron besucht ihn nie)`);
    if (!l.bySource.has(p)) out.push(`${p}: fehlt in SOURCE_BY_PROVIDER (Daten ueberleben das Trennen)`);
    else if (!l.quellenNamen.includes(l.bySource.get(p)))
      out.push(`${p}: Quellenname "${l.bySource.get(p)}" fehlt in DEFAULT_SOURCE_PRIORITY`);
    if (!l.karten.includes(p)) out.push(`${p}: keine Karte auf /verbindungen`);
  }
  return { geraete, out };
}

test("jeder Geraete-Syncer steht in allen Listen, die ihn brauchen", () => {
  const l = listen(QUELLEN);

  // Erst die Extraktion selbst pruefen. Ein Regex, der nichts findet, wuerde
  // sonst eine leere Menge liefern und die Regel trivial erfuellen — genau die
  // Falle "die Diagnose misst das Falsche".
  assert.ok(l.union.length >= 10, `ConnectionProvider: nur ${l.union.length} gelesen`);
  assert.ok(l.syncers.length >= 8, `SYNCERS: nur ${l.syncers.length} gelesen`);
  assert.ok(l.quellenNamen.length >= 5, `DEFAULT_SOURCE_PRIORITY: nur ${l.quellenNamen.length} gelesen`);
  assert.ok(l.bySource.size >= 5, `SOURCE_BY_PROVIDER: nur ${l.bySource.size} gelesen`);
  assert.ok(l.karten.length >= 8, `PROVIDERS-Karten: nur ${l.karten.length} gelesen`);

  const { geraete, out } = maengel(l);
  assert.ok(geraete.length >= 5, `zu wenige Geraete-Syncer erkannt: ${geraete.join(", ")}`);
  assert.deepEqual(out, [], `Anbieter-Listen unvollstaendig:\n  ${out.join("\n  ")}`);
});

test("GEGENPROBE: die Pruefung schlaegt an, wenn eine Liste einen Anbieter verliert", () => {
  // Ohne diesen Test waere nicht unterscheidbar, ob oben die Listen stimmen
  // oder die Regex einfach nichts findet.
  const faelle = [
    ["SYNCABLE_PROVIDERS", { ...QUELLEN, repo: QUELLEN.repo.replace('"suunto"] as const', "] as const") }, /SYNCABLE/],
    [
      "SOURCE_BY_PROVIDER",
      { ...QUELLEN, trennen: QUELLEN.trennen.replace('suunto: "Suunto",', "") },
      /SOURCE_BY_PROVIDER/,
    ],
    [
      "DEFAULT_SOURCE_PRIORITY",
      { ...QUELLEN, prio: QUELLEN.prio.replace(/^\s*"Suunto",\s*$/m, "") },
      /DEFAULT_SOURCE_PRIORITY/,
    ],
    ["Karte", { ...QUELLEN, seite: QUELLEN.seite.replace('    id: "suunto",', '    id: "suunto_weg",') }, /Karte/],
  ];

  for (const [name, kaputt, muster] of faelle) {
    const { out } = maengel(listen(kaputt));
    assert.ok(
      out.some((m) => muster.test(m)),
      `Die Pruefung haette den Verlust in ${name} melden muessen, meldete aber: ${out.join(" | ") || "nichts"}`,
    );
  }
});

test("keine Geisterquelle: was in DEFAULT_SOURCE_PRIORITY steht, wird auch geschrieben", () => {
  // Die Gegenrichtung. resolveSourceOrder haengt jede fehlende Quelle hinten
  // an, ein toter Eintrag verschwindet also nicht von selbst — er stuende
  // dauerhaft im Umschalter, ohne dass je eine Zeile mit diesem Namen
  // entstuende. "Manuell" ist der einzige erlaubte Sonderfall: es ist kein
  // Anbieter, sondern was der Athlet selbst eintraegt, und getActivities
  // schliesst es ausdruecklich IMMER zusaetzlich ein.
  const l = listen(QUELLEN);
  const geschrieben = new Set([...l.bySource.values(), "Manuell"]);
  const geister = l.quellenNamen.filter((n) => !geschrieben.has(n));
  assert.deepEqual(geister, [], `Quellen ohne Schreiber: ${geister.join(", ")}`);
});
