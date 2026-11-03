// Helfer fuer tests/finanzen.test.mjs und tests/finanzenRender.mjs — KEIN Test.
//
// Attrappen fuer die zwei Quellen, die /admin/marketing/finanzen bei jedem
// Aufruf von aussen liest: Stripes Buchungsliste (balanceTransactions.list)
// und OpenRouters Verbrauch je Schluessel (GET …/key). Beide antworten wie
// das Original: Stripe neueste zuerst, gefiltert nach created, in Seiten mit
// has_more; OpenRouter mit { data: { usage_monthly } }.

/** Eine Buchung, wie Stripe sie liefert — `created` als ISO-Zeit, damit die Testdaten lesbar bleiben. */
export function bt(z) {
  return {
    id: z.id,
    object: "balance_transaction",
    created: Math.floor(Date.parse(z.created) / 1000),
    type: z.type ?? "charge",
    reporting_category: z.reporting_category ?? "charge",
    amount: z.amount,
    fee: z.fee ?? 0,
    net: z.net ?? z.amount - (z.fee ?? 0),
    currency: z.currency ?? "chf",
    description: z.description ?? null,
  };
}

/**
 * Ein Stripe-Client, der nur die Buchungsliste kann. `seite` Zeilen je Seite;
 * `aufrufe` sammelt, was gefragt wurde. Ein `fehler` wird geworfen.
 */
export function fakeStripe(zeilen, { seite = 100, fehler = null } = {}) {
  const aufrufe = [];
  const client = {
    balanceTransactions: {
      async list(params, opts) {
        aufrufe.push({ params, opts });
        if (fehler) throw fehler;
        const { gte = -Infinity, lt = Infinity } = params.created ?? {};
        const alle = zeilen.filter((z) => z.created >= gte && z.created < lt).sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1));
        const ab = params.starting_after ? alle.findIndex((z) => z.id === params.starting_after) + 1 : 0;
        const data = alle.slice(ab, ab + Math.min(seite, params.limit ?? 10));
        return { object: "list", data, has_more: ab + data.length < alle.length };
      },
    },
  };
  return { client, aufrufe };
}

/** Die vier Variablen, ohne die lib/stripe.ts gar nicht erst fragt. Gibt die alten Werte zurueck. */
export function setzeStripeUmgebung(key) {
  const namen = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR"];
  const alt = Object.fromEntries(namen.map((n) => [n, process.env[n]]));
  if (key === null) for (const n of namen) delete process.env[n];
  else Object.assign(process.env, { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: "whsec_test", STRIPE_PRICE_MONAT: "price_m", STRIPE_PRICE_JAHR: "price_j" });
  return () => {
    for (const n of namen) {
      if (alt[n] === undefined) delete process.env[n];
      else process.env[n] = alt[n];
    }
  };
}

/**
 * Ersetzt fetch fuer OpenRouters …/key. `antwort`: { usage_monthly } (200),
 * { status } (Fehler), { haengt: true } (antwortet nie, bis die Frist abbricht).
 * Alles andere geht an das echte fetch. Gibt die Rueckgabe-Funktion und die
 * gesehenen Anfragen zurueck.
 */
export function fakeOpenRouter(antwort) {
  const echt = globalThis.fetch;
  const anfragen = [];
  globalThis.fetch = async (url, init = {}) => {
    const adresse = String(url);
    if (!/\/key$/.test(adresse)) return echt(url, init);
    anfragen.push({ adresse, init });
    if (antwort.haengt) {
      return new Promise((_, nein) => init.signal?.addEventListener("abort", () => nein(init.signal.reason)));
    }
    if (antwort.status) return new Response("nein", { status: antwort.status });
    return new Response(JSON.stringify({ data: { label: "test", usage: 99, usage_daily: 0.1, usage_weekly: 0.2, usage_monthly: antwort.usage_monthly } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { zurueck: () => (globalThis.fetch = echt), anfragen };
}
