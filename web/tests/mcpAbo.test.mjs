// Das MCP-Abo: die Zugangsregel (lib/mcp/zugang.ts) Fall fuer Fall und die
// Weiche im Stripe-Webhook (lib/stripeWebhook.ts).
//
// Der wichtigste Fall steht oben: ein MCP-Abo darf NIE in die Spalten des
// Coachs geraten. Dort schaltete es den Coach fuer 9 statt 39 CHF frei — und
// rund 30 Stellen lesen diese Spalten als "der Coach darf arbeiten".
import { test } from "node:test";
import assert from "node:assert/strict";

delete process.env.COACH_PROBEZEIT_AKTIV;
for (const n of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR", "STRIPE_PRICE_MCP_MONAT", "STRIPE_PRICE_MCP_JAHR"]) delete process.env[n];

const { verarbeiteStripeEvent } = await import("../lib/stripeWebhook.ts");
const { istMcpSubscription } = await import("../lib/abo.ts");
const { mcpZugangLage, mcpErlaubt, mcpSperrtext, coachSchliesstEin, doppeltBezahlt, MCP_PROBE_TAGE, MCP_PREISE } = await import("../lib/mcp/zugang.ts");
const { holeNeuesteSubscription, setzeStripeClientFuerTest } = await import("../lib/stripe.ts");

const PREISE = { monat: "price_m", jahr: "price_j" };
const MCP = { monat: "price_mcp_m", jahr: "price_mcp_j" };
const SEK = 1_800_000_000;

function attrappen(extra = {}) {
  const aufrufe = [];
  const deps = {
    preise: PREISE,
    mcpPreise: MCP,
    beansprucheUpdate: async () => true,
    gibUpdateFrei: async () => {},
    holeSubscription: async (id) => ({ id, status: "active", customer: "cus_1", items: { data: [{ current_period_end: SEK, price: { id: MCP.monat } }] }, metadata: { userId: "u1" } }),
    findeUserIdZuStripeCustomer: async () => null,
    setzeStripeCustomerId: async () => {},
    setzeAboZustand: async (u, z) => {
      aufrufe.push(["coach", u, z]);
      return "geschrieben";
    },
    setzeMcpAboZustand: async (u, z) => {
      aufrufe.push(["mcp", u, z]);
      return "geschrieben";
    },
    merkeErsteZahlung: async (u) => aufrufe.push(["erstzahlung", u]),
    holeEmpfehlungZurueck: async () => 0,
    meldeZahlungsverzug: async () => {
      aufrufe.push(["verzug"]);
      return { status: "gesendet", grund: "" };
    },
    merkeZahlung: async (z) => aufrufe.push(["zahlung", z]),
    ...extra,
  };
  return { deps, aufrufe };
}

const sub = (preis, metadata = { userId: "u1" }, status = "active") => ({
  id: "sub_1",
  status,
  customer: "cus_1",
  items: { data: [{ current_period_end: SEK, price: { id: preis } }] },
  metadata,
});

test("eine MCP-Subscription geht nach mcp_konten, NIE in die Spalten des Coachs", async () => {
  const { deps, aufrufe } = attrappen();
  const r = await verarbeiteStripeEvent({ id: "evt_1", type: "customer.subscription.updated", created: SEK, data: { object: sub(MCP.monat) } }, deps);
  assert.equal(r.ok, true);
  assert.deepEqual(aufrufe.map((a) => a[0]), ["mcp"]);
  assert.equal(aufrufe[0][2].plan, "monat");
  assert.equal(aufrufe[0][2].status, "active");
});

test("am Metadatum erkannt, auch wenn die MCP-Preise in der Umgebung fehlen", async () => {
  const { deps, aufrufe } = attrappen({ mcpPreise: { monat: null, jahr: null } });
  await verarbeiteStripeEvent({ id: "evt_2", type: "customer.subscription.created", created: SEK, data: { object: sub("price_unbekannt", { userId: "u1", produkt: "mcp" }) } }, deps);
  assert.deepEqual(aufrufe.map((a) => a[0]), ["mcp"]);
  // Ohne Schreibweg wird sie uebergangen — aber auch dann nicht als Coach-Abo.
  const ohne = attrappen({ setzeMcpAboZustand: undefined });
  const r = await verarbeiteStripeEvent({ id: "evt_3", type: "customer.subscription.created", created: SEK, data: { object: sub(MCP.jahr) } }, ohne.deps);
  assert.match(r.ergebnis, /MCP-Subscription, aber kein Schreibweg/);
  assert.deepEqual(ohne.aufrufe, []);
});

test("ein Coach-Abo laeuft wie bisher", async () => {
  const { deps, aufrufe } = attrappen();
  await verarbeiteStripeEvent({ id: "evt_4", type: "customer.subscription.updated", created: SEK, data: { object: sub(PREISE.monat) } }, deps);
  assert.deepEqual(aufrufe.map((a) => a[0]), ["coach"]);
});

test("bezahlte MCP-Rechnung: in die Bilanz als mcp-monat, keine Empfehlungspraemie", async () => {
  const { deps, aufrufe } = attrappen();
  await verarbeiteStripeEvent(
    { id: "evt_5", type: "invoice.paid", created: SEK, data: { object: { id: "in_1", subscription: "sub_1", amount_paid: 900, currency: "chf", billing_reason: "subscription_create" } } },
    deps,
  );
  const namen = aufrufe.map((a) => a[0]);
  assert.ok(namen.includes("mcp"));
  assert.ok(!namen.includes("erstzahlung"), "die Praemie gilt dem Coach-Abo");
  const zahlung = aufrufe.find((a) => a[0] === "zahlung")[1];
  assert.equal(zahlung.plan, "mcp-monat");
  assert.equal(zahlung.betragRappen, 900);
});

test("fehlgeschlagene MCP-Zahlung: keine Coach-Verzug-Mail", async () => {
  const { deps, aufrufe } = attrappen({
    holeSubscription: async () => sub(MCP.monat, { userId: "u1" }, "past_due"),
  });
  await verarbeiteStripeEvent(
    { id: "evt_6", type: "invoice.payment_failed", created: SEK, data: { object: { id: "in_2", subscription: "sub_1", amount_due: 900, hosted_invoice_url: "https://invoice.stripe.com/x" } } },
    deps,
  );
  assert.ok(!aufrufe.some((a) => a[0] === "verzug"));
});

test("istMcpSubscription: Preis oder Metadatum", () => {
  assert.equal(istMcpSubscription(sub(MCP.jahr), MCP), true);
  assert.equal(istMcpSubscription(sub("price_x", { produkt: "mcp" }), {}), true);
  assert.equal(istMcpSubscription(sub(PREISE.monat), MCP), false);
  assert.equal(istMcpSubscription(sub(PREISE.monat), {}), false);
});

test("der Abgleich auf /abo nimmt die neueste COACH-Subscription, nie die des MCP", async (t) => {
  process.env.STRIPE_SECRET_KEY = "sk_test";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  process.env.STRIPE_PRICE_MONAT = PREISE.monat;
  process.env.STRIPE_PRICE_JAHR = PREISE.jahr;
  process.env.STRIPE_PRICE_MCP_MONAT = MCP.monat;
  t.after(() => {
    for (const n of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR", "STRIPE_PRICE_MCP_MONAT"]) delete process.env[n];
    setzeStripeClientFuerTest(null);
  });
  const neu = { ...sub(MCP.monat), id: "sub_mcp" };
  const coach = { ...sub(PREISE.jahr), id: "sub_coach" };
  setzeStripeClientFuerTest({ subscriptions: { list: async () => ({ data: [neu, coach] }) } }, "sk_test");
  assert.equal((await holeNeuesteSubscription("cus_1", { ohneMcp: true })).id, "sub_coach");
  assert.equal((await holeNeuesteSubscription("cus_1")).id, "sub_mcp", "ohne Option wie bisher die neueste");
});

// ── Zugangsregel ─────────────────────────────────────────────────────────────

const JETZT = new Date("2026-11-16T10:00:00Z");
const tage = (n) => new Date(JETZT.getTime() - n * 86_400_000);

test("Schalter aus: der MCP ist offen", () => {
  assert.equal(mcpZugangLage({ coach: null, konto: null, schalter: false, jetzt: JETZT }).status, "offen");
});

test("im Coach inbegriffen: Abo, laufende Probezeit, Freischaltung — nicht Pause, nicht abgelaufen", () => {
  for (const s of ["abo", "laeuft", "freigeschaltet"]) assert.equal(coachSchliesstEin({ status: s }), true, s);
  for (const s of ["pausiert", "abgelaufen", "keine-einrichtung"]) assert.equal(coachSchliesstEin({ status: s }), false, s);
  assert.equal(mcpZugangLage({ coach: { status: "laeuft" }, konto: null, schalter: true, jetzt: JETZT }).status, "coach");
});

test("eigene Probezeit: Tag 1 bis 7 laeuft, Tag 8 ist vorbei", () => {
  const lage = (n) => mcpZugangLage({ coach: null, konto: { probeAb: tage(n), aboStatus: null, aboBis: null, aboPlan: null, aboKuendigt: false }, timezone: "Europe/Zurich", schalter: true, jetzt: JETZT });
  assert.equal(MCP_PROBE_TAGE, 7);
  assert.equal(lage(0).status, "probe");
  assert.equal(lage(0).tag, 1);
  assert.equal(lage(6).status, "probe");
  assert.equal(lage(6).verbleibend, 0);
  assert.equal(lage(7).status, "abgelaufen");
  assert.equal(mcpErlaubt(lage(7)), false);
  assert.equal(mcpZugangLage({ coach: null, konto: null, schalter: true, jetzt: JETZT }).status, "neu");
  assert.equal(mcpErlaubt({ status: "neu" }), true, "die Probezeit beginnt mit dem ersten Gebrauch");
});

test("MCP-Abo: aktiv bis zum Periodenende plus Kulanz, dann vorbei", () => {
  const konto = (bis, status = "active") => ({ probeAb: tage(30), aboStatus: status, aboBis: bis, aboPlan: "jahr", aboKuendigt: false });
  assert.equal(mcpZugangLage({ coach: null, konto: konto(new Date(JETZT.getTime() + 86_400_000)), schalter: true, jetzt: JETZT }).status, "abo");
  assert.equal(mcpZugangLage({ coach: null, konto: konto(tage(10)), schalter: true, jetzt: JETZT }).status, "abgelaufen");
  assert.equal(mcpZugangLage({ coach: null, konto: konto(new Date(JETZT.getTime() + 86_400_000), "canceled"), schalter: true, jetzt: JETZT }).status, "abgelaufen");
});

test("doppelt bezahlt: nur neben einem dauerhaften Coach — nie in der Probezeit, nie bei gekuendigtem Abo", () => {
  const mcp = (kuendigt = false, status = "active") => ({
    probeAb: tage(30),
    aboStatus: status,
    aboBis: new Date(JETZT.getTime() + 20 * 86_400_000),
    aboPlan: "monat",
    aboKuendigt: kuendigt,
  });
  const coachAbo = (kuendigt = false) => ({ status: "abo", abo: { kuendigt } });
  assert.equal(doppeltBezahlt(coachAbo(), mcp(), JETZT), true);
  assert.equal(doppeltBezahlt({ status: "freigeschaltet", bis: null }, mcp(), JETZT), true, "dauerhaft freigeschaltet");
  assert.equal(doppeltBezahlt(coachAbo(), mcp(true), JETZT), false, "das kleine Abo ist schon gekuendigt");
  assert.equal(doppeltBezahlt(coachAbo(true), mcp(), JETZT), false, "der Coach endet — danach braucht er das kleine Abo wieder");
  assert.equal(doppeltBezahlt({ status: "laeuft" }, mcp(), JETZT), false, "nach der Coach-Probezeit braucht er es vielleicht");
  assert.equal(doppeltBezahlt({ status: "freigeschaltet", bis: "2026-12-31" }, mcp(), JETZT), false, "Freischaltung auf Zeit");
  assert.equal(doppeltBezahlt({ status: "pausiert" }, mcp(), JETZT), false, "in der Pause ist es nicht inbegriffen");
  assert.equal(doppeltBezahlt(coachAbo(), null, JETZT), false);
  assert.equal(doppeltBezahlt(coachAbo(), mcp(false, "canceled"), JETZT), false);
  const lage = mcpZugangLage({ coach: coachAbo(), konto: mcp(), schalter: true, jetzt: JETZT });
  assert.equal(lage.status, "coach");
  assert.equal(lage.doppelt, true);
  assert.equal(mcpZugangLage({ coach: { status: "laeuft" }, konto: mcp(), schalter: true, jetzt: JETZT }).doppelt, false);
});

test("/abo und /ki zeigen den Hinweis aus derselben Regel", async () => {
  const { readFileSync } = await import("node:fs");
  const abo = readFileSync(new URL("../app/abo/page.tsx", import.meta.url), "utf8");
  assert.match(abo, /doppeltBezahlt\(lage, await leseMcpKonto\(user\.sub\)\)/);
  assert.match(abo, /\{doppelt && \(/);
  const ki = readFileSync(new URL("../app/ki/page.tsx", import.meta.url), "utf8");
  assert.match(ki, /lage\.status === "coach" && lage\.doppelt/);
  assert.doesNotMatch(ki, /der MCP/, "kein Fachwort auf der Seite");
});

test("der Sperrtext nennt Preise und den Weg, keine Interna", () => {
  const t = mcpSperrtext({ status: "abgelaufen", endetAm: "2026-11-10", text: "" }, "https://app.sniixx.com");
  assert.match(t, new RegExp(`${MCP_PREISE.monat.chf} CHF im Monat oder ${MCP_PREISE.jahr.chf} CHF im Jahr`));
  assert.match(t, /app\.sniixx\.com\/ki/);
  assert.match(t, /10\.11\.2026/);
});

test("AGB 5c nennen genau die Preise und die Probezeit des Codes", async () => {
  const { readFileSync } = await import("node:fs");
  const agb = readFileSync(new URL("../content/agb.md", import.meta.url), "utf8");
  const abschnitt = agb.slice(agb.indexOf("## 5c."), agb.indexOf("## 6."));
  assert.ok(abschnitt.length > 200, "Abschnitt 5c fehlt");
  assert.match(abschnitt, new RegExp(`${MCP_PREISE.monat.chf} CHF pro Monat`));
  assert.match(abschnitt, new RegExp(`${MCP_PREISE.jahr.chf} CHF pro Jahr`));
  assert.match(abschnitt, new RegExp(`${MCP_PROBE_TAGE} Tage kostenlos`));
  for (const name of [MCP_PREISE.monat.name, MCP_PREISE.jahr.name]) assert.ok(abschnitt.includes(name), `${name} fehlt in den AGB`);
});

test("nach der Coach-Probezeit: der Satz sagt, wohin neue Daten gehen und was die App zeigt", async () => {
  const { probezeitText } = await import("../lib/probezeit.ts");
  const { mcpBrauchtSync } = await import("../lib/mcp/zugang.ts");
  const lage = { status: "abgelaufen", seitTagen: 20, syncLaeuft: false, syncBis: "2026-11-02" };
  // Die App zeigt in beiden Faellen den Stand bis zum Ende des Syncs (lib/sichtgrenze.ts):
  // das Abo fuer KI-Apps schaltet in der App nichts frei.
  assert.match(probezeitText(lage), /der Sync ruht\. Hier siehst du den Stand bis 02\.11\.2026\.$/);
  assert.match(probezeitText(lage, { syncFuerKiApps: true }), /Neue Daten gehen nur noch an deine KI-App, hier siehst du den Stand bis 02\.11\.2026\.$/);
  for (const s of ["abo", "probe"]) assert.equal(mcpBrauchtSync({ status: s }), true, s);
  for (const s of ["neu", "abgelaufen", "coach", "offen"]) assert.equal(mcpBrauchtSync({ status: s }), false, s);
  const { readFileSync } = await import("node:fs");
  for (const seite of ["../app/page.tsx", "../app/abo/page.tsx"]) {
    const text = readFileSync(new URL(seite, import.meta.url), "utf8");
    assert.match(text, /probezeitText\([^)]*\{ syncFuerKiApps \}\)/, `${seite}: der Satz kennt den Sync für KI-Apps nicht`);
  }
});
