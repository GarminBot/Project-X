// Phase 8 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: es gibt GENAU EINE Aufloesung.
//
// WARUM DIESER TEST EXISTIERT. Der Ausgangsbefund des ganzen Auftrags war
// nicht "die Daten liegen an mehreren Orten" — es gibt genau eine Datenbank.
// Das Problem sass eine Ebene hoeher: was der Athlet sieht, wurde bei jedem
// Aufruf neu zusammengesetzt, an ueber einem Dutzend Stellen, die es
// unterschiedlich taten. Sobald zwei davon anders rechneten, widersprachen
// sich App und Coach, ohne dass irgendwo ein Fehler auftrat.
//
// Die Phasen 1-5 haben das auf eine Aufloesung (ladePlanSicht) und einen
// Renderer (lib/planRender.ts) zusammengezogen — gemessen mit einem Skript
// gegen Produktion: 11 Abweichungen zu Beginn, am Ende 0 von 16.
//
// Dieser Test haelt den Zustand fest. Er prueft NICHT, ob eine Aufloesung
// richtig rechnet — dafuer gibt es planSicht/planGleichheit/planFrische. Er
// prueft, dass es weiterhin nur EINE gibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function dateien(verzeichnis) {
  const raus = [];
  for (const eintrag of readdirSync(verzeichnis)) {
    if (eintrag === "node_modules" || eintrag === ".next" || eintrag.startsWith(".")) continue;
    const pfad = join(verzeichnis, eintrag);
    if (statSync(pfad).isDirectory()) raus.push(...dateien(pfad));
    else if (eintrag.endsWith(".ts") || eintrag.endsWith(".tsx")) raus.push(pfad);
  }
  return raus;
}

/** Alle Quelldateien als { datei, quelle }; Pfad mit / und ohne Wurzel. */
function quellen() {
  const raus = [];
  for (const ordner of ["lib", "app", "db", "components"]) {
    for (const pfad of dateien(join(WURZEL, ordner))) {
      raus.push({
        datei: pfad.slice(WURZEL.length).replace(/\\/g, "/").replace(/^\//, ""),
        quelle: readFileSync(pfad, "utf8"),
      });
    }
  }
  return raus;
}

/**
 * Zeilen mit Treffer — ohne Kommentarzeilen.
 *
 * Ein Verweis im Fliesstext ist kein Zugriff. Ohne diese Filterung waere jede
 * Regel unten sofort rot, weil in diesem Projekt fast jede Entscheidung im
 * Kommentar daneben erklaert wird (und dabei die Namen nennt).
 */
function trefferzeilen(quelle, regex) {
  return quelle
    .split(/\r?\n/)
    .map((z, i) => ({ zeile: i + 1, text: z.trim() }))
    .filter((z) => !z.text.startsWith("//") && !z.text.startsWith("*") && !z.text.startsWith("/*"))
    .filter((z) => regex.test(z.text));
}

const ALLE = quellen();

test("Die Plan-Tabelle wird nur ueber repo angefasst", () => {
  // Wer sich an der Tabelle selbst bedient, umgeht die Aufloesung im ersten
  // Schritt. repo ist die Datenschicht, schema die Definition — sonst niemand.
  const erlaubt = new Set(["lib/repo.ts", "db/schema.ts"]);
  const verstoesse = [];
  for (const { datei, quelle } of ALLE) {
    if (erlaubt.has(datei)) continue;
    for (const z of trefferzeilen(quelle, /\bplannedWorkouts\b/)) {
      verstoesse.push(datei + ":" + z.zeile + "  " + z.text);
    }
  }
  assert.deepEqual(
    verstoesse,
    [],
    "Direkter Zugriff auf die Tabelle planned_workouts. Nimm eine repo-Funktion " +
      "— und wenn daraus etwas ANGEZEIGT werden soll, ladePlanSicht.",
  );
});

test("Der Standardplan wird nur zum Saeen erzeugt", () => {
  // generateWeekPlan lief bis Phase 1 bei JEDEM Seitenaufruf und JEDEM
  // Kontextaufbau neu und wurde nie gespeichert: der Coach sah Einheiten, zu
  // denen es keine Zeile gab, und konnte sie deshalb nicht aendern. Seither
  // ist er die Saat-Quelle in lib/plan.ts — und sonst nichts.
  const erlaubt = new Set(["lib/plan.ts", "lib/planner.ts"]);
  const verstoesse = [];
  for (const { datei, quelle } of ALLE) {
    if (erlaubt.has(datei)) continue;
    for (const z of trefferzeilen(quelle, /\bgenerateWeekPlan\b/)) {
      verstoesse.push(datei + ":" + z.zeile + "  " + z.text);
    }
  }
  assert.deepEqual(
    verstoesse,
    [],
    "generateWeekPlan ausserhalb der Saat. Der angezeigte Plan kommt aus der " +
      "Datenbank (ladePlanSicht), nicht aus einer Formel im Arbeitsspeicher.",
  );
});

test("Eine Plan-Zeile wird nur an einer Stelle gebaut", () => {
  // Der Text fuer die Seite und der Text fuer den Coach entstehen aus
  // demselben Renderer (Phase 3/4). Wer die Bausteine neu DEFINIERT, hat einen
  // zweiten gebaut — und der driftet.
  const bausteine = ["SESSION_TYP_LABEL", "planZeileText", "planTagFakten", "kennzahlenText", "uhrText", "wettkampfText", "gemeinsamText"];
  const verstoesse = [];
  for (const { datei, quelle } of ALLE) {
    if (datei === "lib/planRender.ts") continue;
    for (const name of bausteine) {
      const def = new RegExp("^(export )?(async )?(function|const|let) " + name + "\\b");
      for (const z of trefferzeilen(quelle, def)) verstoesse.push(datei + ":" + z.zeile + "  " + z.text);
    }
  }
  assert.deepEqual(verstoesse, [], "Zweiter Plan-Renderer. Importiere aus lib/planRender.ts.");
});

test("Wer den Plan ANZEIGT, nimmt die Aufloesung", async (t) => {
  // getPlannedWorkouts liefert Zeilen, keine Sicht: ohne Saat, ohne
  // Wettkampf-Aufloesung, ohne Phase, ohne die Trennung genau/grob. Wer daraus
  // etwas fuer Athlet oder Coach zusammensetzt, baut eine zweite Aufloesung.
  //
  // Es gibt aber legitime Verbraucher, die nichts anzeigen, sondern auf den
  // Zeilen HANDELN — die Uhr, der Kalender, das Aufraeumen. Die stehen hier mit
  // ihrem Grund. Wer neu dazukommt, traegt sich ein und muss dabei sagen, warum
  // er keine Sicht braucht. Das ist der Zweck: der Test faellt kein Urteil, er
  // erzwingt eine Entscheidung.
  const HANDELT_AUF_ZEILEN = {
    "lib/plan.ts": "die Aufloesung selbst",
    "lib/repo.ts": "die Datenschicht selbst",
    "lib/kontextBausteine.ts": "laedt die Zeilen einmal und reicht sie an ladePlanSicht durch",
    "lib/planEditTool.ts": "schreibt Zeilen (Werkzeug des Coachs), zeigt nichts an",
    "lib/trainingLogTool.ts": "liest die geplante Dauer, um eine Einheit zu erfassen — zeigt den Plan nicht an",
    "lib/wochenvertragNetz.ts": "traegt die Kraft-Untergrenze in Zeilen ein (letztes Netz), zeigt nichts an",
    "lib/festeRegelnNetz.ts": "nimmt Zeilen heraus, die gegen eine feste Regel des Athleten stehen (Schreibweg), zeigt nichts an",
    "lib/krankheitAblauf.ts": "ersetzt Zeilen, die eine offene Krankheit oder der Wiedereinstieg sperrt (Schreibweg), zeigt nichts an",
    "lib/lastpruefungAblauf.ts": "kuerzt Zeilen, wenn die Last eine Entlastung verlangt (Schreibweg), zeigt nichts an",
    "lib/planTauschAblauf.ts": "tauscht zwei Tage fuer die Lastpruefung und die Netze der Nacht (Schreibweg), zeigt nichts an",
    "lib/kalibrierungPflege.ts": "setzt den Test der zweiten Woche in eine Zeile (Schreibweg) und liest, ob er gemacht ist; zeigt den Plan nicht an",
    "lib/settingsTool.ts": "nennt dem Coach die abgemachten Tage, die der Neuaufbau stehen laesst — keine Plan-Ansicht",
    "lib/planProtokoll.ts": "zaehlt, was eine bestaetigte Woche noch traegt, mit denselben Zeilen wie die Pruefung (lib/bestaetigteWoche.ts) — zeigt nichts an",
    "lib/beschwerdenAblauf.ts": "ersetzt Zeilen, die eine gemeldete Beschwerde sperrt (Schreibweg), zeigt nichts an",
    "lib/actions.ts": "raeumt Uhr-Eintraege ab, bevor Zeilen verschwinden",
    "lib/calendar/write.ts": "spiegelt Zeilen in einen fremden Kalender",
    "lib/garminKalender.ts": "gleicht Zeilen gegen Garmins Kalender ab",
    "lib/garminWorkouts.ts": "pusht Zeilen auf die Uhr",
    "lib/watchPushTool.ts": "pusht eine einzelne Zeile auf die Uhr",
    "lib/renntagAblauf.ts": "tauscht aus, was am Renntag auf die Uhr geht (Schreibweg), zeigt nichts an",
    "lib/auswertungReifAblauf.ts": "liest Distanz und Dauer aus der Zeile des Rennens, um Einlaufen und Rennen zu unterscheiden — zeigt nichts an",
    "lib/verbindungTrennen.ts": "raeumt Uhr-Eintraege beim Trennen ab",
    "lib/garminOffiziell.ts": "raeumt Uhr-Eintraege ab, wenn der Garmin-Weg oder das Garmin-Konto wechselt",
  };
  const roh = /\bgetPlannedWorkouts(ByDate)?\b/;
  const gefunden = [];
  for (const { datei, quelle } of ALLE) {
    if (trefferzeilen(quelle, roh).length > 0) gefunden.push(datei);
  }

  await t.test("die Liste ist nicht leer — sonst prueft der Test nichts", () => {
    assert.ok(gefunden.length >= 8, "nur " + gefunden.length + " Verbraucher gefunden — die Suche greift nicht mehr");
  });

  await t.test("jeder Verbraucher der Rohzeilen ist begruendet", () => {
    const ohne = gefunden.filter((d) => !(d in HANDELT_AUF_ZEILEN));
    assert.deepEqual(
      ohne,
      [],
      "Rohe Plan-Zeilen ohne Eintrag in HANDELT_AUF_ZEILEN. Wenn daraus etwas " +
        "ANGEZEIGT wird (Seite, Coach-Kontext, Nachricht): nimm ladePlanSicht. " +
        "Wenn nicht: trag dich mit deinem Grund ein.",
    );
  });

  await t.test("und die Liste enthaelt nichts Totes", () => {
    // Sonst waechst sie nur und niemand raeumt sie auf.
    const veraltet = Object.keys(HANDELT_AUF_ZEILEN).filter((d) => !gefunden.includes(d));
    assert.deepEqual(veraltet, [], "Eintraege ohne Fundstelle — bitte entfernen.");
  });
});

test("Gegenprobe: ein absichtlicher Verstoss wird gefunden", () => {
  // Ohne diese Pruefung koennte jede Regel oben stillschweigend gruen werden,
  // sobald ein Regex nicht mehr greift — der haeufigste Weg, wie ein
  // Guard-Test wertlos wird, ohne dass es jemand merkt.
  const gefaelscht = [
    { was: "eigener Renderer", quelle: 'export function planZeileText(p) { return ""; }', regex: /^(export )?(async )?(function|const|let) planZeileText\b/ },
    { was: "Tabelle direkt", quelle: "const rows = await db.select().from(plannedWorkouts);", regex: /\bplannedWorkouts\b/ },
    { was: "Generator im Kanal", quelle: "const p = generateWeekPlan(sport, level, 1, heute);", regex: /\bgenerateWeekPlan\b/ },
    { was: "Rohzeilen im Kanal", quelle: "const zeilen = await getPlannedWorkouts(userId);", regex: /\bgetPlannedWorkouts(ByDate)?\b/ },
  ];
  for (const f of gefaelscht) {
    assert.equal(trefferzeilen(f.quelle, f.regex).length, 1, f.was + ": der Verstoss wurde NICHT gefunden");
  }
  // Und die Gegenrichtung: im Kommentar erwaehnt ist kein Verstoss.
  assert.equal(trefferzeilen("// wir nehmen bewusst KEIN generateWeekPlan hier", /\bgenerateWeekPlan\b/).length, 0);
});
