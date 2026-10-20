// Instagram-Beitraege gegen die lokale Datenbank — der ECHTE Ablauf: die
// stuendliche Suche, die Meldung im Marketing-Bot, der Knopf in beiden Bots,
// die Datei und die Bilder fuer die Website, das Verschwinden. Meta, GitHub
// und das Netz sind abgefangen; Telegram ist eine Attrappe, die mitschreibt.
//
// Entscheid des Inhabers (20.10.2026): EIN Knopf — „Zeigen“ heisst, die
// Person ist einverstanden. Die reinen Regeln prueft tests/instagram.test.mjs.
import { test, after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:instagram-coach";
process.env.MARKETING_TELEGRAM_BOT_TOKEN = "456:instagram-marketing";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten und Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, instagramBeitraege, engineSettings } = await import("../db/schema.ts");
const { eq, inArray, like } = await import("drizzle-orm");
const { instagramTakt, entscheideInstagram } = await import("../lib/instagramFreigabe.ts");
const { veroeffentlicheInstagram, WEBSITE_SETTINGS_ID, bildFassungen } = await import("../lib/instagramWebsite.ts");
const { SUCHE_SETTINGS_ID, instagramLage } = await import("../lib/instagramRepo.ts");
const { VERMISST_MINDESTENS_MS, MELDUNGEN_JE_TAKT } = await import("../lib/instagram.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { handleMarketingTelegramUpdate } = await import("../lib/marketing/telegramBotAblauf.ts");
const sharp = (await import("sharp")).default;

// ── Netz: Telegram als Attrappe, alles andere gesperrt ──────────────────────

const echtesFetch = globalThis.fetch;
const netz = { telegram: [] };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
let naechsteNachricht = 500;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    const bot = u.includes("/bot456:") ? "marketing" : "coach";
    const rumpf = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : {};
    netz.telegram.push({ methode, bot, rumpf });
    // Telegram kommt an das Bild nicht heran (abgelaufene Adresse): 400 wie im echten Betrieb.
    if (methode === "sendPhoto" && String(rumpf.photo).includes("kaputt")) return json({ ok: false, description: "Bad Request: wrong file identifier/HTTP URL specified" }, 400);
    // Ein Ausfall von Telegram fuer genau diesen Namen: weder Bild noch Text kommen an.
    if ((methode === "sendPhoto" || methode === "sendMessage") && /netz_fehler/.test(String(rumpf.caption ?? rumpf.text))) return json({ ok: false, description: "Internal Server Error" }, 500);
    return json({ ok: true, result: methode === "sendPhoto" || methode === "sendMessage" ? { message_id: naechsteNachricht++ } : true });
  }
  return json({ error: { message: "im Test gesperrt" } }, 503);
};
beforeEach(() => {
  netz.telegram = [];
});
const gesendet = (methode) => netz.telegram.filter((t) => t.methode === methode);

// ── Zeilen und Konten ────────────────────────────────────────────────────────

const LAUF = randomUUID().slice(0, 8);
const PRAEFIX = `test-ig-${LAUF}-`;
const mid = (n) => `${PRAEFIX}${n}`;
const beitrag = (n, extra = {}) => ({
  mediaId: mid(n),
  mediaType: "IMAGE",
  nutzer: `laeufer_${n}`,
  permalink: `https://www.instagram.com/p/T${LAUF}${n}x/`,
  beschriftung: `Lauf Nummer ${n} mit sniixx`,
  bildUrl: `https://scontent.cdninstagram.com/v/t51/${LAUF}-${n}.jpg?oe=1`,
  zeit: new Date(Date.UTC(2026, 9, 1 + n, 8)).toISOString(),
  ...extra,
});
const zeilen = async () => db.select().from(instagramBeitraege).where(like(instagramBeitraege.mediaId, `${PRAEFIX}%`));
const zeileVon = async (n) => (await db.select().from(instagramBeitraege).where(eq(instagramBeitraege.mediaId, mid(n))))[0] ?? null;
// Eine Suche, die nur einen Teil zeigt, muss "unvollstaendig" sein: eine vollstaendige
// ohne die anderen machte sie vermisst und nach 50 Minuten zu Verschwundenen.
const sucheMit = (liste, vollstaendig = true) => async () => ({ beitraege: liste, vollstaendig });

const konten = [];
const gesichert = {};
let chatNr = 8_800_000 + Math.floor(Math.random() * 100_000);
async function konto({ role = "user" } = {}) {
  const id = randomUUID();
  konten.push(id);
  const chat = ++chatNr;
  await db.insert(users).values({ id, email: `instagram-${id}@test.invalid`, name: "Inhaber Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: "Europe/Zurich", role });
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chat) });
  return { id, chat };
}

before(async () => {
  // Die Zeilen der Website und der Suche sind global: sichern, am Ende zuruecklegen.
  for (const id of [WEBSITE_SETTINGS_ID, SUCHE_SETTINGS_ID]) {
    const [z] = await db.select().from(engineSettings).where(eq(engineSettings.id, id));
    gesichert[id] = z ?? null;
    await db.delete(engineSettings).where(eq(engineSettings.id, id));
  }
});
after(async () => {
  globalThis.fetch = echtesFetch;
  await db.delete(instagramBeitraege).where(like(instagramBeitraege.mediaId, `${PRAEFIX}%`));
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
  for (const [id, z] of Object.entries(gesichert)) {
    await db.delete(engineSettings).where(eq(engineSettings.id, id));
    if (z) await db.insert(engineSettings).values(z);
  }
});

// Der Inhaber: ein Admin-Konto mit Telegram — dorthin gehen die Meldungen.
const inhaber = await konto({ role: "admin" });
const fremd = await konto();
const keineWebsite = async () => "Test-Website";

test("die Suche: Neues angelegt und gemeldet — mit Bild, Text und zwei Knoepfen, hoechstens drei je Takt, Unbrauchbares nie", async (t) => {
  const t0 = new Date("2026-10-20T08:00:00Z");
  const liste = [
    beitrag(1),
    beitrag(2, { mediaType: "VIDEO" }),
    beitrag(3, { mediaType: "CAROUSEL_ALBUM" }),
    beitrag(4),
    beitrag(5),
    beitrag(6, { nutzer: "kein name" }),
    beitrag(7, { mediaType: "STORY" }),
    beitrag(8, { permalink: "https://www.instagram.com/laeufer_8/" }),
  ];

  await t.test("der erste Takt legt fuenf an und meldet drei", async () => {
    const r = await instagramTakt(t0, { suche: sucheMit(liste), veroeffentlichen: keineWebsite });
    assert.match(r, /8 markiert, 5 neu/);
    assert.match(r, /3 gemeldet/);
    const z = await zeilen();
    assert.equal(z.length, 5, "ohne gueltigen Namen, Art oder Beitrags-Link kein Eintrag");
    assert.equal(z.filter((x) => x.status === "gemeldet").length, MELDUNGEN_JE_TAKT);
    const fotos = gesendet("sendPhoto");
    assert.equal(fotos.length, 3);
    for (const f of fotos) {
      assert.equal(f.bot, "marketing", "Marketing-Telegram geht ueber den Marketing-Bot");
      assert.match(f.rumpf.photo, /cdninstagram\.com/);
      assert.match(f.rumpf.caption, /«Zeigen» heisst: @laeufer_\d ist einverstanden/);
      assert.ok(f.rumpf.caption.length <= 1024);
      const daten = f.rumpf.reply_markup.inline_keyboard.flat().map((k) => k.callback_data ?? k.url);
      assert.ok(daten.some((d) => /^ig:j:/.test(d)) && daten.some((d) => /^ig:n:/.test(d)), daten.join(" "));
    }
    const eins = await zeileVon(1);
    assert.equal(eins.telegram.foto, true);
    assert.equal(eins.telegram.bot, "marketing");
    assert.equal(eins.art, "bild");
    assert.equal((await zeileVon(2)).art, "video");
  });

  await t.test("der zweite Takt meldet den Rest, der dritte nichts mehr", async () => {
    await instagramTakt(new Date(t0.getTime() + 3600_000), { suche: sucheMit(liste), veroeffentlichen: keineWebsite });
    assert.equal(gesendet("sendPhoto").length, 2);
    netz.telegram = [];
    const r = await instagramTakt(new Date(t0.getTime() + 7200_000), { suche: sucheMit(liste), veroeffentlichen: keineWebsite });
    assert.doesNotMatch(r, /gemeldet/);
    assert.equal(gesendet("sendPhoto").length + gesendet("sendMessage").length, 0, "jeder Beitrag genau einmal");
    assert.equal((await zeilen()).filter((x) => x.status === "gemeldet").length, 5);
  });
});

test("kommt Telegram an das Bild nicht heran, geht die Meldung als Text — faellt Telegram ganz aus, wartet sie auf den naechsten Takt", async (t) => {
  const jetzt = new Date("2026-10-20T11:00:00Z");
  await t.test("Bild abgelaufen: Text mit denselben Knoepfen", async () => {
    await instagramTakt(jetzt, { suche: sucheMit([beitrag(20, { bildUrl: "https://scontent.cdninstagram.com/kaputt.jpg" })], false), veroeffentlichen: keineWebsite });
    assert.equal(gesendet("sendPhoto").length, 1);
    const texte = gesendet("sendMessage");
    assert.equal(texte.length, 1);
    assert.match(texte[0].rumpf.text, /@laeufer_20 hat Sniixx markiert/);
    assert.ok(texte[0].rumpf.reply_markup.inline_keyboard.flat().some((k) => /^ig:j:/.test(k.callback_data ?? "")));
    const z = await zeileVon(20);
    assert.equal(z.status, "gemeldet");
    assert.equal(z.telegram.foto, false, "umgeschrieben wird spaeter der Text, nicht eine Bildunterschrift");
  });
  await t.test("Telegram faellt aus: zurueck auf neu, ohne Vermerk", async () => {
    await instagramTakt(jetzt, { suche: sucheMit([beitrag(21, { nutzer: "netz_fehler" })], false), veroeffentlichen: keineWebsite });
    const z = await zeileVon(21);
    assert.equal(z.status, "neu");
    assert.equal(z.telegram, null);
  });
});

test("der Knopf: nur ein Admin, jeder Uebergang genau einmal — „Nicht zeigen“ vergisst die Person", async (t) => {
  const z1 = await zeileVon(1);
  const z2 = await zeileVon(2);
  const z3 = await zeileVon(3);

  await t.test("ein fremdes Telegram-Konto entscheidet nichts", async () => {
    const r = await entscheideInstagram(fremd.chat, z1.id, "ja", { veroeffentlichen: keineWebsite });
    assert.equal(r.ok, false);
    assert.equal((await zeileVon(1)).status, "gemeldet");
  });

  await t.test("Zeigen: frei, die Bildunterschrift mit Ergebnis und dem Knopf zum Wegnehmen", async () => {
    const r = await entscheideInstagram(inhaber.chat, z1.id, "ja", { veroeffentlichen: keineWebsite });
    assert.equal(r.ok, true, r.kurz);
    const z = await zeileVon(1);
    assert.equal(z.status, "frei");
    assert.ok(z.entschiedenAm);
    const um = gesendet("editMessageCaption");
    assert.equal(um.length, 1);
    assert.equal(um[0].bot, "marketing", "umgeschrieben wird mit dem Bot, der gesendet hat");
    assert.match(um[0].rumpf.caption, /✓ Freigegeben — Test-Website/);
    assert.deepEqual(
      um[0].rumpf.reply_markup.inline_keyboard[0].map((k) => k.callback_data),
      [`ig:w:${z1.id}`],
    );
  });

  await t.test("ein zweiter Tipp aendert nichts", async () => {
    const r = await entscheideInstagram(inhaber.chat, z1.id, "nein", { veroeffentlichen: keineWebsite });
    assert.equal(r.ok, false);
    assert.match(r.kurz, /Schon entschieden/);
    assert.equal((await zeileVon(1)).status, "frei");
  });

  await t.test("Nicht zeigen: nur die Kennung bleibt, die Knoepfe gehen weg", async () => {
    const r = await entscheideInstagram(inhaber.chat, z2.id, "nein", { veroeffentlichen: keineWebsite });
    assert.equal(r.ok, true);
    const z = await zeileVon(2);
    assert.equal(z.status, "nicht");
    assert.equal(z.nutzer, null);
    assert.equal(z.permalink, null);
    assert.equal(z.beschriftung, null);
    assert.equal(z.mediaId, mid(2), "die Kennung bleibt, damit er nicht noch einmal kommt");
    const um = gesendet("editMessageCaption");
    assert.match(um.at(-1).rumpf.caption, /Wird nicht gezeigt/);
    assert.deepEqual(um.at(-1).rumpf.reply_markup, { inline_keyboard: [] });
    // Taucht er in der naechsten Suche wieder auf, wird er nicht neu gemeldet.
    netz.telegram = [];
    await instagramTakt(new Date("2026-10-20T12:00:00Z"), { suche: sucheMit([beitrag(2, { mediaType: "VIDEO" })], false), veroeffentlichen: keineWebsite });
    assert.equal(gesendet("sendPhoto").length, 0);
    assert.equal((await zeileVon(2)).nutzer, null);
  });

  await t.test("zwei gleichzeitige Tipps: genau einer gilt", async () => {
    const [a, b] = await Promise.all([
      entscheideInstagram(inhaber.chat, z3.id, "ja", { veroeffentlichen: keineWebsite }),
      entscheideInstagram(inhaber.chat, z3.id, "nein", { veroeffentlichen: keineWebsite }),
    ]);
    assert.equal([a.ok, b.ok].filter(Boolean).length, 1, `${a.kurz} / ${b.kurz}`);
    assert.ok(["frei", "nicht"].includes((await zeileVon(3)).status));
  });
});

test("beide Bots: der Knopf im Coach-Bot (Ersatzweg) und im Marketing-Bot geht denselben Weg", async () => {
  const z4 = await zeileVon(4);
  const z5 = await zeileVon(5);
  await handleTelegramUpdate({
    update_id: 1,
    callback_query: { id: "cb-ig-1", data: `ig:n:${z4.id}`, from: { id: inhaber.chat }, message: { message_id: 7, date: Math.floor(Date.now() / 1000), chat: { id: inhaber.chat, type: "private" } } },
  });
  assert.equal((await zeileVon(4)).status, "nicht");
  assert.ok(gesendet("answerCallbackQuery").some((q) => q.bot === "coach"), "der Coach-Bot quittiert");

  await handleMarketingTelegramUpdate({
    update_id: 2,
    callback_query: { id: "cb-ig-2", data: `ig:n:${z5.id}`, from: { id: inhaber.chat }, message: { message_id: 8, chat: { id: inhaber.chat, type: "private" } } },
  });
  assert.equal((await zeileVon(5)).status, "nicht");
  assert.ok(gesendet("answerCallbackQuery").some((q) => q.bot === "marketing"), "der Marketing-Bot quittiert");

  // Aus einem fremden Chat bewirkt derselbe Knopf nichts.
  const z20 = await zeileVon(20);
  await handleMarketingTelegramUpdate({
    update_id: 3,
    callback_query: { id: "cb-ig-3", data: `ig:j:${z20.id}`, from: { id: fremd.chat }, message: { message_id: 9, chat: { id: fremd.chat, type: "private" } } },
  });
  assert.equal((await zeileVon(20)).status, "gemeldet");
});

// ── Die Website ──────────────────────────────────────────────────────────────

/** Ein echtes JPEG mit EXIF — damit sich zeigt, dass davon nichts auf die Website geht. */
const JPEG = await sharp({ create: { width: 1200, height: 1500, channels: 3, background: { r: 190, g: 60, b: 40 } } })
  .jpeg()
  .withExif({ IFD0: { Artist: "Lea Laeufer", Copyright: "Aufnahmeort Kuenten" } })
  .toBuffer();

async function frei(n, extra = {}) {
  const [z] = await db
    .insert(instagramBeitraege)
    .values({
      mediaId: mid(n),
      nutzer: `web_${n}`,
      permalink: `https://www.instagram.com/p/W${LAUF}${n}x/`,
      art: "bild",
      beschriftung: "geheim: nie auf der Website",
      veroeffentlichtAm: new Date(Date.UTC(2026, 9, n % 28 + 1, 8)),
      status: "frei",
      entschiedenAm: new Date(),
      ...extra,
    })
    .returning();
  return z;
}

test("die Website: Bilder ohne Metadaten in zwei Breiten, Datei und Bilder in EINEM Commit, geschrieben nur bei Aenderung", async (t) => {
  // Frischer Stand: nur die Zeilen dieses Tests (die oben sind entschieden oder weg).
  await db.delete(instagramBeitraege).where(like(instagramBeitraege.mediaId, `${PRAEFIX}%`));
  await db.delete(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));
  const commits = [];
  const schreiber = async (a, nachricht) => {
    commits.push({ a, nachricht });
    return { commit: `c${commits.length}` };
  };
  const geholt = [];
  const bildHoler = async (url) => {
    geholt.push(url);
    return { ok: true, daten: JPEG };
  };
  const a = await frei(31);
  const b = await frei(32);
  let c = null;
  await frei(33, { status: "gemeldet" });
  await frei(34, { status: "nicht", nutzer: null, permalink: null, beschriftung: null });
  const urls = async () => new Map([31, 32, 33, 34, 35, 36].map((n) => [mid(n), `https://scontent.cdninstagram.com/${n}.jpg`]));
  const opts = { schreiber, bildHoler, bildUrls: urls, konto: async () => "sniixx" };

  await t.test("zwei freigegebene: ein Commit mit vier WebP-Bildern und der Datei — unter drei noch ohne Reihe", async () => {
    const r = await veroeffentlicheInstagram(opts);
    assert.match(r, /in der Datei der Website \(2 von 3\) — die Reihe erscheint ab 3 Beiträgen/);
    assert.equal(commits.length, 1);
    const { a: aend } = commits[0];
    const datei = JSON.parse(aend.json);
    assert.equal(datei.konto, "sniixx");
    assert.deepEqual(datei.beitraege.map((x) => x.id).sort(), [a.id, b.id].sort());
    assert.doesNotMatch(aend.json, /geheim/, "die Beschreibung geht nie auf die Website");
    assert.doesNotMatch(aend.json, new RegExp(PRAEFIX), "die Kennung von Instagram auch nicht");
    assert.deepEqual(aend.bilder.map((x) => x.name).sort(), [`${a.id}-400.webp`, `${a.id}-800.webp`, `${b.id}-400.webp`, `${b.id}-800.webp`].sort());
    for (const bild of aend.bilder) {
      assert.equal(Buffer.from(bild.daten).subarray(8, 12).toString("ascii"), "WEBP");
      const m = await sharp(Buffer.from(bild.daten)).metadata();
      assert.equal(m.exif, undefined, `${bild.name} traegt EXIF`);
      assert.equal(m.width, bild.name.endsWith("-400.webp") ? 400 : 800);
      assert.equal(m.height, m.width, "quadratisch, wie die Reihe zeigt");
    }
    assert.deepEqual([datei.beitraege[0].breite, datei.beitraege[0].hoehe], [800, 800]);
    assert.deepEqual(aend.behalten, [], "beim ersten Commit liegt noch nichts im Ordner, das bleiben soll");
    assert.equal(geholt.length, 2, "nur fuer Freigegebenes wird ein Bild geholt");
    const z = (await zeilen()).find((x) => x.id === a.id);
    assert.deepEqual(z.website, { bild: a.id, breite: 800, hoehe: 800, commit: "c1" });
  });

  await t.test("gleicher Stand: kein zweiter Commit", async () => {
    assert.equal(await veroeffentlicheInstagram(opts), "unverändert");
    assert.equal(commits.length, 1);
  });

  await t.test("der dritte: nur seine Bilder kommen dazu, und die Reihe erscheint", async () => {
    c = await frei(35);
    const r = await veroeffentlicheInstagram(opts);
    assert.match(r, /auf der Website \(3 Beiträge\) — sniixx\.com baut neu/);
    assert.deepEqual(commits.at(-1).a.bilder.map((x) => x.name).sort(), [`${c.id}-400.webp`, `${c.id}-800.webp`]);
  });

  await t.test("laesst sich ein Bild nicht holen, steht der Beitrag noch nicht in der Datei — und der Satz sagt es", async () => {
    const d = await frei(37); // nicht in der Liste der Bildadressen
    const r = await veroeffentlicheInstagram(opts);
    assert.match(r, /unverändert, ein Bild folgt mit dem nächsten Takt/);
    assert.equal(commits.length, 2, "ohne Bild kein Commit");
    assert.equal((await zeilen()).find((x) => x.id === d.id).website, null);
    await db.delete(instagramBeitraege).where(eq(instagramBeitraege.id, d.id));
  });

  await t.test("Von der Website nehmen: die Bilder kommen mit der Datei aus dem Repo, der Vermerk geht", async () => {
    const r = await entscheideInstagram(inhaber.chat, a.id, "weg", { veroeffentlichen: (o) => veroeffentlicheInstagram({ ...opts, ...o }) });
    assert.equal(r.ok, true, r.kurz);
    const letzter = commits.at(-1).a;
    // Die App sagt, was bleibt: b und c — a nicht mehr. Herausnehmen tut es der Adapter (tests/marketingPlattformen).
    assert.deepEqual(letzter.behalten.sort(), [`${b.id}-400.webp`, `${b.id}-800.webp`, `${c.id}-400.webp`, `${c.id}-800.webp`].sort());
    assert.deepEqual(letzter.bilder, []);
    assert.ok(!JSON.parse(letzter.json).beitraege.some((x) => x.id === a.id));
    const z = (await zeilen()).find((x) => x.id === a.id);
    assert.equal(z.status, "entfernt");
    assert.equal(z.entferntGrund, "inhaber");
    assert.equal(z.nutzer, null);
    assert.equal(z.website, null);
    const nochmal = await entscheideInstagram(inhaber.chat, a.id, "weg", { veroeffentlichen: keineWebsite });
    assert.equal(nochmal.ok, false);
  });

  await t.test("zwei gleichzeitige Veroeffentlichungen: die zweite wartet, solange die erste schreibt", { timeout: 60_000 }, async () => {
    await frei(36);
    let drin;
    let loslassen;
    const imSchreiben = new Promise((r) => (drin = r));
    const warte = new Promise((r) => (loslassen = r));
    const langsam = async (aend, nachricht) => {
      drin();
      await warte;
      return schreiber(aend, nachricht);
    };
    const erste = veroeffentlicheInstagram({ ...opts, schreiber: langsam });
    await imSchreiben;
    // Die zweite schreibt SCHNELL: ohne Sperre kaeme sie bis zum Commit (und
    // der Test faellt). Mit dem langsamen Schreiber blieb sie in der Gegenprobe
    // vom 20.10.2026 haengen, statt rot zu werden.
    const commitsVorher = commits.length;
    const zweite = await veroeffentlicheInstagram({ ...opts, schreiber });
    assert.equal(zweite, "ein anderer Aufruf schreibt gerade");
    assert.equal(commits.length, commitsVorher, "waehrend die erste schreibt, kein zweiter Commit");
    loslassen();
    assert.match(await erste, /auf der Website/);
  });

  await t.test("die Bildfassungen werfen bei allem, was kein Bild ist", async () => {
    await assert.rejects(() => bildFassungen(Buffer.from("<html>kein Bild</html>")));
    const winzig = await sharp({ create: { width: 80, height: 80, channels: 3, background: "#ffffff" } }).png().toBuffer();
    await assert.rejects(() => bildFassungen(winzig), /zu klein/);
  });
});

test("weg von Instagram: erst vermisst, nach einer zweiten vollstaendigen Suche weg — eine unvollstaendige nimmt nichts weg", async (t) => {
  await db.delete(instagramBeitraege).where(like(instagramBeitraege.mediaId, `${PRAEFIX}%`));
  const t0 = new Date("2026-10-21T08:00:00Z");
  const alle = [beitrag(41), beitrag(42), beitrag(43)];
  await instagramTakt(t0, { suche: sucheMit(alle), veroeffentlichen: keineWebsite });
  // 41 gezeigt (mit Nachricht), 42 und 43 gemeldet.
  await entscheideInstagram(inhaber.chat, (await zeileVon(41)).id, "ja", { veroeffentlichen: keineWebsite });
  const t1 = new Date(t0.getTime() + 60 * 60_000);

  await t.test("fehlt er in einer vollstaendigen Suche: nur vermisst, noch nichts weg", async () => {
    await instagramTakt(t1, { suche: sucheMit([]), veroeffentlichen: keineWebsite });
    for (const n of [41, 42, 43]) {
      const z = await zeileVon(n);
      assert.ok(["frei", "gemeldet"].includes(z.status), `${n}: ${z.status}`);
      assert.equal(z.vermisstSeit?.getTime(), t1.getTime());
    }
  });

  await t.test("taucht er wieder auf, ist er nicht mehr vermisst", async () => {
    await instagramTakt(new Date(t1.getTime() + 20 * 60_000), { suche: sucheMit([beitrag(43)]), veroeffentlichen: keineWebsite });
    assert.equal((await zeileVon(43)).vermisstSeit, null);
  });

  await t.test("eine unvollstaendige Suche nimmt nichts weg, auch spaet", async () => {
    await instagramTakt(new Date(t1.getTime() + 2 * VERMISST_MINDESTENS_MS), { suche: sucheMit([], false), veroeffentlichen: keineWebsite });
    assert.equal((await zeileVon(41)).status, "frei");
    assert.equal((await zeileVon(42)).status, "gemeldet");
  });

  await t.test("die zweite vollstaendige Suche ohne ihn: weg, ohne Person, und die Nachricht sagt es", async () => {
    netz.telegram = [];
    const r = await instagramTakt(new Date(t1.getTime() + VERMISST_MINDESTENS_MS + 5 * 60_000), { suche: sucheMit([beitrag(43)]), veroeffentlichen: keineWebsite });
    assert.match(r, /2 nicht mehr markiert/);
    for (const n of [41, 42]) {
      const z = await zeileVon(n);
      assert.equal(z.status, "entfernt");
      assert.equal(z.entferntGrund, "instagram");
      assert.equal(z.nutzer, null);
    }
    assert.equal((await zeileVon(43)).status, "gemeldet", "wer wieder auftauchte, bleibt");
    const um = gesendet("editMessageCaption").map((x) => x.rumpf.caption);
    assert.ok(um.some((c) => /@laeufer_41/.test(c) && /von der Website genommen/.test(c)), um.join(" | "));
    assert.ok(um.some((c) => /@laeufer_42/.test(c) && /erledigt/.test(c)), um.join(" | "));
    // Ein Knopf unter der alten Meldung bewirkt nichts mehr.
    const r2 = await entscheideInstagram(inhaber.chat, (await zeileVon(42)).id, "ja", { veroeffentlichen: keineWebsite });
    assert.equal(r2.ok, false);
    assert.match(r2.kurz, /nicht mehr markiert/);
  });
});

test("ohne Meta-Verbindung: der Takt wartet, ohne Fehler — und die Lage sagt es", async () => {
  const r = await instagramTakt(new Date(), {
    suche: async () => {
      const e = new Error("Meta ist nicht verbunden — verbinden unter /admin/marketing/einstellungen");
      e.name = "NichtVerbunden";
      throw e;
    },
    veroeffentlichen: keineWebsite,
  });
  assert.match(r, /wartet auf die Meta-Verbindung/);
  const lage = await instagramLage();
  assert.equal(lage.suche?.ergebnis, "wartet");
  assert.equal(typeof lage.zahlen.frei, "number");
});
