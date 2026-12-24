// Die Schreibwege des Plans nach dem Audit vom 10.11.2026 (Planerstellung):
//
//   K-3  eine verschobene Einheit wurde nie gepinnt — die naechste Neuplanung
//        konnte sie zurueckdrehen ("holst du nach" blieb nirgends stehen);
//   S-1  "move" loeschte am Zieltag still, auch eine vereinbarte Einheit (seit R-148, 24.12.2026,
//        loescht es dort gar nichts mehr);
//   S-3  zwei Nachfass-Texte widersprachen sich ("clear + set" gegen "move");
//   S-4  "clear" pinnte auch ungefragte Aenderungen des Coachs;
//   K-7  "90 s Pause" im detail machte aus Kraft eine Ruhezeile;
//   R-1  Loeschen und Einfuegen ohne Transaktion — wirft das Einfuegen, ist der
//        Plan ab heute weg;
//   S-3  das Edit-Werkzeug pruefte nach einer Aenderung keine Woche.
import { test } from "node:test";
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

const { sessionTypAusText } = await import("../lib/gating.ts");
const { PLAN_NACHFASSEN } = await import("../lib/engines/planAbsicht.ts");
const { begrenzeProaktivePlanAenderung } = await import("../lib/massnahmeHorizont.ts");
const { todayIsoZurich, shiftIsoDate, wochenMontag } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();
const TAG = (n) => shiftIsoDate(HEUTE, n);

let db, users, athleteProfiles, plannedWorkouts, eq, and, executePlanEditTool, replacePlannedWorkouts;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts"));
  ({ eq, and } = await import("drizzle-orm"));
  ({ executePlanEditTool } = await import("../lib/planEditTool.ts"));
  ({ replacePlannedWorkouts } = await import("../lib/repo.ts"));
}

async function konto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `schreibweg-${id}@test.invalid`, name: "Schreibweg" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));
const zeilen = (id, datum) => db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, id), eq(plannedWorkouts.date, datum)));
const sae = (id, datum, o = {}) =>
  db.insert(plannedWorkouts).values({
    userId: id,
    date: datum,
    day: "Mo",
    slot: "ganztags",
    title: o.title ?? "Longrun",
    detail: o.detail ?? "90 Min locker",
    durationMin: 90,
    sessionTyp: o.sessionTyp ?? "z1z2",
    herkunft: "coach",
    pinned: o.pinned ?? false,
  });

test("move: die verschobene Einheit ist vereinbart — ausser der Coach sagt ausdruecklich false", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    await sae(id, TAG(2));
    const antwort = await executePlanEditTool(id, { operations: [{ action: "move", date: TAG(2), toDate: TAG(3) }] });
    const nach = await zeilen(id, TAG(3));
    assert.equal(nach.length, 1);
    assert.equal(nach[0].pinned, true, "ohne Pin dreht die naechste Neuplanung den Longrun zurueck");
    assert.match(antwort, /vereinbart: Neuplanungen lassen ihn stehen/);

    // Ein Umbau ohne Wunsch des Athleten bleibt ungepinnt.
    await sae(id, TAG(5));
    await executePlanEditTool(id, { operations: [{ action: "move", date: TAG(5), toDate: TAG(6), vereinbart: false }] });
    assert.equal((await zeilen(id, TAG(6)))[0].pinned, false);
  } finally {
    await weg(id);
  }
});

test("move: am Ziel wird nichts geloescht — vereinbart oder nicht, die Antwort nennt die Aufrufe", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    await sae(id, TAG(2), { title: "Longrun" });
    await sae(id, TAG(3), { title: "Match Samstag", pinned: true });
    const antwort = await executePlanEditTool(id, { operations: [{ action: "move", date: TAG(2), toDate: TAG(3) }] });
    assert.match(antwort, /^Nichts geändert/);
    assert.match(antwort, /dort steht eine vereinbarte Einheit \("Match Samstag"\)/);
    assert.match(antwort, new RegExp(`'swap' mit date ${TAG(2)} und toDate ${TAG(3)}`));
    assert.equal((await zeilen(id, TAG(2)))[0].title, "Longrun", "nichts verschoben");
    assert.equal((await zeilen(id, TAG(3)))[0].title, "Match Samstag");

    await sae(id, TAG(5), { title: "Lockerer Lauf" });
    await sae(id, TAG(6), { title: "Rad locker" });
    const zwei = await executePlanEditTool(id, { operations: [{ action: "move", date: TAG(5), toDate: TAG(6) }] });
    assert.match(zwei, /dort steht schon eine Einheit \("Rad locker"\)/);
    assert.deepEqual([(await zeilen(id, TAG(5)))[0].title, (await zeilen(id, TAG(6)))[0].title], ["Lockerer Lauf", "Rad locker"], "R-148: niemand hat gesagt, dass das Rad weg soll");
  } finally {
    await weg(id);
  }
});

test("clear: der Ruhetag ist vereinbart, wenn der Athlet es wollte — und nicht, wenn der Coach von sich aus streicht", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    await sae(id, TAG(2));
    await executePlanEditTool(id, { operations: [{ action: "clear", date: TAG(2) }] });
    const athlet = await zeilen(id, TAG(2));
    assert.equal(athlet[0].sessionTyp, "ruhe");
    assert.equal(athlet[0].pinned, true, "Wunsch des Athleten: die Neuplanung darf den Tag nicht wieder befuellen");

    await sae(id, TAG(4));
    await executePlanEditTool(id, { operations: [{ action: "clear", date: TAG(4), vereinbart: false }] });
    assert.equal((await zeilen(id, TAG(4)))[0].pinned, false, "S-4: ein ungefragter Ruhetag ueberlebt keine Neuplanung");
  } finally {
    await weg(id);
  }
});

test("replacePlannedWorkouts ist atomar: wirft das Einfuegen, bleibt der Plan stehen", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    await sae(id, TAG(2), { title: "Alter Plan" });
    await sae(id, TAG(3), { title: "Vereinbart", pinned: true });
    await assert.rejects(() =>
      replacePlannedWorkouts(
        id,
        // title null: planTexteIntern wirft IM Rumpf der Transaktion, nach dem Loeschen.
        [{ date: TAG(2), day: "Mo", title: null, detail: "x" }],
        HEUTE,
      ),
    );
    assert.equal((await zeilen(id, TAG(2)))[0].title, "Alter Plan", "R-1: das Loeschen wurde zurueckgerollt");
    assert.equal((await zeilen(id, TAG(3))).length, 1);

    // Der Normalfall ersetzt weiter, und der Pin bleibt.
    await replacePlannedWorkouts(id, [{ date: TAG(2), day: "Mo", title: "Neuer Plan", detail: "x" }, { date: TAG(3), day: "Di", title: "Ueberschrieben?", detail: "x" }], HEUTE);
    assert.equal((await zeilen(id, TAG(2)))[0].title, "Neuer Plan");
    assert.equal((await zeilen(id, TAG(3)))[0].title, "Vereinbart", "ein vereinbarter Slot wird nicht ersetzt");
  } finally {
    await weg(id);
  }
});

test("der proaktive Pfad reicht ausdruecklich vereinbart=false an move und clear", () => {
  const { input } = begrenzeProaktivePlanAenderung(
    { operations: [{ action: "move", date: TAG(1), toDate: TAG(2), vereinbart: true }, { action: "clear", date: TAG(2) }] },
    HEUTE,
  );
  assert.deepEqual(input.operations.map((o) => o.vereinbart), [false, false]);
});

test("sessionTypAusText: Pause im TITEL macht einen Ruhetag, Pause im detail einer Krafteinheit nicht (K-7)", () => {
  assert.equal(sessionTypAusText("Kraft Ganzkoerper", "5x5 Kniebeuge, 90 s Pause zwischen den Saetzen"), "kraft");
  assert.equal(sessionTypAusText("Athletik", "Pause 2 Min, Rest of the session locker"), "kraft");
  assert.equal(sessionTypAusText("Ruhetag", ""), "ruhe");
  assert.equal(sessionTypAusText("Pause", "frei"), "ruhe");
  assert.equal(sessionTypAusText("Regeneration", "Heute ist Ruhetag, nur Mobility"), "ruhe", "ein ausdrueckliches Ruhetag im Text zaehlt");
  assert.equal(sessionTypAusText("Lockerer Lauf", "45 Min, 1 Min Pause nach jedem Kilometer"), "z1z2");
});

test("die Nachfass-Texte widersprechen sich nicht mehr: Verschieben heisst move", () => {
  assert.match(PLAN_NACHFASSEN, /Verschieben = 'move'/);
  assert.doesNotMatch(PLAN_NACHFASSEN, /'clear' am alten Datum/, "clear hinterliess einen gepinnten Ruhetag statt einer verschobenen Einheit");
});

test("das Edit-Werkzeug prueft die Woche: wer die einzige Kraft einer ausgeplanten Woche streicht, liest es in der Rueckmeldung (S-3)", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    // Die naechste Kalenderwoche, Montag bis Sonntag — sie liegt an jedem Tag ganz in der Zukunft.
    const mo = shiftIsoDate(wochenMontag(HEUTE), 7);
    for (let i = 0; i < 7; i++) {
      await sae(id, shiftIsoDate(mo, i), i === 2 ? { title: "Kraft", detail: "Ganzkoerper", sessionTyp: "kraft" } : { title: "Grundlage", detail: "locker" });
    }
    // Ein Umbau an einem anderen Tag laesst die Woche in Ruhe: sie hat ihre Kraft.
    const ruhig = await executePlanEditTool(id, { operations: [{ action: "set", date: shiftIsoDate(mo, 1), title: "Lockerer Lauf", detail: "45 Min", sessionTyp: "z1z2" }] });
    assert.match(ruhig, /Direkt im Trainingsplan geändert/);
    assert.doesNotMatch(ruhig, /fehlt einer Woche die Kraft/);

    const antwort = await executePlanEditTool(id, { operations: [{ action: "clear", date: shiftIsoDate(mo, 2) }] });
    assert.match(antwort, /ACHTUNG, nach dieser Aenderung fehlt einer Woche die Kraft/);
    assert.match(antwort, /keine Krafteinheit geplant/);
    assert.match(antwort, /Nenn ihm den Tag dieser Woche, auf den du die Krafteinheit legen würdest, und trag sie nach seinem Ja ein/);

    // Hat der Athlet fuer diese Woche bewusst keine Kraft vereinbart, ist es keine Luecke.
    await db
      .update(athleteProfiles)
      .set({ trainingSkeleton: { eintraege: [], wochenregeln: [{ typ: "kraft", min: 0, bis: shiftIsoDate(mo, 6), grund: "Knie" }] } })
      .where(eq(athleteProfiles.userId, id));
    const pause = await executePlanEditTool(id, { operations: [{ action: "set", date: shiftIsoDate(mo, 4), title: "Lockerer Lauf", detail: "40 Min", sessionTyp: "z1z2" }] });
    assert.doesNotMatch(pause, /fehlt einer Woche die Kraft/);
  } finally {
    await weg(id);
  }
});

test("Pflichtfeld Arbeitszeit (6.4): das Werkzeug schreibt eine harte Einheit ohne arbeitMin nicht — mit Zahl schon", { skip: !LOKAL }, async () => {
  const id = await konto();
  try {
    const tag = TAG(4);
    await sae(id, tag, { title: "Grundlage", detail: "45 Min locker" });
    const ohne = await executePlanEditTool(id, {
      operations: [{ action: "set", date: tag, title: "Schwellenlauf", detail: "3x8 Min an der Schwelle", durationMin: 55, sessionTyp: "schwelle" }],
    });
    assert.match(ohne, /Nichts geändert für/);
    assert.match(ohne, /es fehlt arbeitMin/);
    const [vorher] = await zeilen(id, tag);
    assert.equal(vorher.title, "Grundlage", "ohne Zahl bleibt die alte Zeile stehen");

    await executePlanEditTool(id, {
      operations: [{ action: "set", date: tag, title: "Schwellenlauf", detail: "3x8 Min an der Schwelle", durationMin: 55, arbeitMin: 24, sessionTyp: "schwelle" }],
    });
    const [danach] = await zeilen(id, tag);
    assert.deepEqual([danach.title, danach.sessionTyp, danach.arbeitMin], ["Schwellenlauf", "schwelle", 24]);
  } finally {
    await weg(id);
  }
});

test("Pflichtfeld Arbeitszeit (6.4): Neuaufbau und Nachtlauf zaehlen eine harte Einheit ohne Zahl fuer ihren zweiten Versuch", async () => {
  const { ohneArbeitszeit } = await import("../lib/reiz.ts");
  const vorschlag = [
    { date: TAG(1), title: "Locker", detail: "45 Min", sessionTyp: "z1z2", arbeitMin: null },
    { date: TAG(2), title: "Schwellenlauf", detail: "3x8 Min", sessionTyp: "schwelle", arbeitMin: null },
    { date: TAG(3), title: "VO2max", detail: "4x4 Min", sessionTyp: "hit", arbeitMin: 16 },
    { date: TAG(4), title: "Motocross Training", detail: "4 Motos", sessionTyp: "hit", arbeitMin: null },
    { date: TAG(5), title: "Intervalle", detail: "30/15", sessionTyp: "hit", arbeitMin: "zwanzig" },
  ];
  const texte = ohneArbeitszeit(vorschlag);
  assert.equal(texte.length, 2, JSON.stringify(texte));
  assert.ok(texte[0].startsWith(`${TAG(2)} "Schwellenlauf": harte Einheit (schwelle) ohne arbeitMin`), texte[0]);
  assert.ok(texte[1].startsWith(`${TAG(5)} "Intervalle"`), "eine unlesbare Zahl ist keine Zahl");
  // Die MX-Moto hat keine Dosis; eine lockere Einheit keine Arbeitszeit.
  assert.equal(texte.some((t) => /Motocross|Locker/.test(t)), false);

  // Verdrahtet: der Neuaufbau (auch als Wochenplanung) zaehlt nur, was geschrieben wird
  // (nach den vereinbarten Tagen). Den Nachtlauf mit seiner eigenen Zaehlung gibt es
  // seit dem 12.11.2026 nicht mehr.
  const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /\.\.\.ohneArbeitszeit\(verschmelzeMitPins\(r\.workouts, gepinnt\)\)/);
});
