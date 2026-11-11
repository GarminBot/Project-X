// Das letzte Netz des Wochenvertrags (lib/wochenvertragNetz.ts): fehlt einer
// ausgeplanten Woche die Kraft, traegt der Code eine Erhaltungseinheit ein.
//
// Gegen die lokale Datenbank — das Netz liest Profil, Wettkaempfe, Aktivitaeten
// und Gesundheitsdaten und schreibt Planzeilen.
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

const konten = [];
let db, users, athleteProfiles, eq, setPlannedWorkout, getPlannedWorkoutsByDate, getPlannedWorkouts, ergaenzeKraftNetz, netzFuerNeuaufbau;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ setPlannedWorkout, getPlannedWorkoutsByDate, getPlannedWorkouts } = await import("../lib/repo.ts"));
  ({ ergaenzeKraftNetz, netzFuerNeuaufbau } = await import("../lib/wochenvertragNetz.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

// Sonntag davor: Mo 16.11. bis So 22.11.2026 liegen komplett in der Zukunft.
const HEUTE = "2026-11-15";
const TAGE = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];
const WOCHE = [
  ["z1z2", 45, "Lockerer Lauf"],
  ["schwelle", 60, "Schwelle"],
  ["z1z2", 50, "Grundlage"],
  ["z1z2", 55, "Grundlage"],
  ["ruhe", 0, "Ruhetag"],
  ["z1z2", 95, "Long Run"],
  ["z1z2", 40, "Lockerer Lauf"],
];

async function konto({ sport = "laufsport", skelett = null, level = "amateur" } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `netz-${id}@test.invalid`, name: "Netz", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level, weeklyGoalHours: 8.5, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}

async function schreibeWoche(id, o = {}) {
  for (let i = 0; i < TAGE.length; i++) {
    const [typ, min, titel] = WOCHE[i];
    await setPlannedWorkout(id, TAGE[i], {
      day: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i],
      title: titel,
      detail: `${titel} — Text`,
      sessionTyp: typ,
      durationMin: min,
      vereinbart: o.pinnedTag === TAGE[i],
      note: "Test",
    });
  }
}

test("Nachtlauf: die kraftlose Woche bekommt ihre Erhaltungseinheit — an Stelle der kuerzesten lockeren", { skip: !LOKAL }, async () => {
  const id = await konto();
  await schreibeWoche(id);
  const hinweise = await ergaenzeKraftNetz(id, HEUTE);
  assert.equal(hinweise.length, 1);
  assert.match(hinweise[0], /2026-11-22.*Kraft ergaenzt.*an Stelle einer lockeren Einheit/);

  const so = await getPlannedWorkoutsByDate(id, "2026-11-22");
  assert.equal(so.length, 1);
  assert.equal(so[0].sessionTyp, "kraft");
  assert.equal(so[0].durationMin, 30);
  assert.match(so[0].title, /Kraft/);
  assert.equal(so[0].note, "Rollend ergaenzt (Kraft-Untergrenze)");
  assert.equal(so[0].pinned, false, "ein Netz-Eintrag ist keine Abmachung: der Coach darf ihn verschieben");
  assert.equal(so[0].watchEligible, false);
  // Der Rest der Woche ist unberuehrt: Long Run, Schwelle, Ruhetag.
  const alle = await getPlannedWorkouts(id);
  const woche = alle.filter((w) => w.date >= TAGE[0] && w.date <= TAGE[6]);
  assert.equal(woche.length, 7);
  assert.equal(woche.find((w) => w.date === TAGE[5]).durationMin, 95);
  assert.equal(woche.find((w) => w.date === TAGE[4]).sessionTyp, "ruhe");
  assert.equal(woche.find((w) => w.date === TAGE[1]).sessionTyp, "schwelle");

  // Idempotent: die zweite Nacht findet nichts mehr zu tun.
  assert.deepEqual(await ergaenzeKraftNetz(id, HEUTE), []);
});

test("Nachtlauf: ein vereinbarter Tag wird nie angefasst — dann kommt die naechstbeste dran", { skip: !LOKAL }, async () => {
  const id = await konto();
  await schreibeWoche(id, { pinnedTag: TAGE[6] });
  const hinweise = await ergaenzeKraftNetz(id, HEUTE);
  assert.equal(hinweise.length, 1);
  assert.match(hinweise[0], /2026-11-16/, "der Sonntag ist gepinnt, der Montag (45 Min) die naechstkuerzere");
  const so = await getPlannedWorkoutsByDate(id, TAGE[6]);
  assert.equal(so[0].sessionTyp, "z1z2");
  assert.equal(so[0].pinned, true);
});

test("Nachtlauf: eine vereinbarte Kraftpause (Wochenregel min 0) und eine unvollstaendige Woche bleiben unberuehrt", { skip: !LOKAL }, async () => {
  const pause = await konto({
    skelett: { eintraege: [{ tag: "Mo", rolle: "ruhe" }], wochenregeln: [{ typ: "kraft", min: 0, bis: "2026-12-31", grund: "Knie" }], gesetztAm: "2026-11-10T00:00:00Z", quelle: "chat" },
  });
  await schreibeWoche(pause);
  assert.deepEqual(await ergaenzeKraftNetz(pause, HEUTE), [], "der Athlet hat Kraft ausgesetzt");

  const halb = await konto();
  for (let i = 0; i < 4; i++) {
    const [typ, min, titel] = WOCHE[i];
    await setPlannedWorkout(halb, TAGE[i], { day: "Mo", title: titel, detail: titel, sessionTyp: typ, durationMin: min, vereinbart: false });
  }
  assert.deepEqual(await ergaenzeKraftNetz(halb, HEUTE), [], "Fr bis So sind noch nicht geplant — das holt der Nachtlauf selbst");
});

test("Nachtlauf: Fitness hat keine Kraft-Untergrenze (dort IST Kraft die Sportart)", { skip: !LOKAL }, async () => {
  const id = await konto({ sport: "fitness" });
  await schreibeWoche(id);
  assert.deepEqual(await ergaenzeKraftNetz(id, HEUTE), []);
});

/** Die Woche als Zeilenliste, wie der Neuaufbau sie nach der Normalisierung hat. */
const liste = () =>
  TAGE.map((d, i) => ({
    date: d,
    day: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i],
    title: WOCHE[i][2],
    detail: "Text",
    watchEligible: false,
    slot: "ganztags",
    sessionTyp: WOCHE[i][0],
    durationMin: WOCHE[i][1],
  }));

test("Neuaufbau: ein Tag mit einer Verabredung oder einem Clublauf gehoert dem Termin", { skip: !LOKAL }, async () => {
  const id = await konto();
  const termin = (o = {}) => ({ datum: TAGE[6], status: "offen", eingetragen: true, ...o });
  // Ohne Termin weicht die kuerzeste lockere Einheit (So, 40 Min). Mit ihm nicht: die Einheit dort
  // IST der gemeinsame Lauf — sie zu ersetzen hiesse, die Verabredung aus dem Plan zu nehmen.
  const mit = await netzFuerNeuaufbau(id, liste(), HEUTE, [], [termin()]);
  assert.match(mit.eingetragen[0], /2026-11-16 \(ersetzt\)/, "die naechstkuerzere lockere Einheit (Mo, 45 Min) weicht");
  assert.equal(mit.zeilen.find((w) => w.date === TAGE[6]).sessionTyp, "z1z2");
  // Ein abgesagter Termin und ein Clublauf, fuer den der Athlet nicht eingetragen ist, sperren nichts.
  for (const frei of [termin({ status: "abgesagt" }), termin({ eingetragen: false })]) {
    const ohne = await netzFuerNeuaufbau(id, liste(), HEUTE, [], [frei]);
    assert.match(ohne.eingetragen[0], /2026-11-22/);
  }
});

test("der Inhalt folgt dem Level: Einsteiger bekommen leichte Lasten, und der Text ist fuer den Athleten geschrieben", { skip: !LOKAL }, async () => {
  const amateur = (await netzFuerNeuaufbau(await konto(), liste(), HEUTE, [])).zeilen.find((w) => w.sessionTyp === "kraft");
  assert.match(amateur.detail, /5–8 Wiederholungen mit schwerem/);
  const einsteiger = (await netzFuerNeuaufbau(await konto({ level: "einsteiger" }), liste(), HEUTE, [])).zeilen.find((w) => w.sessionTyp === "kraft");
  assert.match(einsteiger.detail, /10–15 sauberen Wiederholungen/);
  assert.doesNotMatch(einsteiger.detail, /schwerem/);
  // Die Zeile steht im Plan: keine Regelnummer, echte Umlaute.
  for (const k of [amateur, einsteiger]) {
    assert.doesNotMatch(`${k.title} ${k.detail}`, /R-\d|Abschnitt/);
    assert.match(k.detail, /Ganzkörper mit Grundübungen/);
  }
});

test("Neuaufbau: das Netz arbeitet auf der Zeilenliste, BEVOR geschrieben wird", { skip: !LOKAL }, async () => {
  const id = await konto();
  const zeilen = liste();
  const { zeilen: neu, eingetragen } = await netzFuerNeuaufbau(id, zeilen, HEUTE, []);
  assert.equal(eingetragen.length, 1);
  assert.match(eingetragen[0], /2026-11-22 \(ersetzt\)/);
  assert.equal(neu.length, 7, "ersetzt, nicht angehaengt");
  const so = neu.find((w) => w.date === TAGE[6]);
  assert.equal(so.sessionTyp, "kraft");
  assert.equal(so.slot, "ganztags");
  assert.equal(so.watchEligible, false);
  assert.ok(!neu.some((w) => w.date === TAGE[6] && w.sessionTyp === "z1z2"));
  // Die Eingabe bleibt unveraendert (reine Rechnung auf einer Kopie).
  assert.equal(zeilen.find((w) => w.date === TAGE[6]).sessionTyp, "z1z2");

  // Eine Zeile mit id ist vereinbart (gepinnt): der Sonntag bleibt, der Montag wird Kraft.
  const mitPin = zeilen.map((w) => (w.date === TAGE[6] ? { ...w, id: "vorhanden" } : w));
  const zwei = await netzFuerNeuaufbau(id, mitPin, HEUTE, []);
  assert.match(zwei.eingetragen[0], /2026-11-16/);
  assert.equal(zwei.zeilen.find((w) => w.date === TAGE[6]).id, "vorhanden");

  // Hat die Woche Kraft, bleibt die Liste gleich.
  const mitKraft = zeilen.map((w) => (w.date === TAGE[3] ? { ...w, sessionTyp: "kraft", title: "Kraft" } : w));
  const drei = await netzFuerNeuaufbau(id, mitKraft, HEUTE, []);
  assert.deepEqual(drei.eingetragen, []);
  assert.deepEqual(drei.zeilen, mitKraft);
});

test("Neuaufbau: ein Fehler im Netz kostet nie den Plan", { skip: !LOKAL }, async () => {
  // Ein unbekanntes Konto: das Profil laesst sich nicht laden — die Liste kommt unveraendert zurueck.
  const zeilen = [{ date: TAGE[0], day: "Mo", title: "Lauf", detail: "x", watchEligible: false, slot: "ganztags", sessionTyp: "z1z2", durationMin: 45 }];
  const r = await netzFuerNeuaufbau(randomUUID(), zeilen, HEUTE, []);
  assert.deepEqual(r.zeilen, zeilen);
  assert.deepEqual(r.eingetragen, []);
});
