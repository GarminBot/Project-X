// Kein zweites Abo, keine doppelte Zahlung (15.09.2026).
//
// Zwei Zusagen: (1) mit laufendem Abo fuehrt "Weiter zur Zahlung" NICHT zu
// Stripe, sondern zurueck auf /abo mit einer Erklaerung; (2) ein Doppelklick
// erzeugt EINE Checkout-Sitzung, weil der Aufruf einen Idempotency-Key traegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aboAktiv } from "../lib/abo.ts";
import { erstelleCheckoutUrl, setzeStripeClientFuerTest } from "../lib/stripe.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (p) =>
  lies(p)
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");

test("die Aktion prueft das laufende Abo, BEVOR eine Checkout-Sitzung entsteht", () => {
  const src = ohneKommentare("../lib/aboActions.ts");
  const pruefung = src.indexOf('if (aboAktiv(abo)) zurueck("schon-aktiv");');
  const checkout = src.indexOf("erstelleCheckoutUrl({");
  assert.ok(pruefung >= 0, "die Pruefung fehlt");
  assert.ok(checkout >= 0, "der Checkout-Aufruf fehlt");
  assert.ok(pruefung < checkout, "die Pruefung muss VOR dem Checkout stehen");
  // Der Rueckweg hat einen Text — sonst landet der Athlet auf /abo ohne Erklaerung.
  assert.match(lies("../lib/aboActions.ts"), /"schon-aktiv"/);
  assert.match(lies("../app/abo/page.tsx"), /"schon-aktiv":\s*\n?\s*"[^"]*doppelt abgebucht/);
});

test("aboAktiv: genau die Zustaende, in denen ein zweites Abo eine Doppelzahlung waere", () => {
  const morgen = new Date(Date.now() + 24 * 3600 * 1000);
  assert.equal(aboAktiv({ status: "active", bis: morgen }), true);
  assert.equal(aboAktiv({ status: "trialing", bis: morgen }), true, "in der Testphase laeuft das Abo — ein zweites waere doppelt");
  assert.equal(aboAktiv({ status: "past_due", bis: morgen }), true, "im Verzug gilt der Zugang noch — kein zweites Abo daneben");
  assert.equal(aboAktiv({ status: "canceled", bis: morgen }), false, "ein gekuendigtes Abo darf neu abgeschlossen werden");
  assert.equal(aboAktiv(null), false);
  const vorZehnTagen = new Date(Date.now() - 10 * 24 * 3600 * 1000);
  assert.equal(aboAktiv({ status: "active", bis: vorZehnTagen }), false, "nach Kulanz plus Frist ist ein neuer Abschluss richtig");
});

async function mitStripeStub(fn) {
  const alt = {};
  const werte = {
    STRIPE_SECRET_KEY: "sk_test_x",
    STRIPE_WEBHOOK_SECRET: "whsec_x",
    STRIPE_PRICE_MONAT: "price_m",
    STRIPE_PRICE_JAHR: "price_j",
    APP_URL: "https://sniixx.com",
  };
  for (const [k, v] of Object.entries(werte)) {
    alt[k] = process.env[k];
    process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    setzeStripeClientFuerTest(null);
    for (const k of Object.keys(werte)) {
      if (alt[k] === undefined) delete process.env[k];
      else process.env[k] = alt[k];
    }
  }
}

test("der Checkout-Aufruf traegt einen Idempotency-Key aus Konto, Plan und Minute", async () => {
  await mitStripeStub(async () => {
    const gesehen = [];
    setzeStripeClientFuerTest(
      {
        checkout: {
          sessions: {
            create: async (params, opts) => {
              gesehen.push({ params, opts });
              return { url: "https://checkout.stripe.com/x" };
            },
          },
        },
      },
      // Derselbe Schluessel wie im Stub-Env: stripeClient() baut sonst bei
      // abweichendem Schluessel einen ECHTEN Client und ruft Stripe (401).
      process.env.STRIPE_SECRET_KEY ?? "sk_test",
    );
    await erstelleCheckoutUrl({ userId: "u1", customerId: "cus_1", plan: "monat", trialTage: 0 });
    await erstelleCheckoutUrl({ userId: "u1", customerId: "cus_1", plan: "monat", trialTage: 0 });
    await erstelleCheckoutUrl({ userId: "u1", customerId: "cus_1", plan: "jahr", trialTage: 0 });
    await erstelleCheckoutUrl({ userId: "u2", customerId: "cus_2", plan: "monat", trialTage: 0 });
    const keys = gesehen.map((g) => g.opts?.idempotencyKey);
    for (const k of keys) assert.match(k ?? "", /^checkout-u[12]-(monat|jahr)-\d+$/, `kein Idempotency-Key: ${k}`);
    assert.equal(keys[0], keys[1], "derselbe Athlet, derselbe Plan, dieselbe Minute — dieselbe Sitzung");
    assert.notEqual(keys[0], keys[2], "ein anderer Plan braucht eine eigene Sitzung");
    assert.notEqual(keys[0], keys[3], "ein anderer Athlet erst recht");
  });
});
