// Das Einstellungs-Werkzeug und das Wochenskelett nach Fynns Abend vom
// 29.10.2026 (lib/settingsTool.ts):
//
//   1. Der Aufruf trug nur den Mittwoch, die Begruendung sagte "Di und Do
//      fliegen aus dem Wochenskelett" — und beide blieben stehen. Jetzt sagt
//      die Rueckmeldung, was unangetastet blieb, und warnt im selben Zug.
//   2. "Ab uebernaechster Woche jeden Mittwoch": ein fester Termin mit `ab`
//      bekommt fuer die Tage davor je einen Ausfall.
//   3. Ein "Ruhetag" des Modells und der feste Termin am selben Tag werden
//      kein Paar "morgens Ruhetag, abends Matchli" (lib/planNormalize.ts).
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

const { normalisiereSkelett, faelltAus } = await import("../lib/skeleton.ts");
const { normalisierePlan } = await import("../lib/planNormalize.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

const FUSSBALL = normalisiereSkelett({
  eintraege: [
    { tag: "Di", rolle: "fix", hinweis: "Fussballtraining 19:30" },
    { tag: "Do", rolle: "fix", hinweis: "Fussballtraining 19:30" },
  ],
  gesetztAm: "2026-09-20T00:00:00.000Z",
  quelle: "chat",
});
const BEGRUENDUNG_2910 =
  "Fynn bestätigt: ab 11.11. kein Di/Do-Fussballtraining mehr, nur noch freiwilliges Mittwoch-Matchli. " +
  "Di und Do fliegen aus dem Wochenskelett, die Kapazität geht ins Lauftraining.";

const konten = [];
let db, users, athleteProfiles, eq, getAthleteProfile, executeSettingsTool;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ getAthleteProfile } = await import("../lib/repo.ts"));
  ({ executeSettingsTool } = await import("../lib/settingsTool.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto(skelett) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `abmachung-${id}@test.invalid`, name: "Abmachung" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}

/** Der naechste Wochentag `tag` NACH heute. */
function naechster(tag) {
  let d = shiftIsoDate(todayIsoZurich(), 1);
  while (weekdayShortZurich(d) !== tag) d = shiftIsoDate(d, 1);
  return d;
}

/**
 * Der erste solche Wochentag AB HEUTE. Das Werkzeug traegt die Tage vor einem
 * spaeteren Beginn ab heute ein (settingsTool: `for (let d = heute; …)`); mit
 * `naechster` fehlte heute, und die beiden Tests zu `ab` waren an jedem
 * Mittwoch rot (gefunden am Mi 04.11.2026).
 */
function abHeute(tag) {
  let d = todayIsoZurich();
  while (weekdayShortZurich(d) !== tag) d = shiftIsoDate(d, 1);
  return d;
}

test("29.10. nachgestellt: nur der Mittwoch im Aufruf — die Rueckmeldung nennt die stehengebliebenen Tage und warnt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const id = await konto(FUSSBALL);
  const r = await executeSettingsTool(id, {
    reasoning: BEGRUENDUNG_2910,
    trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }],
  });
  assert.match(r, /unveraendert geblieben \(nicht genannt\): Di fix, Do fix — was davon wegfaellt, gehoert in trainingSkeletonEntfernen/);
  assert.match(r, /ACHTUNG: Deine Begruendung sagt, Di und Do seien aus dem Wochenskelett raus/);
  assert.match(r, /trainingSkeletonEntfernen: \["Di", "Do"\]/);
  // Der Code entfernt NICHTS von sich aus — er sagt es dem Coach.
  const p = await getAthleteProfile(id);
  assert.deepEqual(p.trainingSkeleton.eintraege.map((e) => e.tag), ["Di", "Mi", "Do"]);
});

test("derselbe Auftrag mit trainingSkeletonEntfernen: keine Warnung, nur noch der Mittwoch", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const id = await konto(FUSSBALL);
  const r = await executeSettingsTool(id, {
    reasoning: BEGRUENDUNG_2910,
    trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }],
    trainingSkeletonEntfernen: ["Di", "Do"],
  });
  assert.doesNotMatch(r, /ACHTUNG/);
  assert.doesNotMatch(r, /unveraendert geblieben/);
  const p = await getAthleteProfile(id);
  assert.deepEqual(p.trainingSkeleton.eintraege.map((e) => `${e.tag} ${e.rolle}`), ["Mi fix"]);
});

test("auch ohne Skelett-Feld: sagt die Begruendung 'raus' bei stehendem Skelett, warnt das Werkzeug", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const id = await konto(FUSSBALL);
  const r = await executeSettingsTool(id, { reasoning: "Di und Do sind aus dem Wochenskelett raus.", constraints: "Saisonende Fussball" });
  assert.match(r, /ACHTUNG: Deine Begruendung sagt, Di und Do seien aus dem Wochenskelett raus/);
  // Nur die Begruendung, sonst nichts: dann aendert der Aufruf gar nichts, und
  // die Rueckmeldung kommt aus dem frueheren Zweig — auch dort steht die Warnung.
  const nur = await executeSettingsTool(id, { reasoning: "Di und Do fliegen aus dem Wochenskelett." });
  assert.match(nur, /^Keine konkreten Einstellungen angegeben — nichts geändert\. ACHTUNG: Deine Begruendung sagt, Di und Do seien/);
});

test("'ab uebernaechster Woche jeden Mittwoch': die Mittwoche davor stehen als Ausfall, der Beginn nicht", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const id = await konto(null);
  const erster = abHeute("Mi");
  const beginn = shiftIsoDate(erster, 7);
  const r = await executeSettingsTool(id, {
    reasoning: "Ab übernächster Woche jeden Mittwoch Matchli",
    trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)", ab: beginn }],
  });
  assert.match(r, new RegExp(`Beginn spaeter, bis dahin als Ausfall eingetragen: Mi ${erster}`));
  const p = await getAthleteProfile(id);
  const mi = p.trainingSkeleton.eintraege.find((e) => e.tag === "Mi");
  assert.equal(mi.rolle, "fix");
  assert.equal(faelltAus(p.trainingSkeleton, erster, mi), true, "die Woche davor faellt aus");
  assert.equal(faelltAus(p.trainingSkeleton, beginn, mi), false, "ab dem Beginn gilt er");
  assert.match(p.trainingSkeleton.ausfaelle.find((a) => a.datum === erster).grund, new RegExp(`beginnt erst am ${beginn}`));

  // Und die Planung haelt sich daran: am ersten Mittwoch kein Matchli, am Beginn schon.
  const { workouts } = normalisierePlan([], { von: erster, tage: 8, skelett: p.trainingSkeleton, fuelleBisTag: 0 });
  assert.equal(workouts.some((w) => w.date === erster), false, "kein Matchli in der Woche ohne Fussball");
  assert.match(workouts.find((w) => w.date === beginn)?.title ?? "", /^Matchli/);
});

test("ein spaeterer Beginn, der sich aendert, nimmt seine alten Ausfaelle mit — und dieselbe Angabe zweimal plant nicht neu", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const id = await konto(null);
  const erster = abHeute("Mi");
  const spaet = shiftIsoDate(erster, 14);
  const ausfaelleMi = async () => ((await getAthleteProfile(id)).trainingSkeleton?.ausfaelle ?? []).filter((a) => a.tag === "Mi").map((a) => a.datum).sort();

  await executeSettingsTool(id, { reasoning: "Matchli erst in drei Wochen", trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli", ab: spaet }] });
  assert.deepEqual(await ausfaelleMi(), [erster, shiftIsoDate(erster, 7)]);

  // Dieselbe Angabe noch einmal: nichts aendert sich, also kein Neuaufbau
  // (vorher erzwang jede Wiederholung einen Schreibvorgang samt neuem gesetztAm).
  const wieder = await executeSettingsTool(id, { reasoning: "Matchli erst in drei Wochen", trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli", ab: spaet }] });
  assert.doesNotMatch(wieder, /im Hintergrund neu erstellt/);

  // "Doch schon ab nächster Woche": die zweite Woche ist wieder frei.
  await executeSettingsTool(id, { reasoning: "Matchli doch eine Woche früher", trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli", ab: shiftIsoDate(erster, 7) }] });
  assert.deepEqual(await ausfaelleMi(), [erster]);

  // "Ab sofort": keine Ausfaelle mehr, die von einem Beginn stammen.
  await executeSettingsTool(id, { reasoning: "Matchli ab sofort", trainingSkeleton: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli" }] });
  assert.deepEqual(await ausfaelleMi(), []);
});

test("'ab' gibt es nur fuer feste Termine und hoechstens 8 Wochen voraus", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const id = await konto(null);
  const r = await executeSettingsTool(id, {
    reasoning: "Ab nächster Woche Di Schwelle",
    trainingSkeleton: [
      { tag: "Di", rolle: "schluessel", ab: shiftIsoDate(naechster("Di"), 7) },
      { tag: "Mi", rolle: "fix", hinweis: "Kurs", ab: shiftIsoDate(todayIsoZurich(), 70) },
      { tag: "Fr", rolle: "fix", hinweis: "Kurs", ab: "2026-13-01" },
    ],
  });
  assert.match(r, /ABGELEHNT: Di schluessel ab .*nur fuer feste Termine/);
  assert.match(r, /ABGELEHNT: Mi ab .*weiter als 8 Wochen/);
  assert.match(r, /ABGELEHNT: Fr: "ab" muss ein Datum/);
  const p = await getAthleteProfile(id);
  assert.equal(p.trainingSkeleton, null, "nichts davon gespeichert");
});

test("Normalisierung: ein Ruhetag des Modells weicht dem festen Termin, statt mit ihm ein Paar zu bilden", () => {
  const MI = normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)" }] });
  // 2026-11-11 ist ein Mittwoch — der Neuaufbau vom 30.10. legte dort
  // "Ruhetag" (am) und "Matchli (freiwillig) (fix)" (pm) ab.
  const { workouts, bericht } = normalisierePlan(
    [{ date: "2026-11-11", day: "Mi", title: "Ruhetag", detail: "Erholung", watchEligible: false, sessionTyp: "ruhe", durationMin: 0 }],
    { von: "2026-11-11", tage: 1, skelett: MI },
  );
  assert.equal(workouts.length, 1, "nur der Termin");
  assert.match(workouts[0].title, /^Matchli/);
  assert.equal(workouts[0].slot, "ganztags");
  assert.deepEqual(bericht.fixErgaenzt, ["2026-11-11"]);

  // Eine echte Einheit bleibt neben dem Termin stehen (Paar wie bisher), und
  // ein vereinbarter Ruhetag wird nie still entfernt.
  const lauf = normalisierePlan(
    [{ date: "2026-11-11", day: "Mi", title: "Lockerer Lauf", detail: "40 Min", watchEligible: true, sessionTyp: "z1z2", durationMin: 40 }],
    { von: "2026-11-11", tage: 1, skelett: MI },
  );
  assert.equal(lauf.workouts.length, 2, "Lauf + Termin");
  const vereinbart = normalisierePlan(
    [{ id: "pin-1", date: "2026-11-11", day: "Mi", title: "Ruhetag", detail: "so abgemacht", watchEligible: false, sessionTyp: "ruhe", durationMin: 0 }],
    { von: "2026-11-11", tage: 1, skelett: MI },
  );
  assert.ok(vereinbart.workouts.some((w) => w.id === "pin-1"), "die vereinbarte Zeile bleibt");
});
