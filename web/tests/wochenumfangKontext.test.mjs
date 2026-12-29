// Der Wochenumfang aus dem Ist im gemeinsamen Pruef-Kontext (lib/planPruefKontext.ts),
// in der Plan-Pruefung (lib/planSanity.ts), im Zweitversuch des Neuaufbaus (lib/plan.ts),
// im Netz und im Edit-Werkzeug (lib/wochenvertragNetz.ts, lib/planEditTool.ts).
//
// Alle Daten erfunden. Heute ist Mittwoch, 18.11.2026; die vier Wochen vor der laufenden
// beginnen am 19.10., 26.10., 02.11. und 09.11.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { pruefePlan, athletenZeile } = await import("../lib/planSanity.ts");
const { umfangsVerstoesseImVorschlag } = await import("../lib/plan.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-18";
const MO = "2026-11-16";
const MO2 = "2026-11-23";
const VORWOCHEN = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
const MEMBER = new Date("2026-01-05T00:00:00Z");
const PROFIL = (o = {}) => ({ sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, ...o });
const LEER = { tage: 56, einheiten: 20, minutenProWoche: 250, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

let nr = 0;
/** Eine reale Einheit aus Garmin und — mit Kopie — aus Strava (derselbe Zeitraum). */
const einheit = (date, min, { kopie = false, type = "running", title = "Lauf" } = {}) => {
  const basis = { date, title, type, distanceKm: 10, durationMin: min, avgHr: 140, avgPaceMinPerKm: 5.5, startedAt: `${date} 07:00:00` };
  const garmin = { ...basis, id: `g${++nr}`, source: "Garmin" };
  return kopie ? [garmin, { ...basis, id: `s${nr}`, source: "Strava", startedAt: `${date}T07:00:00Z` }] : [garmin];
};
/** Vier Wochen mit je 300 Min (eine Einheit je Montag), jede mit Strava-Kopie. */
const vierWochen = () => VORWOCHEN.flatMap((m) => einheit(m, 300, { kopie: true }));
/** Ein Plan von heute bis Sonntag der naechsten Woche: je Tag eine Zeile. */
const plan = (minuten) =>
  Array.from({ length: 12 }, (_, i) => {
    const d = shiftIsoDate(HEUTE, i);
    const m = minuten(d);
    return { date: d, title: m ? "Lockerer Dauerlauf" : "Ruhetag", detail: "", sessionTyp: m ? "z1z2" : "ruhe", durationMin: m };
  });

const baue = (o = {}) =>
  baueWochenKontext({
    profile: PROFIL(o.profile),
    races: o.races ?? [],
    heute: HEUTE,
    aktivitaeten: o.aktivitaeten ?? vierWochen(),
    krank: false,
    terminTage: [],
    rennserien: [],
    ...(o.ohneVergangen ? {} : { vergangen: o.vergangen ?? [] }),
  });

test("Der Kontext rechnet den Schnitt aus den echten Einheiten — jede reale Einheit einmal", () => {
  const k = baue();
  assert.equal(k.kontext.umfang.schnitt.minuten, 300, "Garmin und Strava zaehlen einmal");
  assert.deepEqual(k.kontext.umfang.schnitt.wochen.map((w) => w.montag), VORWOCHEN);
  // Der Chat laedt keine vergangenen Planzeilen: dort kein Umfang.
  assert.equal(baue({ ohneVergangen: true }).kontext.umfang, null);
  // Ein fester Termin ohne Aufzeichnung zaehlt mit seiner geplanten Dauer.
  const mitVerein = baue({ vergangen: VORWOCHEN.map((m) => ({ date: shiftIsoDate(m, 2), title: "Fussballtraining (fix)", detail: "", sessionTyp: "fix", durationMin: 90 })) });
  assert.equal(mitVerein.kontext.umfang.schnitt.minuten, 390);
  // Eine Woche im Trainingslager zaehlt nicht zum Schnitt.
  const lager = baue({
    aktivitaeten: [...vierWochen(), ...einheit("2026-11-10", 900)],
    races: [{ id: "l", name: "Lager", date: "2026-11-09", endDate: "2026-11-15", kind: "trainingslager", priority: "C", sport: "laufsport" }],
  });
  assert.equal(lager.kontext.umfang.schnitt.minuten, 300);
  // Die Entlastungswoche des Zyklus.
  const deload = k.ausnahmen.find((x) => x.art === "deload");
  if (deload) assert.equal(k.kontext.umfang.entlastungAm(deload.von), true);
  assert.equal(k.kontext.umfang.entlastungAm(MO), false);
});

test("Die Plan-Pruefung: ein Befund fuer den Coach, und die alte Volumen-Pruefung schweigt", () => {
  const k = baue();
  // Laufende Woche: vor heute nichts aufgezeichnet, ab heute 3 x 120 = 360 > 330 + 10.
  const zuViel = plan((d) => (d <= "2026-11-22" ? (d === "2026-11-19" || d === "2026-11-21" || d === "2026-11-22" ? 120 : 0) : 40));
  const befunde = pruefePlan(zuViel, LEER, k.kontext);
  const umfang = befunde.filter((b) => b.art === "umfang");
  assert.equal(umfang.length, 1, JSON.stringify(befunde.map((b) => b.text)));
  assert.match(umfang[0].text, /Woche ab 16\.11\.: 360 Min geplant — hoechstens 330 Min/);
  assert.equal(umfang[0].stufe, "warnung");
  assert.equal(athletenZeile(umfang[0]), null, "zu viel fuehrt zur Neuplanung, nicht zu einem Hinweis an den Athleten");
  assert.deepEqual(befunde.filter((b) => b.art === "volumen"), [], "eine Zahl gegen einen Schnitt, nicht zwei");
  // Ohne den Umfang bleibt die alte Pruefung. Der Chat zeigt sie nicht (tests/planBefundeKontext).
  const chat = pruefePlan(zuViel, LEER, baue({ ohneVergangen: true }).kontext);
  assert.deepEqual(chat.filter((b) => b.art === "umfang"), []);
  assert.equal(chat.filter((b) => b.art === "volumen").length, 1);
});

test("Der Zweitversuch: zu viel, und eine Woche, die der Plan Entlastung nennt, ohne es zu sein", () => {
  const k = baue().kontext;
  const vorschlag = Array.from({ length: 7 }, (_, i) => {
    const d = shiftIsoDate(MO2, i);
    return { date: d, title: "Lockerer Dauerlauf", detail: "Text", sessionTyp: "z1z2", durationMin: i === 6 ? 120 : 50 };
  });
  const norm = { von: MO2, tage: 7 };
  // 6 x 50 + 120 = 420 > 363 (zwei Schritte) — zu viel.
  const zuViel = umfangsVerstoesseImVorschlag(vorschlag, [], null, "amateur", norm, k, "Aufbau Woche 2");
  assert.equal(zuViel.length, 1);
  assert.match(zuViel[0], /Woche ab 23\.11\.: 420 Min geplant — hoechstens 363 Min/);
  // 7 x 45 = 315 liegt unter der Grenze — als Regenerationswoche benannt ist es keine.
  const normal = vorschlag.map((z) => ({ ...z, durationMin: 45 }));
  assert.deepEqual(umfangsVerstoesseImVorschlag(normal, [], null, "amateur", norm, k, "Aufbau Woche 2"), []);
  const benannt = umfangsVerstoesseImVorschlag(normal, [], null, "amateur", norm, k, "Regenerationswoche");
  assert.equal(benannt.length, 1);
  assert.match(benannt[0], /der Plan nennt sie Entlastung\): 315 Min geplant/);
  // Richtig entlastet (7 x 30 = 210 = 70 %): kein Verstoss.
  assert.deepEqual(umfangsVerstoesseImVorschlag(vorschlag.map((z) => ({ ...z, durationMin: 30 })), [], null, "amateur", norm, k, "Regenerationswoche"), []);
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────
const konten = [];
let db, users, athleteProfiles, activities, planAenderungen, eq;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, activities, planAenderungen } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

test("Edit-Werkzeug: macht der Coach eine Woche zu voll, erfaehrt er es in derselben Antwort", { skip: !LOKAL }, async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { todayIsoZurich, wochenMontag } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `umfang-${id}@test.invalid`, name: "Umfang", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "einsteiger", weeklyGoalHours: 5, birthYear: 1995, coachIntroCompleted: true });
  // Vier Wochen mit je 200 Min (einmal je Woche), aufgezeichnet.
  const laufend = wochenMontag(heute);
  for (let w = 1; w <= 4; w++) {
    const d = shiftIsoDate(laufend, -7 * w);
    await db.insert(activities).values({ userId: id, date: d, title: "Lauf", type: "running", distanceKm: 30, durationMin: 200, source: "Garmin", externalId: `umfang-${id}-${w}`, startedAt: `${d} 07:00:00` });
  }
  // Die naechste Woche: je Tag 30 Min (210), dann ein langer Lauf von 180 Min dazu.
  const naechste = shiftIsoDate(laufend, 7);
  for (let i = 0; i < 7; i++) {
    await setPlannedWorkout(id, shiftIsoDate(naechste, i), { day: "x", title: "Lockerer Dauerlauf", detail: "Locker.", sessionTyp: "z1z2", durationMin: 30, note: "Test" });
  }
  // Seit dem 23.12.2026 (lib/planAenderung.ts): zuerst die Rueckfrage mit den Werten, gespeichert erst auf seinen Wunsch.
  const op = { action: "set", date: shiftIsoDate(naechste, 6), title: "Langer Lauf", detail: "180 Min ruhig.", sessionTyp: "z1z2", durationMin: 180 };
  const abgelehnt = await executePlanEditTool(id, { operations: [op] });
  assert.match(abgelehnt, /^Nichts geändert/);
  assert.match(abgelehnt, /hoechstens \d+ Min \(realer Schnitt seiner letzten normalen Wochen 200 Min, \+30 Min je Woche\)/);
  const antwort = await executePlanEditTool(id, { operations: [{ ...op, aufWunsch: "drei Stunden, das passt schon" }] }, "drei Stunden, das passt schon");
  // Seit dem 29.12.2026: er will es so. Der Coach nennt einmal, was es kostet, und bekommt keinen Auftrag mehr, die Woche zu kuerzen.
  assert.match(antwort, /Gespeichert, weil er es so will\. Nenn ihm in dieser Antwort einmal, was es kostet:\n- \(Lastbegrenzung\) Woche ab \d\d\.\d\d\.: 360 Min geplant/);
  assert.match(antwort, /hoechstens \d+ Min \(realer Schnitt seiner letzten normalen Wochen 200 Min, \+30 Min je Woche\)/);
  assert.doesNotMatch(antwort, /ACHTUNG, der Wochenumfang|Kuerze /);
  // Und dabei bleibt es (seit dem Abend des 29.12.2026, lib/bestaetigteWoche.ts): die naechste Aenderung verlangt nichts zurueck.
  const danach = await executePlanEditTool(id, { operations: [{ action: "edit", date: shiftIsoDate(naechste, 1), detail: "Locker auf Waldwegen." }] });
  assert.doesNotMatch(danach, /ACHTUNG, der Wochenumfang|Kuerze /);
  // Eine volle Woche, zu der er nie Ja sagte, meldet die Nachpruefung weiter.
  await db.delete(planAenderungen).where(eq(planAenderungen.userId, id));
  const ohneJa = await executePlanEditTool(id, { operations: [{ action: "edit", date: shiftIsoDate(naechste, 1), detail: "Locker am See." }] });
  assert.match(ohneJa, /ACHTUNG, der Wochenumfang passt jetzt nicht zu dem, was der Athlet zuletzt trainiert hat/);
  assert.match(ohneJa, /Kuerze lockere Einheiten/);
});

test("Verdrahtet: Zweitversuch, Auftrag, Protokoll, Edit-Werkzeug — und /plan liest dieselben vergangenen Zeilen", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const planTs = lies("../lib/plan.ts");
  assert.ok(planTs.includes("...(wochenKontext ? umfangsVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext, r.currentPhase?.label) : []),"));
  assert.ok(planTs.includes("if (umfangK) wochenAuftrag += umfangAuftrag(umfangK, fenster.von, fenster.bis, profile.weeklyGoalHours);"));
  assert.ok(planTs.includes("if (netz.umfang.length > 0) console.warn("));
  assert.ok(lies("../lib/planEditTool.ts").includes('const umfang = planGeaendert ? await umfangNach(userId, operations, gewollt) : { verstoesse: "", gewollt: false, staende: [] };'));
  assert.ok(lies("../lib/planSanity.ts").includes("befunde.push(...pruefeUmfang(plan, ctx));"));
  // Das Label meint nur die erste ganze Woche eines Fensters, das am Montag beginnt.
  assert.ok(planTs.includes("nenntEntlastung(phase) && wochenMontag(norm.von) === norm.von ? norm.von : null"));
  assert.ok(lies("../lib/planPruefKontext.ts").includes("    umfang,\n"));
  assert.match(lies("../app/plan/page.tsx"), /getPastPlannedWorkouts\(user\.sub, shiftIsoDate\(today, -PLAN_RUECKBLICK_TAGE\)/, "dieselben Zeilen wie Neuaufbau und Netz");
});

test("Die Uhrzeit vergangener Zeilen zaehlt: Kraft gestern um 07:00 liegt 35 h vor der Schwelle heute Abend (Pruefer-Befund 16.11.2026)", () => {
  const gestern = shiftIsoDate(HEUTE, -1);
  const kraft = { date: gestern, title: "Maximalkraft Beine", detail: "Kniebeuge 4x4 @ 85 %.", sessionTyp: "kraft", durationMin: 50, slot: "am", startTime: "07:00" };
  const schwelle = { date: HEUTE, title: "Schwellenlauf", detail: "3x10 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 30, slot: "pm", startTime: "18:30" };
  const rest = plan((d) => (d > HEUTE ? 40 : 0)).filter((z) => z.date > HEUTE);
  const kraftBefunde = (ctx) => pruefePlan([schwelle, ...rest], LEER, ctx).filter((b) => b.kraftAbstand);
  assert.deepEqual(kraftBefunde(baue({ vergangen: [kraft] }).kontext), []);
  // Am Abend davor: weniger als 24 Stunden.
  assert.equal(kraftBefunde(baue({ vergangen: [{ ...kraft, slot: "pm", startTime: "20:00" }] }).kontext).length, 1);
});

test("Im Schnitt: keine Entlastungswoche des Zyklus; das Wochenziel deckelt; der Wiedereinstieg steht im Kontext", async () => {
  const { zyklusLage } = await import("../lib/zyklus.ts");
  // Ein Konto, bei dem die dritte der vier Wochen die Entlastungswoche des Zyklus war.
  let member = null;
  // Die Testwoche kommt nicht alle vier Wochen: gesucht wird ueber 120 Anmeldetage.
  for (let t = 0; t < 120 && !member; t++) {
    const kandidat = new Date(Date.parse("2025-11-03T00:00:00Z") + t * 86_400_000);
    const lagen = VORWOCHEN.map((m) => zyklusLage(kandidat, m, "amateur").testwoche);
    if (lagen.join() === "false,false,true,false") member = kandidat;
  }
  assert.ok(member, "ein Beginn mit der Entlastungswoche an dritter Stelle");
  const aktivitaeten = [...einheit(VORWOCHEN[0], 400), ...einheit(VORWOCHEN[1], 400), ...einheit(VORWOCHEN[2], 260), ...einheit(VORWOCHEN[3], 400)];
  const k = baue({ profile: { memberSince: member }, aktivitaeten });
  assert.deepEqual(k.kontext.umfang.schnitt.wochen.map((w) => w.zaehlt), [true, true, false, true]);
  assert.equal(k.kontext.umfang.schnitt.minuten, 400);
  assert.equal(k.kontext.umfang.wochenzielMin, 480, "8 h aus dem Profil");
  assert.equal(baue({ profile: { weeklyGoalHours: null } }).kontext.umfang.wochenzielMin, null);
  // Drei Wochen Pause nach vier Wochen zu 300 Min, seit Montag wieder dabei.
  const wieder = baue({
    aktivitaeten: [...["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"].flatMap((m) => einheit(m, 300)), ...einheit("2026-11-16", 30)],
  });
  assert.deepEqual(wieder.kontext.umfang.wiedereinstieg, { abMontag: "2026-11-16", vorher: 300 });
});
