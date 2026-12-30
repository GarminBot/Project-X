// Das Gedaechtnis gegen die Datenbank: der Merk-Lauf (lib/merkLauf.ts) mit untergeschobenem
// Modell, "Neues ersetzt Altes" und die Suche in manage_memory — dazu die Verdrahtung.
// Kein Modellaufruf: `frage` ist immer gesetzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
for (const zeile of lies(".env.local").split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, users, coachMessages, memoryEntries } = await import("../db/schema.ts");
const { executeMemoryTool } = await import("../lib/memoryTool.ts");
const { getAthleteProfile, getMemoryEntries, getMemoryEntriesAlle, markiereErsetzt } = await import("../lib/repo.ts");
const { pflegeGedaechtnis } = await import("../lib/merkLauf.ts");
const { istAblehnung } = await import("../lib/engines/speicherBehauptung.ts");

const TAG = 86_400_000;
async function konto(t) {
  const [u] = await db
    .insert(users)
    .values({ email: `merk-${Date.now()}-${Math.floor(performance.now() * 1000)}@example.invalid`, name: "Merk" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "mx", level: "amateur", coachIntroCompleted: true });
  t.after(() => db.delete(users).where(eq(users.id, u.id)));
  return u.id;
}
const sag = (userId, role, content, vorMs) => db.insert(coachMessages).values({ userId, role, content, createdAt: new Date(Date.now() - vorMs) });
const merke = async (userId, content, source, vorMs = 30 * TAG) =>
  (await db.insert(memoryEntries).values({ userId, content, source, createdAt: new Date(Date.now() - vorMs) }).returning({ id: memoryEntries.id }))[0].id;
const antwort = (x = {}) => ({ durchgang: [], eintraege: [], nur_ueberholt: [], dokumente: [], ...x });
const heute = new Date().toISOString().slice(0, 10);

test("der Merk-Lauf speichert als aus-chat, ersetzt das Alte mit Vermerk und laeuft einmal am Tag", async (t) => {
  const userId = await konto(t);
  const alt = await merke(userId, "Motocross findet nur am Wochenende statt", "coach-memo");
  const hand = await merke(userId, "Motocross nur am Wochenende, sagt der Trainer", "manual");
  const satz = "Motocross geht jetzt auch dienstags und mittwochs";
  await sag(userId, "user", satz, 2 * 3_600_000);
  const profil = await getAthleteProfile(userId);
  let aufrufe = 0;
  const frage = async (_id, k) => {
    aufrufe++;
    // getMemoryEntries liefert neueste zuerst; die Nummern haengen daran.
    const nr = (id) => `E${k.eintraege.findIndex((e) => e.id === id) + 1}`;
    return antwort({
      eintraege: [
        {
          merksatz: "Motocross auch am Dienstag und Mittwoch",
          zitat: satz,
          coach_zitat: null,
          gilt_bis: null,
          art: "abmachung",
          thema: "Fahrtage",
          ueberholt: [{ eintrag: nr(alt), stueck: "nur am Wochenende statt" }, { eintrag: nr(alt), stueck: "Motocross findet nur am Wochenende" }, { eintrag: nr(hand), stueck: "Motocross nur am Wochenende" }],
        },
      ],
    });
  };
  const zeile = await pflegeGedaechtnis(userId, { profil, heute, frage });
  assert.match(zeile ?? "", /1 neu, 1 ersetzt/);
  const danach = await getMemoryEntriesAlle(userId);
  const neu = danach.find((e) => e.source === "aus-chat");
  assert.match(neu.content, /Dienstag und Mittwoch/);
  assert.deepEqual([neu.art, neu.urheber, neu.thema, neu.gueltigBis], ["abmachung", "athlet", "Fahrtage", null]);
  assert.ok(Date.now() - neu.createdAt.getTime() > 3_600_000, "traegt den Zeitpunkt der Nachricht, nicht den des Laufs");
  const ersetzt = danach.find((e) => e.id === alt);
  assert.match(ersetzt.content, /^\[ersetzt am \d{2}\.\d{2}\.\d{4}\] Motocross findet/);
  assert.deepEqual([ersetzt.ersetztAm, ersetzt.ersetztDurch], [heute, neu.id]);
  assert.ok(!(await getMemoryEntries(userId)).some((e) => e.id === alt), "wer das Gedaechtnis liest, bekommt ihn nicht mehr");
  assert.equal(danach.find((e) => e.id === hand).content, "Motocross nur am Wochenende, sagt der Trainer", "von Hand bleibt unberuehrt");
  // Zweiter Lauf am selben Tag: nichts, auch mit einer neuen Nachricht.
  await sag(userId, "user", "Und noch etwas anderes", 0);
  assert.equal(await pflegeGedaechtnis(userId, { profil, heute, frage }), null);
  assert.equal(aufrufe, 1);
  // Am naechsten Tag ist nur die spaetere Nachricht neu, die erste nur noch Zusammenhang.
  const morgen = new Date(Date.now() + TAG);
  await pflegeGedaechtnis(userId, {
    profil,
    heute: morgen.toISOString().slice(0, 10),
    jetzt: morgen,
    frage: async (_id, k) => {
      assert.deepEqual(k.nachrichten.filter((m) => m.role === "user" && m.createdAt > k.seit).map((m) => m.content), ["Und noch etwas anderes"]);
      aufrufe++;
      return antwort();
    },
  });
  assert.equal(aufrufe, 2);
});

test("ohne neue Nachricht des Athleten kein Aufruf, und ein Fehler gibt den Tag wieder frei", async (t) => {
  const userId = await konto(t);
  const profil = await getAthleteProfile(userId);
  await sag(userId, "assistant", "Guten Morgen", 3_600_000);
  await sag(userId, "user", "👍", 3_000_000);
  let aufrufe = 0;
  assert.equal(await pflegeGedaechtnis(userId, { profil, heute, frage: async () => (aufrufe++, antwort()) }), null);
  assert.equal(aufrufe, 0);
  await sag(userId, "user", "Ich trainiere am liebsten abends", 1_000_000);
  const still = console.error;
  console.error = () => {};
  try {
    assert.equal(await pflegeGedaechtnis(userId, { profil, heute, frage: async () => { throw new Error("Anbieter weg"); } }), null);
  } finally {
    console.error = still;
  }
  assert.match((await pflegeGedaechtnis(userId, { profil, heute, frage: async () => (aufrufe++, antwort()) })) ?? "", /0 neu/);
  assert.equal(aufrufe, 1, "derselbe Tag darf nach dem Fehler nochmals");
});

test("was im Wochenskelett als feste Regel steht, sieht das Modell als Einstellung, und es wird nicht doppelt gespeichert", async (t) => {
  const userId = await konto(t);
  const satz = "Nach mx kein Krafttraining";
  await sag(userId, "user", satz, 2 * 3_600_000);
  const profil = {
    ...(await getAthleteProfile(userId)),
    trainingSkeleton: {
      eintraege: [],
      festeRegeln: [{ id: "kraft-selberTag-mx", art: "paar", einheit: "kraft", bezug: "mx", lage: "selberTag" }],
      makroplan: { am: heute, wochen: [{ montag: "2099-01-05", stunden: 8, fahrtage: 2 }] },
    },
  };
  let gesehen = "";
  const frage = async (_id, k) => {
    gesehen = k.einstellungen;
    return antwort({ eintraege: [{ merksatz: "Nach Motocross kein Krafttraining", zitat: satz, coach_zitat: null, gilt_bis: null, ueberholt: [] }] });
  };
  assert.match((await pflegeGedaechtnis(userId, { profil, heute, frage })) ?? "", /0 neu, 0 ersetzt, 1 verworfen/);
  assert.match(gesehen, /Feste Regeln:\n- Kraft nie am selben Tag wie Motocross/);
  assert.match(gesehen, /Makroplan .*\n- Woche ab 2099-01-05: 8 h, 2 Fahrtage/);
  assert.equal((await getMemoryEntries(userId)).length, 0);
});

test("markiereErsetzt fasst nur ersetzbare Quellen und nur den eigenen Athleten an", async (t) => {
  const [a, b] = [await konto(t), await konto(t)];
  const memo = await merke(a, "Alt", "coach-memo");
  const arzt = await merke(a, "Kein Laufen", "arzt");
  const einrichtung = await merke(a, "Asthma als Kind", "onboarding");
  const fremd = await merke(b, "Fremd", "coach-memo");
  assert.deepEqual(await markiereErsetzt(a, [memo, arzt, einrichtung, fremd], "2026-12-22"), [memo]);
  assert.deepEqual(await markiereErsetzt(a, [memo], "2026-12-23"), [], "kein zweiter Vermerk");
  assert.equal((await getMemoryEntriesAlle(a)).find((e) => e.id === memo).content, "[ersetzt am 22.12.2026] Alt");
  assert.equal((await getMemoryEntries(b))[0].content, "Fremd");
});

test("manage_memory add: meldet Aehnliches, ersetzt auf Angabe, laesst Eintraege von Hand stehen", async (t) => {
  const userId = await konto(t);
  const alt = await merke(userId, "Motocross nur am Samstag und Sonntag", "coach-memo");
  const hand = await merke(userId, "Verträgt keine Gels mit Koffein", "manual");
  const content = "Motocross neu auch am Dienstag, nicht mehr nur am Samstag";
  const erst = await executeMemoryTool(userId, { action: "add", content });
  assert.ok(erst.startsWith('Gemerkt: "'), erst);
  assert.match(erst, new RegExp(alt));
  assert.doesNotMatch(erst, new RegExp(hand), "fremdes Thema wird nicht gemeldet");
  assert.equal(istAblehnung(erst), false);
  const dann = await executeMemoryTool(userId, { action: "add", content, ersetzt: [alt] });
  assert.match(dann, /^Gemerkt: "[\s\S]*gilt damit als überholt/);
  let e = await getMemoryEntriesAlle(userId);
  assert.equal(e.filter((x) => x.content === content).length, 1, "derselbe Satz nochmals ist kein zweiter Eintrag");
  assert.match(e.find((x) => x.id === alt).content, /^\[ersetzt am/);
  const gels = await executeMemoryTool(userId, { action: "add", content: "Gels mit Koffein gehen seit Dezember gut", ersetzt: ["keine Gels"] });
  assert.match(gels, /^Gemerkt: "[\s\S]*von ihm selbst oder vom Arzt/);
  assert.equal(istAblehnung(gels), false);
  e = await getMemoryEntries(userId);
  assert.equal(e.find((x) => x.id === hand).content, "Verträgt keine Gels mit Koffein");
});

test("manage_memory add verweist bei einer Regel auf festeRegeln, bei einem Fakt nicht", async (t) => {
  const userId = await konto(t);
  assert.match(await executeMemoryTool(userId, { action: "add", content: "Nach MX kein Krafttraining am selben Tag" }), /update_athlete_settings \(festeRegeln\)/);
  assert.doesNotMatch(await executeMemoryTool(userId, { action: "add", content: "Arbeitet ab September Schicht" }), /update_athlete_settings/);
});

test("search_chat findet alte Nachrichten, die beste zuerst ausgewaehlt, und nur die eigenen", async (t) => {
  const [a, b] = [await konto(t), await konto(t)];
  await sag(a, "user", "Ab Januar die Wiederholungen beim MX-Kraftblock auf 8-12", 60 * TAG);
  await sag(a, "assistant", "[[antworten: ja | nein]] Notiert, 8-12 ab Januar.", 60 * TAG - 1000);
  for (let i = 0; i < 12; i++) await sag(a, "user", `MX Runde ${i}`, i * TAG);
  await sag(a, "user", "Wiederholungen im Januar von vor einem Jahr", 300 * TAG);
  await sag(b, "user", "Januar Wiederholungen fremdes Konto", TAG);
  const r = await executeMemoryTool(a, { action: "search_chat", match: "Januar Wiederholungen MX" });
  assert.match(r, /ER: Ab Januar die Wiederholungen beim MX-Kraftblock auf 8-12/);
  assert.match(r, /DU: .*8-12 ab Januar/);
  assert.doesNotMatch(r, /fremdes Konto|vor einem Jahr|\[\[antworten/);
  assert.match(await executeMemoryTool(a, { action: "search_chat", match: "Zeppelin" }), /nichts im Verlauf/);
  assert.match(await executeMemoryTool(a, { action: "search_chat" }), /Suchwörter/);
  assert.match(await executeMemoryTool(a, { action: "search_chat", match: "100%_x" }), /nichts im Verlauf/, "Platzhalter werden nicht zum Muster");
});

test("Verdrahtung: der Lauf vor der Planung, das Gespraech in jedem Neuaufbau, alles davon auf /profil", () => {
  const route = lies("app/api/cron/plan-review/route.ts");
  const merk = route.indexOf("await pflegeGedaechtnis(");
  assert.ok(merk > 0 && merk < route.indexOf("const need = planRefreshNeed("), "nach der Planung kaeme die Abmachung einen Tag zu spaet");
  assert.match(route, /quelle: "cron", userId, budget: 3,/);
  const plan = lies("lib/plan.ts");
  const fang = plan.indexOf("der Plan entsteht ohne ihn");
  const chat = plan.indexOf("wochenAuftrag += await chatAuftragFuer(");
  assert.ok(chat > fang && chat < plan.indexOf("const context =\n    basisKontext +"), "nach dem catch, vor dem Zusammensetzen");
  // Er schreibt in Eintraege, die der Athlet sieht: auch die ersetzten (gerendert in gedaechtnisWerkzeug.test.mjs).
  assert.match(lies("app/profil/page.tsx"), /getMemoryEntriesAlle\(/);
  assert.match(lies("app/profil/page.tsx"), /<Gedaechtnis eintraege=/);
  assert.match(lies("lib/coach.ts"), /manage_memory 'search_chat'/);
  const lauf = lies("lib/merkLauf.ts");
  assert.match(lauf, /routeFuerAthlet\(userId, "profile_update"/);
  assert.match(lauf, /darfProaktiv\(userId/);
  assert.doesNotMatch(lauf, /sendeNachricht|sendTelegram|createCoachMessage/, "er schreibt dem Athleten nichts");
});
