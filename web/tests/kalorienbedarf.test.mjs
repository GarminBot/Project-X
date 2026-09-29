// Der Tagesbedarf nach einer Einheit — "schiesst durch die Decke".
//
// ── DIE MELDUNG (29.09.2026) ───────────────────────────────────────────────
// "teilweise hab ich das gefuehl, dass es schon stimmen kann aber nach einer
// einheit es durch die decke schiesst weil es doppelt berechnet oder
// eingeteilt wird."
//
// ── WAS ES WAR (nachgerechnet mit den echten Funktionen an Fynns Konto) ────
// Am 28.09. (Longrun, 74 Min, Uhr 869 kcal) rechnete tdeeFuerHeute 4'402 kcal
// statt 3'229 — der Lauf stand DREIMAL drin:
//   1. als Garmin-Zeile und als Strava-Zeile (Strava liest dieselbe Datei,
//      dieselben 869 kcal) — 779 kcal zu viel,
//   2. in der Alltagsstufe: 12'969 Schritte, davon rund 12'200 im Lauf,
//      hoben den Alltag von "ueberwiegend sitzend" auf "aktiv" — 297 kcal.
// Dazu am Doppeltag das Gegenteil: sobald die erste Einheit synchronisiert
// war, fiel der restliche Plan ganz aus der Rechnung.
//
// Die Zahlen unten sind Fynns Stammdaten und seine echte Einheit — damit
// bleibt nachpruefbar, dass die Rechnung am echten Fall stimmt.
import { test } from "node:test";
import assert from "node:assert/strict";

const { berechneTdee, bindeAnBedarf, geschaetzteSchritte } = await import("../lib/tdee.ts");
const { trainingFuerBedarf, offenText } = await import("../lib/bedarfTraining.ts");
const { bewerteEnergieverfuegbarkeit } = await import("../lib/redsLage.ts");

const KOERPER = { gewichtKg: 70.3, groesseCm: 183, geburtsjahr: 2005, geschlecht: "m", jahr: 2026 };
const TAG = "2026-09-28";

/** Der Longrun vom 28.09., so wie er zweimal in der Tabelle stand. */
const garminLauf = {
  id: "g-lauf",
  date: TAG,
  title: "Künten - Longrun Zone 1-2",
  type: "running",
  source: "Garmin",
  durationMin: 74,
  distanceKm: 10.88,
  avgHr: 161,
  avgPaceMinPerKm: null,
  calories: 869,
  startedAt: `${TAG} 10:38:28`,
  garminDetail: { kalorien: 869, startZeit: `${TAG}T10:38:28.0` },
};
const stravaLauf = {
  ...garminLauf,
  id: "s-lauf",
  title: "Morning Run",
  type: "Lauf",
  source: "Strava",
  avgHr: null,
  startedAt: `${TAG}T10:38:28Z`,
  garminDetail: null,
};

const bedarf = (training, schritte = null) => berechneTdee({ ...KOERPER, schritte, einheiten: training.einheiten });

test("dieselbe Einheit aus Garmin und Strava zaehlt EINMAL", () => {
  const t = trainingFuerBedarf({ datum: TAG, aktivitaeten: [stravaLauf, garminLauf], plan: [], quellenReihenfolge: ["Garmin", "Strava"] });
  assert.equal(t.erledigt.length, 1, "zwei Zeilen derselben Einheit muessen EINE Einheit sein");
  assert.equal(t.einheiten.length, 1);
  assert.equal(t.erledigt[0].source, "Garmin", "die Basis folgt der Quellen-Reihenfolge des Athleten");
  // 828 Schritte: Fynns iPhone an diesem Tag (ohne Lauf, das Telefon lief nicht mit).
  const r = bedarf(t, 828);
  // 869 kcal laut Uhr minus 90 kcal Grundumsatz der 74 Minuten.
  assert.equal(r.training, 779);
  assert.equal(r.kcal, 3229, `der Longrun-Tag: ${r.herleitung}`);
  // Zum Vergleich der alte Weg: beide Zeilen roh an berechneTdee.
  const roh = berechneTdee({
    ...KOERPER,
    einheiten: [garminLauf, stravaLauf].map((a) => ({ titel: a.title, minuten: a.durationMin, typ: a.type, gemesseneKcal: a.calories })),
  });
  assert.equal(roh.training, 1558, "so rechnete tdeeFuerHeute bis zum 29.09. — der Lauf doppelt");
});

test("die Laufschritte heben die Alltagsstufe nicht an", () => {
  const t = trainingFuerBedarf({ datum: TAG, aktivitaeten: [garminLauf, stravaLauf], plan: [], quellenReihenfolge: ["Garmin", "Strava"] });
  assert.equal(t.einheiten[0].schritteImZaehler, 12_210, "74 Min x 165 Schritte — der Lauf steckt im Tageszaehler");
  // 12'969 Schritte zeigte Fynns Uhr am Abend; ohne den Lauf bleiben 759.
  const r = bedarf(t, 12_969);
  assert.equal(r.palFaktor, 1.25, `ohne den Lauf ist der Alltag sitzend: ${r.palLabel}`);
  assert.match(r.palLabel, /759 Schritte ohne Training/);
  assert.equal(r.kcal, 3229, "derselbe Bedarf wie mit der iPhone-Zahl (828 Schritte) — der Lauf zaehlt nur als Training");
  // Ohne Abzug waere es "aktiver Alltag" gewesen.
  const ohneAbzug = berechneTdee({ ...KOERPER, schritte: 12_969, einheiten: [{ ...t.einheiten[0], schritteImZaehler: 0 }] });
  assert.equal(ohneAbzug.palFaktor, 1.42);
  assert.ok(ohneAbzug.kcal - r.kcal > 300, "der Abzug ist genau die Stufe, um die es ging");
});

test("geschaetzteSchritte: Fussarten ja, alles andere nein", () => {
  assert.equal(geschaetzteSchritte({ titel: "Lockerer Lauf", typ: "running", minuten: 60 }), 9_900);
  assert.equal(geschaetzteSchritte({ titel: "Lauf", typ: "running", minuten: 60, kadenz: 172 }), 10_320, "gemessene Kadenz gewinnt");
  assert.equal(geschaetzteSchritte({ titel: "Lauf", typ: "Lauf", minuten: 60, kadenz: 86 }), 9_900, "86 je Minute zaehlt je Bein — Richtwert statt halber Schritte");
  assert.equal(geschaetzteSchritte({ titel: "Fussballtraining", typ: "soccer", minuten: 90 }), 9_900);
  assert.equal(geschaetzteSchritte({ titel: "Wanderung Rigi", typ: "hiking", minuten: 120 }), 12_600);
  for (const [titel, typ] of [
    ["Künten Radfahren", "cycling"],
    ["Langlauf Skating", "cross_country_skiing"],
    ["Krafttraining", "strength_training"],
    ["Schwimmen", "lap_swimming"],
    ["Grundlage", "other"],
  ]) {
    assert.equal(geschaetzteSchritte({ titel, typ, minuten: 60 }), 0, `${titel}: keine Schritte`);
  }
});

test("von Hand nachgetragen: nichts wird vom Schrittzaehler abgezogen", () => {
  // Fynns Matches liefen ohne Uhr — 2'286 Schritte am ganzen Matchtag (18.09.).
  const match = { id: "m", date: TAG, title: "Fussballmatch (Meisterschaft)", type: "Fussball", source: "Manuell", durationMin: 90, distanceKm: 0, avgHr: null, avgPaceMinPerKm: null };
  const t = trainingFuerBedarf({ datum: TAG, aktivitaeten: [match], plan: [] });
  assert.equal(t.einheiten[0].schritteImZaehler, 0);
});

const plan = (einheiten) => einheiten.map((e) => ({ date: TAG, day: "Mo", detail: "", ...e }));

test("Doppeltag: nach dem Lauf bleibt das Abendtraining im Bedarf", () => {
  const t = trainingFuerBedarf({
    datum: TAG,
    aktivitaeten: [garminLauf, stravaLauf],
    plan: plan([
      { title: "Longrun Z1-2", detail: "75 Min locker", slot: "am", durationMin: 75, watchSport: "running", sessionTyp: "z1z2" },
      { title: "Fussballtraining", detail: "90 Min mit dem Team", slot: "pm", durationMin: 90, sessionTyp: "fix" },
    ]),
    quellenReihenfolge: ["Garmin", "Strava"],
  });
  assert.deepEqual(t.offen.map((u) => u.title), ["Fussballtraining"], "der Longrun ist erledigt, das Training steht noch aus");
  assert.equal(t.einheiten.length, 2, "gemessener Lauf plus geplantes Training");
  assert.equal(offenText(t.offen), "Fussballtraining — 90 Min mit dem Team");
  const r = bedarf(t, 12_969);
  // 779 (Lauf, gemessen) + 738 (90 Min Fussball bei 8 MET, geschaetzt).
  assert.equal(r.training, 1517, r.herleitung);
});

test("vor der ersten Einheit zaehlt der ganze Plan, danach nur noch der offene Teil", () => {
  const p = plan([
    { title: "Longrun Z1-2", slot: "am", durationMin: 75, watchSport: "running" },
    { title: "Fussballtraining", slot: "pm", durationMin: 90 },
  ]);
  const vorher = trainingFuerBedarf({ datum: TAG, aktivitaeten: [], plan: p });
  assert.equal(vorher.offen.length, 2);
  assert.equal(vorher.einheiten.length, 2);
  const nachher = trainingFuerBedarf({ datum: TAG, aktivitaeten: [garminLauf], plan: p });
  assert.equal(nachher.offen.length, 1);
  assert.equal(nachher.einheiten.length, 2, "der geplante Longrun ist durch den gemessenen ersetzt, nicht dazugezaehlt");
  assert.equal(nachher.einheiten.filter((e) => e.gemesseneKcal != null).length, 1);
});

test("Ersatz statt Zusatz: eine Radfahrt statt des Laufs zaehlt nicht doppelt", () => {
  const rad = { id: "r", date: TAG, title: "Künten Radfahren", type: "cycling", source: "Garmin", durationMin: 59, distanceKm: 22.11, avgHr: 126, avgPaceMinPerKm: null, calories: 434, startedAt: `${TAG} 17:36:27` };
  const t = trainingFuerBedarf({ datum: TAG, aktivitaeten: [rad], plan: plan([{ title: "Lockerer Lauf", slot: "ganztags", durationMin: 45, watchSport: "running" }]) });
  assert.deepEqual(t.offen, [], "die Radfahrt ersetzt den Lauf");
  assert.equal(t.einheiten.length, 1);
});

test("die Radfahrt am Morgen streicht das Fussballtraining am Abend nicht", () => {
  const rad = { id: "r", date: TAG, title: "Pendeln", type: "cycling", source: "Garmin", durationMin: 25, distanceKm: 8, avgHr: 110, avgPaceMinPerKm: null, calories: 180, startedAt: `${TAG} 07:50:00` };
  const t = trainingFuerBedarf({ datum: TAG, aktivitaeten: [rad], plan: plan([{ title: "Fussballtraining", slot: "pm", durationMin: 90 }]) });
  assert.deepEqual(t.offen.map((u) => u.title), ["Fussballtraining"]);
  assert.equal(t.einheiten.length, 2);
});

test("Ruhetage und Einheiten ohne Dauer", () => {
  const t = trainingFuerBedarf({
    datum: TAG,
    aktivitaeten: [],
    plan: plan([
      { title: "Ruhetag", durationMin: 0 },
      { title: "Intervalle 6x800m", detail: "Bahn", durationMin: null, watchSport: "running" },
    ]),
  });
  assert.equal(t.geplant.length, 1, "der Ruhetag ist keine Einheit");
  assert.deepEqual(t.ohneDauer, ["Intervalle 6x800m"], "ohne Dauer wird genannt statt geraten (6x800m sind keine 800 Minuten)");
  assert.equal(t.einheiten.length, 0);
  // Steht die Dauer in der Spalte, gilt sie — auch wenn der Text keine nennt.
  const mitSpalte = trainingFuerBedarf({
    datum: TAG,
    aktivitaeten: [],
    plan: plan([{ title: "Intervalle 6x800m", detail: "Bahn, dazwischen 2 Min Trab", durationMin: 50, watchSport: "running" }]),
  });
  assert.deepEqual(mitSpalte.ohneDauer, []);
  assert.equal(mitSpalte.einheiten[0].minuten, 50, "die Spalte schlaegt die Rueckuebersetzung aus dem Text");
});

test("die Kalorien kommen mit der Regel IHRER Quelle", () => {
  // Garmins Detail steht noch aus, Apple hat dieselbe Einheit mit AKTIVEN
  // Kalorien: die Zahl von Apple, also ohne zweiten Grundumsatz-Abzug.
  const ohneKcal = { ...garminLauf, calories: null, garminDetail: null };
  const apple = { ...stravaLauf, id: "a-lauf", source: "Apple Health", calories: 700 };
  const t = trainingFuerBedarf({ datum: TAG, aktivitaeten: [ohneKcal, apple], plan: [], quellenReihenfolge: ["Garmin", "Apple Health"] });
  assert.equal(t.erledigt.length, 1);
  assert.equal(t.einheiten[0].gemesseneKcal, 700);
  assert.equal(t.einheiten[0].kcalOhneGrundumsatz, true, "Apple meldet aktive Kalorien");
  // Und die Spalte vor dem jsonb.
  const nurJsonb = trainingFuerBedarf({ datum: TAG, aktivitaeten: [{ ...garminLauf, calories: null, garminDetail: { kalorien: 850 } }], plan: [] });
  assert.equal(nurJsonb.einheiten[0].gemesseneKcal, 850);
  assert.equal(nurJsonb.einheiten[0].kcalOhneGrundumsatz, false);
});

test("bindeAnBedarf: die angezeigte Zahl ist die gerechnete", () => {
  // Makros passen (2'962 gegen 2'900, 2 %), die GENANNTE Zahl nicht — bis
  // hierher blieb sie stehen, weil nur die Makros verglichen wurden.
  const modell = { calories: 3600, carbs: 470, protein: 113, fat: 70 };
  const k = bindeAnBedarf(modell, 2900, null);
  assert.equal(k.angepasst, true);
  assert.equal(k.makros.calories, 2900);
  assert.equal(k.makros.protein, 113, "Protein bleibt beim Modell");
  assert.equal(k.makros.fat, 70, "Fett bleibt beim Modell");
  const summe = k.makros.carbs * 4 + k.makros.protein * 4 + k.makros.fat * 9;
  assert.ok(Math.abs(summe - 2900) <= 4, `die Makros ergeben die Zahl (${summe})`);
  assert.match(k.hinweis, /3600 kcal, gerechnet sind 2900 kcal/);

  // Rundung bleibt beim Modell.
  const knapp = bindeAnBedarf({ calories: 2930, carbs: 470, protein: 113, fat: 70 }, 2900, null);
  assert.equal(knapp.angepasst, false);
  assert.equal(knapp.makros.calories, 2930);

  // Makros weit daneben: die bisherige Regel greift zuerst, mit Untergrenzen.
  const makrosDaneben = bindeAnBedarf({ calories: 2900, carbs: 200, protein: 60, fat: 30 }, 2900, 70);
  assert.equal(makrosDaneben.angepasst, true);
  assert.equal(makrosDaneben.makros.protein, 112, "1.6 g/kg als Untergrenze");
  assert.equal(makrosDaneben.makros.fat, 56, "0.8 g/kg als Untergrenze");
});

test("REDs: ein iPhone-Ring ersetzt nicht den Alltag eines Uhr-Traegers", () => {
  const heute = "2026-09-29";
  const gestern = "2026-09-28";
  const lage = (abweichend) =>
    bewerteEnergieverfuegbarkeit({
      einheiten: [],
      healthDays: [
        { date: heute, sleepHours: null, weightKg: 70.3, steps: null, activeKcal: null },
        // Fynns iPhone am 25.09.: 85 kcal "aktiv" — der ganze Tag laut Telefon.
        { date: gestern, sleepHours: null, weightKg: null, steps: null, activeKcal: 85, herkunft: { activeKcal: { abweichend } } },
      ],
      mahlzeitenFenster: [{ createdAt: `${gestern}T11:00:00.000Z`, calories: 2200, source: "Foto", dish: "Mittag" }],
      races: [],
      profile: { birthYear: 2005, heightCm: 183, sex: "m", memberSince: new Date("2026-01-01T00:00:00Z"), level: "amateur", sport: "laufsport" },
      today: heute,
      tsbSeries: [0],
    }).zufuhrTage.find((t) => t.date === gestern);
  const fremd = lage(true);
  const eigen = lage(false);
  assert.ok(fremd.bedarfMitteKcal > 2300, `aus fremder Quelle zaehlt die Schaetzung (${fremd.bedarfMitteKcal})`);
  assert.ok(eigen.bedarfMitteKcal < 2050, `vom eigenen Geraet zaehlt der Ring (${eigen.bedarfMitteKcal})`);
});

test("ein Tageswert von einem anderen Tag ist kein Ziel fuer heute", async () => {
  const { tageswertVonHeute } = await import("../lib/tdee.ts");
  // Fynns Konto am 29.09.: der letzte Tageswert war vom 24.09.
  const ziele = {
    calories: 2350,
    carbs: 349,
    protein: 113,
    fat: 56,
    day: { date: "2026-09-24", calories: 2380, carbs: 347, protein: 113, fat: 60, trainingSummary: "", rationale: "", trainingKey: "x" },
  };
  assert.equal(tageswertVonHeute(ziele, "2026-09-29"), null);
  assert.equal(tageswertVonHeute(ziele, "2026-09-24")?.calories, 2380);
  assert.equal(tageswertVonHeute({ calories: 2350 }, "2026-09-29"), null, "der Basiswert ist kein Tageswert");
  assert.equal(tageswertVonHeute(null, "2026-09-29"), null);
});

test("Morgennachricht und Ernaehrungs-Rueckfall lesen den Tageswert nur mit Datum (Waechter)", async () => {
  const { readFileSync } = await import("node:fs");
  const briefing = readFileSync(new URL("../lib/briefing.ts", import.meta.url), "utf8");
  assert.match(briefing, /const ziel = tageswertVonHeute\(profile\.nutritionTargets, todayIsoZurich\(\)\)/);
  assert.doesNotMatch(briefing, /nutritionTargets\?\.day \?\?/, "kein Rueckfall auf einen Tageswert ohne Datum");
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /const tageswertHeute = tageswertVonHeute\(profile\.nutritionTargets, today\)/);
  assert.doesNotMatch(coach, /nutritionTargets\.day\.calories \* 0\.7/, "der Rueckfall vergleicht nicht mit einem Tageswert ohne Datum");
});

test("der Chat liest den Longrun von Garmin und Strava als EINE Einheit", async () => {
  const { jetztBlock } = await import("../lib/coach.ts");
  const { todayIsoIn } = await import("../lib/time.ts");
  const heute = todayIsoIn("Europe/Zurich");
  const note = "Sauber im Z2 gelaufen.";
  const block = jetztBlock(
    { timezone: "Europe/Zurich" },
    null,
    undefined,
    null,
    null,
    null,
    null,
    [
      { ...garminLauf, date: heute, coachNote: null },
      { ...stravaLauf, date: heute, coachNote: note },
    ],
    null,
  );
  const zeilen = block.split("\n").filter((z) => z.startsWith("- ") && /Longrun|Morning Run/.test(z));
  assert.equal(zeilen.length, 1, `eine Einheit, eine Zeile:\n${zeilen.join("\n")}`);
  assert.match(zeilen[0], /Künten - Longrun Zone 1-2/, "die Zeile der fuehrenden Quelle");
  assert.match(zeilen[0], /bereits eingeordnet: Sauber im Z2 gelaufen\./, "die Einordnung einer anderen Zeile geht nicht verloren");
});

// ── Grundumsatz aus dem Koerperfett (29.09.2026, auf Fynns Wunsch) ─────────
// Cunningham (1980): BMR = 500 + 22 x fettfreie Masse. Fynns Hume-Waage ueber
// Apple Health: 20.09. 71 kg / 10.8 %, 22.09. 70.3 kg / 12.2 %.

test("fettfreie Masse: Median der frischen Messungen, nicht die juengste", async () => {
  const { fettfreieMasse } = await import("../lib/tdee.ts");
  const heute = "2026-09-29";
  const zwei = fettfreieMasse(
    [
      { date: "2026-09-22", weightKg: 70.3, bodyFatPct: 12.2 },
      { date: "2026-09-20", weightKg: 71, bodyFatPct: 10.8 },
    ],
    heute,
    70.3,
  );
  assert.ok(Math.abs(zwei.kg - (70.3 * 0.878 + 71 * 0.892) / 2) < 1e-9, `Mittel der zwei: ${zwei.kg}`);
  assert.equal(zwei.koerperfettPct, 12.2, "angezeigt wird die juengste Messung");
  assert.equal(zwei.datum, "2026-09-22");
  assert.equal(zwei.messungen, 2);
  // Eine Messung nach einem langen Lauf (entwaessert: 14.5 %) verschiebt den
  // Median nicht — die juengste allein haette es getan.
  const drei = fettfreieMasse(
    [
      { date: "2026-09-27", weightKg: 70.5, bodyFatPct: 14.5 },
      { date: "2026-09-22", weightKg: 70.3, bodyFatPct: 12.2 },
      { date: "2026-09-20", weightKg: 71, bodyFatPct: 10.8 },
    ],
    heute,
    70.5,
  );
  assert.ok(Math.abs(drei.kg - 70.3 * 0.878) < 1e-9, `der Median ist die mittlere Messung (${drei.kg})`);
  assert.equal(drei.datum, "2026-09-27");
});

test("fettfreie Masse: nur frisch, nur plausibel, Gewicht notfalls vom juengsten Tag", async () => {
  const { fettfreieMasse, KOERPERFETT_FRISCH_TAGE } = await import("../lib/tdee.ts");
  assert.equal(KOERPERFETT_FRISCH_TAGE, 30);
  const heute = "2026-09-29";
  assert.equal(fettfreieMasse([{ date: "2026-08-29", weightKg: 70, bodyFatPct: 12 }], heute, 70), null, "31 Tage alt ist nicht frisch");
  assert.ok(fettfreieMasse([{ date: "2026-08-30", weightKg: 70, bodyFatPct: 12 }], heute, 70), "30 Tage alt gilt noch");
  assert.equal(fettfreieMasse([{ date: "2026-09-28", weightKg: 70, bodyFatPct: 0.12 }], heute, 70), null, "ein Anteil statt Prozent ist kein Messwert");
  assert.equal(fettfreieMasse([{ date: "2026-09-28", weightKg: 70, bodyFatPct: 75 }], heute, 70), null);
  assert.equal(fettfreieMasse([{ date: "2026-09-28", weightKg: 70 }], heute, 70), null, "ohne Koerperfett keine fettfreie Masse");
  const ohneGewicht = fettfreieMasse([{ date: "2026-09-28", weightKg: null, bodyFatPct: 12 }], heute, 70.3);
  assert.ok(Math.abs(ohneGewicht.kg - 70.3 * 0.88) < 1e-9, "das juengste Gewicht springt ein");
  assert.equal(fettfreieMasse([{ date: "2026-09-28", weightKg: null, bodyFatPct: 12 }], heute, null), null);
});

test("Grundumsatz nach Cunningham, wenn die fettfreie Masse da ist", async () => {
  const { fettfreieMasse } = await import("../lib/tdee.ts");
  const ffm = fettfreieMasse([{ date: "2026-09-22", weightKg: 70.3, bodyFatPct: 12.2 }], "2026-09-29", 70.3);
  const mit = berechneTdee({ ...KOERPER, schritte: 828, fettfreieMasse: ffm, einheiten: [] });
  const ohne = berechneTdee({ ...KOERPER, schritte: 828, einheiten: [] });
  assert.equal(mit.grundumsatzFormel, "cunningham");
  assert.equal(mit.grundumsatz, Math.round(500 + 22 * 70.3 * 0.878), "500 + 22 x 61.7 kg");
  assert.equal(mit.grundumsatz, 1858);
  assert.equal(ohne.grundumsatzFormel, "mifflin");
  assert.equal(ohne.grundumsatz, 1747);
  assert.match(mit.herleitung, /Grundumsatz 1858 kcal \(Cunningham: 61\.7 kg fettfreie Masse, 12\.2 % Körperfett vom 2026-09-22\)/);
  // Alltag und Grundumsatz-Abzug im Training folgen demselben Grundumsatz.
  assert.equal(mit.alltag, Math.round((500 + 22 * 70.3 * 0.878) * 0.25));
  // Ohne Geschlecht: Cunningham braucht es nicht — keine geweitete Spanne, keine Annahme.
  const ohneGeschlecht = berechneTdee({ ...KOERPER, geschlecht: null, schritte: 828, fettfreieMasse: ffm, einheiten: [] });
  assert.equal(ohneGeschlecht.kcal, mit.kcal);
  assert.equal(ohneGeschlecht.von, mit.von);
  assert.deepEqual(ohneGeschlecht.annahmen, mit.annahmen);
});

test("REDs rechnet denselben Grundumsatz wie /ernaehrung", () => {
  const heute = "2026-09-29";
  const gestern = "2026-09-28";
  const lage = (bodyFatPct) =>
    bewerteEnergieverfuegbarkeit({
      einheiten: [],
      healthDays: [
        { date: heute, sleepHours: null, weightKg: 70.3, steps: null, activeKcal: null, bodyFatPct },
        { date: gestern, sleepHours: null, weightKg: null, steps: null, activeKcal: null },
      ],
      mahlzeitenFenster: [{ createdAt: `${gestern}T11:00:00.000Z`, calories: 2200, source: "Foto", dish: "Mittag" }],
      races: [],
      profile: { birthYear: 2005, heightCm: 183, sex: "m", memberSince: new Date("2026-01-01T00:00:00Z"), level: "amateur", sport: "laufsport" },
      today: heute,
      tsbSeries: [0],
    }).zufuhrTage.find((t) => t.date === gestern).bedarfMitteKcal;
  const cunningham = lage(12.2);
  const mifflin = lage(null);
  const erwartet = berechneTdee({ ...KOERPER, fettfreieMasse: { kg: 70.3 * 0.878, koerperfettPct: 12.2, datum: heute, messungen: 1 }, einheiten: [] }).kcal;
  assert.equal(cunningham, erwartet, "dieselbe Zahl wie berechneTdee mit der fettfreien Masse");
  assert.ok(cunningham > mifflin, `Cunningham ${cunningham} gegen Mifflin ${mifflin}`);
});
