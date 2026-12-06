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
  coach: lies("lib/coach.ts"),
  dashboard: lies("app/page.tsx"),
  settings: lies("lib/settingsTool.ts"),
  katalog: lies("lib/werkzeugKatalog.ts"),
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
  // Beschaedigt wird ein Anbieter aus der MITTE, nicht der letzte: die
  // Listen wachsen, und ein Muster, das am Listenende ansetzt, hoert beim
  // naechsten Eintrag still auf zu greifen. Genau das ist beim Ergaenzen von
  // Zwift und MyWhoosh passiert — die Gegenprobe wurde gruen, weil sie nichts
  // mehr beschaedigte.
  const faelle = [
    ["SYNCABLE_PROVIDERS", { ...QUELLEN, repo: QUELLEN.repo.replace('"suunto", "zwift"', '"zwift"') }, /SYNCABLE/],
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

test("der Coach kennt jeden Geraete-Anbieter beim Namen", () => {
  // APP_NAMEN speist den Kontextblock "Verbundene Apps". Fehlt ein Anbieter
  // dort, sagt der Coach nicht "du hast X nicht verbunden", sondern "dazu habe
  // ich kein Werkzeug" — der Athlet erfaehrt also einen Defekt statt einer
  // Einstellung. Und DEVICE_LABEL auf dem Dashboard faellt ohne Eintrag auf den
  // rohen Schluessel zurueck ("suunto" statt "Suunto").
  const l = listen(QUELLEN);
  const geraete = l.syncers.filter((p) => !l.kalender.includes(p));

  const appNamen = alle(block(QUELLEN.coach, "const APP_NAMEN", "};"), /^ {2}([a-z_]+):/gm);
  const deviceLabel = alle(block(QUELLEN.dashboard, "const DEVICE_LABEL", "};"), /^ {2}([a-z_]+):/gm);
  assert.ok(appNamen.length >= 5 && deviceLabel.length >= 5, "Extraktion leer — wurde umbenannt?");

  assert.deepEqual(
    geraete.filter((p) => !appNamen.includes(p)),
    [],
    "fehlt in APP_NAMEN (lib/coach.ts): der Coach nennt den Anbieter weder verbunden noch fehlend",
  );
  assert.deepEqual(
    geraete.filter((p) => !deviceLabel.includes(p)),
    [],
    "fehlt in DEVICE_LABEL (app/page.tsx): das Dashboard zeigt den rohen Schluessel",
  );
});

test("die Trennen-Liste des Werkzeugs und ihre Beschreibung laufen nicht auseinander", () => {
  // Zwei Stellen, EINE Aussage: das enum entscheidet, was das Werkzeug annimmt,
  // der Freitext sagt dem Modell, was es anbieten darf. Driften sie, bietet der
  // Coach etwas an, das die Validierung ablehnt — oder umgekehrt, er verschweigt
  // eine Moeglichkeit, die es gibt. Beides faellt niemandem auf, weil beide
  // Dateien fuer sich stimmig aussehen.
  const enumListe = alle(block(QUELLEN.settings, "const TRENNBARE_PROVIDER", "] as const"), /"([a-z_]+)"/g);
  const satz = QUELLEN.katalog.match(/trennbar sind ([a-z_, ]+);/);
  assert.ok(satz, "Der Satz 'trennbar sind …;' fehlt in lib/werkzeugKatalog.ts");
  const textListe = satz[1].split(",").map((s) => s.trim()).filter(Boolean);

  assert.ok(enumListe.length >= 7, `TRENNBARE_PROVIDER: nur ${enumListe.length} gelesen`);
  assert.deepEqual(textListe, enumListe, "Beschreibung und enum nennen verschiedene Anbieter");

  const l = listen(QUELLEN);
  const geraete = l.syncers.filter((p) => !l.kalender.includes(p));
  assert.deepEqual(
    geraete.filter((p) => !enumListe.includes(p)),
    [],
    "fehlt in TRENNBARE_PROVIDER: der Coach kann die Verbindung im Chat nicht trennen",
  );
});

test("die Anzeige-Listen auf /verbindungen sind abgeleitet, nicht abgeschrieben", () => {
  // Zwei behobene Fehler, hier festgenagelt. Beide waren KEINE leere Zeile,
  // sondern eine falsche Aussage bzw. eine fehlende Diagnose:
  //
  //  - QUELLE_ZU_PROVIDER hatte Suunto nicht. Die Reihenfolge der Quellen
  //    (bis 06.12.2026 SourcePriorityPanel, seither die Liste «Verbunden»)
  //    zeigte "nicht mehr verbunden" bei einer Quelle mit Daten ohne
  //    Verbindung — genau die Lage eines aktiv verbundenen Suunto mit Daten.
  //  - hasSyncableConnection hatte Suunto nicht. Ein Suunto-Athlet sah damit
  //    die Hintergrund-Takt-Diagnose nie, also die Anzeige, die einen stillen
  //    Cron-Ausfall ueberhaupt erst sichtbar macht.
  //
  // Geprueft wird die HERKUNFT, nicht der Inhalt: eine abgeleitete Liste kann
  // gar nicht erst unvollstaendig werden, und der naechste Anbieter erbt das,
  // ohne davon zu wissen.
  assert.match(
    QUELLEN.seite,
    /const QUELLE_ZU_PROVIDER[^=]*=\s*Object\.fromEntries\(\s*Object\.entries\(SOURCE_BY_PROVIDER\)/,
    "QUELLE_ZU_PROVIDER muss aus SOURCE_BY_PROVIDER abgeleitet sein, nicht von Hand gefuehrt",
  );
  assert.match(
    QUELLEN.seite,
    /hasSyncableConnection[\s\S]{0,200}SYNCABLE_PROVIDERS/,
    "hasSyncableConnection muss SYNCABLE_PROVIDERS benutzen, kein eigenes Literal",
  );
  // Und die Gegenrichtung: kein zurueckgelassenes Literal daneben.
  assert.ok(
    !/hasSyncableConnection[\s\S]{0,200}\["strava"/.test(QUELLEN.seite),
    "neben hasSyncableConnection steht wieder ein Anbieter-Literal",
  );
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
