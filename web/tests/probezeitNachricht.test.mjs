// Die Vorwarnung und der Schluss der Probezeit auch im Messenger
// (lib/probezeitNachricht.ts, 27.11.2026, Fynn: „das mail bei 7 oder 5 tagen
// soll auch per telegram bzw whatsapp kommen. nachdem es abgelaufen ist soll
// auch eine telegram nachricht kommen mit dem link um das abo zu verlängern“).
//
// Drei Teile: die Texte rein, ihre Fassung fuer Telegram, WhatsApp und den
// Web-Chat, und der Durchgang (lib/probezeitMail.ts pruefeProbezeitMails)
// gegen die lokale Datenbank mit abgefangenem Netz: Mail UND Nachricht, je
// einmal, und ein Fehlschlag des einen Wegs laesst den anderen in Ruhe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.COACH_PROBEZEIT_AKTIV = "1";
process.env.APP_URL = "https://sniixx.com";
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const lokal = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { probezeitNachrichtText, ABO_VERWEIS, PROBEZEIT_NACHRICHT_ART } = await import("../lib/probezeitNachricht.ts");
const { SYNC_NACHLAUF_TAGE } = await import("../lib/probezeit.ts");
const { PREISE } = await import("../lib/abo.ts");
const { datumLang } = await import("../lib/freischaltung.ts");
const { shiftIsoDate } = await import("../lib/time.ts");
const { telegramFassung } = await import("../lib/telegramTasten.ts");
const { whatsappFassung } = await import("../lib/whatsappFassung.ts");
const { leseMarker, ohneCodeMarker } = await import("../lib/chatMarker.ts");

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
/** Quelltext ohne Kommentarzeilen. */
const ohne = (rel) =>
  lies(rel)
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

const WARNUNG = { art: "warnung", letzterTag: "2026-12-06", verbleibend: 3, quelle: "probezeit" };
const ENDE = { art: "ende", letzterTag: "2026-12-06", verbleibend: 0, quelle: "probezeit", tage: 14 };

// ── Die Texte ───────────────────────────────────────────────────────────────

test("Vorwarnung: Datum, Restzeit, was danach passiert, Preise aus PREISE, nichts wird abgebucht, der Knopf", () => {
  const t = probezeitNachrichtText(WARNUNG);
  assert.ok(t.startsWith("Deine Probezeit läuft noch bis **Sonntag, 6. Dezember 2026**, also noch 3 Tage."), t);
  assert.match(t, /Danach pausiere ich, bis ein Abo läuft\./);
  assert.ok(t.includes(`noch ${SYNC_NACHLAUF_TAGE} Tage weiter ausgelesen`));
  assert.ok(t.includes(`${PREISE.monat.chf} CHF im Monat oder ${PREISE.jahr.chf} CHF im Jahr`), "die Preise kommen aus PREISE");
  assert.match(t, /zählen die restlichen Tage trotzdem/);
  assert.match(t, /abgebucht wird nichts/);
  assert.ok(t.endsWith(`\n\n${ABO_VERWEIS}`), "der Knopf steht am Ende");
  assert.equal(ABO_VERWEIS, "[[link: Abo abschliessen | /abo]]");
});

test("Vorwarnung: morgen und heute sind keine Zahl", () => {
  assert.ok(probezeitNachrichtText({ ...WARNUNG, verbleibend: 1 }).startsWith("Deine Probezeit endet morgen, am **Sonntag, 6. Dezember 2026**."));
  assert.ok(probezeitNachrichtText({ ...WARNUNG, verbleibend: 0 }).startsWith("Deine Probezeit endet heute, am **Sonntag, 6. Dezember 2026**."));
});

test("Schluss: seit wann der Coach pausiert, bis wann gesynct wird, wie es weitergeht — mit dem Knopf", () => {
  const t = probezeitNachrichtText(ENDE);
  // Seit dem Tag NACH dem letzten freien Tag — als Datum, nicht „seit heute“:
  // der Durchgang darf bis drei Tage danach senden.
  assert.ok(t.startsWith("Deine 14 Tage Probezeit sind vorbei. Seit **Montag, 7. Dezember 2026** pausiere ich."), t);
  const syncBis = datumLang(shiftIsoDate("2026-12-06", SYNC_NACHLAUF_TAGE)).replace(/^[^,]+,\s*/, "");
  assert.ok(t.includes(`noch bis zum ${syncBis} ausgelesen`), t);
  assert.match(t, /Mit einem Abo geht es genau da weiter, wo wir aufgehört haben/);
  assert.ok(t.includes(`${PREISE.monat.chf} CHF im Monat oder ${PREISE.jahr.chf} CHF im Jahr`));
  assert.ok(t.endsWith(`\n\n${ABO_VERWEIS}`));
  assert.ok(probezeitNachrichtText({ ...ENDE, tage: undefined }).startsWith("Deine Probezeit ist vorbei."), "ohne Laenge keine Zahl statt einer falschen");
});

test("eine Freischaltung heisst nie Probezeit — und verspricht keine angerechneten Tage", () => {
  for (const f of [{ ...WARNUNG, quelle: "freischaltung" }, { ...ENDE, quelle: "freischaltung", tage: undefined }]) {
    const t = probezeitNachrichtText(f);
    assert.ok(t.startsWith("Dein freier Zugang"), t);
    assert.doesNotMatch(t, /Probezeit|restlichen Tage/);
  }
});

test("keine Zahl im Quelltext, kein ß, kein Verweis auf die internen Grundlagen", () => {
  const q = ohne("lib/probezeitNachricht.ts");
  assert.doesNotMatch(q, /\d+\s*CHF/, "ein Preis steht woertlich im Text");
  for (const f of [WARNUNG, ENDE, { ...WARNUNG, quelle: "freischaltung" }]) {
    const t = probezeitNachrichtText(f);
    assert.doesNotMatch(t, /ß/);
    assert.doesNotMatch(t, /TRAININGSWISSENSCHAFT|Regel \d/);
  }
});

// ── Die Fassungen ───────────────────────────────────────────────────────────

test("Telegram: der Verweis wird ein Knopf auf die Abo-Seite, im Text steht kein Marker", () => {
  for (const f of [WARNUNG, ENDE]) {
    const t = telegramFassung(probezeitNachrichtText(f), "https://sniixx.com");
    assert.deepEqual(t.tastatur, { inline_keyboard: [[{ text: "Abo abschliessen", url: "https://sniixx.com/abo" }]] });
    assert.doesNotMatch(t.text, /\[\[|\]\]/);
  }
});

test("WhatsApp: der Weg zum Abo steht als Adresse im Text", () => {
  for (const f of [WARNUNG, ENDE]) {
    const w = whatsappFassung(probezeitNachrichtText(f), "https://sniixx.com");
    const text = w.stuecke.join("\n");
    assert.ok(text.includes("Abo abschliessen: https://sniixx.com/abo"), text);
    assert.doesNotMatch(text, /\[\[|\]\]/);
  }
});

test("Web-Chat: ein Verweis auf /abo — und das Modell sieht ihn nicht", () => {
  const roh = probezeitNachrichtText(WARNUNG);
  assert.deepEqual(leseMarker(roh).verweise, [{ text: "Abo abschliessen", pfad: "/abo" }]);
  assert.doesNotMatch(ohneCodeMarker(roh), /\[\[link/);
});

// ── Die Verdrahtung ─────────────────────────────────────────────────────────

test("der Durchgang schickt zu jeder faelligen Mail die Nachricht — mit der Regel der Mail", () => {
  const mail = ohne("lib/probezeitMail.ts");
  assert.match(mail, /const faellig = faelligeProbezeitMail\(\{ lage, freiBis: k\.freiBis, timezone: k\.timezone, heute, stunde: hour \}\);\s*\n\s*if \(!faellig\) continue;/);
  assert.match(mail, /await sendeProbezeitNachricht\(k\.userId, faellig\)/);
  // Ausserhalb des try der Mail: scheitert die Mail, kommt die Nachricht trotzdem.
  // Seit dem 01.12.2026 in zufaelliger Reihenfolge mit Grenze je Takt (lib/taktGrenze.ts).
  const block = mail.slice(mail.indexOf("for (const k of (takt.mische ?? gemischt)(kandidaten))"));
  assert.ok(block.length < mail.length, "die Schleife ueber die Kandidaten fehlt");
  assert.ok(block.indexOf("sendeProbezeitNachricht(") > block.indexOf("} catch (err) {"), "die Nachricht haengt im try der Mail");
});

test("ueber meldeAthleten, ohne Mail-Rueckfall, ohne darfProaktiv, ohne Modell", () => {
  const q = ohne("lib/probezeitNachricht.ts");
  assert.match(q, /await import\("\.\/athletenMeldung"\)/, "athletenMeldung zieht Telegram — nur dynamisch");
  // `import type` verschwindet beim Uebersetzen, ein Wert-Import nicht.
  assert.doesNotMatch(q, /^import (?!type )[^\n]*from "\.\/athletenMeldung"/m, "statisch importiert");
  assert.doesNotMatch(q, /\bmail:/, "die Mail geht schon — kein zweiter Mail-Weg");
  assert.doesNotMatch(q, /darfProaktiv/);
  assert.doesNotMatch(q, /from "\.\/(llm|chatbot|coach|proaktivRunde)/);
  assert.deepEqual(PROBEZEIT_NACHRICHT_ART, { warnung: "probezeit-warnung-nachricht", ende: "probezeit-ende-nachricht" });
});

// ── Der Durchgang, gegen die lokale Datenbank ───────────────────────────────
//
// Die Konten liegen im Jahr 2031, und der Durchgang laeuft dort (`jetzt`). Ein
// Durchgang, den eine andere Testdatei gleichzeitig mit der echten Uhr
// startet (tests/probezeitMail.test.mjs), sieht sie als Tag 1 und reserviert
// ihnen nichts weg.

const JETZT = new Date("2031-03-11T10:00:00Z"); // 11 Uhr in Zuerich

test("Durchgang: Mail UND Telegram, je einmal — ohne Messenger Mail und Chat, und ein Fehlschlag trifft nur seinen Weg", { skip: !lokal && "nur gegen eine lokale Datenbank" }, async () => {
  process.env.RESEND_API_KEY = "re_test_nachricht";
  process.env.MAIL_ABSENDER = "Sniixx Test <test@sniixx.example>";
  process.env.TELEGRAM_BOT_TOKEN = "123:test";

  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, connections, coachMessages, sentNotifications } = await import("../db/schema.ts");
  const { and, eq, inArray } = await import("drizzle-orm");
  const { pruefeProbezeitMails } = await import("../lib/probezeitMail.ts");
  // Der Versandweg laedt sonst erst mitten im Durchgang (435 Dateien) und braucht auf einem
  // ausgelasteten Rechner dessen ganze Frist auf (TAKT_FRIST_MS): dann kam nur ein Konto dran.
  await import("../lib/athletenMeldung.ts");

  const netz = { telegram: [], resend: [] };
  const kaputt = new Set();
  const echtesFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    const u = String(url);
    if (u.startsWith("https://api.telegram.org/")) {
      const body = JSON.parse(opt.body);
      if (kaputt.has(body.chat_id)) {
        return new Response(JSON.stringify({ ok: false, description: "kaputt" }), { status: 500, headers: { "content-type": "application/json" } });
      }
      netz.telegram.push(body);
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.startsWith("https://api.resend.com/")) {
      netz.resend.push(JSON.parse(opt.body));
      return new Response(JSON.stringify({ id: "t" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return echtesFetch(url, opt);
  };

  const chatA = 700000000 + Math.floor(Math.random() * 99999999);
  const chatC = chatA + 1;
  const A = randomUUID(); // Telegram, Tag 11 von 14: Vorwarnung
  const B = randomUUID(); // ohne Messenger, erster Tag nach dem Ende: Schluss
  const C = randomUUID(); // Telegram, das zuerst scheitert, Tag 11: Vorwarnung
  const ids = [A, B, C];
  const setup = (iso) => new Date(`${iso}T08:00:00Z`);
  try {
    for (const [id, name, start] of [
      [A, "Anna Abo", "2031-03-01"],
      [B, "Ben Bald", "2031-02-25"],
      [C, "Cleo Chat", "2031-03-01"],
    ]) {
      await db.insert(users).values({ id, email: `nachricht-${id}@test.invalid`, name });
      await db.insert(athleteProfiles).values({
        userId: id,
        sport: "laufsport",
        level: "amateur",
        timezone: "Europe/Zurich",
        coachIntroCompleted: true,
        setupCompletedAt: setup(start),
      });
    }
    await db.insert(connections).values({ userId: A, provider: "telegram", externalId: String(chatA) });
    await db.insert(connections).values({ userId: C, provider: "telegram", externalId: String(chatC) });
    kaputt.add(chatC);

    const r = await pruefeProbezeitMails(process.env, JETZT);
    const anTelegram = (chat) => netz.telegram.filter((b) => b.chat_id === chat);
    const anMail = (id) => netz.resend.filter((m) => m.to[0] === `nachricht-${id}@test.invalid`);
    const chat = async (id) => (await db.select().from(coachMessages).where(eq(coachMessages.userId, id))).map((z) => z.content);

    // A: Mail und Telegram, die Nachricht mit dem Knopf auf /abo, einmal im Chat.
    assert.equal(anMail(A).length, 1, "A bekam keine Vorwarnung per Mail");
    assert.match(anMail(A)[0].subject, /Deine Probezeit endet am 14\.03\.2031/);
    assert.equal(anTelegram(chatA).length, 1, "A bekam die Vorwarnung nicht in Telegram");
    const tg = anTelegram(chatA)[0];
    assert.match(tg.text, /Deine Probezeit läuft noch bis <b>Freitag, 14\. März 2031<\/b>, also noch 3 Tage\./);
    assert.deepEqual(tg.reply_markup, { inline_keyboard: [[{ text: "Abo abschliessen", url: "https://sniixx.com/abo" }]] });
    assert.deepEqual(await chat(A), [probezeitNachrichtText({ art: "warnung", letzterTag: "2031-03-14", verbleibend: 3, quelle: "probezeit" })]);

    // B: ohne Messenger die Schluss-Mail und die Nachricht im Chat, kein Telegram.
    assert.equal(anMail(B).length, 1);
    assert.match(anMail(B)[0].subject, /Deine Probezeit ist zu Ende/);
    const chatB = await chat(B);
    assert.equal(chatB.length, 1);
    assert.match(chatB[0], /^Deine 14 Tage Probezeit sind vorbei\. Seit \*\*Dienstag, 11\. März 2031\*\* pausiere ich\./);
    assert.ok(chatB[0].endsWith(ABO_VERWEIS));

    // C: die Mail ging, Telegram nicht — dessen Reservierung ist wieder frei.
    assert.equal(anMail(C).length, 1, "ein Fehlschlag in Telegram hielt die Mail auf");
    assert.equal(anTelegram(chatC).length, 0);
    const offenC = await db
      .select()
      .from(sentNotifications)
      .where(and(eq(sentNotifications.userId, C), eq(sentNotifications.kind, PROBEZEIT_NACHRICHT_ART.warnung)));
    assert.equal(offenC.length, 0, "nach dem Fehlschlag blieb die Reservierung stehen — der Anlass waere verbrannt");
    assert.deepEqual(await chat(C), [], "ohne Zustellung kein Eintrag im Chat");
    assert.ok(r.fehler >= 1, "der Fehlschlag steht nicht im Bericht");
    assert.ok(r.meldungen.some((m) => m.startsWith(`${C.slice(0, 8)}: Nachricht fehler`)), r.meldungen.join(" | "));

    // Zweiter Lauf, Telegram geht wieder: C bekommt die Nachricht, niemand eine zweite Mail.
    kaputt.clear();
    await pruefeProbezeitMails(process.env, JETZT);
    assert.equal(anTelegram(chatC).length, 1, "C bekam die Vorwarnung im zweiten Lauf nicht");
    assert.equal(anTelegram(chatA).length, 1, "A bekam die Vorwarnung zweimal");
    for (const id of ids) assert.equal(anMail(id).length, 1, "eine Mail ging zweimal raus");
    assert.equal((await chat(A)).length, 1);
    assert.equal((await chat(B)).length, 1);
    assert.equal((await chat(C)).length, 1);

    // Beide Arten bestaetigt, je Konto genau eine Zeile je Weg.
    const zeilen = await db.select().from(sentNotifications).where(inArray(sentNotifications.userId, ids));
    const art = (id) => zeilen.filter((z) => z.userId === id).map((z) => z.kind).sort();
    assert.deepEqual(art(A), ["probezeit-warnung", "probezeit-warnung-nachricht"]);
    assert.deepEqual(art(B), ["probezeit-ende", "probezeit-ende-nachricht"]);
    assert.deepEqual(art(C), ["probezeit-warnung", "probezeit-warnung-nachricht"]);
    assert.ok(zeilen.every((z) => z.confirmedAt), "eine Reservierung wurde nie bestaetigt");

    // Nachts (22 Uhr in Zuerich) geht nichts raus — auch keine Nachricht.
    const vorher = netz.telegram.length + netz.resend.length;
    const D = randomUUID();
    ids.push(D);
    await db.insert(users).values({ id: D, email: `nachricht-${D}@test.invalid`, name: "Dora Dunkel" });
    await db.insert(athleteProfiles).values({ userId: D, sport: "laufsport", level: "amateur", timezone: "Europe/Zurich", coachIntroCompleted: true, setupCompletedAt: setup("2031-03-01") });
    await db.insert(connections).values({ userId: D, provider: "telegram", externalId: String(chatA + 2) });
    await pruefeProbezeitMails(process.env, new Date("2031-03-11T21:30:00Z"));
    assert.equal(netz.telegram.length + netz.resend.length, vorher, "um 22:30 Uhr ging etwas raus");
  } finally {
    globalThis.fetch = echtesFetch;
    delete process.env.RESEND_API_KEY;
    delete process.env.TELEGRAM_BOT_TOKEN;
    await db.delete(users).where(inArray(users.id, ids)).catch(() => {});
  }
});
