// Krankheitszeichen aus dem Chat erreichen die Sperre (R-07).
//
// Der Fall (Fynn, 26.09.2026): "Husten, Brustbeschwerden, Pausen wegen
// Luftnot" im Chat. Der Coach schrieb "nicht trainieren, bis du symptomfrei
// bist" — und trug 20 Minuten spaeter auf Wunsch Rad fuer den naechsten Tag
// ein, zwei Tage spaeter einen 75-Min-Longrun. Die Sperre (lib/gating.ts,
// lib/krankheit.ts) sah nur Apples Symptom-Protokoll, nicht den Chat; der
// Morgengruss deutete den Infekt als "Belastungsnachhall" (23.09.).
//
// Jetzt traegt log_health_metric die Symptome in dasselbe Tagesdetail ein,
// healthMerge vereinigt sie mit Apples Detail, und alles Weitere (Kontext,
// Gate, Morgengruss, Planung) rechnet wie bisher. Geprueft gegen die lokale
// Datenbank, ueber die echten Funktionen.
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
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics, plannedWorkouts } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { executeHealthLogTool, symptomeAusEingabe } = await import("../lib/healthLogTool.ts");
const { tagesDetailAus } = await import("../lib/healthMerge.ts");
const { getHealthMetrics, getAthleteProfile } = await import("../lib/repo.ts");
const { krankheitAus } = await import("../lib/krankheit.ts");
const { executePlanEditTool } = await import("../lib/planEditTool.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const MORGEN = shiftIsoDate(HEUTE, 1);
const UEBERMORGEN = shiftIsoDate(HEUTE, 2);
const FREI_AB = shiftIsoDate(HEUTE, 3);

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `krank-chat-${id}@test.invalid`, name: "Krank Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
const manuelleZeile = async (id, datum) =>
  (await db.select().from(healthMetrics).where(and(eq(healthMetrics.userId, id), eq(healthMetrics.source, "Manuell"), eq(healthMetrics.date, datum))))[0];

test("symptomeAusEingabe: Liste, Namen, Einzelobjekt, JSON-Text, Umlaute — Unbekanntes kommt zurueck", () => {
  assert.deepEqual(symptomeAusEingabe([{ name: "Husten", stufe: 2 }, { name: "Atemnot" }]).gueltig, { Husten: 2, Atemnot: 1 });
  assert.deepEqual(symptomeAusEingabe(["Husten", "Fieber"]).gueltig, { Husten: 1, Fieber: 1 });
  assert.deepEqual(symptomeAusEingabe({ name: "Erbrechen", stufe: 3 }).gueltig, { Erbrechen: 3 });
  assert.deepEqual(symptomeAusEingabe(JSON.stringify([{ name: "Husten", stufe: 4 }])).gueltig, { Husten: 4 });
  assert.deepEqual(symptomeAusEingabe("Halsschmerzen").gueltig, { Halsschmerzen: 1 }, "ein einzelner Name als Text");
  assert.deepEqual(symptomeAusEingabe([{ name: "Schüttelfrost" }, { name: "husten" }]).gueltig, { Schuettelfrost: 1, Husten: 1 }, "Umlaute und Kleinschreibung");
  assert.deepEqual(symptomeAusEingabe([{ name: "Husten", stufe: 9 }]).gueltig, { Husten: 1 }, "eine Stufe ausserhalb 1-4 heisst 'vorhanden'");
  const r = symptomeAusEingabe([{ name: "Bauchweh" }, { name: "Husten" }]);
  assert.deepEqual(r.gueltig, { Husten: 1 });
  assert.deepEqual(r.unbekannt, ["Bauchweh"]);
  assert.deepEqual(symptomeAusEingabe(undefined), { gueltig: {}, unbekannt: [] });
});

test("tagesDetailAus: das Geraet ist die Grundlage, Symptome werden vereinigt, eine Quelle bleibt wie sie war", () => {
  const apple = { source: "Apple Health", date: HEUTE, tagesDetail: { koerpertempC: 36.8, ereignisse: ["Hoher Puls in Ruhe 03:10"], symptome: { Kopfschmerzen: 2, Husten: 3 } } };
  const chat = { source: "Manuell", date: HEUTE, tagesDetail: { symptome: { Husten: 1, Atemnot: 2 } } };
  const { zeile, detail } = tagesDetailAus([chat, apple]);
  assert.equal(zeile.source, "Apple Health", "die Herkunft bleibt das Geraet");
  assert.equal(detail.koerpertempC, 36.8);
  assert.deepEqual(detail.ereignisse, ["Hoher Puls in Ruhe 03:10"]);
  assert.deepEqual(detail.symptome, { Kopfschmerzen: 2, Husten: 3, Atemnot: 2 }, "je Name die hoechste Stufe");

  const nurApple = tagesDetailAus([apple]);
  assert.equal(nurApple.detail, apple.tagesDetail, "mit einer Quelle dasselbe Objekt");
  const nurChat = tagesDetailAus([chat]);
  assert.equal(nurChat.detail, chat.tagesDetail);
  assert.deepEqual(tagesDetailAus([{ source: "Garmin", date: HEUTE, tagesDetail: null }]), { zeile: undefined, detail: null });
});

test("Chat-Symptom unterhalb des Halses: eingetragen, die Sperre greift, die Rueckmeldung nennt Freigabe und Arzt", async () => {
  const id = await konto();
  const antwort = await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten", stufe: 2 }, { name: "Atemnot" }] });
  assert.match(antwort, /Husten \(leicht\)/, antwort);
  assert.match(antwort, /Atemnot \(vorhanden\)/, antwort);
  assert.match(antwort, /unterhalb des Halses/, antwort);
  assert.ok(antwort.includes(`fruehestens am ${FREI_AB}`), antwort);
  assert.match(antwort, /aerztlichen Abklaerung/, "Atemnot verlangt den Rat zum Arzt");

  const zeile = await manuelleZeile(id, HEUTE);
  assert.deepEqual(zeile.tagesDetail, { symptome: { Husten: 2, Atemnot: 1 } });
  const lage = krankheitAus(await getHealthMetrics(id, 14), HEUTE);
  assert.equal(lage.lage, "unterhalb");
  assert.equal(lage.freiAb, FREI_AB);
});

test("Ein zweites Symptom am selben Tag ergaenzt das erste; eine kleinere Stufe senkt nichts", async () => {
  const id = await konto();
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten", stufe: 2 }] });
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Fieber" }] });
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten", stufe: 1 }] });
  assert.deepEqual((await manuelleZeile(id, HEUTE)).tagesDetail, { symptome: { Husten: 2, Fieber: 1 } });
  // Ein spaeterer Eintrag ohne Symptome (Schlaf) laesst sie stehen.
  await executeHealthLogTool(id, { action: "add", sleepHours: 6 });
  assert.deepEqual((await manuelleZeile(id, HEUTE)).tagesDetail, { symptome: { Husten: 2, Fieber: 1 } });
});

test("Apples Tagesdetail bleibt, das Chat-Symptom kommt dazu — und beides zaehlt fuer die Sperre", async () => {
  const id = await konto();
  await db.insert(healthMetrics).values({
    userId: id,
    date: HEUTE,
    source: "Apple Health",
    tagesDetail: { koerpertempC: 36.8, ereignisse: ["Hoher Puls in Ruhe 03:10"], symptome: { Kopfschmerzen: 2 } },
  });
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten" }] });
  const [tag] = (await getHealthMetrics(id, 14)).filter((t) => t.date === HEUTE);
  assert.equal(tag.tagesDetail.koerpertempC, 36.8, "Apples Temperatur ist noch da");
  assert.deepEqual(tag.tagesDetail.ereignisse, ["Hoher Puls in Ruhe 03:10"]);
  assert.deepEqual(tag.tagesDetail.symptome, { Kopfschmerzen: 2, Husten: 1 });
  assert.equal(krankheitAus(await getHealthMetrics(id, 14), HEUTE).lage, "unterhalb", "Husten aus dem Chat schlaegt Apples Kopfweh");
});

test("Ein unbekanntes Symptom wird nicht eingetragen, die Rueckmeldung nennt die moeglichen", async () => {
  const id = await konto();
  const antwort = await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Bauchweh" }] });
  assert.match(antwort, /kenne ich nicht/, antwort);
  assert.match(antwort, /Husten/, "die Liste der moeglichen Namen");
  assert.equal(await manuelleZeile(id, HEUTE), undefined);
});

test("Kontext: nach dem Eintrag steht der Block Krankheitszeichen drin", async () => {
  const id = await konto();
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Husten", stufe: 3 }] });
  const text = await buildAthleteContext({
    profile: await getAthleteProfile(id),
    memory: [],
    activities: [],
    healthDays: await getHealthMetrics(id, 14),
    zyklusTage: [],
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
  assert.ok(text.includes("## Krankheitszeichen"), "der Block fehlt");
  assert.match(text, /Husten \(mittel/);
  assert.match(text, /Trainingsstopp/);
});

// Seit dem 23.12.2026 eine Sperre statt einer Warnung: Sicherheit steht in der Rangfolge zuoberst (lib/planAenderung.ts).
test("Plan-Werkzeug: an einem Sperrtag speichert es kein Training, den Ruhetag schon", async () => {
  const gesund = await konto();
  const ohne = await executePlanEditTool(gesund, {
    operations: [{ action: "set", date: MORGEN, title: "Lockerer Lauf", detail: "40 Min locker", durationMin: 40, sessionTyp: "z1z2" }],
  });
  assert.doesNotMatch(ohne, /Krankheitszeichen|Erkaeltungszeichen/, ohne);

  const krank = await konto();
  await executeHealthLogTool(krank, { action: "add", symptome: [{ name: "Husten", stufe: 2 }] });
  const lauf = await executePlanEditTool(krank, {
    operations: [{ action: "set", date: MORGEN, title: "Lockerer Lauf", detail: "40 Min locker", durationMin: 40, sessionTyp: "z1z2" }],
  });
  assert.match(lauf, /^Nichts geändert/, lauf);
  assert.match(lauf, /«Lockerer Lauf»: er ist krank gemeldet, kein Training vor dem/, lauf);
  assert.equal((await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, krank))).length, 0, "nichts gespeichert");
  const ruhe = await executePlanEditTool(krank, {
    operations: [{ action: "set", date: UEBERMORGEN, title: "Ruhetag", detail: "Erholen.", durationMin: 0, sessionTyp: "ruhe" }],
  });
  assert.match(ruhe, /^Direkt im Trainingsplan geändert/, "ein Ruhetag ist genau das Richtige");
});

test("Plan-Werkzeug: oberhalb des Halses sperrt es nur harte Einheiten", async () => {
  const id = await konto();
  await executeHealthLogTool(id, { action: "add", symptome: [{ name: "Halsschmerzen" }] });
  const hart = await executePlanEditTool(id, {
    // arbeitMin: seit dem 11.11.2026 Pflicht fuer eine harte Einheit (6x3 Min = 18).
    operations: [{ action: "set", date: MORGEN, title: "Intervalle 6x3 Min", detail: "6x3 Min hart", durationMin: 50, arbeitMin: 18, sessionTyp: "hit" }],
  });
  assert.match(hart, /^Nichts geändert/, hart);
  assert.match(hart, /keine Intensität/, hart);
  const locker = await executePlanEditTool(id, {
    operations: [{ action: "set", date: MORGEN, title: "Lockerer Lauf", detail: "40 Min locker", durationMin: 40, sessionTyp: "z1z2" }],
  });
  assert.match(locker, /^Direkt im Trainingsplan geändert/, locker);
});
