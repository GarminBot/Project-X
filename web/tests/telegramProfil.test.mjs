// Das Profil des Telegram-Bots (lib/telegramProfil.ts): Befehlsliste,
// Beschreibung, Kurztext — gesetzt aus dem Hintergrund-Takt, nur wenn sich
// die Texte geaendert haben. Echte (lokale) Datenbank, Netz abgefangen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt engine_settings — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { engineSettings } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const P = await import("../lib/telegramProfil.ts");

const echtesFetch = globalThis.fetch;
const loeschen = () => db.delete(engineSettings).where(eq(engineSettings.id, P.BOT_PROFIL_SETTINGS_ID));
after(async () => {
  globalThis.fetch = echtesFetch;
  await loeschen();
});

/** Faengt die Aufrufe an Telegram ab; `ablehnen` nennt Methoden, die ok:false liefern. */
function netz({ ablehnen = [] } = {}) {
  const aufrufe = [];
  globalThis.fetch = async (url, init) => {
    const methode = String(url).split("/").pop();
    aufrufe.push({ methode, rumpf: JSON.parse(init.body), url: String(url) });
    const ok = !ablehnen.includes(methode);
    return new Response(JSON.stringify(ok ? { ok: true, result: true } : { ok: false, description: "Bad Request: zu lang" }), {
      status: ok ? 200 : 400,
      headers: { "content-type": "application/json" },
    });
  };
  return aufrufe;
}

test("die Texte passen in Telegrams Grenzen, und jeder Befehl wird verstanden", () => {
  assert.equal(P.BOT_NAME, "Sniixx Coach", "Entscheid vom 24.09.2026");
  assert.ok([...P.BOT_NAME].length <= 64, "Name ueber 64 Zeichen");
  assert.ok([...P.BOT_BESCHREIBUNG].length <= 512, "Beschreibung ueber 512 Zeichen");
  assert.ok([...P.BOT_KURZBESCHREIBUNG].length <= 120, "Kurzbeschreibung ueber 120 Zeichen");
  assert.ok(P.BOT_BESCHREIBUNG.includes("/datenschutz"), "die Beschreibung nennt die Datenschutzerklaerung");
  const handler = readFileSync(new URL("../lib/telegram.ts", import.meta.url), "utf8");
  for (const b of P.BOT_BEFEHLE) {
    assert.match(b.command, /^[a-z0-9_]{1,32}$/, `${b.command}: Telegram erlaubt nur a-z, 0-9 und _`);
    assert.ok(b.description.length >= 3 && b.description.length <= 256, `${b.command}: Beschreibung ausserhalb 3..256`);
    assert.ok(handler.includes(`text?.startsWith("/${b.command}")`), `/${b.command} steht in der Liste, aber lib/telegram.ts versteht ihn nicht`);
  }
  // Und umgekehrt: jeder Befehl, den der Handler versteht, steht in der Liste.
  const verstanden = [...handler.matchAll(/text\?\.startsWith\("\/([a-z0-9_]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(verstanden)].sort(), P.BOT_BEFEHLE.map((b) => b.command).sort());
});

test("erster Lauf setzt alles, der zweite ruft Telegram gar nicht erst", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:profil";
  await loeschen();
  const aufrufe = netz();
  assert.deepEqual(await P.pflegeBotProfil(), { art: "gesetzt" });
  assert.deepEqual(aufrufe.map((a) => a.methode), ["setMyCommands", "setMyDescription", "setMyShortDescription", "setMyName"]);
  assert.deepEqual(aufrufe[0].rumpf.commands, P.BOT_BEFEHLE);
  assert.equal(aufrufe[1].rumpf.description, P.BOT_BESCHREIBUNG);
  assert.equal(aufrufe[2].rumpf.short_description, P.BOT_KURZBESCHREIBUNG);
  assert.deepEqual(aufrufe[3].rumpf, { name: "Sniixx Coach" });
  assert.ok(aufrufe.every((a) => a.url.startsWith("https://api.telegram.org/bot123:profil/")));

  aufrufe.length = 0;
  assert.deepEqual(await P.pflegeBotProfil(), { art: "unveraendert" });
  assert.equal(aufrufe.length, 0, "ein unveraendertes Profil darf keinen Netzaufruf kosten");
});

test("ein geaenderter Text wird gesetzt — der Fingerabdruck haengt an Name und allen drei Texten", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:profil";
  await loeschen();
  await db.insert(engineSettings).values({ id: P.BOT_PROFIL_SETTINGS_ID, settings: { fingerabdruck: "alter-stand" }, updatedAt: new Date() });
  const aufrufe = netz();
  assert.deepEqual(await P.pflegeBotProfil(), { art: "gesetzt" });
  assert.equal(aufrufe.length, 4);
  const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, P.BOT_PROFIL_SETTINGS_ID));
  assert.equal(row.settings.fingerabdruck, P.botProfilFingerabdruck());
  // Ohne den Namen im Fingerabdruck gaelte ein neuer Name als "unveraendert"
  // und erreichte Telegram nie.
  const quelle = readFileSync(new URL("../lib/telegramProfil.ts", import.meta.url), "utf8");
  assert.match(quelle, /JSON\.stringify\(\[BOT_NAME, BOT_BEFEHLE, BOT_BESCHREIBUNG, BOT_KURZBESCHREIBUNG\]\)/);
});

test("lehnt Telegram ab: kein Fingerabdruck, dann 30 Minuten Ruhe, danach ein neuer Versuch", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:profil";
  await loeschen();
  const t0 = new Date("2026-09-24T10:00:00Z");
  let aufrufe = netz({ ablehnen: ["setMyDescription"] });
  const erst = await P.pflegeBotProfil(t0);
  assert.equal(erst.art, "fehlgeschlagen");
  assert.match(erst.grund, /setMyDescription: Bad Request/);
  const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, P.BOT_PROFIL_SETTINGS_ID));
  assert.equal(row.settings.fingerabdruck, undefined, "ein halb gesetztes Profil gilt nicht als gesetzt");

  aufrufe.length = 0;
  const gleich = await P.pflegeBotProfil(new Date(t0.getTime() + 10 * 60_000));
  assert.equal(gleich.art, "uebersprungen");
  assert.equal(aufrufe.length, 0, "innerhalb von 30 Minuten kein neuer Versuch");

  aufrufe = netz();
  assert.deepEqual(await P.pflegeBotProfil(new Date(t0.getTime() + 31 * 60_000)), { art: "gesetzt" });
  assert.equal(aufrufe.length, 4);
});

test("ohne Token passiert nichts, und der Takt ruft die Pflege auf", async () => {
  delete process.env.TELEGRAM_BOT_TOKEN;
  const aufrufe = netz();
  assert.equal((await P.pflegeBotProfil()).art, "uebersprungen");
  assert.equal(aufrufe.length, 0);
  const route = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
  assert.match(route, /await pflegeBotProfil\(\)/, "activity-check ruft die Pflege nicht auf");
});

// ── Das Menue je verknuepftem Chat (25.09.2026) ────────────────────────────
//
// Vorher sahen alle sechs verknuepften Athleten /start, /link, /kalibrieren
// — und nicht einen der Befehle, die der Bot beantwortet. Jetzt: /start und
// /link nur VOR dem Verknuepfen, danach das Menue aus lib/engines/quickReply.ts.

const { users, connections } = await import("../db/schema.ts");
const Q = await import("../lib/engines/quickReply.ts");
const { trenneVerbindung } = await import("../lib/verbindungTrennen.ts");

async function athletMitTelegram(chatId, meta = { chatId }) {
  const [u] = await db
    .insert(users)
    .values({ email: `menue-${chatId}-${Date.now()}@example.invalid`, name: "Menue" })
    .returning({ id: users.id });
  const [c] = await db.insert(connections).values({ userId: u.id, provider: "telegram", externalId: String(chatId), meta }).returning({ id: connections.id });
  return { userId: u.id, verbindungId: c.id };
}
const metaVon = async (id) => (await db.select({ meta: connections.meta }).from(connections).where(eq(connections.id, id)))[0]?.meta;

test("das Menue eines verknuepften Chats ist die Liste, die quickReply beantwortet — und nichts von vorher", () => {
  assert.deepEqual(
    P.ATHLETEN_BEFEHLE.map((b) => b.command),
    Q.KURZBEFEHLE.map((b) => b.befehl),
  );
  assert.deepEqual(P.ATHLETEN_BEFEHLE.map((b) => b.command), ["heute", "morgen", "woche", "status", "essplan", "hilfe"], "Entscheid vom 25.09.2026");
  for (const b of P.ATHLETEN_BEFEHLE) {
    assert.match(b.command, /^[a-z0-9_]{1,32}$/, `${b.command}: Telegram erlaubt nur a-z, 0-9 und _`);
    assert.ok(b.description.length >= 3 && b.description.length <= 256, `${b.command}: Beschreibung ausserhalb 3..256`);
    assert.equal(Q.leseKurzbefehl(`/${b.command}`), b.command, `/${b.command} steht im Menue, aber niemand beantwortet ihn`);
  }
  // Nur vor dem Verknuepfen: /start und /link — /kalibrieren steht in keinem Menue mehr.
  assert.deepEqual(P.BOT_BEFEHLE.map((b) => b.command), ["start", "link"]);
  assert.equal(P.ATHLETEN_BEFEHLE.some((b) => ["start", "link", "kalibrieren"].includes(b.command)), false);
  // Verstanden wird /kalibrieren weiterhin, und /hilfe nennt ihn.
  assert.equal(Q.leseKurzbefehl("/kalibrieren"), "kalibrieren");
  assert.match(Q.hilfeText(), /\/kalibrieren/);
});

test("der Takt setzt das Menue je Chat genau einmal, mit dem Chat als Geltungsbereich", async (t) => {
  process.env.TELEGRAM_BOT_TOKEN = "123:profil";
  const soll = P.chatBefehleFingerabdruck();
  const a = await athletMitTelegram(990001);
  const b = await athletMitTelegram(990002, { chatId: 990002, befehle: soll });
  t.after(async () => {
    for (const x of [a, b]) await db.delete(users).where(eq(users.id, x.userId));
  });
  // Andere Telegram-Verbindungen der lokalen Datenbank duerfen mitlaufen —
  // gezaehlt wird nur, was an UNSERE Chats geht.
  const aufrufe = netz();
  await P.pflegeChatBefehle();
  const an = (id) => aufrufe.filter((x) => x.rumpf.scope?.chat_id === id);
  assert.equal(an(990001).length, 1, "der Chat ohne Stand bekommt sein Menue");
  assert.equal(an(990001)[0].methode, "setMyCommands");
  assert.deepEqual(an(990001)[0].rumpf.commands, P.ATHLETEN_BEFEHLE);
  assert.deepEqual(an(990001)[0].rumpf.scope, { type: "chat", chat_id: 990001 });
  assert.equal(an(990002).length, 0, "ein Chat mit aktuellem Stand kostet keinen Aufruf");
  const m = await metaVon(a.verbindungId);
  assert.equal(m.befehle, soll);
  assert.equal(m.chatId, 990001, "die chatId in meta bleibt stehen");

  aufrufe.length = 0;
  await P.pflegeChatBefehle();
  assert.equal(an(990001).length, 0, "zweiter Takt: nichts mehr zu tun");
});

test("lehnt Telegram einen Chat ab, wird er erst nach sechs Stunden wieder versucht", async (t) => {
  process.env.TELEGRAM_BOT_TOKEN = "123:profil";
  const a = await athletMitTelegram(990003);
  t.after(async () => db.delete(users).where(eq(users.id, a.userId)));
  const t0 = new Date("2026-09-25T10:00:00Z");
  let aufrufe = netz({ ablehnen: ["setMyCommands"] });
  await P.pflegeChatBefehle(t0);
  const an = () => aufrufe.filter((x) => x.rumpf.scope?.chat_id === 990003);
  assert.equal(an().length, 1);
  const m = await metaVon(a.verbindungId);
  assert.equal(m.befehle, undefined, "abgelehnt heisst nicht gesetzt");
  assert.match(m.befehleVersuch.fehler, /Bad Request/);

  aufrufe.length = 0;
  await P.pflegeChatBefehle(new Date(t0.getTime() + 60 * 60_000));
  assert.equal(an().length, 0, "nach einer Stunde noch kein neuer Versuch");

  aufrufe = netz();
  await P.pflegeChatBefehle(new Date(t0.getTime() + 6 * 60 * 60_000 + 1));
  assert.equal(an().length, 1, "nach sechs Stunden wieder");
  assert.equal((await metaVon(a.verbindungId)).befehle, P.chatBefehleFingerabdruck());
});

test("Verknuepfen setzt das Menue sofort, Trennen nimmt es wieder weg", async (t) => {
  process.env.TELEGRAM_BOT_TOKEN = "123:profil";
  const a = await athletMitTelegram(990004);
  t.after(async () => db.delete(users).where(eq(users.id, a.userId)));
  const aufrufe = netz();
  await P.chatBefehleNachVerknuepfen(a.userId, 990004);
  assert.deepEqual(aufrufe.map((x) => [x.methode, x.rumpf.scope?.chat_id]), [["setMyCommands", 990004]]);
  assert.equal((await metaVon(a.verbindungId)).befehle, P.chatBefehleFingerabdruck(), "der Takt muss es nicht nochmal setzen");

  aufrufe.length = 0;
  await trenneVerbindung(a.userId, "telegram");
  assert.deepEqual(aufrufe.map((x) => [x.methode, x.rumpf.scope]), [["deleteMyCommands", { type: "chat", chat_id: 990004 }]]);
  assert.equal(await metaVon(a.verbindungId), undefined, "die Verbindung ist weg");
  // Und der Takt ruft die Pflege der Chat-Menues auf.
  const route = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
  assert.match(route, /await pflegeChatBefehle\(\)/);
});
