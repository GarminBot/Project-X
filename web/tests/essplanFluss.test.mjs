// Der Wochen-Ernaehrungsplan gegen die lokale Datenbank — mit abgefangenem
// Netz: OpenRouter (das Modell), Telegram und Resend.
//
// Geprueft wird der ECHTE Weg (Grundlage, Routing, strukturierter Aufruf,
// Pruefung, Speichern, Versand), nicht eine Nachbildung. Die Modellantworten
// sind so gewaehlt, dass jeder Pfad einen ANDEREN Ausgang hat: ein Plan mit
// Poulet fuer einen Vegetarier darf nicht gespeichert werden, ein Plan mit
// Pilzen (die er nicht mag) nur, wenn der zweite Entwurf schlechter ist.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, coachMessages, connections, ernaehrungsplaene, healthMetrics, plannedWorkouts, races } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { planZeitraum } = await import("../lib/essplan.ts");
const { todayIsoIn } = await import("../lib/time.ts");
const { erstelleEssplan } = await import("../lib/essplanErstellen.ts");
const { ladeAktuellenEssplan, leseEssplanKandidaten, speichereEssplan } = await import("../lib/essplanRepo.ts");
const { versendeEssplan } = await import("../lib/essplanVersand.ts");
const { essplanLauf, pruefeEssplaene } = await import("../lib/essplanRunde.ts");
const { executeEssplanTool } = await import("../lib/essplanTool.ts");
const { ladeEssplanGrundlage } = await import("../lib/essplanGrundlage.ts");
const { getAthleteProfile } = await import("../lib/repo.ts");

// ── Netz ────────────────────────────────────────────────────────────────────
const echtesFetch = globalThis.fetch;
let antworten = [];
let anfragen = [];
const netz = { telegram: [], resend: [] };
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    anfragen.push(body);
    const inhalt = antworten.length > 0 ? antworten.shift() : "{}";
    return new Response(
      JSON.stringify({
        model: body.model,
        provider: "TestProvider",
        choices: [{ message: { content: inhalt }, finish_reason: "stop" }],
        usage: { prompt_tokens: 100, completion_tokens: 50 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  if (u.startsWith("https://api.telegram.org/")) {
    netz.telegram.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://api.resend.com/")) {
    netz.resend.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ id: "test" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return echtesFetch(url, init);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto(profil = {}, name = "Esther Essplan") {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `essplan-${id}@test.invalid`, name });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    heightCm: 180,
    birthYear: 1995,
    sex: "m",
    timezone: "Europe/Zurich",
    ...profil,
  });
  await db.insert(healthMetrics).values({ userId: id, date: todayIsoIn("Europe/Zurich"), source: "Manuell", weightKg: 72 });
  return id;
}

const heute = todayIsoIn("Europe/Zurich");
const zeitraum = planZeitraum(heute);

// Protein je Tag 35+40+40+15 = 130 g — genau das Ziel dieser Testkonten
// (72 kg x 1.8 g/kg). Mit `proteinTag` laesst sich ein Tag darunter bauen.
//
// Seit dem 26.10.2026 eine abwechslungsreiche Woche (lib/essplanVielfalt.ts):
// vier Fruehstuecke, drei Reste-Mittage, sieben Abendessen — vegetarisch und
// ohne Nuesse und Pilze, weil die Konten unten das so angeben. `abend` setzt
// dasselbe Abendessen an alle sieben Tage, `abende`, `mittage` und `fruehstueck` je Tag.
const FRUEHSTUECKE = ["Overnight Oats mit Beeren", "Rührei mit Vollkornbrot", "Birchermüesli mit Apfel", "Joghurt mit Granola", "Overnight Oats mit Zwetschgen", "Rührei mit Spinat", "Birchermüesli"];
const MITTAGE = ["Reste vom Vorabend", "Linsensalat mit Feta", "Reste vom Vorabend", "Gemüsesuppe mit Brot", "Reste vom Vorabend", "Kartoffelsalat mit Ei", "Quinoa-Bowl mit Kichererbsen"];
const ABENDE = ["Linsencurry mit Reis", "Gemüse-Lasagne", "Chili sin Carne mit Reis", "Ofengemüse mit Halloumi", "Kürbisrisotto", "Shakshuka mit Brot", "Spinat-Gnocchi mit Tomaten"];
function planJson({ abend = null, abende = ABENDE, fruehstueck = FRUEHSTUECKE, mittage = MITTAGE, ohneTag = null, proteinTag = null } = {}) {
  return JSON.stringify({
    tage: zeitraum
      .filter((d) => d !== ohneTag)
      .map((datum, i) => ({
        datum,
        fokus: "Normal essen, Kohlenhydrate rund ums Training.",
        mahlzeiten: [
          { art: "fruehstueck", gericht: fruehstueck[i % fruehstueck.length], portion: "80 g Haferflocken, 250 ml Milch", proteinG: i === proteinTag ? 10 : 35, zeitpunkt: null },
          { art: "mittag", gericht: mittage[i % mittage.length], portion: "1 Portion", proteinG: i === proteinTag ? 15 : 40, zeitpunkt: null },
          { art: "abend", gericht: abend ?? abende[i % abende.length], portion: "80 g Linsen, 90 g Reis", proteinG: 40, zeitpunkt: null },
          { art: "snack", gericht: "Banane", portion: "1 Stück", proteinG: 15, zeitpunkt: "vor dem Training" },
        ],
      })),
    einkaufsliste: [{ kategorie: "Vorrat", artikel: [{ name: "Linsen", menge: "560 g" }, { name: "Reis", menge: "630 g" }] }],
    tipps: ["Sonntag Reis vorkochen."],
  });
}
const text = (anfrage) => JSON.stringify(anfrage.messages ?? anfrage);
const plaene = (id) => db.select().from(ernaehrungsplaene).where(eq(ernaehrungsplaene.userId, id));
const profil = async (id) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0];

test("Poulet fuer einen Vegetarier: erster Entwurf verworfen, zweiter mit Befund ans Gegenmodell — gespeichert wird der saubere", async () => {
  const id = await konto({ essplanVersandtag: "Mo", ernaehrungVorlieben: { form: "vegetarisch", allergien: ["nuesse"] } });
  anfragen = [];
  antworten = [planJson({ abend: "Pouletbrust mit Reis" }), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 2, "genau zwei Entwuerfe");
  assert.notEqual(anfragen[0].model, anfragen[1].model, "der zweite geht ans Gegenmodell");
  // GLM zuerst, DeepSeek danach (am 24.09. kurz umgekehrt, siehe route()).
  assert.equal(anfragen[0].model, "z-ai/glm-5.3-flash", "der erste Entwurf kommt von GLM");
  // Seit dem 25.10.2026 ist das Gegenmodell V4.1 Flash (vorher V4 Flash 0731).
  assert.equal(anfragen[1].model, "deepseek/deepseek-v4.1-flash-1017", "der zweite vom Gegenmodell DeepSeek");
  // Die eigene Grenze kommt an — "profile_update" haette 4'000 geschickt und
  // eine Woche samt GLMs Reasoning abgeschnitten.
  assert.equal(anfragen[0].max_tokens, 12_000);
  assert.doesNotMatch(text(anfragen[0]), /<nachbessern>/);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*pouletbrust/i, "der zweite Entwurf bekommt den Befund des ersten");
  // Die Anfrage traegt, was gerechnet wurde, und was er isst.
  assert.match(text(anfragen[0]), /Proteinziel: \d+ g pro Tag/);
  assert.match(text(anfragen[0]), /Ernährungsform: Vegetarisch/);
  assert.match(text(anfragen[0]), /Allergien\/Unverträglichkeiten: Nüsse/);

  const [zeile] = await plaene(id);
  assert.equal(zeile.startDatum, heute);
  assert.equal(zeile.quelle, "seite");
  assert.equal(zeile.inhalt.tage.length, 7);
  assert.equal(zeile.inhalt.tage[0].mahlzeiten.find((m) => m.art === "abend").gericht, "Linsencurry mit Reis");
  assert.ok(zeile.inhalt.tage.every((t) => t.mahlzeiten.every((m) => !/poulet/i.test(m.gericht))), "gespeichert ist der zweite, saubere Entwurf");
  assert.deepEqual(r.weich, [], "der saubere Entwurf ist auch abwechslungsreich");
  assert.equal(zeile.grundlage.proteinZielG, 130, "1.8 g je kg bei 72 kg, auf 5 g gerundet");
  assert.ok(zeile.grundlage.tage.every((t) => t.kcal > 1500 && t.trinkenMinMl > 0), "Energie und Trinken je Tag gerechnet");
  assert.equal((await profil(id)).essplanSpur.status, "erstellt");
});

// 28.12.2026: gespeichert wird, was ins Feld passt, geprueft der ganze Text.
test("Eine Allergie im Teil, der nicht ins Feld passt: der Entwurf geht trotzdem nicht raus", async () => {
  const id = await konto({ ernaehrungVorlieben: { allergien: ["erdnuesse"] } });
  anfragen = [];
  antworten = [planJson({ abende: [`Hirsepfanne mit Lauch, ${"Fenchel, ".repeat(14)}gerösteten Erdnüssen`, ...ABENDE.slice(1)] }), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 2);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*erdnuessen/i);
  assert.equal((await plaene(id))[0].inhalt.tage[0].mahlzeiten.find((m) => m.art === "abend").gericht, "Linsencurry mit Reis");
});

test("Beide Entwuerfe mit Poulet: kein Plan, Grund in der Spur — und der Versuch zaehlt", async () => {
  const id = await konto({ ernaehrungVorlieben: { form: "vegetarisch" } });
  anfragen = [];
  antworten = [planJson({ abend: "Pouletbrust mit Reis" }), planJson({ abend: "Rindsgeschnetzeltes" })];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch", versuch: 1 });
  assert.equal(r.ok, false);
  assert.equal(r.bezahlt, true);
  assert.match(r.grund, /rindsgeschnetzeltes|pouletbrust/i);
  assert.equal((await plaene(id)).length, 0, "ein Plan mit Fleisch geht nie in die Datenbank");
  const spur = (await profil(id)).essplanSpur;
  assert.equal(spur.status, "fehler");
  assert.equal(spur.start, heute);
  assert.equal(spur.versuche, 1);
});

test("Nur Weiches (Pilze) im ersten, Hartes im zweiten Entwurf: der erste gilt", async () => {
  const id = await konto({ ernaehrungVorlieben: { form: "vegetarisch", abneigungen: "Pilze" } });
  antworten = [planJson({ abend: "Pilzrisotto" }), planJson({ abend: "Pouletbrust mit Reis" })];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.ok(r.weich.length > 0);
  const [zeile] = await plaene(id);
  assert.ok(zeile.inhalt.tage[0].mahlzeiten.some((m) => m.gericht === "Pilzrisotto"));
});

test("Ein Tag weit unter dem Proteinziel: nachbessern lassen — der Befund nennt Tag und Zahl", async () => {
  const id = await konto();
  anfragen = [];
  antworten = [planJson({ proteinTag: 2 }), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 2);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*Protein 80 g statt rund 130 g/);
  assert.deepEqual(r.weich, [], "der zweite Entwurf trifft das Ziel und gilt");
  const [zeile] = await plaene(id);
  assert.equal(zeile.inhalt.tage[2].mahlzeiten.reduce((s, m) => s + m.proteinG, 0), 130);
});

test("Ein fehlender Tag im ersten Entwurf wird nachgebessert, nicht still verschoben", async () => {
  const id = await konto();
  anfragen = [];
  antworten = [planJson({ ohneTag: zeitraum[3] }), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*fehlt/);
  assert.equal((await plaene(id))[0].inhalt.tage.length, 7);
});

// «Ein Coach in allen Nachrichten» (R-141, 24.12.2026) gilt auch fuer den Essensplan.
test("Der Plan kennt das Gespraech der letzten vier Tage: auswaerts essen zaehlt in keiner Regel", async () => {
  const id = await konto();
  const vor = (tage, role, content) => ({ userId: id, role, content, createdAt: new Date(Date.now() - tage * 86_400_000) });
  await db.insert(coachMessages).values([
    vor(6, "user", "Am liebsten hätte ich mal wieder Raclette."),
    vor(1.1, "assistant", "Morgen steht der lockere Lauf."),
    vor(1, "user", "Diese Woche bin ich vier Abende bei Freunden zum Essen."),
  ]);
  anfragen = [];
  antworten = [planJson({ abende: ["Auswärts essen", "Auswärts essen", "Auswaerts essen (bei Freunden)", "Auswärts essen", ...ABENDE.slice(4)] })];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(r.ok, r.grund);
  assert.deepEqual(r.weich, [], "viermal auswaerts ist keine Wiederholung");
  assert.equal(anfragen.length, 1);
  const nutzer = anfragen[0].messages.filter((m) => m.role === "user").map((m) => (typeof m.content === "string" ? m.content : m.content.map((c) => c.text).join("\n"))).join("\n");
  assert.match(nutzer, /<letzte_wortwechsel>[\s\S]*Du: Morgen steht der lockere Lauf\.\n\[[^\]]+\] Er: Diese Woche bin ich vier Abende bei Freunden zum Essen\.\n<\/letzte_wortwechsel>\nAus dem Gespräch zählt/);
  assert.doesNotMatch(nutzer, /Raclette/, "aelter als vier Tage");

  // Ohne Gespraech steht auch der Auftrag dazu nicht da.
  anfragen = [];
  antworten = [planJson()];
  await erstelleEssplan(await konto(), { start: heute, quelle: "seite" });
  assert.doesNotMatch(text(anfragen[0]), /letzte_wortwechsel|Auswärts essen/);
});

test("Fremde Schriftzeichen im Entwurf: neu schreiben, nie speichern (R-154)", async () => {
  const id = await konto();
  const verdorben = JSON.parse(planJson());
  verdorben.tage[2].fokus = "Nachschub direkt nach dem Rad, damit beide Einheiten今天 gut gehen.";
  anfragen = [];
  antworten = [JSON.stringify(verdorben), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(r.ok, r.grund);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*fremden Schrift/);
  assert.doesNotMatch(JSON.stringify((await plaene(id))[0].inhalt), /今/);

  // Beide verdorben: kein Plan, und der Grund steht ohne Technik da.
  const zweites = await konto();
  antworten = [JSON.stringify(verdorben), JSON.stringify(verdorben)];
  const nichts = await erstelleEssplan(zweites, { start: heute, quelle: "automatisch", versuch: 1 });
  assert.deepEqual([nichts.ok, nichts.grund], [false, "Der Entwurf war nicht lesbar."]);
  assert.equal((await plaene(zweites)).length, 0);
});

test("Tagesfokus und Tipps handeln vom Essen: ein Rat zum Schlaf faellt weg, ohne zweiten Entwurf (R-151)", async () => {
  const id = await konto();
  const entwurf = JSON.parse(planJson());
  entwurf.tage[0].fokus = "Mittag kohlenhydratreich, nach dem Training vollständige Mahlzeit, früh ins Bett.";
  entwurf.tage[1].fokus = "Früh ins Bett.";
  entwurf.tipps = ["Sonntag Reis vorkochen.", "Früh ins Bett."];
  anfragen = [];
  antworten = [JSON.stringify(entwurf)];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 1);
  const [zeile] = await plaene(id);
  assert.equal(zeile.inhalt.tage[0].fokus, "Mittag kohlenhydratreich, nach dem Training vollständige Mahlzeit.");
  assert.equal(zeile.inhalt.tage[1].fokus, "");
  assert.deepEqual(zeile.inhalt.tipps, ["Sonntag Reis vorkochen."]);
});

test("Was im gestrichenen Rat zum Schlaf steht, haelt keinen Plan auf", async () => {
  const id = await konto({ ernaehrungVorlieben: { allergien: ["erdnuesse"] } });
  const entwurf = JSON.parse(planJson());
  entwurf.tipps = ["Sonntag Reis vorkochen.", "Mit einer Handvoll Erdnüsse früh ins Bett."];
  anfragen = [];
  antworten = [JSON.stringify(entwurf)];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 1);
  assert.deepEqual((await plaene(id))[0].inhalt.tipps, ["Sonntag Reis vorkochen."]);
});

// Probe mit dem echten Modell, 24.12.2026: die Schwelle war um 17:30, und das Fruehstueck hiess «1–2 h vor
// dem Lauf». Am selben Tag begann der Fokus mit «Morgen Schwelle».
test("Der Essensplan kennt die Uhrzeit der Einheit und nennt den Tag beim richtigen Namen", async () => {
  const id = await konto();
  await db.insert(plannedWorkouts).values([
    { userId: id, date: zeitraum[1], day: "X", title: "Schwelle 4x8 Min", sessionTyp: "schwelle", durationMin: 63, startTime: "17:30" },
    { userId: id, date: zeitraum[2], day: "X", title: "Longrun", sessionTyp: "longrun", durationMin: 100, slot: "am" },
    { userId: id, date: zeitraum[3], day: "X", title: "Kraft Rumpf", sessionTyp: "kraft", slot: "pm" },
    { userId: id, date: zeitraum[4], day: "X", title: "Lockerer Lauf", sessionTyp: "z1z2", durationMin: 40 },
    { userId: id, date: zeitraum[5], day: "X", title: "Beweglichkeit", sessionTyp: "mobility" },
  ]);
  const entwurf = JSON.parse(planJson());
  entwurf.tage[1].fokus = "Morgen Schwelle 4×8 Min: mittags die grosse Portion Reis.";
  entwurf.tage[2].fokus = "Morgen Longrun (100 Min): früh etwas Leichtes.";
  entwurf.tage[3].fokus = "Morgen lockerer Lauf: heute normal essen.";
  anfragen = [];
  antworten = [JSON.stringify(entwurf)];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(r.ok, r.grund);
  const text = JSON.stringify(anfragen[0]);
  for (const s of ["Schwelle 4x8 Min (63 Min., 17:30 Uhr)", "Longrun (100 Min., morgens)", "Kraft Rumpf (abends)", "Lockerer Lauf (40 Min.)"]) assert.ok(text.includes(s), s);
  assert.match(text, /Training: Beweglichkeit(?! \()/);
  const [zeile] = await plaene(id);
  assert.deepEqual(zeile.inhalt.tage.slice(1, 4).map((t) => t.fokus), [
    "Heute Schwelle 4×8 Min: mittags die grosse Portion Reis.",
    "Heute Longrun (100 Min): früh etwas Leichtes.",
    "Morgen lockerer Lauf: heute normal essen.",
  ]);
});

// Fynn, 26.10.2026: "die menüs vom menü plan sind immer sehr sehr ähnlich".
// Das Modell sah nie, was es letzte Woche geplant hatte (lib/essplanVielfalt.ts).
test("Abwechslung: die Anfrage traegt Kuechen, Saison und die Gerichte der Vorwoche — wer drei davon wiederholt, bessert nach", async () => {
  const id = await konto({ ernaehrungVorlieben: { form: "vegetarisch", allergien: ["soja"] } });
  // Andere Mittagessen als in planJson — sonst waeren es vier Gerichte mehr wie in der Vorwoche.
  const ANDERE_MITTAGE = ["Reste vom Vorabend", "Tomatensuppe mit Brot", "Reste vom Vorabend", "Bulgursalat mit Gurke", "Reste vom Vorabend", "Ofenkartoffel mit Kräuterquark", "Randensalat mit Ei"];
  const letzte = ["Pasta Primavera", "Kichererbsen-Tajine mit Couscous", "Rösti mit Spiegelei", "Bohnen-Enchiladas", "Kürbissuppe mit Brot", "Ratatouille mit Polenta", "Dal mit Basmatireis"];
  const grundlage = { proteinZielG: 130, proteinHerkunft: "Test", tage: zeitraum.map((datum) => ({ datum, training: "Ruhetag", kcal: 2500, trinkenMinMl: 2200, trinkenMaxMl: 2500 })), fehlend: [] };
  const { leseEntwurf, verschiebe } = await import("../lib/essplan.ts");
  // Die Vorwoche: dieselbe Form, sieben Tage frueher (die Daten zaehlen dort nicht).
  await speichereEssplan(id, { start: verschiebe(heute, -7), inhalt: leseEntwurf(JSON.parse(planJson({ abende: letzte, mittage: ANDERE_MITTAGE })), zeitraum).inhalt, grundlage, quelle: "automatisch" });

  anfragen = [];
  antworten = [planJson({ abende: [...letzte.slice(0, 3), ...ABENDE.slice(3)] }), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 2, "der erste Entwurf wiederholte drei Abendessen");
  const erste = text(anfragen[0]);
  assert.match(erste, /<abwechslung>[\s\S]*Küchen dieser Woche: [^\\]+[\s\S]*Saison im [A-Z][a-zä]+, diese Woche im Mittelpunkt: [\s\S]*<\/abwechslung>/);
  assert.doesNotMatch(erste.match(/Küchen dieser Woche: [^\\]+/)[0], /Japanisch|Chinesisch/, "Soja-Allergie: keine Kueche, die davon lebt");
  assert.match(erste, /<vorwochen>[\s\S]*Mittag und Abend: [^\\]*Pasta Primavera[^\\]*Dal mit Basmatireis/);
  assert.doesNotMatch(erste, /<vorwochen>[^<]*Reste vom Vorabend/, "Reste sind kein Gericht der Vorwoche");
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*3 Gerichte wie in den letzten Wochen \(Pasta Primavera, Kichererbsen-Tajine mit Couscous, Rösti mit Spiegelei\)/);
  assert.deepEqual(r.weich, [], "gespeichert ist der zweite, abwechslungsreiche Entwurf");
  assert.equal(r.plan.inhalt.tage[0].mahlzeiten.find((m) => m.art === "abend").gericht, "Linsencurry mit Reis");

  // Neu erstellt fuer DENSELBEN Starttag: der ersetzte Plan zaehlt als Vorwoche.
  anfragen = [];
  antworten = [planJson({ mittage: ["Reste vom Vorabend", "Minestrone", "Hummus-Teller mit Pita", "Caprese mit Brot"], abende: ["Pizza Margherita", "Gemüse-Paella", "Quiche mit Lauch", "Bohnen-Burrito", "Gefüllte Peperoni", "Spinatknödel", "Tomatenrisotto"] })];
  const neu = await erstelleEssplan(id, { start: heute, quelle: "seite", anweisung: "anders bitte" });
  assert.ok(neu.ok, neu.grund);
  assert.equal(anfragen.length, 1, "nichts wiederholt, kein zweiter Entwurf");
  assert.match(text(anfragen[0]), /<vorwochen>[\s\S]*Linsencurry mit Reis[\s\S]*Gemüse-Lasagne/, "der Plan, der ersetzt wird, steht mit drin");
});

test("Abwechslung: jeden Tag dasselbe Fruehstueck, jeden Mittag Reste — einmal nachbessern, mit Zahl im Befund", async () => {
  // «Jeden Tag frisch» (seine Wahl): die Regeln vom 26.10.2026.
  const id = await konto({ ernaehrungVorlieben: { kochweise: "frisch" } });
  anfragen = [];
  const monoton = JSON.parse(planJson({ fruehstueck: ["Haferflocken mit Banane"] }));
  for (const t of monoton.tage) t.mahlzeiten.find((m) => m.art === "mittag").gericht = "Reste vom Vorabend";
  antworten = [JSON.stringify(monoton), planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 2);
  assert.match(text(anfragen[0]), /<kochweise>\\nJeden Tag frisch kochen/);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*Frühstück «Haferflocken mit Banane» an 7 Tagen — keines öfter als 2-mal/);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*Reste an 7 Mittagen/);
  assert.deepEqual(r.weich, []);

  // Ohne Wahl gilt Meal Prep (09.12.2026): sieben Reste-Mittage sind dort
  // gewollt, siebenmal dasselbe Fruehstueck nicht.
  const vorkocher = await konto();
  anfragen = [];
  antworten = [JSON.stringify(monoton), planJson()];
  const mp = await erstelleEssplan(vorkocher, { start: heute, quelle: "seite" });
  assert.ok(mp.ok, mp.grund);
  assert.equal(anfragen.length, 2);
  assert.match(text(anfragen[0]), /<kochweise>\\nVorkochen \(Meal Prep\)/);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*Frühstück «Haferflocken mit Banane» an 7 Tagen — keines öfter als 3-mal/);
  assert.doesNotMatch(text(anfragen[1]), /Reste an/);

  // Mit einem Wunsch geht der Wunsch vor: kein <nachbessern> "diesmal NICHT"
  // gegen das, was er ausdruecklich wollte (Pruefer, 26.10.2026).
  anfragen = [];
  antworten = [JSON.stringify(monoton)];
  const mitWunsch = await erstelleEssplan(id, { start: heute, quelle: "seite", anweisung: "jeden Morgen Haferflocken mit Banane" });
  assert.ok(mitWunsch.ok, mitWunsch.grund);
  assert.equal(anfragen.length, 1, "ein Entwurf, der dem Wunsch folgt, wird nicht nachgebessert");
  assert.deepEqual(mitWunsch.weich, []);
});

// Die Bewertung vom 09.12.2026: "Ich kann nicht 2 mal am Tag kochen mit 5
// Zutaten pro Mahlzeit." Ein Entwurf, der mittags UND abends kochen laesst,
// wird nachgebessert; gespeichert wird der Meal-Prep-Plan, und auf Seite,
// Mail und Werkzeug steht, was wann vorgekocht wird.
function mealPrepJson({ zweimalKochen = false } = {}) {
  const plan = JSON.parse(planJson());
  // [Frühstück, Mittag, wie, Abend, wie, vorkochen] — drei Töpfe für acht Mahlzeiten.
  const tage = [
    ["Overnight Oats mit Beeren", "Vollkornbrot mit Hüttenkäse und Gurke", "ohne_kochen", "Linsencurry mit Reis", "kochen", "Linsencurry, 3 Portionen: heute Abend und die nächsten zwei Mittage"],
    ["Overnight Oats mit Beeren", "Linsencurry mit Reis", "vorgekocht", "Chili sin Carne mit Reis", "kochen", "Chili, 3 Portionen: heute Abend, morgen Abend, übermorgen Mittag"],
    ["Overnight Oats mit Beeren", "Linsencurry mit Reis", "vorgekocht", "Chili sin Carne mit Reis", "vorgekocht", null],
    ["Birchermüesli mit Apfel", "Chili sin Carne mit Reis", "vorgekocht", "Ofengemüse mit Halloumi", "kochen", "Ofengemüse, doppelte Menge: heute Abend und morgen Mittag"],
    ["Birchermüesli mit Apfel", "Ofengemüse mit Halloumi", "vorgekocht", "Kürbisrisotto", "kochen", "Kürbisrisotto, 2 Portionen: heute Abend und morgen Mittag"],
    ["Joghurt mit Granola", "Kürbisrisotto", "vorgekocht", "Shakshuka mit Brot", "kochen", null],
    ["Joghurt mit Granola", "Quinoa-Salat mit Kichererbsen", "ohne_kochen", "Spinat-Gnocchi mit Tomaten", "kochen", null],
  ];
  plan.tage.forEach((t, i) => {
    const [f, m, mz, a, az, vorkochen] = tage[i];
    const art = (x) => t.mahlzeiten.find((y) => y.art === x);
    Object.assign(art("fruehstueck"), { gericht: f, zubereitung: "ohne_kochen" });
    Object.assign(art("mittag"), zweimalKochen ? { gericht: `Frische ${m}`, zubereitung: "kochen" } : { gericht: m, zubereitung: mz });
    Object.assign(art("abend"), { gericht: a, zubereitung: zweimalKochen ? "kochen" : az });
    Object.assign(art("snack"), { zubereitung: "ohne_kochen" });
    t.vorkochen = zweimalKochen ? null : vorkochen;
  });
  if (zweimalKochen) {
    // Wie die Woche, die die Bewertung beschreibt: jeden Abend etwas anderes, mittags frisch.
    plan.tage.forEach((t, i) => (t.mahlzeiten.find((y) => y.art === "abend").gericht = ABENDE[i]));
  }
  return JSON.stringify(plan);
}

test("Meal Prep: zweimal am Tag kochen wird nachgebessert — gespeichert wird, was vorgekocht wird", async () => {
  const id = await konto({ ernaehrungVorlieben: { form: "vegetarisch" } });
  anfragen = [];
  antworten = [mealPrepJson({ zweimalKochen: true }), mealPrepJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "seite" });
  assert.ok(r.ok, r.grund);
  assert.equal(anfragen.length, 2, "der erste Entwurf liess mittags und abends kochen");
  const erste = text(anfragen[0]);
  assert.match(erste, /<kochweise>\\nVorkochen \(Meal Prep\)/);
  assert.match(erste, /Mittagessen nie «kochen»/);
  assert.match(text(anfragen[1]), /<nachbessern>[\s\S]*2-mal kochen an einem Tag \(Mittag, Abend\)/);
  assert.deepEqual(r.weich, [], "der zweite Entwurf kocht hoechstens einmal am Tag");

  const [gespeichert] = await plaene(id);
  const tag0 = gespeichert.inhalt.tage[0];
  assert.equal(tag0.vorkochen, "Linsencurry, 3 Portionen: heute Abend und die nächsten zwei Mittage");
  assert.equal(gespeichert.inhalt.tage[1].mahlzeiten.find((m) => m.art === "mittag").zubereitung, "vorgekocht");

  // Das Werkzeug zeigt es dem Coach, die Einstellung wechselt die Kochweise.
  const { tagZeilen } = await import("../lib/essplan.ts");
  assert.ok(tagZeilen(gespeichert.inhalt.tage[1]).some((z) => /^Mittag: Linsencurry mit Reis \(vorgekocht\)/.test(z)));
  const antwort = await executeEssplanTool(id, { action: "einstellen", kochweise: "frisch" });
  assert.match(antwort, /kocht jeden Tag frisch/);
  assert.match(antwort, /gilt ab dem nächsten Plan — der aktuelle \([^)]+\) bleibt, wie er ist\. Biete an, ihn gleich neu zu erstellen/);
  assert.equal((await profil(id)).ernaehrungVorlieben.kochweise, "frisch");
  assert.equal((await profil(id)).ernaehrungVorlieben.form, "vegetarisch", "der Rest der Angaben bleibt");
  assert.match(await executeEssplanTool(id, { action: "einstellen", kochweise: "mealprep" }), /NICHT gespeichert \(ungültiger Wert\): kochweise/);
});

test("Frage vor dem naechsten Plan (09.12.2026): einmal am Vortag mit Knoepfen, der Knopf stellt ein, der Wunsch geht in den naechsten Plan und ist danach weg", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:test";
  delete process.env.RESEND_API_KEY;
  const { verschiebe, wochentagVon } = await import("../lib/essplan.ts");
  const { beantworteEssplanFrage } = await import("../lib/essplanFrageAntwort.ts");
  const { leereWunsch } = await import("../lib/essplanRepo.ts");
  const morgen = verschiebe(heute, 1);
  const id = await konto({
    essplanVersandtag: wochentagVon(morgen),
    setupCompletedAt: new Date("2026-11-01T10:00:00Z"),
    ernaehrungVorlieben: { form: "vegetarisch" },
  });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "4712" });
  const kandidaten = async () => (await leseEssplanKandidaten()).filter((k) => k.userId === id);
  const angestossen = [];
  const anstossen = async (userId, auftrag) => (angestossen.push({ userId, ...auftrag }), { ok: true });
  // Heute 12:00 UTC ist in Zuerich 13 oder 14 Uhr — im Fenster, Sommer wie Winter.
  const mittag = new Date(`${heute}T12:00:00Z`);
  netz.telegram.length = 0;

  // Am Morgen (vor 10 Uhr Ortszeit) noch nicht.
  const frueh = await pruefeEssplaene({ jetzt: new Date(`${heute}T07:00:00Z`), anstossen, kandidaten: await kandidaten() });
  assert.equal(frueh.fragen, 0);
  assert.equal(netz.telegram.length, 0);

  const r = await pruefeEssplaene({ jetzt: mittag, anstossen, kandidaten: await kandidaten() });
  assert.equal(r.fragen, 1, JSON.stringify(r));
  assert.deepEqual(r.fehler, []);
  assert.equal(angestossen.length, 0, "am Vortag entsteht kein Plan");
  assert.equal(netz.telegram.length, 1);
  const tg = netz.telegram[0];
  assert.match(tg.text, /Morgen \(\w\w \d\d\.\d\d\.\) kommt dein nächster Ernährungsplan/);
  assert.match(tg.text, /Ohne Antwort plane ich mit «Vorkochen»\./);
  assert.doesNotMatch(tg.text, /\[\[|essplan-frage/, "kein Marker im Text");
  assert.deepEqual(
    tg.reply_markup.inline_keyboard.flat().map((k) => [k.text, k.callback_data]),
    [
      ["Vorkochen", "a:0"],
      ["Jeden Tag frisch", "a:1"],
    ],
  );
  const spur = (await profil(id)).essplanSpur;
  assert.equal(spur.frageAm, heute);
  assert.equal(spur.frageStart, morgen);
  const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
  assert.equal(chat.length, 1);
  assert.match(chat[0].content, new RegExp(`\\[\\[essplan-frage: ${morgen}\\]\\]`), "im Chat steht der Marker fuer die Antwort");

  // Einmal: der naechste Takt fragt nicht nochmals.
  const zweiter = await pruefeEssplaene({ jetzt: mittag, anstossen, kandidaten: await kandidaten() });
  assert.equal(zweiter.fragen, 0);
  assert.equal(netz.telegram.length, 1);

  // Freier Text geht an den Coach — der Knopf stellt ein, ohne Modell.
  anfragen = [];
  assert.equal(await beantworteEssplanFrage(id, "Vorkochen, und am Samstag kommen Gäste"), null);
  const antwort = await beantworteEssplanFrage(id, "Jeden Tag frisch");
  assert.equal(antwort?.art, "frisch");
  assert.match(antwort.text, new RegExp(`^Notiert: «Jeden Tag frisch»\\. Dein nächster Plan kommt am \\w\\w ${morgen.slice(8, 10)}\\.${morgen.slice(5, 7)}\\. ab 8 Uhr\\.`));
  assert.equal(anfragen.length, 0, "kein Modellaufruf");
  let p = await profil(id);
  assert.equal(p.ernaehrungVorlieben.kochweise, "frisch");
  assert.equal(p.ernaehrungVorlieben.form, "vegetarisch", "der Rest der Angaben bleibt");
  const verlauf = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
  assert.deepEqual(verlauf.map((m) => m.role).sort(), ["assistant", "assistant", "user"], "Frage, Antwort, feste Rueckmeldung");
  // Fragt der Coach danach etwas anderes, gehoert die Antwort zu ihm.
  await db.insert(coachMessages).values({ userId: id, role: "assistant", content: "Wie lief der Lauf? [[antworten: Gut|Streng]]" });
  assert.equal(await beantworteEssplanFrage(id, "Vorkochen"), null);
  assert.equal((await profil(id)).ernaehrungVorlieben.kochweise, "frisch");

  // Der Wunsch: gemerkt mit dem Werkzeug, gelesen vom naechsten Plan, danach weg.
  assert.match(
    await executeEssplanTool(id, { action: "wunsch", anweisung: "Am Samstag kommen zwei Gäste zum Znacht" }),
    /^Gemerkt für den nächsten Plan: «Am Samstag kommen zwei Gäste zum Znacht»\. Der nächste Plan \(kommt am \w+\) berücksichtigt ihn, danach ist er weg\./,
  );
  p = await profil(id);
  assert.deepEqual(p.essplanSpur.wunsch, { text: "Am Samstag kommen zwei Gäste zum Znacht", am: heute });
  // Ein anderer Wunsch als der gelesene wird nicht geleert (er kam, waehrend der Plan entstand).
  await leereWunsch(id, { text: "etwas anderes", am: heute });
  assert.equal((await profil(id)).essplanSpur.wunsch?.text, "Am Samstag kommen zwei Gäste zum Znacht");

  anfragen = [];
  antworten = [planJson()];
  const plan = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(plan.ok, plan.grund);
  assert.match(text(anfragen[0]), /<wunsch>\\nAm Samstag kommen zwei Gäste zum Znacht\\n<\/wunsch>/);
  assert.match(text(anfragen[0]), /<kochweise>\\nJeden Tag frisch kochen/, "die per Knopf gewaehlte Kochweise gilt");
  p = await profil(id);
  assert.equal(p.essplanSpur.wunsch, null, "nach dem Plan ist der Wunsch weg");
  assert.equal((await plaene(id))[0].anweisung, "Am Samstag kommen zwei Gäste zum Znacht");

  // Der naechste Plan hat keinen Wunsch mehr.
  anfragen = [];
  antworten = [planJson()];
  assert.ok((await erstelleEssplan(id, { start: heute, quelle: "seite" })).ok);
  assert.doesNotMatch(text(anfragen[0]), /<wunsch>\\n/, "kein Wunsch-Block (der Systemtext nennt <wunsch> nur)");

  // Gemerkter Wunsch und einer beim Erstellen: beide, der gemerkte zuerst, derselbe nur einmal.
  await executeEssplanTool(id, { action: "wunsch", anweisung: "Mittwoch bis Freitag bin ich weg" });
  anfragen = [];
  antworten = [planJson()];
  assert.ok((await erstelleEssplan(id, { start: heute, quelle: "coach", anweisung: "Mehr Linsen" })).ok);
  assert.match(text(anfragen[0]), /<wunsch>\\nMittwoch bis Freitag bin ich weg\\nMehr Linsen\\n<\/wunsch>/);
  await executeEssplanTool(id, { action: "wunsch", anweisung: "Mehr Linsen" });
  anfragen = [];
  antworten = [planJson()];
  assert.ok((await erstelleEssplan(id, { start: heute, quelle: "coach", anweisung: "mehr linsen" })).ok);
  assert.match(text(anfragen[0]), /<wunsch>\\nMehr Linsen\\n<\/wunsch>/);

  // Leer loescht.
  await executeEssplanTool(id, { action: "wunsch", anweisung: "Gäste am Sonntag" });
  assert.equal(await executeEssplanTool(id, { action: "wunsch", anweisung: "  " }), "Wunsch für den nächsten Plan gelöscht.");
  assert.equal((await profil(id)).essplanSpur.wunsch, null);
  delete process.env.TELEGRAM_BOT_TOKEN;
});

test("Versand: Telegram bekommt die Kurzfassung mit Link, der Chat dieselbe — ohne Telegram die Mail mit allem", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:test";
  process.env.RESEND_API_KEY = "re_test_essplan";
  const mitTelegram = await konto({ essplanVersandtag: "Mo" });
  await db.insert(connections).values({ userId: mitTelegram, provider: "telegram", externalId: "4711" });
  antworten = [planJson()];
  const r1 = await erstelleEssplan(mitTelegram, { start: heute, quelle: "automatisch" });
  assert.ok(r1.ok, r1.grund);
  netz.telegram.length = 0;
  netz.resend.length = 0;
  const m1 = await versendeEssplan(mitTelegram, { plan: r1.plan, heute, ohneAngaben: true, versandtag: "Mo" });
  assert.equal(m1.status, "gesendet", m1.grund);
  assert.equal(m1.kanal, "telegram");
  assert.equal(netz.resend.length, 0);
  const tg = netz.telegram.map((x) => x.text).join("\n");
  assert.match(tg, /Ernährungsplan für/);
  // Seit dem 25.09.2026 ein Knopf unter der Nachricht statt der Adresse im Text.
  const knoepfe = netz.telegram.flatMap((x) => x.reply_markup?.inline_keyboard?.flat() ?? []);
  assert.deepEqual(
    knoepfe.find((k) => k.url),
    { text: "Ganzer Essplan", url: "https://sniixx.com/ernaehrung#wochenplan" },
  );
  assert.doesNotMatch(tg, /\[\[|https:\/\//, "weder Marker noch Adresse im Text");
  assert.match(tg, /Heute: Overnight Oats mit Beeren/);
  assert.match(tg, /noch nicht gesagt, was du isst/, "ohne Angaben fragt er nach");
  const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, mitTelegram));
  assert.equal(chat.length, 1);
  assert.match(chat[0].content, /Die ganze Woche mit Portionen und Einkaufsliste/);
  // Derselbe gespeicherte Stand geht nicht zweimal raus.
  assert.equal((await versendeEssplan(mitTelegram, { plan: r1.plan, heute, ohneAngaben: true, versandtag: "Mo" })).status, "schon-gesendet");

  const perMail = await konto({ essplanVersandtag: "Mi" });
  antworten = [planJson()];
  const r2 = await erstelleEssplan(perMail, { start: heute, quelle: "automatisch" });
  assert.ok(r2.ok, r2.grund);
  const m2 = await versendeEssplan(perMail, { plan: r2.plan, heute, ohneAngaben: false, versandtag: "Mi" });
  assert.equal(m2.kanal, "mail", m2.grund);
  const mail = netz.resend.at(-1);
  assert.match(mail.subject, /Dein Ernährungsplan für/);
  assert.match(mail.text, /Einkaufsliste/);
  assert.match(mail.text, /Linsen \(560 g\)/);
  for (const d of zeitraum) assert.ok(mail.text.includes(`${d.slice(8, 10)}.${d.slice(5, 7)}.`), `Tag ${d} fehlt in der Mail`);
  assert.match(mail.text, /jeden Mittwoch/);
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.RESEND_API_KEY;
});

test("Abbestellen aus der Mail (RFC 8058, 24.09.2026): Kopf und Fuss nennen denselben Link, GET fragt nur, POST stellt ab", async () => {
  delete process.env.TELEGRAM_BOT_TOKEN;
  process.env.RESEND_API_KEY = "re_test_abmelden";
  const id = await konto({ essplanVersandtag: "Do" });
  antworten = [planJson()];
  const r = await erstelleEssplan(id, { start: heute, quelle: "automatisch" });
  assert.ok(r.ok, r.grund);
  netz.resend.length = 0;
  const m = await versendeEssplan(id, { plan: r.plan, heute, ohneAngaben: false, versandtag: "Do" });
  assert.equal(m.kanal, "mail", m.grund);
  const mail = netz.resend.at(-1);
  const kopf = mail.headers?.["List-Unsubscribe"];
  assert.ok(kopf?.startsWith("<https://sniixx.com/api/abmelden?"), `kein List-Unsubscribe an Resend: ${JSON.stringify(mail.headers)}`);
  assert.equal(mail.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  const link = kopf.slice(1, -1);
  assert.ok(mail.text.includes(`Abbestellen: ${link}`), "Kopf und Fuss nennen verschiedene Links");

  const { GET, POST } = await import("../app/api/abmelden/route.ts");
  // GET fragt nur: Mailprogramme und Virenscanner rufen Links vorab auf.
  const g = await GET(new Request(link));
  assert.equal(g.status, 200);
  assert.match(await g.text(), /<form method="post">/);
  assert.equal((await profil(id)).essplanVersandtag, "Do", "ein GET hat abbestellt");

  // Ein falsches Token und ein fremdes Konto mit meinem Token: nichts passiert.
  const falsch = new URL(link);
  falsch.searchParams.set("t", "x".repeat(43));
  assert.equal((await POST(new Request(falsch, { method: "POST", body: "List-Unsubscribe=One-Click" }))).status, 400);
  const anderes = await konto({ essplanVersandtag: "Fr" });
  const fremd = new URL(link);
  fremd.searchParams.set("u", anderes);
  assert.equal((await POST(new Request(fremd, { method: "POST", body: "List-Unsubscribe=One-Click" }))).status, 400);
  assert.equal((await profil(id)).essplanVersandtag, "Do");
  assert.equal((await profil(anderes)).essplanVersandtag, "Fr");

  // Der Knopf des Postfachs: POST mit dem Rumpf aus RFC 8058.
  const p = await POST(
    new Request(link, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" }),
  );
  assert.equal(p.status, 200);
  assert.equal((await profil(id)).essplanVersandtag, "aus", "der POST hat nicht abbestellt");
  delete process.env.RESEND_API_KEY;
});

test("Automatischer Lauf: reservieren, erstellen, schicken — derselbe Versuch laeuft nicht zweimal", async () => {
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.RESEND_API_KEY;
  const id = await konto({ essplanVersandtag: "Mo", ernaehrungVorlieben: { form: "alles" } });
  antworten = [planJson()];
  const r = await essplanLauf(id, { start: heute, quelle: "automatisch", versuch: 1 });
  assert.equal(r.status, "erstellt", r.grund);
  assert.equal((await profil(id)).essplanSpur.status, "erstellt", "nach dem Lauf steht nicht mehr 'laeuft'");
  const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, id));
  assert.equal(chat.length, 1, "ohne Telegram und Mail steht er im Chat");
  assert.doesNotMatch(chat[0].content, /noch nicht gesagt/, "Angaben liegen vor");
  const nochmal = await essplanLauf(id, { start: heute, quelle: "automatisch", versuch: 1 });
  assert.equal(nochmal.status, "laeuft-schon");
});

test("Kandidaten: nie gefragt und mit Versandtag ja — 'aus' und nicht eingerichtet nein", async () => {
  const nie = await konto();
  const mo = await konto({ essplanVersandtag: "Mo" });
  const aus = await konto({ essplanVersandtag: "aus" });
  const neu = await konto({ coachIntroCompleted: false });
  const ids = new Set((await leseEssplanKandidaten()).map((k) => k.userId));
  assert.ok(ids.has(nie));
  assert.ok(ids.has(mo));
  assert.ok(!ids.has(aus));
  assert.ok(!ids.has(neu));
});

test("Durchgang: am Versandtag ab 8 Uhr angestossen, davor nicht; das Angebot genau einmal und nur an Altkonten", async () => {
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.RESEND_API_KEY;
  const mo = await konto({ essplanVersandtag: "Mo" });
  const alt = await konto({ setupCompletedAt: new Date("2026-09-01T10:00:00Z") });
  const neu = await konto({ setupCompletedAt: new Date("2026-09-24T06:00:00Z") });
  const kandidaten = async () => (await leseEssplanKandidaten()).filter((k) => [mo, alt, neu].includes(k.userId));

  // Montag, 28.09.2026 — 07:30 und 09:30 in Zuerich (UTC+2).
  const angestossen = [];
  const anstossen = async (userId, auftrag) => {
    angestossen.push({ userId, ...auftrag });
    return { ok: true };
  };
  const frueh = await pruefeEssplaene({ jetzt: new Date("2026-09-28T05:30:00Z"), anstossen, kandidaten: await kandidaten() });
  assert.equal(frueh.angestossen, 0, "vor 8 Uhr nichts");
  const spaeter = await pruefeEssplaene({ jetzt: new Date("2026-09-28T07:30:00Z"), anstossen, kandidaten: await kandidaten() });
  assert.equal(spaeter.angestossen, 1, JSON.stringify(spaeter.fehler));
  assert.deepEqual(angestossen[0], { userId: mo, start: "2026-09-28", quelle: "automatisch", versuch: 1 });
  // Das Angebot kam in denselben Laeufen NICHT — erst ab dem 24.09.? Doch: der
  // 28.09. liegt danach. Also genau einmal, an das Altkonto, nie an das neue.
  const chatAlt = await db.select().from(coachMessages).where(eq(coachMessages.userId, alt));
  assert.equal(chatAlt.length, 1, "genau ein Angebot, obwohl zwei Laeufe");
  assert.match(chatAlt[0].content, /Neu: dein Ernährungsplan für die Woche/);
  assert.match(chatAlt[0].content, /\[\[antworten: Ja, montags/);
  assert.equal((await profil(alt)).essplanSpur.angebotAm, "2026-09-28");
  assert.equal((await db.select().from(coachMessages).where(eq(coachMessages.userId, neu))).length, 0, "wer die Frage in der Einrichtung sah, bekommt kein Angebot");
  assert.equal(spaeter.angebote + frueh.angebote, 1);
});

test("Werkzeug: einstellen, tauschen (mit Allergie-Pruefung) und die Einkaufsliste", async () => {
  const id = await konto();
  const e1 = await executeEssplanTool(id, { action: "einstellen", versandtag: "So", form: "vegan", allergien: ["soja"], abneigungen: "Pilze" });
  assert.match(e1, /jeden Sonntag/);
  assert.match(e1, /vegan · ohne Soja · mag nicht: Pilze/);
  assert.match(e1, /noch kein Plan vor/);
  const p = await profil(id);
  assert.equal(p.essplanVersandtag, "So");
  assert.deepEqual(p.ernaehrungVorlieben, { form: "vegan", allergien: ["soja"], abneigungen: "Pilze" });
  // Ein ungueltiger Wert wird gemeldet, nicht still verschluckt.
  assert.match(await executeEssplanTool(id, { action: "einstellen", versandtag: "Montag" }), /ungültig: versandtag/);

  const { leseEntwurf } = await import("../lib/essplan.ts");
  const inhalt = leseEntwurf(JSON.parse(planJson({ abend: "Kichererbsen-Curry" })), zeitraum).inhalt;
  const grundlage = { proteinZielG: 130, proteinHerkunft: "Test", tage: zeitraum.map((datum) => ({ datum, training: "Ruhetag", kcal: 2500, trinkenMinMl: 2200, trinkenMaxMl: 2500 })), fehlend: [] };
  await speichereEssplan(id, { start: heute, inhalt, grundlage, quelle: "coach" });

  const abgelehnt = await executeEssplanTool(id, { action: "tauschen", datum: heute, mahlzeit: "abend", gericht: "Tofu-Curry", portion: "200 g Tofu, 90 g Reis" });
  assert.match(abgelehnt, /NICHT getauscht/);
  assert.match(abgelehnt, /Soja/);


  const ok = await executeEssplanTool(id, {
    action: "tauschen",
    datum: heute,
    mahlzeit: "abend",
    gericht: "Linsen-Dal mit Reis",
    portion: "90 g rote Linsen, 90 g Reis",
    proteinG: 24,
    einkauf: ["90 g rote Linsen"],
  });
  assert.match(ok, /Getauscht/);
  const jetzt = await ladeAktuellenEssplan(id, heute);
  const abend = jetzt.inhalt.tage.find((t) => t.datum === heute).mahlzeiten.find((m) => m.art === "abend");
  assert.equal(abend.gericht, "Linsen-Dal mit Reis");
  assert.equal(abend.proteinG, 24);
  assert.ok(jetzt.geaendertAm, "die Aenderung ist vermerkt");
  // Die anderen Tage bleiben, wie sie waren.
  assert.equal(jetzt.inhalt.tage.find((t) => t.datum === zeitraum[1]).mahlzeiten.find((m) => m.art === "abend").gericht, "Kichererbsen-Curry");

  const liste = await executeEssplanTool(id, { action: "einkaufsliste" });
  assert.match(liste, /Ergänzt:\n- 90 g rote Linsen/);
  assert.match(liste, /Linsen \(560 g\)/);

  // 28.12.2026: geprueft wird der ganze Text, auch wenn die Zutat erst hinter dem steht, was ins Feld passt.
  // Gespeichert wird, was passt, und das endet nicht mitten im Wort.
  const lang = "90 g rote Linsen, ".repeat(14);
  assert.match(await executeEssplanTool(id, { action: "tauschen", datum: heute, mahlzeit: "abend", gericht: "Linsen-Dal", portion: `${lang}200 g Tofu` }), /NICHT getauscht: «tofu»/);
  assert.match(await executeEssplanTool(id, { action: "tauschen", datum: heute, mahlzeit: "mittag", gericht: "Linsen-Dal", portion: `${lang}200 g Reis`, einkauf: [`Linsen, ${"rote, ".repeat(14)}getrocknet`] }), /Getauscht/);
  const kurz = (await ladeAktuellenEssplan(id, heute)).inhalt;
  const { portion } = kurz.tage.find((t) => t.datum === heute).mahlzeiten.find((m) => m.art === "mittag");
  assert.match(portion, /90 g rote Linsen$/);
  assert.ok(portion.length <= 240);
  assert.match(kurz.einkaufsliste.find((k) => k.kategorie === "Ergänzt").artikel.at(-1).name, /, rote$/);
});

// Gemeldet am 24.09.2026 mit Screenshot: "ich hab nicht ein match + ein
// wettkampf, das ist das selbe". Geprueft ueber den echten Weg — Zeilen in
// planned_workouts und races, aufgeloest von ladePlanSicht — und am
// gespeicherten Plan von vorher, der sieben Tage lang gilt.
test("Wettkampftag: ist die Einheit das Spiel, steht es nur einmal da — auch im Plan, der vorher gespeichert wurde", async () => {
  const id = await konto();
  const [spieltag, renntag, zweiDinge, zweiRennen] = [zeitraum[1], zeitraum[3], zeitraum[5], zeitraum[6]];
  await db.insert(races).values([
    { userId: id, name: "FC Muri 2b (4.) - FC Tägerig 1a (4.)", date: spieltag, priority: "C", kind: "wettkampf", sport: "fussball" },
    { userId: id, name: "Gippinger Lauf", date: renntag, priority: "B", kind: "wettkampf", sport: "laufsport" },
    { userId: id, name: "Aarelauf", date: zweiDinge, priority: "C", kind: "wettkampf", sport: "laufsport" },
    { userId: id, name: "Bahnmeeting 800 m", date: zweiRennen, priority: "C", kind: "wettkampf", sport: "laufsport" },
    { userId: id, name: "Staffel 4x400 m", date: zweiRennen, priority: "C", kind: "wettkampf", sport: "laufsport" },
  ]);
  await db.insert(plannedWorkouts).values([
    // So in der Produktion: das Spiel ist ein fester Termin ("fix"), kein "wettkampf".
    { userId: id, date: spieltag, day: "X", title: "Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a", sessionTyp: "fix", durationMin: 90 },
    { userId: id, date: renntag, day: "X", title: "Rennen", sessionTyp: "wettkampf", durationMin: 50 },
    { userId: id, date: zweiDinge, day: "X", title: "Lockerer Lauf", sessionTyp: "z1z2", durationMin: 30 },
    { userId: id, date: zweiRennen, day: "X", title: "Rennen", sessionTyp: "wettkampf", durationMin: 20 },
  ]);

  const g = await ladeEssplanGrundlage(id, await getAthleteProfile(id), heute);
  const training = (datum) => g.tage.find((t) => t.datum === datum).training;
  assert.equal(training(spieltag), "Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a (90 Min.)");
  assert.equal(training(renntag), "Rennen (50 Min.)", "als wettkampf markiert und der einzige an dem Tag");
  assert.equal(training(zweiDinge), "Lockerer Lauf (30 Min.) + Wettkampf: Aarelauf", "zwei verschiedene Dinge bleiben zwei");
  // Zwei Rennen und eine Einheit "Rennen": welches es ist, wird nicht geraten.
  assert.deepEqual(
    training(zweiRennen).split(" + ").sort(),
    ["Rennen (20 Min.)", "Wettkampf: Bahnmeeting 800 m", "Wettkampf: Staffel 4x400 m"],
  );
  // Die Energie rechnet die Einheit — der Wettkampf kam nie dazu, daran aendert sich nichts.
  assert.ok(g.tage.find((t) => t.datum === spieltag).kcal > g.tage.find((t) => t.datum === zeitraum[0]).kcal);

  // Ein Plan von vorher: gespeichert mit dem Wettkampf doppelt.
  const doppelt = "Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a (90 Min.) + Wettkampf: FC Muri 2b (4.) - FC Tägerig 1a (4.)";
  await speichereEssplan(id, {
    start: heute,
    inhalt: JSON.parse(planJson()),
    grundlage: { ...g, tage: g.tage.map((t) => (t.datum === spieltag ? { ...t, training: doppelt } : t)) },
    quelle: "seite",
  });
  const [roh] = await plaene(id);
  assert.equal(roh.grundlage.tage.find((t) => t.datum === spieltag).training, doppelt, "Voraussetzung: gespeichert steht er doppelt");
  const gelesen = await ladeAktuellenEssplan(id, heute);
  assert.equal(gelesen.grundlage.tage.find((t) => t.datum === spieltag).training, "Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a (90 Min.)");
  assert.equal(gelesen.grundlage.tage.find((t) => t.datum === zweiDinge).training, "Lockerer Lauf (30 Min.) + Wettkampf: Aarelauf");
});
