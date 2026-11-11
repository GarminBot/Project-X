// Die Reiz-Bilanz (lib/reizBilanz.ts): wieviel Laufzeit tatsaechlich ueber, an und
// unter der Schwelle lag.
//
// Anlass (Audit Erich, 10.11.2026, F2): "Der Regelkreis ist offen." Die
// Zonenminuten gingen nur fuer die letzte Einheit in den Kontext; der Coach plante
// eine Verteilung, deren Ist er nie sah. Am 10.11. glaubte er "0 % Intensitaet in
// sechs Monaten", statt nachzurechnen — gemessen waren es 36 Minuten ueber der
// Schwelle in elf Wochen.
//
// Und der Pruefer-Befund vom 11.11.: getActivities laedt die Runden nur fuer die 20
// neuesten Zeilen. Aus dieser Liste gerechnet, zaehlte jeder aeltere Intervall-Lauf
// als locker, und der Block behauptete "kein Lauf ueber der Schwelle". Die Summen
// je Zone kommen deshalb aus der Datenbank (lib/repo.ts getRundenZonenSeit).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { reizBilanz, UEBER_REIZ_FAELLIG_TAGE, UEBER_REIZ_MIN, HINWEIS_MIN_GEMESSEN } from "../lib/reizBilanz.ts";
import { paceZonenZeit } from "../lib/paceZonen.ts";
import { PACE_FAKTOR } from "../lib/uhr/zielUmrechnung.ts";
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

const RUNDEN_INTERVALLE = [runde(10, 6.0), runde(3, 4.25), runde(2, 6.5), runde(3, 4.25), runde(2, 6.5), runde(3, 4.25), runde(2, 6.5), runde(10, 6.2)];
const RUNDEN_SCHWELLE = [runde(12, 6.0), runde(12, 4.58), runde(4, 6.5), runde(12, 4.58), runde(10, 6.2)];
/** 3x3 Min ueber der Schwelle (4:15/km), mit Ein- und Auslaufen: 9 Min in Zone 5. */
const intervalle = (date) => ({ date, type: "Lauf", durationMin: 35, avgPaceMinPerKm: 5.6, runden: RUNDEN_INTERVALLE });
/** 2x12 Min an der Schwelle (4:35/km): 24 Min in Zone 4, nichts darueber. */
const schwelle = (date) => ({ date, type: "Lauf", durationMin: 50, avgPaceMinPerKm: 5.3, runden: RUNDEN_SCHWELLE });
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

test("DER PRUEFER-BEFUND: ein aelterer Intervall-Lauf ohne geladene Runden zaehlt ueber die Summen aus der Datenbank — nicht als locker", () => {
  // So kommt ein Lauf jenseits der 20 neuesten Zeilen aus getActivities: ohne `runden`.
  const alt = { id: "lauf-alt", date: vor(40), type: "Lauf", durationMin: 35, avgPaceMinPerKm: 5.6 };
  const ohneSummen = reizBilanz([alt], SCHWELLE, HEUTE);
  assert.equal(ohneSummen.lang.ueber, 0, "aus der Ø-Pace allein ist der Lauf 35 Min locker — genau der Fehler");
  assert.equal(ohneSummen.lang.geschaetzt, 1);

  // Dieselben Runden wie `intervalle`, in der Datenbank zu Sekunden je Zone summiert.
  const js = paceZonenZeit([{ type: "Lauf", durationMin: 35, avgPaceMinPerKm: 5.6, runden: RUNDEN_INTERVALLE }], SCHWELLE).minuten;
  const rundenZonen = new Map([["lauf-alt", { gedecktSek: 35 * 60, zonenSek: js.map((m) => m * 60) }]]);
  const mit = reizBilanz([alt], SCHWELLE, HEUTE, { rundenZonen });
  assert.equal(mit.lang.ueber, 9);
  assert.equal(mit.lang.gemessen, 1);
  assert.equal(mit.letzterUeberReiz, vor(40));
  // Decken die Runden weniger als zwei Drittel der Einheit, zaehlt wieder die Ø-Pace (wie lib/paceZonen.ts).
  const duenn = reizBilanz([alt], SCHWELLE, HEUTE, { rundenZonen: new Map([["lauf-alt", { gedecktSek: 9 * 60, zonenSek: [0, 0, 0, 0, 9 * 60] }]]) });
  assert.equal(duenn.lang.gemessen, 0);
  assert.equal(duenn.lang.geschaetzt, 1);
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
  assert.equal(b.faellig, false);
  assert.doesNotMatch(b.text, /ohne Ueber-Schwellen-Reiz/);
});

test("Erichs Fall: drei Wochen ohne Ueber-Schwellen-Reiz stehen als Hinweis da — bei Masters mit der Pflicht", () => {
  assert.equal(UEBER_REIZ_FAELLIG_TAGE, 21);
  assert.equal(UEBER_REIZ_MIN, 5);
  // Sechs Laeufe aus Runden gemessen, einer geschaetzt; der letzte Ueber-Schwellen-Lauf vor 30 Tagen.
  const nurSchwelle = [schwelle(vor(3)), schwelle(vor(10)), schwelle(vor(17)), schwelle(vor(24)), intervalle(vor(30)), schwelle(vor(38)), locker(vor(1))];
  const b = reizBilanz(nurSchwelle, SCHWELLE, HEUTE, { hinweis: true });
  assert.equal(b.tageSeitUeberReiz, 30);
  assert.equal(b.lang.gemessen, HINWEIS_MIN_GEMESSEN);
  assert.equal(b.faellig, true);
  assert.match(b.text, /Das sind mehr als 3 Wochen ohne Ueber-Schwellen-Reiz im Laufen/);
  assert.match(b.text, /Nenne es nicht Absicht, wenn es keine war/);
  assert.doesNotMatch(b.text, /R-83/);
  assert.match(reizBilanz(nurSchwelle, SCHWELLE, HEUTE, { hinweis: true, masters: true }).text, /ab 45 Jahren ist er alle 2-3 Wochen Pflicht \(R-83\)/);
  // Genau 21 Tage her ist noch nicht "mehr als drei Wochen".
  const genau = [schwelle(vor(3)), schwelle(vor(10)), schwelle(vor(17)), intervalle(vor(21)), schwelle(vor(28)), schwelle(vor(38))];
  assert.equal(reizBilanz(genau, SCHWELLE, HEUTE, { hinweis: true }).faellig, false);
});

test("der Hinweis kommt nur, wo er traegt: Laufsport, genug Gemessenes, Daten seit drei Wochen", () => {
  const nurSchwelle = [schwelle(vor(3)), schwelle(vor(10)), schwelle(vor(17)), schwelle(vor(24)), intervalle(vor(30)), schwelle(vor(38)), locker(vor(1))];
  // Ohne `hinweis` (Radfahrer, Fussball, Einsteiger): die Zahlen ja, der Planungsauftrag nein.
  const rad = reizBilanz(nurSchwelle, SCHWELLE, HEUTE);
  assert.equal(rad.faellig, false);
  assert.doesNotMatch(rad.text, /ohne Ueber-Schwellen-Reiz/);
  assert.match(rad.text, /Letzter Lauf mit mindestens 5 Min ueber der Schwelle: /);

  // Zwei lockere Laeufe in 84 Tagen sind keine Messung: "keiner gefunden" sagt dann nichts ueber das Training.
  const wenig = reizBilanz([locker(vor(30)), locker(vor(2))], SCHWELLE, HEUTE, { hinweis: true });
  assert.equal(wenig.faellig, false);
  assert.match(wenig.text, /keiner in den letzten 84 Tagen — unter den gemessenen; in den 2 nur geschaetzten Laeufen waeren Intervalle nicht zu sehen/);

  // Viele nur geschaetzte Laeufe (kein Runden-Detail): die Intervalle koennten darin stecken.
  const geschaetzt = [schwelle(vor(3)), schwelle(vor(10)), schwelle(vor(17)), schwelle(vor(24)), schwelle(vor(31)), schwelle(vor(38)), locker(vor(5)), locker(vor(12)), locker(vor(19))];
  assert.equal(reizBilanz(geschaetzt, SCHWELLE, HEUTE, { hinweis: true }).faellig, false, "3 von 9 geschaetzt: mehr als ein Viertel");

  // Ein Konto mit zwei Wochen Daten: "seit drei Wochen keiner" laesst sich nicht sagen.
  const jung = [schwelle(vor(1)), schwelle(vor(3)), schwelle(vor(5)), schwelle(vor(8)), schwelle(vor(10)), schwelle(vor(13))];
  assert.equal(reizBilanz(jung, SCHWELLE, HEUTE, { hinweis: true }).faellig, false);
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

test("Datenbank: die Summen je Zone stimmen mit der Rechnung aus den Runden ueberein — fuer JEDEN Lauf im Fenster, nicht nur die 20 neuesten", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  process.env.ENCRYPTION_KEY ??= "0".repeat(64);
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, activities } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const repo = await import("../lib/repo.ts");
  const { ladeRundenZonen } = await import("../lib/reizBilanzLaden.ts");
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const [u] = await db.insert(users).values({ email: `reiz-${randomUUID()}@example.invalid`, name: "Reiz" }).returning({ id: users.id });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  const einstellungen = { thresholdPaceMinPerKm: SCHWELLE };
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, performanceSettings: einstellungen });

  // 26 Laeufe: der AELTESTE (vor 52 Tagen) ist der Intervall-Lauf — er liegt hinter den 20 Zeilen mit Detail.
  const zeile = (i, extra = {}) => ({
    userId: u.id,
    externalId: `reiz-${i}`,
    date: shiftIsoDate(heute, -(i * 2 + 2)),
    title: "Lauf",
    type: "Lauf",
    distanceKm: 8,
    durationMin: 50,
    avgHr: 145,
    avgPaceMinPerKm: 5.75,
    source: "Garmin",
    garminDetail: { runden: [runde(25, 5.8), runde(25, 5.7)] },
    ...extra,
  });
  await db.insert(activities).values([
    ...Array.from({ length: 25 }, (_, i) => zeile(i)),
    zeile(25, { durationMin: 35, avgPaceMinPerKm: 5.6, garminDetail: { runden: RUNDEN_INTERVALLE } }),
    // Unsinn in den Runden darf die Abfrage nicht kippen: Text statt Zahl, fehlende Felder, keine Liste.
    zeile(26, { externalId: "reiz-kaputt", garminDetail: { runden: [{ sekunden: "viel", paceMinProKm: 5 }, { distanzM: 400 }] } }),
    zeile(27, { externalId: "reiz-ohne", garminDetail: { runden: "keine" } }),
  ]);

  const alle = await repo.getActivities(u.id, 500);
  const intervall = alle.find((a) => a.externalId === "reiz-25");
  assert.equal(intervall.garminDetail?.runden, undefined, "die Voraussetzung des Befunds: jenseits der 20 neuesten kommen keine Runden mit");

  const summen = await repo.getRundenZonenSeit(u.id, shiftIsoDate(heute, -83), SCHWELLE, PACE_FAKTOR);
  const s = summen.find((x) => x.id === intervall.id);
  const js = paceZonenZeit([{ type: "Lauf", durationMin: 35, avgPaceMinPerKm: 5.6, runden: RUNDEN_INTERVALLE }], SCHWELLE).minuten;
  assert.deepEqual(s.zonenSek.map((x) => Math.round(x)), js.map((m) => Math.round(m * 60)), "dieselben Sekunden je Zone wie paceZonenZeit");
  assert.equal(Math.round(s.gedecktSek), 35 * 60);
  assert.equal(summen.length, 26, "die zwei Zeilen mit unbrauchbaren Runden fehlen, statt die Abfrage zu kippen");

  // Durch den Lader und in den Kontext: die 9 Minuten des alten Laufs stehen im Block.
  const rundenZonen = await ladeRundenZonen(u.id, einstellungen, heute);
  assert.equal(rundenZonen.size, 26);
  const kontext = async (extra) =>
    buildAthleteContext({
      profile: await repo.getAthleteProfile(u.id),
      memory: [],
      activities: alle,
      healthDays: [],
      zyklusTage: [],
      races: [],
      plan: [],
      compact: true,
      mahlzeitenFenster: [],
      ...extra,
    });
  const text = await kontext({ rundenZonen });
  assert.match(text, /## Reiz-Bilanz Laufen \(gerechnet aus den Runden der Uhr\)\nLetzte 28 Tage: /);
  assert.match(text, /Letzte 84 Tage: \d+ Min Laufzeit — ueber der Schwelle 9 Min/);
  assert.match(text, /Letzter Lauf mit mindestens 5 Min ueber der Schwelle: .* \(vor 52 Tagen\)/);
  assert.match(text, /Das sind mehr als 3 Wochen ohne Ueber-Schwellen-Reiz im Laufen/, "Laufsport, 26 gemessene Laeufe, Daten seit 54 Tagen");
  assert.ok(text.indexOf("## Reiz-Bilanz Laufen") < text.indexOf("## Wiedereinstieg (gerechnet"));

  // Ohne geladene Summen rechnet der Kontext NICHT aus der unvollstaendigen Liste.
  const ohne = await kontext({});
  assert.match(ohne, /## Reiz-Bilanz Laufen \(gerechnet aus den Runden der Uhr\)\nIn dieser Nachricht nicht gerechnet/);
  assert.doesNotMatch(ohne, /keiner in den letzten 84 Tagen/);

  // Ohne Schwellenpace: der Lader liefert eine leere Karte, der Block nennt den Grund.
  assert.equal((await ladeRundenZonen(u.id, null, heute)).size, 0);
  await db.update(athleteProfiles).set({ performanceSettings: null }).where(eq(athleteProfiles.userId, u.id));
  assert.match(await kontext({ rundenZonen: new Map() }), /Nicht gerechnet: es ist keine Schwellenpace hinterlegt/);
});

test("beide Chat-Wege, der Neuaufbau und der Nachtlauf laden die Summen und reichen sie in den Kontext", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts", "../lib/plan.ts", "../lib/planRoll.ts"]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(s, /const rundenZonen = await ladeRundenZonen\((?:userId|user\.sub), profile\.performanceSettings, /, datei);
    assert.match(s, /buildAthleteContext\(\{[\s\S]{0,400}?rundenZonen,/, datei);
  }
});
