// Die Mail bei fehlgeschlagener Abbuchung (lib/verzugMail.ts) und ihr Haken
// im Stripe-Webhook.
//
// Der Wortlaut rein, die Rechnung aus dem rohen Stripe-Objekt rein, der
// Webhook-Zweig mit Attrappen — und der Versand gegen die lokale Datenbank
// mit abgefangenem Resend: einmal je Rechnung, nur bei past_due.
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

const { verzugMail, meldeZahlungsverzug } = await import("../lib/verzugMail.ts");
const { rechnungAus, ZAHLUNGSVERZUG_TAGE, PREISE } = await import("../lib/abo.ts");
const { verarbeiteStripeEvent } = await import("../lib/stripeWebhook.ts");

const SEK = Math.floor(Date.parse("2026-10-01T10:00:00Z") / 1000);
const ZUSTAND = { status: "past_due", bis: new Date(SEK * 1000), plan: "monat", kuendigt: false, subscriptionId: "sub_1", customerId: "cus_1" };

test("rechnungAus: ID, gehosteter Link nur mit https, Betrag und Waehrung — sonst null", () => {
  assert.deepEqual(rechnungAus({ id: "in_1", hosted_invoice_url: "https://invoice.stripe.com/i/abc", amount_due: 3900, currency: "chf" }), {
    id: "in_1",
    link: "https://invoice.stripe.com/i/abc",
    betragRappen: 3900,
    waehrung: "CHF",
  });
  assert.deepEqual(rechnungAus({ id: "in_2", hosted_invoice_url: "javascript:alert(1)" }), { id: "in_2", link: null, betragRappen: null, waehrung: null });
  assert.equal(rechnungAus({}), null);
});

test("der Wortlaut: Betrag, die Frist aus lib/abo.ts (Periodenende + Verzugstage) im Kalendertag des Athleten, der Rechnungs-Link", () => {
  const m = verzugMail({ name: "Lena Brunner", rechnung: { id: "in_1", link: "https://invoice.stripe.com/i/abc", betragRappen: 3900, waehrung: "CHF" }, zustand: ZUSTAND, timezone: "Europe/Zurich" });
  assert.equal(m.betreff, "Deine Abo-Zahlung hat nicht geklappt");
  assert.match(m.text, /Hallo Lena/);
  assert.ok(!/Brunner/.test(m.text), "die Anrede ist der Vorname");
  assert.match(m.text, /39 CHF/);
  // 01.10. + 7 Tage = 08.10.
  assert.equal(ZAHLUNGSVERZUG_TAGE, 7);
  assert.match(m.text, /bis zum 08\.10\.2026/);
  assert.match(m.text, /https:\/\/invoice\.stripe\.com\/i\/abc/);
  assert.match(m.text, /https:\/\/sniixx\.com\/abo/);
  assert.match(m.html, /Rechnung ansehen und bezahlen/);

  // Ohne Betrag und Link: der Planpreis und der Abo-Knopf. (Mit Betrag gilt
  // der Betrag der Rechnung oben, 39 CHF: so stehen alte Abos bis zur
  // Umstellung auf den Preis vom 20.11.2026 bei Stripe.)
  const ohne = verzugMail({ name: null, rechnung: { id: "in_2", link: null, betragRappen: null, waehrung: null }, zustand: { ...ZUSTAND, plan: "jahr" } });
  assert.ok(ohne.text.includes(`${PREISE.jahr.chf} CHF`), ohne.text);
  assert.match(ohne.html, /Zahlungsmittel prüfen/);
  assert.ok(!/invoice\.stripe/.test(ohne.text));
});

test("Webhook: payment_failed mit past_due ruft die Mail, mit incomplete oder active nicht", async () => {
  const lauf = async (status, extra = {}) => {
    const aufrufe = [];
    const deps = {
      preise: { monat: "price_m", jahr: "price_j" },
      beansprucheUpdate: async () => true,
      gibUpdateFrei: async () => {},
      holeSubscription: async (id) => ({ id, status, customer: "cus_1", items: { data: [{ current_period_end: SEK, price: { id: "price_m" } }] }, metadata: { userId: "u-1" } }),
      findeUserIdZuStripeCustomer: async () => null,
      setzeStripeCustomerId: async () => {},
      setzeAboZustand: async () => "geschrieben",
      merkeErsteZahlung: async () => {},
      holeEmpfehlungZurueck: async () => 0,
      meldeZahlungsverzug: async (u, rechnung, zustand) => {
        aufrufe.push([u, rechnung, zustand]);
        return { status: "gesendet", grund: "" };
      },
    };
    const r = await verarbeiteStripeEvent(
      { id: "evt_" + randomUUID(), type: "invoice.payment_failed", created: SEK, data: { object: { id: "in_7", subscription: "sub_1", hosted_invoice_url: "https://invoice.stripe.com/i/x", amount_due: 3900, currency: "chf", ...extra } } },
      deps,
    );
    return { r, aufrufe };
  };

  const verzug = await lauf("past_due");
  assert.equal(verzug.r.ok, true);
  assert.equal(verzug.aufrufe.length, 1, "bei past_due muss die Mail angestossen werden");
  assert.equal(verzug.aufrufe[0][0], "u-1");
  assert.equal(verzug.aufrufe[0][1].id, "in_7");
  assert.equal(verzug.aufrufe[0][1].link, "https://invoice.stripe.com/i/x");
  assert.equal(verzug.aufrufe[0][2].status, "past_due");
  assert.match(verzug.r.ergebnis, /Verzug-Mail: gesendet/);

  const erst = await lauf("incomplete");
  assert.equal(erst.aufrufe.length, 0, "eine nie abgeschlossene Erstzahlung ist kein Verzug");
  const aktiv = await lauf("active");
  assert.equal(aktiv.aufrufe.length, 0);
  assert.ok(!/Verzug-Mail/.test(aktiv.r.ergebnis));

  // Ein Ereignis ohne Rechnungs-ID: der Zustand wird geschrieben, die Mail nicht angestossen.
  const ohneId = await lauf("past_due", { id: undefined });
  assert.equal(ohneId.r.ok, true);
  assert.equal(ohneId.aufrufe.length, 0);
});

// ── Der Versand, gegen die Datenbank ────────────────────────────────────────

test("Versand: nur bei past_due, einmal je Rechnung, Fehlschlag gibt die Reservierung frei", async () => {
  process.env.RESEND_API_KEY = "re_test_verzug";
  const postfach = [];
  let antworte = () => new Response(JSON.stringify({ id: "t" }), { status: 200, headers: { "content-type": "application/json" } });
  const echtesFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    if (String(url).startsWith("https://api.resend.com/")) {
      postfach.push(JSON.parse(opt.body));
      return antworte();
    }
    return echtesFetch(url, opt);
  };
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, sentNotifications } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const id = randomUUID();
  try {
    await db.insert(users).values({ id, email: `verzug-${id}@test.invalid`, name: "Vera Verzug" });
    await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", timezone: "America/New_York" });
    const rechnung = { id: "in_db_1", link: "https://invoice.stripe.com/i/db", betragRappen: 3900, waehrung: "CHF" };

    const nicht = await meldeZahlungsverzug(id, rechnung, { ...ZUSTAND, status: "active" });
    assert.equal(nicht.status, "nicht-faellig");
    assert.equal(postfach.length, 0);

    const eins = await meldeZahlungsverzug(id, rechnung, ZUSTAND);
    assert.equal(eins.status, "gesendet", eins.grund);
    assert.equal(postfach.length, 1);
    assert.deepEqual(postfach[0].to, [`verzug-${id}@test.invalid`]);
    assert.match(postfach[0].text, /Hallo Vera/);
    // Die Frist im Kalendertag des Athleten: 01.10. 10:00Z + 7 Tage = 08.10. in New York.
    assert.match(postfach[0].text, /08\.10\.2026/);

    const zwei = await meldeZahlungsverzug(id, rechnung, ZUSTAND);
    assert.equal(zwei.status, "schon-gesendet", "Stripes Wiederholung fuer dieselbe Rechnung darf keine zweite Mail ausloesen");
    assert.equal(postfach.length, 1);

    // Eine NEUE Rechnung (naechste Periode) ist ein neuer Anlass.
    antworte = () => new Response("kaputt", { status: 500 });
    const fehl = await meldeZahlungsverzug(id, { ...rechnung, id: "in_db_2" }, ZUSTAND);
    assert.equal(fehl.status, "fehler");
    const offen = (await db.select().from(sentNotifications).where(eq(sentNotifications.userId, id))).filter((n) => n.dedupKey === "in_db_2");
    assert.equal(offen.length, 0, "nach dem Fehlschlag blieb die Reservierung stehen");
    antworte = () => new Response(JSON.stringify({ id: "t" }), { status: 200, headers: { "content-type": "application/json" } });
    const wieder = await meldeZahlungsverzug(id, { ...rechnung, id: "in_db_2" }, ZUSTAND);
    assert.equal(wieder.status, "gesendet", wieder.grund);

    delete process.env.RESEND_API_KEY;
    const ohne = await meldeZahlungsverzug(id, { ...rechnung, id: "in_db_3" }, ZUSTAND);
    assert.equal(ohne.status, "kein-versand");
  } finally {
    delete process.env.RESEND_API_KEY;
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, id)).catch(() => {});
  }
});
