// Reichweite der Ueberlastungs-MASSNAHME (lib/massnahmeHorizont.ts) — im
// Kontext und hart in der proaktiven Werkzeug-Runde.
//
// Seit dem 25.12.2026 fuehrt der Code sie aus, einmal fuer sieben Tage (R-128,
// lib/lastpruefungAblauf.ts); der Kontext sagt nur noch, was gilt.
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
const K = await import("../lib/lastKuerzung.ts");
const { proaktiveWerkzeugRunde, PROAKTIV_WERKZEUG_HINWEIS } = await import("../lib/proaktivRunde.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { inArray } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { shiftIsoDate, todayIsoZurich, wochenMontag } = await import("../lib/time.ts");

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

/** Was die Lastpruefung von `heute` aus an harten Einheiten bewegen darf (Dichte, dann Intensitaet). */
const anHarten = (heute, plan = FYNN_PLAN) => {
  const k = { von: shiftIsoDate(heute, 1), bis: H.letzterMassnahmeTag(heute), gemachtProTag: new Map(), istFest: () => false };
  const mitText = plan.map((z) => (z.sessionTyp === "schwelle" ? { ...z, detail: "3×10 Min an der Schwelle, 3 Min Trabpause.", durationMin: 60 } : z));
  return [...K.spaeterVersuche(mitText, k).map((v) => v.zeile.date), ...[K.eineWenigerIn(mitText, k)].flatMap((v) => (v ? [v.zeile.date] : []))];
};

test("30.10.: in Fynns Reichweite steht keine harte Einheit — der Schwellenlauf am 14.11. gehoert nicht dazu", () => {
  assert.equal(H.letzterMassnahmeTag("2026-10-30"), "2026-11-05");
  assert.deepEqual(anHarten("2026-10-30"), []);
  // Eine Woche spaeter faellt er hinein.
  assert.ok(anHarten("2026-11-08").length > 0 && anHarten("2026-11-08").every((d) => d === "2026-11-14"));
});

test("ohne gesetzten Typ ruehrt die Lastpruefung nichts an: weder als harte noch als lockere Einheit", () => {
  const plan = [{ date: "2026-11-02", title: "3×10 Min Intervalle", detail: "3×10 Min zügig.", durationMin: 60 }, { date: "2026-11-03", title: "Lockerer Lauf", detail: "60 Min locker.", durationMin: 60 }];
  assert.deepEqual(anHarten("2026-11-01", plan), []);
  const k = { von: "2026-11-02", bis: "2026-11-07", gemachtProTag: new Map(), istFest: () => false };
  assert.deepEqual(K.kuerzeUmfang(plan, k).zeilen, plan);
});

test("eine Massnahme gilt sieben Tage und einmal: der Coach liest, was gemacht wurde und bis wann", () => {
  const m = { am: "2026-10-30", bis: H.letzterMassnahmeTag("2026-10-30"), grund: "Deine Form fällt seit über 7 Tagen (heute -31).", was: 'kuerzer ist So 01.11. "Lockeres Ausspulen" (45 Min)', geaendert: true };
  assert.equal(H.laufendeMassnahme(m, "2026-10-29"), null);
  assert.equal(H.laufendeMassnahme(m, "2026-10-30"), m);
  assert.equal(H.laufendeMassnahme(m, "2026-11-05"), m);
  assert.equal(H.laufendeMassnahme(m, "2026-11-06"), null, "danach entscheiden neue Werte");
  // Auch wenn die Werte wieder gut sind: die kuerzeren Einheiten stehen noch im Plan, und er fragt danach.
  for (const faellig of [true, false]) {
    const stand = H.massnahmeStand(m, "2026-11-03", faellig);
    assert.match(stand, /am 2026-10-30 einmal ausgefuehrt, gilt bis 2026-11-05/);
    assert.match(stand, /heute -31/);
    assert.match(stand, /Lockeres Ausspulen/);
    assert.match(stand, /kommt nichts dazu/);
  }
  assert.match(H.massnahmeStand(m, "2026-11-06", true), /noch nicht ausgefuehrt/);
  assert.match(H.massnahmeStand(null, "2026-11-06", true), /Sag bis dahin nicht, es sei schon etwas geaendert/);
  assert.equal(H.massnahmeStand(m, "2026-11-06", false), "");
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

async function kontext(plan, roughPlan, dazu = {}, bestaetigteWochen = [], schlecht = [0, 1]) {
  const [u] = await db.insert(users).values({ email: `reichweite-${randomUUID()}@example.invalid`, name: "Fynn" }).returning({ id: users.id });
  konten.push(u.id);
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  const profile = await repo.getAthleteProfile(u.id);
  // HRV zwei Tage deutlich unter der eigenen Norm UND Ruhepuls zwei Tage
  // hoch: das starke Signal aus 5.2 — die Pruefung steht damit auf REDUZIEREN.
  // `schlecht`: welche Tage das sind, von heute zurueck gezaehlt.
  const heute = todayIsoZurich();
  const healthDays = Array.from({ length: 42 }, (_, i) => ({
    date: shiftIsoDate(heute, -i),
    restingHr: schlecht.includes(i) ? 56 : 45,
    restingHrMethod: "device",
    hrv: schlecht.includes(i) ? 55 : i % 2 ? 78 : 82,
    sleepHours: 8,
  }));
  return buildAthleteContext({
    profile: { ...profile, planPhaseLabel: "Grundlage", ...dazu }, memory: [], activities: [], healthDays, zyklusTage: [], races: [], bestaetigteWochen, plan, roughPlan, compact: true, mahlzeitenFenster: [],
  });
}

const einheit = (tage, title, sessionTyp) => {
  const date = shiftIsoDate(todayIsoZurich(), tage);
  return { date, day: "Mo", title, detail: "", sessionTyp, herkunft: "coach" };
};

const PLAN_NAH_UND_FERN = [[einheit(0, "Lockerer Lauf", "z1z2"), einheit(3, "Intervalle 5×3 Min", "hit")], [einheit(14, "Schwellenlauf 3×10 Min", "schwelle")]];
const blockAus = (text) => text.split("## Ueberlastung (gerechnet)")[1]?.split("\n## ")[0] ?? "";

test("Kontext: bei REDUZIEREN kuerzt die Lastpruefung, der Coach stuft keine Einheit herunter, auch keine ferne", async () => {
  const block = blockAus(await kontext(...PLAN_NAH_UND_FERN));
  assert.match(block, /REDUZIEREN/, block);
  assert.match(block, /Die Lastpruefung nimmt dafuer selbst Last aus dem Plan, EINMAL fuer sieben Tage/);
  assert.match(block, /Du aenderst deswegen am Plan NICHTS/);
  assert.match(block, /STAND DER MASSNAHME: noch nicht ausgefuehrt/);
  assert.doesNotMatch(block, /Intervalle 5×3 Min|Schwellenlauf 3×10 Min/, "keine Einheit steht als Kandidat da");
});

test("Kontext: ist die Massnahme ausgefuehrt, steht da, was geaendert ist und bis wann", async () => {
  const heute = todayIsoZurich();
  const lastMassnahme = { am: heute, bis: H.letzterMassnahmeTag(heute), grund: "Deine HRV liegt tief.", was: 'kuerzer ist "Lockerer Lauf" (45 Min)', geaendert: true };
  const block = blockAus(await kontext(...PLAN_NAH_UND_FERN, { lastMassnahme }));
  assert.match(block, /einmal ausgefuehrt, gilt bis/, block);
  assert.match(block, /kuerzer ist "Lockerer Lauf" \(45 Min\)/);
  assert.doesNotMatch(block, /noch nicht ausgefuehrt/);
});

test("Kontext: eine Frage der Lastpruefung verfaellt mit ihrem Grund, nicht mit der Erholung seither", async () => {
  const heute = todayIsoZurich();
  const massnahme = (am, geaendert = false) => ({ lastMassnahme: { am, bis: H.letzterMassnahmeTag(am), grund: "Deine HRV liegt tief.", was: "nichts geaendert, frag ihn einmal, ob er trotzdem kuerzen will", geaendert } });
  const stand = async (...rest) => blockAus(await kontext(...PLAN_NAH_UND_FERN, ...rest)).split("\n").find((z) => z.includes("STAND DER MASSNAHME")) ?? "";
  // Auffaellig sind hier heute und gestern: am Tag davor gab es den Grund nicht.
  assert.match(await stand(massnahme(heute)), /frag ihn einmal, ob er trotzdem kuerzen will/);
  assert.doesNotMatch(await stand(massnahme(shiftIsoDate(heute, -2))), /frag ihn einmal/);
  assert.match(await stand(massnahme(shiftIsoDate(heute, -2), true)), /einmal ausgefuehrt, gilt bis/, "was sie geaendert hat, gilt die ganzen sieben Tage");
  // Wer sich erholt hat, hatte den Grund trotzdem: auffaellig waren der dritte und vierte Tag zurueck.
  const erholt = await kontext(...PLAN_NAH_UND_FERN, massnahme(shiftIsoDate(heute, -3)), [], [3, 4]);
  assert.doesNotMatch(blockAus(erholt), /REDUZIEREN/);
  assert.match(erholt, /frag ihn einmal, ob er trotzdem kuerzen will/);
});

test("nurGefragt: nur eine laufende Massnahme, die am Plan nichts geaendert hat", () => {
  const m = { am: "2026-11-02", bis: "2026-11-08", grund: "", was: "", geaendert: false };
  assert.equal(H.nurGefragt(m, "2026-11-08"), m);
  assert.deepEqual([H.nurGefragt(m, "2026-11-09"), H.nurGefragt({ ...m, geaendert: true }, "2026-11-03"), H.nurGefragt(null, "2026-11-03")], [null, null, null]);
});

test("Kontext: nimmt die Lastpruefung in dieser Woche nichts von sich aus, sagt der Coach das auch so", async () => {
  // Er fragt, ob sein Ja zur vollen Woche haelt. «Das laeuft automatisch» waere falsch.
  const montag = wochenMontag(todayIsoZurich());
  const naechster = shiftIsoDate(montag, 7);
  const woche = (m) => [{ montag: m, minuten: 260, jeSportart: {}, zeilen: [] }];
  const skelett = (x) => ({ trainingSkeleton: { eintraege: [], gesetztAm: montag, quelle: "chat", ...x } });
  const stand = async (dazu, bestaetigteWochen = []) => blockAus(await kontext(...PLAN_NAH_UND_FERN, dazu, bestaetigteWochen)).split("\n").find((z) => z.includes("STAND DER MASSNAHME")) ?? "";
  assert.match(await stand({}), /Der Code macht es bei der naechsten Lastpruefung/);
  assert.match(await stand({}, woche(montag)), /nimmt die Lastpruefung auch nichts von sich aus heraus, denn er hat ihren Umfang nach deiner Rueckfrage so bestaetigt\. .*Sag nicht, es laufe automatisch/);
  assert.match(await stand({}, woche(naechster)), /Der Code macht es/, "die Woche danach ist nicht diese");
  assert.match(await stand(skelett({ festeRegeln: [{ id: "frag", art: "rueckfrage" }] })), /denn er will gefragt werden, bevor etwas gekuerzt wird/);
  assert.match(await stand(skelett({ makroplan: { am: montag, wochen: [{ montag, stunden: 5, von: "athlet" }] } })), /denn ihr Umfang ist so vorgegeben/);
});

test("Kontext: ohne einen Plan des Coachs verspricht der Block keine Kuerzung", async () => {
  // Die Lastpruefung laeuft nur an einem Plan, den der Coach gebaut hat (laufLastpruefung).
  assert.doesNotMatch(blockAus(await kontext(...PLAN_NAH_UND_FERN, { planPhaseLabel: null })), /STAND DER MASSNAHME/);
});
