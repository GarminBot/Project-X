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
