// „Frag den CMO“ ohne OpenRouter (Wunsch des Inhabers vom 11.10.2026: keine
// Rolle mehr ueber OpenRouter) — gegen die lokale Datenbank:
//
//   motor.cmo abo   die App ruft KEIN Modell; die Frage wartet auf den
//                   naechsten Lauf der CMO-Routine (System-Prompt), deren
//                   Zusammenfassung ist die Antwort auf der Seite; eine Frage,
//                   die waehrend des Laufs kam, bleibt offen
//   motor.cmo app   wie bisher: sofort, ueber das Modell
//
// Netz: Telegram abgefangen, alles andere gesperrt und gezaehlt.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const m = zeile.match(/^(DATABASE_URL|ENCRYPTION_KEY|MARKETING_BILD_SCHLUESSEL)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ||= "0".repeat(64);
process.env.APP_URL = "https://app.sniixx.com";
process.env.TELEGRAM_BOT_TOKEN ||= "123456:test-token";

const echtesFetch = globalThis.fetch;
const fremd = [];
globalThis.fetch = async (u) => {
  const url = String(u);
  if (url.includes("api.telegram.org")) return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), { headers: { "content-type": "application/json" } });
  fremd.push(url);
  return new Response("gesperrt im Test", { status: 599 });
};

// Alle Importe VOR dem ersten test() (CLAUDE.md, Morgennachricht 01.10.).
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { and, eq, inArray, like } = await import("drizzle-orm");
const A = await import("../lib/marketing/arbeiter.ts");
const E = await import("../lib/marketing/einstellungen.ts");
const C = await import("../lib/marketing/cmoFrage.ts");
const { vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");
let sperreFrei = null;

const MARKER = `CmoFrage${randomUUID().slice(0, 6)}`;
let altEinst = null;
const angelegt = { users: [], laeufe: [] };
const EINST = { ...E.VORGABEN, aktiv: true };
const EINST_ABO = { ...EINST, motor: { ...EINST.motor, cmo: "abo" } };

const nachrichten = () => db.select().from(S.marketingNachrichten).where(like(S.marketingNachrichten.text, `%${MARKER}%`)).orderBy(S.marketingNachrichten.createdAt);
const ohneModell = (zaehler) => async () => {
  zaehler.n++;
  throw new Error("kein Modellaufruf erlaubt");
};

before(async () => {
  sperreFrei = await marketingExklusiv();
  [altEinst] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  const admin = randomUUID();
  await db.insert(S.users).values({ id: admin, email: `${MARKER.toLowerCase()}@test.local`, name: `Admin ${MARKER}` });
  await db.insert(S.athleteProfiles).values({ userId: admin, role: "admin" });
  angelegt.users.push(admin);
  vergissBetreiber();
  // Reste eines abgebrochenen frueheren Laufs dieser Datei (anderer MARKER) —
  // sonst zaehlten sie als offene Fragen.
  await db.delete(S.marketingNachrichten).where(like(S.marketingNachrichten.text, "%CmoFrage%"));
});

beforeEach(async () => {
  await db.delete(S.marketingNachrichten).where(like(S.marketingNachrichten.text, `%${MARKER}%`));
  await db.delete(S.marketingLaeufe).where(and(eq(S.marketingLaeufe.rolle, "cmo"), eq(S.marketingLaeufe.anlass, "abo")));
});

after(async () => {
  await db.delete(S.marketingNachrichten).where(like(S.marketingNachrichten.text, `%${MARKER}%`));
  // Ruft der Code trotz Motor „abo“ ein Modell (Gegenprobe, Rueckschritt),
  // antwortet die App mit dem Fehlertext von ohneModell — ohne MARKER, als
  // Chat-Lauf. Sonst bliebe das auf /admin/marketing/cmo stehen.
  await db.delete(S.marketingNachrichten).where(like(S.marketingNachrichten.text, "%kein Modellaufruf erlaubt%"));
  await db.delete(S.marketingLaeufe).where(and(eq(S.marketingLaeufe.anlass, "chat"), like(S.marketingLaeufe.fehler, "%kein Modellaufruf erlaubt%")));
  await db.delete(S.marketingLaeufe).where(and(eq(S.marketingLaeufe.rolle, "cmo"), eq(S.marketingLaeufe.anlass, "abo")));
  if (angelegt.laeufe.length) await db.delete(S.marketingLaeufe).where(inArray(S.marketingLaeufe.id, angelegt.laeufe.filter(Boolean)));
  await db.delete(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  if (altEinst) await db.insert(S.engineSettings).values(altEinst);
  if (angelegt.users.length) await db.delete(S.users).where(inArray(S.users.id, angelegt.users));
  vergissBetreiber();
  globalThis.fetch = echtesFetch;
  await sperreFrei?.();
});

test("Motor abo: kein Modellaufruf — die Frage wartet auf die Routine, ihre Zusammenfassung ist die Antwort", async () => {
  await E.speichereEinstellungen(EINST_ABO, null);
  const modell = { n: 0 };
  const r = await C.frageDenCmo(`Wie steht es um Instagram? ${MARKER}`, { chat: ohneModell(modell) });
  assert.deepEqual(r, { ueberAbo: true });
  assert.equal(modell.n, 0, "die App ruft kein Modell");
  let verlauf = await nachrichten();
  assert.deepEqual(verlauf.map((m) => m.von), ["du"], "abgelegt, keine Antwort der App");
  assert.equal((await C.offeneFragenAnCmo()).filter((f) => f.text.includes(MARKER)).length, 1);

  // Die Routine startet: die Frage steht in ihrem System-Prompt, der Hinweis sagt, wohin die Antwort geht.
  const s = await A.starteLauf("cmo");
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.match(s.system, /Fragen des Inhabers/);
  assert.ok(s.system.includes(`Wie steht es um Instagram? ${MARKER}`), "die Frage im System-Prompt");
  assert.match(s.hinweis, /Frag den CMO/);

  // Eine Frage WAEHREND des Laufs hat die Routine nicht gesehen — sie bleibt offen.
  await new Promise((fertig) => setTimeout(fertig, 30));
  await C.frageDenCmo(`Und Hyrox? ${MARKER}`, { chat: ohneModell(modell) });
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: `Instagram: zwei Beiträge diese Woche, Reichweite klein. ${MARKER}` });

  verlauf = await nachrichten();
  assert.deepEqual(verlauf.map((m) => m.von), ["du", "du", "cmo"]);
  const antwort = verlauf.find((m) => m.von === "cmo");
  assert.equal(antwort.laufId, s.laufId, "die Antwort trägt den Lauf der Routine");
  assert.match(antwort.text, /zwei Beiträge/);
  assert.equal(verlauf[0].laufId, s.laufId, "die gesehene Frage ist beantwortet");
  assert.equal(verlauf[1].laufId, null, "die spaete Frage nicht");
  const offen = (await C.offeneFragenAnCmo()).filter((f) => f.text.includes(MARKER));
  assert.deepEqual(offen.map((f) => f.text), [`Und Hyrox? ${MARKER}`]);

  // Der naechste Lauf sieht nur die offene.
  const s2 = await A.starteLauf("cmo");
  assert.ok(s2.system.includes(`Und Hyrox? ${MARKER}`));
  assert.ok(!s2.system.includes(`Wie steht es um Instagram? ${MARKER}`), "beantwortet ist beantwortet");
  await A.beendeLauf({ laufId: s2.laufId, zusammenfassung: `Hyrox: im November ein Artikel. ${MARKER}` });
  assert.equal((await C.offeneFragenAnCmo()).filter((f) => f.text.includes(MARKER)).length, 0);
  assert.equal(modell.n, 0);
  assert.equal(fremd.filter((u) => /openrouter|anthropic/.test(u)).length, 0, fremd.join(", "));
});

test("Ohne offene Frage antwortet die Routine nicht ins Gespraech", async () => {
  await E.speichereEinstellungen(EINST_ABO, null);
  const s = await A.starteLauf("cmo");
  assert.doesNotMatch(s.system, /Fragen des Inhabers/);
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: `Täglicher Lauf. ${MARKER}` });
  assert.equal((await nachrichten()).length, 0);
});

test("Motor app: der CMO antwortet sofort, wie bisher", async () => {
  await E.speichereEinstellungen(EINST, null);
  const modell = { n: 0 };
  const chat = async (a) => {
    modell.n++;
    return { content: [{ type: "text", text: `Es steht gut. ${MARKER}` }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 }, model: a.model, provider: "test", dauerMs: 1, rueckfall: false };
  };
  const r = await C.frageDenCmo(`Wie steht es? ${MARKER}`, { chat });
  assert.equal(r.ueberAbo, false);
  assert.equal(r.status, "fertig");
  assert.equal(modell.n, 1);
  const verlauf = await nachrichten();
  assert.deepEqual(verlauf.map((m) => m.von), ["du", "cmo"]);
  angelegt.laeufe.push(verlauf[1].laufId);
  assert.equal((await C.offeneFragenAnCmo()).filter((f) => f.text.includes(MARKER)).length, 0, "die Antwort der App schliesst die Frage");
});
