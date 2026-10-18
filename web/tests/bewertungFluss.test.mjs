// Bewertungen gegen die lokale Datenbank — der ECHTE Ablauf: die Frage im
// proaktiven Lauf, die Antwort ueber den Messenger-Weg (askCoach) und direkt,
// die Meldung an den Inhaber, seine Freigabe per Knopf und die Datei fuer die
// Website. Telegram und das Modell sind abgefangen; das Modell darf bei keiner
// Bewertungsantwort gerufen werden.
//
// Entscheid des Inhabers (18.10.2026): nach 14 Tagen einmal fragen, Knopf oder
// getippte Zahl, kurzer Text freiwillig, Freigabe im Marketing-Bot, Schnitt
// auf der Website ueber ALLE Bewertungen. Die reinen Regeln prueft
// tests/bewertung.test.mjs.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:bewertung";
delete process.env.MARKETING_TELEGRAM_BOT_TOKEN;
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
const { users, athleteProfiles, connections, coachMessages, bewertungen, engineSettings } = await import("../db/schema.ts");
const { and, asc, eq } = await import("drizzle-orm");
const { addCoachMessage, getAthleteProfile } = await import("../lib/repo.ts");
const { pruefeBewertungsfrage } = await import("../lib/bewertungFrage.ts");
const { beantworteBewertung } = await import("../lib/bewertungAntwort.ts");
const { entscheideBewertung, meldeBereite } = await import("../lib/bewertungFreigabe.ts");
const { veroeffentlicheBewertungen, WEBSITE_SETTINGS_ID } = await import("../lib/bewertungWebsite.ts");
const { loescheBewertungInhalt, zieheZustimmungZurueck, bewertungenFuerWebsite, VORGEMERKT_SETTINGS_ID } = await import("../lib/bewertungRepo.ts");
const { bewertungsSchritt, textFrage, zustimmungsFrage, dankText, dankTextTeam } = await import("../lib/bewertung.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");

// ── Netz: Telegram und OpenRouter abgefangen, alles andere gesperrt ─────────

const echtesFetch = globalThis.fetch;
const netz = { telegram: [], modell: 0 };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
let naechsteNachricht = 100;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    const rumpf = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : {};
    netz.telegram.push({ methode, rumpf });
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: naechsteNachricht++ } : true });
  }
  if (u.includes("openrouter.ai")) {
    netz.modell++;
    return json({ error: { message: "im Test darf das Modell nicht laufen" } }, 500);
  }
  return json({ error: "im Test gesperrt" }, 503);
};
beforeEach(() => {
  netz.telegram = [];
  netz.modell = 0;
});
const gesendet = (methode = "sendMessage") => netz.telegram.filter((t) => t.methode === methode).map((t) => t.rumpf);

// ── Konten ───────────────────────────────────────────────────────────────

const konten = [];
let websiteVorher = null;
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
  // Die Website-Zeile ist global: wie vorgefunden zuruecklegen.
  await db.delete(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));
  if (websiteVorher) await db.insert(engineSettings).values(websiteVorher);
});

let chatNr = 7_700_000 + Math.floor(Math.random() * 100_000);
async function konto({ tage = 15, name = "Mara Muster", role = "user", frei = false, telegram = true } = {}) {
  const id = randomUUID();
  konten.push(id);
  const chat = ++chatNr;
  await db.insert(users).values({ id, email: `bewertung-${id}@test.invalid`, name });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    role,
    probezeitFreiDauerhaft: frei,
    setupCompletedAt: tage == null ? null : new Date(Date.now() - tage * 86_400_000),
  });
  if (telegram) await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(chat) });
  return { id, chat };
}
const zeile = async (id) => (await db.select().from(bewertungen).where(eq(bewertungen.userId, id)))[0] ?? null;
const frage = async (id, jetztMin = 13 * 60, extra = {}) =>
  pruefeBewertungsfrage({ userId: id, profile: await getAthleteProfile(id), jetztMin, geburtstag: false, schonEineNachricht: false, ...extra });
const verlauf = async (id) => db.select().from(coachMessages).where(eq(coachMessages.userId, id)).orderBy(asc(coachMessages.createdAt));

// Der Inhaber: ein Admin-Konto mit Telegram — dorthin gehen die Freigaben.
const inhaber = await konto({ name: "Inhaber Test", role: "admin", tage: 60 });

test("die Frage: nach 14 Tagen, ab 12 Uhr, genau einmal, mit Knoepfen 1–5", async (t) => {
  const a = await konto();

  await t.test("vor 12 Uhr: wartet, legt nichts an", async () => {
    const r = await frage(a.id, 11 * 60);
    assert.equal(r?.status, "wartet");
    assert.equal(await zeile(a.id), null);
    assert.equal(gesendet().length, 0);
  });

  await t.test("ab 12 Uhr: eine Nachricht mit fuenf Knoepfen, im Verlauf mit Marker", async () => {
    const r = await frage(a.id);
    assert.equal(r?.status, "gesendet", r?.grund);
    const s = gesendet();
    assert.equal(s.length, 1);
    assert.equal(s[0].chat_id, a.chat);
    assert.match(s[0].text, /Wie zufrieden bist du/);
    assert.doesNotMatch(s[0].text, /\[\[/, "kein Marker im Messenger");
    const knoepfe = s[0].reply_markup.inline_keyboard.flat().map((k) => k.text);
    assert.deepEqual(knoepfe, ["1", "2", "3", "4", "5"]);
    const z = await zeile(a.id);
    assert.equal(z.anfrageKanal, "telegram");
    assert.equal(z.wert, null);
    const v = await verlauf(a.id);
    assert.equal(v.length, 1);
    assert.equal(bewertungsSchritt(v[0].content), "wert");
  });

  await t.test("ein zweiter Lauf fragt nicht noch einmal", async () => {
    assert.equal(await frage(a.id, 15 * 60), null);
    assert.equal(gesendet().length, 0);
  });

  await t.test("zwei gleichzeitige Laeufe: eine Frage", async () => {
    const b = await konto();
    const profil = await getAthleteProfile(b.id);
    const lauf = () => pruefeBewertungsfrage({ userId: b.id, profile: profil, jetztMin: 13 * 60, geburtstag: false, schonEineNachricht: false });
    const [r1, r2] = await Promise.all([lauf(), lauf()]);
    assert.equal([r1, r2].filter((r) => r?.status === "gesendet").length, 1, JSON.stringify([r1, r2]));
    assert.equal(gesendet().length, 1);
    assert.equal((await db.select().from(bewertungen).where(eq(bewertungen.userId, b.id))).length, 1);
  });

  await t.test("nie Betreiber, Familie oder vor 14 Tagen", async () => {
    const admin = await konto({ role: "admin" });
    const familie = await konto({ frei: true });
    const neu = await konto({ tage: 13 });
    for (const k of [admin, familie, neu]) assert.equal(await frage(k.id), null);
    assert.equal(gesendet().length, 0);
    for (const k of [admin, familie, neu]) assert.equal(await zeile(k.id), null);
  });

  await t.test("nicht am Geburtstag und nicht neben einer anderen Nachricht", async () => {
    const c = await konto();
    assert.equal((await frage(c.id, 13 * 60, { geburtstag: true }))?.status, "wartet");
    assert.equal((await frage(c.id, 13 * 60, { schonEineNachricht: true }))?.status, "wartet");
    assert.equal(await zeile(c.id), null);
  });
});

test("die Antwort ueber den Messenger: Knopf, Satz, Zustimmung — ohne Modell — und die Meldung an den Inhaber", async () => {
  const a = await konto({ name: "Mara Muster" });
  await frage(a.id);
  netz.telegram = [];

  // Ein Tipp auf „4“ kommt bei askCoach als Text „4“ an — wie getippt.
  assert.equal(await askCoach(a.id, "4"), textFrage(4));
  assert.equal((await zeile(a.id)).wert, 4);
  assert.equal(await askCoach(a.id, "Der Plan passt, die Morgennachricht ist mir zu lang."), zustimmungsFrage(true));
  assert.equal((await zeile(a.id)).text, "Der Plan passt, die Morgennachricht ist mir zu lang.");
  assert.equal(await askCoach(a.id, "Mit Vornamen"), dankText("vorname"));
  assert.equal(netz.modell, 0, "eine Bewertung kostet keinen Modellaufruf");

  const z = await zeile(a.id);
  assert.equal(z.zustimmung, "vorname");
  assert.ok(z.gemeldetAm, "der Inhaber ist informiert");
  const meldung = gesendet().find((m) => /Bewertung · ★★★★☆ 4 von 5/.test(m.text));
  assert.ok(meldung, "keine Meldung an den Inhaber");
  assert.match(meldung.text, /Mara · Laufsport/);
  assert.match(meldung.text, /«Der Plan passt, die Morgennachricht ist mir zu lang\.»/);
  assert.deepEqual(
    meldung.reply_markup.inline_keyboard.flat().map((k) => k.callback_data),
    [`bf:j:${z.id}`, `bf:n:${z.id}`],
  );
  // Wer gesendet hat, steht an der Zeile — nur dieser Bot kann die Nachricht spaeter umschreiben.
  assert.equal(typeof z.telegram.messageId, "number");
  assert.equal(z.telegram.bot, "coach", "ohne MARKETING_TELEGRAM_BOT_TOKEN sendet der Coach-Bot");

  // Beide Seiten stehen im Verlauf, damit der Web-Chat denselben Faden zeigt.
  const v = await verlauf(a.id);
  assert.deepEqual(v.map((m) => m.role), ["assistant", "user", "assistant", "user", "assistant", "user", "assistant"]);

  // Der Takt meldet nichts doppelt.
  netz.telegram = [];
  await meldeBereite();
  assert.equal(gesendet().filter((m) => /Bewertung ·/.test(m.text) && m.text.includes("Der Plan passt")).length, 0);
});

test("getippt: eindeutige Formen auch spaeter, blanke Zahlen nur direkt, halbe Noten nachfragen", async (t) => {
  await t.test("spaeter dazwischen eine andere Nachricht: „4“ ist keine Bewertung, „4/5 – passt“ schon", async () => {
    const c = await konto();
    await frage(c.id);
    await addCoachMessage(c.id, "assistant", "Guten Morgen! Heute 45 Minuten locker. Wie viele Einheiten willst du diese Woche?");
    assert.equal(await beantworteBewertung(c.id, "4"), null);
    assert.equal((await zeile(c.id)).wert, null);
    const r = await beantworteBewertung(c.id, "4/5 – passt");
    assert.equal(r?.art, "wert");
    const z = await zeile(c.id);
    assert.equal(z.wert, 4);
    assert.equal(z.text, "passt");
  });

  await t.test("„4,5“: nachfragen, nichts speichern — die naechste „5“ zaehlt", async () => {
    const d = await konto();
    await frage(d.id);
    const r = await beantworteBewertung(d.id, "4,5");
    assert.equal(r?.art, "unklar");
    assert.match(r.text, /eher eine 4 oder eine 5/);
    assert.equal((await zeile(d.id)).wert, null);
    // Die Rueckfrage traegt wieder den Marker — eine blanke „5“ gilt.
    assert.equal((await beantworteBewertung(d.id, "5"))?.art, "wert");
    assert.equal((await zeile(d.id)).wert, 5);
  });

  await t.test("ohne Frage keine Bewertung — auch nicht „5/5“", async () => {
    const e = await konto();
    assert.equal(await beantworteBewertung(e.id, "5/5"), null);
    assert.equal(await zeile(e.id), null);
  });

  await t.test("nach der Frage nach dem Satz: eine Frage an den Coach ist kein Text", async () => {
    const f = await konto();
    await frage(f.id);
    assert.equal((await beantworteBewertung(f.id, "3"))?.art, "wert");
    assert.equal(await beantworteBewertung(f.id, "Wann ist mein nächster Longrun?"), null);
    assert.equal((await zeile(f.id)).text, null);
    assert.equal((await beantworteBewertung(f.id, "Ohne Text"))?.text, zustimmungsFrage(false));
    assert.equal((await beantworteBewertung(f.id, "Nicht zeigen"))?.text, dankText("nein"));
    const z = await zeile(f.id);
    assert.equal(z.text, null);
    assert.equal(z.zustimmung, "nein");
  });

  await t.test("Kurzbefehle gehoeren nie zur Bewertung", async () => {
    const g = await konto();
    await frage(g.id);
    assert.equal(await beantworteBewertung(g.id, "/heute"), null);
  });
});

test("abends kam die Rueckmeldung zum Training dazwischen: der Knopf gilt trotzdem, eine getippte Zahl nur ohne neue Frage", async (t) => {
  // Gemessen am 18.10.2026: alle vier Gefragten bekommen abends fast immer
  // eine Rueckmeldung nach dem Training, oft mit der Skala 1–10. Die Frage
  // liegt deshalb im Test zehn Minuten zurueck, die Rueckmeldung kam danach —
  // weiter als die 5 s Spiel, mit denen Telegram einen Knopf als ueberholt ablehnt.
  const zurueck = async (id) => {
    const vor = new Date(Date.now() - 10 * 60_000);
    await db.update(coachMessages).set({ createdAt: vor }).where(eq(coachMessages.userId, id));
    await db.update(bewertungen).set({ angefragtAm: vor }).where(eq(bewertungen.userId, id));
    return vor;
  };
  const chips = {
    inline_keyboard: [
      [{ text: "1", callback_data: "a:0" }, { text: "2", callback_data: "a:1" }, { text: "3", callback_data: "a:2" }],
      [{ text: "4", callback_data: "a:3" }, { text: "5", callback_data: "a:4" }],
    ],
  };

  await t.test("Telegram: Tipp auf 4 nach der Rueckmeldung mit Skala — Bewertung 4, kein „schon weiter“", async () => {
    const a = await konto();
    await frage(a.id);
    const vor = await zurueck(a.id);
    await addCoachMessage(a.id, "assistant", `Sauber gelaufen! Wie hat es sich angefühlt? [[rpe: ${randomUUID()}]]`);
    netz.telegram = [];
    await handleTelegramUpdate({
      update_id: 2,
      callback_query: { id: "cb-2", data: "a:3", from: { id: a.chat }, message: { message_id: 7, date: Math.floor(vor.getTime() / 1000), chat: { id: a.chat, type: "private" }, reply_markup: chips } },
    });
    assert.equal((await zeile(a.id)).wert, 4);
    assert.ok(!gesendet("answerCallbackQuery").some((q) => /schon weiter/.test(q.text ?? "")), "der Tipp wurde als ueberholt abgelehnt");
    assert.ok(gesendet().some((m) => m.text?.includes("Danke für deine 4")), "keine Frage nach dem Satz");
    assert.equal(netz.modell, 0);
  });

  await t.test("getippt nach einer Nachricht OHNE Frage: die 4 ist die Bewertung", async () => {
    const b = await konto();
    await frage(b.id);
    await zurueck(b.id);
    await addCoachMessage(b.id, "assistant", "Sauber gemacht — die Ausfahrt war locker wie geplant.");
    assert.equal((await beantworteBewertung(b.id, "4"))?.art, "wert");
    assert.equal((await zeile(b.id)).wert, 4);
  });

  await t.test("getippt nach einer Nachricht MIT Frage: die 4 gehoert zu ihr, „4/5“ trotzdem zur Bewertung", async () => {
    const c = await konto();
    await frage(c.id);
    await zurueck(c.id);
    await addCoachMessage(c.id, "assistant", `Wie hat es sich angefühlt? [[rpe: ${randomUUID()}]]`);
    assert.equal(await beantworteBewertung(c.id, "4"), null);
    assert.equal((await zeile(c.id)).wert, null);
    assert.equal((await beantworteBewertung(c.id, "4/5"))?.art, "wert");
    assert.equal((await zeile(c.id)).wert, 4);
  });

  await t.test("ein Tipp unter einer fremden Nachricht bleibt beim Coach — und erledigt keine Bewertung", async () => {
    const d = await konto();
    await frage(d.id);
    const vor = await zurueck(d.id);
    // Eine andere Nachricht mit Knoepfen, eine halbe Stunde VOR der Frage.
    await db.insert(coachMessages).values({ userId: d.id, role: "assistant", content: "Willst du den Plan sehen? [[antworten: Ja | Nein]]", createdAt: new Date(vor.getTime() - 30 * 60_000) });
    const { bewertungsKnopf } = await import("../lib/bewertungAntwort.ts");
    assert.equal(await bewertungsKnopf(d.id, "Ja", new Date(vor.getTime() - 30 * 60_000)), null);
    assert.equal((await zeile(d.id)).wert, null);
  });
});

test("ergaenzen nach dem Abschluss: angehaengt bis zur Freigabe, neue Meldung an den Inhaber, danach eine klare Absage", async (t) => {
  // Der Fall der ersten echten Bewertung (18.10.2026): nach der Zustimmung
  // „… bitte auch noch zur Bewertung hinzufuegen“ — das Modell bestaetigte,
  // gespeichert war nichts.
  const a = await konto({ name: "Robin Beispiel" });
  await frage(a.id);
  await beantworteBewertung(a.id, "5");
  await beantworteBewertung(a.id, "Sehr einfach und genau.");
  await beantworteBewertung(a.id, "Mit Vornamen");
  const vorher = await zeile(a.id);
  assert.ok(vorher.gemeldetAm && vorher.telegram?.messageId, "die erste Meldung fehlt");

  await t.test("der Satz wird angehaengt, ohne Modell; die alte Meldung ist ersetzt, die neue traegt den ganzen Text", async () => {
    netz.telegram = [];
    const r = await askCoach(a.id, "Top Trainer und die Trainings werden jeden Tag angepasst bitte auch noch zur Bewertung hinzufügen");
    assert.ok(r.startsWith("Ergänzt. So steht deine Bewertung jetzt: «Sehr einfach und genau. Top Trainer und die Trainings werden jeden Tag angepasst»"), r);
    assert.equal(netz.modell, 0);
    const z = await zeile(a.id);
    assert.equal(z.text, "Sehr einfach und genau. Top Trainer und die Trainings werden jeden Tag angepasst");
    assert.ok(z.gemeldetAm, "keine neue Meldung");
    assert.notEqual(z.telegram.messageId, vorher.telegram.messageId, "die neue Meldung hat keine eigene Nachricht");
    const ersetzt = gesendet("editMessageText").find((m) => m.message_id === vorher.telegram.messageId);
    assert.ok(ersetzt && /Ersetzt/.test(ersetzt.text), "die alte Meldung steht noch mit Knoepfen da");
    assert.deepEqual(ersetzt.reply_markup, { inline_keyboard: [] });
    const neu = gesendet().find((m) => /Bewertung · ★★★★★/.test(m.text ?? ""));
    assert.ok(neu && neu.text.includes("Top Trainer"), "die neue Meldung traegt nicht den ganzen Text");
    assert.equal(neu.reply_markup.inline_keyboard.flat().length, 2);
  });

  await t.test("nach der Freigabe: nichts geaendert, eine klare Absage statt einer Bestaetigung", async () => {
    await entscheideBewertung(inhaber.chat, (await zeile(a.id)).id, "ja", { veroeffentlichen: async () => "–" });
    const vorText = (await zeile(a.id)).text;
    const r = await beantworteBewertung(a.id, "Zur Bewertung: Die Morgennachricht ist mein Lieblingsteil.");
    assert.equal(r?.art, "zu-spaet");
    assert.equal((await zeile(a.id)).text, vorText);
  });

  await t.test("ohne abgeschlossene Bewertung ist „Zur Bewertung: …“ keine Ergaenzung", async () => {
    const leer = await konto();
    assert.equal(await beantworteBewertung(leer.id, "Zur Bewertung: Die Morgennachricht ist mein Lieblingsteil."), null);
  });
});

test("die Freigabe: nur der Admin, nur einmal, nur mit Zustimmung — auch ueber den Knopf im Coach-Bot", async (t) => {
  const zustimmend = await konto({ name: "Lena Beispiel" });
  await frage(zustimmend.id);
  await beantworteBewertung(zustimmend.id, "5");
  await beantworteBewertung(zustimmend.id, "Ohne Text");
  await beantworteBewertung(zustimmend.id, "Ohne Namen");
  const id = (await zeile(zustimmend.id)).id;

  await t.test("ein fremdes Telegram-Konto entscheidet nichts", async () => {
    const r = await entscheideBewertung(zustimmend.chat, id, "ja");
    assert.equal(r.ok, false);
    assert.equal((await zeile(zustimmend.id)).freigabe, null);
  });

  await t.test("der Admin gibt frei — die Nachricht wird umgeschrieben, die Knoepfe verschwinden", async () => {
    netz.telegram = [];
    const r = await entscheideBewertung(inhaber.chat, id, "ja", { veroeffentlichen: async () => "Test-Website" });
    assert.equal(r.ok, true, r.kurz);
    assert.equal((await zeile(zustimmend.id)).freigabe, "frei");
    const umgeschrieben = gesendet("editMessageText");
    assert.equal(umgeschrieben.length, 1);
    assert.match(umgeschrieben[0].text, /✓ Freigegeben — Test-Website/);
    assert.deepEqual(umgeschrieben[0].reply_markup, { inline_keyboard: [] });
  });

  await t.test("ein zweiter Tipp aendert nichts", async () => {
    const r = await entscheideBewertung(inhaber.chat, id, "nein");
    assert.equal(r.ok, false);
    assert.match(r.kurz, /Schon entschieden/);
    assert.equal((await zeile(zustimmend.id)).freigabe, "frei");
  });

  await t.test("ohne Zustimmung gibt es nichts freizugeben", async () => {
    const privat = await konto();
    await frage(privat.id);
    await beantworteBewertung(privat.id, "2");
    await beantworteBewertung(privat.id, "Ohne Text");
    await beantworteBewertung(privat.id, "Nicht zeigen");
    const r = await entscheideBewertung(inhaber.chat, (await zeile(privat.id)).id, "ja");
    assert.equal(r.ok, false);
    assert.match(r.kurz, /Ohne Zustimmung/);
    assert.equal((await zeile(privat.id)).freigabe, null);
  });

  await t.test("der Knopf im Coach-Bot (Ersatzweg) geht denselben Weg", async () => {
    const zweite = await konto();
    await frage(zweite.id);
    await beantworteBewertung(zweite.id, "4 – gut");
    await beantworteBewertung(zweite.id, "Mit Vornamen");
    const zid = (await zeile(zweite.id)).id;
    netz.telegram = [];
    await handleTelegramUpdate({
      update_id: 1,
      callback_query: { id: "cb-1", data: `bf:n:${zid}`, from: { id: inhaber.chat }, message: { message_id: 5, date: Math.floor(Date.now() / 1000), chat: { id: inhaber.chat, type: "private" } } },
    });
    assert.equal((await zeile(zweite.id)).freigabe, "nicht");
    assert.ok(gesendet("answerCallbackQuery").length >= 1, "Telegram bekam keine Quittung");
  });
});

test("die Website: Schnitt ueber alle, einzeln nur mit Zustimmung und Freigabe, geschrieben nur bei Aenderung", async () => {
  // Die Zeile ist global: sichern, leeren, am Ende zuruecklegen (after oben).
  [websiteVorher] = await db.select().from(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));
  websiteVorher ??= null;
  await db.delete(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));

  const geschrieben = [];
  const schreiber = async (inhalt) => {
    geschrieben.push(JSON.parse(inhalt));
    return { commit: `abc${geschrieben.length}` };
  };
  const eigene = async () => {
    // Nur die Bewertungen DIESER Datei zaehlen — andere Konten der lokalen Datenbank koennen mitlaufen.
    const st = geschrieben.at(-1);
    return st;
  };

  const sichtbar = await konto({ name: "Nora Beispiel" });
  await frage(sichtbar.id);
  await beantworteBewertung(sichtbar.id, "5, super Coach");
  await beantworteBewertung(sichtbar.id, "Mit Vornamen");
  await entscheideBewertung(inhaber.chat, (await zeile(sichtbar.id)).id, "ja", { veroeffentlichen: async () => "–" });
  // Ein Insider-Konto mit einer Zeile darf nie mitzaehlen.
  const fam = await konto({ frei: true, name: "Familie Test" });
  await db.insert(bewertungen).values({ userId: fam.id, anfrageKanal: "telegram", wert: 1, bewertetAm: new Date(), zustimmung: "vorname", freigabe: "frei" });

  const r1 = await veroeffentlicheBewertungen({ schreiber });
  assert.match(r1, /auf die Website geschrieben/);
  const st1 = await eigene();
  assert.ok(st1.stimmen.some((s) => s.name === "Nora" && s.text === "super Coach" && s.sportart === "Laufsport" && s.wert === 5), JSON.stringify(st1.stimmen));
  assert.ok(!st1.stimmen.some((s) => s.name === "Familie"), "ein Familienkonto erscheint nie");
  assert.ok(st1.anzahl >= 1);
  // Der Schnitt zaehlt auch die nicht gezeigten — die 1 der Familie aber nicht
  // (keine andere Bewertung dieser Datei ist eine 1).
  assert.equal(st1.verteilung["1"], 0, "Familienkonto im Schnitt");

  const r2 = await veroeffentlicheBewertungen({ schreiber });
  assert.equal(r2, "unverändert");
  assert.equal(geschrieben.length, 1, "gleicher Stand, kein zweiter Commit");

  // Zustimmung zurueckgezogen: erscheint nicht mehr einzeln, zaehlt weiter.
  assert.equal(await zieheZustimmungZurueck(sichtbar.id), true);
  await veroeffentlicheBewertungen({ schreiber });
  assert.equal(geschrieben.length, 2);
  assert.ok(!geschrieben[1].stimmen.some((s) => s.name === "Nora"));
  assert.equal(geschrieben[1].anzahl, st1.anzahl);

  // Geloescht: zaehlt auch nicht mehr — und das Konto wird nicht neu gefragt.
  assert.equal(await loescheBewertungInhalt(sichtbar.id), true);
  await veroeffentlicheBewertungen({ schreiber });
  assert.equal(geschrieben.length, 3);
  assert.equal(geschrieben[2].anzahl, st1.anzahl - 1);
  assert.equal(await frage(sichtbar.id), null, "nach dem Loeschen nicht noch einmal fragen");

  // Gespeichert ist die Pruefsumme und der Commit — nie Inhalte.
  const [stand] = await db.select().from(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));
  assert.equal(stand.settings.commit, "abc3");
  assert.equal(stand.settings.laeuftSeit, null);
  assert.equal(JSON.stringify(stand.settings).includes("Nora"), false);
});

// ── Vorgemerkt vom Inhaber (18.10.2026) ─────────────────────────────────────
// „erich kannst du auch fragen, und noe auch. und sabrina auch. und mich
// eigentlich auch“: die Vormerkliste in engine_settings. Sie ist global —
// jeder Test legt sie so zurueck, wie er sie vorfand.

async function mitVormerkung(ids, fn) {
  const [vorher] = await db.select().from(engineSettings).where(eq(engineSettings.id, VORGEMERKT_SETTINGS_ID));
  await db
    .insert(engineSettings)
    .values({ id: VORGEMERKT_SETTINGS_ID, settings: { konten: ids } })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: { konten: ids } } });
  try {
    await fn();
  } finally {
    await db.delete(engineSettings).where(eq(engineSettings.id, VORGEMERKT_SETTINGS_ID));
    if (vorher) await db.insert(engineSettings).values(vorher);
  }
}
const vorgemerkt = async () => (await db.select().from(engineSettings).where(eq(engineSettings.id, VORGEMERKT_SETTINGS_ID)))[0]?.settings?.konten ?? null;

test("vorgemerkt: vor 14 Tagen und Team und Familie gefragt, einmal, dann von der Liste gestrichen", async (t) => {
  const jung = await konto({ tage: 6, name: "Sabrina Test" });
  const familie = await konto({ frei: true, tage: 80, name: "Erich Test" });
  const betreiber = await konto({ role: "admin", tage: 60, name: "Fynn Test" });
  const ohne = await konto({ tage: 6 });
  await mitVormerkung([jung.id, familie.id, betreiber.id], async () => {
    await t.test("nicht vorgemerkt: wie bisher nichts", async () => {
      assert.equal(await frage(ohne.id), null);
      assert.equal(await zeile(ohne.id), null);
    });

    await t.test("vor 12 Uhr wartet auch eine Vormerkung", async () => {
      assert.equal((await frage(jung.id, 11 * 60))?.status, "wartet");
      assert.equal(await zeile(jung.id), null);
      assert.deepEqual(await vorgemerkt(), [jung.id, familie.id, betreiber.id], "die Vormerkung bleibt, bis gefragt ist");
    });

    await t.test("ab 12 Uhr: alle drei gefragt, mit stimmendem Satz, danach gestrichen", async () => {
      for (const k of [jung, familie, betreiber]) {
        const r = await frage(k.id);
        assert.equal(r?.status, "gesendet", r?.grund);
        assert.match(r.grund, /^Vorgemerkt — /);
      }
      const s = gesendet();
      assert.equal(s.length, 3);
      assert.equal(s[0].chat_id, jung.chat);
      assert.match(s[0].text, /seit ein paar Tagen mit Sniixx/);
      assert.deepEqual(await vorgemerkt(), []);
      netz.telegram = [];
      for (const k of [jung, familie, betreiber]) assert.equal(await frage(k.id), null, "ein zweiter Lauf fragt nicht noch einmal");
      assert.equal(gesendet().length, 0);
    });
  });
});

test("Team und Familie antworten: keine Frage nach der Zustimmung, Meldung ohne Knoepfe, nie auf der Website", async () => {
  const erich = await konto({ frei: true, tage: 80, name: "Erich Test" });
  const fynn = await konto({ role: "admin", tage: 60, name: "Fynn Test" });
  await mitVormerkung([erich.id, fynn.id], async () => {
    await frage(erich.id);
    await frage(fynn.id);
  });
  netz.telegram = [];

  // Zahl, dann „Ohne Text“: gleich der Abschluss.
  assert.equal(await askCoach(erich.id, "5"), textFrage(5));
  assert.equal(await askCoach(erich.id, "Ohne Text"), dankTextTeam());
  const z = await zeile(erich.id);
  assert.equal(z.wert, 5);
  assert.equal(z.zustimmung, "nein");
  assert.ok(z.gemeldetAm, "der Inhaber ist informiert");
  const meldung = gesendet().find((m) => /Bewertung · ★★★★★ 5 von 5/.test(m.text) && /Erich/.test(m.text));
  assert.ok(meldung, "keine Meldung an den Inhaber");
  assert.match(meldung.text, /Team- oder Familienkonto — zählt nicht im Schnitt und erscheint nicht\./);
  assert.equal(meldung.reply_markup, undefined, "nichts freizugeben, also keine Knoepfe");

  // Zahl mit Satz in einem Zug: gleich der Abschluss — und ergaenzen ohne „zaehlt im Durchschnitt“.
  assert.equal(await askCoach(fynn.id, "5, macht richtig Freude"), dankTextTeam());
  assert.equal((await zeile(fynn.id)).zustimmung, "nein");
  const ergaenzt = await askCoach(fynn.id, "Zur Bewertung: der Morgengruss ist mein Lieblingsteil");
  assert.match(ergaenzt, /^Ergänzt\./);
  assert.doesNotMatch(ergaenzt, /Durchschnitt/);

  assert.equal(netz.modell, 0, "eine Bewertung kostet keinen Modellaufruf");
  // Nach Namen statt nach Anzahl: tests/whatsappFluss legt parallel eigene Bewertungen an.
  const website = await bewertungenFuerWebsite();
  assert.ok(!website.some((r) => r.vorname === "Erich" || r.vorname === "Fynn"), "Team und Familie zaehlen nie");
});
