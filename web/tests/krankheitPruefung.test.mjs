// Was die unabhaengige Pruefung vom 23.12.2026 an der Krankheits-Sperre fand (R-122): Rueckfall vor
// der Freigabe, Ende nach 60 Tagen, die verletzte Stelle, «heute schon trainiert», Tempo im Titel und
// Fragen und Meldungen, die nie ankamen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics, activities, coachMessages } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { krankheitAus, krankheitsFrageText } = await import("../lib/krankheit.ts");
const { krankheitsErsatz, krankheitsHinweis, krankheitsVerstoss, wendeKrankheitAn } = await import("../lib/krankheitSperre.ts");
const { setzeKrankheitDurch } = await import("../lib/krankheitAblauf.ts");
const { frageAnStelleDerMorgennachricht, pflegeKrankheitsFrage } = await import("../lib/krankheitsFrage.ts");
const { gemachteSlots, sperreAus, wendeMeldungAn, wendeSperreAn } = await import("../lib/beschwerden.ts");
const { heuteGemachtAus } = await import("../lib/heuteGemacht.ts");
const { neuaufbauVorgang, mitAusloeser } = await import("../lib/planAusloeser.ts");
const { planRefreshNeed } = await import("../lib/plan.ts");
const { betrifftHeute } = await import("../lib/planMeldung.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const repo = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const krank = (date, ...namen) => ({ date, tagesDetail: { symptome: Object.fromEntries(namen.map((n) => [n, 2])) } });
const gesund = (date, mehr = {}) => ({ date, tagesDetail: { symptomfrei: true, ...mehr } });
const reihe = (von, tage, name = "Husten") => Array.from({ length: tage }, (_, i) => krank(shiftIsoDate(von, i), name));
const z = (date, title, sessionTyp, mehr = {}) => ({ date, day: "", title, detail: "x", sessionTyp, watchEligible: true, watchSport: "running", slot: "ganztags", startTime: null, durationMin: 60, arbeitMin: null, ...mehr });

// ── DIE DAUER DER KRANKHEIT ─────────────────────────────────────────────────

test("ein Rueckfall VOR der Freigabe gehoert zur selben Krankheit: der Einstieg wird nicht kuerzer", () => {
  // Zehn Tage Husten, gesund gemeldet, die 48 h nie bestaetigt, vier Tage spaeter wieder Husten.
  const tage = [...reihe("2027-01-04", 10), gesund("2027-01-14"), krank("2027-01-18", "Husten"), gesund("2027-01-19"), gesund("2027-01-21")];
  const k = krankheitAus(tage, "2027-01-21");
  assert.equal(k.zustand, "wiedereinstieg");
  assert.ok(k.einstieg.krankTage >= 10, `${k.einstieg.krankTage} Tage krank`);
  assert.equal(k.abklaerung, "dauer", "laenger als zehn Tage krank: Intensitaet wartet auf eine Fachperson");
  // Die gesunden Tage dazwischen zaehlen nicht als krank.
  const kurz = krankheitAus([krank("2027-01-04", "Husten"), gesund("2027-01-05"), krank("2027-01-14", "Husten"), gesund("2027-01-15"), gesund("2027-01-17")], "2027-01-17");
  assert.equal(kurz.abklaerung, null);
  assert.ok(kurz.einstieg.krankTage <= 3, `${kurz.einstieg.krankTage}`);
});

test("ein Arztbesuch am zweiten Tag gibt die Intensitaet nach zwei Wochen Symptomen nicht frei", () => {
  const frueh = [...reihe("2027-01-04", 14), gesund("2027-01-18"), gesund("2027-01-20")];
  const mitArzt = (tag) => krankheitAus(frueh.map((t) => (t.date === tag ? { ...t, tagesDetail: { ...t.tagesDetail, arztAbgeklaert: true } } : t)), "2027-01-20");
  assert.equal(mitArzt("2027-01-05").abklaerung, "dauer");
  assert.equal(mitArzt("2027-01-16").abklaerung, null);
});

test("sagt er einen Tag zu frueh Ja, traegt die Freigabe den Freigabetag: der Plan zieht dann nach", () => {
  const ja = "2027-01-07T18:00:00.000Z";
  const k = krankheitAus([krank("2027-01-05", "Husten"), gesund("2027-01-05"), gesund("2027-01-07", { gesundGemeldetAm: ja })], "2027-01-08");
  assert.equal(k.zustand, "wiedereinstieg");
  assert.ok(k.freigegebenAm > ja, String(k.freigegebenAm));
});

// ── DIE VERLETZTE STELLE ────────────────────────────────────────────────────

const WADE = wendeMeldungAn(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2027-01-02", new Date("2027-01-02T08:00:00Z"), () => 0.4).liste;
const HEUTE27 = "2027-01-11";
const EINSTIEG = krankheitAus([...reihe("2027-01-04", 3), gesund("2027-01-09"), gesund(HEUTE27)], HEUTE27);

test("krank und verletzt: aus dem Ersatz ohne Laufen wird kein Lauf, nur kuerzer", () => {
  const sperre = sperreAus(WADE, HEUTE27);
  assert.equal(sperre.leer, false, "die Probe braucht eine echte Sperre");
  const [ersatz] = wendeSperreAn([z(HEUTE27, "Lockerer Dauerlauf", "z1z2", { durationMin: 70, detail: "70 Minuten locker." })], sperre, { heute: HEUTE27, hauptsport: "laufsport", heuteGemacht: new Map() }).zeilen;
  assert.doesNotMatch(ersatz.title, /^Lockerer Dauerlauf$/);
  const e = krankheitsErsatz(ersatz, EINSTIEG, { heute: HEUTE27 });
  assert.equal(e.was, "kurz");
  assert.equal(e.neu.title, ersatz.title, "der Titel sagt weiter, dass nicht gelaufen wird");
  assert.equal(e.neu.durationMin, STARTWERTE.krankheit.kurzMaxMin);
  assert.doesNotMatch(e.neu.detail, /\b70\b/);
});

test("Kraft ohne Gesperrtes wird im kurzen Teil nur kuerzer, schwere Kraft wird leicht", () => {
  const ober = krankheitsErsatz(z(HEUTE27, "Kraft Oberkörper", "kraft", { detail: "60 Min: Klimmzüge, Rudern, Schulterdrücken mit leichtem Gewicht." }), EINSTIEG, { heute: HEUTE27 });
  assert.equal(ober.neu.title, "Kraft Oberkörper");
  assert.match(ober.neu.detail, /^45 Min: Klimmzüge/);
  const schwer = krankheitsErsatz(z(HEUTE27, "Maximalkraft Beine", "kraft", { detail: "Kniebeugen 5x3 mit 90 % 1RM." }), EINSTIEG, { heute: HEUTE27 });
  assert.doesNotMatch(`${schwer.neu.title} ${schwer.neu.detail}`, /Maximalkraft|90 %/);
});

// ── HEUTE SCHON TRAINIERT ───────────────────────────────────────────────────

const FIEBER = krankheitAus([krank(HEUTE27, "Fieber")], HEUTE27);

test("mit Fieber faellt die harte Einheit am Abend weg, auch wenn am Morgen etwas anderes aufgezeichnet ist", () => {
  const plan = [z(HEUTE27, "Morgenlauf", "z1z2", { slot: "am" }), z(HEUTE27, "Rad VO2max", "hit", { slot: "pm", watchSport: "cycling" })];
  const slots = (typ) => gemachteSlots(plan, { heute: HEUTE27, hauptsport: "laufsport", heuteGemacht: heuteGemachtAus([{ date: HEUTE27, type: typ, title: typ, durationMin: 40, startedAt: `${HEUTE27}T07:00:00Z` }], HEUTE27) });
  const titel = (gemacht) => wendeKrankheitAn(plan, FIEBER, { heute: HEUTE27, gemacht }).zeilen.map((x) => x.title);
  assert.deepEqual(titel(slots("Lauf")), ["Morgenlauf"], "der gemachte Lauf bleibt, das VO2max faellt weg");
  assert.deepEqual(titel(slots("Wandern")), ["Ruhetag"], "ein Spaziergang ist keine der beiden Einheiten");
  assert.equal(krankheitsVerstoss(plan[1], FIEBER, { heute: HEUTE27, gemacht: slots("Lauf") }) != null, true);
  assert.equal(krankheitsVerstoss(plan[0], FIEBER, { heute: HEUTE27, gemacht: slots("Lauf") }), null);
});

test("heute gemacht: Garmin und Strava liefern dieselbe Einheit, gezaehlt wird sie einmal", () => {
  const e = (type, source) => ({ date: HEUTE27, type, title: source, durationMin: 45, startedAt: `${HEUTE27}T07:00:12Z` });
  assert.equal(heuteGemachtAus([e("Lauf", "Garmin"), e("Run", "Strava"), { ...e("Lauf"), date: "2027-01-10" }], HEUTE27).get("lauf"), 1);
});

// ── TEMPO, DAS NUR IM TITEL STEHT ───────────────────────────────────────────

test("als locker getippt, aber der Titel sagt Tempo: auch das wird locker", () => {
  const spaeter = shiftIsoDate(HEUTE27, 3); // nach dem kurzen Teil, vor der Intensitaet
  for (const titel of ["Fahrtspiel", "Long Run mit Marathontempo", "Tempolauf 5 km"]) {
    const e = krankheitsErsatz(z(spaeter, titel, "z1z2", { durationMin: 50 }), EINSTIEG, { heute: HEUTE27 });
    assert.equal(e?.was, "locker", titel);
    assert.doesNotMatch(e.neu.title, /Fahrtspiel|tempo/i, titel);
  }
  for (const titel of ["Lockerer Lauf", "Regenerationslauf", "Long Run"]) assert.equal(krankheitsErsatz(z(spaeter, titel, "z1z2"), EINSTIEG, { heute: HEUTE27 }), null, titel);
  // Steigerungen fallen weg, der lockere Lauf bleibt derselbe.
  const st = krankheitsErsatz(z(spaeter, "Lockerer Lauf mit Steigerungen", "z1z2", { detail: "50 Min locker, am Ende 6 Steigerungen." }), EINSTIEG, { heute: HEUTE27 });
  assert.equal(st.neu.title, "Lockerer Lauf");
});

// ── ER ERFAEHRT ES ──────────────────────────────────────────────────────────

test("die Frage kommt auch ohne Morgennachricht: tagsueber, einmal am Tag, in seinen Worten", () => {
  assert.equal(frageAnStelleDerMorgennachricht("aus", 11), true);
  assert.equal(frageAnStelleDerMorgennachricht("verpasst", 13), true);
  for (const s of ["gesendet", "schon-gesendet", "wartet", "ausgesetzt", "fehler"]) assert.equal(frageAnStelleDerMorgennachricht(s, 11), false, s);
  for (const h of [7, 9, 20, 23]) assert.equal(frageAnStelleDerMorgennachricht("aus", h), false, String(h));

  const offen = krankheitsFrageText(krankheitAus(reihe("2027-01-04", 2), "2027-01-07"), "2027-01-07");
  assert.match(offen, /Husten.*Ist das noch da\?.*48 Stunden beschwerdefrei/);
  assert.match(krankheitsFrageText(krankheitAus([...reihe("2027-01-04", 2), gesund("2027-01-07")], "2027-01-09"), "2027-01-09"), /^Bist du seit 48 Stunden beschwerdefrei\?/);
  assert.equal(krankheitsFrageText(krankheitAus(reihe("2027-01-04", 2), "2027-01-05"), "2027-01-05"), null, "heute schon gesagt");
  assert.equal(krankheitsFrageText(krankheitAus([], "2027-01-05"), "2027-01-05"), null);
  assert.doesNotMatch(offen, /R-\d|ß|2027-/);
  assert.match(lies("../lib/proactive.ts"), /frageAnStelleDerMorgennachricht\(out\.briefing, aktuelleStunde\)/);
});

test("der Satz auf /plan behauptet nicht, es stehe kein Training da: feste Termine und Rennen bleiben stehen", () => {
  const t = krankheitsHinweis(krankheitAus(reihe("2027-01-04", 2), "2027-01-06"), "2027-01-06");
  assert.doesNotMatch(t, /im Plan steht kein Training/);
  assert.match(t, /kein fester Termin und kein Rennen/);
});

test("ein automatischer Neuaufbau nennt den Anlass, auch wenn ihn der Trainingspartner ausloeste", async () => {
  const profil = { coachIntroCompleted: true, planLastRegeneratedAt: new Date("2027-01-10T18:00:00Z"), planLastAttemptAt: new Date("2027-01-10T18:00:00Z"), trainingSkeleton: null, settingsChangedAt: null };
  const need = planRefreshNeed(profil, "2027-01-31", "2027-01-11", "ok", [], [], false, [{ date: "2027-01-10" }], 5, [], null, [], null, new Date("2027-01-11T07:00:00Z"));
  assert.match(need.athlet, /wieder gesund.*Wiedereinstieg/);
  const v = await mitAusloeser(need.athlet, async () => neuaufbauVorgang("Planpflege", true));
  assert.deepEqual([v.grund, v.melden], [need.athlet, true]);
  assert.deepEqual([neuaufbauVorgang("Planpflege", true).grund, neuaufbauVorgang("Planpflege", true).melden], ["Ich habe deinen Plan neu berechnet.", true]);
  assert.equal(neuaufbauVorgang("Einstellungen gespeichert", false).melden, false, "das hat er selbst getan");

  // Die Namen, mit denen Partner, Kalender und Pause den Neuaufbau rufen: aendert sie jemand, muss das hier rot werden.
  const rufe = [["../lib/partnerActions.ts", /vom Trainingspartner/], ["../lib/calendar/sync.ts", /Wettkampfkalender aktualisiert/], ["../lib/aboPauseAblauf.ts", /Abo-Pause vorbei/]];
  for (const [p, muster] of rufe) {
    const name = lies(p).match(new RegExp(`["\`][^"\`\\n]*${muster.source}[^"\`\\n]*["\`]`))?.[0].slice(1, -1);
    assert.ok(name, `${p}: Name nicht gefunden`);
    const m = neuaufbauVorgang(name, false);
    assert.equal(m.melden, true, `${p}: ${name}`);
    assert.doesNotMatch(m.grund, /Plan neu berechnet \(/);
  }
  // Jeder Grund, aus dem die Planpflege wegen eines Ereignisses neu baut, hat einen Satz fuer ihn.
  const quelle = lies("../lib/plan.ts");
  const funktion = quelle.slice(quelle.indexOf("export function planRefreshNeed("), quelle.indexOf("const daysLeft = daysBetweenIso(today, customCoverageUntil)"));
  const ohne = [...funktion.matchAll(/needed: true,[\s\S]*?\}(?=;)/g)].map((m) => m[0]).filter((x) => !/athlet:/.test(x));
  assert.deepEqual(ohne.map((x) => x.match(/reason: .{0,40}/)[0]), ['reason: "Es existiert noch kein vom Coach erstel']);
});

test("geht es um heute, wartet die Nachricht nicht auf den naechsten Planlauf", () => {
  const e = (vorher, nachher) => ({ id: "1", grund: "x", art: "geaendert", datum: (vorher ?? nachher).date, slot: "ganztags", vorher, nachher });
  assert.equal(betrifftHeute([e({ date: HEUTE27 }, null)], HEUTE27), true);
  assert.equal(betrifftHeute([e({ date: "2027-01-12" }, { date: HEUTE27 })], HEUTE27), true);
  assert.equal(betrifftHeute([e({ date: "2027-01-12" }, null)], HEUTE27), false);
  assert.match(lies("../lib/proactive.ts"), /pflegePlanMeldung\(userId, todayIsoZurich\(\), \{ nurWennHeute: true \}\)/);
});

// ── GEGEN DIE LOKALE DATENBANK ──────────────────────────────────────────────

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});
async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `krank-pruefung-${id}@test.invalid`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, ...profil });
  return id;
}

test("im gespeicherten Plan: nach einem Lauf am Morgen faellt das Rad am Abend trotzdem weg", async () => {
  const id = await konto();
  const heute = todayIsoZurich();
  const setze = (title, sessionTyp, slot, sport) => repo.setPlannedWorkout(id, heute, { day: weekdayShortZurich(heute), title, detail: "50 Min.", sessionTyp, durationMin: 50, slot, watchPlan: sport ? { sport } : undefined });
  await setze("Morgenlauf", "z1z2", "am", "running");
  await setze("Rad VO2max", "hit", "pm", "cycling");
  await db.insert(activities).values({ userId: id, date: heute, title: "Lauf", type: "Lauf", durationMin: 50, distanceKm: 8, source: "Garmin", externalId: `kp-${id}` });
  await db.insert(healthMetrics).values({ userId: id, date: heute, source: "Apple Health", tagesDetail: { symptome: { Fieber: 3 } } });
  const ersetzt = await setzeKrankheitDurch(id, { heute, ohneUhr: true });
  assert.equal(ersetzt.length, 1, ersetzt.join(" | "));
  assert.deepEqual((await repo.getPlannedWorkouts(id)).filter((w) => w.date === heute).map((w) => w.title), ["Morgenlauf"]);
});

test("die Nachfrage geht einmal am Tag in den Chat", async () => {
  const id = await konto();
  const heute = todayIsoZurich();
  await db.insert(healthMetrics).values({ userId: id, date: shiftIsoDate(heute, -2), source: "Manuell", tagesDetail: { symptome: { Husten: 2 } } });
  assert.ok(["nur-chat", "gesendet"].includes(await pflegeKrankheitsFrage(id, heute)));
  assert.equal(await pflegeKrankheitsFrage(id, heute), null);
  const zeilen = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
  assert.equal(zeilen.filter((m) => /Ist das noch da\?/.test(m.content)).length, 1);
});

test("eine offene Krankheit endet nicht mit dem 60-Tage-Fenster: Lader und Kontext kennen auch die Tage davor", async () => {
  const id = await konto();
  const zeile = (date, tagesDetail) => ({ userId: id, date, source: "Manuell", tagesDetail });
  await db.insert(healthMetrics).values([zeile("2026-12-20", { symptome: { Husten: 2 } }), zeile("2026-12-21", { stehstunden: 9 }), zeile("2027-03-10", { stehstunden: 8 })]);
  const { ladeKrankheitsLage, ladeKrankheitsVorgeschichte } = await import("../lib/krankheitLaden.ts");
  assert.equal((await ladeKrankheitsLage(id, "2027-03-15")).lage, "unterhalb");
  assert.deepEqual((await ladeKrankheitsVorgeschichte(id, "2027-03-15")).map((t) => t.date), ["2026-12-20"], "nur Tage, an denen etwas zur Krankheit steht");
  assert.deepEqual(await ladeKrankheitsVorgeschichte(id, "2026-12-23"), [], "vor Mitte Februar 2027 ohne Abfrage");
  // Wer sich dazwischen gesund gemeldet und bestaetigt hat, ist frei.
  await db.insert(healthMetrics).values([zeile("2026-12-26", { symptomfrei: true }), zeile("2026-12-28", { symptomfrei: true })]);
  assert.equal((await ladeKrankheitsLage(id, "2027-03-15")).zustand, "frei");
});

test("jeder Kontext bekommt die Krankheitstage vor dem Fenster", () => {
  for (const p of ["lib/chatbot.ts", "lib/briefing.ts", "lib/healthAlert.ts", "lib/meal.ts", "lib/nutrition.ts", "lib/nutritionStore.ts", "lib/plan.ts", "lib/sync.ts", "lib/engines/state.ts", "lib/kontextBausteine.ts", "app/api/coach/route.ts", "app/api/internal/measure/route.ts"]) {
    assert.match(lies(`../${p}`), /krankheitsVorher/, p);
  }
});
