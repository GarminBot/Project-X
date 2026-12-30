// R-135 (25.12.2026): Die Schritte fuer die Uhr kommen aus dem Plantext, vom Code, nicht von einem Sprachmodell.
//
// Was der Code aus welchem Text liest, steht in uhrBauplan.test.mjs und uhrBauplanKraft.test.mjs. Hier geht es um
// den Weg: zuerst der Code, das Modell nur, wenn der Text nicht reicht; was gespeichert wird; was der Athlet auf
// /plan, im Messenger und auf der Uhr liest; dass die Drossel nur Modellaufrufe zaehlt; und die Kennzahl.
//
// Alle Einheiten sind erfunden. Kein Modellaufruf: die Schluessel sind entfernt, und wo «das Modell» etwas liefert,
// ist es eine Attrappe. Die Teile 4 und 5 legen Zeilen in der LOKALEN Datenbank an.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

delete process.env.OPENROUTER_API_KEY;
delete process.env.ANTHROPIC_API_KEY;

for (const zeile of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, plannedWorkouts, rateLimits, users } = await import("../db/schema.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { ensureWatchPlan, generateWatchSteps, NUR_RAHMEN, schritteAusText } = await import("../lib/watchStepGen.ts");
const { baueAufbau } = await import("../lib/uhr/aufbau.ts");
const { beschaffeStruktur } = await import("../lib/uhr/struktur.ts");
const { trainingsBeschreibung, workoutMarker } = await import("../lib/uhr/garminGemeinsam.ts");
const { uhrHinweis, vereinfachterPlan } = await import("../lib/uhr/strukturPruefung.ts");
const { zaehleSchritte } = await import("../lib/uhr/schritteKpi.ts");
const { bauePlan } = await import("../lib/uhr/bauplan.ts");
const { getUhrSchritteFuerKpi } = await import("../lib/repo.ts");
const { einheitNachricht } = await import("../lib/planRender.ts");
const { kurzform } = await import("./uhrBauplanHilfe.mjs");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const konten = [];
after(async () => {
  for (const id of konten) {
    await db.delete(rateLimits).where(eq(rateLimits.schluessel, id));
    await db.delete(users).where(eq(users.id, id));
  }
});

// Klar fuer den Code, unklar fuer den Code, und nur ein Rahmen.
const KLAR = { title: "Lockerer Lauf", detail: "50 Min locker, Puls 122–141 bpm.", durationMin: 50, watchSport: "running" };
const UNKLAR = { title: "Pyramide", detail: "15 Min einlaufen, dann eine Leiter 2-4-6-4-2 an der Schwelle, je 2 Min Trabpause. 10 Min auslaufen.", durationMin: 55, watchSport: "running" };
const MOTO = { title: "Motocross-Training (MX)", detail: "10–15 Min einfahren, dann 4×12 Min auf der Strecke, dazwischen Pause nach Gefühl. Griffe locker halten.", durationMin: 90, watchSport: "other" };
const zeile = (z, mehr = {}) => ({ watchEligible: true, watchPlan: null, ...z, ...mehr });
const eingabe = ({ watchSport, ...z }) => ({ ...z, sport: watchSport });
/** Was «das Modell» liefert, und wie oft es gefragt wurde. */
const modell = (ergebnis) => {
  const f = async (p) => (f.gefragt.push(p), ergebnis);
  f.gefragt = [];
  return f;
};

// ── 1. ZUERST DER CODE ──────────────────────────────────────────────────────

test("reicht der Text, baut der Code — ohne Schluessel, ohne Modell", async () => {
  const r = await generateWatchSteps({ ...eingabe(KLAR), thresholds: "" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.quelle, "code");
  assert.equal(kurzform(r.steps), "50 [122-141 bpm] «Locker»");
  assert.equal(r.kurz, "Locker: du kannst dich die ganze Zeit unterhalten.");
});

test("reicht er nicht, ist das Modell dran, und der Grund steht im Log", async (t) => {
  const zeilen = [];
  t.mock.method(console, "info", (s) => zeilen.push(s));
  const r = await generateWatchSteps({ ...eingabe(UNKLAR), thresholds: "" });
  assert.match(zeilen[0], /^generateWatchSteps\("Pyramide"\): das Modell baut die Schritte — Zahl ohne Erklärung/);
  assert.equal(r.ok, false, "ohne Schluessel kann das Modell nicht antworten — der Code hat also nicht geraten");
});

test("der eigene Aufbau geht durch dieselbe Pruefung wie der eines Modells", () => {
  // Der Text beschreibt gut 15 Minuten, geplant sind 45: das laege falsch auf der Uhr.
  const r = schritteAusText({ title: "Athletik", detail: "3 Runden: Pallof Press 12 je Seite, Side Plank 30 s je Seite. 1 Min Pause zwischen den Runden.", sport: "strength", durationMin: 45 });
  assert.equal(r.ok, false);
  assert.match(r.grund, /^Auf der Uhr stünden nur \d+ Min, geplant sind 45 Min\.$/);
});

test("ein Text, den der Leser nicht vertraegt, legt die Uhr nicht still", () => {
  const r = schritteAusText({ title: "Lauf", detail: null, sport: "running", durationMin: 40 });
  assert.equal(r.ok, false);
  assert.ok(r.grund.length > 0);
});

test("nennt der Text zwei Groessen, steht die auf der Uhr, nach der er trainiert", async () => {
  const beides = zeile({ title: "Lockerer Lauf", detail: "50 Min locker bei 5:40–6:10/km, Puls 122–141 bpm.", durationMin: 50, watchSport: "running" });
  for (const [fuehrt, steht] of [["tempo", "50 [5:40-6:10] «Locker»"], ["puls", "50 [122-141 bpm] «Locker»"], ["gefuehl", "50 «Locker»"]]) {
    assert.equal(kurzform((await ensureWatchPlan(beides, "", undefined, { fuehrt })).watchPlan.steps), steht);
  }
});

test("die Minuten im Zielbereich entscheiden bei einer Spanne, und jeder Weg zur Uhr gibt sie mit", async () => {
  const spanne = { title: "Subschwelle", detail: "15 Min einlaufen. 3–4×10 Min knapp unter der Schwelle, 2 Min Trabpause. 10 Min auslaufen.", durationMin: 70, watchSport: "running" };
  const mit = async (arbeitMin) => kurzform((await ensureWatchPlan(zeile(spanne, { arbeitMin }), "")).watchPlan.steps);
  assert.match(await mit(40), /4x\(10 /);
  assert.match(await mit(30), /3x\(10 /);
  for (const [datei, muster] of [
    ["lib/actions.ts", /pushWorkoutToWatch\(user\.sub, \{[^}]*arbeitMin: workout\.arbeitMin/],
    ["lib/watchPushTool.ts", /pushWorkoutToWatch\(userId, \{[^}]*arbeitMin: workout\.arbeitMin/],
    ["lib/uhr/zieleLauf.ts", /const alsPushZeile = [\s\S]{0,500}arbeitMin: r\.arbeitMin/],
  ]) assert.match(lies(datei), muster, datei);
});

// ── 2. WAS GESPEICHERT WIRD ─────────────────────────────────────────────────

test("die Herkunft steht am Plan: Code, Modell, und auch beim vereinfachten Ersatz", async () => {
  assert.equal((await ensureWatchPlan(zeile(KLAR), "")).watchPlan.quelle, "code");
  const steps = [{ kind: "single", stepType: "interval", durationMinutes: 50, description: "Locker" }];
  const vomModell = await ensureWatchPlan(zeile(KLAR), "", undefined, { erzeugen: modell({ ok: true, steps }) });
  assert.equal(vomModell.watchPlan.quelle, "modell");
  // Zehn statt fuenfzig Minuten: der Ersatz geht auf die Uhr, und die Kennzahl weiss weiter, von wem das kam.
  const zuKurz = await ensureWatchPlan(zeile(KLAR), "", undefined, { erzeugen: modell({ ok: true, steps: [{ ...steps[0], durationMinutes: 10 }] }) });
  assert.ok(zuKurz.watchPlan.vereinfacht);
  assert.equal(zuKurz.watchPlan.quelle, "modell");
  assert.equal("quelle" in vereinfachterPlan({ sport: "running" }, "Lauf", 40, "x"), false, "ein alter Plan bekommt keine erfundene Herkunft");
});

test("eine gespeicherte Schrittfolge mit Fehler baut der Code neu, eine ohne bleibt liegen", async () => {
  const falsch = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 10, description: "Locker" }] };
  const neu = await ensureWatchPlan(zeile(KLAR, { watchPlan: falsch }), "", undefined, { neuBeiUnvollstaendig: true });
  assert.equal(kurzform(neu.watchPlan.steps), "50 [122-141 bpm] «Locker»");
  assert.equal(neu.watchPlan.quelle, "code");
  assert.ok(neu.watchPlan.nachgebaut);
  const gut = { sport: "running", steps: [{ kind: "single", stepType: "interval", durationMinutes: 50, description: "Ruhig laufen" }] };
  const alt = await ensureWatchPlan(zeile(KLAR, { watchPlan: gut }), "", undefined, { neuBeiUnvollstaendig: true });
  assert.equal(alt.erzeugt, false);
  assert.equal(alt.watchPlan.steps[0].description, "Ruhig laufen");
});

test("was der Athlet in einem Schritt liest, geht durch den Filter fuer gespeicherte Texte", async () => {
  // Am 24.11.2026 stand ein ganzer JSON-Block im Hinweis eines Schritts.
  const block = '{"stepType": "interval", "durationMinutes": 5}';
  const steps = [
    { kind: "repeat", iterations: 3, description: `Rumpf ${block}`, steps: [
      { kind: "single", stepType: "interval", durationMinutes: 10, description: `Plank ${block}`, uebung: "Plank", hinweis: `Ruecken gerade ${block}` },
      { kind: "single", stepType: "rest", durationMinutes: 1 },
    ] },
  ];
  const r = await ensureWatchPlan(zeile({ title: "Rumpf", detail: "Plank 3×10 Min, Rücken gerade.", durationMin: 33, watchSport: "strength" }), "", undefined, {
    erzeugen: modell({ ok: true, steps, kurz: `Ruhig bleiben, dann Huefte. ${block}` }),
  });
  const text = JSON.stringify([r.watchPlan.steps.map((s) => [s.description, s.steps.map((x) => [x.description, x.hinweis])]), r.watchPlan.kurz]);
  assert.ok(!/stepType|durationMinutes/.test(text), text);
  // Und mit echten Umlauten, wenn das Modell die Umschreibung der Prompts nachahmt (lib/umlaute.ts).
  assert.match(text, /Rumpf.*Plank.*Rücken gerade.*Ruhig bleiben, dann Hüfte\./);
});

test("ob «Uebungen» oder «Übungen» im Plan steht: auf der Uhr stehen dieselben Schritte", () => {
  const flach = (t) => t.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ü/g, "Ue");
  const texte = [
    ["strength", "Rumpf 2 Übungen à 2 Sätze. Kniebeuge 3×8."],
    ["strength", "Kniebeuge 3×8. 8 Min Mobility für Hüfte, Brustwirbelsäule, Schultern."],
    ["strength", "3–4 Übungen à 3 Sätze."],
    ["running", "10 Min einlaufen. 6 Hügelsprints à 10 s, dazwischen 2 Min locker zurück. Danach gleichmässig auslaufen."],
  ];
  for (const [sport, detail] of texte) {
    const [mit, ohne] = [detail, flach(detail)].map((d) => bauePlan({ title: "Kräftigung", detail: d, sport, durationMin: 45 }));
    assert.notEqual(flach(detail), detail);
    assert.deepEqual(ohne, mit, detail);
  }
  // Bei Motocross ist der Titel der Name des Blocks.
  const { steps } = bauePlan({ ...MOTO, title: "Motocross Uebungen", sport: "other" });
  assert.equal(steps.at(-1).description, "Motocross Übungen");
});

// ── 3. NUR DER RAHMEN (MOTOCROSS), UND WAS ER LIEST ─────────────────────────

test("steht nur der Rahmen auf der Uhr, sagt es der Push jedes Mal, und niemand vermisst Wiederholungen", async () => {
  const neu = await ensureWatchPlan(zeile(MOTO), "");
  assert.equal(neu.watchPlan.nurRahmen, true);
  assert.deepEqual(neu.verluste, [{ art: "struktur", text: NUR_RAHMEN }]);
  assert.equal(neu.strukturHinweis, undefined, "die 4×12 Min fehlen absichtlich");
  // Beim zweiten Mal kommt der Plan aus der Datenbank: derselbe Satz, kein neuer Aufbau.
  const wieder = await ensureWatchPlan(zeile(MOTO, { watchPlan: JSON.parse(JSON.stringify(neu.watchPlan)) }), "", undefined, { neuBeiUnvollstaendig: true });
  assert.equal(wieder.erzeugt, false);
  assert.deepEqual(wieder.verluste, [{ art: "struktur", text: NUR_RAHMEN }]);
  // Dieselben Schritte ohne das Zeichen: dort fehlen sie wirklich.
  const { nurRahmen, ...ohne } = neu.watchPlan;
  assert.ok(nurRahmen && uhrHinweis({ detail: MOTO.detail, durationMin: 90, watchPlan: ohne }));
  assert.equal((await ensureWatchPlan(zeile(KLAR), "")).verluste, undefined);
});

test("beim Rahmen steht der Text der Einheit in der Nachricht und in der Beschreibung auf der Uhr", async () => {
  const { watchPlan } = await ensureWatchPlan(zeile(MOTO), "");
  const aufbau = baueAufbau(watchPlan);
  assert.equal(aufbau.nurRahmen, true);
  const text = einheitNachricht({ date: "2026-12-30", title: MOTO.title, detail: MOTO.detail, aufbau }, false);
  assert.ok(text.includes(MOTO.detail) && !text.includes("A  "), text);
  assert.ok(einheitNachricht({ date: "2026-12-30", title: MOTO.title, detail: " ", aufbau }, false).includes("A  "), "ohne Text bleibt der Aufbau");
  const id = "11111111-2222-3333-4444-555555555555";
  assert.equal(trainingsBeschreibung(watchPlan, id, { text: MOTO.detail }), `${MOTO.detail}\n\n${workoutMarker(id)}`);
  const lang = trainingsBeschreibung(watchPlan, id, { text: "Kurven fahren und Griffe locker halten. ".repeat(40) });
  assert.ok(lang.length <= 900, String(lang.length));
  assert.match(lang, /(?:Kurven|fahren|und|Griffe|locker|halten\.) \.\.\.\n\n/, "gekuerzt an einer Wortgrenze, der Marker bleibt");
  // Bei jeder anderen Einheit steht der Ablauf da, nicht der Text.
  const locker = await ensureWatchPlan(zeile(KLAR), "");
  assert.ok(!trainingsBeschreibung(locker.watchPlan, id, { text: KLAR.detail }).includes(KLAR.detail));
  assert.ok(!einheitNachricht({ date: "2026-12-30", ...KLAR, aufbau: baueAufbau(locker.watchPlan) }, false).includes(KLAR.detail));
});

test("die Karte auf /plan klappt beim Rahmen den Text des Coachs auf, sonst bleibt er zu", () => {
  const html = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/einheitAufbauRender.mjs"], { cwd: new URL("..", import.meta.url), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
  const offen = (s) => /<details[^>]*\sopen/.test(s);
  assert.equal(offen(html.rahmen), true);
  assert.equal(offen(html.locker), false);
  assert.ok(html.rahmen.includes("Griffe locker halten") && html.locker.includes("Aufbau der Einheit"));
});

test("die Vorgabe je Uebung sagt, was im Text steht, nicht was die Uhr herunterzaehlt", async () => {
  const kraft = "Side Plank 2×30–45 s je Seite. Farmers Carry 3×40 m. Dead Hang 3× max. Haltezeit. Dips 2× bis kurz vor dem Versagen. Ausfallschritte 3×10 je Bein mit 10 kg.";
  const { watchPlan } = await ensureWatchPlan(zeile({ title: "Kraft", detail: `Plyometrie: 30 Bodenkontakte. ${kraft}`, durationMin: 40, watchSport: "strength" }), "");
  assert.deepEqual(
    baueAufbau(watchPlan).bloecke.flatMap((b) => b.zeilen.map((z) => [z.name, z.vorgabe])),
    [
      ["Plyometrie", "30 Bodenkontakte"],
      // Bis zum 25.12.2026 stand hier «1:30 Min pro Seite»: die Zeit beider Seiten.
      ["Side Plank", "30–45 Sek pro Seite"],
      ["Farmers Carry", "40 m"],
      ["Dead Hang", "maximale Haltezeit"],
      ["Dips", "bis kurz vor dem Versagen"],
      ["Ausfallschritte", "10 Wdh. pro Bein · 10 kg"],
    ],
  );
});

// ── 4. DIE DROSSEL ZAEHLT NUR MODELLAUFRUFE ─────────────────────────────────

async function neuesKonto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `uhr-text-${id}@test.local`, name: "Test" });
  await db.insert(athleteProfiles).values({ userId: id }).onConflictDoNothing();
  return id;
}
async function planzeile(userId, tage, z) {
  const { watchSport, ...rest } = z;
  const [r] = await db
    .insert(plannedWorkouts)
    .values({ userId, date: shiftIsoDate(todayIsoZurich(), tage), day: "Mo", slot: "ganztags", watchEligible: true, watchPlan: { sport: watchSport, steps: [] }, sessionTyp: "z1z2", ...rest })
    .returning();
  return r;
}
const gezaehlt = async (id) => (await db.select().from(rateLimits).where(and(eq(rateLimits.bucket, "watchstep"), eq(rateLimits.schluessel, id))))[0]?.treffer ?? 0;

test("was der Code baut, zaehlt die Drossel nicht; was das Modell bauen muesste, schon", async () => {
  const id = await neuesKonto();
  const klar = await planzeile(id, 1, KLAR);
  for (let i = 0; i < 12; i++) {
    const r = await beschaffeStruktur(id, klar); // immer die Zeile ohne Schritte: jedes Mal ein neuer Aufbau
    assert.equal(r.ok, true, `${i + 1}. Mal: ${r.error}`);
  }
  assert.equal(await gezaehlt(id), 0, "zwoelf Aufbauten in Folge, zehn waeren die Grenze");
  const [gespeichert] = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, klar.id));
  assert.equal(gespeichert.watchPlan.quelle, "code");
  assert.equal(kurzform(gespeichert.watchPlan.steps), "50 [122-141 bpm] «Locker»");

  // Der Ablauf aus dem Text liegt schon da, nur die geplante Dauer sagt etwas anderes: ein Neubau aenderte nichts.
  const widerspruch = { title: "Schwelle", detail: "15 Min einlaufen, 4×5 Min an der Schwelle, 2 Min Trab, 10 Min auslaufen.", durationMin: 30, watchSport: "running" };
  const nurDauer = await planzeile(id, 3, widerspruch);
  const ablauf = [
    { kind: "single", stepType: "warmup", durationMinutes: 15 },
    { kind: "repeat", iterations: 4, steps: [{ kind: "single", stepType: "interval", durationMinutes: 5 }, { kind: "single", stepType: "recovery", durationMinutes: 2 }] },
    { kind: "single", stepType: "cooldown", durationMinutes: 10 },
  ];
  const r = await beschaffeStruktur(id, { ...nurDauer, watchPlan: { sport: "running", steps: ablauf } });
  assert.deepEqual([r.ok, r.erzeugt, r.strukturHinweis], [true, false, "Der beschriebene Ablauf dauert 53 Min, geplant sind 30 Min. Auf der Uhr steht der Ablauf."]);
  assert.equal(await gezaehlt(id), 0);

  const unklar = await planzeile(id, 2, UNKLAR);
  assert.equal((await beschaffeStruktur(id, unklar)).ok, false, "ohne Schluessel gibt es kein Modell");
  assert.equal(await gezaehlt(id), 1);
});

// ── 5. DIE KENNZAHL AUF /admin/technik ──────────────────────────────────────

test("gezaehlt wird, woher die Schritte kommen, mit dem Grund bei den juengsten vom Modell", () => {
  const steps = [{ kind: "single", stepType: "interval", durationMinutes: 50 }];
  const z = (date, z0, plan) => ({ date, title: z0.title, detail: z0.detail, durationMin: z0.durationMin, arbeitMin: null, watchPlan: { sport: z0.watchSport, steps, ...plan } });
  const k = zaehleSchritte([
    z("2027-01-04", KLAR, { quelle: "code" }),
    z("2027-01-05", KLAR, { quelle: "code" }),
    z("2027-01-06", UNKLAR, { quelle: "modell" }),
    z("2027-01-08", KLAR, { quelle: "modell", vereinfacht: "zu kurz" }),
    z("2026-12-01", KLAR, {}),
    { ...z("2027-01-09", KLAR, { quelle: "code" }), watchPlan: { sport: "running", steps: [] } },
    { ...z("2027-01-09", KLAR, {}), watchPlan: null },
  ]);
  assert.deepEqual([k.code, k.modell, k.vereinfacht, k.ohneAngabe], [2, 1, 1, 1]);
  assert.deepEqual(k.vomModell.map((x) => x.date), ["2027-01-08", "2027-01-06"], "die juengste zuerst");
  assert.equal(k.vomModell[0].grund, "heute würde der Code sie bauen");
  assert.match(k.vomModell[1].grund, /^Zahl ohne Erklärung/);
  const viele = zaehleSchritte(Array.from({ length: 12 }, (_, i) => z(`2027-01-${10 + i}`, UNKLAR, { quelle: "modell" })));
  assert.deepEqual([viele.modell, viele.vomModell.length, viele.vomModell[0].date], [12, 8, "2027-01-21"]);
});

test("die Abfrage nimmt nur Zeilen mit Schritten, ab dem Tag, und die Karte faengt einen Ausfall ab", async () => {
  const id = await neuesKonto();
  const titel = `Kennzahl ${id}`;
  const steps = [{ kind: "single", stepType: "interval", durationMinutes: 50 }];
  await planzeile(id, 1, { ...KLAR, title: titel, arbeitMin: 12, watchPlan: { sport: "running", steps, quelle: "code" } });
  await planzeile(id, 2, { ...KLAR, title: titel });
  await planzeile(id, 3, { ...KLAR, title: titel, watchPlan: null });
  await planzeile(id, -3, { ...KLAR, title: titel, watchPlan: { sport: "running", steps } });
  const zeilen = (await getUhrSchritteFuerKpi(todayIsoZurich())).filter((z) => z.title === titel);
  assert.equal(zeilen.length, 1);
  assert.deepEqual([zeilen[0].watchPlan.quelle, zeilen[0].durationMin, zeilen[0].arbeitMin, zeilen[0].detail], ["code", 50, 12, KLAR.detail]);
  const seite = lies("app/admin/technik/page.tsx");
  assert.match(seite, /ladeSchritteKpi\(shiftIsoDate\(todayIsoZurich\(\), -30\)\)\.catch/, "ein Fehler in der Nebenrechnung darf die Technik-Seite nicht kosten");
  assert.match(seite, /titel="Uhr-Schritte — alle Athleten"/);
});
