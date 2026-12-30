// Was der Coach ueber mehrere Sportarten und ueber die letzte Einheit liest, am ganzen Kontext geprueft.
//
// Der Anlass (28.12.2026): bei einem MX-Konto ohne Motorrad bis Januar stand im Chat-Kontext, das
// Kontingent sei eine harte Einheit und auf dem Rad gebe es keine, waehrend der Wochenvertrag zwei
// verlangte. Dazu «keine Einheit fuer running», obwohl der Lauf am Sonntag im Plan stand: gezaehlt
// wurden sieben ZEILEN, und der Montag hatte zwei. Und an einem Lauf von 35 Minuten «aerobe Drift».
import { test } from "node:test";
import assert from "node:assert/strict";

const HEUTE = new Date("2026-12-28T11:00:00Z"); // ein Montag
const profil = (o = {}) => ({ sport: "mx", level: "amateur", memberSince: new Date("2026-06-01T00:00:00Z"), weeklyGoalHours: 8, performanceSettings: null, timezone: "Europe/Zurich", secondarySports: ["radsport", "laufsport"], ...o });
const zeile = (tag, title, sessionTyp, watchSport, durationMin = 60) => ({ date: `2026-12-${tag}`, title, detail: "", sessionTyp, watchSport, durationMin });

const { buildAthleteContext } = await import("../lib/coach.ts");
const { zyklusLage } = await import("../lib/zyklus.ts");
function kontext(t, { profile = profil(), plan = [], activities = [], rennserien = [] }) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["Date"], now: HEUTE });
  return buildAthleteContext({ profile, memory: [], activities, healthDays: [], races: [], rennserien, plan, compact: true, mahlzeitenFenster: [] });
}
const block = (text) => text.split("## Mehrsport")[1]?.split("\n## ")[0] ?? "";

const WOCHE = [
  zeile(28, "Radgrundlage mit Antritten", "z1z2", "cycling"),
  zeile(28, "Kraft Oberkörper", "kraft", "strength"),
  zeile(29, "Harte Intervalle Rad", "hit", "cycling"),
  zeile(30, "Ruhetag", "ruhe", null, 0),
  zeile(31, "Schwelle Rad", "schwelle", "cycling"),
  { ...zeile("01", "Ruhetag", "ruhe", null, 0), date: "2027-01-01" },
  { ...zeile("02", "Radgrundlage", "z1z2", "cycling"), date: "2027-01-02" },
  { ...zeile("03", "Lockerer Lauf", "z1z2", "running", 30), date: "2027-01-03" },
];

test("MX ohne Fahrtag: die harten Einheiten gehoeren aufs Rad, und der Lauf am siebten Tag zaehlt", (t) => {
  const b = block(kontext(t, { plan: WOCHE }));
  assert.match(b, /Ohne Fahrtag \(Winter, Bike-Pause, abgesagt\) uebernehmen Rad und Lauf die harten Einheiten/);
  assert.doesNotMatch(b, /Kontingent harte Einheiten|kein harter Reiz|keine in der Hauptsportart/);
  assert.match(b, /Aktueller Plan: Keine Einheit fuer mx in dieser Woche/, "der Lauf steht am Sonntag, also am siebten Tag");
});

test("Der achte Tag gehoert nicht mehr zu dieser Woche", (t) => {
  const plan = WOCHE.map((z) => (z.title === "Lockerer Lauf" ? { ...z, date: "2027-01-04" } : z));
  assert.match(block(kontext(t, { plan })), /Keine Einheit fuer mx, running in dieser Woche/);
});

test("In der Rennserie traegt das Motorrad den Reiz, und in der Entlastungswoche gibt es einen harten Tag", (t) => {
  const b = block(kontext(t, { plan: WOCHE, rennserien: [{ name: "Wintercup", von: "2026-12-14", bis: "2027-02-28" }] }));
  assert.match(b, /die HAUPTSPORTART \(Motocross\)/);
  assert.match(b, /liegen nur in cycling, keine in der Hauptsportart \(mx\)/);
  // Dasselbe Konto ohne Serie, in seiner Entlastungswoche.
  const seit = Array.from({ length: 16 }, (_, n) => new Date(Date.UTC(2026, 5, 1 + 7 * n))).find((d) => zyklusLage(d, "2026-12-28", "amateur").testwoche);
  assert.ok(seit, "eine Anmeldung, deren Entlastung heute liegt");
  assert.match(block(kontext(t, { plan: WOCHE, profile: profil({ memberSince: seit }) })), /hoechstens 1 in dieser Entlastungswoche, ueber ALLE Sportarten zusammen/);
});

test("Eine Radfahrt als Ersatz fuer den Fahrtag zaehlt weder im Limiter-Profil noch im Arm-Pump-Protokoll als Moto", (t) => {
  const testwoche = Array.from({ length: 16 }, (_, n) => new Date(Date.UTC(2026, 5, 1 + 7 * n))).find((d) => zyklusLage(d, "2026-12-28", "amateur").testwoche);
  // Rundenzeiten, die von Einheit zu Einheit staerker abfallen, und eine Griffkraft-Messung davor und danach.
  const einheiten = (type, title) => [2, 9, 16, 23, 30, 37, 44, 51].map((vor, n) => ({
    id: `m${vor}`, date: new Date(Date.UTC(2026, 11, 28 - vor)).toISOString().slice(0, 10), type, title, source: "Garmin", durationMin: 25, distanceKm: 0, avgHr: 160,
    garminDetail: { runden: Array.from({ length: 10 }, (_, i) => ({ sekunden: 100 + (i >= 5 ? 10 - n : 0) + (i % 2), puls: 160 })) },
    mxMessung: { gripLinksPre: 50, gripRechtsPre: 52, gripLinksPost: 30 + n, gripRechtsPost: 32 + n },
  }));
  const text = (...e) => kontext(t, { profile: profil({ memberSince: testwoche }), activities: einheiten(...e) });
  const moto = text("other", "Ortsname Mo");
  const ersatz = text("indoor_cycling", "Harte Intervalle – MX-Ersatz");
  const zeile = (x, name) => x.split("## MX-Limiter-Profil")[1]?.split("\n## ")[0].split("\n").find((z) => z.includes(name)) ?? "";
  assert.match(zeile(moto, "MX-Leistung"), /%/, "die Testdaten muessen eine Zahl ergeben");
  assert.doesNotMatch(zeile(ersatz, "MX-Leistung"), /\d %/, zeile(ersatz, "MX-Leistung"));
  assert.match(moto, /## Arm-Pump-Protokoll/);
  assert.doesNotMatch(ersatz, /## Arm-Pump-Protokoll/);
});

const lauf = (durationMin, title = "Lockerer Lauf") => ({
  id: `e${durationMin}`, date: "2026-12-28", type: "Lauf", title, source: "Garmin", durationMin, distanceKm: durationMin / 6.2, avgHr: 140,
  // Zweite Haelfte 8 % langsamer bei gleichem Puls, mit Brustgurt gemessen.
  garminDetail: { sensoren: ["Pulssensor"], runden: Array.from({ length: 10 }, (_, i) => ({ sekunden: durationMin * 6, puls: 140, paceMinProKm: i < 5 ? 6 : 6.5 })) },
});

test("Drift steht im Kontext nur nach einer langen lockeren Einheit", (t) => {
  const mit = (a) => kontext(t, { profile: profil({ sport: "laufsport", secondarySports: [] }), activities: [a] });
  assert.match(mit(lauf(110)), /Aerobe Drift 7\.7 %/);
  assert.doesNotMatch(mit(lauf(35)), /Aerobe Drift/);
  assert.doesNotMatch(mit(lauf(110, "Schwelle 3x12 Min")), /Aerobe Drift/);
});
