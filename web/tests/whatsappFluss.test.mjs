// WhatsApp von Ende zu Ende (26.09.2026): der echte Eingang, der echte
// Versand und die echte Zustellung gegen die lokale Datenbank. Das Netz ist
// abgefangen — Meta (graph.facebook.com) und Telegram antworten aus dem Test,
// jeder andere Aufruf laesst ihn scheitern. Kein Modellaufruf: Antworten
// laufen ueber Kurzbefehle (/woche), die die Schnellantwort ohne Modell
// beantwortet.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-whatsapp";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.WHATSAPP_TOKEN = "EAAtest";
process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
process.env.WHATSAPP_APP_SECRET = "0".repeat(32);
process.env.TELEGRAM_BOT_TOKEN = "123:whatsapp-fluss";
delete process.env.RESEND_API_KEY;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, activities, coachMessages, linkCodes, verarbeiteteUpdates } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const { handleWhatsAppUpdate } = await import("../lib/whatsapp.ts");
const { sendeWhatsAppVonSichAus } = await import("../lib/whatsappVersand.ts");
const { ladeWhatsAppStand } = await import("../lib/whatsappFenster.ts");
const { zustellwege, zustellen } = await import("../lib/deliver.ts");
const { meldeAthleten } = await import("../lib/athletenMeldung.ts");
const { WHATSAPP_PREIS_USD } = await import("../lib/whatsappKosten.ts");

// ── Netz ────────────────────────────────────────────────────────────────────

const echtesFetch = globalThis.fetch;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
let meta = [];
let telegram = [];
/** Pro Test: eine Antwort von Meta vorgeben (Rumpf der Anfrage → {status, body} oder null). */
let metaAntwort = () => null;
const metaFehler = (code, status = 400) => ({ status, body: { error: { message: `Fehler ${code}`, code, error_data: { details: `Fehler ${code}` } } } });

globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith("https://graph.facebook.com/")) {
    const rumpf = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    meta.push({ url: u, rumpf });
    const o = metaAntwort(rumpf, u);
    if (o) return json(o.body, o.status);
    return json({ messaging_product: "whatsapp", messages: [{ id: `wamid.${meta.length}` }] });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    telegram.push({ methode: u.split("/").pop(), rumpf: init?.body ? JSON.parse(init.body) : {} });
    return json({ ok: true, result: { message_id: 1 } });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
};

/** Nur die Nachrichten an Meta (ohne "gelesen/schreibt"). */
const gesendet = () => meta.filter((m) => m.url.endsWith("/messages") && m.rumpf?.type);
const neu = () => {
  meta = [];
  telegram = [];
  metaAntwort = () => null;
};

// ── Konten ──────────────────────────────────────────────────────────────────

const konten = [];
const updateIds = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length) await db.delete(users).where(inArray(users.id, konten));
  if (updateIds.length) await db.delete(verarbeiteteUpdates).where(inArray(verarbeiteteUpdates.updateId, updateIds));
});

let nummer = 41790000100;
async function athlet({ whatsapp = true, telegramChat = null, eingerichtet = true, letzteEingehende = null } = {}) {
  const id = randomUUID();
  konten.push(id);
  const to = String(nummer++);
  await db.insert(users).values({ id, email: `wa-${id}@test.invalid`, name: "Wanda" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: eingerichtet, timezone: "Europe/Zurich" });
  if (whatsapp) {
    await db.insert(connections).values({ userId: id, provider: "whatsapp", externalId: to, meta: letzteEingehende ? { letzteEingehende } : null });
  }
  if (telegramChat != null) await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(telegramChat) });
  return { id, to };
}
const stundenHer = (h) => new Date(Date.now() - h * 60 * 60 * 1000).toISOString();

/** Eine eingehende Nachricht, wie Meta sie schickt. */
function eingang(from, nachricht) {
  const id = nachricht.id ?? `wamid.ein.${randomUUID()}`;
  updateIds.push(id);
  return { entry: [{ changes: [{ value: { messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), ...nachricht }] } }] }] };
}

// ── Von sich aus: das 24-Stunden-Fenster ────────────────────────────────────

test("Fenster offen: freier Text, die Antworten als Knoepfe, keine Vorlage", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(2) });
  const weg = await sendeWhatsAppVonSichAus(a.id, a.to, "Guten Morgen **Wanda**!\n[[antworten: Passt | Zu viel]]");
  assert.equal(weg, "frei");
  const [n] = gesendet();
  assert.equal(n.rumpf.type, "interactive");
  assert.equal(n.rumpf.to, a.to);
  assert.equal(n.rumpf.interactive.body.text, "Guten Morgen *Wanda*!");
  assert.deepEqual(
    n.rumpf.interactive.action.buttons.map((b) => b.reply.title),
    ["Passt", "Zu viel"],
  );
  assert.match(n.rumpf.interactive.action.buttons[0].reply.id, /^a:0~\d{10}$/);
  assert.equal(gesendet().length, 1);
  assert.equal((await ladeWhatsAppStand(a.id)).ausstehend.length, 0, "nichts wartet");
});

test("Fenster zu: eine Vorlage mit dem Anfang, die ganze Nachricht wartet — ein Tipp holt sie, ein zweiter nicht mehr", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(30) });
  const text = "Die Nacht war kurz, die HRV liegt unter deinem Schnitt. Heute nur locker, 40 Minuten.\n\n**Warum:** zwei harte Tage in Folge.";
  assert.equal(await sendeWhatsAppVonSichAus(a.id, a.to, text), "vorlage");
  const [v] = gesendet();
  assert.equal(v.rumpf.type, "template");
  assert.equal(v.rumpf.template.name, "coach_nachricht");
  assert.equal(v.rumpf.template.language.code, "de");
  const [body, knopf] = v.rumpf.template.components;
  assert.equal(body.parameters[0].text, "Die Nacht war kurz, die HRV liegt unter deinem Schnitt. Heute nur locker, 40 Minuten.");
  const payload = knopf.parameters[0].payload;
  assert.match(payload, /^n:[A-Za-z0-9_-]{6,64}$/);
  const stand = await ladeWhatsAppStand(a.id);
  assert.equal(stand.ausstehend.length, 1);
  assert.equal(stand.ausstehend[0].text, text);

  // Der Tipp auf "Ganze Nachricht".
  neu();
  await handleWhatsAppUpdate(eingang(a.to, { type: "button", button: { payload, text: "Ganze Nachricht" } }));
  assert.deepEqual(
    gesendet().map((m) => m.rumpf.text?.body),
    ["Die Nacht war kurz, die HRV liegt unter deinem Schnitt. Heute nur locker, 40 Minuten.\n\n*Warum:* zwei harte Tage in Folge."],
  );
  const danach = await ladeWhatsAppStand(a.id);
  assert.equal(danach.ausstehend.length, 0, "die Nachricht ist verbraucht");
  assert.ok(danach.letzteEingehende && Date.now() - new Date(danach.letzteEingehende).getTime() < 60_000, "der Tipp hat das Fenster geoeffnet");

  // Ein zweiter Tipp auf denselben Knopf: nichts mehr da, der Weg in die App.
  neu();
  await handleWhatsAppUpdate(eingang(a.to, { type: "button", button: { payload, text: "Ganze Nachricht" } }));
  assert.match(gesendet()[0].rumpf.text.body, /finde ich nicht mehr.*https:\/\/sniixx\.com\/coach/s);
});

test("Meta sagt 131047, obwohl unsere Uhr das Fenster offen sah: weiter mit der Vorlage", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  metaAntwort = (r) => (r?.type === "text" ? metaFehler(131047) : null);
  assert.equal(await sendeWhatsAppVonSichAus(a.id, a.to, "Kurzer Hinweis zu morgen: der Intervalltag verschiebt sich auf Donnerstag."), "vorlage");
  assert.deepEqual(gesendet().map((m) => m.rumpf.type), ["text", "template"]);
});

test("die lange Vorlage fehlt bei Meta (132001): die kurze ohne Vorschau, mit derselben wartenden Nachricht", async () => {
  neu();
  const a = await athlet();
  metaAntwort = (r) => (r?.template?.name === "coach_nachricht" ? metaFehler(132001) : null);
  assert.equal(await sendeWhatsAppVonSichAus(a.id, a.to, "Deine Woche steht: drei Läufe, ein Krafttag. Details im Plan."), "vorlage-kurz");
  const [lang, kurz] = gesendet();
  assert.equal(lang.rumpf.template.name, "coach_nachricht");
  assert.equal(kurz.rumpf.template.name, "coach_nachricht_kurz");
  assert.equal(kurz.rumpf.template.components.length, 1, "nur der Knopf, kein Text-Parameter");
  assert.equal(kurz.rumpf.template.components[0].parameters[0].payload, lang.rumpf.template.components[1].parameters[0].payload);
  assert.equal((await ladeWhatsAppStand(a.id)).ausstehend.length, 1, "genau einmal abgelegt");
});

// ── Die Zustellung an beide Kanaele ─────────────────────────────────────────

test("scheitert WhatsApp, kommt die Telegram-Nachricht trotzdem genau EINMAL (vorher bis zu dreimal)", async () => {
  neu();
  const a = await athlet({ telegramChat: 880011 });
  metaAntwort = (r, u) => (u.endsWith("/messages") ? metaFehler(131000, 500) : null);
  const wege = await zustellwege(a.id);
  assert.equal(wege.telegramChatId, 880011);
  assert.equal(wege.whatsappTo, a.to);
  const r = await zustellen(wege, "Kurzer Gruss vom Coach, heute ist Ruhetag.", "Test");
  assert.equal(telegram.filter((t) => t.methode === "sendMessage").length, 1, "Telegram genau einmal");
  assert.equal(r.ok, true, "angekommen ist sie — ueber Telegram");
  assert.match(r.fehler ?? "", /^WhatsApp: /);
  assert.equal(gesendet().filter((m) => m.rumpf.type === "template").length, 3, "WhatsApp dreimal versucht");
  assert.equal((await ladeWhatsAppStand(a.id)).ausstehend.length, 1, "drei Versuche, EINE wartende Nachricht");
});

test("eine feste Meldung erreicht einen Athleten, der nur WhatsApp hat — nicht mehr nur per Mail", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(3) });
  const r = await meldeAthleten(a.id, { kind: "test-wa-meldung", dedupKey: "eins", text: "Deine Garmin-Verbindung ist seit zwei Tagen tot." });
  assert.equal(r.status, "gesendet");
  assert.equal(r.kanal, "whatsapp");
  assert.equal(gesendet()[0].rumpf.text.body, "Deine Garmin-Verbindung ist seit zwei Tagen tot.");
  const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, a.id));
  assert.equal(chat.length, 1, "und steht im Chat");
});

// ── Der Eingang ─────────────────────────────────────────────────────────────

test("Verknuepfen: der Code aus dem Coach-Chat, das Fenster ist danach offen, der Coach bittet ums Speichern", async () => {
  neu();
  const a = await athlet({ whatsapp: false });
  const code = `WA${randomUUID().slice(0, 6).toUpperCase()}`;
  await db.insert(linkCodes).values({ userId: a.id, channel: "whatsapp", code, expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  const von = "41790009999";
  await handleWhatsAppUpdate(eingang(von, { type: "text", text: { body: `LINK ${code}` } }));
  const [c] = await db.select().from(connections).where(and(eq(connections.userId, a.id), eq(connections.provider, "whatsapp")));
  assert.equal(c?.externalId, von);
  assert.ok((await ladeWhatsAppStand(a.id)).letzteEingehende, "Fenster offen");
  const antwort = gesendet()[0].rumpf.text.body;
  assert.match(antwort, /dein Coach/);
  assert.match(antwort, /Speichere diese Nummer als Kontakt/);
  assert.match(antwort, /«Ganze Nachricht»/);
});

test("Meta wiederholt den Webhook: dieselbe Nachricht wird nur einmal beantwortet", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  const eins = eingang(a.to, { type: "text", text: { body: "/woche" } });
  await handleWhatsAppUpdate(eins);
  const nachEinem = gesendet().length;
  assert.ok(nachEinem >= 1, "eine Antwort");
  await handleWhatsAppUpdate(eins);
  assert.equal(gesendet().length, nachEinem, "die Wiederholung blieb still");
  // Und die Schreib-Anzeige lief (gelesen + "schreibt …").
  assert.ok(meta.some((m) => m.rumpf?.status === "read" && m.rumpf?.typing_indicator?.type === "text"));
});

test("fremde Nummer: der Weg zum Verknuepfen — ein Sticker bekommt keine Antwort", async () => {
  neu();
  await handleWhatsAppUpdate(eingang("41790008888", { type: "text", text: { body: "Hallo?" } }));
  assert.match(gesendet()[0].rumpf.text.body, /noch nicht mit einem Konto verknüpft/);
  neu();
  await handleWhatsAppUpdate(eingang("41790008888", { type: "sticker", sticker: { id: "s1", mime_type: "image/webp" } }));
  assert.equal(gesendet().length, 0);
});

test("Einrichtung noch offen: nur der Weg in die App, kein Coach-Gespraech", async () => {
  neu();
  const a = await athlet({ eingerichtet: false });
  await handleWhatsAppUpdate(eingang(a.to, { type: "text", text: { body: "Was steht heute an?" } }));
  const [n] = gesendet();
  assert.match(n.rumpf.text.body, /richte dich kurz in der App ein/);
  assert.match(n.rumpf.text.body, /https:\/\/sniixx\.com\/einrichten/);
  assert.equal((await db.select().from(coachMessages).where(eq(coachMessages.userId, a.id))).length, 0, "kein Verlauf, kein Modell");
});

test("die Skala nach dem Training: ein Tipp speichert das Empfinden — nur fuer eine EIGENE Einheit", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  const [e] = await db
    .insert(activities)
    .values({ userId: a.id, source: "Garmin", type: "Lauf", title: "Testlauf", date: new Date().toISOString().slice(0, 10), distanceKm: 8, durationMin: 45 })
    .returning({ id: activities.id });
  await handleWhatsAppUpdate(eingang(a.to, { type: "interactive", interactive: { type: "list_reply", list_reply: { id: `r:${e.id}:7`, title: "7" } } }));
  const [nach] = await db.select({ rpe: activities.rpe }).from(activities).where(eq(activities.id, e.id));
  assert.equal(nach.rpe, 7);
  assert.match(gesendet()[0].rumpf.text.body, /^✓ Anstrengung 7\/10/);

  // Eine fremde Einheit: nichts geaendert.
  neu();
  const b = await athlet();
  const [fremd] = await db
    .insert(activities)
    .values({ userId: b.id, source: "Garmin", type: "Lauf", title: "Fremd", date: new Date().toISOString().slice(0, 10), distanceKm: 5, durationMin: 30 })
    .returning({ id: activities.id });
  await handleWhatsAppUpdate(eingang(a.to, { type: "interactive", interactive: { type: "list_reply", list_reply: { id: `r:${fremd.id}:9`, title: "9" } } }));
  const [unberuehrt] = await db.select({ rpe: activities.rpe }).from(activities).where(eq(activities.id, fremd.id));
  assert.equal(unberuehrt.rpe, null);
  assert.equal(gesendet()[0].rumpf.text.body, "Diese Einheit gibt es nicht mehr.");
});

test("passt die Zahl nicht zum Puls, fragt EINE Nachricht mit derselben Skala nach, der zweite Tipp bestaetigt (R-130)", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  await db.update(athleteProfiles).set({ performanceSettings: { lthrRun: 180 } }).where(eq(athleteProfiles.userId, a.id));
  const [e] = await db
    .insert(activities)
    .values({ userId: a.id, externalId: `t-${randomUUID()}`, source: "Garmin", type: "Lauf", title: "Lauf", date: "2026-09-26", durationMin: 45, distanceKm: 8, avgHr: 140 })
    .returning({ id: activities.id });
  const tippe = (liste) =>
    handleWhatsAppUpdate(eingang(a.to, { type: "interactive", context: { id: liste }, interactive: { type: "list_reply", list_reply: { id: `r:${e.id}:10`, title: "10" } } }));
  const quelle = async () => (await db.select({ rpe: activities.rpe, q: activities.rpeSource }).from(activities).where(eq(activities.id, e.id)))[0];

  await tippe("wamid.skala");
  assert.deepEqual(await quelle(), { rpe: 10, q: "knopf" });
  // Die Skala ist auf WhatsApp immer eine eigene Liste unter dem Text.
  const [frage, skala, ...mehr] = gesendet();
  assert.match(frage.rumpf.text.body, /Stimmt die Zahl\?/);
  assert.equal(skala.rumpf.interactive.type, "list");
  assert.equal(mehr.length, 0, "eine Frage, nicht mehr");
  // Derselbe Tipp auf derselben Liste zaehlt nicht als Antwort auf die Frage.
  await tippe("wamid.skala");
  assert.equal((await quelle()).q, "knopf");
  // Auf der Liste der Rueckfrage schon.
  neu();
  await tippe("wamid.rueckfrage");
  assert.deepEqual(await quelle(), { rpe: 10, q: "bestaetigt" });
  assert.equal(gesendet().length, 1);
  assert.doesNotMatch(JSON.stringify(gesendet()[0].rumpf), /Stimmt die Zahl/);
});

test("die Morgen-Karte: Schritt fuer Schritt als Liste, ein doppelter Tipp zaehlt einmal, am Ende der Haken", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  const heute = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
  const tipp = (id) => eingang(a.to, { type: "interactive", interactive: { type: "list_reply", list_reply: { id, title: id.slice(-1) } } });
  await handleWhatsAppUpdate(tipp(`m:${heute}:2`));
  const [schritt2] = gesendet();
  assert.equal(schritt2.rumpf.interactive.type, "list");
  assert.match(schritt2.rumpf.interactive.body.text, /\(2\/4\)/);
  assert.equal(schritt2.rumpf.interactive.action.sections[0].rows[0].id, `m:${heute}:21`);
  // Derselbe Tipp noch einmal (die Liste bleibt tippbar): still.
  neu();
  await handleWhatsAppUpdate(tipp(`m:${heute}:2`));
  assert.equal(gesendet().length, 0);
  neu();
  await handleWhatsAppUpdate(tipp(`m:${heute}:213`));
  await handleWhatsAppUpdate(tipp(`m:${heute}:2134`));
  const letzte = gesendet().at(-1);
  assert.match(letzte.rumpf.text.body, /^✓ Notiert/);
  // Ein Morgen von letzter Woche ist vorbei.
  neu();
  await handleWhatsAppUpdate(tipp("m:2026-01-05:3"));
  assert.equal(gesendet()[0].rumpf.text.body, "Dieser Morgen ist vorbei.");
});

test("die Morgen-Karte: passt eine Zahl nicht zum Rest, kommt EINE Rueckfrage als Liste, dann der Haken (R-130)", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  const heute = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
  const tipp = (id) => eingang(a.to, { type: "interactive", interactive: { type: "list_reply", list_reply: { id, title: id.slice(-1) } } });
  for (const ziffern of ["1", "11", "111"]) await handleWhatsAppUpdate(tipp(`m:${heute}:${ziffern}`));
  neu();
  await handleWhatsAppUpdate(tipp(`m:${heute}:1111`));
  const [frage, ...mehr] = gesendet();
  assert.equal(mehr.length, 0);
  assert.equal(frage.rumpf.interactive.type, "list");
  assert.match(frage.rumpf.interactive.body.text, /Stimmt die 1\?/);
  assert.deepEqual(frage.rumpf.interactive.action.sections[0].rows.map((r) => r.id), [1, 2, 3, 4, 5].map((n) => `n:${heute}:3:${n}`));
  neu();
  await handleWhatsAppUpdate(tipp(`n:${heute}:3:1`));
  assert.equal(gesendet()[0].rumpf.text.body, "✓ Notiert: Müdigkeit 1 · Muskelkater 1 · Stress 1 · Motivation 1");
});

test("Antwort-Knopf: eine ueberholte Frage kostet keinen Modellaufruf, zwei Tipps loesen EINE Antwort aus", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  const vorEinerMinute = Math.floor(Date.now() / 1000) - 60;
  await db.insert(coachMessages).values({ userId: a.id, role: "assistant", content: "Eine neuere Nachricht.", createdAt: new Date() });
  const knopf = (i, titel, kontext) =>
    eingang(a.to, {
      type: "interactive",
      context: { id: kontext },
      interactive: { type: "button_reply", button_reply: { id: `a:${i}~${vorEinerMinute}`, title: titel } },
    });
  await handleWhatsAppUpdate(knopf(0, "/woche", "wamid.frage.alt"));
  assert.equal(gesendet()[0].rumpf.text.body, "Diese Frage ist schon weiter — schreib mir einfach.");

  // Juengste Frage: zwei Tipps gleichzeitig auf dieselbe Nachricht — eine Antwort.
  neu();
  const b = await athlet({ letzteEingehende: stundenHer(1) });
  const jetzt = Math.floor(Date.now() / 1000) - 5;
  const kontext = `wamid.frage.${randomUUID()}`;
  updateIds.push(kontext);
  const tipp = (i, titel) =>
    eingang(b.to, { type: "interactive", context: { id: kontext }, interactive: { type: "button_reply", button_reply: { id: `a:${i}~${jetzt}`, title: titel } } });
  await Promise.all([handleWhatsAppUpdate(tipp(0, "/woche")), handleWhatsAppUpdate(tipp(1, "/heute"))]);
  const vomAthleten = await db.select().from(coachMessages).where(and(eq(coachMessages.userId, b.id), eq(coachMessages.role, "user")));
  assert.equal(vomAthleten.length, 1, JSON.stringify(vomAthleten.map((m) => m.content)));
  assert.ok(["/woche", "/heute"].includes(vomAthleten[0].content));
});

test("Video und Unbekanntes: eine ehrliche Antwort statt Schweigen", async () => {
  neu();
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  await handleWhatsAppUpdate(eingang(a.to, { type: "video", video: { id: "v1", mime_type: "video/mp4" } }));
  await handleWhatsAppUpdate(eingang(a.to, { type: "location", location: { latitude: 47.3, longitude: 8.5 } }));
  const texte = gesendet().map((m) => m.rumpf.text.body);
  assert.match(texte[0], /Videos kann ich nicht ansehen/);
  assert.match(texte[1], /Das kann ich nicht lesen/);
});

// ── Kosten und Absagen aus Metas Status ─────────────────────────────────────

test("Kosten: eine bezahlte Vorlage wird genau einmal verbucht, nach Metas Kategorie; freie Antworten nicht", async () => {
  neu();
  const a = await athlet();
  globalThis.__festbetraege = [];
  const status = (id, pricing, status = "sent") => ({
    entry: [{ changes: [{ value: { statuses: [{ id, status, recipient_id: a.to, timestamp: "1", pricing }] } }] }],
  });
  const id = `wamid.kosten.${randomUUID()}`;
  updateIds.push(id);
  await handleWhatsAppUpdate(status(id, { billable: true, pricing_model: "PMP", category: "utility", type: "regular" }));
  await handleWhatsAppUpdate(status(id, { billable: true, pricing_model: "PMP", category: "utility", type: "regular" }, "delivered"));
  await handleWhatsAppUpdate(status(`wamid.frei.${randomUUID()}`, { billable: false, pricing_model: "PMP", category: "service", type: "free_customer_service" }));
  assert.deepEqual(globalThis.__festbetraege, [
    { userId: a.id, model: "whatsapp:utility", label: "whatsapp_vorlage", costUsd: WHATSAPP_PREIS_USD.utility, provider: "meta" },
  ]);
  const idM = `wamid.kosten.${randomUUID()}`;
  updateIds.push(idM);
  await handleWhatsAppUpdate(status(idM, { billable: true, pricing_model: "PMP", category: "marketing", type: "regular" }));
  assert.equal(globalThis.__festbetraege.at(-1).costUsd, WHATSAPP_PREIS_USD.marketing);
});

test("eine Absage von Meta steht danach auf /admin/whatsapp", async () => {
  neu();
  const a = await athlet();
  await handleWhatsAppUpdate({
    entry: [
      {
        changes: [
          {
            value: {
              statuses: [
                {
                  id: "wamid.x",
                  status: "failed",
                  recipient_id: a.to,
                  errors: [{ code: 131042, title: "Business eligibility payment issue", error_data: { details: "Kein Zahlungsmittel" } }],
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const stand = await ladeWhatsAppStand(a.id);
  assert.equal(stand.letzterFehler?.code, 131042);
  assert.equal(stand.letzterFehler?.titel, "Kein Zahlungsmittel");
});

test("bezahlt ist, was Meta so meldet: billable, sonst type=regular", async () => {
  const { istBezahlt } = await import("../lib/whatsappKosten.ts");
  assert.equal(istBezahlt({ billable: true, category: "utility" }), true);
  assert.equal(istBezahlt({ billable: false, type: "regular" }), false, "billable geht vor");
  assert.equal(istBezahlt({ type: "regular", category: "marketing" }), true, "ohne billable zaehlt type");
  assert.equal(istBezahlt({ type: "free_customer_service" }), false);
  assert.equal(istBezahlt(undefined), false);
});

// Bewertungen (18.10.2026): ein Tipp auf die Liste unter der Bewertungsfrage
// gilt, solange die Bewertung offen ist — auch wenn seither die Rueckmeldung
// zum Training kam (lib/bewertungAntwort.ts bewertungsKnopf). Vorher lehnte
// WhatsApp ihn als ueberholt ab.
test("Bewertung: der Tipp unter der Frage zaehlt, auch wenn seither die Rueckmeldung zum Training kam", async () => {
  neu();
  const { bewertungen } = await import("../db/schema.ts");
  const { frageText } = await import("../lib/bewertung.ts");
  const a = await athlet({ letzteEingehende: stundenHer(1) });
  const vor = new Date(Date.now() - 10 * 60_000);
  await db.insert(bewertungen).values({ userId: a.id, anfrageKanal: "whatsapp", angefragtAm: vor });
  await db.insert(coachMessages).values({ userId: a.id, role: "assistant", content: frageText(20), createdAt: vor });
  await db.insert(coachMessages).values({ userId: a.id, role: "assistant", content: "Sauber gelaufen! Wie hat es sich angefühlt?" });
  const sek = Math.floor(vor.getTime() / 1000);
  await handleWhatsAppUpdate(eingang(a.to, { type: "interactive", interactive: { type: "list_reply", list_reply: { id: `a:4~${sek}`, title: "5" } } }));
  const [z] = await db.select().from(bewertungen).where(eq(bewertungen.userId, a.id));
  assert.equal(z.wert, 5, "der Tipp wurde nicht als Bewertung genommen");
  const texte = gesendet().map((n) => JSON.stringify(n.rumpf));
  assert.ok(!texte.some((t) => t.includes("schon weiter")), "als ueberholt abgelehnt");
  assert.ok(texte.some((t) => t.includes("Danke für deine 5")), "keine Frage nach dem Satz");
});

// Fenster zu (18.10.2026, die erste Bewertungsfrage ueber WhatsApp): die Frage
// geht als Vorlage hinaus, die ganze Nachricht wartet. Holt die Athletin sie
// erst nach der Rueckmeldung zum Training ab, traegt die Liste trotzdem die
// Sendezeit der Frage (lib/whatsapp.ts holeWartendeNachricht) — mit der Zeit
// des Abholens fiele ihre „4“ an die Frage der Rueckmeldung.
test("Bewertung als Vorlage: nach der Rueckmeldung zum Training abgeholt, zaehlt der Tipp trotzdem als Bewertung", async () => {
  neu();
  const { bewertungen } = await import("../db/schema.ts");
  const { frageText } = await import("../lib/bewertung.ts");
  const a = await athlet({ letzteEingehende: stundenHer(30) });
  const frageUm = new Date(Date.now() - 3 * 3_600_000);
  // Wie lib/bewertungFrage.ts: erst die Zeile und der Verlauf, dann der Versand.
  await db.insert(bewertungen).values({ userId: a.id, anfrageKanal: "whatsapp", angefragtAm: frageUm });
  await db.insert(coachMessages).values({ userId: a.id, role: "assistant", content: frageText(7), createdAt: frageUm });
  assert.equal(await sendeWhatsAppVonSichAus(a.id, a.to, frageText(7), { jetzt: new Date(frageUm.getTime() + 2_000) }), "vorlage");
  const payload = gesendet()[0].rumpf.template.components[1].parameters[0].payload;
  await db.insert(coachMessages).values({ userId: a.id, role: "assistant", content: "Sauber gelaufen! Wie hat es sich angefühlt?", createdAt: new Date(Date.now() - 3_600_000) });

  neu();
  await handleWhatsAppUpdate(eingang(a.to, { type: "button", button: { payload, text: "Ganze Nachricht" } }));
  const liste = gesendet().find((m) => m.rumpf.type === "interactive");
  assert.ok(liste, "keine Liste — die Knoepfe 1–5 fehlen");
  const zeilen = liste.rumpf.interactive.action.sections.flatMap((s) => s.rows);
  assert.deepEqual(zeilen.map((r) => r.title), ["1", "2", "3", "4", "5"]);

  neu();
  const vier = zeilen.find((r) => r.title === "4");
  await handleWhatsAppUpdate(eingang(a.to, { type: "interactive", interactive: { type: "list_reply", list_reply: { id: vier.id, title: "4" } } }));
  const [z] = await db.select().from(bewertungen).where(eq(bewertungen.userId, a.id));
  assert.equal(z.wert, 4, "der Tipp fiel an die Rueckmeldung zum Training");
  assert.ok(gesendet().some((n) => JSON.stringify(n.rumpf).includes("Danke für deine 4")), "keine Frage nach dem Satz");
});
