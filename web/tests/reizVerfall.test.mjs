// Validator 30, zweiter Halbsatz: ein verfallener Reiz steht mit Grund im Aenderungsprotokoll
// (lib/reizVerfall.ts, lib/planProtokoll.ts).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { istWochenReiz, ohnePartner, verfallAus, verfallOhnePlatz, verfallTexte } from "../lib/reizVerfall.ts";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

// Mo 05.10. bis So 11.10.2026, danach die naechste Woche.
const [MO, DI, MI, DO, FR, SA, SO, MO2, DI2] = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11", "2026-10-12", "2026-10-13"];
const z = (date, sessionTyp, title, mehr = {}) => ({ date, slot: "ganztags", title, detail: "x", sessionTyp, durationMin: 60, arbeitMin: null, startTime: null, herkunft: "coach", ...mehr });
const hit = (date, mehr = {}) => z(date, "hit", "VO2max-Intervalle", { arbeitMin: 16, ...mehr });
const schwelle = (date, mehr = {}) => z(date, "schwelle", "Schwellenlauf", { arbeitMin: 24, ...mehr });
const locker = (date, mehr = {}) => z(date, "z1z2", "Lockerer Dauerlauf", mehr);
const u = (vorher, nachher) => ({ art: vorher && nachher ? (vorher.date === nachher.date ? "geaendert" : "verschoben") : vorher ? "entfernt" : "neu", vorher, nachher });
const texte = (liste, k = { ab: MO }) => [...verfallTexte(liste, k).values()];

test("Was ein Reiz der Woche ist: Schwelle und HIT mit Dosis, jeder Fahrtag — nicht Kraft, nicht Ruhe", () => {
  assert.equal(istWochenReiz(hit(DI)), true);
  assert.equal(istWochenReiz(schwelle(DI)), true);
  assert.equal(istWochenReiz(schwelle(DI, { arbeitMin: 6 })), false, "unter der Mindestdosis faerbt sie nur");
  assert.equal(istWochenReiz(z(SA, "fix", "Motocross Moto-Serie")), true);
  assert.equal(istWochenReiz(z(SA, "ruhe", "Ruhetag — Motocross abgesagt")), false);
  assert.equal(istWochenReiz(z(DI, "kraft", "Kraft für Motocross")), false);
  assert.equal(istWochenReiz(locker(DI)), false);
});

test("Welche fehlt, haengt nicht an der Schreibweise: «Huegelsprints» und «Hügelsprints» sind dieselbe Einheit", () => {
  const vorher = [hit(DI), hit(DO, { title: "Huegelsprints" })];
  assert.deepEqual(ohnePartner(vorher, [hit(FR, { title: "Hügelsprints" })]).map((x) => x.title), ["VO2max-Intervalle"]);
  assert.deepEqual(ohnePartner([hit(DI, { title: "Huegelsprints" }), hit(DO, { title: "Hügelsprints" })], [hit(DO, { title: "Huegelsprints" })]).map((x) => x.date), [DI], "der Tag entscheidet zuerst");
});

test("Verschoben ist nicht verfallen: in derselben Woche steht der Reiz an einem anderen Tag", () => {
  assert.deepEqual(texte([u(hit(DI), hit(DO))]), []);
  // Derselbe Tausch aus dem Neuaufbau: zwei geaenderte Tage, neue Zeilen, anderer Titel.
  assert.deepEqual(texte([u(hit(DI), locker(DI)), u(locker(DO), hit(DO, { title: "5×4 Min bergauf" }))]), []);
  // Am selben Tag eine andere harte Einheit.
  assert.deepEqual(texte([u(hit(DI), schwelle(DI))]), []);
  // Ein Wettkampf ist der hoechste Reiz und ersetzt ihn.
  assert.deepEqual(texte([u(hit(DI), locker(DI)), u(null, z(SA, "wettkampf", "Stadtlauf"))]), []);
});

test("Verfallen: weg, locker, in die naechste Woche geschoben oder unter die Dosis verkleinert", () => {
  assert.deepEqual(texte([u(hit(DI), null)]), ["Reiz verfallen: «VO2max-Intervalle» vom Di 06.10. steht in derselben Woche an keinem anderen Tag."]);
  assert.equal(texte([u(hit(DI), locker(DI))]).length, 1);
  assert.equal(texte([u(schwelle(SA), schwelle(MO2))]).length, 1, "der Naechsten geschenkt ist dieser Woche genommen");
  assert.match(texte([u(schwelle(DI), schwelle(DI, { arbeitMin: 6 }))])[0], /zu wenig harte Minuten, um als Reiz der Woche zu zählen\.$/);
  // Ein anderer Tag traegt die zu kleine Einheit: dann ist es kein Verkleinern, sondern weg.
  assert.match(texte([u(schwelle(DI), schwelle(DO, { arbeitMin: 6 }))])[0], /steht in derselben Woche an keinem anderen Tag\.$/);
});

test("Zwei fallen weg, einer kommt dazu: verfallen ist genau einer, und es ist der, der nirgends mehr steht", () => {
  const m = verfallTexte([u(hit(DI), locker(DI)), u(schwelle(FR), locker(FR)), u(locker(SO), schwelle(SO))], { ab: MO });
  assert.deepEqual([...m.keys()].map((x) => x.vorher.title), ["VO2max-Intervalle"]);
  // Sind beide von derselben Art, entscheidet der Titel.
  const titel = verfallTexte([u(schwelle(DI), locker(DI)), u(schwelle(FR, { title: "Cruise Intervals" }), locker(FR)), u(locker(SO), schwelle(SO, { title: "Cruise Intervals" }))], { ab: MO });
  assert.deepEqual([...titel.keys()].map((x) => x.vorher.title), ["Schwellenlauf"]);
  // Ohne gleichen Titel entscheidet die Art.
  const art = verfallTexte([u(hit(DI), locker(DI)), u(schwelle(FR), locker(FR)), u(locker(SO), schwelle(SO, { title: "Cruise Intervals" }))], { ab: MO });
  assert.deepEqual([...art.keys()].map((x) => x.vorher.title), ["VO2max-Intervalle"]);
});

test("Nicht gezaehlt: Vergangenes, ein Platzhalter, ein abgesagtes Rennen und die Vorschau beim Neuaufbau", () => {
  assert.deepEqual(texte([u(hit(MO), locker(MO))], { ab: DI }), []);
  assert.deepEqual(texte([u(hit(DI, { herkunft: "standard" }), locker(DI))]), []);
  assert.deepEqual(texte([u(z(SA, "wettkampf", "Stadtlauf"), null)]), []);
  assert.deepEqual(texte([u(hit(DI2), locker(DI2))], { ab: MO, bis: SO }), []);
  assert.equal(texte([u(hit(DI2), locker(DI2))], { ab: MO }).length, 1, "ohne Neuaufbau zaehlt auch die naechste Woche");
  assert.equal(texte([u(hit(SO), locker(SO))], { ab: MO, bis: SO }).length, 1, "der Sonntag gehoert zur Woche");
});

test("Der Text nennt Einheit, Tag und Grund — ohne Regelnummer, in ganzen Worten", () => {
  for (const [warum, was] of [["abstand", /zu wenig Abstand zu einem anderen harten Tag/], ["regel", /passte nicht zu einer festen Regel/]]) {
    const t = verfallOhnePlatz(DO, "Schwelle | 3×8 Min", warum);
    assert.match(t, /^Reiz verfallen: «Schwelle \/ 3×8 Min» vom Do 08\.10\. /);
    assert.match(t, was);
    assert.match(t, /in derselben Woche war kein anderer Tag frei\.$/);
    assert.doesNotMatch(t, /R-\d|ae|oe|ue(?!r)|ß/);
    assert.equal(verfallAus(`${t} | Etwas anderes`), t, "ein Titel mit Strich zerlegt den Eintrag nicht");
  }
  assert.equal(verfallAus("Schwelle am Di: zu nah."), null);
  assert.equal(verfallAus(null), null);
});

// ── GEGEN DIE DATENBANK ─────────────────────────────────────────────────────

const konten = [];
after(async () => {
  if (konten.length === 0) return;
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  await db.delete(users).where(inArray(users.id, konten));
});
async function konto() {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `verfall-${id}@test.invalid`, name: "Verfall" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", birthYear: 1995, coachIntroCompleted: true });
  return id;
}
async function protokoll(id) {
  const { db } = await import("../db/index.ts");
  const { planAenderungen } = await import("../db/schema.ts");
  const { and, asc, eq, ne } = await import("drizzle-orm");
  return db.select().from(planAenderungen).where(and(eq(planAenderungen.userId, id), ne(planAenderungen.art, "neu"))).orderBy(asc(planAenderungen.createdAt), asc(planAenderungen.datum));
}
const plan = (sessionTyp, title, arbeitMin = null) => ({ day: "x", title, detail: "x", sessionTyp, durationMin: 60, arbeitMin });

test("Protokoll: der Verfall steht an der Zeile, die ihn traegt, vor dem uebrigen Konflikt", { skip: !LOKAL }, async () => {
  const { mitPlanProtokoll, vermerkeKonflikt, vermerkeVerfall } = await import("../lib/planProtokoll.ts");
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { todayIsoZurich, shiftIsoDate, wochenMontag } = await import("../lib/time.ts");
  // Naechste Kalenderwoche: dort liegen alle Tage vor uns, an welchem Tag der Test auch laeuft.
  const T = (i) => shiftIsoDate(wochenMontag(todayIsoZurich()), 7 + i);
  const id = await konto();
  await setPlannedWorkout(id, T(1), plan("hit", "VO2max-Intervalle", 16));
  await setPlannedWorkout(id, T(3), plan("schwelle", "Schwellenlauf", 24));
  await setPlannedWorkout(id, T(4), plan("z1z2", "Lockerer Lauf"));

  await mitPlanProtokoll(id, { quelle: "lastpruefung", grund: "Probe." }, async () => {
    vermerkeKonflikt(["Etwas anderes."]);
    await setPlannedWorkout(id, T(1), plan("z1z2", "Lockerer Dauerlauf"));
    await setPlannedWorkout(id, T(4), plan("z1z2", "Kurzer Lauf"));
  });
  const eins = await protokoll(id);
  assert.deepEqual(eins.map((e) => e.datum), [T(1), T(4)]);
  assert.match(eins[0].konflikt, /^Reiz verfallen: «VO2max-Intervalle» vom .* an keinem anderen Tag\. \| Etwas anderes\.$/);
  assert.equal(eins[1].konflikt, "Etwas anderes.");

  // Wer selbst suchte, kennt den Grund: sein Satz ersetzt den gerechneten, und nur an diesem Tag.
  await mitPlanProtokoll(id, { quelle: "lastpruefung", grund: "Probe." }, async () => {
    vermerkeVerfall(T(3), verfallOhnePlatz(T(3), "Schwellenlauf", "abstand"));
    await setPlannedWorkout(id, T(3), plan("z1z2", "Lockerer Dauerlauf"));
  });
  const zwei = (await protokoll(id)).at(-1);
  assert.match(zwei.konflikt, /^Reiz verfallen: «Schwellenlauf» vom .* zu wenig Abstand .* kein anderer Tag frei\.$/);
  assert.equal(zwei.grund, "Probe.");
  vermerkeVerfall(T(3), "ausserhalb eines Vorgangs geschieht nichts");
});

test("Protokoll: verschoben steht nicht als Verfall da, und beim Neuaufbau zaehlt die Vorschau nicht", { skip: !LOKAL }, async () => {
  const { mitPlanProtokoll } = await import("../lib/planProtokoll.ts");
  const { neuaufbauVorgang } = await import("../lib/planAusloeser.ts");
  const { setPlannedWorkout, verschiebePlannedWorkout } = await import("../lib/repo.ts");
  const { todayIsoZurich, shiftIsoDate, wochenMontag } = await import("../lib/time.ts");
  const T = (i) => shiftIsoDate(wochenMontag(todayIsoZurich()), 7 + i);
  const id = await konto();
  await setPlannedWorkout(id, T(1), plan("hit", "VO2max-Intervalle", 16));
  await verschiebePlannedWorkout(id, T(1), "ganztags", { date: T(4) });
  assert.deepEqual((await protokoll(id)).map((e) => [e.art, e.konflikt]), [["verschoben", null]]);
  for (const vonSelbst of [true, false]) {
    const vorgang = neuaufbauVorgang("Einstellungen gespeichert", vonSelbst);
    assert.equal(vorgang.neuaufbau, true);
    await setPlannedWorkout(id, T(4), plan("hit", "VO2max-Intervalle", 16));
    await mitPlanProtokoll(id, vorgang, () => setPlannedWorkout(id, T(4), plan("z1z2", "Lockerer Lauf")));
    assert.equal((await protokoll(id)).at(-1).konflikt, null);
  }
  assert.equal(neuaufbauVorgang("Einheit vom Trainingspartner geändert", false).neuaufbau, true);
  // Ohne das Kennzeichen eines Neuaufbaus zaehlt auch die naechste Woche.
  await setPlannedWorkout(id, T(4), plan("hit", "VO2max-Intervalle", 16));
  await mitPlanProtokoll(id, { quelle: "lastpruefung", grund: "Probe." }, () => setPlannedWorkout(id, T(4), plan("z1z2", "Lockerer Lauf")));
  assert.match((await protokoll(id)).at(-1).konflikt, /^Reiz verfallen/);
});

test("Protokoll: zwei Zeilen am Tag — der Satz steht bei der, die locker wurde", { skip: !LOKAL }, async () => {
  const { mitPlanProtokoll, vermerkeVerfall } = await import("../lib/planProtokoll.ts");
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { todayIsoZurich, shiftIsoDate, wochenMontag } = await import("../lib/time.ts");
  const d = shiftIsoDate(wochenMontag(todayIsoZurich()), 9);
  const id = await konto();
  await setPlannedWorkout(id, d, { ...plan("kraft", "Kraft"), slot: "am" });
  await setPlannedWorkout(id, d, { ...plan("hit", "VO2max-Intervalle", 16), slot: "pm" });
  await mitPlanProtokoll(id, { quelle: "lastpruefung", grund: "Probe." }, async () => {
    vermerkeVerfall(d, verfallOhnePlatz(d, "VO2max-Intervalle", "regel"));
    await setPlannedWorkout(id, d, { ...plan("kraft", "Kraft leicht"), slot: "am" });
    await setPlannedWorkout(id, d, { ...plan("z1z2", "Lockerer Lauf"), slot: "pm" });
  });
  // Ohne die Zeile vom Anlegen: dort kam die zweite Einheit zur ersten dazu.
  const p = (await protokoll(id)).filter((e) => e.vorher);
  assert.deepEqual(p.map((e) => [e.nachher.title, e.konflikt == null]).sort(), [["Kraft leicht", true], ["Lockerer Lauf", false]]);
  assert.match(p.find((e) => e.nachher.title === "Lockerer Lauf").konflikt, /festen Regel/);
});

test("Protokoll: ein Vermerk gilt einmal — die naechste Aenderung am selben Tag traegt ihn nicht mehr", { skip: !LOKAL }, async () => {
  const { mitPlanProtokoll, vermerkeVerfall } = await import("../lib/planProtokoll.ts");
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { todayIsoZurich, shiftIsoDate, wochenMontag } = await import("../lib/time.ts");
  const T = (i) => shiftIsoDate(wochenMontag(todayIsoZurich()), 7 + i);
  const id = await konto();
  await setPlannedWorkout(id, T(1), plan("schwelle", "Schwellenlauf", 24));
  await setPlannedWorkout(id, T(4), plan("z1z2", "Lockerer Lauf"));
  await mitPlanProtokoll(id, { quelle: "planer", grund: "Aussen." }, async () => {
    vermerkeVerfall(T(1), verfallOhnePlatz(T(1), "Schwellenlauf", "abstand"));
    await setPlannedWorkout(id, T(1), plan("z1z2", "Lockerer Dauerlauf"));
    // Ein Vorgang im Vorgang: davor wird festgehalten, was bis hier geschah.
    await mitPlanProtokoll(id, { quelle: "lastpruefung", grund: "Innen." }, () => setPlannedWorkout(id, T(4), plan("z1z2", "Kurzer Lauf")));
    await setPlannedWorkout(id, T(1), plan("z1z2", "Dauerlauf im Wald"));
  });
  const p = await protokoll(id);
  assert.deepEqual(
    p.map((e) => [e.grund, e.datum, e.nachher.title, /^Reiz verfallen/.test(e.konflikt ?? "")]),
    [["Aussen.", T(1), "Lockerer Dauerlauf", true], ["Innen.", T(4), "Kurzer Lauf", false], ["Aussen.", T(1), "Dauerlauf im Wald", false]],
  );
});
