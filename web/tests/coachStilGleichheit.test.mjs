// Phase 6: die Zusicherung, um die es dem Betreiber ging.
//
// Woertlich: "natuerlich sollten immer alle charaktere alle werkzeuge benutzen
// koennen, wirklich das einzige was sich aendern waere, wie der ai coach mit
// dem nutzer redet bzw motiviert" — und "es muessen ja immer alle trainings
// und entscheidungen via der wissenschaft ablaufen".
//
// Die anderen Stil-Tests pruefen die Texte. Diese hier pruefen, dass alles
// ANDERE gleich bleibt: dieselben Werkzeuge, derselbe gerechnete Kontext,
// dasselbe Gate-Urteil. Sie sind der Grund, warum ein Charakterwechsel keine
// Trainingsentscheidung verschieben kann.
//
// EHRLICHE GRENZE, damit niemand mehr hineinliest, als hier steht: geprueft
// ist, dass die EINGABE identisch ist. Dass das Modell daraus dieselbe
// Entscheidung ableitet, ist nicht mechanisch beweisbar — das traegt
// PFLICHT_UNBERUEHRT im Prompt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { COACH_STYLES, REPLY_LENGTHS, TRAINING_APPROACHES, ansatzZeile } from "../lib/coachStil.ts";
import { buildAthleteContext } from "../lib/coach.ts";
import { coachTools } from "../lib/coachTools.ts";

const PROFIL = {
  userId: "t",
  name: "Testathlet",
  sport: "laufsport",
  level: "amateur",
  city: "Zürich",
  goal: "Marathon unter 3:30",
  weeklyGoalHours: 8,
  secondarySports: [],
  constraints: null,
  preferences: null,
  coachIntroCompleted: true,
  memberSince: new Date("2026-01-01"),
  trainingAgeYears: 5,
  methodologyPreference: null,
  timezone: "Europe/Zurich",
  coachStyle: "partner",
  replyLength: "mittel",
  trainingApproach: "balanced",
};

const kontext = (ueberschreibung) =>
  buildAthleteContext({
    profile: { ...PROFIL, ...ueberschreibung },
    memory: [],
    activities: [],
    healthDays: [],
    races: [],
    plan: [],
    compact: true,
    tiefe: "knapp",
  });

test("ALLE NEUN Charakter-Kombinationen erzeugen einen BYTE-IDENTISCHEN Kontext", () => {
  // Der Ton lebt im Suffix, nicht im Athletenkontext. Also darf sich hier
  // nichts unterscheiden: gleiche Daten, gleicher Befund, gleicher Plan,
  // gleiche Trainingslast — unabhaengig davon, wie der Coach redet.
  //
  // Faellt dieser Test, hat ein Ton in den Kontext geblutet, und ein
  // Charakterwechsel wuerde dem Modell andere FAKTEN zeigen.
  const referenz = kontext({ coachStyle: "director", replyLength: "kurz" });
  for (const style of COACH_STYLES) {
    for (const length of REPLY_LENGTHS) {
      assert.equal(
        kontext({ coachStyle: style, replyLength: length }),
        referenz,
        `${style}/${length} erzeugt einen anderen Athletenkontext — der Ton ist in die Fakten geraten`,
      );
    }
  }
});

test("der Trainingsansatz bewegt GENAU EINE Zeile, sonst nichts", () => {
  // Er ist die einzige der vier Achsen, die im Kontext steht — als Datum
  // ueber den Athleten. Genau eine Zeile (bei balanced) bzw. zwei (Kopf plus
  // Text) darf sie belegen; alles andere waere ein Nebeneffekt, den niemand
  // beabsichtigt hat.
  const basis = kontext({ trainingApproach: "balanced" }).split("\n");
  for (const a of TRAINING_APPROACHES) {
    if (a === "balanced") continue;
    const andere = kontext({ trainingApproach: a }).split("\n");
    const neu = andere.filter((z) => !basis.includes(z));
    const weg = basis.filter((z) => !andere.includes(z));
    assert.equal(weg.length, 1, `${a}: es entfallen ${weg.length} Zeilen statt einer`);
    assert.ok(weg[0].startsWith("Trainingsansatz:"), `${a}: es entfaellt etwas anderes — "${weg[0].slice(0, 60)}"`);
    assert.ok(neu.length <= 2, `${a}: es kommen ${neu.length} Zeilen dazu, erwartet hoechstens zwei`);
    for (const z of neu) {
      assert.ok(
        z.startsWith("Trainingsansatz:") || z.startsWith("Er will"),
        `${a}: unerwartete neue Zeile "${z.slice(0, 60)}"`,
      );
    }
  }
});

test("die Ansatz-Zeile steht im Athlet-Block, nicht irgendwo", () => {
  // Sie gehoert zu Wochenbudget und Ziel. Stuende sie in einem
  // Trainingsblock, laese sie sich als Vorgabe statt als Wunsch.
  const text = kontext({ trainingApproach: "aggressiv" });
  const block = text.slice(text.indexOf("## Athlet"), text.indexOf("\n## ", text.indexOf("## Athlet") + 5));
  assert.ok(block.includes("Trainingsansatz: maximal"), "die Zeile steht nicht im Athlet-Block");
});

test("JEDER CHARAKTER BEKOMMT DIESELBEN WERKZEUGE", () => {
  // Die ausdrueckliche Zusage des Betreibers. Sie haelt heute, weil
  // `coachTools` den Stil gar nicht kennt — der Test unten belegt das am
  // Quelltext, damit diese Pruefung nicht tautologisch ist.
  const apps = new Set(["garmin", "strava"]);
  const referenz = JSON.stringify(coachTools(apps));
  for (const style of COACH_STYLES) {
    for (const length of REPLY_LENGTHS) {
      for (const approach of TRAINING_APPROACHES) {
        // Untergeschoben: wuerde coachTools den Stil je lesen, faellt es auf.
        const jetzt = JSON.stringify(coachTools(apps, { coachStyle: style, replyLength: length, trainingApproach: approach }));
        assert.equal(jetzt, referenz, `${style}/${length}/${approach} bekommt eine andere Werkzeugliste`);
      }
    }
  }
  // Und die Liste ist nicht leer — sonst waere die Gleichheit wertlos.
  assert.ok(coachTools(apps).length > 5, "die Werkzeugliste ist verdaechtig kurz");
});

test("NUR die bekannten Stellen lesen den Stil", () => {
  // Ausbreitungs-Schutz. Solange der Stil nur an diesen Stellen gelesen wird,
  // kann er nirgends sonst eine Entscheidung beeinflussen — und die
  // Gleichheits-Tests oben bleiben aussagekraeftig.
  //
  // Wer hier einen Pfad ergaenzt, sollte sich fragen, ob die Stelle wirklich
  // den TON braucht oder ob gerade eine Trainingsentscheidung an einer
  // Vorliebe haengen soll. Das Zweite ist der Fehler, den diese Phase
  // vermeiden wollte.
  const ERLAUBT = new Set([
    "lib/coachStil.ts", // die Quelle selbst
    "lib/coach.ts", // Athlet-Block (Ansatz) und Basisblock
    "lib/chatbot.ts", // Messenger
    "lib/briefing.ts", // Morgengruss
    "lib/sync.ts", // Nachricht nach dem Training
    "lib/nutrition.ts", // Naehrstoff-Hinweis
    "lib/settingsTool.ts", // Umstellen im Gespraech
    "lib/actions.ts", // das Formular auf /profil
    "lib/repo.ts", // Aufloesung beim Lesen des Profils
    "lib/werkzeugKatalog.ts", // Suchwoerter, damit der Coach die Felder findet
    "app/api/coach/route.ts", // Web-Chat
    "app/profil/page.tsx", // die Auswahl
    "app/api/internal/measure/route.ts", // Messroute
    // Nur der NAME (nameFuerStil) fuer die Kopfzeile des Protokolls, die
    // Detailkarten der Achse und die Plan-Herkunft ("von Ruben erstellt") —
    // keine Entscheidung haengt daran. Dasselbe im Chat: Platzhalter und
    // "denkt nach".
    "app/page.tsx",
    "app/coach/page.tsx",
    // Ebenfalls nur der NAME: er beschriftet die Einordnung des Coachs in den
    // Rueckblick-Karten auf /plan ("Ruben: Sauber in Zone 2 geblieben"),
    // dieselbe Karte wie auf dem Dashboard. Keine Entscheidung haengt daran.
    "app/plan/page.tsx",
    // Die Einrichtung (AUFTRAG-ONBOARDING): der Abschluss laesst den Coach
    // seine ERSTE Nachricht schreiben — im gewaehlten Ton, ueber dieselben
    // System-Bloecke wie jeder andere Kanal (stilSuffix). Der Faktenblock
    // dahinter entsteht in Code; der Stil aendert nur, wie er vorgelesen
    // wird. Die Zusammenfassung (Schritt 10) zeigt nur den NAMEN.
    "lib/einrichtenAbschluss.ts",
    "app/einrichten/page.tsx",
    // Der Geburtstagsgruss (29.09.2026): zwei Saetze Glueckwunsch im Ton des
    // Charakters, ueber dieselben System-Bloecke (stilSuffix). Es gibt dort
    // nichts zu entscheiden — kein Training, kein Plan; das Modell sieht nur
    // den Vornamen, und der Zeitpunkt haengt am Aufstehen, nie am Ton.
    "lib/geburtstagsgruss.ts",
    // Nur der NAME, ohne Ton (R-154, 23.12.2026): der Coach heisst in der Gesundheitswarnung gleich
    // wie im Chat. Dass kein Stil mitkommt, haelt coachStilKanaele.test.mjs fest.
    "lib/healthAlert.ts",
    // «Fass dich kuerzer» im Chat: der Code SETZT die Laenge (22.12.2026), er liest sie nicht
    // und entscheidet nichts daran.
    "lib/laengenWunsch.ts",
    // Die Einrichtung (26.12.2026) SPEICHERT die gewaehlte Antwortlaenge, sie liest keinen Stil.
    "lib/einrichtenActions.ts",
    // Nur die NAMEN der Felder (25.12.2026): der Ausgabefilter erkennt sie, wenn das Modell sie in einen
    // Text an den Athleten schreibt. Er liest kein Profil und keinen Wert.
    "lib/ausgabeFilter.ts",
  ]);

  const treffer = [];
  const suche = (verz) => {
    for (const e of readdirSync(new URL(`../${verz}/`, import.meta.url), { withFileTypes: true })) {
      const p = `${verz}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== "node_modules" && e.name !== ".next") suche(p);
        continue;
      }
      if (!/\.tsx?$/.test(e.name)) continue;
      const s = readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
      // Die FELDNAMEN gehoeren ins Muster, nicht nur die Funktionsnamen.
      // Die erste Fassung suchte nur nach stilFuer/ansatzZeile — eine Datei,
      // die profile.coachStyle direkt liest und damit die eine Aufloesung
      // umgeht, fiel glatt durch. Aufgefallen bei der Gegenprobe: ein
      // sabotiertes coachTools.ts wurde NICHT gefunden.
      if (/stilFuer|stilSuffix|ansatzZeile|ANSATZ_TEXTE|STIL_TEXTE|LAENGEN_TEXTE|coachStyle|replyLength|trainingApproach/.test(s))
        treffer.push(p);
    }
  };
  suche("lib");
  suche("app");

  const unerwartet = treffer.filter((p) => !ERLAUBT.has(p));
  assert.deepEqual(
    unerwartet,
    [],
    `neue Stelle(n) lesen den Stil: ${unerwartet.join(", ")}. ` +
      `Wenn das Absicht ist, hier eintragen — und pruefen, ob dort eine Trainingsentscheidung am Ton haengt.`,
  );

  // Gegenprobe: die Liste ist nicht einfach zu gross. Steht ein Pfad drin,
  // der den Stil gar nicht mehr liest, ist die Verdrahtung kaputt.
  for (const p of ["lib/coachStil.ts", "lib/coach.ts", "lib/briefing.ts", "lib/sync.ts"]) {
    assert.ok(treffer.includes(p), `${p} liest den Stil NICHT MEHR — die Verdrahtung ist gerissen`);
  }
});

test("die Sicherheits-Module kennen den Stil nicht", () => {
  // Namentlich die, die ueber Belastung entscheiden. Ein Treffer hier waere
  // der schwerste denkbare Fehler dieser Arbeit: eine Sicherheitsentscheidung,
  // die am Tonfall haengt.
  for (const p of [
    "lib/gating.ts",
    "lib/overload.ts",
    "lib/trainingLoad.ts",
    "lib/zyklus.ts",
    "lib/execution.ts",
    "lib/planSanity.ts",
    "lib/planNormalize.ts",
  ]) {
    const s = readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    assert.ok(
      !/coachStil|stilFuer|trainingApproach|coachStyle|replyLength/.test(s),
      `${p} liest den Stil — eine Sicherheitsentscheidung darf nicht am Auftreten haengen`,
    );
  }
});

test("die Ansatz-Zeile ist eigenstaendig lesbar", () => {
  // Sie steht in einer Liste, die mit \n verbunden wird. Ein fuehrender oder
  // schliessender Umbruch wuerde die Liste zerreissen.
  for (const a of TRAINING_APPROACHES) {
    const z = ansatzZeile(a);
    assert.ok(!z.startsWith("\n") && !z.endsWith("\n"), `${a}: fuehrender oder schliessender Umbruch`);
    assert.ok(z.trim().length === z.length, `${a}: Leerraum am Rand`);
  }
});
