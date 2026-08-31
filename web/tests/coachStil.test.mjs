// Die EINE Aufloesung "wie der Coach mit diesem Athleten redet"
// (lib/coachStil.ts) — Phase 0 des Charakter-Auftrags.
//
// Zwei Zusagen stehen als Kommentar IM Modul und werden hier eingeloest,
// statt nur behauptet zu werden:
//
//  1. Die Defaults sind eine ZWEITE WAHRHEIT: dieselben drei Werte stehen als
//     Literale in den `.default(...)` von db/schema.ts, weil db/schema.ts
//     bewusst nichts aus lib/ importiert. Laufen sie auseinander, bekommt ein
//     neues Konto in der Datenbank etwas anderes, als der Code annimmt — und
//     das faellt sonst erst auf, wenn sich jemand ueber den Ton wundert.
//  2. Im Stil-Modul steht KEINE Trainingsregel. Das ist die Regel, die den
//     ganzen Auftrag traegt: zwei Athleten mit identischen Daten bekommen
//     dieselbe Trainingsentscheidung, unabhaengig vom gewaehlten Tonfall.
//     Ab Phase 1 stehen hier die Charakter-TEXTE — dann prueft dieser Test
//     genau die Stelle, an der eine Trainingsregel versehentlich landen
//     wuerde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COACH_STYLES,
  REPLY_LENGTHS,
  TRAINING_APPROACHES,
  COACH_STYLE_STANDARD,
  REPLY_LENGTH_STANDARD,
  TRAINING_APPROACH_STANDARD,
  istCoachStyle,
  istReplyLength,
  istTrainingApproach,
  loeseCoachStyle,
  loeseReplyLength,
  loeseTrainingApproach,
  stilFuer,
  STIL_TEXTE,
  LAENGEN_TEXTE,
  PFLICHT_UNBERUEHRT,
} from "../lib/coachStil.ts";

/** Faengt console.warn ab, damit der Testlauf sauber bleibt UND die Warnung pruefbar wird. */
function mitWarnungen(fn) {
  const echt = console.warn;
  const gesammelt = [];
  console.warn = (...args) => gesammelt.push(args.join(" "));
  try {
    return { ergebnis: fn(), warnungen: gesammelt };
  } finally {
    console.warn = echt;
  }
}

test("die Werte sind die vereinbarten drei Achsen", () => {
  assert.deepEqual([...COACH_STYLES], ["director", "partner", "companion"]);
  assert.deepEqual([...REPLY_LENGTHS], ["kurz", "mittel", "lang"]);
  assert.deepEqual([...TRAINING_APPROACHES], ["easy", "balanced", "hard", "aggressiv"]);
});

test("Standard fuer ein neues Konto: partner / mittel / balanced", () => {
  // Nicht director: ein neuer Athlet kennt sich noch nicht, und die fordernde
  // Variante ist die, die man waehlt — nicht die, in die man geworfen wird.
  assert.equal(COACH_STYLE_STANDARD, "partner");
  assert.equal(REPLY_LENGTH_STANDARD, "mittel");
  assert.equal(TRAINING_APPROACH_STANDARD, "balanced");
});

test("die Guards nehmen genau die erlaubten Werte an", () => {
  for (const v of COACH_STYLES) assert.equal(istCoachStyle(v), true, v);
  for (const v of REPLY_LENGTHS) assert.equal(istReplyLength(v), true, v);
  for (const v of TRAINING_APPROACHES) assert.equal(istTrainingApproach(v), true, v);
  // Alles andere faellt durch — auch das, was ein Modell plausibel liefern
  // koennte (vgl. `level: "fortgeschritten"` in lib/settingsTool.ts).
  for (const v of ["kumpel", "Director", "DIRECTOR", "balanciert", "short", "", null, undefined, 3, {}, []]) {
    assert.equal(istCoachStyle(v), false, JSON.stringify(v));
  }
  assert.equal(istReplyLength("short"), false);
  assert.equal(istTrainingApproach("balanciert"), false);
});

test("ein gueltiger Wert kommt unveraendert durch", () => {
  const { ergebnis, warnungen } = mitWarnungen(() => loeseCoachStyle("director"));
  assert.equal(ergebnis, "director");
  assert.deepEqual(warnungen, [], "ein gueltiger Wert darf nicht warnen");
  assert.equal(loeseReplyLength("lang"), "lang");
  assert.equal(loeseTrainingApproach("aggressiv"), "aggressiv");
});

test("leer laeuft STILL auf den Standard — das ist der Normalfall, keine Auffaelligkeit", () => {
  for (const leer of [null, undefined, ""]) {
    const { ergebnis, warnungen } = mitWarnungen(() => loeseCoachStyle(leer));
    assert.equal(ergebnis, "partner", JSON.stringify(leer));
    assert.deepEqual(warnungen, [], `${JSON.stringify(leer)} darf nicht warnen`);
  }
});

test("ein gesetzter, aber unbekannter Wert warnt LAUT und faellt zurueck — statt zu werfen", () => {
  // NOT NULL schuetzt gegen NULL, nicht gegen einen falschen Wert. Und diese
  // Funktion laeuft ueber getAthleteProfile auf praktisch jeder angemeldeten
  // Seite: ein Wurf hier waere ein 500er auf der ganzen App (so geschehen bei
  // getCocktail, lib/framework.ts).
  const { ergebnis, warnungen } = mitWarnungen(() => loeseCoachStyle("kumpel"));
  assert.equal(ergebnis, "partner");
  assert.equal(warnungen.length, 1);
  assert.match(warnungen[0], /coach_style/);
  assert.match(warnungen[0], /kumpel/);

  // Auch Nicht-Strings duerfen nicht werfen: die Spalte ist text, aber ein
  // Testobjekt oder eine Korrektur von Hand kann alles enthalten.
  for (const muell of [42, {}, [], true, { a: 1 }]) {
    const r = mitWarnungen(() => loeseTrainingApproach(muell));
    assert.equal(r.ergebnis, "balanced", JSON.stringify(muell));
  }
});

test("stilFuer loest ein vollstaendiges Profil auf", () => {
  const s = stilFuer({ coachStyle: "companion", replyLength: "kurz", trainingApproach: "easy" });
  assert.deepEqual(s, { style: "companion", length: "kurz", approach: "easy" });
});

test("stilFuer traegt Teilobjekte, null und Unfug ohne zu werfen", () => {
  const standard = { style: "partner", length: "mittel", approach: "balanced" };
  assert.deepEqual(stilFuer(null), standard);
  assert.deepEqual(stilFuer(undefined), standard);
  assert.deepEqual(stilFuer({}), standard);
  // Ein Profil, das nur eine Achse gesetzt hat — die anderen bleiben Standard.
  assert.deepEqual(stilFuer({ replyLength: "lang" }), { ...standard, length: "lang" });
  mitWarnungen(() => assert.deepEqual(stilFuer({ coachStyle: "kumpel" }), standard));
});

test("ZWEITE WAHRHEIT: die Defaults in db/schema.ts stimmen mit lib/coachStil.ts ueberein", () => {
  const schema = readFileSync(new URL("../db/schema.ts", import.meta.url), "utf8");
  const erwartet = [
    ["coach_style", COACH_STYLE_STANDARD],
    ["reply_length", REPLY_LENGTH_STANDARD],
    ["training_approach", TRAINING_APPROACH_STANDARD],
  ];
  for (const [spalte, standard] of erwartet) {
    const treffer = schema.match(new RegExp(`text\\("${spalte}"\\)([^,]*),`));
    assert.ok(treffer, `Spalte ${spalte} fehlt in db/schema.ts`);
    const kette = treffer[1];
    assert.ok(
      kette.includes(".notNull()"),
      `${spalte} muss NOT NULL sein: getAthleteProfile legt ein fehlendes Profil per values({ userId }) selbst an, und das laeuft auf jeder angemeldeten Seite.`,
    );
    assert.ok(
      kette.includes(`.default("${standard}")`),
      `Default von ${spalte} in db/schema.ts weicht von lib/coachStil.ts ab (erwartet "${standard}", gefunden: ${kette.trim()})`,
    );
  }
});

test("KERNZUSAGE: in den TON-Texten steht keine Trainingsregel", () => {
  // Der Charakter aendert den Ton, nicht die Entscheidung.
  //
  // GEPRUEFT WERDEN DIE TON-TEXTE, NICHT DIE GANZE DATEI. Die erste Fassung
  // las den gesamten Code, und das war zu grob: seit Phase 5 liegt in
  // derselben Datei der Grenzsatz zum Trainingsansatz, und der NENNT Taper
  // und Deloadwoche — nicht um eine Regel zu setzen, sondern um sie vor dem
  // Ansatz zu schuetzen ("gelten unveraendert"). Ein Waechter, der beides
  // nicht unterscheidet, meldet einen Schutz als Verstoss.
  //
  // Der Trainingsansatz hat seinen eigenen, passenderen Waechter in
  // tests/coachStilAnsatz.test.mjs: dort ist keine ZAHL erlaubt — genau eine
  // Zahl waere die Formel, die diese Achse nicht sein soll.
  const code = [
    ...Object.values(STIL_TEXTE),
    ...Object.values(LAENGEN_TEXTE),
    PFLICHT_UNBERUEHRT,
  ].join("\n");

  const verboten = [
    "tsb", "ctl", "atl", "acwr", "hrv", "vo2",
    "zone", "laktat", "schwelle", "taper", "deload", "intervall", "longrun",
    "bpm", "watt", "km/h", "min/km", "kcal",
  ];
  for (const wort of verboten) {
    assert.ok(
      !code.toLowerCase().includes(wort),
      `"${wort}" steht im Code von lib/coachStil.ts. Trainingsregeln gehoeren nicht in den Charakter — sonst bekommen zwei Athleten mit identischen Daten unterschiedliche Trainingsentscheidungen, nur weil sie einen anderen Tonfall gewaehlt haben.`,
    );
  }

  // Gegenprobe: der Test kann ueberhaupt ausloesen. Ein Waechter, der nie
  // ausloest, ist von einem kaputten Waechter nicht zu unterscheiden.
  assert.ok(
    verboten.some((w) => `const grenze = "TSB unter -30";`.toLowerCase().includes(w)),
    "die Verbotsliste trifft nicht einmal ein offensichtliches Beispiel",
  );
});

test("das Modul bleibt importfrei — sonst drohen Zyklen ueber lib/repo.ts", () => {
  // lib/repo.ts importiert coachStil.ts fuer das Mapping in
  // getAthleteProfile. Ein Rueckimport waere sofort ein Zyklus; dieselbe
  // Ueberlegung wie bei lib/sourcePriority.ts.
  const roh = readFileSync(new URL("../lib/coachStil.ts", import.meta.url), "utf8");
  const importe = roh.match(/^\s*import\s/gm) ?? [];
  assert.deepEqual(importe, [], "lib/coachStil.ts darf nichts importieren");
});
