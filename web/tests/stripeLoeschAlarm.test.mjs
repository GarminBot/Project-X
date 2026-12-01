// Konto geloescht, Stripe-Kunde nicht: der Betreiber muss es erfahren, mit
// der Kundennummer (Chlauslauf-Audit, 01.12.2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { meldeStripeLoeschung } = await import("../lib/stripeLoeschAlarm.ts");

test("ein gescheitertes Loeschen geht als Alarm mit der Kundennummer an den Betreiber", async () => {
  const alarme = [];
  const alarm = async (art, text) => (alarme.push({ art, text }), true);
  assert.equal(await meldeStripeLoeschung("cus_123", { ok: true }, alarm), false);
  assert.equal(alarme.length, 0, "geklappt heisst kein Alarm");
  assert.equal(await meldeStripeLoeschung("cus_456", { ok: false, fehler: "Stripe antwortet 500" }, alarm), true);
  assert.equal(alarme.length, 1);
  assert.match(alarme[0].art, /cus_456/, "je Kunde eine eigene Art");
  assert.match(alarme[0].text, /cus_456/);
  assert.match(alarme[0].text, /Stripe antwortet 500/);
  // Auch ein kaputter Alarm laesst die Loeschung stehen.
  assert.equal(await meldeStripeLoeschung("cus_789", { ok: false }, async () => { throw new Error("weg"); }), true);
});

test("Verdrahtung: loescheKontoUeberall wertet das Ergebnis von loescheStripeKunde aus", () => {
  const k = readFileSync(new URL("../lib/supabase/konto.ts", import.meta.url), "utf8");
  assert.match(k, /await meldeStripeLoeschung\(customerId, await loescheStripeKunde\(customerId\)/);
  assert.doesNotMatch(k, /^\s*await loescheStripeKunde\(customerId\);/m, "das Ergebnis wird wieder verworfen");
});
