// Der Stripe-Webhook (lib/stripeWebhook.ts, app/api/webhooks/stripe/route.ts).
//
// Erst die Verarbeitung mit Attrappen (welches Ereignis tut was, ohne Netz),
// dann die Regeln gegen die echte lokale Datenbank (einmalig, Reihenfolge,
// Rueckweg ueber die Kundennummer), zuletzt der Handler selbst mit einem
// ECHT signierten Rumpf — der Test-Header kommt aus Stripes eigenem SDK, die
// Pruefung ist dieselbe wie in Produktion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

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
delete process.env.COACH_PROBEZEIT_AKTIV;
for (const n of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR"]) delete process.env[n];

const { verarbeiteStripeEvent, subscriptionIdAusRechnung, RELEVANTE_EREIGNISSE, STRIPE_QUELLE } = await import("../lib/stripeWebhook.ts");

const PREISE = { monat: "price_m", jahr: "price_j" };
const SEK = 1_800_000_000;

function attrappen(ueberschreibungen = {}) {
  const aufrufe = [];
  const merken = (name) => (...args) => {
    aufrufe.push([name, ...args]);
  };
  const deps = {
    preise: PREISE,
    beansprucheUpdate: async (q, id) => {
      aufrufe.push(["beanspruche", q, id]);
      return true;
    },
    gibUpdateFrei: async (q, id) => {
      aufrufe.push(["frei", q, id]);
    },
    holeSubscription: async (id) => {
      aufrufe.push(["hole", id]);
      return { id, status: "active", customer: "cus_geholt", items: { data: [{ current_period_end: SEK, price: { id: "price_j" } }] }, metadata: { userId: "u-geholt" } };
    },
    findeUserIdZuStripeCustomer: async (c) => {
      aufrufe.push(["finde", c]);
      return c === "cus_bekannt" ? "u-kunde" : null;
    },
    setzeStripeCustomerId: async (u, c) => {
      merken("kunde")(u, c);
    },
    setzeAboZustand: async (u, z, stand) => {
      aufrufe.push(["setze", u, z, stand]);
      return "geschrieben";
    },
    // Seit dem 09.09.2026: das Empfehlungsprogramm haengt am selben Webhook.
    // Ohne diese zwei Attrappen sind die neuen Zweige nicht ausfuehrbar.
    merkeErsteZahlung: async (u) => {
      aufrufe.push(["erstzahlung", u]);
    },
    holeEmpfehlungZurueck: async (u, grund) => {
      aufrufe.push(["zurueck", u, grund]);
      return 1;
    },
    // Seit dem 21.09.2026: die Verzug-Mail haengt am selben Webhook.
    meldeZahlungsverzug: async (u, rechnung, zustand) => {
      aufrufe.push(["verzug", u, rechnung, zustand]);
      return { status: "gesendet", grund: "" };
    },
    ...ueberschreibungen,
  };
  return { deps, aufrufe };
}

const ereignis = (type, object, extra = {}) => ({ id: "evt_" + randomUUID(), type, created: SEK - 1000, data: { object }, ...extra });

test("customer.subscription.updated: der Zustand aus dem Ereignis, mit dem Ereignis-Zeitpunkt als Stand, userId aus den Metadaten", async () => {
  const { deps, aufrufe } = attrappen();
  const ev = ereignis("customer.subscription.updated", {
    id: "sub_1",
    status: "active",
    customer: "cus_1",
    cancel_at_period_end: true,
    items: { data: [{ current_period_end: SEK, price: { id: "price_m" } }] },
    metadata: { userId: "u-1" },
  });
  const r = await verarbeiteStripeEvent(ev, deps);
  assert.equal(r.ok, true);
  assert.equal(r.userId, "u-1");
  assert.match(r.ergebnis, /^geschrieben: active \(monat\)/);
  const setze = aufrufe.find((a) => a[0] === "setze");
  assert.equal(setze[1], "u-1");
  assert.deepEqual(setze[2], {
    status: "active",
    bis: new Date(SEK * 1000),
    plan: "monat",
    kuendigt: true,
    subscriptionId: "sub_1",
    customerId: "cus_1",
    // Ohne Pause-Metadaten an der Subscription keine Pause (lib/aboPause.ts).
    pauseAb: null,
    pauseBis: null,
  });
  assert.equal(setze[3].getTime(), ev.created * 1000, "der Stand ist der Zeitpunkt des Ereignisses, nicht jetzt");
  assert.equal(aufrufe.some((a) => a[0] === "hole"), false, "der Zustand steht im Ereignis, nichts wird geholt");
  assert.equal(aufrufe.some((a) => a[0] === "frei"), false);
});

test("ohne userId-Metadatum: Rueckweg ueber die Kundennummer — unbekannter Kunde wird ignoriert, ohne zu schreiben", async () => {
  const { deps, aufrufe } = attrappen();
  const bekannt = await verarbeiteStripeEvent(ereignis("customer.subscription.deleted", { id: "sub_2", status: "canceled", customer: { id: "cus_bekannt" } }), deps);
  assert.equal(bekannt.userId, "u-kunde");
  assert.match(bekannt.ergebnis, /canceled/);

  const { deps: d2, aufrufe: a2 } = attrappen();
  const fremd = await verarbeiteStripeEvent(ereignis("customer.subscription.created", { id: "sub_3", status: "active", customer: "cus_fremd" }), d2);
  assert.equal(fremd.ok, true);
  assert.match(fremd.ergebnis, /kein Konto/);
  assert.equal(a2.some((a) => a[0] === "setze"), false, "nichts geschrieben");
  assert.equal(a2.some((a) => a[0] === "frei"), false, "die Reservierung bleibt — Stripe soll das nicht wiederholen, es aendert nichts");
  assert.ok(aufrufe.length > 0);
});

test("checkout.session.completed: Kunde merken, die Subscription HOLEN statt raten; ohne Subscription nur den Kunden", async () => {
  const { deps, aufrufe } = attrappen();
  const r = await verarbeiteStripeEvent(
    ereignis("checkout.session.completed", { mode: "subscription", client_reference_id: "u-checkout", customer: "cus_c", subscription: "sub_c" }),
    deps,
  );
  assert.equal(r.ok, true);
  assert.equal(r.userId, "u-checkout", "die userId der Sitzung gewinnt vor dem Metadatum der geholten Subscription");
  assert.deepEqual(aufrufe.find((a) => a[0] === "kunde").slice(1), ["u-checkout", "cus_c"]);
  assert.deepEqual(aufrufe.find((a) => a[0] === "hole").slice(1), ["sub_c"]);
  const setze = aufrufe.find((a) => a[0] === "setze");
  assert.equal(setze[2].plan, "jahr");
  assert.ok(Math.abs(setze[3].getTime() - Date.now()) < 5000, "geholt heisst: Stand jetzt");

  const { deps: d2, aufrufe: a2 } = attrappen();
  const ohneSub = await verarbeiteStripeEvent(ereignis("checkout.session.completed", { mode: "subscription", metadata: { userId: "u-x" }, customer: "cus_x" }), d2);
  assert.match(ohneSub.ergebnis, /Kunde gemerkt/);
  assert.equal(a2.some((a) => a[0] === "setze"), false);

  const { deps: d3, aufrufe: a3 } = attrappen();
  const einmalzahlung = await verarbeiteStripeEvent(ereignis("checkout.session.completed", { mode: "payment", customer: "cus_y" }), d3);
  assert.match(einmalzahlung.ergebnis, /keine Abo-Sitzung/);
  assert.equal(a3.some((a) => a[0] === "kunde"), false);
});

test("invoice.paid / payment_failed: Subscription-ID aus der Rechnung (direkt oder unter parent), dann geholt", async () => {
  assert.equal(subscriptionIdAusRechnung({ subscription: "sub_alt" }), "sub_alt");
  assert.equal(subscriptionIdAusRechnung({ parent: { subscription_details: { subscription: { id: "sub_basil" } } } }), "sub_basil");
  assert.equal(subscriptionIdAusRechnung({ parent: { type: "invoice_item_details" } }), null);
  assert.equal(subscriptionIdAusRechnung(null), null);

  const { deps, aufrufe } = attrappen();
  const r = await verarbeiteStripeEvent(ereignis("invoice.payment_failed", { parent: { subscription_details: { subscription: "sub_p" } } }), deps);
  assert.equal(r.ok, true);
  assert.deepEqual(aufrufe.find((a) => a[0] === "hole").slice(1), ["sub_p"]);
  assert.equal(aufrufe.find((a) => a[0] === "setze")[1], "u-geholt");

  const { deps: d2, aufrufe: a2 } = attrappen();
  const ohne = await verarbeiteStripeEvent(ereignis("invoice.paid", { id: "in_1" }), d2);
  assert.match(ohne.ergebnis, /ohne Subscription/);
  assert.equal(a2.some((a) => a[0] === "hole"), false);
});

test("Empfehlung: die erste Zahlung nach der Testphase zählt, die Rechnung über 0 CHF beim Abschluss nicht (28.11.2026)", async () => {
  // Wer waehrend der Probezeit abschliesst (der Normalfall), bekommt bei Stripe
  // eine Testphase mit den restlichen Tagen: zuerst eine Rechnung ueber 0 CHF
  // ("subscription_create"), das erste Geld kommt danach als
  // "subscription_cycle". Bis zum 28.11.2026 zaehlte nur "subscription_create"
  // — der Werber bekam in diesem Normalfall nie etwas.
  const { deps, aufrufe } = attrappen();
  const erstzahlungen = () => aufrufe.filter((a) => a[0] === "erstzahlung");
  await verarbeiteStripeEvent(ereignis("invoice.paid", { id: "in_null", subscription: "sub_t", billing_reason: "subscription_create", amount_paid: 0, currency: "chf" }), deps);
  assert.deepEqual(erstzahlungen(), [], "0 CHF ist keine Zahlung");
  await verarbeiteStripeEvent(ereignis("invoice.paid", { id: "in_echt", subscription: "sub_t", billing_reason: "subscription_cycle", amount_paid: 2900, currency: "chf" }), deps);
  assert.deepEqual(erstzahlungen(), [["erstzahlung", "u-geholt"]]);
});

test("Einladung (28.11.2026): nach der ersten echten Zahlung hängen die Tage an — mit dem Merker an der Subscription nur einmal", async () => {
  // Fynn: erst zahlen, dann 45 Tage. Ob es Tage gibt und wie viele, entscheidet
  // lib/empfehlungen.ts (tests/spezialcode.test.mjs); hier nur die Verdrahtung.
  const gewaehrt = [];
  const gewaehreEinladungsTage = async (u, abo, schon) => {
    gewaehrt.push([u, abo.subscriptionId, schon]);
    return schon ? "Einladungstage hängen schon an" : "15 Einladungstage angehängt";
  };
  const { deps } = attrappen({ gewaehreEinladungsTage });
  await verarbeiteStripeEvent(ereignis("invoice.paid", { id: "in_null", subscription: "sub_e", billing_reason: "subscription_create", amount_paid: 0, currency: "chf" }), deps);
  assert.deepEqual(gewaehrt, [], "0 CHF ist keine Zahlung");
  const r = await verarbeiteStripeEvent(ereignis("invoice.paid", { id: "in_e1", subscription: "sub_e", billing_reason: "subscription_cycle", amount_paid: 2900, currency: "chf" }), deps);
  assert.match(r.ergebnis, /15 Einladungstage angehängt/);
  assert.deepEqual(gewaehrt, [["u-geholt", "sub_e", false]]);

  const { deps: mitMerker } = attrappen({
    gewaehreEinladungsTage,
    holeSubscription: async (id) => ({ id, status: "trialing", customer: "cus_geholt", items: { data: [{ current_period_end: SEK, price: { id: "price_m" } }] }, metadata: { userId: "u-geholt", einladung_tage: "15" } }),
  });
  await verarbeiteStripeEvent(ereignis("invoice.paid", { id: "in_e2", subscription: "sub_e", billing_reason: "subscription_cycle", amount_paid: 2900, currency: "chf" }), mitMerker);
  assert.deepEqual(gewaehrt.at(-1), ["u-geholt", "sub_e", true], "das Metadatum steht schon: nicht noch einmal");
});

test("Preiswechsel (20.11.2026): eine Verlaengerung auf dem alten Jahrespreis bleibt ein Jahresabo — im Konto und in der Bilanz", async () => {
  // Die Umgebung kennt nur noch die neuen Preis-IDs (PREISE oben). Das Abo
  // laeuft noch auf der alten — erkannt am Takt des Preises.
  const zahlungen = [];
  const { deps, aufrufe } = attrappen({
    holeSubscription: async (id) => ({
      id,
      status: "active",
      customer: "cus_alt",
      items: { data: [{ current_period_end: SEK, price: { id: "price_jahr_399", recurring: { interval: "year", interval_count: 1 } } }] },
      metadata: { userId: "u-alt" },
    }),
    merkeZahlung: async (z) => {
      zahlungen.push(z);
    },
  });
  const ev = ereignis("invoice.paid", { id: "in_alt", subscription: "sub_alt", billing_reason: "subscription_cycle", amount_paid: 39900, currency: "chf" });
  const r = await verarbeiteStripeEvent(ev, deps);
  assert.equal(r.ok, true);
  assert.match(r.ergebnis, /^geschrieben: active \(jahr\)/);
  assert.equal(aufrufe.find((a) => a[0] === "setze")[2].plan, "jahr");
  assert.deepEqual(
    zahlungen.map((z) => [z.id, z.art, z.plan, z.betragRappen]),
    [["in_alt", "verlaengerung", "jahr", 39900]],
    "ohne Plan zaehlte die Jahreszahlung im Rohertrag nur einen Monat Modellkosten",
  );
});

test("Einmaligkeit, fremde Typen, Fehler: Reservierung, Ignorieren, Freigabe", async () => {
  // Schon verarbeitet: die Reservierung sagt nein — nichts passiert.
  const { deps, aufrufe } = attrappen({ beansprucheUpdate: async () => false });
  const doppelt = await verarbeiteStripeEvent(ereignis("customer.subscription.updated", { id: "s", status: "active", customer: "c", metadata: { userId: "u" } }), deps);
  assert.match(doppelt.ergebnis, /schon verarbeitet/);
  assert.equal(aufrufe.some((a) => a[0] === "setze"), false);

  // Ein nicht abonnierter Typ wird quittiert, OHNE eine Reservierung anzulegen.
  //
  // Der Stellvertreter war bis zum 09.09.2026 "charge.refunded" — und wanderte
  // mit dem Empfehlungsprogramm in die Liste. Der Test prueft die Vorbedingung
  // deshalb jetzt selbst: sonst faellt er beim naechsten Mal wieder um, statt
  // zu sagen, dass sein Stellvertreter verbrannt ist. "charge.succeeded" liegt
  // am RAND der neuen Familie (charge.* ist seither teilweise abonniert) und
  // ist damit schaerfer als ein beliebiger fremder Typ.
  const FREMD = "charge.succeeded";
  assert.equal(
    RELEVANTE_EREIGNISSE.includes(FREMD),
    false,
    `"${FREMD}" ist inzwischen abonniert — dieser Test braucht einen anderen Stellvertreter, sonst prueft er nichts`,
  );
  const { deps: d2, aufrufe: a2 } = attrappen();
  const fremd = await verarbeiteStripeEvent(ereignis(FREMD, {}), d2);
  assert.equal(fremd.ok, true);
  assert.match(fremd.ergebnis, /nicht abonnierter Typ/);
  assert.equal(a2.length, 0);

  // Ein Fehler beim Schreiben: Reservierung zurueck, ok:false — Stripe wiederholt.
  const { deps: d3, aufrufe: a3 } = attrappen({
    setzeAboZustand: async () => {
      throw new Error("db weg");
    },
  });
  const ev = ereignis("customer.subscription.updated", { id: "s", status: "active", customer: "c", metadata: { userId: "u" } });
  const kaputt = await verarbeiteStripeEvent(ev, d3);
  assert.equal(kaputt.ok, false);
  assert.match(kaputt.fehler, /db weg/);
  assert.deepEqual(a3.find((a) => a[0] === "frei").slice(1), [STRIPE_QUELLE, ev.id]);

  // Ein Subscription-Ereignis ohne Kern ist ein Fehler, kein stilles Ignorieren.
  const { deps: d4 } = attrappen();
  const leer = await verarbeiteStripeEvent(ereignis("customer.subscription.updated", { object: "subscription" }), d4);
  assert.equal(leer.ok, false);

  // Diese Liste ist der einzige Waechter dafuer, WELCHE Ereignisse im
  // Stripe-Dashboard abonniert sein muessen (DEPLOYMENT 12f). Waechst sie,
  // gehoert die Anleitung mitgezogen — sonst kommen die neuen Typen nie an,
  // und zwar ohne jede Fehlermeldung.
  assert.deepEqual([...RELEVANTE_EREIGNISSE], [
    "checkout.session.completed",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
    "charge.refunded",
    "charge.dispute.closed",
  ]);
});

test("DEPLOYMENT 12f nennt jeden Typ, den der Webhook braucht", () => {
  // Ein Typ, der im Dashboard nicht abonniert ist, wird nie zugestellt — und
  // das faellt nirgends auf: kein Fehler, keine leere Antwort, nur eine Praemie,
  // die bei einer Rueckerstattung nicht eingezogen wird. Die Anleitung ist die
  // einzige Stelle, an der der Betreiber das erfaehrt.
  const doku = readFileSync(new URL("../../DEPLOYMENT.md", import.meta.url), "utf8");
  const abschnitt = doku.slice(doku.indexOf("12f"));
  for (const typ of RELEVANTE_EREIGNISSE) {
    assert.ok(abschnitt.includes(typ), `DEPLOYMENT 12f nennt "${typ}" nicht — der Betreiber abonniert ihn nie`);
  }
});

// ── Gegen die echte Datenbank ──────────────────────────────────────────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
// Die Route (fuer den Handler-Test weiter unten) VOR dem ersten Datenbank-Test
// laden: ihr Importbaum (ueber sendeOpsAlarm bis in lib/telegram.ts) braucht
// 9-11 s, und node:test startet einen registrierten Test schon, waehrend das
// Modul an einem spaeteren await haengt. Lief der Import mitten in den ersten
// Verbindungsaufbau, blockierte er ihn ueber das Zeitlimit des Pools (10 s)
// hinaus — "Connection terminated due to connection timeout", seit Wochen
// als wackeliger Test bekannt, am 26.09.2026 durch einen groesseren
// Telegram-Baum durchgehend rot.
const Stripe = (await import("stripe")).default;
const { POST } = await import("../app/api/webhooks/stripe/route.ts");
const TAG = 86_400_000;

async function konto(extra = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `stripe-${randomUUID()}@test.local`, name: "Stripe" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: new Date(Date.now() - 60 * TAG),
    ...extra,
  });
  return u.id;
}

test("repo: aelter ueberschreibt neuer nicht, unbekanntes Konto wird gemeldet, die Kundennummer wird nie geloescht", async (t) => {
  const uid = await konto();
  t.after(async () => db.delete(users).where(eq(users.id, uid)));
  const z = (status, customerId = "cus_" + uid.slice(0, 8)) => ({ status, bis: new Date(Date.now() + 10 * TAG), plan: "monat", kuendigt: false, subscriptionId: "sub_x", customerId });

  assert.equal(await repo.setzeAboZustand(uid, z("active"), new Date("2026-09-08T10:05:00Z")), "geschrieben");
  assert.equal(await repo.setzeAboZustand(uid, z("canceled"), new Date("2026-09-08T10:00:00Z")), "veraltet", "das aeltere Ereignis kommt spaeter an — und verliert");
  assert.equal((await repo.leseAbo(uid)).status, "active");
  assert.equal(await repo.setzeAboZustand(uid, z("canceled"), new Date("2026-09-08T10:05:00Z")), "geschrieben", "gleicher Stand: schreiben (Stripe kann zwei Ereignisse in derselben Sekunde schicken)");
  assert.equal((await repo.leseAbo(uid)).status, "canceled");
  assert.equal(await repo.setzeAboZustand(uid, z("active", null), new Date("2026-09-08T10:06:00Z")), "geschrieben");
  assert.equal((await repo.leseAbo(uid)).customerId, "cus_" + uid.slice(0, 8), "ein Zustand ohne Kunde loescht die Kundennummer nicht");
  assert.equal(await repo.setzeAboZustand(randomUUID(), z("active"), new Date()), "unbekannt");
  assert.equal(await repo.findeUserIdZuStripeCustomer("cus_" + uid.slice(0, 8)), uid);
  assert.equal(await repo.findeUserIdZuStripeCustomer("cus_gibt_es_nicht"), null);
});

test("repo: Reservierung und Freigabe eines Ereignisses", async () => {
  const id = "evt_" + randomUUID();
  assert.equal(await repo.beanspruecheUpdate(STRIPE_QUELLE, id), true);
  assert.equal(await repo.beanspruecheUpdate(STRIPE_QUELLE, id), false, "zweites Mal: schon da");
  await repo.gibUpdateFrei(STRIPE_QUELLE, id);
  assert.equal(await repo.beanspruecheUpdate(STRIPE_QUELLE, id), true, "nach der Freigabe wieder reservierbar — der Retry greift");
  await repo.gibUpdateFrei(STRIPE_QUELLE, id);
});

// ── Der Handler mit einem ECHT signierten Rumpf ────────────────────────────
// (Stripe und POST sind oben geladen, vor dem ersten Datenbank-Test.)

const SECRET = "whsec_test_" + randomUUID().replace(/-/g, "");

function signiert(payload, secret = SECRET, extra = {}) {
  const header = new Stripe("sk_test_platzhalter").webhooks.generateTestHeaderString({ payload, secret, ...extra });
  return new Request("http://test.local/api/webhooks/stripe", { method: "POST", headers: { "stripe-signature": header, "content-type": "application/json" }, body: payload });
}

function subscriptionEreignis(userId, status, created = Math.floor(Date.now() / 1000)) {
  return JSON.stringify({
    id: "evt_" + randomUUID(),
    object: "event",
    type: "customer.subscription.updated",
    created,
    data: {
      object: {
        id: "sub_" + userId.slice(0, 8),
        object: "subscription",
        status,
        customer: "cus_" + userId.slice(0, 8),
        cancel_at_period_end: false,
        items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, price: { id: "price_test_jahr" } }] },
        metadata: { userId },
      },
    },
  });
}

test("Route: 503 ohne Einrichtung, 400 bei falscher Signatur oder altem Zeitstempel, 200 mit Zustand in der Datenbank, Wiederholung wird erkannt", async (t) => {
  const uid = await konto();
  t.after(async () => {
    for (const n of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR"]) delete process.env[n];
    await db.delete(users).where(eq(users.id, uid));
  });

  const payload = subscriptionEreignis(uid, "active");
  assert.equal((await POST(signiert(payload))).status, 503, "ohne Schluessel: Stripe soll spaeter wiederkommen");

  process.env.STRIPE_SECRET_KEY = "sk_test_platzhalter";
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  process.env.STRIPE_PRICE_MONAT = "price_test_monat";
  process.env.STRIPE_PRICE_JAHR = "price_test_jahr";

  assert.equal((await POST(signiert(payload, "whsec_falsch"))).status, 400);
  assert.equal((await POST(signiert(payload, SECRET, { timestamp: Math.floor(Date.now() / 1000) - 600 }))).status, 400, "10 Minuten alt: Wiedereinspielen");
  const ohneHeader = new Request("http://test.local/api/webhooks/stripe", { method: "POST", body: payload });
  assert.equal((await POST(ohneHeader)).status, 400);
  assert.equal((await repo.leseAbo(uid)).status, null, "bis hierhin wurde nichts geschrieben");

  const ok = await POST(signiert(payload));
  assert.equal(ok.status, 200);
  const antwort = await ok.json();
  assert.equal(antwort.ok, true);
  assert.equal(antwort.userId, uid);
  assert.match(antwort.ergebnis, /geschrieben: active \(jahr\)/);
  const gespeichert = await repo.leseAbo(uid);
  assert.equal(gespeichert.status, "active");
  assert.equal(gespeichert.plan, "jahr");
  assert.equal(gespeichert.customerId, "cus_" + uid.slice(0, 8));

  const nochmal = await POST(signiert(payload));
  assert.equal(nochmal.status, 200);
  assert.match((await nochmal.json()).ergebnis, /schon verarbeitet/);

  // Ein aelteres "canceled", das spaeter eintrifft, verliert gegen den neueren Stand.
  const alt = subscriptionEreignis(uid, "canceled", Math.floor(Date.now() / 1000) - 3600);
  const altAntwort = await (await POST(signiert(alt))).json();
  assert.match(altAntwort.ergebnis, /^veraltet/);
  assert.equal((await repo.leseAbo(uid)).status, "active");
});
