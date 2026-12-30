// Der Anstieg der Fitness je Woche (Ramp Rate) sagt erst mit sechs Wochen Daten etwas (lib/injuryKriterien.ts
// rampeTraegt). Die Fitness beginnt mit der ersten Aufzeichnung bei null: ein neues Konto mit viel Training (ab
// rund 320 TSS in der ersten Woche) stieg «ueber der Sicherheitsgrenze», und der Coach las «NICHT weiter steigern,
// naechste Woche Entlastungswoche», auch wenn die Person trainierte wie immer (gefunden am 28.12.2026).
//
// Gegen die lokale Datenbank, mit gesperrtem Netz. Keine echten Werte eines Kontos.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`Netz ist in diesem Test gesperrt: ${String(url)}`);
};

const { rampeTraegt, RAMPE_NICHT_TRAGFAEHIG } = await import("../lib/injuryKriterien.ts");
const { CTL_RAMP_MAX } = await import("../lib/zyklus.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { loadAthleteState } = await import("../lib/engines/state.ts");
const { getActivities, getAthleteProfile } = await import("../lib/repo.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

const HEUTE = todayIsoZurich();
const vor = (n) => shiftIsoDate(HEUTE, -n);
const last = (...tage) => new Map(tage.map((t) => [vor(t), 60]));

const angelegt = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
});

/** Ein Konto mit Laeufen: [Tage vor heute, Minuten]. */
async function konto(laeufe, fundament = null) {
  const [u] = await db.insert(users).values({ email: `rampe-${randomUUID()}@test.invalid`, name: "Probe" }).returning({ id: users.id });
  angelegt.push(u.id);
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", setupCompletedAt: new Date(`${vor(150)}T12:00:00Z`), ...(fundament ? { fundament } : {}) });
  await db.insert(activities).values(
    laeufe.map(([t, min]) => ({ userId: u.id, date: vor(t), title: "Lauf", type: "Lauf", source: "Manuell", externalId: `rampe-${randomUUID()}`, durationMin: min, distanceKm: min / 6, avgPaceMinPerKm: 6, avgHr: 150 })),
  );
  return u.id;
}
const trainingslast = async (id, compact) => {
  const text = await buildAthleteContext({
    profile: await getAthleteProfile(id), memory: [], activities: await getActivities(id, 500), healthDays: [], zyklusTage: [], races: [], plan: [], mahlzeitenFenster: [], compact, verbundeneApps: new Set(),
  });
  return /## Trainingslast\n([^\n]*)/.exec(text)?.[1] ?? "";
};

test("erst mit sechs Wochen Daten, und nach einer Luecke in der Aufzeichnung von neuem", () => {
  assert.equal(rampeTraegt(last(2, 1), HEUTE, null), false);
  assert.equal(rampeTraegt(last(41, 1), HEUTE, null), false);
  assert.equal(rampeTraegt(last(42), HEUTE, null), true);
  assert.equal(rampeTraegt(new Map(), HEUTE, null), false);
  assert.equal(rampeTraegt(new Map([[vor(90), 0], [vor(3), 60]]), HEUTE, null), false, "ein Tag ohne Last ist kein Beginn");
  // Bis gestern trainiert, ohne alles aufzuzeichnen: eine alte Einheit macht die Reihe nicht lueckenlos.
  assert.equal(rampeTraegt(last(200, 1), HEUTE, vor(1)), false);
  assert.equal(rampeTraegt(last(200, 1), HEUTE, vor(42)), true);
  assert.equal(rampeTraegt(last(10, 1), HEUTE, vor(90)), false, "die spaetere Grenze zaehlt");
});

test("Kontext des Coachs: ein neues Konto liest keine Entlastung, ein echter Sprung schon", async () => {
  const steil = [6, 5, 4, 3, 2, 1].map((t) => [t, 180]);
  const neu = await konto(steil);
  const ruhigDavor = Array.from({ length: 30 }, (_, i) => [8 + i * 3, 40]);
  const lange = await konto([...ruhigDavor, ...steil]);
  const luecke = await konto([...ruhigDavor, ...steil], { art: "wiedereinstieg", beginn: vor(6), quelle: "daten", pauseWochen: 15, ende: { am: vor(1), grund: "athlet" }, ohnePauseBis: vor(1) });
  for (const compact of [true, false]) {
    for (const [name, id] of [["neu", neu], ["mit Luecke", luecke]]) {
      const zeile = await trainingslast(id, compact);
      const rampe = Number(/Ramp (-?[\d.]+)\/Woche/.exec(zeile)?.[1]);
      assert.ok(rampe > CTL_RAMP_MAX, `${name}: die Fitness steigt steil (${rampe}), sonst prueft der Test nichts`);
      assert.ok(zeile.includes(`/Woche (${RAMPE_NICHT_TRAGFAEHIG})`), `${name}: ${zeile}`);
      assert.doesNotMatch(zeile, /NICHT weiter steigern|Entlastungswoche/, name);
    }
    const zeile = await trainingslast(lange, compact);
    assert.match(zeile, /NICHT weiter steigern;.*als Entlastungswoche/, zeile);
    assert.ok(!zeile.includes(RAMPE_NICHT_TRAGFAEHIG), zeile);
  }
  // Dieselbe Grenze im Zustand der Nachrichten von sich aus, samt Verletzungsrisiko.
  const [a, b] = [await loadAthleteState(neu), await loadAthleteState(lange)];
  assert.deepEqual([a.rampTraegt, b.rampTraegt], [false, true]);
  assert.equal(a.injuryRisk.score, 0, "nur die Rampe haette hier etwas gemeldet");
  assert.ok(b.injuryRisk.score > 0);
});

test("Zweitmeinung und Analyse nennen sie, aber ohne Urteil", async () => {
  const { baueDatenpaket } = await import("../lib/zweitmeinung.ts");
  const zustand = (extra) => ({
    today: HEUTE, healthDays: [], activities: [], load: { ctl: 20, atl: 60, tsb: -40 }, tsbSeries: [], acwr: 3, acwrTragfaehig: false, rampRate: 9.4,
    injuryRisk: { score: 0, label: "niedrig" }, readiness: { score: 61, label: "Moderat", hasData: true },
    overload: { level: "normal", activeCount: 0, action: null, nfor: false, signals: [] }, plan: [], races: [], ...extra,
  });
  assert.ok(baueDatenpaket(zustand({ rampTraegt: false })).includes(`Ramp-Rate: 9.4 (${RAMPE_NICHT_TRAGFAEHIG})`));
  assert.match(baueDatenpaket(zustand({ rampTraegt: true })), /Ramp-Rate: 9\.4 \|/);

  // /analytics und die Schnittstelle fuer fremde Assistenten rechnen selbst: dieselbe Grenze, dieselbe Luecke.
  const quelle = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(quelle("app/analytics/page.tsx"), /rampOk = rampeTraegt\(dailyLoadByDate, todayIso, profile\.fundament\?\.ohnePauseBis \?\? null\);[\s\S]{0,200}computeInjuryRisk\(acwr, rampOk \? rampRate : 0, acwrOk\)/);
  assert.match(quelle("app/analytics/page.tsx"), /rampTraegt=\{rampOk\}/);
  assert.match(quelle("lib/mcp/lesen.ts"), /rampeTraegt\(last, heute, profile\.fundament\?\.ohnePauseBis \?\? null\) \? "" : " — noch nicht aussagekräftig/);

  const html = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/loadRatioAnzeigeRender.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
  assert.match(html.rampe, /über dem Maximum von 5–7/);
  assert.match(html.rampeNeu, /noch nicht aussagekräftig/);
  assert.doesNotMatch(html.rampeNeu, /über dem Maximum/);
  // Auch die Farbe der Zahl ist ein Urteil.
  const farbe = (h) => /text-(ink|amber-700|red-\d+)\b[^"]*">\+9\.4</.exec(h)?.[1];
  assert.deepEqual([farbe(html.rampe), farbe(html.rampeNeu)], ["amber-700", "ink"]);
});
