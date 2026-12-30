// Das Aenderungsprotokoll (lib/planProtokoll.ts) und die eine Nachricht dazu (lib/planMeldung.ts).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { aenderungInWorten, planMeldungText } from "../lib/planMeldung.ts";
import { gleicherTitel } from "../lib/planTitel.ts";
import { normalisiereRegeln, regelText } from "../lib/festeRegeln.ts";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const { planUnterschied, mitPlanProtokoll, imGespraech, ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-02"; // Montag
const z = (i, title, mehr = {}) => ({ id: randomUUID(), date: shiftIsoDate(HEUTE, i), slot: "ganztags", title, detail: "x", sessionTyp: "z1z2", durationMin: 45, arbeitMin: null, startTime: null, herkunft: "coach", ...mehr });
const kurz = (us) => us.map((u) => `${u.art}:${u.vorher?.title ?? "-"}>${u.nachher?.title ?? "-"}`);

// ── DER UNTERSCHIED ─────────────────────────────────────────────────────────

test("Unterschied: verschoben, geaendert, entfernt, neu — und nichts, wo nichts anders ist", () => {
  const [a, b, c, d] = [z(0, "Lauf"), z(1, "Schwelle"), z(2, "Kraft"), z(3, "Lang")];
  const nachher = [a, { ...b, date: shiftIsoDate(HEUTE, 4) }, { ...d, durationMin: 90 }, z(6, "Neu")];
  assert.deepEqual(kurz(planUnterschied([a, b, c, d], nachher)), ["entfernt:Kraft>-", "geaendert:Lang>Lang", "verschoben:Schwelle>Schwelle", "neu:->Neu"]);
});

test("Unterschied: ein Neuaufbau mit neuen ids und gleichem Inhalt aendert nichts", () => {
  const vorher = [z(0, "Lauf"), z(1, "Kraft", { slot: "am" }), z(1, "Rad", { slot: "pm" })];
  const neu = vorher.map((x) => ({ ...x, id: randomUUID() }));
  assert.deepEqual(planUnterschied(vorher, neu), []);
  const anders = neu.map((x) => (x.title === "Rad" ? { ...x, detail: "anderer Text" } : x));
  assert.deepEqual(kurz(planUnterschied(vorher, anders)), ["geaendert:Rad>Rad"], "auch ein neuer Text ist eine Aenderung");
});

test("Unterschied: eine zweite Einheit neben einer geplanten kommt dazu — neu ist sie nur an einem leeren Tag", () => {
  const vorher = [z(1, "Schwelle"), z(2, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0 })];
  // Der Neuaufbau vergibt neue ids; der Ruhetag wird ersetzt, erst die zweite Einheit dieses Tages kommt dazu.
  const nachher = [z(1, "Schwelle", { slot: "am" }), z(1, "Kraft", { slot: "pm" }), z(2, "Lauf", { slot: "am" }), z(2, "Rad", { slot: "pm" }), z(4, "Lang")];
  assert.deepEqual(kurz(planUnterschied(vorher, nachher)), ["geaendert:Schwelle>Schwelle", "dazu:->Kraft", "geaendert:Ruhetag>Lauf", "dazu:->Rad", "neu:->Lang"]);
});

test("Unterschied: am Doppeltag gehoert dieselbe Einheit zusammen, auch wenn sie die Tageshaelfte wechselt", () => {
  // Am Samstag stand nur die Kraft. Jetzt faehrt er am Morgen, und die Kraft rueckt auf den Abend.
  const vorher = [z(5, "Kraft schwer", { sessionTyp: "kraft" })];
  const nachher = [z(5, "Rad locker", { slot: "am" }), z(5, "Kraft schwer", { slot: "pm", sessionTyp: "kraft", detail: "Davor eine Mahlzeit." })];
  const u = planUnterschied(vorher, nachher);
  assert.deepEqual(kurz(u), ["geaendert:Kraft schwer>Kraft schwer", "dazu:->Rad locker"]);
  assert.deepEqual(u.map((x) => aenderungInWorten(x.vorher, x.nachher)), ["Sa 07.11.: «Kraft schwer» neu am Abend", "Sa 07.11.: «Rad locker» (45 Min) kommt am Morgen dazu"]);
  // Getauscht heisst zweimal verschoben, nicht zweimal ersetzt.
  const tausch = planUnterschied([z(1, "Kraft", { slot: "am" }), z(1, "Lauf", { slot: "pm" })], [z(1, "Lauf", { slot: "am" }), z(1, "Kraft", { slot: "pm" })]);
  assert.deepEqual(kurz(tausch), ["geaendert:Kraft>Kraft", "geaendert:Lauf>Lauf"]);
  // Zweimal dieselbe Einheit am Tag: dann entscheidet der Platz, und nichts ist anders.
  const zwei = [z(1, "Lauf", { slot: "am" }), z(1, "Lauf", { slot: "pm", durationMin: 30 })];
  assert.deepEqual(planUnterschied(zwei, [...zwei].reverse().map((x) => ({ ...x, id: randomUUID() }))), []);
  // Eine andere Einheit am selben Platz bleibt ein Ersatz.
  assert.deepEqual(kurz(planUnterschied([z(1, "Schwelle", { slot: "am" })], [z(1, "Lauf", { slot: "am" })])), ["geaendert:Schwelle>Lauf"]);
});

// ── DIE NACHRICHT ───────────────────────────────────────────────────────────

test("Nachricht: eine zweite Einheit steht darin, ein neuer Tag am Ende des Plans nicht", () => {
  const grund = "Eine Einheit ist ausgefallen.";
  const dazu = (nachher, art = "dazu") => ({ id: randomUUID(), grund, art, datum: nachher.date, slot: nachher.slot, vorher: null, nachher });
  const [schwelle, rad, lang] = [z(1, "Schwelle", { slot: "am" }), z(1, "Rad locker", { slot: "pm", durationMin: 65 }), z(6, "Lang")];
  const text = planMeldungText([dazu(rad), dazu(lang, "neu")], [schwelle, rad, lang], HEUTE);
  assert.match(text, /^- Di 03\.11\.: «Rad locker» \(65 Min\) kommt am Abend dazu$/m);
  assert.doesNotMatch(text, /Lang/);
  // Gleich wieder gestrichen: er hat nie etwas davon gesehen. Danach kuerzer: es gilt, was dasteht.
  assert.equal(planMeldungText([dazu(rad), eintrag(rad, null, grund)], [schwelle], HEUTE), null);
  const kurzRad = { ...rad, durationMin: 40 };
  const spaeter = planMeldungText([dazu(rad), eintrag(rad, kurzRad, grund)], [schwelle, kurzRad], HEUTE);
  assert.deepEqual(spaeter.split("\n").filter((l) => l.startsWith("- ")), ["- Di 03.11.: «Rad locker» (40 Min) kommt am Abend dazu"]);
  assert.equal(aenderungInWorten(null, z(1, "Ruhetag", { sessionTyp: "ruhe" })), null);
  assert.equal(aenderungInWorten(null, z(1, "Dehnen", { durationMin: 15 })), "Di 03.11.: «Dehnen» (15 Min) kommt dazu");
});

const eintrag = (vorher, nachher, grund = "Der Woche fehlte eine Krafteinheit.") => ({ id: randomUUID(), grund, art: "geaendert", datum: (nachher ?? vorher).date, slot: (nachher ?? vorher).slot, vorher, nachher });
const steht = (...zs) => zs;

test("Nachricht: was, statt was, und warum — ein Grund steht einmal", () => {
  const [lauf, kraft] = [z(1, "Lockerer Lauf"), z(1, "Kraft", { sessionTyp: "kraft", durationMin: 40 })];
  const text = planMeldungText([eintrag(lauf, kraft)], steht(kraft), HEUTE);
  assert.match(text, /^\*\*Dein Plan hat sich geändert\.\*\* Der Woche fehlte eine Krafteinheit\./);
  assert.match(text, /- Di 03\.11\.: «Kraft» \(40 Min\) statt «Lockerer Lauf» \(45 Min\)/);
  assert.match(text, /Passt dir etwas davon nicht, schreib mir\./);
  assert.doesNotMatch(text, /R-\d|ae|oe|ue(?!r)/, "Umlaute und keine Regelnummer");
});

test("Nachricht: eine feste Regel mit Frist nennt das Datum wie ueberall in der App", () => {
  const [a, b] = [z(1, "Schwimmen Technik"), z(1, "Lockerer Lauf")];
  const [regel] = normalisiereRegeln([{ art: "ohne", begriffe: ["schwimmen"], bis: "2027-01-31", am: "2026-10-30" }]);
  const text = planMeldungText([eintrag(a, b, `Deine feste Regel: ${regelText(regel)}`)], steht(b), HEUTE);
  assert.match(text, /Deine feste Regel: .*bis 31\.01\.$/m, "das Datum bringt den Punkt mit");
  assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/);
});

test("Nachricht: rueckt ein Tausch eine Einheit auf die andere Tageshaelfte, steht es dabei, und jeder Grund ist ein Satz", () => {
  // Im Trockenlauf vom 27.12.2026 stand «… Sa, So ganztags Schwere Kraft lag zu nah …», die Regel zweimal,
  // und nirgends, dass die Kraft auf den Morgen rueckt.
  const regel = "Deine feste Regel: Radfahren nur Mo–Fr ab 17:00 Uhr; Sa, So ganztags";
  const [rad, kraft] = [z(1, "VO2max Rolle", { slot: "am" }), z(1, "Kraft schwer", { slot: "pm", durationMin: 30 })];
  const [radNeu, kraftNeu] = [{ ...rad, slot: "pm" }, { ...kraft, slot: "am" }];
  const leicht = { ...kraftNeu, title: "Kraft leicht" };
  const text = planMeldungText([eintrag(rad, radNeu, regel), eintrag(kraft, kraftNeu, regel), eintrag(kraftNeu, leicht, "Schwere Kraft lag zu nah vor einer harten Einheit.")], steht(radNeu, leicht), HEUTE);
  assert.match(text, /^- Di 03\.11\.: «VO2max Rolle» neu am Abend\. Deine feste Regel: Radfahren nur Mo–Fr ab 17:00 Uhr; Sa, So ganztags\.$/m);
  assert.match(text, /^- Di 03\.11\.: «Kraft leicht» \(30 Min\) am Morgen statt «Kraft schwer» \(30 Min\)\. Schwere Kraft lag zu nah vor einer harten Einheit\.$/m);
  // Ein Grund fuer beides steht oben, auch er mit Punkt.
  assert.match(planMeldungText([eintrag(rad, radNeu, regel), eintrag(kraft, kraftNeu, regel)], steht(radNeu, kraftNeu), HEUTE), /^\*\*Dein Plan hat sich geändert\.\*\* Deine feste Regel: .* ganztags\.$/m);
  // Kuerzer und auf der anderen Haelfte: beides in einer Zeile. Aus «ganztags» wandert nichts.
  assert.equal(aenderungInWorten(kraft, { ...kraftNeu, durationMin: 20 }), "Di 03.11.: «Kraft schwer» dauert neu 20 statt 30 Minuten und liegt am Morgen");
  assert.equal(aenderungInWorten({ ...kraft, slot: "ganztags" }, leicht), "Di 03.11.: «Kraft leicht» (30 Min) statt «Kraft schwer» (30 Min)");
  assert.equal(aenderungInWorten(kraft, { ...leicht, slot: "pm" }), "Di 03.11.: «Kraft leicht» (30 Min) statt «Kraft schwer» (30 Min)");
});

test("Nachricht: hin und zurueck ist keine Aenderung, zwei Schritte sind eine", () => {
  const [a, b, c] = [z(1, "Schwelle"), z(1, "Lockerer Lauf"), z(1, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0 })];
  assert.equal(planMeldungText([eintrag(a, b), eintrag(b, a)], steht(a), HEUTE), null);
  const text = planMeldungText([eintrag(a, b, "Grund eins."), eintrag(b, c, "Grund zwei.")], steht(c), HEUTE);
  assert.match(text, /- Di 03\.11\.: «Schwelle» fällt weg\. Grund eins\. Grund zwei\./);
});

test("Nachricht: nur, was noch so im Plan steht, die naechsten Tage betrifft und kein Platzhalter war", () => {
  const [a, b] = [z(1, "Schwelle"), z(1, "Lockerer Lauf")];
  assert.equal(planMeldungText([eintrag(a, b)], steht(z(1, "Im Chat geaendert")), HEUTE), null, "inzwischen anders besprochen");
  const spaet = [z(12, "Schwelle"), z(12, "Lauf")];
  assert.equal(planMeldungText([eintrag(...spaet)], steht(spaet[1]), HEUTE), null, "die uebernaechste Woche ist noch Vorschau");
  assert.equal(planMeldungText([eintrag({ ...a, herkunft: "standard" }, b)], steht(b), HEUTE), null);
  assert.equal(planMeldungText([eintrag(z(1, "Ruhetag", { sessionTyp: "ruhe" }), null)], [], HEUTE), null, "ein leerer Ruhetag bleibt ein Ruhetag");
});

test("Die Markierung «Ankereinheit» macht keine andere Einheit: kommt sie dazu oder faellt sie weg, ist nichts zu melden", () => {
  const ohne = z(1, "Schwelle Rad — 3x12");
  for (const titel of ["Schwelle Rad — 3x12 (Ankereinheit)", "Schwelle Rad — 3x12 — Ankereinheit", "Ankereinheit: Schwelle Rad — 3x12", "Ankereinheit — Schwelle Rad — 3x12"]) {
    const mit = { ...ohne, title: titel };
    assert.ok(gleicherTitel(mit, ohne), titel);
    assert.deepEqual(planUnterschied([mit], [{ ...ohne, id: randomUUID() }]), [], titel);
    assert.equal(aenderungInWorten(mit, ohne), null, titel);
    // Aendert sich dabei die Dauer, geht es um die Dauer.
    assert.equal(aenderungInWorten(mit, { ...ohne, durationMin: 40 }), "Di 03.11.: «Schwelle Rad — 3x12» dauert neu 40 statt 45 Minuten", titel);
  }
  // Eine andere Einheit bleibt eine andere, auch mit derselben Markierung.
  assert.ok(!gleicherTitel({ title: "Schwelle Rad (Ankereinheit)" }, { title: "Schwelle Lauf (Ankereinheit)" }));
  assert.ok(!gleicherTitel({ title: "Schwelle (Ankereinheit) — linke Wade" }, { title: "Schwelle" }), "nur die Markierung faellt weg, der Rest zaehlt");
});

test("Nachricht: hoechstens fuenf Zeilen, der Rest als Zahl", () => {
  const paare = [0, 1, 2, 3, 4, 5, 6].map((i) => [z(i, `Alt ${i}`), z(i, `Neu ${i}`)]);
  const text = planMeldungText(paare.map(([a, b]) => eintrag(a, b)), paare.map(([, b]) => b), HEUTE);
  assert.equal(text.split("\n").filter((l) => l.startsWith("- «") || /^- \w\w /.test(l)).length, 5);
  assert.match(text, /- und 2 weitere Änderungen unter «Plan»/);
});

test("Nachricht: der Ersatz der Beschwerden-Sperre nennt die alte Einheit einmal, nicht verschachtelt", () => {
  // Am 24.12.2026 ging hinaus: «Locker statt «Fahrtspiel»» (30 Min) statt «Fahrtspiel» (45 Min).
  const [kuerzer, gleich] = [z(1, "Fahrtspiel"), z(2, "Long Run")];
  const neu = [{ ...kuerzer, title: "Locker statt «Fahrtspiel»", durationMin: 30 }, { ...gleich, title: "Locker statt «Long Run»" }];
  const text = planMeldungText([eintrag(kuerzer, neu[0]), eintrag(gleich, neu[1])], neu, HEUTE);
  assert.match(text, /^- Di 03\.11\.: locker statt «Fahrtspiel» \(30 statt 45 Min\)$/m);
  assert.match(text, /^- Mi 04\.11\.: locker statt «Long Run» \(45 Min\)$/m);
  // Und wieder zurueck: das Zitat im Titel wird zum inneren.
  const zurueck = planMeldungText([eintrag(neu[0], kuerzer)], [kuerzer], HEUTE);
  assert.match(zurueck, /: «Fahrtspiel» \(45 Min\) statt «Locker statt ‹Fahrtspiel›» \(30 Min\)$/m);
});

test("Nachricht: bei zwei Gruenden steht jeder einmal ganz", () => {
  const paare = [1, 2, 3].map((i) => [z(i, `Alt ${i}`), z(i, `Neu ${i}`)]);
  const gruende = ["Grund eins.", "Grund zwei.", "Grund eins."];
  const text = planMeldungText(paare.map(([a, b], i) => eintrag(a, b, gruende[i])), paare.map(([, b]) => b), HEUTE);
  assert.match(text, /^\*\*Dein Plan hat sich geändert\.\*\*$/m);
  assert.match(text, /^- Di 03\.11\.: .*\. Grund eins\.$/m);
  assert.match(text, /^- Mi 04\.11\.: .*\. Grund zwei\.$/m);
  assert.match(text, /^- Do 05\.11\.: .*, aus demselben Grund wie am Di 03\.11\.$/m);
  // Hat eine Zeile zwei Gruende, zaehlt der letzte: aus ihm steht sie so da.
  const zwischen = z(3, "Zwischenstand");
  const beide = planMeldungText([...paare.slice(0, 2).map(([a, b], i) => eintrag(a, b, gruende[i])), eintrag(paare[2][0], zwischen, gruende[0]), eintrag(zwischen, paare[2][1], gruende[1])], paare.map(([, b]) => b), HEUTE);
  assert.match(beide, /^- Do 05\.11\.: .*, aus demselben Grund wie am Mi 04\.11\.$/m);
  assert.equal(beide.split("Grund eins.").length, 2, "jeder Grund steht einmal da");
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
  await db.insert(users).values({ id, email: `protokoll-${id}@test.invalid`, name: "Protokoll" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "einsteiger", birthYear: 1995, coachIntroCompleted: true });
  return id;
}
async function protokoll(id) {
  const { db } = await import("../db/index.ts");
  const { planAenderungen } = await import("../db/schema.ts");
  const { eq, asc } = await import("drizzle-orm");
  return db.select().from(planAenderungen).where(eq(planAenderungen.userId, id)).orderBy(asc(planAenderungen.createdAt), asc(planAenderungen.datum));
}
const lauf = (title, mehr = {}) => ({ day: "x", title, detail: "30 Min locker.", sessionTyp: "z1z2", durationMin: 30, ...mehr });

test("Eine zweite Einheit wartet auf die Nachricht, ein neuer Tag nicht", { skip: !LOKAL }, async () => {
  const { replacePlannedWorkouts } = await import("../lib/repo.ts");
  const id = await konto();
  const T = (i) => shiftIsoDate(todayIsoZurich(), i);
  const zeile = (i, title, slot = "ganztags") => ({ date: T(i), slot, ...lauf(title), watchEligible: false, watchPlan: null, watchStatus: "none" });
  await replacePlannedWorkouts(id, [zeile(1, "A")], T(0));
  const { planAenderungen } = await import("../db/schema.ts");
  const { db } = await import("../db/index.ts");
  const { eq } = await import("drizzle-orm");
  await db.delete(planAenderungen).where(eq(planAenderungen.userId, id));
  await mitPlanProtokoll(id, { quelle: "planer", grund: "Probe.", melden: true }, () => replacePlannedWorkouts(id, [zeile(1, "A", "am"), zeile(1, "B", "pm"), zeile(2, "C")], T(0)));
  assert.deepEqual((await protokoll(id)).map((e) => [e.art, e.nachher.title]).sort(), [["dazu", "B"], ["geaendert", "A"], ["neu", "C"]]);
  assert.deepEqual((await ungemeldeteAenderungen(id)).map((e) => e.nachher.title).sort(), ["A", "B"]);
});

test("Jeder Schreibweg steht im Protokoll, auch wenn niemand einen Vorgang oeffnet", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout, verschiebePlannedWorkout, deletePlannedWorkoutByDate, replacePlannedWorkouts } = await import("../lib/repo.ts");
  const id = await konto();
  const T = (i) => shiftIsoDate(todayIsoZurich(), i);
  await setPlannedWorkout(id, T(1), lauf("A", { note: "Angepasst: Probe" }));
  await setPlannedWorkout(id, T(1), lauf("B"));
  await verschiebePlannedWorkout(id, T(1), "ganztags", { date: T(3) });
  await replacePlannedWorkouts(id, [{ date: T(3), ...lauf("B") }, { date: T(4), ...lauf("C") }], T(0));
  await deletePlannedWorkoutByDate(id, T(4));
  const p = await protokoll(id);
  assert.deepEqual(p.map((e) => `${e.art} ${e.vorher?.title ?? "-"}>${e.nachher?.title ?? "-"}`), ["neu ->A", "geaendert A>B", "verschoben B>B", "neu ->C", "entfernt C>-"]);
  assert.equal(p[0].grund, "Angepasst: Probe");
  assert.deepEqual(p.map((e) => e.gemeldetAm == null), [false, true, true, false, true], "wer den Plan ohne Vorgang aendert, bleibt nicht still");
});

test("Ein Vorgang im Vorgang: jede Aenderung steht beim richtigen Grund", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const id = await konto();
  const T = (i) => shiftIsoDate(todayIsoZurich(), i);
  for (const i of [1, 2, 3]) await setPlannedWorkout(id, T(i), lauf(`Alt ${i}`));
  await mitPlanProtokoll(id, { quelle: "planer", grund: "aussen", melden: true }, async () => {
    await setPlannedWorkout(id, T(1), lauf("Neu 1"));
    await mitPlanProtokoll(id, { quelle: "krankheit", grund: "innen", melden: true }, () => setPlannedWorkout(id, T(2), lauf("Neu 2")));
    await setPlannedWorkout(id, T(3), lauf("Neu 3"));
  });
  const p = (await protokoll(id)).filter((e) => e.art === "geaendert");
  assert.deepEqual(p.map((e) => `${e.nachher.title}:${e.grund}:${e.quelle}:${e.stufe}`), ["Neu 1:aussen:planer:5", "Neu 2:innen:krankheit:1", "Neu 3:aussen:planer:5"]);
  assert.equal((await ungemeldeteAenderungen(id)).length, 3);
});

test("Im Gespraech meldet niemand ein zweites Mal; ein Fehler darin laesst das Geschriebene im Protokoll", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const id = await konto();
  const d = shiftIsoDate(todayIsoZurich(), 1);
  await setPlannedWorkout(id, d, lauf("Alt"));
  await assert.rejects(
    imGespraech(() =>
      mitPlanProtokoll(id, { quelle: "beschwerde", grund: "x", melden: true }, async () => {
        await setPlannedWorkout(id, d, lauf("Neu"));
        throw new Error("Abbruch");
      }),
    ),
    /Abbruch/,
  );
  assert.equal((await protokoll(id)).filter((e) => e.art === "geaendert").length, 1);
  assert.equal((await ungemeldeteAenderungen(id)).length, 0);
});

test("Der Chat schreibt seine Worte als Grund und den in Kauf genommenen Konflikt dazu", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const id = await konto();
  const T = (i) => shiftIsoDate(todayIsoZurich(), i);
  await setPlannedWorkout(id, T(2), { day: "x", title: "VO2max-Intervalle", detail: "x", sessionTyp: "hit", durationMin: 60, arbeitMin: 16 });
  const op = { action: "set", date: T(3), title: "Schwellenlauf", detail: "3x8 Min an der Schwelle.", sessionTyp: "schwelle", durationMin: 60, arbeitMin: 24 };
  await executePlanEditTool(id, { operations: [op] }, "setz mir am Tag danach eine Schwelle");
  assert.equal((await protokoll(id)).length, 1, "abgelehnt ist nichts geschehen");
  await executePlanEditTool(id, { operations: [{ ...op, aufWunsch: "ich will das trotzdem so" }] }, "Nein, ich will das trotzdem so.");
  const e = (await protokoll(id)).at(-1);
  assert.equal(e.quelle, "athlet");
  assert.equal(e.grund, "Im Chat: «Nein, ich will das trotzdem so.»");
  assert.match(e.konflikt, /mindestens 48 h/);
  assert.notEqual(e.gemeldetAm, null);
});

test("Die Pflege meldet einmal und haekt alles ab", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout } = await import("../lib/repo.ts");
  const { pflegePlanMeldung } = await import("../lib/planMeldungPflege.ts");
  const id = await konto();
  const d = shiftIsoDate(todayIsoZurich(), 1);
  await setPlannedWorkout(id, d, lauf("Alt"));
  assert.equal(await pflegePlanMeldung(id, todayIsoZurich()), null, "eine neue Einheit ist keine Aenderung");
  await mitPlanProtokoll(id, { quelle: "planer", grund: "Hin und zurück.", melden: true }, async () => {
    await setPlannedWorkout(id, d, lauf("Neu"));
  });
  await mitPlanProtokoll(id, { quelle: "planer", grund: "Hin und zurück.", melden: true }, async () => {
    await setPlannedWorkout(id, d, lauf("Alt"));
  });
  assert.match(await pflegePlanMeldung(id, todayIsoZurich()), /ohne sichtbaren Unterschied/);
  assert.equal((await ungemeldeteAenderungen(id)).length, 0);
});

test("Ein Netz der Nacht bricht keine Abmachung: gegen sie setzt es aus, daneben arbeitet es", { skip: !LOKAL }, async () => {
  const { setPlannedWorkout, updateAthleteProfile } = await import("../lib/repo.ts");
  const { brichtVorgabe } = await import("../lib/planAenderungNetz.ts");
  const { weekdayShortZurich } = await import("../lib/time.ts");
  const id = await konto();
  const heute = todayIsoZurich();
  const d = shiftIsoDate(heute, 2);
  await updateAthleteProfile(id, { trainingSkeleton: { eintraege: [], ausschluesse: [{ tag: weekdayShortZurich(d), was: "laenger", minuten: 45 }] } });
  await setPlannedWorkout(id, d, lauf("Lockerer Lauf"));
  const kraft = (durationMin) => ({ action: "set", date: d, title: "Kraft", detail: "Kniebeugen 3x8.", sessionTyp: "kraft", durationMin });
  assert.match((await brichtVorgabe(id, kraft(70), heute)) ?? "", /hoechstens 45 Min vereinbart/);
  assert.equal(await brichtVorgabe(id, kraft(40), heute), null);
});

// ── VERDRAHTUNG ─────────────────────────────────────────────────────────────

test("Kein Schreibzugriff auf planned_workouts am Protokoll vorbei", () => {
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  for (const [name, bis] of [["deletePlannedWorkoutByDate", 700], ["verschiebePlannedWorkout", 900], ["tauschePlannedWorkouts", 400], ["setPlannedWorkout", 400], ["replacePlannedWorkouts", 400], ["saeeStandardZeilen", 3500], ["verwerfeStandardZeilen", 500], ["korrigierePlanStruktur", 500]]) {
    const i = repo.indexOf(`export async function ${name}(`);
    assert.ok(i > 0 && repo.slice(i, i + bis).includes("imPlanProtokoll("), name);
  }
  const wurzel = new URL("../", import.meta.url);
  const dateien = ["lib", "app"].flatMap((d) => readdirSync(new URL(`${d}/`, wurzel), { recursive: true }).map((f) => `${d}/${String(f).replaceAll("\\", "/")}`)).filter((f) => /\.tsx?$/.test(f) && f !== "lib/repo.ts");
  const fremd = dateien.filter((f) => /\.(?:insert|delete)\(plannedWorkouts\)/.test(readFileSync(new URL(f, wurzel), "utf8")));
  assert.deepEqual(fremd, [], "Planzeilen schreibt nur lib/repo.ts");
});

test("Verdrahtet: die Netze nennen ihren Grund, der Planlauf meldet auf jedem Weg", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  for (const f of ["beschwerdenAblauf", "krankheitAblauf", "festeRegelnNetz", "wochenvertragNetz"]) assert.match(lies(`../lib/${f}.ts`), /mitPlanProtokoll\(/, f);
  const netze = lies("../lib/wochenvertragNetz.ts");
  for (const [von, was] of [["erzwingeAbstandImPlan", "Abstand"], ["erzwingeKraftAbstandImPlan", "Kraft-Abstand"], ["ergaenzeKraftNetz", "Kraft-Netz"]]) {
    const i = netze.indexOf(`export async function ${von}(`);
    assert.ok(i > 0, von);
    const stueck = netze.slice(i, netze.indexOf("\nexport ", i + 10) > 0 ? netze.indexOf("\nexport ", i + 10) : undefined);
    const frage = stueck.indexOf("await brichtVorgabe(");
    assert.ok(frage > 0 && frage < stueck.indexOf("setPlannedWorkout("), `${was}: fragt vor dem Schreiben`);
  }
  assert.match(lies("../app/api/cron/plan-review/route.ts"), /\} finally \{[\s\S]{0,500}await pflegePlanMeldung\(userId/);
  assert.match(lies("../lib/coachTools.ts"), /return imGespraech\(\(\) => fuehreWerkzeugAus\(/);
});
