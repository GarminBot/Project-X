// Kuendigung im flexiblen Stripe-Modus (04.11.2026).
//
// Kuendigt ein Athlet im Kundenportal, setzt Stripe im flexiblen Modus — und
// darin laufen alle unsere Abos — NUR cancel_at; cancel_at_period_end bleibt
// false (docs.stripe.com/billing/subscriptions/billing-mode/compare,
// "Kündigungen im Kundenportal"). Bis zum 04.11.2026 las die App nur
// cancel_at_period_end: ein gekuendigtes Abo stand weiter als "verlängert sich
// am …", in den Finanzen als laufend, und die Pause liess sich darauf noch
// vereinbaren.
//
// Dazu kommt: Stripe fuehrt cancel_at NICHT nach, wenn sich das Periodenende
// aendert. Jede Aenderung an der Pause eines gekuendigten Abos verschiebt aber
// trial_end — frueher zurueck haette ab dem neuen Zahltag bis zum alten
// Kuendigungstag belastet, spaeter zurueck das Abo mitten in der Pause beendet.
// Die Faelle unten nehmen den Stand des Monatsabos vom 04.11.2026: bezahlt bis
// 11.11.2026.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { pausenDurchgangExklusiv } from "./aboDurchgangSperre.mjs";

process.env.APP_URL = "https://sniixx.com";
process.env.SESSION_SECRET ??= "test-sitzung-abo-kuendigung";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.TELEGRAM_BOT_TOKEN = "123:abo-kuendigung";
process.env.STRIPE_SECRET_KEY = "sk_test_abo_kuendigung";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_" + randomUUID().replace(/-/g, "");
process.env.STRIPE_PRICE_MONAT = "price_m";
process.env.STRIPE_PRICE_JAHR = "price_j";
delete process.env.RESEND_API_KEY;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

// ── NETZ: Telegram und Resend werden mitgeschrieben, alles andere ist gesperrt ─
const echtesFetch = globalThis.fetch;
let telegram = [];
let mails = [];
let sonst = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const rumpf = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  if (u.startsWith("https://api.telegram.org/")) {
    telegram.push({ methode: u.split("/").pop(), rumpf });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 700 + telegram.length } }), { headers: { "content-type": "application/json" } });
  }
  if (u === "https://api.resend.com/emails") {
    mails.push(rumpf);
    return new Response(JSON.stringify({ id: `mail_${mails.length}` }), { headers: { "content-type": "application/json" } });
  }
  sonst.push(u);
  throw new Error(`Netz im Test gesperrt: ${u.slice(0, 80)}`);
};
after(() => {
  globalThis.fetch = echtesFetch;
});

// Schwere Module VOR dem ersten Datenbank-Test laden (tests/stripeWebhook:
// der Import der Route blockiert sonst den ersten Verbindungsaufbau).
const A = await import("../lib/abo.ts");
const P = await import("../lib/aboPause.ts");
// Der Betrag in den Texten kommt aus PREISE (lib/abo.ts), hier nie getippt.
const MONATSPREIS = `${A.PREISE.monat.chf} CHF`;
const ST = await import("../lib/stripe.ts");
const AB = await import("../lib/aboPauseAblauf.ts");
const ER = await import("../lib/aboPauseErinnerung.ts");
const AG = await import("../lib/aboAbgleich.ts");
const PZ = await import("../lib/probezeit.ts");
const { kurzStatus } = await import("../lib/adminUebersicht.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const Stripe = (await import("stripe")).default;
const { POST } = await import("../app/api/webhooks/stripe/route.ts");

const ZONE = "Europe/Zurich";
const PREISE = { monat: "price_m", jahr: "price_j" };
const sek = (iso) => Date.parse(iso) / 1000;
const mitternacht = (iso) => P.mitternacht(iso, ZONE);
const PERIODENENDE = "2026-11-11T14:29:46Z";
const HEUTE = new Date("2026-11-04T10:00:00Z");

/** Eine Subscription, wie Stripe sie im Ereignis schickt. */
function sub(extra = {}) {
  return {
    id: "sub_k",
    status: "active",
    customer: "cus_k",
    cancel_at_period_end: false,
    cancel_at: null,
    items: { data: [{ current_period_end: sek(PERIODENENDE), price: { id: "price_m" } }] },
    metadata: { userId: "u-k" },
    ...extra,
  };
}

// ── LESEN: WAS STRIPE SCHICKT ─────────────────────────────────────────────────

test("Kundenportal im flexiblen Modus: nur cancel_at — gekuendigt, endet am Periodenende", () => {
  const { zustand } = A.zustandAusSubscription(sub({ cancel_at: sek(PERIODENENDE) }), PREISE);
  assert.equal(zustand.kuendigt, true);
  assert.equal(zustand.bis.toISOString(), new Date(PERIODENENDE).toISOString());
  assert.equal(
    A.aboLage(zustand, { jetzt: HEUTE, timezone: ZONE }).text,
    "Monatlich gekündigt — läuft noch bis 11.11.2026, danach wird nichts mehr belastet.",
  );
  // Der Gegenfall muss sich unterscheiden: ohne cancel_at verlaengert es sich.
  const laufend = A.zustandAusSubscription(sub(), PREISE).zustand;
  assert.equal(laufend.kuendigt, false);
  assert.equal(A.aboLage(laufend, { jetzt: HEUTE, timezone: ZONE }).text, "Monatlich aktiv — verlängert sich am 11.11.2026.");
});

test("Klassischer Modus (cancel_at_period_end) gilt weiter, und eine Ruecknahme im Portal hebt beides auf", () => {
  const klassisch = A.zustandAusSubscription(sub({ cancel_at_period_end: true, cancel_at: sek(PERIODENENDE) }), PREISE).zustand;
  assert.equal(klassisch.kuendigt, true);
  const nurAltesFeld = A.zustandAusSubscription(sub({ cancel_at_period_end: true }), PREISE).zustand;
  assert.equal(nurAltesFeld.kuendigt, true);
  const zurueck = A.zustandAusSubscription(sub({ cancel_at_period_end: false, cancel_at: null }), PREISE).zustand;
  assert.equal(zurueck.kuendigt, false);
});

test("Ein Kuendigungstermin vor dem Periodenende ist das Ende — auch fuer den Zugang", () => {
  const { zustand } = A.zustandAusSubscription(sub({ cancel_at: sek("2026-11-06T23:00:00Z") }), PREISE);
  assert.equal(zustand.kuendigt, true);
  assert.equal(zustand.bis.toISOString(), "2026-11-06T23:00:00.000Z");
  assert.match(A.aboLage(zustand, { jetzt: HEUTE, timezone: ZONE }).text, /läuft noch bis 07\.11\.2026/);
  // Drei Tage Kulanz nach dem Ende (Webhook-Verzug), dann nicht mehr.
  assert.equal(A.aboAktiv(zustand, new Date("2026-11-09T22:00:00Z")), true);
  assert.equal(A.aboAktiv(zustand, new Date("2026-11-10T23:30:00Z")), false);
  // Ein Termin nach dem Periodenende (nur von Hand im Dashboard): gekuendigt,
  // bis bleibt das Periodenende.
  const spaeter = A.zustandAusSubscription(sub({ cancel_at: sek("2026-12-11T14:29:46Z") }), PREISE).zustand;
  assert.equal(spaeter.kuendigt, true);
  assert.equal(spaeter.bis.toISOString(), new Date(PERIODENENDE).toISOString());
});

// ── DIE PAUSE EINES GEKUENDIGTEN ABOS ─────────────────────────────────────────

/** Pausiert vom 03.11.2026 bis 03.02.2027, 8 Tage haengen an, waehrend der Pause gekuendigt. */
const PAUSIERT_GEKUENDIGT = {
  status: "trialing",
  bis: mitternacht("2027-02-11"),
  plan: "monat",
  kuendigt: true,
  subscriptionId: "sub_k",
  customerId: "cus_k",
  pauseAb: mitternacht("2026-11-03"),
  pauseBis: mitternacht("2027-02-03"),
};
const IN_DER_PAUSE = new Date("2026-12-01T09:00:00Z");

test("Pausieren: ein gekuendigtes Abo bekommt keine Pause — auch wenn nur cancel_at steht", () => {
  const { zustand } = A.zustandAusSubscription(sub({ cancel_at: sek(PERIODENENDE) }), PREISE);
  const r = P.planePause({ abo: zustand, abIso: "2026-11-05", bisIso: "2027-01-05", zone: ZONE, jetzt: HEUTE });
  assert.deepEqual(r, { ok: false, grund: "gekuendigt" });
  const ohne = P.planePause({ abo: A.zustandAusSubscription(sub(), PREISE).zustand, abIso: "2026-11-05", bisIso: "2027-01-05", zone: ZONE, jetzt: HEUTE });
  assert.equal(ohne.ok, true, "der Gegenfall muss pausieren duerfen");
});

test("Frueher zurueck: die 8 Tage laufen ab heute, dann endet das Abo — kein Wort von einer Zahlung", () => {
  const r = P.planeReaktivierung({ abo: PAUSIERT_GEKUENDIGT, zone: ZONE, jetzt: IN_DER_PAUSE });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.art, "frueher");
  assert.equal(r.plan.gekuendigt, true);
  assert.equal(r.plan.zahlungIso, "2026-12-09");
  assert.equal(
    P.reaktivierungsText(r.plan, PAUSIERT_GEKUENDIGT),
    "Ab sofort läuft dein Abo wieder. Dein Abo ist gekündigt und endet am 09.12.2026 — belastet wird nichts mehr.",
  );
  const danach = P.reaktiviertText(r.plan, PAUSIERT_GEKUENDIGT);
  assert.match(danach, /^Dein Abo läuft wieder — schön, dass du zurück bist\. Dein Abo ist gekündigt und endet am 09\.12\.2026/);
  for (const t of [P.reaktivierungsText(r.plan, PAUSIERT_GEKUENDIGT), danach]) {
    assert.doesNotMatch(t, /Zahlung|CHF/, t);
  }
});

test("Ende verschieben: das Abo endet entsprechend spaeter, die Zusammenfassung sagt es", () => {
  const r = P.planePauseEnde({ abo: PAUSIERT_GEKUENDIGT, bisIso: "2027-03-03", zone: ZONE, jetzt: IN_DER_PAUSE });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.gekuendigt, true);
  assert.equal(r.plan.zahlungIso, "2027-03-11");
  const z = P.pauseZusammenfassung(r.plan, PAUSIERT_GEKUENDIGT);
  assert.equal(
    z,
    "Pause vom 03.11.2026 bis 03.03.2027: der Coach ruht, deine Trainings werden weiter synchronisiert. 8 bezahlte Tage hängen hinten an. Dein Abo ist gekündigt und endet am 11.03.2027 — belastet wird nichts mehr.",
  );
  // Nicht gekuendigt: dieselbe Rechnung mit der Zahlung.
  const offen = P.planePauseEnde({ abo: { ...PAUSIERT_GEKUENDIGT, kuendigt: false }, bisIso: "2027-03-03", zone: ZONE, jetzt: IN_DER_PAUSE });
  assert.equal(offen.plan.gekuendigt, false);
  const offenText = P.pauseZusammenfassung(offen.plan, PAUSIERT_GEKUENDIGT);
  assert.ok(offenText.includes(`Nächste Zahlung am 11.03.2027 (${MONATSPREIS})`), offenText);
});

test("Zuruecknehmen vor dem Beginn: das Abo endet am alten Zahltag", () => {
  // Bezahlt bis 25.11., Pause ab 20.11. vereinbart (5 Tage haengen an), dann gekuendigt.
  const geplant = { ...PAUSIERT_GEKUENDIGT, status: "trialing", bis: mitternacht("2027-01-25"), pauseAb: mitternacht("2026-11-20"), pauseBis: mitternacht("2027-01-20") };
  const r = P.planeReaktivierung({ abo: geplant, zone: ZONE, jetzt: new Date("2026-11-10T09:00:00Z") });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.art, "zuruecknehmen");
  assert.equal(r.plan.gekuendigt, true);
  assert.equal(r.plan.zahlungIso, "2026-11-25");
  assert.equal(P.reaktivierungsText(r.plan, geplant), "Die Pause fällt weg. Dein Abo ist gekündigt und endet am 25.11.2026 — belastet wird nichts mehr.");
  assert.equal(P.reaktiviertText(r.plan, geplant), "Erledigt — die Pause ist gestrichen. Dein Abo ist gekündigt und endet am 25.11.2026 — belastet wird nichts mehr.");
});

test("Gekuendigt und keine Tage mehr offen: kein sofortiges Belasten, sondern der Weg ueber die Ruecknahme der Kuendigung", () => {
  // Die Pause begann am Ende der bezahlten Zeit: nichts haengt an.
  const ohneTage = { ...PAUSIERT_GEKUENDIGT, bis: mitternacht("2027-02-03") };
  const r = P.planeReaktivierung({ abo: ohneTage, zone: ZONE, jetzt: IN_DER_PAUSE });
  assert.deepEqual(r, { ok: false, grund: "gekuendigt-ohne-tage" });
  assert.match(P.PAUSE_ABLEHNUNG_TEXT["gekuendigt-ohne-tage"], /Kündigung zurück/);
  assert.match(P.PAUSE_ABLEHNUNG_TEXT["gekuendigt-ohne-tage"], /„Abo verwalten“/);
  // Nicht gekuendigt: dort heisst es "heute wird belastet" — wie bisher.
  const offen = P.planeReaktivierung({ abo: { ...ohneTage, kuendigt: false }, zone: ZONE, jetzt: IN_DER_PAUSE });
  assert.equal(offen.ok, true);
  assert.equal(offen.plan.sofort, true);
});

test("Die Abo-Lage in der Pause: Ende statt naechster Zahlung", () => {
  const laeuft = A.aboLage(PAUSIERT_GEKUENDIGT, { jetzt: IN_DER_PAUSE, timezone: ZONE });
  assert.equal(
    laeuft.text,
    "Monatlich pausiert bis 03.02.2027 — der Coach ruht, deine Trainings werden weiter synchronisiert. Dein Abo ist gekündigt und endet am 11.02.2027 — belastet wird nichts mehr.",
  );
  const geplant = A.aboLage(PAUSIERT_GEKUENDIGT, { jetzt: new Date("2026-11-01T09:00:00Z"), timezone: ZONE });
  assert.match(geplant.text, /Pause vom 03\.11\.2026 bis 03\.02\.2027 vereinbart\. Dein Abo ist gekündigt und endet am 11\.02\.2027/);
  for (const t of [laeuft.text, geplant.text]) assert.doesNotMatch(t, /Zahlung/, t);
  const offen = A.aboLage({ ...PAUSIERT_GEKUENDIGT, kuendigt: false }, { jetzt: IN_DER_PAUSE, timezone: ZONE });
  assert.match(offen.text, /Nächste Zahlung am 11\.02\.2027\.$/);
  // Die Zeile im Admin-Bereich traegt es auch.
  assert.equal(kurzStatus({ status: "pausiert", abo: laeuft, bis: "2027-02-03" }, true).text, "Abo pausiert bis 03.02.2027 · gekündigt");
  assert.equal(kurzStatus({ status: "pausiert", abo: offen, bis: "2027-02-03" }, true).text, "Abo pausiert bis 03.02.2027");
});

test("Die Erinnerung vor dem Ende: mit angehaengten Tagen 'endet am', ohne sie endet das Abo mit der Pause", () => {
  const faellig = P.erinnerungFaellig({ abo: PAUSIERT_GEKUENDIGT, zone: ZONE, jetzt: new Date("2027-01-31T09:00:00Z") });
  assert.deepEqual(faellig, { bisIso: "2027-02-03", zahlungIso: "2027-02-11", rest: 3, gekuendigt: true });
  const text = P.pauseErinnerungText({ ...faellig, abo: PAUSIERT_GEKUENDIGT });
  assert.match(text, /^In 3 Tagen, am 03\.02\.2027, ist deine Pause vorbei\. Dann bin ich wieder da/);
  assert.match(text, /Dein Abo ist gekündigt und endet am 11\.02\.2027 — belastet wird nichts mehr\./);
  assert.doesNotMatch(text, /Zahlung|CHF/);
  const mail = ER.pauseErinnerungMail({ name: "Paula", bisIso: "2027-02-03", zahlungIso: "2027-02-11", plan: "monat", gekuendigt: true });
  assert.match(mail.text, /gekündigt/);
  assert.doesNotMatch(mail.text, new RegExp(`Zahlung|${MONATSPREIS}`));

  const ohneTage = { ...PAUSIERT_GEKUENDIGT, bis: mitternacht("2027-02-03") };
  const f0 = P.erinnerungFaellig({ abo: ohneTage, zone: ZONE, jetzt: new Date("2027-01-31T09:00:00Z") });
  const t0 = P.pauseErinnerungText({ ...f0, abo: ohneTage });
  assert.match(t0, /^In 3 Tagen, am 03\.02\.2027, endet deine Pause — und mit ihr dein gekündigtes Abo\./);
  assert.match(t0, /nimm die Kündigung auf der Abo-Seite unter „Abo verwalten“ zurück/);
  assert.doesNotMatch(t0, /wieder da|Zahlung/);
  const m0 = ER.pauseErinnerungMail({ name: "Paula", bisIso: "2027-02-03", zahlungIso: "2027-02-03", plan: "monat", gekuendigt: true });
  assert.match(m0.html, /Am 03\.02\.2027 endet deine Pause/);
  assert.doesNotMatch(m0.text, /Der Coach ist zurück|Länger pausieren|Zahlung/);
});

// ── STRIPE: cancel_at wandert mit trial_end ──────────────────────────────────

const stripeAufrufe = [];
/** Was Stripe ueber eine Subscription weiss — nur cancel_at und userId, wie im flexiblen Modus. */
const stripeStand = new Map();
let neuesteSub = null;
ST.setzeStripeClientFuerTest(
  {
    subscriptions: {
      update: async (id, params, opts) => {
        stripeAufrufe.push({ methode: "update", id, params, opts });
        // Wie Stripe im flexiblen Modus: ohne neues cancel_at bleibt das alte
        // stehen und folgt trial_end NICHT.
        const vorher = stripeStand.get(id) ?? {};
        const cancel_at = params.cancel_at !== undefined ? params.cancel_at : (vorher.cancel_at ?? null);
        stripeStand.set(id, { ...vorher, cancel_at });
        const meta = { userId: vorher.userId ?? "" };
        for (const [k, v] of Object.entries(params.metadata ?? {})) if (v) meta[k] = v;
        return {
          id,
          status: params.trial_end === "now" ? "active" : "trialing",
          customer: "cus_test",
          cancel_at_period_end: false,
          cancel_at,
          items: { data: [{ current_period_end: params.trial_end, price: { id: "price_m" } }] },
          metadata: meta,
        };
      },
      list: async (p) => {
        stripeAufrufe.push({ methode: "list", params: p });
        return { data: neuesteSub ? [neuesteSub] : [] };
      },
    },
    billingPortal: {
      sessions: {
        create: async (p) => {
          stripeAufrufe.push({ methode: "portal", params: p });
          return { url: "https://billing.stripe.com/p/session/test" };
        },
      },
    },
  },
  process.env.STRIPE_SECRET_KEY,
);
after(() => ST.setzeStripeClientFuerTest(null));

test("setzeAboTestphase: gekuendigt geht cancel_at mit genau dem trial_end mit, sonst nicht", async () => {
  stripeAufrufe.length = 0;
  const ende = mitternacht("2026-12-09");
  await ST.setzeAboTestphase({ subscriptionId: "sub_x", trialEnde: ende, pause: { ab: mitternacht("2026-11-03"), bis: IN_DER_PAUSE }, kuendigt: true, art: "frueher" });
  const { params, opts } = stripeAufrufe[0];
  assert.equal(params.trial_end, ende.getTime() / 1000);
  assert.equal(params.cancel_at, params.trial_end, "endet dort, wo sonst gezahlt wuerde");
  assert.equal(params.proration_behavior, "none");
  assert.match(opts.idempotencyKey, /-k-\d+$/, "der Aufruf mit cancel_at hat einen eigenen Schluessel");

  await ST.setzeAboTestphase({ subscriptionId: "sub_x", trialEnde: ende, pause: { ab: null, bis: null }, kuendigt: false, art: "zurueck" });
  assert.equal("cancel_at" in stripeAufrufe[1].params, false, "ein laufendes Abo bekommt kein Kuendigungsdatum");

  await assert.rejects(
    () => ST.setzeAboTestphase({ subscriptionId: "sub_x", trialEnde: "jetzt", pause: { ab: null, bis: null }, kuendigt: true, art: "frueher" }),
    /nicht sofort neu belastet/,
  );
  assert.equal(stripeAufrufe.length, 2, "die abbestellte Zahlung erreicht Stripe nie");
});

test("Kundenportal: zurueck geht es mit ?portal=1", async () => {
  stripeAufrufe.length = 0;
  await ST.erstellePortalUrl("cus_x");
  const { params } = stripeAufrufe.find((x) => x.methode === "portal");
  assert.equal(params.customer, "cus_x");
  assert.match(params.return_url, /\/abo\?portal=1$/);
});

// ── DIE ECHTEN WEGE, LOKALE DATENBANK ─────────────────────────────────────────

test("echte Wege gegen die lokale Datenbank", { skip: LOKAL ? false : "nur gegen eine lokale Datenbank" }, async (t) => {
  const { db } = await import("../db/index.ts");
  const S = await import("../db/schema.ts");
  const { inArray } = await import("drizzle-orm");
  const repo = await import("../lib/repo.ts");

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  PZ.probezeitCacheLeeren();
  const konten = [];
  after(async () => {
    if (konten.length) await db.delete(S.users).where(inArray(S.users.id, konten));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    PZ.probezeitCacheLeeren();
  });

  const zuerichTag = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(d);
  const tagPlus = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const heute = zuerichTag(new Date());

  /** Ein Konto mit Abo. `pause` in Tagen relativ zu heute; `gekuendigt` steht bei Stripe als cancel_at am Zahltag. */
  async function konto({ pause = null, gutschrift = 8, gekuendigt = false, telegramChat = null } = {}) {
    const id = randomUUID();
    konten.push(id);
    const subId = `sub_${id.slice(0, 8)}`;
    await db.insert(S.users).values({ id, email: `abo-kuendigung-${id}@test.invalid`, name: "Kurt Kuendigt" });
    const abIso = pause ? tagPlus(heute, pause.ab) : null;
    const bisIso = pause ? tagPlus(heute, pause.bis) : null;
    const ende = mitternacht(tagPlus(pause ? bisIso : heute, gutschrift));
    stripeStand.set(subId, { userId: id, cancel_at: gekuendigt ? ende.getTime() / 1000 : null });
    await db.insert(S.athleteProfiles).values({
      userId: id,
      sport: "laufsport",
      level: "amateur",
      coachIntroCompleted: true,
      timezone: ZONE,
      setupCompletedAt: new Date(Date.now() - 90 * 86_400_000),
      lastBackgroundCheckAt: new Date(),
      aboStatus: pause ? "trialing" : "active",
      aboBis: ende,
      aboPlan: "monat",
      aboKuendigt: gekuendigt,
      aboSubscriptionId: subId,
      stripeCustomerId: `cus_${id.slice(0, 8)}`,
      aboPauseAb: pause ? mitternacht(abIso) : null,
      aboPauseBis: pause ? mitternacht(bisIso) : null,
    });
    if (telegramChat != null) await db.insert(S.connections).values({ userId: id, provider: "telegram", externalId: String(telegramChat) });
    return { id, subId, abIso, bisIso, ende };
  }

  await t.test("Webhook (echte Route, signiert): die Kuendigung im Portal kommt an, die Ruecknahme auch", async () => {
    const k = await konto();
    const jetztSek = Math.floor(Date.now() / 1000);
    const periodenende = jetztSek + 7 * 86_400;
    const objekt = (cancel_at) => ({
      id: k.subId,
      object: "subscription",
      status: "active",
      customer: `cus_${k.id.slice(0, 8)}`,
      cancel_at_period_end: false,
      cancel_at,
      items: { data: [{ current_period_end: periodenende, price: { id: "price_m" } }] },
      metadata: { userId: k.id },
    });
    const sende = async (cancel_at, created) => {
      const payload = JSON.stringify({ id: `evt_${randomUUID()}`, object: "event", type: "customer.subscription.updated", created, data: { object: objekt(cancel_at) } });
      const header = new Stripe("sk_test_platzhalter").webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
      const r = await POST(new Request("http://test.local/api/webhooks/stripe", { method: "POST", headers: { "stripe-signature": header, "content-type": "application/json" }, body: payload }));
      assert.equal(r.status, 200, await r.clone().text());
      return repo.leseAbo(k.id);
    };

    const gekuendigt = await sende(periodenende, jetztSek - 60);
    assert.equal(gekuendigt.kuendigt, true, "nur cancel_at gesetzt — so schickt es Stripe im flexiblen Modus");
    assert.equal(new Date(gekuendigt.bis).getTime(), periodenende * 1000);
    assert.match(A.aboLage(gekuendigt, { timezone: ZONE }).text, /^Monatlich gekündigt — läuft noch bis /);

    const zurueck = await sende(null, jetztSek);
    assert.equal(zurueck.kuendigt, false, "im Portal zurueckgenommen");
  });

  await t.test("Frueher zurueck aus einer gekuendigten Pause: cancel_at = trial_end, keine Zahlung angekuendigt", async () => {
    const k = await konto({ pause: { ab: -20, bis: 30 }, gekuendigt: true });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    const r = await AB.reaktiviereAbo(k.id);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.doesNotMatch(r.text, /Zahlung|CHF/);
    assert.match(r.text, /endet am/);
    const [aufruf] = stripeAufrufe;
    assert.equal(aufruf.params.trial_end, mitternacht(tagPlus(heute, 8)).getTime() / 1000);
    assert.equal(aufruf.params.cancel_at, aufruf.params.trial_end, "sonst belastet Stripe vom neuen Zahltag bis zum alten Kuendigungstag");
    const gespeichert = await repo.leseAbo(k.id);
    assert.equal(gespeichert.kuendigt, true);
    assert.equal(new Date(gespeichert.bis).getTime(), aufruf.params.trial_end * 1000);
  });

  await t.test("Ende einer gekuendigten Pause verschieben: cancel_at wandert mit", async () => {
    const k = await konto({ pause: { ab: -20, bis: 30 }, gekuendigt: true });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    const neuesEnde = tagPlus(heute, 45);
    const r = await AB.verschiebePauseEnde(k.id, { bisIso: neuesEnde });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.doesNotMatch(r.text, /Nächste Zahlung/);
    const { params } = stripeAufrufe[0];
    assert.equal(params.trial_end, mitternacht(tagPlus(neuesEnde, 8)).getTime() / 1000);
    assert.equal(params.cancel_at, params.trial_end, "sonst endet das Abo mitten in der verlaengerten Pause");
  });

  await t.test("Gegenrichtung: ein laufendes Abo bekommt bei keiner Pause-Aenderung ein cancel_at — sonst waere es gekuendigt", async () => {
    const neu = await konto();
    const pausiert = await konto({ pause: { ab: -20, bis: 30 } });
    const geplant = await konto({ pause: { ab: 5, bis: 40 }, gutschrift: 3 });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    const schritte = [
      await AB.pausiereAbo(neu.id, { abIso: heute, bisIso: tagPlus(heute, 30) }),
      await AB.verschiebePauseEnde(pausiert.id, { bisIso: tagPlus(heute, 45) }),
      await AB.reaktiviereAbo(pausiert.id),
      await AB.reaktiviereAbo(geplant.id),
    ];
    for (const s of schritte) {
      assert.equal(s.ok, true, JSON.stringify(s));
      assert.match(s.text, /Zahlung/, "ein laufendes Abo nennt seine naechste Zahlung");
    }
    assert.equal(stripeAufrufe.length, 4);
    for (const { params } of stripeAufrufe) assert.equal("cancel_at" in params, false, JSON.stringify(params));
    for (const k of [neu, pausiert, geplant]) assert.equal((await repo.leseAbo(k.id)).kuendigt, false);
  });

  await t.test("Gekuendigt ohne offene Tage: abgelehnt, Stripe wird nicht gefragt — und Telegram sagt es als Nachricht", async () => {
    const chat = 7_700_000_000 + Math.floor(Math.random() * 99_999_999);
    const k = await konto({ pause: { ab: -20, bis: 30 }, gutschrift: 0, gekuendigt: true, telegramChat: chat });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    const r = await AB.reaktiviereAbo(k.id);
    assert.deepEqual(r, { ok: false, grund: "gekuendigt-ohne-tage", text: P.PAUSE_ABLEHNUNG_TEXT["gekuendigt-ohne-tage"] });

    telegram = [];
    sonst = [];
    await handleTelegramUpdate({
      callback_query: { id: `cb-${randomUUID()}`, data: "ap:r", message: { message_id: 31, date: Math.floor(Date.now() / 1000), chat: { id: chat, type: "private" } } },
    });
    assert.deepEqual(sonst, [], "kein Modellaufruf");
    const nachrichten = telegram.filter((x) => x.methode === "sendMessage" && x.rumpf.chat_id === chat);
    assert.equal(nachrichten.length, 1);
    assert.match(nachrichten[0].rumpf.text, /^Dein Abo ist gekündigt und endet mit der Pause/);
    assert.match(nachrichten[0].rumpf.text, /nimm zuerst die Kündigung zurück/);
    assert.ok(!nachrichten[0].rumpf.reply_markup?.inline_keyboard?.flat().length, "kein Ja-Knopf, der doch nicht geht");
    const quittung = telegram.find((x) => x.methode === "answerCallbackQuery");
    assert.ok(quittung && !quittung.rumpf.text, "der Satz steht in der Nachricht, nicht im verschwindenden Hinweis");
    assert.equal(stripeAufrufe.length, 0);
  });

  await t.test("Ein gekuendigtes Abo pausieren: abgelehnt, ohne Stripe", async () => {
    const k = await konto({ gekuendigt: true });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    const r = await AB.pausiereAbo(k.id, { abIso: heute, bisIso: tagPlus(heute, 30) });
    assert.equal(r.ok, false);
    assert.equal(r.grund, "gekuendigt");
    assert.equal(stripeAufrufe.length, 0);
  });

  await t.test("Die Erinnerung (echter Durchgang): ein gekuendigtes Konto liest das Ende — im Messenger und per Mail", async (u) => {
    // Derselbe Durchgang laeuft in tests/aboPause.test.mjs, und er nimmt alle Konten.
    u.after(await pausenDurchgangExklusiv());
    const chat = 7_600_000_000 + Math.floor(Math.random() * 99_999_999);
    const mitMessenger = await konto({ pause: { ab: -40, bis: 3 }, gekuendigt: true, telegramChat: chat });
    const ohneMessenger = await konto({ pause: { ab: -40, bis: 3 }, gekuendigt: true });
    PZ.probezeitCacheLeeren();
    const zehnUhr = new Date(mitternacht(heute).getTime() + 10 * 3_600_000);
    telegram = [];
    mails = [];
    process.env.RESEND_API_KEY = "re_test_abo_kuendigung";
    try {
      const r = await ER.pruefePauseErinnerungen({ COACH_PROBEZEIT_AKTIV: "1" }, zehnUhr);
      const an = telegram.filter((x) => x.methode === "sendMessage" && x.rumpf.chat_id === chat);
      assert.equal(an.length, 1, JSON.stringify(r));
      assert.match(an[0].rumpf.text, /ist deine Pause vorbei/);
      assert.match(an[0].rumpf.text, /Dein Abo ist gekündigt und endet am \d\d\.\d\d\.\d{4} — belastet wird nichts mehr/);
      assert.doesNotMatch(an[0].rumpf.text, /Zahlung|CHF/);
      const mail = mails.find((m) => [m.to].flat().some((x) => String(x).includes(ohneMessenger.id)));
      assert.ok(mail, `keine Mail an das Konto ohne Messenger (${JSON.stringify(r)})`);
      assert.match(mail.text, /gekündigt/);
      assert.doesNotMatch(mail.text, new RegExp(`Zahlung|${MONATSPREIS}`));
    } finally {
      delete process.env.RESEND_API_KEY;
    }
    assert.equal(
      mails.some((m) => [m.to].flat().some((x) => String(x).includes(mitMessenger.id))),
      false,
      "wer einen Messenger hat, bekommt keine Mail",
    );
  });

  await t.test("Der Abschnitt auf /abo (gerendert): Ende statt Zahlung, und eine Ablehnung steht da statt eines Knopfs, der nichts tut", async () => {
    const { execFileSync } = await import("node:child_process");
    const { fileURLToPath } = await import("node:url");
    const html = JSON.parse(
      execFileSync(process.execPath, ["--import", "tsx", "tests/aboPauseAbschnittRender.mjs"], {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        maxBuffer: 10 * 1024 * 1024,
      }),
    );
    const text = (h) => h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    assert.ok(text(html.offen).includes(`Nächste Zahlung am 11.02.2027 (${MONATSPREIS})`), "der Gegenfall");
    assert.match(text(html.gekuendigt), /Pausiert bis 03\.02\.2027\..* Dein Abo ist gekündigt und endet am 11\.02\.2027 — belastet wird nichts mehr\./);
    assert.doesNotMatch(text(html.gekuendigt), /Nächste Zahlung/);
    assert.match(text(html.gekuendigtAktivieren), /Ab sofort läuft dein Abo wieder\. Dein Abo ist gekündigt und endet am 09\.12\.2026/);
    assert.match(text(html.gekuendigtAktivieren), /Ja, aktivieren/);
    const ohneTage = text(html.gekuendigtOhneTageAktivieren);
    assert.ok(ohneTage.includes(P.PAUSE_ABLEHNUNG_TEXT["gekuendigt-ohne-tage"]), ohneTage);
    assert.doesNotMatch(ohneTage, /Abo wieder aktivieren|Ja, aktivieren/, "kein Knopf, der wieder nur hierher fuehrt");
  });

  await t.test("Zurueck aus dem Kundenportal: /abo holt den Stand frisch, sonst nicht", async () => {
    const k = await konto();
    const gespeichert = await repo.leseAbo(k.id);
    assert.equal(gespeichert.kuendigt, false);
    neuesteSub = {
      id: k.subId,
      status: "active",
      customer: `cus_${k.id.slice(0, 8)}`,
      cancel_at_period_end: false,
      cancel_at: k.ende.getTime() / 1000,
      items: { data: [{ current_period_end: k.ende.getTime() / 1000, price: { id: "price_m" } }] },
      metadata: { userId: k.id },
    };
    try {
      stripeAufrufe.length = 0;
      const ohneGrund = await AG.gleicheAboAb(k.id, gespeichert, false);
      assert.equal(stripeAufrufe.length, 0, "ohne Anlass fragt /abo Stripe nicht");
      assert.equal(ohneGrund.kuendigt, false);

      const frisch = await AG.gleicheAboAb(k.id, gespeichert, true);
      assert.equal(stripeAufrufe.filter((x) => x.methode === "list").length, 1);
      assert.equal(frisch.kuendigt, true);
      assert.equal((await repo.leseAbo(k.id)).kuendigt, true, "und ueber denselben Weg wie der Webhook gespeichert");
    } finally {
      neuesteSub = null;
    }
    // Die Seite gibt die Rueckkehr aus dem Portal als Anlass weiter.
    const seite = readFileSync(new URL("../app/abo/page.tsx", import.meta.url), "utf8");
    assert.match(seite, /gleicheAboAb\([^)]*suche\.portal === "1"/);
  });
});
