// Sagt er nach der Rueckfrage Ja zu mehr Minuten, bleibt die Woche so (29.12.2026, R-128/R-158;
// lib/bestaetigteWoche.ts): Umplanung, Lastpruefung, Netz und Gespraech nehmen ihr nichts weg.
//
// Der Anlass: das Ja galt nur fuer den Augenblick. In der Nacht darauf haette die Umplanung denselben
// Auftrag bekommen wie ohne Ja, und am Mittag haette die Lastpruefung gekuerzt.
//
// Alle Personen, Wochen und Minuten sind erfunden. Der 03.03.2031 ist ein Montag.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const mitDb = { skip: !LOKAL };

const { standDerWoche, wochenAusVermerken } = await import("../lib/bestaetigteWoche.ts");
const { grenzeFuer, umfangAuftrag, umfangsVerstoesse, minutenVonZeile } = await import("../lib/wochenumfang.ts");
const { kuerzeAufGrenze, lastJeSportart, sportLastVerstoesse, stossWort } = await import("../lib/lastJeSportart.ts");
const { STOSS_FAMILIEN } = await import("../lib/beschwerdeRueckkehr.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { umfangKontextAus } = await import("../lib/planSanity.ts");
const { wochenZahlen } = await import("../lib/wochenStand.ts");
const { massnahmeStand } = await import("../lib/massnahmeHorizont.ts");
const { shiftIsoDate, weekdayShortZurich, wochenMontag } = await import("../lib/time.ts");

const MO = "2031-03-03";
const [DI, MI, DO, FR, SA, SO] = [1, 2, 3, 4, 5, 6].map((n) => shiftIsoDate(MO, n));
const SCHNITT = 200;
/** Schnitt 200, also hoechstens 230. */
const kontext = (o = {}) => ({
  heute: MO,
  vergangenProTag: new Map(),
  schnitt: { minuten: SCHNITT, von: "2031-02-03", bis: "2031-03-02", wochen: [] },
  ...o,
});
const locker = (date, durationMin, mehr = {}) => ({ date, title: "Lockere Radfahrt", detail: "Locker.", sessionTyp: "z1z2", durationMin, ...mehr });
const lauf = (date, durationMin, mehr = {}) => locker(date, durationMin, { title: "Lockerer Lauf", ...mehr });
/** Die ganze Woche: wo nichts steht, ein Ruhetag. Eine halb geplante Woche beurteilt niemand. */
const ganz = (...zeilen) => [0, 1, 2, 3, 4, 5, 6].map((n) => shiftIsoDate(MO, n)).flatMap((d) => {
  const da = zeilen.filter((z) => z.date === d);
  return da.length > 0 ? da : [{ date: d, title: "Ruhetag", detail: "Frei.", sessionTyp: "ruhe", durationMin: 0 }];
});
const zugesagt = (o = {}) => ({ montag: MO, minuten: 320, jeSportart: {}, zeilen: [], ...o });

// ── WAS IM PROTOKOLL STEHT ──────────────────────────────────────────────────

test("Der Vermerk nennt Woche und Minuten, und genau diese Texte werden wieder gelesen", () => {
  const plan = ganz(locker(DI, 100), locker(DO, 100), locker(SA, 120));
  const liest = (texte, datum = DI) => wochenAusVermerken([{ konflikt: texte.join("\n"), datum }], MO);
  const eins = umfangsVerstoesse(plan, kontext());
  assert.equal(eins.length, 1);
  assert.deepEqual(liest(eins.map((v) => v.text)), [{ montag: MO, minuten: 320, jeSportart: {} }]);
  // Dieselbe Woche, wenn alles feststeht: ein anderer Satz mit derselben Zahl.
  const fest = umfangsVerstoesse(plan.map((z) => ({ ...z, fest: true })), kontext());
  assert.equal(fest[0].hart, false);
  assert.deepEqual(liest([fest[0].text]), [{ montag: MO, minuten: 320, jeSportart: {} }]);
  // Die Entlastungswoche hat einen Zusatz hinter dem Datum. Zu wenig ist keine Zusage.
  const ruhig = kontext({ entlastungAm: (m) => m === MO });
  const zuViel = umfangsVerstoesse(plan, ruhig);
  assert.equal(zuViel[0].art, "keineEntlastung");
  assert.deepEqual(liest([zuViel[0].text]), [{ montag: MO, minuten: 320, jeSportart: {} }]);
  const zuWenig = umfangsVerstoesse(ganz(locker(DI, 60)), ruhig);
  assert.equal(zuWenig[0].art, "zuWenigEntlastung");
  assert.deepEqual(liest([zuWenig[0].text]), []);
});

test("Eine Sportart mit eigener Grenze steht unter ihrem Wort, fuer jede mit Stossbelastung", () => {
  for (const f of STOSS_FAMILIEN) {
    const [w] = wochenAusVermerken([{ konflikt: `Woche ab 03.03.: 190 Min ${stossWort(f)} geplant — hoechstens 150 Min (erfunden).`, datum: DI }], MO);
    assert.deepEqual(w, { montag: MO, minuten: 0, jeSportart: { [stossWort(f)]: 190 } }, f);
  }
  const einheiten = [1, 2, 3, 4].flatMap((w) => [lauf(shiftIsoDate(MO, -7 * w), 60), lauf(shiftIsoDate(MO, -7 * w + 3), 60)].map((z) => ({ ...z, type: "running" })));
  const last = lastJeSportart({ einheiten, vergangen: [], heute: MO, hauptsport: "laufsport" });
  const [v] = sportLastVerstoesse(ganz(lauf(DI, 100), lauf(FR, 120)), last, MO);
  assert.deepEqual(wochenAusVermerken([{ konflikt: v.text, datum: DI }], MO), [{ montag: MO, minuten: 0, jeSportart: { [stossWort(v.sport)]: 220 } }]);
});

test("Nur ab der laufenden Woche, das Groesste zaehlt, und ueber den Jahreswechsel stimmt das Jahr", () => {
  const v = (text, datum) => ({ konflikt: text, datum });
  const wochen = wochenAusVermerken(
    [
      v("Woche ab 24.02.: 500 Min geplant — hoechstens 400 Min.", "2031-02-25"),
      v("Woche ab 03.03.: 290 Min geplant — hoechstens 270 Min.", DI),
      v("Woche ab 03.03.: 320 Min geplant — hoechstens 270 Min. | Woche ab 10.03.: 310 Min geplant — hoechstens 300 Min.", FR),
      v("Woche ab Mo 03.03.: 900 Min Kraft geplant — VEREINBART sind 60 (Wochenzahl).", DI),
      v("Woche ab 04.03.: 900 Min geplant — kein Montag.", DI),
      v(null, DI),
    ],
    MI,
  );
  assert.deepEqual(wochen, [
    { montag: MO, minuten: 320, jeSportart: {} },
    { montag: "2031-03-10", minuten: 310, jeSportart: {} },
  ]);
  assert.equal(wochenAusVermerken([v("Woche ab 30.12.: 300 Min geplant — hoechstens 250 Min.", "2031-01-02")], "2031-01-02")[0].montag, "2030-12-30");
  assert.equal(wochenAusVermerken([v("Woche ab 05.01.: 300 Min geplant — hoechstens 250 Min.", "2031-12-31")], "2031-12-31")[0].montag, "2032-01-05");
});

// ── WAS DIE WOCHE TRAEGT ────────────────────────────────────────────────────

test("Der Stand der Woche: getan bis gestern, geplant ab heute, mindestens seine Zusage", () => {
  const gemacht = new Map([[shiftIsoDate(MO, -1), 500], [MO, 40], [DI, 200], [MI, 90]]);
  const zeilen = [locker(MO, 55), locker(MI, 60), locker(SA, 70), locker(SO, 80, { outcome: "ausgefallen" }), locker(shiftIsoDate(MO, 7), 300)];
  // Heute zaehlt der Plan, davor die Aufzeichnung; Ausgefallenes und die naechste Woche zaehlen nicht.
  assert.equal(standDerWoche(zugesagt({ zeilen }), 320, gemacht, MI, minutenVonZeile), 40 + 200 + 60 + 70);
  assert.equal(standDerWoche(zugesagt({ zeilen: [locker(SA, 30)] }), 320, gemacht, MI, minutenVonZeile), 320, "nimmt er selbst etwas heraus, darf es ohne neue Frage zurueck");
});

test("Bestaetigt ist die Grenze der Stand: nichts wird kuerzer, und fuer mehr braucht es ein neues Ja", () => {
  const k = kontext({ bestaetigt: (m) => (m === MO ? 320 : null) });
  assert.deepEqual(grenzeFuer(MO, k), { grenze: 320, schnitt: SCHNITT, grund: "bestaetigt", ohneVorgabe: 230, gerechnetAus: "rampe" });
  assert.equal(grenzeFuer(shiftIsoDate(MO, 7), k).grund, "rampe", "die Woche danach rechnet wie immer");
  const plan = [locker(DI, 100), locker(DO, 100), locker(SA, 120)];
  assert.equal(umfangsVerstoesse(ganz(...plan), kontext()).length, 1);
  assert.deepEqual(umfangsVerstoesse(ganz(...plan), k), []);
  const [mehr] = umfangsVerstoesse(ganz(...plan, locker(SO, 40)), k);
  assert.match(mehr.text, /^Woche ab 03\.03\.: 360 Min geplant — hoechstens 320 Min \(so viel hat er nach der Rueckfrage bestaetigt, gerechnet waeren es hoechstens 230 Min\)/);
  // Traegt die Rechnung mehr, gilt sie. Und eine Vorgabe fuer die Woche geht vor.
  assert.equal(grenzeFuer(MO, kontext({ bestaetigt: () => 215 })).grund, "rampe");
  assert.deepEqual(grenzeFuer(MO, kontext({ bestaetigt: () => 320, vorgabeMin: () => 180 })), { grenze: 180, schnitt: SCHNITT, grund: "vorgabe", ohneVorgabe: 230 });
  // Eine Entlastungswoche ebenso: 150 waeren es, 190 will er.
  const ruhig = kontext({ entlastungAm: () => true, bestaetigt: () => 190 });
  assert.deepEqual(umfangsVerstoesse(ganz(locker(DI, 90), locker(DO, 100)), ruhig), []);
  assert.equal(umfangsVerstoesse(ganz(locker(DI, 110), locker(DO, 110)), ruhig)[0].grenze, 190);
});

test("Der Auftrag der Planung laesst der Woche ihren Rest, auch wenn etwas Ungeplantes dazukam", () => {
  // Am Dienstag war er lange wandern, das hatte niemand geplant.
  const vergangenProTag = new Map([[MO, 40], [DI, 150]]);
  const zeilen = ganz(locker(MI, 60), locker(SA, 90)).filter((z) => z.date >= MI);
  const w = zugesagt({ zeilen });
  const ohne = kontext({ heute: MI, vergangenProTag });
  const mit = { ...ohne, bestaetigt: (m) => (m === MO ? standDerWoche(w, w.minuten, vergangenProTag, MI, minutenVonZeile) : null) };
  assert.match(umfangAuftrag(ohne, MI, SO), /Woche ab 03\.03\.: hoechstens 230 Min, davon schon trainiert 190 Min — fuer den Rest der Woche bleiben hoechstens 40 Min/);
  assert.equal(umfangsVerstoesse(zeilen, ohne).length, 1);
  assert.match(
    umfangAuftrag(mit, MI, SO),
    /Woche ab 03\.03\.: hoechstens 340 Min \(so viel hat er nach der Rueckfrage bestaetigt: deswegen wird nichts kuerzer, und es kommt nichts dazu\), davon schon trainiert 190 Min — fuer den Rest der Woche bleiben hoechstens 150 Min/,
  );
  assert.deepEqual(umfangsVerstoesse(zeilen, mit), []);
  // In der Entlastungswoche steht seine Zahl statt der Spanne, solange sie darueber liegt.
  const ruhig = (min) => umfangAuftrag(kontext({ entlastungAm: () => true, bestaetigt: () => min }), MO, SO);
  assert.match(ruhig(190), /Entlastungswoche — hoechstens 190 Min \(so viel hat er/);
  assert.match(ruhig(140), /Entlastungswoche — \d+–\d+ Min/);
});

test("Der Coach liest beide Zahlen, seine und die gerechnete, und darf beide nennen", () => {
  const zeilen = ganz(locker(DI, 100), locker(DO, 100), locker(SA, 120));
  const [w] = wochenZahlen({ heute: MO, k: kontext({ bestaetigt: (m) => (m === MO ? 320 : null) }), zeilen, sicht: zeilen, einheiten: [] });
  assert.match(w.text, /320 Min, höchstens 320 Min/);
  assert.match(w.text, /so viel hat er nach der Rückfrage bestätigt, gerechnet wären es höchstens 230 Min; von sich aus kürzt diese Woche niemand/);
  assert.deepEqual(w.grenzen.slice(0, 2), [320, 230]);
  const [ohne] = wochenZahlen({ heute: MO, k: kontext(), zeilen, sicht: zeilen, einheiten: [] });
  assert.deepEqual(ohne.grenzen, [230]);
  // Auch die Entlastungswoche nennt dieselbe Grenze wie die Pruefung.
  const [ruhig] = wochenZahlen({ heute: MO, k: kontext({ entlastungAm: () => true, bestaetigt: () => 320 }), zeilen, sicht: zeilen, einheiten: [] });
  assert.equal(ruhig.grenzen[0], 320);
});

test("Eine Sportart mit eigener Grenze bleibt ebenso, und mehr davon fragt wieder", () => {
  const einheiten = [1, 2, 3, 4].flatMap((w) => [0, 3].map((t) => ({ ...lauf(shiftIsoDate(MO, -7 * w + t), 60), type: "running" })));
  const plan = ganz(lauf(DI, 100), lauf(FR, 120));
  const last = (w) => lastJeSportart({ einheiten, vergangen: [], heute: MO, hauptsport: "laufsport", bestaetigteWoche: (m) => (w && m === MO ? w : null) });
  assert.ok(kuerzeAufGrenze(plan, last(null), MO).gekuerzt.length > 0, "ohne sein Ja wird gekuerzt");
  const seine = last(zugesagt({ jeSportart: { Laufen: 220 }, zeilen: plan }));
  assert.deepEqual(kuerzeAufGrenze(plan, seine, MO).gekuerzt, []);
  const [mehr] = sportLastVerstoesse(ganz(lauf(DI, 100), lauf(FR, 120), lauf(SO, 40)), seine, MO);
  assert.equal(mehr.grenze, 220);
  assert.match(mehr.text, /so viel hat er nach der Rueckfrage bestaetigt, deswegen wird nichts kuerzer/);
  // Nahm er selbst etwas heraus, darf es ohne neue Frage zurueck, bis zu dem, wozu er Ja sagte.
  const kuerzer = last(zugesagt({ jeSportart: { Laufen: 220 }, zeilen: ganz(lauf(DI, 100)) }));
  assert.deepEqual(sportLastVerstoesse(plan, kuerzer, MO), []);
  // Er sagte Ja zur ganzen Woche: das Laufen darin ist mitgemeint.
  assert.deepEqual(kuerzeAufGrenze(plan, last(zugesagt({ zeilen: plan })), MO).gekuerzt, []);
});

test("Im Aufbau nach einer Krankheit hebt auch sein Ja die Stufe nicht auf", () => {
  const aktivitaeten = [1, 2, 3, 4, 5].flatMap((w) => [0, 3].map((t) => ({ id: `a${w}${t}`, date: shiftIsoDate(MO, -7 * w + t), title: "Rad", type: "cycling", source: "Garmin", durationMin: 120, startedAt: `${shiftIsoDate(MO, -7 * w + t)} 07:00:00` })));
  const plan = ganz(locker(DI, 100), locker(DO, 100), locker(SA, 120));
  const baue = (rueckkehr) =>
    umfangKontextAus(baueWochenKontext({
      profile: { sport: "radsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null },
      races: [],
      heute: MO,
      aktivitaeten,
      vergangen: [],
      krankheit: { rueckkehr, sperre: null, tage: [] },
      terminTage: [],
      rennserien: [],
      bestaetigteWochen: [zugesagt({ zeilen: plan })],
    }).kontext);
  assert.equal(baue([]).bestaetigt(MO), 320);
  assert.equal(baue([]).bestaetigt(shiftIsoDate(MO, 7)), null);
  assert.equal(grenzeFuer(MO, baue([])).grund, "bestaetigt");
  const krank = baue([{ von: shiftIsoDate(MO, -7), ab: MO, stufe2: shiftIsoDate(MO, 7), ende: shiftIsoDate(MO, 14), anteile: [0.6, 0.9], davor: 0 }]);
  assert.equal(krank.bestaetigt(MO), null);
  assert.equal(grenzeFuer(MO, krank).grund, "krankheit");
});

test("Der Coach verspricht keine Kuerzung, die in dieser Woche nicht kommt", () => {
  const weil = "er hat ihren Umfang nach deiner Rueckfrage so bestaetigt";
  const stand = massnahmeStand(null, MO, true, weil);
  assert.match(stand, /^STAND DER MASSNAHME: noch nicht ausgefuehrt, und in dieser Woche nimmt die Lastpruefung auch nichts von sich aus heraus, denn er hat/);
  assert.match(stand, /kuerzer wird nur etwas, wenn er Ja sagt\. Sag nicht, es laufe automatisch/);
  assert.match(massnahmeStand(null, MO, true), /Der Code macht es bei der naechsten Lastpruefung/);
  assert.equal(massnahmeStand(null, MO, false, weil), "", "ist nichts faellig, steht nichts da");
  const laeuft = { am: MO, bis: SO, grund: "Deine Load Ratio liegt bei 1.7.", was: "kuerzer ist etwas", geaendert: true };
  assert.match(massnahmeStand(laeuft, DI, true, weil), /einmal ausgefuehrt, gilt bis/, "was schon geschah, geht vor");
});

// ── GEGEN DIE DATENBANK ─────────────────────────────────────────────────────

const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, coachMessages, planAenderungen, plannedWorkouts, users } = await import("../db/schema.ts");
const { inArray } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { ladeBestaetigteWochen } = await import("../lib/planProtokoll.ts");
const { laufLastpruefung } = await import("../lib/lastpruefungAblauf.ts");
const { netzFuerNeuaufbau } = await import("../lib/wochenvertragNetz.ts");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { todayIsoZurich } = await import("../lib/time.ts");

const konten = [];
after(async () => {
  if (LOKAL && konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

async function konto(plan, { sport = "radsport", type = "cycling", jeWoche = SCHNITT, vor = MO, mehr = [], ...profil } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `bestaetigt-${id}@test.invalid`, name: "Bestaetigt", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level: "amateur", weeklyGoalHours: 9, birthYear: 1995, coachIntroCompleted: true, planPhaseLabel: "Aufbau", ...profil });
  const davor = [1, 2, 3, 4, 5].flatMap((w) => [[1, 0.3], [3, 0.3], [5, 0.4]].map(([t, teil]) => ({ date: shiftIsoDate(vor, -7 * w + t), durationMin: Math.round(jeWoche * teil) })));
  await db.insert(activities).values([...davor, ...mehr].map((e, i) => ({ userId: id, title: "Einheit", type, source: "Garmin", distanceKm: 20, externalId: `${id}-${i}`, startedAt: `${e.date} 07:00:00`, ...e })));
  for (const { date, pinned, ...z } of plan) await repo.setPlannedWorkout(id, date, { day: weekdayShortZurich(date), vereinbart: pinned === true, note: "Test", ...z });
  return id;
}
const sagtJa = (id, minuten, { stufe = 2, quelle = "athlet", datum = DI, text } = {}) =>
  db.insert(planAenderungen).values({ userId: id, quelle, stufe, grund: "Im Chat: «ja»", art: "geaendert", datum, slot: "ganztags", konflikt: text ?? `Woche ab 03.03.: ${minuten} Min geplant — hoechstens 230 Min (erfunden).`, gemeldetAm: new Date() });
const URTEIL = { level: "reduzieren", nfor: false, grund: "Deine Load Ratio liegt bei 1.62 (über 1.5 ist zu viel).", signals: [], activeCount: 2, action: "", hasData: true, nacht: "fertig" };
const RUHIG = { ...URTEIL, level: "ok", grund: null };
const pruefe = async (id, urteil = URTEIL) => (await laufLastpruefung(id, { heute: MO, profil: await repo.getAthleteProfile(id), urteil, darf: async () => true, stunde: 12 })).join("\n");
const dauern = async (id) => (await repo.getPlannedWorkouts(id)).filter((z) => z.date >= MO).sort((a, b) => a.date.localeCompare(b.date)).map((z) => z.durationMin ?? 0);
const WOCHE = ganz(locker(DI, 80), locker(MI, 80), locker(FR, 80), locker(SA, 100, { title: "Lange Radfahrt" }));

test("Geladen wird nur, was er selbst wollte, mit dem, was noch im Plan steht", mitDb, async () => {
  const id = await konto([...WOCHE, locker(shiftIsoDate(MO, 8), 60)]);
  assert.deepEqual(await ladeBestaetigteWochen(id, MO), []);
  await sagtJa(id, 500, { quelle: "planer", stufe: 5 });
  assert.deepEqual(await ladeBestaetigteWochen(id, MO), [], "ein Rest im Neuaufbau ist keine Zusage");
  await sagtJa(id, 340);
  // Eine Zeile des Standardplans ist nichts, was er wollte; auch keine Pruefung zaehlt sie.
  await db.insert(plannedWorkouts).values({ userId: id, date: FR, day: "Fr", slot: "abend", title: "Lockerer Lauf", detail: "Locker.", sessionTyp: "z1z2", durationMin: 45, herkunft: "standard" });
  const [w, ...rest] = await ladeBestaetigteWochen(id, MI);
  assert.deepEqual(rest, []);
  assert.deepEqual([w.montag, w.minuten], [MO, 340]);
  assert.deepEqual(w.zeilen.map((z) => z.date).sort(), [MI, DO, FR, SA, SO], "ab heute und nur in dieser Woche");
  assert.deepEqual(await ladeBestaetigteWochen(id, shiftIsoDate(MO, 7)), [], "in der Woche danach ist es vorbei");
});

test("Die Lastpruefung kuerzt eine bestaetigte Woche nicht: der Coach nennt die Zahl und fragt", mitDb, async () => {
  const ohne = await konto(WOCHE);
  assert.match(await pruefe(ohne), /gekuerzt — Lastpruefung/);
  assert.ok((await dauern(ohne)).reduce((a, b) => a + b, 0) < 340);

  const id = await konto(WOCHE);
  await sagtJa(id, 340);
  assert.match(await pruefe(id), /ausgesetzt, der Coach fragt: er hat den Umfang dieser Woche nach deiner Rueckfrage so bestaetigt/);
  assert.deepEqual(await dauern(id), [0, 80, 80, 0, 80, 100, 0]);
  const m = (await repo.getAthleteProfile(id)).lastMassnahme;
  assert.equal(m.geaendert, false);
  assert.match(m.was, /Nenn ihm die Zahl und frag ihn einmal, ob er trotzdem kuerzen will/);
});

test("Auch die Grenze einer Sportart laesst seine Woche, wie er sie will", mitDb, async () => {
  const LAUF = ganz(lauf(DI, 60), lauf(MI, 60), lauf(FR, 60), lauf(SA, 80, { title: "Langer Lauf" }));
  const o = { sport: "laufsport", type: "running", jeWoche: 150 };
  const ohne = await konto(LAUF, o);
  assert.match(await pruefe(ohne, RUHIG), /Grenze je Sportart/);
  const id = await konto(LAUF, o);
  await sagtJa(id, 260);
  assert.equal(await pruefe(id, RUHIG), "");
  assert.deepEqual(await dauern(id), [0, 60, 60, 0, 60, 80, 0]);
});

test("Ein Neuaufbau waehrend einer Massnahme nimmt seiner Woche nichts weg", mitDb, async () => {
  const massnahme = { am: shiftIsoDate(MO, -1), bis: SA, grund: "Deine Load Ratio liegt bei 1.62.", was: "nichts geaendert", geaendert: false };
  const neu = WOCHE.map((z) => ({ ...z, day: weekdayShortZurich(z.date), slot: "ganztags", watchEligible: false }));
  const ohne = await konto(WOCHE, { lastMassnahme: massnahme });
  assert.ok((await netzFuerNeuaufbau(ohne, neu, MO, [])).gekuerzt.length > 0);
  const id = await konto(WOCHE, { lastMassnahme: massnahme });
  await sagtJa(id, 340);
  const mit = await netzFuerNeuaufbau(id, neu, MO, []);
  assert.deepEqual(mit.gekuerzt, []);
  // Eine fehlende Krafteinheit ergaenzt das Netz weiterhin; seine Fahrten bleiben, wie sie sind.
  assert.deepEqual(mit.zeilen.filter((z) => /Radfahrt/.test(z.title)).map((z) => z.durationMin), [80, 80, 80, 100]);
});

test("Ganz durch: gefragt, Ja gesagt — die naechste Aenderung verlangt nichts zurueck, noch mehr fragt wieder", mitDb, async () => {
  const montag = shiftIsoDate(wochenMontag(todayIsoZurich()), 7);
  const am = (n) => shiftIsoDate(montag, n);
  const ruhe = (date) => ({ date, title: "Ruhetag", detail: "Frei.", sessionTyp: "ruhe", durationMin: 0 });
  const id = await konto([ruhe(am(0)), locker(am(1), 80), ruhe(am(2)), locker(am(3), 80), ruhe(am(4)), locker(am(5), 80), ruhe(am(6))], { vor: wochenMontag(todayIsoZurich()) });
  const ruft = (op, text) => executePlanEditTool(id, { operations: [op] }, text);
  const op = { action: "edit", date: am(5), durationMin: 200, detail: "200 Min locker." };
  const nein = await ruft(op, "Mach die Ausfahrt am Samstag 200 Minuten lang");
  const grenze = Number(/höchstens (\d+) Min/.exec(nein)?.[1]);
  assert.ok(grenze > 0 && grenze < 360, nein);
  const minutenHer = (n) => new Date(Date.now() - n * 60_000);
  await db.insert(coachMessages).values([
    { userId: id, role: "assistant", content: `Mit der langen Ausfahrt sind es nächste Woche 360 Min, vorgesehen sind höchstens ${grenze}. Willst du sie trotzdem so?`, createdAt: minutenHer(2) },
    { userId: id, role: "user", content: "ja", createdAt: minutenHer(1) },
  ]);
  assert.match(await ruft(op, "ja"), /^Direkt im Trainingsplan geändert/);
  const [w] = await ladeBestaetigteWochen(id, todayIsoZurich());
  assert.deepEqual([w.montag, w.minuten], [montag, 360]);

  // Nur der Text einer anderen Einheit: die Woche ist so voll wie vorher, und er wollte sie so.
  const text = await ruft({ action: "edit", date: am(1), detail: "80 Min locker auf Nebenstrassen." }, "Schreib beim Dienstag Nebenstrassen dazu");
  assert.match(text, /^Direkt im Trainingsplan geändert/);
  assert.doesNotMatch(text, /ACHTUNG, der Wochenumfang|Kuerze /);
  // Noch einmal mehr ist eine neue Frage, und die Grenze ist jetzt seine Woche.
  const mehr = await ruft({ action: "edit", date: am(3), durationMin: 120, detail: "120 Min locker." }, "Mach den Donnerstag 120 Minuten lang");
  assert.match(mehr, /^Nichts geändert/);
  assert.match(mehr, /400 Min, höchstens 360 Min/);
  // Kuerzer und wieder zurueck geht ohne Frage.
  assert.match(await ruft({ action: "edit", date: am(3), durationMin: 60, detail: "60 Min locker." }, "Mach den Donnerstag 60 Minuten"), /^Direkt im Trainingsplan geändert/);
  assert.match(await ruft({ action: "edit", date: am(3), durationMin: 80, detail: "80 Min locker." }, "Doch wieder 80 Minuten"), /^Direkt im Trainingsplan geändert/);
});

test("Wer den Plan prueft oder eine Nachricht schreibt, laedt die bestaetigten Wochen mit", () => {
  const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  for (const p of ["lib/plan.ts", "lib/wochenvertragNetz.ts", "app/plan/page.tsx", "lib/chatbot.ts", "app/api/coach/route.ts", "lib/briefing.ts", "lib/engines/state.ts", "lib/meal.ts", "lib/nutrition.ts", "lib/nutritionStore.ts"]) {
    assert.match(lies(p), /ladeBestaetigteWochen\(/, p);
  }
  // Eine leere Liste steht nur dort, wo niemand den Umfang prueft.
  const leer = ["lib/plan.ts", "lib/wochenvertragNetz.ts", "lib/planAenderungNetz.ts", "app/plan/page.tsx", "lib/coach.ts"].map((p) => [p, (lies(p).match(/bestaetigteWochen: \[\]/g) ?? []).length]);
  assert.deepEqual(leer, [["lib/plan.ts", 0], ["lib/wochenvertragNetz.ts", 1], ["lib/planAenderungNetz.ts", 0], ["app/plan/page.tsx", 0], ["lib/coach.ts", 2]]);
});
