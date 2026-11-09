// Freischaltung mit eigenem Enddatum und Nachricht an den Athleten
// (09.11.2026, Fynn: "bau für mich ein dass ich leute für eine custom
// zeitspanne freischalten kann. der user soll dann eine custom nachricht
// bekommen dass sein konto bis zum festgelegten zeitpunkt freigeschalten ist
// und nachher mit einem abo verlängert werden kann").
//
// Die Regeln und der Text (lib/freischaltung.ts) ohne Datenbank, Setzen und
// Zustellen (lib/freischaltungAblauf.ts) gegen die lokale Datenbank mit
// abgefangenem Netz, dazu die Verdrahtung auf /admin aus dem Quelltext.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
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

const F = await import("../lib/freischaltung.ts");
const { freischalten, freischaltungMail, freischaltungRueckmeldung, freischaltungSchluessel } = await import("../lib/freischaltungAblauf.ts");
const { probezeitLage, probezeitCacheLeeren } = await import("../lib/probezeit.ts");
const { shiftIsoDate, todayIsoIn, zonenTeile } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, coachMessages, sentNotifications, connections } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { leseProbezeitAnker } = await import("../lib/repo.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const echtesFetch = globalThis.fetch;
const netz = { telegram: [], resend: [] };
globalThis.fetch = async (url, opt) => {
  const u = String(url);
  if (u.startsWith("https://api.telegram.org/")) {
    netz.telegram.push({ url: u, body: JSON.parse(opt.body) });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://api.resend.com/")) {
    netz.resend.push(JSON.parse(opt.body));
    return new Response(JSON.stringify({ id: "test" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return echtesFetch(url, opt);
};

// ── Die Regeln, ohne Datenbank ─────────────────────────────────────────────

test("das Ende: ein echter Tag nach heute, hoechstens ein Jahr voraus", () => {
  const heute = "2026-11-09";
  assert.deepEqual(F.pruefeFreischaltungBis("2026-12-09", heute), { ok: true, tage: 30 }, "Oscars Fall: bis und mit 9.12. sind 30 Tage");
  assert.deepEqual(F.pruefeFreischaltungBis("2026-11-10", heute), { ok: true, tage: 1 });
  assert.equal(F.pruefeFreischaltungBis("2026-11-09", heute).ok, false, "heute ist kein Zeitraum");
  assert.equal(F.pruefeFreischaltungBis("2026-11-01", heute).ok, false);
  assert.equal(F.pruefeFreischaltungBis(shiftIsoDate(heute, F.FREISCHALTUNG_MAX_TAGE), heute).ok, true);
  const zuWeit = F.pruefeFreischaltungBis(shiftIsoDate(heute, F.FREISCHALTUNG_MAX_TAGE + 1), heute);
  assert.equal(zuWeit.ok, false);
  assert.match(zuWeit.fehler, /dauerhaft/, "wer laenger will, findet den Knopf");
  for (const kaputt of ["", "2026-02-30", "2026-13-01", "9.12.2026", "2026-12-9", "2062-12-09x"]) {
    assert.equal(F.pruefeFreischaltungBis(kaputt, heute).ok, false, `„${kaputt}“ ging als Datum durch`);
  }
  assert.equal(F.vorschlagBis(heute), "2026-12-09");
  assert.equal(F.FREISCHALTUNG_VORSCHLAG_TAGE, 30);
  assert.ok(F.FREISCHALTUNG_SCHNELLWAHL.includes(60), "der alte Knopf „60 Tage“ lebt als Schnellwahl weiter");
});

test("das Datum im Text: von Hand gebaut, gleich wie Intl auf dem Server", () => {
  assert.equal(F.datumLang("2026-12-09"), "Mittwoch, 9. Dezember 2026");
  assert.equal(F.datumLang("2028-02-29"), "Dienstag, 29. Februar 2028");
  // Ueber zwei Jahre Tag fuer Tag gegen Intl: das Formular sucht den Text,
  // den der Server gebaut hat — weicht eine Form ab, tauscht es nichts mehr.
  const intl = new Intl.DateTimeFormat("de-CH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  for (let i = 0; i < 2 * 366; i++) {
    const iso = shiftIsoDate("2026-11-01", i);
    const [j, m, t] = iso.split("-").map(Number);
    assert.equal(F.datumLang(iso), intl.format(Date.UTC(j, m - 1, t)), iso);
  }
});

test("der Vorschlag sagt, bis wann, und dass es danach mit einem Abo weitergeht", () => {
  const t = F.freischaltungNachricht({ name: "Oscar Beispiel", bisIso: "2026-12-09", appHost: "app.sniixx.com", absender: "Fynn Zumstein" });
  assert.match(t, /^Hallo Oscar\n\n/);
  assert.match(t, /bis und mit \*\*Mittwoch, 9\. Dezember 2026\*\* freigeschaltet/);
  assert.match(t, /mit einem Abo verlängern/);
  assert.match(t, /app\.sniixx\.com\/abo/);
  assert.match(t, /\n\n— Fynn von Sniixx$/, "ohne Unterschrift laese es sich wie ein Satz des Coachs");
  assert.ok(t.length <= F.FREISCHALTUNG_NACHRICHT_MAX);
  assert.ok(!/ß/.test(t), "Schweizer Schreibweise");
  assert.ok(!/Begleiter/.test(t));
  assert.ok(!/Probezeit/.test(t), "eine Freischaltung ist keine Probezeit (lib/probezeitMail.ts)");
  const ohneNamen = F.freischaltungNachricht({ name: "", bisIso: "2026-12-09", appHost: "app.sniixx.com", absender: null });
  assert.match(ohneNamen, /^Hallo\n\n/);
  assert.match(ohneNamen, /— Sniixx$/);
  // Erich schaltet frei: seine Unterschrift.
  assert.match(F.freischaltungNachricht({ name: "Oscar", bisIso: "2026-12-09", appHost: "app.sniixx.com", absender: "Erich Kohler" }), /— Erich von Sniixx$/);
});

test("ein anderes Datum gewaehlt: der Text folgt, auch umgeschrieben — sonst bleibt er stehen", () => {
  const vorschlag = F.freischaltungNachricht({ name: "Oscar", bisIso: "2026-12-09", appHost: "app.sniixx.com", absender: "Fynn" });
  const neu = F.tauscheDatum(vorschlag, "2026-12-09", "2027-01-08");
  assert.equal(neu.getauscht, true);
  assert.match(neu.text, /Freitag, 8\. Januar 2027/);
  assert.ok(!neu.text.includes("Mittwoch, 9. Dezember 2026"));
  assert.equal(F.nenntDatum(neu.text, "2027-01-08"), true);

  const umgeschrieben = "Hoi Oscar, du bist dabei bis Mittwoch, 9. Dezember 2026. Viel Spass!";
  assert.equal(F.tauscheDatum(umgeschrieben, "2026-12-09", "2026-12-23").text, "Hoi Oscar, du bist dabei bis Mittwoch, 23. Dezember 2026. Viel Spass!");

  const ohneDatum = "Hoi Oscar, du bist dabei bis Weihnachten.";
  assert.deepEqual(F.tauscheDatum(ohneDatum, "2026-12-09", "2026-12-23"), { text: ohneDatum, getauscht: false });
  assert.equal(F.nenntDatum(ohneDatum, "2026-12-23"), false);
  // Ein halb getipptes Datum tauscht nichts aus.
  assert.deepEqual(F.tauscheDatum(vorschlag, "2026-12-09", "2026-12-"), { text: vorschlag, getauscht: false });
});

test("die Mail fuer ein Konto ohne Messenger: derselbe Text, Absatz fuer Absatz, und der Weg zum Abo", () => {
  const text = "Hallo Oscar\n\nDein Konto ist bis und mit **Mittwoch, 9. Dezember 2026** freigeschaltet.\n\n<script>x</script> — Fynn";
  const m = freischaltungMail({ bisIso: "2026-12-09", text });
  assert.equal(m.betreff, "Dein Konto ist bis 09.12.2026 freigeschaltet");
  assert.match(m.text, /^Freigeschaltet bis 09\.12\.2026\n/);
  assert.match(m.text, /Hallo Oscar\n\nDein Konto ist bis und mit Mittwoch, 9\. Dezember 2026 freigeschaltet\./, "Fett wird in der Textfassung zu normalem Text");
  assert.match(m.text, /Zur Abo-Seite:\nhttps:\/\/sniixx\.com\/abo/);
  assert.match(m.html, /<strong[^>]*>Mittwoch, 9\. Dezember 2026<\/strong>/);
  assert.ok(!m.html.includes("<script>"), "der Text des Betreibers wird escapt");
  assert.match(m.html, /&lt;script&gt;/);
});

// ── Setzen und Zustellen, gegen die lokale Datenbank ───────────────────────

const ZUERICH = "Europe/Zurich";
const vorTagen = (n) => new Date(Date.now() - n * 86_400_000);

async function konto({ setupVorTagen = 60, timezone = ZUERICH, name = "Oscar Probe", extra = {} } = {}) {
  const id = randomUUID();
  // Vor dem Stichtag registriert: 30 Tage Probezeit, ein Anker vor 60 Tagen ist laengst abgelaufen.
  await db.insert(users).values({ id, email: `freischaltung-${id}@test.invalid`, name, createdAt: new Date("2026-08-01T08:00:00Z") });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone,
    setupCompletedAt: setupVorTagen == null ? null : vorTagen(setupVorTagen),
    ...extra,
  });
  return id;
}
const chat = (id) => db.select().from(coachMessages).where(eq(coachMessages.userId, id));
const meldungen = (id) => db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, F.FREISCHALTUNG_ART)));
const profil = async (id) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0];

function setzeUmgebung(werte) {
  for (const [k, v] of Object.entries(werte)) {
    if (v == null) delete process.env[k];
    else process.env[k] = v;
  }
  probezeitCacheLeeren();
}
function mitUmgebung(werte, fn) {
  const vorher = Object.fromEntries(Object.keys(werte).map((k) => [k, process.env[k]]));
  setzeUmgebung(werte);
  return fn().finally(() => setzeUmgebung(vorher));
}
const OHNE_KANAL = { TELEGRAM_BOT_TOKEN: null, RESEND_API_KEY: null, WHATSAPP_TOKEN: null, COACH_PROBEZEIT_AKTIV: "1" };

test("Oscars Fall: Probezeit laengst vorbei, 30 Tage frei, Nachricht im Chat, Plan angestossen", async () => {
  const id = await konto();
  try {
    await mitUmgebung(OHNE_KANAL, async () => {
      const heute = todayIsoIn(ZUERICH);
      const bisIso = shiftIsoDate(heute, 30);
      const vorher = probezeitLage(await leseProbezeitAnker(id));
      assert.equal(vorher.status, "abgelaufen", "Ausgangslage: der Coach pausiert");

      const text = F.freischaltungNachricht({ name: "Oscar Probe", bisIso, appHost: "app.sniixx.com", absender: "Fynn Zumstein" });
      const angestossen = [];
      const r = await freischalten({ userId: id, bisIso, nachricht: text }, { planAnstossen: (uid) => angestossen.push(uid) });
      assert.equal(r.ok, true, r.fehler);
      assert.equal(r.tage, 30);
      assert.equal(r.planAngestossen, true);
      assert.deepEqual(angestossen, [id], "genau ein Anstoss, fuer dieses Konto");
      assert.equal(r.meldung.status, "nur-chat", "ohne Messenger und ohne Mailversand bleibt der Chat");

      // Gespeichert: 12 Uhr Ortszeit des letzten Tages, befristet.
      const p = await profil(id);
      assert.equal(p.probezeitFreiDauerhaft, false);
      const ort = zonenTeile(p.probezeitFreiBis, ZUERICH);
      assert.equal(ort.iso, bisIso);
      assert.equal(ort.hour, 12);

      // Die Lage, wie Chat, Plan, Sync und /admin sie lesen.
      const nachher = probezeitLage(await leseProbezeitAnker(id));
      assert.equal(nachher.status, "freigeschaltet");
      assert.equal(nachher.bis, bisIso);
      assert.equal(nachher.verbleibend, 30);

      const zeilen = await chat(id);
      assert.equal(zeilen.length, 1);
      assert.equal(zeilen[0].role, "assistant");
      assert.equal(zeilen[0].content, text);
      const [n] = await meldungen(id);
      assert.equal(n.dedupKey, freischaltungSchluessel(bisIso, text));
      assert.ok(n.confirmedAt, "bestaetigt, nicht nur reserviert");

      const satz = freischaltungRueckmeldung(r);
      assert.match(satz, /^Oscar ist bis und mit .+ freigeschaltet \(noch 30 Tage\)\./);
      assert.match(satz, /nur im Chat/);
      assert.match(satz, /Der Plan wird neu erstellt\./);
      assert.ok(!/NICHT/.test(satz), "nichts gescheitert, also nicht rot");
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("einmal je Ende und Wortlaut: Doppelklick schickt nichts doppelt, ein neuer Text schon", async () => {
  const id = await konto();
  try {
    await mitUmgebung(OHNE_KANAL, async () => {
      const bisIso = shiftIsoDate(todayIsoIn(ZUERICH), 14);
      const eins = await freischalten({ userId: id, bisIso, nachricht: "Hallo Oscar, frei bis Weihnachten." });
      assert.equal(eins.meldung.status, "nur-chat");
      const nochmal = await freischalten({ userId: id, bisIso, nachricht: "Hallo Oscar, frei bis Weihnachten." });
      assert.equal(nochmal.ok, true);
      assert.equal(nochmal.meldung.status, "schon-gesendet");
      assert.match(freischaltungRueckmeldung(nochmal), /nicht noch einmal geschickt/);
      assert.equal((await chat(id)).length, 1, "dieselbe Nachricht stand ein zweites Mal im Chat");
      const anders = await freischalten({ userId: id, bisIso, nachricht: "Hallo Oscar, korrigiert: frei bis Weihnachten." });
      assert.equal(anders.meldung.status, "nur-chat");
      assert.equal((await chat(id)).length, 2);
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("mit Telegram: die Nachricht geht an den Bot, Fett wird Telegram-Fett, und sie steht im Chat", async () => {
  const id = await konto();
  try {
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "4242" });
    await mitUmgebung({ ...OHNE_KANAL, TELEGRAM_BOT_TOKEN: "123:test" }, async () => {
      netz.telegram.length = 0;
      const bisIso = shiftIsoDate(todayIsoIn(ZUERICH), 30);
      const text = F.freischaltungNachricht({ name: "Oscar Probe", bisIso, appHost: "app.sniixx.com", absender: "Fynn" });
      const r = await freischalten({ userId: id, bisIso, nachricht: text });
      assert.equal(r.meldung.status, "gesendet");
      assert.equal(r.meldung.kanal, "telegram");
      const gesendet = netz.telegram.filter((n) => n.url.endsWith("/sendMessage"));
      assert.equal(gesendet.length, 1);
      assert.equal(String(gesendet[0].body.chat_id), "4242");
      assert.match(gesendet[0].body.text, /<b>.+<\/b>/, "**fett** kommt als Telegram-Fett an");
      assert.match(gesendet[0].body.text, /mit einem Abo verlängern/);
      assert.equal((await chat(id)).length, 1);
      assert.match(freischaltungRueckmeldung(r), /Nachricht per Telegram zugestellt/);
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("Telegram lehnt ab: die Freischaltung steht trotzdem, die Rueckmeldung sagt NICHT", async () => {
  const id = await konto();
  const vorher = globalThis.fetch;
  globalThis.fetch = async (url, opt) =>
    String(url).startsWith("https://api.telegram.org/")
      ? new Response(JSON.stringify({ ok: false, description: "Forbidden: bot was blocked by the user" }), { status: 403, headers: { "content-type": "application/json" } })
      : vorher(url, opt);
  try {
    await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "4243" });
    await mitUmgebung({ ...OHNE_KANAL, TELEGRAM_BOT_TOKEN: "123:test" }, async () => {
      const bisIso = shiftIsoDate(todayIsoIn(ZUERICH), 30);
      const r = await freischalten({ userId: id, bisIso, nachricht: "Hallo Oscar, frei bis Weihnachten." });
      assert.equal(r.ok, true);
      assert.equal(r.meldung.status, "fehler");
      assert.equal(zonenTeile((await profil(id)).probezeitFreiBis, ZUERICH).iso, bisIso, "die Freischaltung haengt nicht an der Nachricht");
      assert.equal((await meldungen(id)).length, 0, "die Reservierung ist zurueckgegeben, das Formular kann es nochmal schicken");
      const satz = freischaltungRueckmeldung(r);
      assert.match(satz, /Nachricht NICHT zugestellt \(Telegram\)/);
      assert.match(satz, /Die Freischaltung gilt trotzdem/);
    });
  } finally {
    globalThis.fetch = vorher;
    await db.delete(users).where(eq(users.id, id));
  }
});

test("ohne Messenger, mit Mailversand: die Mail mit dem Text geht raus", async () => {
  const id = await konto();
  try {
    await mitUmgebung({ ...OHNE_KANAL, RESEND_API_KEY: "re_test_freischaltung", MAIL_ABSENDER: "Sniixx Test <test@sniixx.example>" }, async () => {
      netz.resend.length = 0;
      const bisIso = shiftIsoDate(todayIsoIn(ZUERICH), 30);
      const text = F.freischaltungNachricht({ name: "Oscar Probe", bisIso, appHost: "app.sniixx.com", absender: "Fynn" });
      const r = await freischalten({ userId: id, bisIso, nachricht: text });
      assert.equal(r.meldung.status, "gesendet");
      assert.equal(r.meldung.kanal, "mail");
      assert.equal(netz.resend.length, 1);
      assert.match(netz.resend[0].subject, /^Dein Konto ist bis \d{2}\.\d{2}\.\d{4} freigeschaltet$/);
      assert.match(netz.resend[0].text, /mit einem Abo verlängern/);
      assert.equal((await chat(id)).length, 1, "auch die Mail-Nachricht steht im Chat");
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
  }
});

test("was abgelehnt wird, schreibt nichts: Datum, leere oder zu lange Nachricht, Abo", async () => {
  const id = await konto();
  const mitAbo = await konto({ extra: { aboStatus: "active", aboBis: new Date(Date.now() + 20 * 86_400_000), aboPlan: "monat" } });
  try {
    await mitUmgebung(OHNE_KANAL, async () => {
      const heute = todayIsoIn(ZUERICH);
      const faelle = [
        [{ bisIso: heute, nachricht: "Hallo" }, /nach heute/],
        [{ bisIso: "2026-02-30", nachricht: "Hallo" }, /gültiges Datum/],
        [{ bisIso: shiftIsoDate(heute, 400), nachricht: "Hallo" }, /dauerhaft/],
        [{ bisIso: shiftIsoDate(heute, 30), nachricht: "   " }, /leer/],
        [{ bisIso: shiftIsoDate(heute, 30), nachricht: "x".repeat(F.FREISCHALTUNG_NACHRICHT_MAX + 1) }, /höchstens/],
      ];
      for (const [eingabe, grund] of faelle) {
        const r = await freischalten({ userId: id, ...eingabe });
        assert.equal(r.ok, false, JSON.stringify(eingabe).slice(0, 80));
        assert.match(r.fehler, grund);
      }
      const abo = await freischalten({ userId: mitAbo, bisIso: shiftIsoDate(heute, 30), nachricht: "Hallo" });
      assert.equal(abo.ok, false);
      assert.match(abo.fehler, /laufendes Abo/);
      assert.equal((await freischalten({ userId: randomUUID(), bisIso: shiftIsoDate(heute, 30), nachricht: null })).ok, false);

      for (const uid of [id, mitAbo]) {
        assert.equal((await profil(uid)).probezeitFreiBis, null, "eine Ablehnung hat geschrieben");
        assert.equal((await chat(uid)).length, 0);
      }
    });
  } finally {
    await db.delete(users).where(eq(users.id, id));
    await db.delete(users).where(eq(users.id, mitAbo));
  }
});

test("Plan nur, wenn der Coach pausierte: laufende Probezeit und Schalter aus stossen nichts an", async () => {
  const laeuft = await konto({ setupVorTagen: 3 });
  const abgelaufen = await konto();
  try {
    const bis = (tz = ZUERICH) => shiftIsoDate(todayIsoIn(tz), 30);
    await mitUmgebung(OHNE_KANAL, async () => {
      const angestossen = [];
      const r = await freischalten({ userId: laeuft, bisIso: bis(), nachricht: null }, { planAnstossen: (u) => angestossen.push(u) });
      assert.equal(r.ok, true);
      assert.equal(r.planAngestossen, false);
      assert.deepEqual(angestossen, [], "eine laufende Probezeit hat einen Plan");
      assert.equal(r.meldung, null);
      assert.equal((await chat(laeuft)).length, 0, "ohne Haken keine Nachricht");
      assert.match(freischaltungRueckmeldung(r), /Ohne Nachricht\./);
    });
    await mitUmgebung({ ...OHNE_KANAL, COACH_PROBEZEIT_AKTIV: null }, async () => {
      const angestossen = [];
      const r = await freischalten({ userId: abgelaufen, bisIso: bis(), nachricht: null }, { planAnstossen: (u) => angestossen.push(u) });
      assert.equal(r.planAngestossen, false, "ohne Schalter pausierte nichts");
      assert.deepEqual(angestossen, []);
    });
  } finally {
    await db.delete(users).where(eq(users.id, laeuft));
    await db.delete(users).where(eq(users.id, abgelaufen));
  }
});

test("die Zone des Athleten: heute und der letzte Tag in SEINEM Kalender, vor und hinter UTC", async () => {
  // Zwei Zeitpunkte, an denen der Kalender des Athleten einen anderen Tag
  // zeigt als UTC — sonst haengt das Ergebnis an der Uhrzeit des Testlaufs.
  const utcHeute = todayIsoIn("UTC");
  const faelle = [
    // 20:00 UTC ist in Auckland (UTC+13 im Sommer) schon 09:00 am naechsten Tag.
    { tz: "Pacific/Auckland", jetzt: new Date(`${utcHeute}T20:00:00Z`) },
    // 03:00 UTC ist in Los Angeles (UTC-8 im Winter) noch der Vortag.
    { tz: "America/Los_Angeles", jetzt: new Date(`${utcHeute}T03:00:00Z`) },
  ];
  for (const { tz, jetzt } of faelle) {
    const id = await konto({ timezone: tz });
    try {
      await mitUmgebung(OHNE_KANAL, async () => {
        const heute = zonenTeile(jetzt, tz).iso;
        assert.notEqual(heute, zonenTeile(jetzt, "UTC").iso, `${tz}: der Fall prueft nichts, wenn beide Kalender denselben Tag zeigen`);
        const bisIso = shiftIsoDate(heute, 30);
        const r = await freischalten({ userId: id, bisIso, nachricht: null, jetzt });
        assert.equal(r.ok, true, r.fehler);
        assert.equal(r.tage, 30, `${tz}: gezaehlt ab HEUTE IM KALENDER DES ATHLETEN`);
        const p = await profil(id);
        assert.equal(zonenTeile(p.probezeitFreiBis, tz).iso, bisIso, `${tz}: gespeichert als anderer Tag`);
        assert.equal(zonenTeile(p.probezeitFreiBis, tz).hour, 12);
        const lage = probezeitLage(await leseProbezeitAnker(id));
        assert.equal(lage.status, "freigeschaltet");
        assert.equal(lage.bis, bisIso);
      });
    } finally {
      await db.delete(users).where(eq(users.id, id));
    }
  }
});

// ── Die Verdrahtung, aus dem Quelltext ─────────────────────────────────────

test("/admin: das Formular steht in der Kontozeile, mit dem Tag in der Zone des Athleten", () => {
  const seite = lies("app/admin/page.tsx");
  assert.match(seite, /<FreischaltungBis\b/);
  assert.match(seite, /heuteIso=\{todayIsoIn\(z\.zeitzone\)\}/);
  assert.match(seite, /vorschlagText=\{freischaltungNachricht\(/);
  assert.match(seite, /absender: admin\.name/, "unterschrieben von dem, der freischaltet");
  assert.match(seite, /if \(freischaltung\) rueckmeldungen\.push/);
  assert.match(seite, /pz\.status === "abo" \|\| pz\.status === "pausiert"/, "mit Abo steht ein Satz statt des Formulars");
  assert.ok(!/value="tage60"/.test(seite), "der feste Knopf „60 Tage“ ohne Nachricht ist weg");
  // Nach dem Absenden ist die Zeile wieder offen, auch nach einem Fehler.
  assert.match(seite, /const zeileOffen = \(userId: string\) => u === userId && Boolean\(gespeichert \|\| freischaltung \|\| fehler\)/);
});

test("die Aktion: erst requireAdmin, dann der eine Ablauf; tage60 gibt es nicht mehr", () => {
  const a = lies("lib/adminActions.ts");
  const fn = a.slice(a.indexOf("export async function freischaltenBisAction("));
  const block = fn.slice(0, fn.indexOf("\n}\n") + 3);
  assert.match(block, /^export async function freischaltenBisAction\(formData: FormData\) \{\n {2}await requireAdmin\(\);/, "requireAdmin muss als Erstes laufen");
  assert.match(block, /freischalten\(\{ userId, bisIso, nachricht \}/);
  assert.match(block, /deferPlanRegeneration\(id, "freischaltung"\)/);
  assert.match(block, /formData\.get\("senden"\) === "on"/, "ohne Haken keine Nachricht");
  assert.ok(!/tage60/.test(a));
  // Die Spalte schreibt nur setzeProbezeitFreischaltung.
  const ablauf = lies("lib/freischaltungAblauf.ts");
  assert.match(ablauf, /setzeProbezeitFreischaltung\(p\.userId, \{ dauerhaft: false, bis \}\)/);
  assert.ok(!/probezeitFreiBis/.test(ablauf));
  assert.match(ablauf, /meldeAthleten\(p\.userId, \{/, "zugestellt ueber den einen Weg fuer feste Meldungen");
});

// Jede Form eines Imports: `from "x"`, `import "x"` und `import("x")`. Die
// erste Fassung las nur `from` — ein nacktes `import "@/lib/repo"` im Formular
// blieb in der Gegenprobe gruen.
const importeVon = (quelle) => [...quelle.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)].map((m) => m[1]).sort();

test("das Formular zieht nichts vom Server in den Browser", () => {
  const formular = lies("components/admin/FreischaltungBis.tsx");
  assert.match(formular, /^"use client";/);
  assert.deepEqual(importeVon(formular), ["@/components/SubmitButton", "@/lib/adminActions", "@/lib/freischaltung", "@/lib/time", "react"]);
  // lib/freischaltung.ts ist importfrei bis auf zwei Module, die selbst nichts importieren.
  assert.deepEqual(importeVon(lies("lib/freischaltung.ts")), ["./time", "./vorname"]);
  for (const datei of ["lib/time.ts", "lib/vorname.ts"]) assert.deepEqual(importeVon(lies(datei)), [], `${datei} importiert etwas — dann landet es im Browser`);
  // Der Waechter selbst: alle drei Formen werden gelesen.
  assert.deepEqual(importeVon('import a from "a";\nimport "b";\nawait import("c");'), ["a", "b", "c"]);
});
