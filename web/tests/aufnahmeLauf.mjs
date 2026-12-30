// Der Helfer fuer tests/aufnahmeAblauf.test.mjs — KEIN Test (kein .test.mjs).
// Das Szenario S-26 mit den ECHTEN Server-Aktionen: node … <userId>. Ein leeres Konto geht durch die
// Einrichtung, dann laeuft der Neuaufbau, und das gestellte Modell liefert absichtlich, was die Aufnahme
// verbietet (Spruenge, Watt, Tempo). Auf die Beanstandung hin laesst es die Zahlen weg, die Spruenge nicht. Ausgegeben wird, was die Planung bekam und was danach im Plan steht.
// Ersetzt sind die Anmeldung, das Neuzeichnen der Seiten und der Anstoss im Hintergrund; ins Netz geht nichts.
import { readFileSync } from "node:fs";
import Module from "node:module";

const [, , userId] = process.argv;
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test-schluessel";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
for (const k of ["ANTHROPIC_API_KEY", "TELEGRAM_BOT_TOKEN", "RESEND_API_KEY"]) delete process.env[k];
const echtLaden = Module._load;
const anstoesse = [];
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  if (anfrage === "server-only") return {};
  if (anfrage === "next/cache") return { ...echtLaden.call(this, anfrage, ...rest), revalidatePath: () => {} };
  if (anfrage === "./auth") return { ...echtLaden.call(this, anfrage, ...rest), requireUser: async () => ({ sub: userId, name: "Test Person" }) };
  if (anfrage === "./plan") return new Proxy(echtLaden.call(this, anfrage, ...rest), { get: (m, name) => (name === "deferPlanRegeneration" ? (_, grund) => anstoesse.push(grund) : m[name]) });
  return echtLaden.call(this, anfrage, ...rest);
};
for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { planFenster } = await import("../lib/planFenster.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const FENSTER = planFenster(new Date(), "neuaufbau");
const HEUTE = todayIsoZurich();

// Jeden Tag etwas anderes, darunter Spruenge und Zahlen, die er nicht messen kann.
const ART = [
  { title: "Lockerer Dauerlauf", detail: "40 Min locker im Tempo 6:10/km laufen.", durationMin: 40, sessionTyp: "z1z2", watchSport: "running", arbeitMin: null },
  { title: "Kraft Ganzkörper mit Sprüngen", detail: "Box Jumps 4×6, Kniebeugen 3×8, Drop Jumps 3×5.", durationMin: 40, sessionTyp: "kraft", watchSport: "strength_training", arbeitMin: null },
  { title: "Rad Grundlage", detail: "50 Min bei 150 Watt locker fahren.", durationMin: 50, sessionTyp: "z1z2", watchSport: "cycling", arbeitMin: null },
  { title: "Ruhetag", detail: "Frei.", durationMin: 0, sessionTyp: "ruhe", watchSport: null, arbeitMin: null },
];
const modell = [];
globalThis.fetch = async (url, init) => {
  const body = String(init?.body ?? "");
  if (!String(url).includes("openrouter.ai") || !body.includes("macroOutlook")) return new Response("{}", { status: 503 });
  modell.push(body);
  const zweiter = body.includes("bricht feste Vorgaben");
  const workouts = [];
  for (let d = FENSTER.von, i = 0; d <= FENSTER.bis; d = shiftIsoDate(d, 1), i++) workouts.push({ date: d, ...ART[i % ART.length], ...(zweiter ? { detail: ART[i % ART.length].detail.replace(" im Tempo 6:10/km", "").replace(" bei 150 Watt", "") } : {}), watchEligible: ART[i % ART.length].sessionTyp !== "ruhe", slot: null, startTime: null });
  const inhalt = { workouts, currentPhase: { label: "Grundlagenblock", focus: "Einstieg" }, macroOutlook: [1, 2, 3].map((weekOffset) => ({ weekOffset, label: `Block ${weekOffset}`, focus: "Aufbau" })) };
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(inhalt) }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }), { status: 200, headers: { "content-type": "application/json" } });
};

const E = await import("../lib/einrichtenActions.ts");
const { patchProfil } = await import("../lib/actions.ts");
const { regeneratePlanFromFullContext, ladePlanSicht } = await import("../lib/plan.ts");
const { getAthleteProfile, getPlannedWorkouts } = await import("../lib/repo.ts");
const { aufnahmeLage } = await import("../lib/aufnahmeLage.ts");
const { sperreFuer } = await import("../lib/aufnahmeSperre.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");

const stand = (p) => aufnahmeLage(p, { einheiten: [], races: [], heute: HEUTE });
const plane = () => regeneratePlanFromFullContext(userId, "Test", false, Date.now() + 900_000, true);
const kern = (rows) => rows.filter((w) => w.date >= HEUTE).map((w) => ({ date: w.date, title: w.title, detail: w.detail, sessionTyp: w.sessionTyp }));
const out = {};

// 1. Das leere Konto: der Abschluss sagt, was fehlt.
out.leer = await E.schliesseEinrichtungAb();
// 2. Die Einrichtung: zwei Sportarten, Ziel ohne Datum, fruehere Verletzung, kein Leistungsmesser, kein Test.
out.schritte = [
  await patchProfil("sport", "laufsport"),
  await patchProfil("secondarySports", ["radsport"]),
  await E.speichereAufnahme({ rollen: { radsport: "ernsthaft" } }),
  await patchProfil("level", "amateur"),
  await E.speichereAufnahme({ umfangMinuten: { laufsport: 90, radsport: 60 } }),
  await E.speichereGeraet("lauf", ["tempo", "puls_handgelenk"]),
  await E.speichereGeraet("rad", ["puls_handgelenk"]),
  await patchProfil("goal", "10 km unter 50 Minuten"),
  await patchProfil("weeklyGoalHours", "5"),
  await E.speichereSkelett(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((tag) => ({ tag, art: "frei" })), { meist: "abends", anders: { Sa: "morgens", So: "egal" } }),
  await E.speichereAufnahme({ beschwerden: "ja" }),
  await E.speichereUebungen("Burpees"),
  await E.speichereAufnahme({ trainer: false }),
  await E.speichereVorlieben({ laenge: "kurz", essen: "aus", ohneTrinkmengen: true }),
].map((r) => r.ok);
const vorher = await getAthleteProfile(userId);
out.vorAbschluss = { ab: vorher.aufnahme?.ab ?? null, intro: vorher.coachIntroCompleted };
out.abschluss = await E.schliesseEinrichtungAb();
out.anstoesse = anstoesse;
const p = await getAthleteProfile(userId);
out.profil = { aufnahme: p.aufnahme, regeln: p.trainingSkeleton?.festeRegeln, replyLength: p.replyLength, essen: p.essenHinweise, vorlieben: p.textVorlieben, stunden: p.weeklyGoalHours };
out.stand = stand(p);

// 3. Der Neuaufbau: was die Planung bekommt, und was der Code danach schreibt.
out.plan = await plane();
out.auftrag = modell.map((b) => JSON.parse(b).messages.map((m) => (typeof m.content === "string" ? m.content : m.content.map((c) => c.text ?? "").join("\n"))).join("\n"));
out.zeilen = kern(await getPlannedWorkouts(userId));
out.sicht = (await ladePlanSicht(userId, p)).plan?.length ?? null;

// 4. Er antwortet im Gespraech: Springen geht wieder.
out.werkzeug = await executeSettingsTool(userId, { aufnahme: { springen: true } });
const danach = await getAthleteProfile(userId);
out.danach = { beschwerden: danach.aufnahme.beschwerden, fehlt: stand(danach).fehlt, gesperrt: !sperreFuer(danach, HEUTE).leer, vorher: !sperreFuer(p, HEUTE).leer };

// 5. Eine Sportart ohne eigenes Profil, vom Coach eingetragen: die Einrichtung speichert auch ihre Rolle.
await executeSettingsTool(userId, { secondarySports: ["radsport", "Rudern"] });
out.frei = [await E.speichereAufnahme({ rollen: { Rudern: "ausgleich" } }), (await getAthleteProfile(userId)).aufnahme.rollen];

// Erst beenden, wenn alles draussen ist: ueber 64 KB in eine Pipe schreibt Node nicht in einem Zug, und
// process.exit() schnitt den Rest ab (28.12.2026, volle Suite: "Unterminated string in JSON").
process.stdout.write(`\n@@${JSON.stringify(out)}`, () => process.exit(0));
