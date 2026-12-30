// Was die Plan-Pruefung meldet, und was davon der Athlet zu lesen bekommt.
//
// Zwei Fehler vom 14.11.2026, beide auf /plan:
//
//   1. Ein fester Termin, der fuer ein Datum mit Grund abgesagt war
//      (TrainingSkeleton.ausfaelle), stand als "fest vereinbart, darf nicht
//      wegfallen" da — als harter Fehler, der den ganzen Plan "unvollstaendig"
//      machte. Die Normalisierung kannte den Ausfall, die Pruefung nicht.
//
//   2. Ein Pruefhinweis an den Coach stand woertlich bei den Hinweisen fuer den
//      Athleten: "Vereinbar sie mit dem Athleten (update_athlete_settings:
//      anker, streichreihenfolge)". /plan zeigte jeden Befund ohne
//      Athletentext mit dem Text fuers Modell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { athletenZeile, pruefePlan, planUnvollstaendig } from "../lib/planSanity.ts";
import { faelltAus } from "../lib/skeleton.ts";
import { planRefreshNeed } from "../lib/plan.ts";
import { mitKurzenDaten } from "../lib/zeitformat.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

// Eine ganze Kalenderwoche, Mo 05.10. bis So 11.10.2026. Samstag und Sonntag
// sind feste Termine; der Sonntag ist fuer dieses Datum abgesagt.
const SA = "2026-10-10";
const SO = "2026-10-11";
const woche = (sonntag) => [
  { date: "2026-10-05", day: "Mo", title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 },
  { date: "2026-10-06", day: "Di", title: "Lockere Grundlage", detail: "", sessionTyp: "z1z2", durationMin: 50 },
  { date: "2026-10-07", day: "Mi", title: "Lockere Grundlage", detail: "", sessionTyp: "z1z2", durationMin: 50 },
  { date: "2026-10-08", day: "Do", title: "Athletik", detail: "", sessionTyp: "kraft", durationMin: 40 },
  { date: "2026-10-09", day: "Fr", title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 },
  { date: SA, day: "Sa", title: "Hallentraining", detail: "Vereinstraining.", sessionTyp: "fix", durationMin: 90 },
  sonntag,
];
const RUHE_SO = { date: SO, day: "So", title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0, pinned: true };
const TERMIN_SO = { date: SO, day: "So", title: "Hallentraining", detail: "Vereinstraining.", sessionTyp: "fix", durationMin: 90 };
const EINTRAEGE = [
  { tag: "Sa", rolle: "fix", hinweis: "Hallentraining" },
  { tag: "So", rolle: "fix", hinweis: "Hallentraining" },
];
const fehler = (plan, skelett) => pruefePlan(plan, LEER, { skelett }).filter((b) => b.stufe === "fehler");

test("Ein abgesagter fester Termin fehlt nicht", async (t) => {
  const ohneAusfall = { eintraege: EINTRAEGE };
  const mitAusfall = { eintraege: EINTRAEGE, ausfaelle: [{ tag: "So", datum: SO, grund: "Halle gesperrt" }] };

  await t.test("ohne Ausfall ist der Ruhetag am festen Sonntag ein harter Fehler", () => {
    const f = fehler(woche(RUHE_SO), ohneAusfall);
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].text, /Hallentraining.*fest vereinbart/);
    assert.equal(planUnvollstaendig(pruefePlan(woche(RUHE_SO), LEER, { skelett: ohneAusfall })), true);
  });

  await t.test("der Athlet liest das Datum wie ueberall in der App", () => {
    const [f] = fehler(woche(RUHE_SO), ohneAusfall);
    assert.match(athletenZeile(f), /^Hallentraining \(So\) fehlt in der Woche ab 05\.10\. — /);
    // Dasselbe beim Grund, warum der Plan bald erneuert wird.
    const { needed, reason } = planRefreshNeed({ coachIntroCompleted: true, planLastRegeneratedAt: null, planLastAttemptAt: null, trainingSkeleton: null, settingsChangedAt: null }, "2026-10-11", "2026-10-10", [], [], false, [], 0, [], null);
    assert.equal(needed, true);
    assert.equal(mitKurzenDaten(reason), "Plan reicht nur noch 1 Tag (bis 11.10.)");
    assert.match(lies("../app/plan/page.tsx"), /\{mitKurzenDaten\(refresh\.reason\)\}/);
  });

  await t.test("mit dem Ausfall an genau diesem Datum ist es keiner", () => {
    assert.equal(faelltAus(mitAusfall, SO, EINTRAEGE[1]), true);
    assert.deepEqual(fehler(woche(RUHE_SO), mitAusfall), []);
    assert.equal(planUnvollstaendig(pruefePlan(woche(RUHE_SO), LEER, { skelett: mitAusfall })), false);
  });

  await t.test("der Ausfall gilt nur fuer sein Datum: derselbe Sonntag eine Woche spaeter fehlt weiterhin", () => {
    const eineWocheSpaeter = { eintraege: EINTRAEGE, ausfaelle: [{ tag: "So", datum: "2026-10-18", grund: "Halle gesperrt" }] };
    assert.equal(fehler(woche(RUHE_SO), eineWocheSpaeter).length, 1);
  });

  await t.test("und er nimmt keinen anderen Tag mit: der Samstag derselben Woche bleibt Pflicht", () => {
    const samstagFehlt = woche(RUHE_SO).map((z) => (z.date === SA ? { ...z, title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 } : z));
    const f = fehler(samstagFehlt, mitAusfall);
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.equal(f[0].datum, SA);
  });

  await t.test("steht der Termin trotz Ausfall im Plan, ist das auch kein Fehler", () => {
    assert.deepEqual(fehler(woche(TERMIN_SO), mitAusfall), []);
  });
});

test("athletenZeile: was auf die Seite des Athleten darf", async (t) => {
  await t.test("der Athletentext gilt immer", () => {
    assert.equal(athletenZeile({ art: "kraft", stufe: "warnung", text: "Woche ab …: keine Kraft (R-66).", athletenText: "In dieser Woche fehlt die Kraft." }), "In dieser Woche fehlt die Kraft.");
  });

  await t.test("der Vergleich mit den eigenen Trainings spricht den Athleten an", () => {
    for (const art of ["tempo", "puls", "volumen", "dauer"]) {
      assert.equal(athletenZeile({ art, stufe: "hinweis", text: "Zielpuls 150 bpm, real liegst du bei 138 bpm." }), "Zielpuls 150 bpm, real liegst du bei 138 bpm.", art);
    }
  });

  await t.test("ein harter Fehler und eine verletzte Abmachung der Struktur gehen hinaus, ohne Regelnummern", () => {
    const anker = athletenZeile({ art: "struktur", stufe: "fehler", text: "Ankereinheit (Di am, 2026-10-06) fehlt im Plan — sie ist als Anker vereinbart und wird nie gestrichen (R-61). Bei knapper Woche fallen die Streich-Einheiten, nicht der Anker." });
    assert.ok(anker && anker.includes("Ankereinheit"));
    assert.doesNotMatch(anker, /R-\d/);
    assert.ok(athletenZeile({ art: "struktur", stufe: "warnung", text: 'Intervalle am Fr (2026-10-09): an diesem Tag war "keine harte Einheit" vereinbart.' }));
  });

  await t.test("ein Pruefhinweis an den Coach bleibt beim Coach", () => {
    for (const art of ["struktur", "kontinuitaet", "tonalitaet", "intensitaet", "kraft"]) {
      assert.equal(athletenZeile({ art, stufe: "hinweis", text: "Woche ab 2026-10-05: etwas fuer den Coach." }), null, `${art}/hinweis`);
    }
    for (const art of ["kontinuitaet", "tonalitaet", "intensitaet", "kraft"]) {
      assert.equal(athletenZeile({ art, stufe: "warnung", text: "Woche ab 2026-10-05: etwas fuer den Coach." }), null, `${art}/warnung`);
    }
  });

  await t.test("das Netz: Kennungen aus dem Code und der Athlet in der dritten Person gehen nie hinaus", () => {
    // Auch nicht in einer Art, die sonst sichtbar waere.
    assert.equal(athletenZeile({ art: "volumen", stufe: "warnung", text: "Zu viel geplant — stell es mit update_athlete_settings um." }), null);
    assert.equal(athletenZeile({ art: "struktur", stufe: "fehler", text: "Termin fehlt. Vereinbar ihn mit dem Athleten." }), null);
    assert.equal(athletenZeile({ art: "dauer", stufe: "hinweis", text: "Der Athlet ist noch nie so lange gelaufen." }), null);
    // Ein Athletentext ist ausdruecklich fuer ihn geschrieben und wird nicht gefiltert.
    assert.equal(athletenZeile({ art: "kraft", stufe: "warnung", text: "x", athletenText: "Sag es dem Coach im Chat." }), "Sag es dem Coach im Chat.");
    // Gewoehnliche Woerter mit Unterstrich gibt es im Deutschen nicht; ein Bindestrich ist keiner.
    assert.ok(athletenZeile({ art: "tempo", stufe: "hinweis", text: "Sub-Schwellen-Lauf: Zieltempo 4:40, real laeufst du 4:55." }));
  });
});

test("Der echte Befund: der Ankerhinweis der Pruefung erreicht den Athleten nicht mehr", () => {
  // Fuenf Trainingstage, kein Anker im Skelett und keiner im Plan: die Pruefung
  // meldet es dem Coach — mit dem Werkzeugnamen, an den er sich halten soll.
  const befunde = pruefePlan(woche(TERMIN_SO), LEER, { skelett: { eintraege: EINTRAEGE } });
  const anker = befunde.filter((b) => /Ankereinheit benannt/.test(b.text));
  assert.equal(anker.length, 1, JSON.stringify(befunde.map((b) => b.text)));
  assert.match(anker[0].text, /update_athlete_settings/, "der Coach braucht den Hinweis weiterhin");
  assert.equal(athletenZeile(anker[0]), null);
  // Und kein Befund dieser Pruefung traegt eine Kennung oder den Athleten in der dritten Person hinaus.
  for (const b of befunde) {
    const zeile = athletenZeile(b);
    if (zeile) assert.doesNotMatch(zeile, /[a-z]{3,}_[a-z_]{3,}|\bAthlet(en)?\b/, zeile);
  }
});

test("/plan zeigt die Befunde nur noch ueber athletenZeile", () => {
  const seite = lies("../app/plan/page.tsx");
  assert.match(seite, /const sichtbareBefunde = uebrigeBefunde\.flatMap\(/);
  assert.match(seite, /const text = athletenZeile\(b\);/);
  // Beide Anzeige-Stellen und die Zaehlung lesen die sichtbaren, nicht die uebrigen.
  assert.equal(seite.split("<Befunde befunde={sichtbareBefunde}").length - 1, 2);
  assert.equal(seite.split("<Befunde befunde={uebrigeBefunde}").length - 1, 0);
  assert.match(seite, /\(sichtbareBefunde\.length > 0 && !unvollstaendig \? 1 : 0\)/);
  // Die Komponente druckt den fertigen Text und greift nicht mehr selbst auf den Modelltext zurueck.
  const komponente = seite.slice(seite.indexOf("function Befunde("));
  assert.ok(komponente.length > 100);
  assert.doesNotMatch(komponente.slice(0, komponente.indexOf("\n}\n")), /ohneDokumentVerweise|athletenText/);
});

test("Dashboard: ein offenes Wochenziel (0) steht nicht als 'von 0 Min' da", () => {
  const seite = lies("../app/page.tsx");
  assert.match(seite, /profile\.weeklyGoalHours != null && profile\.weeklyGoalHours > 0\s*\?\s*`von \$\{dauerText\(profile\.weeklyGoalHours \* 60\)\}/);
  assert.match(seite, /: `Ziel bestimmt der Coach[`$]/);
});
