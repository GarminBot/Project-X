// Was die Kasse anbietet — und dass der Code TWINT nicht selbst aussperrt (18.10.2026).
//
// Anlass: ein Athlet schloss am 11.10.2026 ab und sah kein TWINT, obwohl die
// Website es nannte. Am Code lag es nicht; was Stripe anbietet, entscheidet
// das Konto. Zwei Zusagen halten das fest:
//   1. Die Checkout-Sitzung legt KEINE Zahlungsarten fest. Ein
//      payment_method_types: ["card"] sperrte TWINT still aus — die Seite
//      saehe gleich aus, nur TWINT fehlte.
//   2. /admin/technik liest Freischaltung, Standard-Konfiguration und die
//      letzten Sitzungen aus Stripe (leseKassenLage) und wirft dabei nie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { erstelleCheckoutUrl, kassenLageAus, leseKassenLage, setzeStripeClientFuerTest, zahlungsartName } from "../lib/stripe.ts";

async function mitStripeUmgebung(fn) {
  const werte = {
    STRIPE_SECRET_KEY: "sk_test_kasse",
    STRIPE_WEBHOOK_SECRET: "whsec_x",
    STRIPE_PRICE_MONAT: "price_m",
    STRIPE_PRICE_JAHR: "price_j",
    APP_URL: "https://app.sniixx.com",
  };
  const alt = {};
  for (const [k, v] of Object.entries(werte)) {
    alt[k] = process.env[k];
    process.env[k] = v;
  }
  try {
    return await fn(werte.STRIPE_SECRET_KEY);
  } finally {
    setzeStripeClientFuerTest(null);
    for (const k of Object.keys(werte)) {
      if (alt[k] === undefined) delete process.env[k];
      else process.env[k] = alt[k];
    }
  }
}

const an = { available: true, display_preference: { overridable: true, preference: "on", value: "on" } };
const aus = { available: true, display_preference: { overridable: true, preference: "off", value: "off" } };
const gesperrt = { available: false, display_preference: { overridable: true, preference: "on", value: "on" } };

test("die Checkout-Sitzung legt keine Zahlungsarten fest — sonst fehlt TWINT still", async () => {
  await mitStripeUmgebung(async (schluessel) => {
    const gesehen = [];
    setzeStripeClientFuerTest(
      { checkout: { sessions: { create: async (params) => (gesehen.push(params), { url: "https://checkout.stripe.com/x" }) } } },
      schluessel,
    );
    await erstelleCheckoutUrl({ userId: "u1", customerId: "cus_1", plan: "monat", trialTage: 0 });
    await erstelleCheckoutUrl({ userId: "u1", customerId: "cus_1", plan: "jahr", trialTage: 12 });
    assert.equal(gesehen.length, 2);
    for (const p of gesehen) {
      assert.equal(p.payment_method_types, undefined, "payment_method_types gesetzt — Checkout bietet dann nur noch diese an");
      assert.equal(p.payment_method_configuration, undefined, "eine eigene Konfiguration umgeht die Standard-Konfiguration, in der TWINT eingeschaltet ist");
      assert.equal(p.mode, "subscription");
      assert.equal(p.currency, undefined, "die Waehrung kommt aus dem Preis (CHF) — TWINT gibt es nur in CHF");
    }
  });
});

test("kassenLageAus: TWINT verfuegbar und an heisst eingeschaltet", () => {
  const lage = kassenLageAus({
    freischaltung: "active",
    konfigurationen: [
      { id: "pmc_1", object: "payment_method_configuration", active: true, is_default: true, livemode: true, name: "Standard", parent: null, application: null, card: an, twint: an, link: an, klarna: aus, ideal: gesperrt },
    ],
    sitzungen: [{ created: 1792146420, status: "complete", payment_method_types: ["card", "link", "twint"] }],
  });
  assert.equal(lage.twintFreischaltung, "active");
  assert.equal(lage.twintEingeschaltet, true);
  assert.deepEqual(lage.eingeschaltet.sort(), ["card", "link", "twint"], "nur verfuegbar UND an zaehlt; id, name, livemode sind keine Zahlungsarten");
  assert.equal(lage.sitzungen.length, 1);
  assert.equal(lage.sitzungen[0].am.toISOString(), new Date(1792146420 * 1000).toISOString());
  assert.deepEqual(lage.sitzungen[0].angeboten, ["card", "link", "twint"]);
});

test("kassenLageAus: TWINT ausstehend, ausgeschaltet oder ohne Standard-Konfiguration", () => {
  const ausstehend = kassenLageAus({
    freischaltung: "pending",
    konfigurationen: [{ is_default: true, active: true, card: an, twint: gesperrt }],
    sitzungen: [],
  });
  assert.equal(ausstehend.twintFreischaltung, "pending");
  assert.equal(ausstehend.twintEingeschaltet, false, "nicht verfuegbar ist nicht eingeschaltet, auch wenn die Vorliebe 'an' ist");

  const ausgeschaltet = kassenLageAus({ freischaltung: "active", konfigurationen: [{ is_default: true, active: true, card: an, twint: aus }], sitzungen: [] });
  assert.equal(ausgeschaltet.twintEingeschaltet, false);

  const keine = kassenLageAus({ freischaltung: undefined, konfigurationen: [{ is_default: false, active: true, twint: an }], sitzungen: [] });
  assert.equal(keine.twintEingeschaltet, null, "ohne Standard-Konfiguration ist unbekannt, was Checkout nimmt");
  assert.equal(keine.twintFreischaltung, "unbekannt");
});

test("leseKassenLage fragt nur lesend ab und wirft nie", async () => {
  await mitStripeUmgebung(async (schluessel) => {
    const aufrufe = [];
    setzeStripeClientFuerTest(
      {
        accounts: { retrieveCurrent: async (_p, o) => (aufrufe.push(["konto", o]), { capabilities: { twint_payments: "active" } }) },
        paymentMethodConfigurations: { list: async (_p, o) => (aufrufe.push(["konfiguration", o]), { data: [{ is_default: true, active: true, card: an, twint: an }] }) },
        checkout: { sessions: { list: async (p, o) => (aufrufe.push(["sitzungen", o, p]), { data: [{ created: 1792146420, status: "complete", payment_method_types: ["card", "twint"] }] }) } },
      },
      schluessel,
    );
    const lage = await leseKassenLage();
    assert.equal(lage.ok, true);
    assert.equal(lage.twintEingeschaltet, true);
    assert.deepEqual(lage.sitzungen[0].angeboten, ["card", "twint"]);
    assert.equal(aufrufe.length, 3);
    for (const [, opts] of aufrufe) assert.equal(opts?.maxNetworkRetries, 0, "eine Anzeige wiederholt nicht — die Admin-Seite soll nicht haengen");

    setzeStripeClientFuerTest(
      {
        accounts: { retrieveCurrent: async () => Promise.reject(new Error("Netz weg")) },
        paymentMethodConfigurations: { list: async () => ({ data: [] }) },
        checkout: { sessions: { list: async () => ({ data: [] }) } },
      },
      schluessel,
    );
    const fehler = await leseKassenLage();
    assert.equal(fehler.ok, false);
    assert.match(fehler.grund, /Netz weg/);
  });
  // Ohne Schluessel: ehrlich "nicht eingerichtet", kein Wurf — und kein Netz.
  const alt = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    const ohne = await leseKassenLage();
    assert.equal(ohne.ok, false);
    assert.match(ohne.grund, /nicht eingerichtet/);
  } finally {
    if (alt !== undefined) process.env.STRIPE_SECRET_KEY = alt;
  }
});

test("die Namen an der Kasse", () => {
  assert.equal(zahlungsartName("twint"), "TWINT");
  assert.equal(zahlungsartName("card"), "Karte");
  assert.equal(zahlungsartName("etwas_neues"), "etwas_neues", "Unbekanntes bleibt sichtbar statt zu verschwinden");
});
