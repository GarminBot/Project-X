// Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts, Fynns Delta vom 14.11.2026,
// Steuergroessen): wie lange HRV und Ruhepuls nach einem harten Tag ausserhalb des eigenen Bandes
// bleiben. Langsam heisst dieselben Grenzen wie ab 45 (2 harte Tage, 72 h), nur wo die Grenzen der
// Masters gelten. Die Zahlen hier sind erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const {
  erholungsFaelle,
  erholungAus,
  harteTageAus,
  erholungWirksam,
  erholtLangsam,
  erholungZeile,
  erholungSetztGrenzen,
  MIN_FAELLE,
  GUELTIG_TAGE,
} = await import("../lib/erholungsfaehigkeit.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { intensitaetsverteilung } = await import("../lib/intensitaet.ts");
const { HARTE_TAGE_ABSTAND_TAGE, HARTE_TAGE_MAX } = await import("../lib/masters.ts");
const { ABSTAND_TAGE } = await import("../lib/harteTage.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const HEUTE = "2026-11-17";
const START = plus(HEUTE, -119);

/**
 * 120 Messtage: HRV im Wechsel 55/65, Ruhepuls 49/51. An den harten Tagen (alle `abstand` Tage ab
 * Tag 35) bleibt der Morgenwert `nachlauf(i)` Tage lang tief (HRV 40, Ruhepuls 56).
 */
function reihe(nachlauf, { morgenHrv, abstand = 7, tiefHrv = 40 } = {}) {
  const tage = [];
  const harte = [];
  const tief = new Set();
  const morgen = new Map();
  let fall = 0;
  for (let i = 35; i < 115; i += abstand) {
    const d = plus(START, i);
    harte.push(d);
    const n = nachlauf(fall++);
    for (let k = 1; k <= n; k++) tief.add(plus(d, k));
    if (morgenHrv != null) morgen.set(plus(d, 1), morgenHrv);
  }
  for (let i = 0; i < 120; i++) {
    const d = plus(START, i);
    const hrv = tief.has(d) ? tiefHrv : (morgen.get(d) ?? (i % 2 ? 55 : 65));
    tage.push({ date: d, hrv, ruhepuls: tief.has(d) ? 56 : i % 2 ? 49 : 51 });
  }
  return { tage, harteTage: harte, heute: HEUTE };
}

test("Die Faelle: je harter Tag, wie lange HRV und Ruhepuls ausserhalb des eigenen Bandes bleiben", () => {
  const f = erholungsFaelle(reihe(() => 2));
  assert.ok(f.length >= MIN_FAELLE, `${f.length} Faelle`);
  assert.deepEqual([...new Set(f.map((x) => x.tageBisZurueck))], [2]);
  assert.ok(f.every((x) => x.hrvAbfallProzent > 10), "am Morgen danach deutlich tiefer");
  assert.deepEqual([...new Set(erholungsFaelle(reihe(() => 0)).map((x) => x.tageBisZurueck))], [0]);
  // Hoechstens drei Morgen.
  assert.deepEqual([...new Set(erholungsFaelle(reihe(() => 5, { abstand: 14 })).map((x) => x.tageBisZurueck))], [3]);
});

test("Die Morgen direkt nach einem harten Tag gehoeren nicht zur Basis", () => {
  // Alle drei Tage hart, am Morgen danach eine maessig tiefe HRV. In der Basis drueckten diese
  // Morgen das Band so weit hinunter, dass die Reaktion darin verschwaende.
  const f = erholungsFaelle(reihe(() => 1, { abstand: 3, tiefHrv: 52 }));
  assert.ok(f.length >= MIN_FAELLE, `${f.length} Faelle`);
  assert.ok(f.every((x) => x.tageBisZurueck >= 1), JSON.stringify(f.map((x) => x.tageBisZurueck)));
});

test("Nach dem naechsten harten Tag wird nicht weitergezaehlt, und der Ruhepuls zaehlt nur ohne HRV", () => {
  const r = reihe(() => 3, { abstand: 14 });
  // Ein zweiter harter Tag zwei Tage nach jedem: gezaehlt werden nur die Morgen davor.
  const dicht = { ...r, harteTage: r.harteTage.flatMap((d) => [d, plus(d, 2)]) };
  const erste = erholungsFaelle(dicht).filter((x) => r.harteTage.includes(x.datum));
  assert.ok(erste.length > 0);
  assert.deepEqual([...new Set(erste.map((x) => x.tageBisZurueck))], [2], "der Morgen nach dem zweiten harten Tag gehoert ihm");
  // Ohne HRV zaehlt der Ruhepuls, nur gegen dieselbe Messmethode.
  const ohneHrv = { ...r, tage: r.tage.map((t) => ({ ...t, hrv: null, ruhepulsMethode: "geraet" })) };
  assert.deepEqual([...new Set(erholungsFaelle(ohneHrv).map((x) => x.tageBisZurueck))], [3]);
  const andereMethode = { ...ohneHrv, tage: ohneHrv.tage.map((t) => (t.ruhepuls === 56 ? { ...t, ruhepulsMethode: "manuell" } : t)) };
  assert.equal(erholungsFaelle(andereMethode).length, 0, "die tiefen Morgen haben keine Basis derselben Methode");
  // Mit HRV entscheidet die HRV, auch wenn der Ruhepuls hoch ist.
  const nurPuls = { ...r, tage: r.tage.map((t) => (t.hrv === 40 ? { ...t, hrv: 60 } : t)) };
  assert.deepEqual([...new Set(erholungsFaelle(nurPuls).map((x) => x.tageBisZurueck))], [0]);
});

test("Kein Fall ohne Basis, ohne Morgenwert oder vor einem weiteren harten Tag", () => {
  const r = reihe(() => 1);
  // Ohne Basis: die Messung beginnt erst drei Tage vor dem harten Tag.
  const ohneBasis = { ...r, tage: r.tage.filter((t) => t.date >= plus(r.harteTage[0], -3) && t.date <= plus(r.harteTage[0], 3)), harteTage: [r.harteTage[0]] };
  assert.equal(erholungsFaelle(ohneBasis).length, 0);
  // Ohne Morgenwert am Tag danach.
  const d = r.harteTage[2];
  const ohneMorgen = { ...r, tage: r.tage.filter((t) => t.date !== plus(d, 1)) };
  assert.ok(!erholungsFaelle(ohneMorgen).some((x) => x.datum === d));
  // Zwei harte Tage in Folge: die Erholung laesst sich dem ersten nicht zuordnen.
  const folge = { ...r, harteTage: [...r.harteTage, plus(d, 1)].sort() };
  const faelle = erholungsFaelle(folge);
  assert.ok(!faelle.some((x) => x.datum === d), "der erste zaehlt nicht");
  assert.ok(faelle.some((x) => x.datum === plus(d, 1)), "der zweite schon");
  // Der harte Tag von gestern: der Morgen danach ist heute, mehr nicht.
  const gestern = { ...r, harteTage: [plus(HEUTE, -1)] };
  assert.equal(erholungsFaelle(gestern).length, 1);
  assert.equal(erholungsFaelle({ ...r, harteTage: [HEUTE] }).length, 0, "heute ist der Morgen danach noch nicht da");
});

test("Die Stufe: erst ab sechs Faellen, langsam ab einem Median von 2 Tagen, schnell bei 0 Tagen", () => {
  // Fest fuenf harte Tage, nicht aus der Konstante gerechnet: sonst wanderte der Test mit ihr.
  assert.equal(erholungsFaelle({ ...reihe(() => 2), harteTage: reihe(() => 2).harteTage.slice(0, 5) }).length, 5);
  assert.equal(erholungAus({ ...reihe(() => 2), harteTage: reihe(() => 2).harteTage.slice(0, 5) }), null, "fuenf Faelle sind zu wenige");
  assert.equal(erholungAus({ ...reihe(() => 2), harteTage: reihe(() => 2).harteTage.slice(0, 6) })?.stufe, "niedrig", "ab sechs");
  const langsam = erholungAus(reihe(() => 2));
  assert.equal(langsam.stufe, "niedrig");
  assert.equal(langsam.tageBisZurueck, 2);
  assert.equal(langsam.am, HEUTE);
  assert.equal(erholungAus(reihe(() => 1)).stufe, "normal");
  assert.equal(erholungAus(reihe(() => 0, { morgenHrv: 59.5 })).stufe, "hoch");
  // Am Morgen danach im Band, aber die HRV mehr als 3 % unter der Basis: nicht schnell.
  const knapp = erholungAus(reihe(() => 0, { morgenHrv: 57 }));
  assert.equal(knapp.tageBisZurueck, 0);
  assert.ok(knapp.hrvAbfallProzent > 3, `${knapp.hrvAbfallProzent} %`);
  assert.equal(knapp.stufe, "normal");
});

test("Wer langsam war, bleibt es bis zu einem Median von hoechstens 1 Tag", () => {
  // Abwechselnd 1 und 2 Tage: Median 1.5.
  const r = reihe((i) => (i % 2 ? 2 : 1));
  const mitte = erholungAus(r);
  assert.equal(mitte.tageBisZurueck, 1.5);
  assert.equal(mitte.stufe, "normal", "ohne Vorgeschichte normal");
  assert.equal(erholungAus({ ...r, vorher: { ...mitte, stufe: "niedrig" } }).stufe, "niedrig", "langsam bleibt langsam");
  assert.equal(erholungAus({ ...r, vorher: { ...mitte, stufe: "normal" } }).stufe, "normal");
  assert.equal(erholungAus({ ...reihe(() => 1), vorher: { ...mitte, stufe: "niedrig" } }).stufe, "normal", "bei 1 Tag zurueck");
});

test("Die harten Tage: Garmins Trainingseffekt, geplante harte Einheiten und Wettkaempfe mit Aufzeichnung", () => {
  const harte = harteTageAus({
    aufzeichnungen: [
      { date: "2026-11-02", durationMin: 60, teAnaerob: 2.4, teAerob: 3.1 },
      { date: "2026-11-03", durationMin: 50, teAnaerob: 0.4, teAerob: 4.2 },
      { date: "2026-11-04", durationMin: 45, teAnaerob: 0.3, teAerob: 2.8 },
      { date: "2026-11-05", durationMin: 70, teAnaerob: null, teAerob: null },
      { date: "2026-11-07", durationMin: 15, teAnaerob: null, teAerob: null },
      { date: "2026-11-08", durationMin: 95, teAnaerob: null, teAerob: null },
    ],
    vergangen: [
      { date: "2026-11-04", title: "Lockerer Lauf", sessionTyp: "z1z2", outcome: null },
      { date: "2026-11-05", title: "Schwellenlauf 3x10", sessionTyp: "schwelle", outcome: null },
      { date: "2026-11-06", title: "VO2max 5x3", sessionTyp: "hit", outcome: null },
      { date: "2026-11-07", title: "Intervalle", sessionTyp: "hit", outcome: null },
      { date: "2026-11-08", title: "Schwelle", sessionTyp: "schwelle", outcome: "ausgefallen" },
    ],
    wettkaempfe: ["2026-11-08", "2026-11-09"],
  });
  // 02 anaerob, 03 aerob, 05 geplant und aufgezeichnet, 08 Wettkampf mit Aufzeichnung. Nicht:
  // 04 locker, 06 ohne Aufzeichnung, 07 nur 15 Min, 09 Wettkampf ohne Aufzeichnung.
  assert.deepEqual(harte, ["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-08"]);
});

test("Ein gespeicherter Stand gilt 14 Tage", () => {
  const e = { stufe: "niedrig", faelle: 8, tageBisZurueck: 2, hrvAbfallProzent: 12.5, am: plus(HEUTE, -GUELTIG_TAGE) };
  assert.ok(erholungWirksam(e, HEUTE));
  assert.equal(erholungWirksam({ ...e, am: plus(HEUTE, -GUELTIG_TAGE - 1) }, HEUTE), null);
  assert.equal(erholungWirksam({ ...e, am: plus(HEUTE, 1) }, HEUTE), null, "kein Stand aus der Zukunft");
  assert.equal(erholungWirksam(null, HEUTE), null);
});

test("Grenzen nur, wo die Grenzen der Masters gelten — nicht bei MX und Fussball", () => {
  const e = { stufe: "niedrig", faelle: 8, tageBisZurueck: 2, hrvAbfallProzent: 12.5, am: HEUTE };
  assert.equal(erholtLangsam(e, HEUTE, "laufsport"), true);
  assert.equal(erholtLangsam(e, HEUTE, "radsport"), true);
  assert.equal(erholtLangsam(e, HEUTE, "mx"), false);
  assert.equal(erholtLangsam(e, HEUTE, "fussball"), false);
  assert.equal(erholtLangsam(e, HEUTE, null), false);
  assert.equal(erholtLangsam({ ...e, stufe: "normal" }, HEUTE, "laufsport"), false);
  assert.equal(erholungSetztGrenzen("mx"), false);
});

test("Die Zeile im Athletenblock nennt Faelle, Tage und was folgt", () => {
  const e = { stufe: "niedrig", faelle: 8, tageBisZurueck: 2, hrvAbfallProzent: 12.5, am: HEUTE };
  assert.equal(
    erholungZeile(e, HEUTE, "laufsport"),
    "Erholung nach harten Tagen (gelernt aus 8 Fällen): die HRV liegt danach im Median 2 Morgen unter dem eigenen Band, am Morgen danach im Median 12.5 % unter der Basis. Langsam: höchstens 2 harte Tage je Woche mit 72 h Abstand, wie ab 45.",
  );
  assert.match(erholungZeile(e, HEUTE, "mx"), /Langsam — die festen Termine bleiben die harten Tage/);
  assert.match(erholungZeile({ ...e, stufe: "normal", tageBisZurueck: 1 }, HEUTE, "laufsport"), /im Median 1 Morgen unter dem eigenen Band, .* Im üblichen Rahmen\.$/);
  assert.match(erholungZeile({ ...e, stufe: "hoch", tageBisZurueck: 0, hrvAbfallProzent: null }, HEUTE, "laufsport"), /0 Morgen unter dem eigenen Band\. Schnell — das ändert nichts/);
  assert.equal(erholungZeile({ ...e, am: plus(HEUTE, -30) }, HEUTE, "laufsport"), null, "zu alt");
  assert.equal(erholungZeile(null, HEUTE, "laufsport"), null);
});

test("Im Pruef-Kontext: langsam heisst hoechstens 2 harte Tage und 72 h Abstand", () => {
  const MIT_TEST = { ftpWatts: 280, ftpProtokoll: { protokoll: "rampentest_letzte_minute", wert: 280 } };
  const langsam = { stufe: "niedrig", faelle: 8, tageBisZurueck: 2, hrvAbfallProzent: 12.5, am: "2026-11-23" };
  const k = (o) =>
    baueWochenKontext({
      profile: {
        sport: "laufsport",
        level: "amateur",
        memberSince: new Date("2026-01-05T00:00:00Z"),
        birthYear: 1995,
        weeklyGoalHours: 12,
        trainingSkeleton: null,
        beschwerden: null,
        performanceSettings: MIT_TEST,
        trainingAgeYears: 6,
        ...o,
      },
      races: [],
      heute: "2026-11-23",
      aktivitaeten: [],
      krank: false,
      terminTage: [],
      rennserien: [],
    });
  const ohne = k({});
  assert.equal(ohne.soll("2026-11-23", "2026-11-29").qualitaet.max, 4);
  assert.equal(ohne.kontext.abstand.mindestTage, ABSTAND_TAGE);
  const mit = k({ erholung: langsam });
  assert.equal(mit.soll("2026-11-23", "2026-11-29").qualitaet.max, HARTE_TAGE_MAX);
  assert.equal(mit.kontext.abstand.mindestTage, HARTE_TAGE_ABSTAND_TAGE);
  assert.equal(k({ erholung: { ...langsam, stufe: "normal" } }).kontext.abstand.mindestTage, ABSTAND_TAGE);
  assert.equal(k({ erholung: { ...langsam, am: "2026-10-01" } }).kontext.abstand.mindestTage, ABSTAND_TAGE, "ein alter Stand gilt nicht");
  assert.equal(k({ erholung: langsam, sport: "mx" }).kontext.abstand.mindestTage, k({ sport: "mx" }).kontext.abstand.mindestTage, "MX: keine Grenze aus der Erholung");
});

test("Der Katalog nennt den Grund des Deckels", () => {
  const iv = intensitaetsverteilung(12, "amateur", "laufsport", { hartTageMax: 2, deckelGrund: "Bei langsamer Erholung" });
  assert.match(iv.begruendung, /Bei langsamer Erholung hoechstens 2 harte Tage/);
  assert.match(intensitaetsverteilung(12, "amateur", "laufsport", { hartTageMax: 2 }).begruendung, /Ab 45 hoechstens 2 harte Tage/);
});

test("Verdrahtung: Planlauf, Kontext, Framework, Mehrsport und die Quelle der Gesundheit", () => {
  const route = lies("../app/api/cron/plan-review/route.ts");
  // Nach der Fahrtag-Rueckfrage und vor der Entscheidung ueber den Neuaufbau, in dieser Reihenfolge.
  const stellen = ["pflegeFahrtagFrage(userId, planProfil)", "pflegeErholung(userId, planProfil)", "planRefreshNeed("].map((s) => route.indexOf(s));
  assert.ok(stellen.every((i) => i > 0), JSON.stringify(stellen));
  assert.deepEqual([...stellen].sort((a, b) => a - b), stellen, "Reihenfolge");
  const coach = lies("../lib/coach.ts");
  assert.ok((coach.match(/erholung: profile\.erholung \?\? null/g) ?? []).length >= 2, "beide Wochen-Kontexte im Chat");
  assert.match(coach, /erholungZeile\(profile\.erholung, today, profile\.sport\)/);
  assert.match(coach, /erholungLangsam: erholtLangsam\(profile\.erholung, today, profile\.sport\)/);
  assert.match(coach, /\|\|\s*erholtLangsam\(profile\.erholung, today, profile\.sport\)\s*\? HARTE_TAGE_MAX/, "der Deckel im Mehrsport-Kontingent");
  assert.match(lies("../lib/framework.ts"), /hartTageMax: masters \|\| makro\?\.erholungLangsam \? HARTE_TAGE_MAX/);
  const pflege = lies("../lib/erholungsPflege.ts");
  assert.match(pflege, /getPrimaryHealthSource\(userId\)[\s\S]{0,200}getHealthMetrics\(userId, [^,]+, quelle\)/, "eine Quelle, keine gemischte Reihe");
  assert.match(pflege, /vorher: profile\.erholung/);
  assert.match(pflege, /istAthletin\(profile\.sex\)\) return null/, "Athletinnen: HRV und Ruhepuls allein steuern nichts (RF-01.3)");
});

test("Gegen die Datenbank: die Pflege lernt aus HRV, Trainingseffekt und Plan, einmal am Tag", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users, healthMetrics, activities, plannedWorkouts } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { pflegeErholung } = await import("../lib/erholungsPflege.ts");
  const [u] = await db.insert(users).values({ email: `erholung-${randomUUID()}@test.local`, name: "Eva Test" }).returning();
  try {
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, { sport: "laufsport", level: "amateur" });
    const r = reihe(() => 2);
    await db.insert(healthMetrics).values(r.tage.map((x) => ({ userId: u.id, date: x.date, source: "Garmin", hrv: x.hrv, restingHr: x.ruhepuls })));
    // Eine zweite Quelle mit anderer Skala: sie darf das Band nicht verschieben.
    await db.insert(healthMetrics).values(r.tage.slice(-30).map((x) => ({ userId: u.id, date: x.date, source: "Oura", hrv: x.hrv * 2, restingHr: x.ruhepuls })));
    // Die Haelfte der harten Tage mit Garmins Trainingseffekt, die andere als geplante Schwelle mit Aufzeichnung.
    const garmin = r.harteTage.filter((_, i) => i % 2 === 0);
    const geplant = r.harteTage.filter((_, i) => i % 2 === 1);
    await db.insert(activities).values([
      ...garmin.map((d) => ({ userId: u.id, date: d, title: "Intervalle", type: "Lauf", durationMin: 55, source: "Garmin", garminDetail: { trainingseffektAnaerob: 2.6, trainingseffektAerob: 3.4 } })),
      ...geplant.map((d) => ({ userId: u.id, date: d, title: "Lauf", type: "Lauf", durationMin: 60, source: "Strava" })),
    ]);
    await db.insert(plannedWorkouts).values(geplant.map((d) => ({ userId: u.id, date: d, day: "Mo", title: "Schwellenlauf 3x10 Min", sessionTyp: "schwelle", arbeitMin: 30 })));

    const text = await pflegeErholung(u.id, await getAthleteProfile(u.id), { heute: HEUTE });
    assert.match(text ?? "", /^Erholung gelernt: niedrig \(\d+ Fälle, Median 2 Morgen unter dem Band\)$/);
    const p = await getAthleteProfile(u.id);
    assert.equal(p.erholung?.stufe, "niedrig");
    assert.equal(p.erholung?.am, HEUTE);
    assert.ok(p.erholung.faelle >= MIN_FAELLE);
    assert.equal(await pflegeErholung(u.id, p, { heute: HEUTE }), null, "einmal am Tag");
    // Eine Athletin: nichts gelernt (RF-01.3).
    assert.equal(await pflegeErholung(u.id, { ...p, erholung: null, sex: "female" }, { heute: HEUTE }), null);

    // Ohne genug harte Tage: der alte Stand bleibt stehen, nichts Neues.
    await db.delete(activities).where(eq(activities.userId, u.id));
    await db.delete(plannedWorkouts).where(eq(plannedWorkouts.userId, u.id));
    assert.equal(await pflegeErholung(u.id, p, { heute: plus(HEUTE, 1) }), null);
    assert.equal((await getAthleteProfile(u.id)).erholung?.am, HEUTE);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
