// Die Reiz-Bilanz (lib/reizBilanz.ts): wieviel Laufzeit tatsaechlich ueber, an und
// unter der Schwelle lag.
//
// Anlass (Audit Erich, 10.11.2026, F2): "Der Regelkreis ist offen." Die
// Zonenminuten gingen nur fuer die letzte Einheit in den Kontext; der Coach plante
// eine Verteilung, deren Ist er nie sah. Am 10.11. glaubte er "0 % Intensitaet in
// sechs Monaten", statt nachzurechnen — gemessen waren es 36 Minuten ueber der
// Schwelle in elf Wochen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { reizBilanz, UEBER_REIZ_FAELLIG_TAGE, UEBER_REIZ_MIN } from "../lib/reizBilanz.ts";
import { shiftIsoDate } from "../lib/time.ts";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const HEUTE = "2026-11-11";
const SCHWELLE = 4.5; // 4:30/km — Zone 5 ist schneller als 4:27, Zone 4 bis 4:46
const vor = (n) => shiftIsoDate(HEUTE, -n);
const runde = (minuten, pace) => ({ sekunden: minuten * 60, paceMinProKm: pace, distanzM: Math.round((minuten / pace) * 1000) });

/** 3x3 Min ueber der Schwelle (4:15/km), mit Ein- und Auslaufen: 9 Min in Zone 5. */
const intervalle = (date) => ({
  date,
  type: "Lauf",
  durationMin: 35,
  avgPaceMinPerKm: 5.6,
  runden: [runde(10, 6.0), runde(3, 4.25), runde(2, 6.5), runde(3, 4.25), runde(2, 6.5), runde(3, 4.25), runde(2, 6.5), runde(10, 6.2)],
});
/** 2x12 Min an der Schwelle (4:35/km): 24 Min in Zone 4, nichts darueber. */
const schwelle = (date) => ({
  date,
  type: "Lauf",
  durationMin: 50,
  avgPaceMinPerKm: 5.3,
  runden: [runde(12, 6.0), runde(12, 4.58), runde(4, 6.5), runde(12, 4.58), runde(10, 6.2)],
});
/** Lockerer Lauf OHNE Runden: zaehlt als Ganzes nach seiner Ø-Pace (5:45 = Zone 2). */
const locker = (date, min = 60) => ({ date, type: "Lauf", durationMin: min, avgPaceMinPerKm: 5.75 });

test("die Minuten je Bereich stimmen — ueber 28 und 84 Tage getrennt", () => {
  const b = reizBilanz([intervalle(vor(10)), schwelle(vor(20)), locker(vor(5)), intervalle(vor(50)), locker(vor(60), 90)], SCHWELLE, HEUTE);
  assert.equal(b.schwellenpace, SCHWELLE);
  // 28 Tage: Intervalle (35) + Schwelle (50) + locker (60) = 145 Min.
  assert.deepEqual(
    { minuten: b.kurz.minuten, ueber: b.kurz.ueber, an: b.kurz.an, locker: b.kurz.locker, reize: b.kurz.ueberReize },
    { minuten: 145, ueber: 9, an: 24, locker: 112, reize: 1 },
  );
  assert.equal(b.kurz.anteilUeberPct, 6.2);
  // 84 Tage: dazu die Intervalle vor 50 Tagen (35) und der lockere Lauf vor 60 (90).
  assert.deepEqual({ minuten: b.lang.minuten, ueber: b.lang.ueber, an: b.lang.an, reize: b.lang.ueberReize }, { minuten: 270, ueber: 18, an: 24, reize: 2 });
  assert.equal(b.lang.gemessen, 3);
  assert.equal(b.lang.geschaetzt, 2);
  assert.equal(b.letzterUeberReiz, vor(10));
  assert.equal(b.tageSeitUeberReiz, 10);
});

test("der Block nennt beide Zeitraeume, den letzten Ueber-Schwellen-Lauf und wie gemessen wurde", () => {
  const b = reizBilanz([intervalle(vor(10)), schwelle(vor(20)), locker(vor(5))], SCHWELLE, HEUTE);
  assert.match(b.text, /^Letzte 28 Tage: 145 Min Laufzeit — ueber der Schwelle 9 Min \(6\.2 %\), an der Schwelle 24 Min/);
  assert.match(b.text, /\nLetzte 84 Tage: 145 Min Laufzeit/);
  assert.match(b.text, /Letzter Lauf mit mindestens 5 Min ueber der Schwelle: So 01\.11\. \(vor 10 Tagen\)\./);
  assert.match(b.text, /Grundlage: 2 Laeufe aus Runden gemessen, 1 nach ihrer Ø-Pace geschaetzt \(Intervalle darin fehlen\)/);
  assert.match(b.text, /gerechnet gegen die Schwellenpace 4:30\/km/);
  assert.match(b.text, /stimm keiner Zahl zu, die hier nicht steht/);
  // "rollend" heisst Tage, nie "Woche" (CLAUDE.md: eine Woche ist Montag bis Sonntag).
  assert.doesNotMatch(b.text.split("\n").slice(0, 2).join(" "), /Woche/);
  // Vor 10 Tagen: nichts faellig.
  assert.doesNotMatch(b.text, /ohne Ueber-Schwellen-Reiz/);
});

test("Erichs Fall: drei Wochen ohne Ueber-Schwellen-Reiz stehen als Hinweis da — bei Masters mit der Pflicht", () => {
  assert.equal(UEBER_REIZ_FAELLIG_TAGE, 21);
  assert.equal(UEBER_REIZ_MIN, 5);
  const nurSchwelle = [schwelle(vor(3)), schwelle(vor(10)), schwelle(vor(17)), intervalle(vor(30)), locker(vor(1))];
  const b = reizBilanz(nurSchwelle, SCHWELLE, HEUTE);
  assert.equal(b.tageSeitUeberReiz, 30);
  assert.match(b.text, /Das sind mehr als 3 Wochen ohne Ueber-Schwellen-Reiz im Laufen/);
  assert.match(b.text, /sag dem Athleten nicht, es sei Absicht gewesen, wenn es keine war/);
  assert.doesNotMatch(b.text, /R-83/);
  assert.match(reizBilanz(nurSchwelle, SCHWELLE, HEUTE, { masters: true }).text, /ab 45 Jahren ist er alle 2-3 Wochen Pflicht \(R-83\)/);
  // Gar keiner in 84 Tagen.
  const keiner = reizBilanz([schwelle(vor(3)), locker(vor(40))], SCHWELLE, HEUTE);
  assert.equal(keiner.letzterUeberReiz, null);
  assert.match(keiner.text, /keiner in den letzten 84 Tagen\. Das sind mehr als 3 Wochen/);
  // Genau 21 Tage her ist noch nicht "mehr als drei Wochen".
  assert.doesNotMatch(reizBilanz([intervalle(vor(21)), locker(vor(2))], SCHWELLE, HEUTE).text, /ohne Ueber-Schwellen-Reiz/);
});

test("ein kurzer schneller Abschnitt ist noch kein Reiz; Rad zaehlt nicht; ohne Schwellenpace oder Laeufe gibt es keinen Block", () => {
  // Zwei Steigerungen zu je 1 Min in Zone 5: 2 Min sind kein Ueber-Schwellen-Reiz.
  const steigerungen = { date: vor(4), type: "Lauf", durationMin: 42, avgPaceMinPerKm: 5.7, runden: [runde(38, 5.9), runde(1, 3.9), runde(2, 6.5), runde(1, 3.9)] };
  const b = reizBilanz([steigerungen], SCHWELLE, HEUTE);
  assert.equal(b.kurz.ueber, 2);
  assert.equal(b.kurz.ueberReize, 0);
  assert.equal(b.letzterUeberReiz, null);

  const rad = { date: vor(3), type: "Rad", durationMin: 90, avgPaceMinPerKm: 2.0, runden: [runde(90, 2.0)] };
  assert.equal(reizBilanz([rad], SCHWELLE, HEUTE), null, "nur Laeufe — eine Radfahrt waere nach Pace ein Sprint");
  assert.equal(reizBilanz([rad, locker(vor(2))], SCHWELLE, HEUTE).lang.minuten, 60);
  assert.equal(reizBilanz([intervalle(vor(10))], null, HEUTE), null);
  assert.equal(reizBilanz([intervalle(vor(10))], 0, HEUTE), null);
  assert.equal(reizBilanz([], SCHWELLE, HEUTE), null);
  // Was aelter ist als 84 Tage oder in der Zukunft liegt, zaehlt nicht.
  assert.equal(reizBilanz([intervalle(vor(84)), intervalle(shiftIsoDate(HEUTE, 2))], SCHWELLE, HEUTE), null);
  assert.equal(reizBilanz([intervalle(vor(83))], SCHWELLE, HEUTE).lang.ueberReize, 1);
});

test("Kontext: der Block steht immer da — mit Zahlen, sonst mit dem Grund, warum nicht gerechnet wird", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  process.env.ENCRYPTION_KEY ??= "0".repeat(64);
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const repo = await import("../lib/repo.ts");
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const konto = async (performanceSettings) => {
    const [u] = await db.insert(users).values({ email: `reiz-${randomUUID()}@example.invalid`, name: "Reiz" }).returning({ id: users.id });
    await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, performanceSettings });
    return u.id;
  };
  const lauf = (vorTagen, pace) => ({
    externalId: `reiz-${vorTagen}`,
    date: shiftIsoDate(heute, -vorTagen),
    title: "Lauf",
    type: "Lauf",
    distanceKm: 10,
    durationMin: 50,
    avgHr: 150,
    avgPaceMinPerKm: pace,
    source: "Strava",
  });
  const kontext = async (uid) =>
    buildAthleteContext({
      profile: await repo.getAthleteProfile(uid),
      memory: [],
      activities: await repo.getActivities(uid, 500),
      healthDays: [],
      zyklusTage: [],
      races: [],
      plan: [],
      compact: true,
      mahlzeitenFenster: [],
    });

  const mit = await konto({ thresholdPaceMinPerKm: 4.5 });
  const ohne = await konto(null);
  t.after(async () => {
    await db.delete(users).where(eq(users.id, mit));
    await db.delete(users).where(eq(users.id, ohne));
  });
  await repo.upsertActivities(mit, [lauf(2, 5.8), lauf(6, 5.8), lauf(9, 4.6)]);
  await repo.upsertActivities(ohne, [lauf(2, 5.8)]);

  const text = await kontext(mit);
  assert.match(text, /## Reiz-Bilanz Laufen \(gerechnet aus den Runden der Uhr\)\nLetzte 28 Tage: 150 Min Laufzeit — ueber der Schwelle 0 Min \(0 %\), an der Schwelle 50 Min/);
  assert.match(text, /keiner in den letzten 84 Tagen/);
  assert.match(text, /3 nach ihrer Ø-Pace geschaetzt/);
  // Der Block steht VOR dem Wiedereinstieg, beide sind gerechnete Groessen.
  assert.ok(text.indexOf("## Reiz-Bilanz Laufen") < text.indexOf("## Wiedereinstieg (gerechnet"));

  const leer = await kontext(ohne);
  assert.match(leer, /## Reiz-Bilanz Laufen \(gerechnet aus den Runden der Uhr\)\nNicht gerechnet: es ist keine Schwellenpace hinterlegt/);
  assert.match(leer, /Nenne keine Zahl zur Intensitaetsverteilung im Laufen/);
});
