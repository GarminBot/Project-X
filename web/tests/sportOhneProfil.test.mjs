// Eine Zweitsportart ohne eigenes Profil: der Coach darf sie speichern, sie bleibt stehen, und das Team
// erfaehrt es genau einmal (lib/sportOhneProfil.ts). Telegram ist hier ein Ersatz, nichts geht hinaus.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const zeile = readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(String.fromCharCode(10)).find((z) => z.startsWith("DATABASE_URL="));
process.env.DATABASE_URL = (zeile ?? "").slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL)) throw new Error("Nur gegen eine lokale Datenbank.");

process.env.TELEGRAM_BOT_TOKEN = "1:test";
const echtesFetch = globalThis.fetch;
const gesendet = [];
let telegramGeht = true;
globalThis.fetch = async (url, init) => {
  assert.match(String(url), /api\.telegram\.org/, "nur Telegram, und das ist ersetzt");
  if (!telegramGeht) return Response.json({ ok: false, description: "aus" }, { status: 400 });
  const b = JSON.parse(init.body);
  if (b.text) gesendet.push(b);
  return Response.json({ ok: true, result: { message_id: gesendet.length } });
};

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getAthleteProfile, leseSportartenAllerKonten } = await import("../lib/repo.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");
const { hinweisText, meldeSportOhneProfil, sportartenOhneProfil } = await import("../lib/sportOhneProfil.ts");

const angelegt = [];
async function konto(werte = {}) {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `sportprofil-${id}@test.invalid`, name: "Nora Probe" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", ...werte });
  angelegt.push(id);
  return id;
}
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
});

// Ein Wort, das kein anderes Testkonto traegt.
const buchstaben = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("");
const WORT = `Probeball ${buchstaben(10)}`;
const CHAT = 900_000_000 + Math.floor(Math.random() * 1e6);
const fuerUns = () => gesendet.filter((g) => String(g.chat_id) === String(CHAT) && g.text.includes(WORT));

test("welche Sportarten gemeldet werden: ohne Profil, je Schreibweise einmal", () => {
  const r = sportartenOhneProfil([
    { sport: "laufsport", konten: 9 },
    { sport: "rad", konten: 2 },
    { sport: "Rudern", konten: 1 },
    { sport: "rudern", konten: 2 },
    { sport: "Tennis", konten: 1 },
    { sport: " ", konten: 1 },
  ]);
  assert.deepEqual(r.map((x) => [x.schluessel, x.konten, x.gilt]), [
    ["sport-ohne-profil-rudern", 3, "Ausdauersport"],
    ["sport-ohne-profil-tennis", 1, "Spielsport"],
  ]);
  assert.match(hinweisText(r[1]), /Tennis \(1 Konto\)/);
});

test("der Coach speichert sie als Wort; Bekanntes wird zur Kennung, Unsinn faellt mit Hinweis weg", async () => {
  const id = await konto();
  const antwort = await executeSettingsTool(id, { secondarySports: ["Velo", WORT, "Achtung: alles 1!"], wochenregeln: [{ typ: "sport", sport: WORT.toLowerCase(), min: 2 }] });
  const profil = await getAthleteProfile(id);
  assert.deepEqual(profil.secondarySports, ["radsport", WORT]);
  assert.match(antwort, /nicht gespeichert, weil keine Sportart: "Achtung: alles 1!"/);
  // Ihre Zahl je Woche im selben Aufruf: im Skelett gezaehlt, nicht nur als Satz gemerkt.
  assert.deepEqual(profil.trainingSkeleton?.wochenregeln, [{ typ: "sport", sport: WORT, min: 2 }]);
  assert.ok(antwort.includes(`${WORT}: mindestens 2 Einheiten`), antwort);
});

test("ihre Zeilen stehen im Kontext des Coachs, die eines Laeufers aendern sich nicht", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const profile = await getAthleteProfile(await konto({ secondarySports: ["Rudern"] }));
  const kontext = (secondarySports) => buildAthleteContext({ profile: { ...profile, secondarySports }, memory: [], activities: [], healthDays: [], races: [], plan: [] });
  assert.match(kontext(["Rudern"]), /\+ Rudern \(hybrid\)[\s\S]*\n## Rudern\nFuer Rudern gibt es keine eigenen Regeln/);
  assert.doesNotMatch(kontext(["radsport"]), /keine eigenen Regeln|\n## Radsport/);
});

test("das Team erfaehrt es einmal, am Tag, ohne Namen", async () => {
  const chef = await konto({ role: "admin" });
  await db.insert(connections).values({ userId: chef, provider: "telegram", externalId: String(CHAT) });
  assert.equal((await leseSportartenAllerKonten()).find((s) => s.sport === WORT)?.konten, 1);

  assert.deepEqual(await meldeSportOhneProfil(3), [], "nachts nichts");
  assert.equal(fuerUns().length, 0);

  telegramGeht = false;
  const fehler = console.error;
  console.error = () => {};
  try {
    assert.ok(!(await meldeSportOhneProfil(10)).includes(WORT), "gescheitert heisst nicht gemeldet");
  } finally {
    console.error = fehler;
    telegramGeht = true;
  }

  assert.ok((await meldeSportOhneProfil(10)).includes(WORT), "der naechste Lauf holt es nach");
  assert.equal(fuerUns().length, 1);
  assert.doesNotMatch(fuerUns()[0].text, /Nora/);

  const { id: zweites } = { id: await konto({ secondarySports: [WORT.toUpperCase()] }) };
  assert.ok(zweites);
  assert.deepEqual((await meldeSportOhneProfil(11)).filter((x) => x.toLowerCase() === WORT.toLowerCase()), []);
  assert.equal(fuerUns().length, 1, "weder der naechste Lauf noch ein zweites Konto meldet sie wieder");
});

test("der Waechter ruft die Meldung in jedem Lauf", () => {
  assert.match(readFileSync(new URL("../app/api/cron/watchdog/route.ts", import.meta.url), "utf8"), /await meldeSportOhneProfil\(\)/);
});
