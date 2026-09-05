// Drei Auslöser stiessen einen vollen Plan-Neuaufbau an, ohne dass sich etwas
// geändert hatte.
//
// Ein Neuaufbau kostet 0.12 bis 0.19 USD und ist der grösste Einzelposten des
// Projekts. Gemessen wurden 35 Läufe in 13 Tagen — davon liessen sich nur
// rund 1.4 je Athlet und Monat mit dem Turnus (PLAN_MAX_AGE_DAYS = 21)
// erklären.
//
// Allen drei Fällen ist dasselbe gemeinsam: geprüft wurde, ob ein Feld
// ANGEGEBEN wurde, nicht ob sich sein Wert GEÄNDERT hat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

test("Einstellungen: eine Bestätigung im selben Wortlaut plant nicht neu", async (t) => {
  const s = ohneKommentare(lies("../lib/settingsTool.ts"));

  await t.test("vor dem Schreiben wird gegen den Bestand verglichen", () => {
    // Danach stünden die neuen Werte in der Datenbank und jeder Vergleich
    // wäre wahr.
    const iVergleich = s.indexOf("NEUPLANUNG_FELDER.some");
    const iSchreiben = s.indexOf("await updateAthleteProfile(userId, patch)");
    assert.ok(iVergleich > 0, "kein Vergleich");
    assert.ok(iSchreiben > 0);
    assert.ok(iVergleich < iSchreiben, "der Vergleich läuft NACH dem Schreiben — er wäre immer wahr");
  });

  await t.test("ohne lesbares Profil wird lieber einmal zu viel geplant", () => {
    // Einen echten Sportartwechsel zu verschlucken wäre teurer als ein
    // überflüssiger Lauf.
    assert.match(s, /!alt \|\|/);
  });

  await t.test("die Rückmeldung behauptet dann keine Neuplanung mehr", () => {
    // needsReplan steuert auch den Satz "der Plan wird neu erstellt" — bliebe
    // es true, würde der Coach dem Athleten etwas versprechen, das nicht
    // passiert.
    assert.match(s, /needsReplan = false;/);
    assert.match(lies("../lib/settingsTool.ts"), /keine planungsrelevante Änderung/);
  });

  await t.test("die Feldliste deckt alles ab, was needsReplan setzt", () => {
    // Ein Feld, das needsReplan setzt und in der Liste fehlt, würde nie mehr
    // feuern — der gefährlichere Fehler von beiden.
    for (const feld of [
      "sport",
      "level",
      "goal",
      "weeklyGoalHours",
      "secondarySports",
      "constraints",
      "preferences",
      "methodologyPreference",
      "trainingSkeleton",
      // coachIntroCompleted stand hier bis zum 05.09.2026: das Werkzeug setzte
      // das Flag am Ende des Chat-Kennenlernens. Seit AUFTRAG-ONBOARDING setzt
      // es nur noch der Abschluss der Einrichtung (lib/einrichtenActions.ts),
      // und der stoesst die Planung selbst an — das Werkzeug kennt das Feld
      // nicht mehr (Waechter in tests/einrichten.test.mjs, Phase 4).
    ]) {
      assert.match(s, new RegExp(`"${feld}"`), `${feld} fehlt in NEUPLANUNG_FELDER`);
    }
  });

  await t.test("verglichen wird mit dem Helfer aus repo.ts, nicht mit einer Kopie", () => {
    // Ich hatte hier zuerst eine eigene Fassung angelegt, mit der Begruendung
    // "beide duerfen sich unabhaengig entwickeln" — also genau die Drift, die
    // ich am selben Tag zweimal behoben habe. Eine Regel, ein Ort.
    assert.match(s, /import \{[^}]*vergleichswert[^}]*\} from "\.\/repo"/);
    assert.doesNotMatch(s, /^function vergleichswert/m, "wieder eine eigene Kopie");
  });

  await t.test("und dieser Helfer sortiert Arrays und kann Objekte", () => {
    // Sortiert: sonst gälte eine blosse Umsortierung der Zweitsportarten als
    // Änderung. Objekte: `String({})` wäre für JEDEN Wert "[object Object]",
    // das Wochenskelett gälte also nie als geändert.
    const r = ohneKommentare(lies("../lib/repo.ts"));
    const i = r.indexOf("export function vergleichswert");
    assert.ok(i > 0, "der Helfer ist nicht exportiert");
    const rumpf = r.slice(i, i + 400);
    assert.match(rumpf, /Array\.isArray/);
    assert.match(rumpf, /\.sort\(\)/);
    assert.match(rumpf, /typeof v === "object"/);
  });
});

test("Wettkampf: ein update ohne echte Änderung plant nicht neu", async (t) => {
  const s = ohneKommentare(lies("../lib/raceTool.ts"));

  await t.test("verglichen wird gegen den bereits geladenen Bestand", () => {
    // `updateRace` liefert result.length > 0, also auch dann true, wenn alle
    // Werte gleich bleiben. Und `bestand` liegt oben schon vor — der
    // Vergleich kostet keine zusätzliche Abfrage.
    assert.match(s, /const planAendertSich =/);
    assert.match(s, /neuesStart !== bestand\.date/);
    assert.match(s, /neuesEnde !== \(bestand\.endDate \?\? null\)/);
    assert.match(s, /neuesKind !== \(bestand\.kind \?\? "wettkampf"\)/);
    assert.match(s, /input\.priority !== bestand\.priority/);
  });

  await t.test("sport und vorbereitung zählen mit", () => {
    // Beide fehlen in PLANRELEVANTE_RENNFELDER, wirken aber nachweislich auf
    // die Planung: lib/framework.ts ruft vorbereitungsLage und mxWochenprofil
    // über die Sportart des RENNENS, nicht die des Athleten.
    assert.match(s, /input\.sport !== bestand\.sport/);
    assert.match(s, /vorb\.wert !== \(bestand\.vorbereitung \?\? null\)/);
  });

  await t.test("und der Athlet erfährt, dass nichts passiert", () => {
    assert.match(lies("../lib/raceTool.ts"), /Am Plan ändert sich nichts/);
  });

  await t.test("die Neuplanung hängt am Vergleich, nicht am Erfolg des Schreibens", () => {
    const i = s.indexOf("const planAendertSich");
    const j = s.indexOf('deferPlanRegeneration(userId, "Wettkampf geändert"', i);
    assert.ok(j > i, "der Anstoss läuft am Vergleich vorbei");
  });
});

test("Kalender: Buchführung ist kein Auslöser", async (t) => {
  const sync = ohneKommentare(lies("../lib/calendar/sync.ts"));
  const repo = ohneKommentare(lies("../lib/repo.ts"));

  await t.test("planNeu hängt an planWirksam, nicht an der Summe aller Zähler", () => {
    // Hier stand `r.neu + r.aktualisiert + r.entfernt + r.uebernommen +
    // r.abgekoppelt > 0`. Drei davon ändern am Plan nichts.
    assert.match(sync, /if \(r\.planWirksam > 0\) planNeu = true;/);
    assert.doesNotMatch(sync, /r\.uebernommen \+ r\.abgekoppelt > 0\) \{[\s\S]{0,400}planNeu = true/);
  });

  await t.test("die Zähler für die Anzeige bleiben vollständig", () => {
    // Der Athlet soll auf /verbindungen weiterhin sehen, was der Abruf getan
    // hat — nur soll es keinen Neuaufbau auslösen.
    assert.match(sync, /r\.neu \+ r\.aktualisiert \+ r\.entfernt \+ r\.uebernommen \+ r\.abgekoppelt > 0/);
  });

  await t.test("eine Namenskorrektur zählt nicht als planwirksam", () => {
    // lib/repo.ts sagt an genau dieser Stelle selbst: "eine reine
    // Namenskorrektur im Feed darf dagegen keine Neuplanung ausloesen".
    // Befolgt wurde das bisher nur für den Zeitstempel.
    assert.match(repo, /if \(verschoben\) planWirksam\+\+;/);
  });

  await t.test("eine Verschiebung und ein Wegfall dagegen schon", () => {
    assert.match(repo, /entfernt\+\+;\s*\n\s*planWirksam\+\+;/);
  });

  await t.test("Übernehmen und Abkoppeln zählen nicht", () => {
    // "STRIKT ADDITIV: nur Herkunft, Name, Datum, Enddatum ... kann damit per
    // Konstruktion nichts zerstoeren."
    const i = repo.indexOf("uebernommen++");
    assert.ok(i > 0);
    assert.doesNotMatch(repo.slice(i, i + 120), /planWirksam\+\+/);
    const j = repo.indexOf("abgekoppelt++");
    if (j > 0) assert.doesNotMatch(repo.slice(j, j + 120), /planWirksam\+\+/);
  });
});

test("Wettkampf: auch der Zeitstempel hängt am Wert, nicht an der Angabe", async (t) => {
  const repo = ohneKommentare(lies("../lib/repo.ts"));
  const fw = ohneKommentare(lies("../lib/framework.ts"));

  await t.test("updateRace vergleicht mit dem Bestand", () => {
    // `rennAenderungBetrifftPlan` prüft nur, ob ein Feld ANGEGEBEN wurde. Ein
    // "setz Prio B" auf eine Zeile, die schon B ist, setzte damit `updatedAt`
    // — und das treibt planRefreshNeed ("Ein neuer oder verschobener
    // Wettkampf"), also einen vollen Neuaufbau.
    const i = repo.indexOf("export async function updateRace");
    assert.ok(i > 0);
    const rumpf = repo.slice(i, i + 1600);
    assert.match(rumpf, /PLANRELEVANTE_RENNFELDER\.some/);
    assert.match(rumpf, /vergleichswert/);
    assert.match(rumpf, /planRelevant \? \{ \.\.\.patch, updatedAt: new Date\(\) \} : patch/);
  });

  await t.test("ohne bestehende Zeile gilt jede Angabe als Änderung", () => {
    const i = repo.indexOf("export async function updateRace");
    assert.match(repo.slice(i, i + 1600), /!a \|\|/);
  });

  await t.test("die Feldliste bleibt bei vier — sport und vorbereitung gehören nicht hinein", () => {
    // Ich hatte sie ergänzt und wieder zurückgenommen. Sie gehen zwar in die
    // Planung ein, schliessen hier aber keine Lücke: jeder Weg, der sie ändern
    // kann, stösst die Neuplanung bereits selbst an (manage_races 'update' mit
    // Wertvergleich, addRaceAction bedingungslos). Ein Feld mehr hätte nur die
    // Zahl der Auslöser erhöht, ohne einen Fall zu gewinnen — und tests/
    // wettkampf-ausloeser.test.mjs hält diese Entscheidung ausdrücklich fest.
    assert.match(fw, /PLANRELEVANTE_RENNFELDER = \["date", "endDate", "priority", "kind"\]/);
  });
});

test("zwei weitere Auslöser aus derselben Klasse", async (t) => {
  const s = ohneKommentare(lies("../lib/actions.ts"));

  await t.test("Wettkampf löschen: der Rückgabewert entscheidet", () => {
    // `await deleteRace(...)` ohne Auswertung: ein Klick auf eine bereits
    // entfernte Zeile — Doppelklick, zweiter Tab, veraltete Seite — löste
    // einen vollen Neuaufbau aus, obwohl sich nichts geändert hat. Der
    // Werkzeug-Zwilling in lib/raceTool.ts macht es seit jeher richtig.
    const i = s.indexOf("export async function deleteRaceAction");
    assert.ok(i > 0);
    const rumpf = s.slice(i, i + 500);
    assert.match(rumpf, /const ok = await deleteRace/);
    assert.match(rumpf, /if \(ok\) deferPlanRegeneration/);
  });

  await t.test("Anweisungsfeld: gefüllt ist nicht geändert", () => {
    // Das Feld wird bei JEDEM Speichern auf /profil mitgeschickt. Die Prüfung
    // fragte nur, ob es gefüllt ist — wer irgendetwas anderes speicherte,
    // löste damit einen Neuaufbau aus.
    assert.match(s, /const anweisungenGeaendert =/);
    assert.match(s, /vergleichswert\(methodologyPreference\) !== vergleichswert\(vorher\?\.methodologyPreference\)/);
    assert.match(s, /hasNewKnowledge = Boolean\(pastedText\) \|\| historySuccessCount > 0 \|\| hasPhasePlan \|\| anweisungenGeaendert/);
  });

  await t.test("die anderen drei Auslöser bleiben unverändert", () => {
    // Eingefügter Text, hochgeladenes PDF und Phasenplan sind pro Absenden
    // wirklich neu — nur das Formularfeld war es nicht.
    assert.match(s, /Boolean\(pastedText\)/);
    assert.match(s, /historySuccessCount > 0/);
    assert.match(s, /hasPhasePlan/);
  });

  await t.test("und der Vergleich läuft VOR dem Schreiben", () => {
    const iLesen = s.indexOf("const vorher = await getAthleteProfile(user.sub)");
    const iSchreiben = s.indexOf("await updateAthleteProfile(user.sub, {", iLesen);
    assert.ok(iLesen > 0 && iSchreiben > iLesen, "danach stünde der neue Wert schon in der Datenbank");
  });
});
