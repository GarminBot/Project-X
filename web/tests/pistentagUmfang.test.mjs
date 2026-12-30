// Ein Tag auf der Piste zaehlt nicht zum Trainingsumfang (R-156, Entscheid Fynn vom 26.12.2026).
//
// Ein Skitag von fuenf Stunden hob den Vier-Wochen-Schnitt um 75 Minuten je Woche und damit den Umfang, den
// die Planung erlaubt. In seiner Dauer stecken Liftfahrten und Pausen; was er kostet, sagt der Puls. Geprueft
// ist deshalb zweierlei: Jede Zahl, die Einheiten, Minuten oder Stunden zusammenzaehlt, ist mit und ohne Skitag
// dieselbe. Und in Liste, Tagesbalken und Trainingslast steht er weiter.
//
// Alle Daten erfunden. Heute ist Mittwoch, 30.12.2026; die laufende Woche beginnt am Montag, 28.12.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";
import { computeMonthlyVolume, computeWeeklyVolume } from "../lib/analyticsShaping.ts";
import { corosSportart } from "../lib/coros.ts";
import { eingabenAusHistorie } from "../lib/levelRule.ts";
import { zusammenfassungText } from "../lib/kalibrierung.ts";
import { istPistentag, nichtGezaehlt, zaehltZumUmfang } from "../lib/pistentag.ts";
import { mapPolarSport } from "../lib/polar.ts";
import { sportAusTyp } from "../lib/googleHealth.ts";
import { workoutTyp } from "../lib/healthkit/abbildung.ts";
import { baueWochenband } from "../lib/planKlartext.ts";
import { wochenSummen } from "../lib/planNormalize.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { activityLoad, wochenSprung } from "../lib/trainingLoad.ts";
import { berechneTrainingsRealitaet } from "../lib/trainingsRealitaet.ts";
import { vergangeneMinutenJeTag, wochenMinuten, wochenSchnitt } from "../lib/wochenumfang.ts";
import { baueWochenvergleich } from "../lib/wochenvergleich.ts";

const { kalenderwochenSummenText } = await import("../lib/coach.ts");
const { entscheideNachTraining } = await import("../lib/engines/decision.ts");

const HEUTE = "2026-12-30";
const WOCHEN = ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"];
const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const E = (date, type, title, durationMin, distanceKm, avgHr) => ({ id: `${date}-${title}`, date, type, title, durationMin, distanceKm, avgHr, avgPaceMinPerKm: null, source: "Garmin" });

/** Vier Wochen mit je drei Einheiten (205 Min), dazu der Dienstag der laufenden. */
const OHNE = [
  ...WOCHEN.flatMap((mo) => [
    E(plus(mo, 1), "running", "Dauerlauf", 60, 10, 140),
    E(plus(mo, 3), "strength_training", "Kraft", 45, 0, 110),
    E(plus(mo, 5), "running", "Longrun", 100, 17, 138),
  ]),
  E("2026-12-29", "running", "Dauerlauf", 50, 8, 141),
];
const SKI = [E("2026-12-27", "resort_skiing", "Beispielberg", 300, 48, 92), E("2026-12-28", "Ski", "Skifahren mit der Familie", 240, 31, 95)];
const MIT = [...OHNE, ...SKI];

/** Die Planzeilen einer Woche ab dem Montag, 28.12., mit oder ohne Skitag am Samstag. */
const zeile = (date, title, durationMin, sessionTyp = "z1z2") => ({ date, title, detail: "", durationMin, sessionTyp, id: `p-${date}`, status: "geplant", slot: "ganztags", startTime: null, herkunft: "coach", wettkaempfe: [], grob: false, pinned: false });
const WOCHENPLAN = (samstag) => [
  zeile("2026-12-28", "Dauerlauf", 60),
  zeile("2026-12-29", "Kraft", 45, "kraft"),
  zeile("2026-12-30", "Dauerlauf", 60),
  zeile("2026-12-31", "Ruhetag", 0, "ruhe"),
  zeile("2027-01-01", "Longrun", 100),
  samstag,
  zeile("2027-01-03", "Ruhetag", 0, "ruhe"),
];
const PLAN_OHNE = WOCHENPLAN(zeile("2027-01-02", "Ruhetag", 0, "ruhe"));
const PLAN_MIT = WOCHENPLAN(zeile("2027-01-02", "Skitag mit der Familie", 300));
const REALITAET = { ...berechneTrainingsRealitaet(OHNE, null, HEUTE), minutenProWoche: 260 };

test("Aufzeichnungen: jede Zahl zum Umfang ist mit und ohne Skitag dieselbe", async (t) => {
  const band = (einheiten) =>
    baueWochenband({ tage: PLAN_OHNE.filter((z) => z.date >= HEUTE), heute: HEUTE, budgetStunden: null, rueckblick: [], aufzeichnungen: einheiten, vergangen: PLAN_OHNE.filter((z) => z.date < HEUTE) });
  const stellen = {
    "Schnitt, aus dem die Planung ihre Grenze rechnet": (e) => wochenSchnitt(vergangeneMinutenJeTag(e, [], HEUTE), HEUTE),
    "Ausgangslage im Auftrag der Planung": (e) => (({ einheiten, minutenProWoche, laengsteEinheitMin }) => ({ einheiten, minutenProWoche, laengsteEinheitMin }))(berechneTrainingsRealitaet(e, null, HEUTE)),
    "Vorschlag in der Einrichtung": (e) => eingabenAusHistorie(e, HEUTE),
    "Wochensprung": (e) => wochenSprung(e, HEUTE),
    "Balken je Woche": (e) => computeWeeklyVolume(e, HEUTE, 6),
    "Balken je Monat": (e) => computeMonthlyVolume(e, HEUTE, 2),
    "Kacheln der letzten sieben Tage": (e) => baueWochenvergleich(e, HEUTE).kennzahlen.map((k) => [k.label, k.wert, k.vorher, k.delta]),
    "Stand der Woche auf dem Plan": (e) => band(e).wochen[0].stand,
  };
  for (const [wo, rechne] of Object.entries(stellen))
    await t.test(wo, () => {
      const ohne = rechne(OHNE);
      assert.ok(ohne && JSON.stringify(ohne) !== "{}", "ohne Zahl prueft der Vergleich nichts");
      assert.deepEqual(rechne(MIT), ohne);
      // Dieselben Minuten als Langlauf zaehlen: der Vergleich oben ist keine Leerrechnung.
      assert.notDeepEqual(rechne([...OHNE, ...SKI.map((s) => ({ ...s, type: "Skilanglauf", title: "Langlauf" }))]), ohne);
    });
  await t.test("Kacheln: ein Skitag in den sieben Tagen davor", () => {
    const davor = E("2026-12-19", "resort_skiing", "Beispielberg", 280, 40, 90);
    const werte = (e) => baueWochenvergleich(e, HEUTE).kennzahlen.map((k) => [k.label, k.wert, k.vorher, k.delta]);
    assert.deepEqual(werte([...OHNE, davor]), werte(OHNE));
    assert.notDeepEqual(werte([...OHNE, { ...davor, type: "Skilanglauf", title: "Langlauf" }]), werte(OHNE));
    assert.ok(baueWochenvergleich([...OHNE, davor], HEUTE).kennzahlen.find((k) => k.label === "Volumen").info, "auch dann sagt es ein Satz");
  });
});

test("Plan: ein geplanter Skitag steht an seinem Tag, aber nicht in den Stunden der Woche", () => {
  const proTag = vergangeneMinutenJeTag([], [], "2026-12-28");
  const minuten = (plan) => wochenMinuten(plan, { heute: "2026-12-28", vergangenProTag: proTag }, "2026-12-28");
  assert.equal(minuten(PLAN_OHNE), 265);
  assert.equal(minuten(PLAN_MIT), 265);

  const summe = (plan) => wochenSummen(plan).map(({ minuten: m, einheiten, ohneDauer }) => ({ m, einheiten, ohneDauer }));
  assert.deepEqual(summe(PLAN_MIT), summe(PLAN_OHNE));
  assert.equal(wochenSummen(PLAN_MIT)[0].tage, 7, "der Tag zaehlt weiter zur Abdeckung der Woche");

  const band = (plan) => baueWochenband({ tage: plan, heute: "2026-12-28", budgetStunden: null, rueckblick: [] }).wochen[0];
  assert.equal(band(PLAN_MIT).minuten, band(PLAN_OHNE).minuten);
  assert.equal(band(PLAN_MIT).einheiten, band(PLAN_OHNE).einheiten);
  assert.match(JSON.stringify(band(PLAN_MIT)), /Skitag mit der Familie/, "der Tag selbst fehlt im Band");

  // Auch vorbei zaehlt er nicht zum Soll der laufenden Woche.
  const soll = (gestern) =>
    baueWochenband({ tage: PLAN_OHNE.filter((z) => z.date >= HEUTE), heute: HEUTE, budgetStunden: null, rueckblick: [], aufzeichnungen: [], vergangen: [PLAN_OHNE[0], gestern] }).wochen[0].stand.geplantMin;
  const ohne = soll(zeile("2026-12-29", "Ruhetag", 0, "ruhe"));
  assert.equal(soll(zeile("2026-12-29", "Skitag mit der Familie", 300)), ohne);
  assert.equal(soll(zeile("2026-12-29", "Langlauf", 300)), ohne + 300);

  // Weder ein Sprung zur Vorwoche noch zu viele Minuten noch eine «laengste Einheit».
  const vorwoche = PLAN_OHNE.map((z) => ({ ...z, date: plus(z.date, -7) }));
  const befunde = (samstag) => pruefePlan(WOCHENPLAN(samstag), REALITAET, { vorwoche }).filter((b) => ["volumen", "kontinuitaet", "dauer"].includes(b.art));
  assert.deepEqual(befunde(zeile("2027-01-02", "Skitag mit der Familie", 300)), []);
  assert.deepEqual([...new Set(befunde(zeile("2027-01-02", "Langlauf", 300)).map((b) => b.art))].sort(), ["dauer", "kontinuitaet", "volumen"]);
});

test("Der Skitag verschwindet nicht: Tagesbalken, Anteile und Trainingslast behalten ihn, ein Satz erklaert die Summe", () => {
  const v = baueWochenvergleich(MIT, HEUTE);
  assert.equal(v.tage.find((d) => d.date === "2026-12-28").minuten, 240);
  assert.equal(v.trainingstage, baueWochenvergleich(OHNE, HEUTE).trainingstage + 2);
  const info = (e) => baueWochenvergleich(e, HEUTE).kennzahlen.find((k) => k.label === "Volumen").info;
  assert.match(info(MIT).text, /Tage auf der Piste.*zählen hier nicht mit/);
  assert.equal(info(OHNE), undefined, "wer nicht Ski faehrt, liest nichts von Skitagen");
  const last = activityLoad(SKI[0], { lthrRun: 170 });
  assert.ok(last > 100, `die Last des Skitags fehlt: ${last}`);
  assert.equal(last, activityLoad({ ...SKI[0], type: "Skilanglauf", title: "Langlauf" }, { lthrRun: 170 }), "dieselbe Rechnung ueber den Puls");
});

test("Was der Coach liest: die Summe ohne Skitag und daneben, dass es einen gab", () => {
  const chat = kalenderwochenSummenText(MIT, HEUTE, 2);
  assert.equal(
    chat,
    "diese Woche (Mo 28.12. bis heute, laeuft noch): 1× 50 Min (Laufen 1× 8.0 km), dazu ein Tag auf der Piste (240 Min, zaehlt nicht zum Umfang)" +
      " | Vorwoche (ab Mo 21.12.): 3× 205 Min (Laufen 2× 27 km, Athletik 1× 45 Min), dazu ein Tag auf der Piste (300 Min, zaehlt nicht zum Umfang)",
  );
  assert.doesNotMatch(kalenderwochenSummenText(OHNE, HEUTE, 2), /Piste/);
  // Eine Woche nur mit Skitagen: keine leere Klammer.
  assert.equal(kalenderwochenSummenText(SKI.slice(1), HEUTE, 1), "diese Woche (Mo 28.12. bis heute, laeuft noch): 0× 0 Min, dazu ein Tag auf der Piste (240 Min, zaehlt nicht zum Umfang)");

  const state = { plan: [], load: null, acwr: null, healthDays: [], tsbSeries: [], overload: { level: "ok", action: null, signals: [], activeCount: 0, hasData: true, nfor: false } };
  const fakt = (activities) => entscheideNachTraining({ ...state, activities }, activities.at(-1)).fakten.find((f) => f.startsWith("Diese Woche bisher"));
  assert.equal(fakt([SKI[1], OHNE.at(-1)]), "Diese Woche bisher (seit Mo 28.12.): 1 Einheiten, 0.8 Std (Laufen 1× 8.0 km), dazu ein Tag auf der Piste (240 Min, zaehlt nicht zum Umfang)");
  assert.equal(fakt([OHNE.at(-1)]), "Diese Woche bisher (seit Mo 28.12.): 1 Einheiten, 0.8 Std (Laufen 1× 8.0 km)");
  assert.equal(nichtGezaehlt([...SKI, SKI[0]]), ", dazu 3 Tage auf der Piste (840 Min, zaehlt nicht zum Umfang)");
});

test("Der Text nach den ersten vierzehn Tagen: ein Skitag zaehlt nicht, aber er heisst auch nicht «noch nichts»", () => {
  const umfang = (einheiten, minutenProWoche, pistentage) =>
    zusammenfassungText({ standort: "", abstand: "", stufen: "", einheiten, minutenProWoche, pistentage, tests: [], wochen: [] }).split("**Standort:** ")[1];
  assert.equal(umfang(4, 120, 0), "4 Einheiten, im Schnitt 2 Stunden pro Woche.");
  assert.equal(umfang(4, 120, 2), "4 Einheiten, im Schnitt 2 Stunden pro Woche, dazu 2 Tage auf der Piste.");
  assert.equal(umfang(0, null, 1), "Aufgezeichnet ist bisher nur ein Tag auf der Piste. Sag mir, was du sonst gemacht hast.");
  assert.match(umfang(0, null, 0), /^Aufgezeichnet ist noch nichts\./);
});

test("Aus eigener Kraft zaehlt weiter: Langlauf, Skitour, und ein blosses «Ski» bleibt offen", () => {
  for (const e of [{ type: "Skilanglauf" }, { type: "skate_skiing_ws" }, { type: "Skitour", title: "Skitour" }, { type: "backcountry_skiing" }, { type: "Ski" }, { type: "running", title: "Lauf an der Skipiste" }, { title: "Langlauf klassisch" }, { title: null }, {}])
    assert.equal(zaehltZumUmfang(e), true, JSON.stringify(e));
  for (const e of [{ title: "Skifahren" }, { title: "Skitag" }, { title: "Ski-Tag mit Freunden" }, { type: "Ski", title: "Ski fahren (Piste, etwas Powder)" }, { type: "Ski alpin" }, { type: "Snowboard" }])
    assert.equal(zaehltZumUmfang(e), false, JSON.stringify(e));
});

test("Jede Quelle, die Abfahrt und Langlauf trennt, gibt den Unterschied weiter", () => {
  const abfahrt = {
    "Apple Health, Ski": { type: workoutTyp("HKWorkoutActivityTypeDownhillSkiing") },
    "Apple Health, Ski (Zahl)": { type: workoutTyp(61) },
    "Apple Health, Snowboard": { type: workoutTyp("snowboarding") },
    "Google Health, Ski": sportAusTyp("DOWNHILL_SKIING"),
    "Google Health, eigener Titel": sportAusTyp("DOWNHILL_SKIING", "Vormittag"),
    "Google Health, Snowboard": sportAusTyp("SNOWBOARDING", "Vormittag"),
    "COROS, Ski": corosSportart(21, 1),
    "COROS, Snowboard": corosSportart(21, 2),
    "Polar, Ski": mapPolarSport("OTHER", "WINTERSPORTS_DOWNHILL_SKIING"),
    "Polar, Snowboard": mapPolarSport("OTHER", "WINTERSPORTS_SNOWBOARDING"),
  };
  for (const [quelle, e] of Object.entries(abfahrt)) assert.equal(istPistentag(e), true, `${quelle}: ${JSON.stringify(e)}`);
  const eigeneKraft = {
    "Apple Health, Langlauf": { type: workoutTyp("crossCountrySkiing") },
    "Google Health, Langlauf": sportAusTyp("CROSS_COUNTRY_SKIING"),
    "COROS, Langlauf": corosSportart(19, null),
    "COROS, Skitour": corosSportart(29, null),
    "Polar, Langlauf": mapPolarSport("OTHER", "WINTERSPORTS_CROSS_COUNTRY_SKIING"),
    "Polar, Bike-Abfahrt": mapPolarSport("OTHER", "DOWNHILL_BIKING"),
  };
  for (const [quelle, e] of Object.entries(eigeneKraft)) assert.equal(istPistentag(e), false, `${quelle}: ${JSON.stringify(e)}`);
  // Wahoos Tabelle ist nicht exportiert: 27 Snowboard, 28 Ski (offen), 29 Abfahrt, 30 Langlauf.
  const wahoo = readFileSync(new URL("../lib/wahoo.ts", import.meta.url), "utf8");
  for (const [nr, name] of [[27, "Snowboard"], [28, "Ski"], [29, "Ski alpin"], [30, "Skilanglauf"]]) assert.match(wahoo, new RegExp(`^ {2}${nr}: "${name}",`, "m"));
});

test("Wer Minuten ueber mehrere Einheiten zusammenzaehlt, fragt nach dem Pistentag oder steht hier mit Grund", () => {
  const OHNE_FRAGE = {
    "lib/engines/planAussage.ts": "die Zeilen eines einzelnen Tages",
    "lib/engines/state.ts": "weekMinutesBySport liest niemand",
    "lib/kuerzen.ts": "wie viel an den Einheiten gekuerzt wurde",
    "lib/lastKuerzung.ts": "vergleicht zwei Einheiten, zaehlt nichts zusammen",
    "lib/morgenKarteSpeichern.ts": "Muedigkeit am Tag danach, nicht Umfang",
    "lib/nutritionRules.ts": "Trinkmenge fuer heute",
    "lib/overload.ts": "ein einzelner grosser Tag: Belastung",
    "lib/paceZonen.ts": "nur Laeufe",
    "lib/planAenderung.ts": "dieselbe Woche vor und nach einer Aenderung",
    "lib/readiness.ts": "Muedigkeit, nicht Umfang",
    "lib/skeleton.ts": "die Mindestdauer eines einzelnen Tages",
    "lib/wochenvertrag.ts": "die Minuten eines einzelnen Tages",
  };
  const web = fileURLToPath(new URL("..", import.meta.url));
  const dateien = [];
  const geh = (ordner) => {
    for (const n of readdirSync(ordner)) {
      const p = join(ordner, n);
      if (statSync(p).isDirectory()) geh(p);
      else if (/\.tsx?$/.test(n)) dateien.push(p);
    }
  };
  for (const o of ["lib", "app", "components"]) geh(join(web, o));
  const DAUER = /\b(?:durationMin|dauerMin)\b|\b(?:trainierteMinuten|umfangsMinuten)\(/;
  const zaehlt = (text) => [...text.matchAll(/\.reduce(?:<[^>]*>)?\([^;]{0,160}|\+=[^;\n]{0,80}/g)].some((m) => DAUER.test(m[0]));
  const treffer = dateien.map((p) => [relative(web, p).replaceAll("\\", "/"), readFileSync(p, "utf8")]).filter(([, text]) => zaehlt(text));
  const fragt = (text) => /from "(?:\.{1,2}\/|@\/lib\/)pistentag"/.test(text) && /\b(?:zaehltZumUmfang|istPistentag)\b/.test(text);
  assert.deepEqual(
    treffer.filter(([name, text]) => name !== "lib/pistentag.ts" && !fragt(text) && !OHNE_FRAGE[name]).map(([name]) => name),
    [],
    "zaehlt Minuten zusammen, ohne nach einem Tag auf der Piste zu fragen (R-156): zaehltZumUmfang aus lib/pistentag.ts, oder hier mit Grund eintragen",
  );
  assert.deepEqual(Object.keys(OHNE_FRAGE).filter((name) => !treffer.some(([n, text]) => n === name && !fragt(text))), [], "steht hier umsonst");
  assert.ok(treffer.length >= 18, `der Waechter findet nur ${treffer.length} Dateien`);
});
