// Reichweite der Ueberlastungs-MASSNAHME (lib/massnahmeHorizont.ts) — im
// Kontext und hart in der proaktiven Werkzeug-Runde.
//
// Der Anlass, 30.10.2026: REDUZIEREN mit "die naechste harte Einheit eine
// Stufe herunterstufen". Die naechste harte Einheit in Fynns Plan war der
// Schwellenlauf am Sa 14.11. — 15 Tage weg, hinter einer ganzen geplanten
// Entlastungswoche. Die Nachricht nach seiner Radrunde stufte ihn herunter und
// pinnte den Tag ("vereinbart"), obwohl Fynn nichts vereinbart hatte.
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
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const H = await import("../lib/massnahmeHorizont.ts");
const { proaktiveWerkzeugRunde, PROAKTIV_WERKZEUG_HINWEIS } = await import("../lib/proaktivRunde.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { inArray } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

// Fynns Plan, wie er am 30.10. in der Produktion stand (Titel und Typ).
const FYNN_PLAN = [
  ["2026-10-30", "Lockeres Rad vor dem Heimspiel (Fahrtspiel im Z2-Deckel)", "z1z2"],
  ["2026-10-31", "Ruhetag nach dem Heimspiel", "ruhe"],
  ["2026-11-01", "Lockeres Ausspulen (gleichmässig)", "z1z2"],
  ["2026-11-02", "Lockeres Rad (Kadenz-Blöcke) — Deload-Start", "z1z2"],
  ["2026-11-03", "Lockeren Lauf (Antritte am Ende) statt Fussballtraining", "z1z2"],
  ["2026-11-04", "Lockeres Rad (Fahrtspiel im Z2-Deckel)", "z1z2"],
  ["2026-11-05", "Kraft In-Season-Erhalt (Deload)", "kraft"],
  ["2026-11-06", "Lockeres Ausspulen (gleichmässig) — Deload", "z1z2"],
  ["2026-11-07", "Lockeres Rad (Kadenz-Blöcke) — Deload", "z1z2"],
  ["2026-11-08", "Lockeres Ausspulen (Antritte am Ende) — Deload-Ende", "z1z2"],
  ["2026-11-09", "Lockeres Rad (Fahrtspiel im Z2-Deckel)", "z1z2"],
  ["2026-11-10", "Grundlage locker", "z1z2"],
  ["2026-11-11", "Matchli (freiwillig) (fix)", "fix"],
  ["2026-11-12", "Ruhetag", "ruhe"],
  ["2026-11-13", "Lockeres Ausspulen", "z1z2"],
  ["2026-11-14", "Schwellenlauf", "schwelle"],
  ["2026-11-15", "Longrun locker", "z1z2"],
].map(([date, title, sessionTyp]) => ({ date, title, sessionTyp, detail: "" }));

test("30.10.: in Fynns Reichweite steht keine harte Einheit — der Schwellenlauf am 14.11. gehoert nicht dazu", () => {
  assert.equal(H.letzterMassnahmeTag("2026-10-30"), "2026-11-05");
  assert.deepEqual(H.harteEinheitenImHorizont(FYNN_PLAN, "2026-10-30"), []);
  const zeile = H.massnahmeReichweite(FYNN_PLAN, "2026-10-30");
  assert.match(zeile, /heute bis 2026-11-05/);
  assert.match(zeile, /keine harte Einheit/);
  assert.doesNotMatch(zeile, /2026-11-14/);
  // Eine Woche spaeter faellt er hinein.
  assert.deepEqual(H.harteEinheitenImHorizont(FYNN_PLAN, "2026-11-08").map((d) => d.date), ["2026-11-14"]);
});

test("ohne gesetzten Typ zaehlt der Titel (Intervalle = hart, Rueckfall wie im Gate)", () => {
  const plan = [{ date: "2026-11-02", title: "6×800 m Intervalle", detail: "" }, { date: "2026-11-03", title: "Lockerer Lauf", detail: "" }];
  assert.deepEqual(H.harteEinheitenImHorizont(plan, "2026-11-01").map((d) => d.date), ["2026-11-02"]);
});

test("begrenzeProaktivePlanAenderung: zu weit weg, unpin, vereinbart, jedeWoche und fixFaelltAus", () => {
  const { input, abgelehnt } = H.begrenzeProaktivePlanAenderung(
    {
      operations: [
        { action: "set", date: "2026-11-14", title: "Lockerer Lauf statt Schwellenlauf", detail: "45 Min", vereinbart: true },
        { action: "set", date: "2026-11-01", title: "Lockerer Lauf", detail: "35 Min", vereinbart: true, jedeWoche: true, fixFaelltAus: true },
        { action: "move", date: "2026-11-03", toDate: "2026-11-10" },
        { action: "unpin", date: "2026-11-02" },
        { action: "pin", date: "2026-11-02" },
      ],
    },
    "2026-10-30",
  );
  assert.equal(input.operations.length, 1);
  assert.deepEqual(input.operations[0], { action: "set", date: "2026-11-01", title: "Lockerer Lauf", detail: "35 Min", vereinbart: false }, "ungefragt heisst ausdruecklich vereinbart=false: move und clear pinnen sonst");
  assert.equal(abgelehnt.length, 4);
  assert.match(abgelehnt[0], /2026-11-14: NICHT geaendert/);
  assert.match(abgelehnt[1], /2026-11-10: NICHT geaendert/, "auch das Zieldatum eines move zaehlt");
  assert.match(abgelehnt[2], /Abmachung/);
  assert.match(abgelehnt[3], /nur, wenn er das im Gespraech so will/, "festgehalten wird, was ER so lassen will");
  assert.equal(H.begrenzeProaktivePlanAenderung(null, "2026-10-30").input.operations.length, 0);
});

test("proaktive Runde: der Tag in zwei Wochen erreicht das Werkzeug nie, der nahe ohne Pin", async () => {
  const heute = todayIsoZurich();
  const weit = shiftIsoDate(heute, 15);
  const nah = shiftIsoDate(heute, 2);
  const gesehen = [];
  let runde = 0;
  const aufruf = async () => {
    runde += 1;
    if (runde === 1) {
      return {
        content: [
          { type: "tool_use", id: "t1", name: "edit_planned_workouts", input: { operations: [{ action: "set", date: weit, title: "Lockerer Lauf statt Schwellenlauf", detail: "45 Min", vereinbart: true }] } },
          { type: "tool_use", id: "t2", name: "edit_planned_workouts", input: { operations: [{ action: "set", date: nah, title: "Lockerer Lauf", detail: "40 Min", vereinbart: true }] } },
        ],
        stop_reason: "tool_use",
        usage: {},
        model: "test",
      };
    }
    return { content: [{ type: "text", text: "Gute Einheit." }], stop_reason: "end_turn", usage: {}, model: "test" };
  };
  const dispatch = async (_uid, t) => {
    gesehen.push(t.input);
    return "ok";
  };
  const ergebnis = await proaktiveWerkzeugRunde({
    userId: randomUUID(), label: "post-workout", model: "test", maxTokens: 100, system: "s",
    messages: [{ role: "user", content: "x" }], aufruf, dispatch,
  });
  assert.equal(ergebnis.text, "Gute Einheit.");
  assert.equal(gesehen.length, 1, "nur der nahe Tag geht an das Werkzeug");
  assert.equal(gesehen[0].operations[0].date, nah);
  assert.equal(gesehen[0].operations[0].vereinbart, false, "aus einer ungefragten Nachricht wird nie gepinnt — ausdruecklich false, denn move und clear pinnen ohne Angabe");
  assert.match(PROAKTIV_WERKZEUG_HINWEIS, /REICHWEITE/);
});

// ── Im echten Kontext ───────────────────────────────────────────────────────

const konten = [];
after(async () => {
  if (konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

async function kontext(plan, roughPlan) {
  const [u] = await db.insert(users).values({ email: `reichweite-${randomUUID()}@example.invalid`, name: "Fynn" }).returning({ id: users.id });
  konten.push(u.id);
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  const profile = await repo.getAthleteProfile(u.id);
  // HRV zwei Tage deutlich unter der eigenen Norm UND Ruhepuls zwei Tage
  // hoch: das starke Signal aus 5.2 — die Pruefung steht damit auf REDUZIEREN.
  const heute = todayIsoZurich();
  const healthDays = Array.from({ length: 42 }, (_, i) => ({
    date: shiftIsoDate(heute, -i),
    restingHr: i < 2 ? 56 : 45,
    restingHrMethod: "device",
    hrv: i < 2 ? 55 : i % 2 ? 78 : 82,
    sleepHours: 8,
  }));
  return buildAthleteContext({
    profile, memory: [], activities: [], healthDays, zyklusTage: [], races: [], plan, roughPlan, compact: true, mahlzeitenFenster: [],
  });
}

const einheit = (tage, title, sessionTyp) => {
  const date = shiftIsoDate(todayIsoZurich(), tage);
  return { date, day: "Mo", title, detail: "", sessionTyp, herkunft: "coach" };
};

test("Kontext: bei REDUZIEREN steht die Reichweite unter der MASSNAHME, mit der nahen harten Einheit und ohne die ferne", async () => {
  const text = await kontext([einheit(0, "Lockerer Lauf", "z1z2"), einheit(3, "Intervalle 5×3 Min", "hit")], [einheit(14, "Schwellenlauf 3×10 Min", "schwelle")]);
  const block = text.split("## Ueberlastung (gerechnet)")[1]?.split("\n## ")[0] ?? "";
  assert.match(block, /REDUZIEREN/, block);
  assert.match(block, /REICHWEITE DER MASSNAHME/);
  assert.match(block, /Intervalle 5×3 Min/);
  assert.doesNotMatch(block, /Schwellenlauf 3×10 Min/);
});

test("Kontext: steht in der Reichweite keine harte Einheit, sagt der Block, dass nichts herunterzustufen ist", async () => {
  const text = await kontext([einheit(0, "Lockerer Lauf", "z1z2"), einheit(2, "Ruhetag", "ruhe")], [einheit(15, "Schwellenlauf", "schwelle")]);
  const block = text.split("## Ueberlastung (gerechnet)")[1]?.split("\n## ")[0] ?? "";
  assert.match(block, /REDUZIEREN/, block);
  assert.match(block, /keine harte Einheit, es gibt also nichts herunterzustufen/);
  assert.doesNotMatch(block, /Schwellenlauf/);
});
