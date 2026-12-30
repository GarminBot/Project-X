// Essen und Trinken nur, wenn es zaehlt; die Laenge zuletzt im Zug; keine
// Typ-Kuerzel in Plantiteln (30.10.2026).
//
// Fynn: "ich habe bei mir 'kurz' als antwortlänge ausgesucht, aber die sind
// nicht wirklich anderst" und "essensvorschläge sollten nicht jeden tag und
// schon gar nicht jede nachricht kommen". Gemessen seit dem Modellwechsel am
// 25.10.: jede Morgennachricht jedes Kontos mit Essensvorschlag, "kurz" im
// Chat nur ein Viertel kuerzer als "mittel" (Median 500-700 Zeichen).
//
// Geprueft: die reinen Regeln (lib/essensvorschlag.ts, lib/coachStil.ts,
// ohneTypKuerzel) und die drei echten Wege mit abgefangenem Modell gegen die
// lokale Datenbank — was das Modell in der Anfrage tatsaechlich liest.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-essen-laenge";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.OPENROUTER_PROVIDER;
process.env.TELEGRAM_BOT_TOKEN = "123:essen";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const E = await import("../lib/essensvorschlag.ts");
const { satzzahlFuer, schlussErinnerung, LAENGEN_TEXTE } = await import("../lib/coachStil.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, plannedWorkouts, activities, races, rateLimits, connections, coachMessages } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { sendMorningBriefing } = await import("../lib/briefing.ts");
const { sendPostWorkoutFeedback } = await import("../lib/sync.ts");
const { todayIsoIn, shiftIsoDate, currentTimeIn } = await import("../lib/time.ts");

// ── Die reinen Regeln ───────────────────────────────────────────────────────

const e = (title, sessionTyp, durationMin) => ({ title, sessionTyp, durationMin, detail: "" });

test("Morgengruss: Fynns Tage vom 30.10. bis 15.11. — Essensvorschlag nur, wo Essen etwas aendert", () => {
  // 30.10.: lockeres Rad, am Abend das Heimspiel (steht in races, nicht im Plan)
  assert.equal(E.essensvorschlagHeute([e("Lockeres Rad vor dem Heimspiel", "z1z2", 45)], true).ja, true);
  assert.equal(E.essensvorschlagHeute([e("Lockeres Rad vor dem Heimspiel", "z1z2", 45)]).ja, false, "ohne das Spiel ein lockerer Tag");
  assert.equal(E.essensvorschlagHeute([e("Ruhetag nach dem Heimspiel", "ruhe", 0)]).ja, false);
  assert.equal(E.essensvorschlagHeute([e("Lockeres Ausspulen", "z1z2", 42)]).ja, false);
  assert.equal(E.essensvorschlagHeute([e("Kraft In-Season-Erhalt (Deload)", "kraft", 30)]).ja, false);
  assert.equal(E.essensvorschlagHeute([e("Ruhetag", "ruhe", 0), e("Matchli (freiwillig) (fix)", "fix", 90)]).ja, true, "11.11.: das Matchli");
  assert.equal(E.essensvorschlagHeute([e("Schwellenlauf", "schwelle", 55)]).grund, "harte Einheit heute");
  assert.equal(E.essensvorschlagHeute([e("Longrun locker", "z1z2", 72)]).ja, false);
  assert.equal(E.essensvorschlagHeute([e("Longrun", "z1z2", 100)]).grund, "lange Einheit heute (100 Min)");
  assert.equal(E.essensvorschlagHeute([e("Lauf", "z1z2", 40), e("Kraft", "kraft", 35)]).grund, "zwei Einheiten heute");
  // Ohne Typ zaehlt der Titel.
  assert.equal(E.essensvorschlagHeute([{ title: "6×800 m Intervalle", durationMin: 50 }]).ja, true);
  assert.equal(E.essensvorschlagHeute([]).ja, false);
});

test("Nach dem Training: Essen und Trinken nach langer Einheit oder wenn heute noch etwas kommt", () => {
  // 30.10.: 43 Min Rad, am Abend das Heimspiel — Auffuellen zaehlt.
  assert.equal(E.ernaehrungNachEinheit({ dauerMin: 43, heute: [e("Lockeres Rad", "z1z2", 45)], wettkampfHeute: true }).ja, true);
  // 28.10.: 43 Min lockerer Lauf, sonst nichts.
  const locker = E.ernaehrungNachEinheit({ dauerMin: 43, heute: [e("Lockere Einheit", "z1z2", 45)] });
  assert.equal(locker.ja, false);
  assert.match(locker.grund, /kurze Einheit \(43 Min\)/);
  // 29.10.: 86 Min Fussballtraining.
  assert.equal(E.ernaehrungNachEinheit({ dauerMin: 86, heute: [e("Fussballtraining (fix)", "fix", 90)] }).ja, true);
  // Doppeltag: morgens Lauf, abends Kraft.
  assert.equal(E.ernaehrungNachEinheit({ dauerMin: 40, heute: [e("Lauf", "z1z2", 40), e("Kraft", "kraft", 35)] }).ja, true);
});

test("Laenge: kurz ist eine Mitteilung ohne Grenze, ohne Essensvorschlag ist der Morgengruss kuerzer", () => {
  // Fynn, 22.12.2026: "soll kein token limit herschen, sondern einfach eine mitteilung an den bot".
  assert.match(LAENGEN_TEXTE.kurz, /will kuerzere Antworten/);
  assert.match(LAENGEN_TEXTE.kurz, /keine Zusatzthemen/);
  assert.match(LAENGEN_TEXTE.kurz, /Geaendertes, Gespeichertes, Abmachungen, Warnungen und noetige Rueckfragen laesst du nie weg/);
  const zahl = /\b(?:hoechstens|maximal|\d+|ein|zwei|drei|vier|fuenf|sechs|sieben|acht)\b[^.]{0,20}(?:Saetze|Woerter|Zeichen|Tokens)/i;
  for (const t of [LAENGEN_TEXTE.kurz, schlussErinnerung("kurz"), satzzahlFuer("kurz", "morgengruss"), satzzahlFuer("kurz", "morgengruss", false), satzzahlFuer("kurz", "kurznachricht")]) {
    assert.doesNotMatch(t, zahl, t);
  }
  assert.match(satzzahlFuer("mittel", "kurznachricht"), zahl, "Gegenprobe: das Muster erkennt eine Satzzahl");
  // Mit Essensvorschlag bleibt alles wie bisher (Bestandszusage).
  assert.equal(satzzahlFuer("mittel", "morgengruss"), "Sechs bis zehn Saetze");
  assert.equal(satzzahlFuer("mittel", "morgengruss", true), "Sechs bis zehn Saetze");
  assert.equal(satzzahlFuer("mittel", "morgengruss", false), "Vier bis acht Saetze");
  assert.match(satzzahlFuer("kurz", "morgengruss", false), /Kurz.*Morgenzahlen/);
  assert.equal(satzzahlFuer("kurz", "kurznachricht", false), satzzahlFuer("kurz", "kurznachricht", true), "die Nachricht nach dem Training kennt den Schalter nicht");
});

test("Schluss-Erinnerung: Laenge je Stufe, nichts ungefragt anhaengen, nichts wiederholen", () => {
  // Als Einstellung formuliert, nicht als Wunsch von jetzt: stand "er will kuerzere Antworten"
  // neben seiner Bitte «Fass dich kürzer», antwortete das Modell in 2 von 9 Laeufen auf die
  // Nachricht davor (gemessen 22.12.2026).
  assert.match(schlussErinnerung("kurz"), /eingestellt ist kurz, weil er das frueher so wollte/);
  assert.match(schlussErinnerung("kurz"), /geaendert oder gespeichert.*Abmachung.*Warnung stehen immer drin/);
  assert.match(schlussErinnerung("mittel"), /so lang, wie die Frage es verlangt/);
  assert.match(schlussErinnerung("lang"), /ausfuehrlich/);
  for (const l of ["kurz", "mittel", "lang"]) {
    const t = schlussErinnerung(l);
    assert.match(t, /^<auftreten>[\s\S]*<\/auftreten>$/);
    assert.match(t, /Essen, Trinken, Schlaf oder Wetter haengst du nicht ungefragt an/);
    assert.match(t, /wiederholst du sie nicht/);
  }
});

test("Typ-Kuerzel aus dem Kontext fliegen aus Plantiteln, echte Klammern bleiben", () => {
  assert.equal(repo.ohneTypKuerzel("Kraft In-Season-Erhalt (Deload) [strength_training]"), "Kraft In-Season-Erhalt (Deload)");
  assert.equal(repo.ohneTypKuerzel("Lockerer Lauf [running] am Morgen"), "Lockerer Lauf am Morgen");
  assert.equal(repo.ohneTypKuerzel("[id 3f2a-9] Longrun"), "Longrun");
  assert.equal(repo.ohneTypKuerzel("Intervalle [4×4]"), "Intervalle [4×4]");
  assert.equal(repo.ohneTypKuerzel("Schwellenlauf"), "Schwellenlauf");
});

// ── Die echten Wege ─────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
let anfragen = [];
/** Antworten der Reihe nach; ist die Liste leer, kommt ANTWORT. */
let antworten = [];
const ANTWORT = "Passt so.";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(body);
    const text = antworten.length > 0 ? antworten.shift() : ANTWORT;
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: text }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }
  if (u.startsWith("https://api.telegram.org/")) return json({ ok: true, result: { message_id: 1 } });
  return json({ error: "im Test gesperrt" }, 503);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length > 0) {
    await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
    await db.delete(users).where(inArray(users.id, konten));
  }
});

/** Eine Zeitzone, in der es gerade Tag ist — die Rueckmeldung ruht nachts. */
function zoneAmTag() {
  const kandidaten = ["Europe/Zurich", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Asia/Kolkata", "Australia/Sydney", "Asia/Dubai"];
  const z = kandidaten.find((k) => {
    const h = currentTimeIn(k).hour;
    return h >= 8 && h <= 20;
  });
  if (!z) throw new Error("keine Zeitzone mit Tag gefunden");
  return z;
}

let chatNr = 991100;
async function athlet(teil = {}, { telegram = false } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `essen-laenge-${id}@test.invalid`, name: "Fynn" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", ...teil });
  // Morgengruss und Rueckmeldung gehen nur an einen verbundenen Messenger.
  if (telegram) await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chatNr++) });
  return id;
}

/** Was das Modell als Text der letzten Nutzer-Nachricht las — alle Bloecke. */
function letzteNutzerTexte(anfrage) {
  const n = [...anfrage.messages].reverse().find((m) => m.role === "user");
  if (typeof n.content === "string") return [n.content];
  return n.content.filter((b) => b.type === "text").map((b) => b.text);
}

test("Chat: die Schluss-Erinnerung steht als letzter Block hinter der Nachricht des Athleten — mit seiner Laenge", async () => {
  const uid = await athlet({ replyLength: "kurz" });
  anfragen = [];
  await askCoach(uid, "Hallo, wie geht's?");
  assert.equal(anfragen.length, 1);
  const texte = letzteNutzerTexte(anfragen[0]);
  // Die OpenAI-Uebersetzung fuegt Textbloecke zusammen — massgeblich ist das Ende.
  const zusammen = texte.join("\n");
  assert.ok(zusammen.trimEnd().endsWith(schlussErinnerung("kurz")), zusammen.slice(-400));
  assert.ok(zusammen.indexOf("Hallo, wie geht's?") < zusammen.indexOf("<auftreten>"), "die Erinnerung steht HINTER seiner Nachricht");
});

const HEUTE = todayIsoIn("Europe/Zurich");
const ZIEL_HEUTE = { day: { date: HEUTE, calories: 2900, carbs: 400, protein: 140, fat: 80, trainingSummary: "", rationale: "" } };

async function morgengrussPrompt(planZeilen, mitSpiel = false) {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE }, { telegram: true });
  for (const z of planZeilen) {
    await db.insert(plannedWorkouts).values({ userId: uid, date: HEUTE, day: "Fr", herkunft: "coach", detail: "", ...z });
  }
  if (mitSpiel) await db.insert(races).values({ userId: uid, name: "Heimspiel gegen Birr", date: HEUTE, priority: "C", sport: "fussball" });
  anfragen = [];
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(anfragen.length >= 1);
  return letzteNutzerTexte(anfragen[0]).join("\n");
}

test("Morgengruss an einem lockeren Tag: keine Zeile 'Ernaehrung heute', kuerzere Spanne", async () => {
  const p = await morgengrussPrompt([{ title: "Lockeres Ausspulen", sessionTyp: "z1z2", durationMin: 42 }]);
  assert.doesNotMatch(p, /- Ernaehrung heute/);
  assert.match(p, /heute ohne Essensvorschlag, also knapp/);
  assert.match(p, /Vier bis acht Saetze/);
});

test("Morgengruss an einem harten Tag und am Spieltag: der Essensvorschlag mit Grund", async () => {
  const hart = await morgengrussPrompt([{ title: "Schwellenlauf", sessionTyp: "schwelle", durationMin: 55 }]);
  assert.match(hart, /- Ernaehrung heute \(harte Einheit heute\) — .*2900 kcal/);
  assert.match(hart, /der Essensvorschlag braucht Platz/);
  const spiel = await morgengrussPrompt([{ title: "Lockeres Rad vor dem Heimspiel", sessionTyp: "z1z2", durationMin: 45 }], true);
  assert.match(spiel, /- Ernaehrung heute \(Wettkampf oder Spiel heute\)/);
});

async function nachTrainingPrompt(durationMin) {
  const uid = await athlet({ timezone: zoneAmTag() }, { telegram: true });
  await db.insert(activities).values({
    userId: uid, source: "Garmin", externalId: `essen-${randomUUID()}`, type: "Lauf", title: "Lockerer Lauf",
    date: new Date().toISOString().slice(0, 10), distanceKm: durationMin / 6, durationMin, avgHr: 142, rpe: 3,
    // Mit Aufzeichnung: ohne sie wartet die Rueckmeldung (wartetAufAufzeichnung, lib/sync.ts).
    garminDetailAt: new Date(),
  });
  anfragen = [];
  await sendPostWorkoutFeedback(uid);
  assert.ok(anfragen.length >= 1, "die Rueckmeldung kommt vom Modell");
  return letzteNutzerTexte(anfragen[0]).join("\n");
}

test("Nach 43 Minuten locker: 'Essen/Trinken jetzt: weglassen' und keine Trinkmenge", async () => {
  const p = await nachTrainingPrompt(43);
  assert.match(p, /Essen\/Trinken jetzt: weglassen \(kurze Einheit \(43 Min\), heute nichts mehr geplant\)/);
  assert.match(p, /Essen und Trinken NUR, wenn unter den Fakten 'Essen\/Trinken jetzt: ansprechen' steht/);
  assert.doesNotMatch(p, /Rehydration fuer diese Einheit/, "keine Trinkmenge, wenn Essen und Trinken wegbleiben");
});

test("Nach 90 Minuten: 'Essen/Trinken jetzt: ansprechen', mit Trinkmenge wie bisher", async () => {
  const p = await nachTrainingPrompt(90);
  assert.match(p, /Essen\/Trinken jetzt: ansprechen \(lange Einheit \(90 Min\)\)/);
  assert.match(p, /Rehydration fuer diese Einheit: \d+-\d+ ml/);
});

test("Plantitel: setPlannedWorkout schreibt ohne Typ-Kuerzel", async () => {
  const uid = await athlet();
  const tag = shiftIsoDate(HEUTE, 6);
  await repo.setPlannedWorkout(uid, tag, { day: "Do", title: "Kraft In-Season-Erhalt (Deload) [strength_training]", detail: "30 Min" });
  const [zeile] = await db.select().from(plannedWorkouts).where(and(eq(plannedWorkouts.userId, uid), eq(plannedWorkouts.date, tag)));
  assert.equal(zeile.title, "Kraft In-Season-Erhalt (Deload)");
});

// ── Was er nicht isst, steht nie im Vorschlag (Alain, Vegetarier, 22.–30.10.) ──

const VEGI = { form: "vegetarisch", allergien: ["nuesse"] };

test("Morgengruss mit Ernaehrungsform: die Zeile nennt, was er isst, und die Anweisung verlangt, dass jedes Beispiel passt", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE, ernaehrungVorlieben: VEGI }, { telegram: true });
  await db.insert(plannedWorkouts).values({ userId: uid, date: HEUTE, day: "Fr", herkunft: "coach", detail: "", title: "Schwellenlauf", sessionTyp: "schwelle", durationMin: 55 });
  anfragen = [];
  antworten = ["Guten Morgen. Heute Schwellenlauf. Mittags eine Faust Reis mit Linsen."];
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  const p = letzteNutzerTexte(anfragen[0]).join("\n");
  assert.match(p, /- Ernaehrung heute \(harte Einheit heute\) — .*Was er isst: vegetarisch · ohne Nüsse/);
  assert.match(p, /haelt sich JEDES Beispiel daran/);
  assert.equal(anfragen.length, 1, "ein passender Vorschlag braucht keinen zweiten Versuch");
});

test("Morgengruss: schlaegt der Entwurf einem Vegetarier Poulet vor, kommt EIN zweiter Versuch — und nur der passende geht hinaus", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE, ernaehrungVorlieben: VEGI }, { telegram: true });
  await db.insert(plannedWorkouts).values({ userId: uid, date: HEUTE, day: "Fr", herkunft: "coach", detail: "", title: "Schwellenlauf", sessionTyp: "schwelle", durationMin: 55 });
  const PASSEND = "Guten Morgen. Heute Schwellenlauf. Mittags eine Faust Reis mit einer Handfläche Tofu.";
  anfragen = [];
  antworten = ["Guten Morgen. Heute Schwellenlauf. Mittags eine Handfläche Poulet mit Reis.", PASSEND];
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(anfragen.length, 2);
  assert.match(letzteNutzerTexte(anfragen[1]).join("\n"), /nannte .*Poulet.* das isst er nicht/i);
  const [gesendet] = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.ok(gesendet.content.startsWith(PASSEND), gesendet.content);
});

test("Morgengruss: passt auch der zweite Entwurf nicht, geht er ohne Essensvorschlag hinaus", async () => {
  const uid = await athlet({ nutritionTargets: ZIEL_HEUTE, ernaehrungVorlieben: VEGI }, { telegram: true });
  await db.insert(plannedWorkouts).values({ userId: uid, date: HEUTE, day: "Fr", herkunft: "coach", detail: "", title: "Schwellenlauf", sessionTyp: "schwelle", durationMin: 55 });
  const OHNE = "Guten Morgen. Heute Schwellenlauf, 55 Minuten.";
  anfragen = [];
  antworten = ["Mittags Poulet.", "Abends Lachs.", OHNE];
  const r = await sendMorningBriefing(uid, HEUTE);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(anfragen.length, 3);
  assert.match(letzteNutzerTexte(anfragen[2]).join("\n"), /Lass den Essensvorschlag heute ganz weg/);
  const [gesendet] = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, uid), eq(coachMessages.role, "assistant")));
  assert.ok(gesendet.content.startsWith(OHNE), gesendet.content);
});

test("Morgengruss: eine spaete Nachricht erwaehnt er nicht, also braucht sie auch keinen Grund", async () => {
  // «Erfinde keinen Grund» genuegte nicht: rund vierzig Berichte entschuldigten sich, viele mit einem
  // erfundenen («der Vormittag ist bei mir durchgelaufen»). In Wahrheit wartet der Bericht auf die Nacht.
  const p = await morgengrussPrompt([{ title: "Lockeres Ausspulen", sessionTyp: "z1z2", durationMin: 42 }]);
  assert.match(p, /Dass du dich spaeter meldest als sonst, erwaehnst du nicht: keine Entschuldigung und kein Grund/);
  const alles = JSON.stringify(anfragen[0].messages);
  assert.match(alles, /Dass eine Nachricht spaeter kommt als sonst, erwaehnst du nicht von dir aus/, "und so im gemeinsamen Kern");
  assert.doesNotMatch(alles, /sag (?:notfalls kurz|nur), dass du dich (?:heute )?spaeter meldest/, "nirgends mehr die Aufforderung dazu");
});

test("Kontext: die Phase eines Coach-Plans ist als Planungszeitraum markiert, die Rotation nicht", async () => {
  const mit = await athlet({ planPhaseLabel: "Entlastungswoche – Aufbau geht am Mo 09.11 weiter", planPhaseFocus: "Erholung" });
  const profile = await repo.getAthleteProfile(mit);
  const text = buildAthleteContext({ profile, memory: [], activities: [], healthDays: [], zyklusTage: [], races: [], plan: [], compact: true, mahlzeitenFenster: [], currentPhase: { label: profile.planPhaseLabel, focus: "Erholung" } });
  assert.match(text, /Phase: Entlastungswoche – Aufbau geht am Mo 09\.11 weiter \(aus der letzten Planung — ob das schon fuer DIESE Woche gilt/);
  const ohne = await athlet();
  const p2 = await repo.getAthleteProfile(ohne);
  const t2 = buildAthleteContext({ profile: p2, memory: [], activities: [], healthDays: [], zyklusTage: [], races: [], plan: [], compact: true, mahlzeitenFenster: [] });
  assert.doesNotMatch(t2, /aus der letzten Planung/);
});

test("beide Chat-Wege haengen die Schluss-Erinnerung an (der Web-Chat hat keinen eigenen Durchlauf-Test)", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(quelle, /schlussErinnerung\(stilFuer\(profile\)\.length\)/, datei);
  }
});
