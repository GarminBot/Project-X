// Woher ein Konto kam — die reinen Regeln (lib/marketing/herkunft.ts), die
// Weitergabe auf der Website (site/public/bewegung.js) und die Zahlungen aus
// Stripe (lib/stripeWebhook.ts). Der Weg durch die Datenbank steht in
// tests/marketingMessungFluss.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const H = await import("../lib/marketing/herkunft.ts");
const { verarbeiteStripeEvent, zahlungAusRechnung } = await import("../lib/stripeWebhook.ts");
const BEWEGUNG = readFileSync(new URL("../../site/public/bewegung.js", import.meta.url), "utf8");

const JETZT = new Date("2026-10-09T10:00:00Z");
const tageVorher = (n) => new Date(JETZT.getTime() - n * 86_400_000);
const kontakt = (q, am = JETZT) => H.kontaktAus(new URLSearchParams(q), am);
const herkunft = (q, am = JETZT) => {
  const k = kontakt(q, am);
  return k ? { erster: k, letzter: k } : null;
};

test("kontaktAus: liest nur die bekannten Parameter, nichts ohne Kampagne", () => {
  assert.equal(kontakt("neu=1&einladung=ABC"), null, "ohne Kampagnen-Parameter kein Kontakt");
  const k = kontakt("utm_source=instagram&utm_medium=social&utm_campaign=herbst&gclid=Cj0&passwort=geheim&h_seite=/preise");
  assert.deepEqual(
    { quelle: k.quelle, medium: k.medium, kampagne: k.kampagne, gclid: k.gclid, seite: k.seite },
    { quelle: "instagram", medium: "social", kampagne: "herbst", gclid: "Cj0", seite: "/preise" },
  );
  assert.equal("passwort" in k, false, "ein fremder Parameter landet nie im Cookie");
});

test("kontaktAus: der Verweis ist nur ein Host — nie Pfad oder Suchbegriff, nie die eigene Seite", () => {
  assert.equal(kontakt("h_ref=https://www.google.com/search?q=trainingsplan").verweis, "www.google.com");
  assert.equal(kontakt("h_ref=sniixx.com"), null, "die eigene Website ist kein Verweis");
  assert.equal(kontakt("h_ref=app.sniixx.com"), null);
  assert.equal(kontakt("h_ref=%3Cscript%3E"), null, "kein Host, kein Kontakt");
});

test("kontaktAus: Landeseite nur als eigener Pfad, Werte begrenzt und ohne Steuerzeichen", () => {
  assert.equal(kontakt("utm_source=x&h_seite=https://boese.example/").seite, undefined);
  assert.equal(kontakt("utm_source=x&h_seite=//boese.example").seite, undefined);
  const lang = kontakt(`utm_source=${"a".repeat(500)}`);
  assert.equal(lang.quelle.length, 200);
  assert.equal(kontakt("utm_source=a%00b%0Ac").quelle, "abc");
});

test("fuehreZusammen: der erste Kontakt bleibt, der letzte wird ersetzt", () => {
  const a = kontakt("utm_source=instagram", tageVorher(5));
  const b = kontakt("gclid=XYZ", JETZT);
  const h1 = H.fuehreZusammen(null, a);
  assert.equal(h1.erster, a);
  const h2 = H.fuehreZusammen(h1, b);
  assert.deepEqual([h2.erster.quelle, h2.letzter.gclid], ["instagram", "XYZ"]);
});

test("Cookie: hin und zurueck — und ein manipuliertes Cookie ergibt null, nie einen Fehler", () => {
  const h = herkunft("utm_source=strava&utm_campaign=signatur&fbclid=IwAR&h_seite=/");
  assert.deepEqual(H.dekodiereHerkunft(H.codiereHerkunft(h)), h);
  for (const kaputt of [null, "", "%%%", "eyJ4IjoxfQ", btoa("[1,2]"), "a".repeat(5000)]) {
    assert.equal(H.dekodiereHerkunft(kaputt), null, `kein Fehler bei ${String(kaputt).slice(0, 12)}`);
  }
  // Ein fremdes Feld und ein falscher Typ fallen weg, statt in die Datenbank zu wandern.
  const boese = H.codiereHerkunft({
    erster: { am: JETZT.toISOString(), quelle: "x", sql: "drop table users", gclid: { $ne: 1 } },
    letzter: { am: JETZT.toISOString() },
  });
  const gelesen = H.dekodiereHerkunft(boese);
  assert.equal("sql" in gelesen.erster, false);
  assert.equal(gelesen.erster.gclid, undefined);
});

test("kanalAusKontakt: fbclid allein ist NICHT bezahlt — Meta haengt es an jeden Link", () => {
  assert.equal(H.kanalAusKontakt(kontakt("fbclid=IwAR")), "facebook");
  assert.equal(H.kanalAusKontakt(kontakt("fbclid=IwAR&utm_source=instagram")), "instagram");
  assert.equal(H.kanalAusKontakt(kontakt("fbclid=IwAR&utm_source=meta&utm_medium=paid")), "meta-ads");
  assert.equal(H.kanalAusKontakt(kontakt("gclid=Cj0")), "google-ads");
  assert.equal(H.kanalAusKontakt(kontakt("wbraid=x")), "google-ads");
  assert.equal(H.kanalAusKontakt(kontakt("ttclid=x")), "tiktok-ads");
  assert.equal(H.kanalAusKontakt(kontakt("utm_source=google&utm_medium=cpc")), "google-ads");
  assert.equal(H.kanalAusKontakt(kontakt("utm_source=newsletter-x&utm_medium=email")), "newsletter");
  assert.equal(H.kanalAusKontakt(kontakt("h_ref=www.google.ch")), "google-suche");
  assert.equal(H.kanalAusKontakt(kontakt("h_ref=duckduckgo.com")), "andere-suche");
  assert.equal(H.kanalAusKontakt(kontakt("h_ref=l.instagram.com")), "instagram");
  assert.equal(H.kanalAusKontakt(kontakt("h_ref=www.strava.com")), "strava");
  assert.equal(H.kanalAusKontakt(kontakt("h_ref=laufforum.ch")), "verweis");
});

test("kanalAus: bezahlt im Fenster schlaegt Empfehlung und Selbstauskunft", () => {
  const h = herkunft("gclid=Cj0&utm_campaign=hyrox", tageVorher(3));
  const z = H.kanalAus({ herkunft: h, selbstauskunft: "instagram", empfohlen: true, registriertAm: JETZT });
  assert.deepEqual(z, { kanal: "google-ads", kampagne: "hyrox" });
});

test("kanalAus: ein bezahlter Klick ausserhalb von 30 Tagen zaehlt nicht mehr fuer die Werbung", () => {
  const h = herkunft("gclid=Cj0", tageVorher(31));
  assert.equal(H.kanalAus({ herkunft: h, registriertAm: JETZT }).kanal, "unbekannt");
  const drin = herkunft("gclid=Cj0", tageVorher(29));
  assert.equal(H.kanalAus({ herkunft: drin, registriertAm: JETZT }).kanal, "google-ads");
});

test("kanalAus: der LETZTE bezahlte Kontakt gewinnt vor dem ersten", () => {
  const erster = kontakt("utm_source=meta&utm_medium=paid&utm_campaign=a", tageVorher(10));
  const letzter = kontakt("gclid=Cj0&utm_campaign=b", tageVorher(1));
  const z = H.kanalAus({ herkunft: { erster, letzter }, registriertAm: JETZT });
  assert.deepEqual(z, { kanal: "google-ads", kampagne: "b" });
});

test("kanalAus: Empfehlung vor Selbstauskunft, Selbstauskunft vor blossem Verweis", () => {
  const verweis = herkunft("h_ref=www.google.com");
  assert.equal(H.kanalAus({ herkunft: verweis, empfohlen: true, selbstauskunft: "runclub", registriertAm: JETZT }).kanal, "empfehlung");
  assert.equal(H.kanalAus({ herkunft: verweis, selbstauskunft: "runclub", registriertAm: JETZT }).kanal, "runclub");
  assert.equal(H.kanalAus({ herkunft: verweis, registriertAm: JETZT }).kanal, "google-suche");
  assert.equal(H.kanalAus({ herkunft: verweis, selbstauskunft: "anderes", registriertAm: JETZT }).kanal, "google-suche", "„Anderes“ sagt nichts");
});

test("kanalAus: „Eine Anzeige“ ohne Klick-ID ist keine Google- oder Meta-Anzeige", () => {
  const z = H.kanalAus({ herkunft: null, selbstauskunft: "anzeige", registriertAm: JETZT });
  assert.equal(z.kanal, "andere-anzeige");
  assert.equal(H.kanalAus({ herkunft: null, registriertAm: JETZT }).kanal, "unbekannt");
});

test("Einwilligung: gefragt wird nur, wer eine Klick-ID mitbringt — mit dem richtigen Namen", () => {
  assert.equal(H.einwilligungsPlattform(null), null);
  assert.equal(H.einwilligungsPlattform(herkunft("utm_source=instagram")), null);
  assert.equal(H.einwilligungsPlattform(herkunft("h_ref=www.google.com")), null);
  assert.equal(H.einwilligungsPlattform(herkunft("gclid=x")), "Google");
  assert.equal(H.einwilligungsPlattform(herkunft("fbclid=x")), "Meta");
  const beide = { erster: kontakt("fbclid=a"), letzter: kontakt("gclid=b") };
  assert.equal(H.einwilligungsPlattform(beide), "Google und Meta");
});

test("fbc im Format der Conversions API, mit dem Zeitpunkt des Klicks", () => {
  const k = kontakt("fbclid=IwAR123", new Date(1_790_000_000_000));
  assert.equal(H.fbcAus(k), "fb.1.1790000000000.IwAR123");
  assert.equal(H.fbcAus(kontakt("gclid=x")), null);
});

test("Website und App lesen dieselben Parameter (bewegung.js ↔ herkunft.ts)", () => {
  const m = BEWEGUNG.match(/var NAMEN = \[([^\]]+)\]/);
  assert.ok(m, "bewegung.js fuehrt keine Parameterliste mehr");
  const namen = [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
  assert.deepEqual(namen, [...H.KAMPAGNEN_PARAMETER]);
  assert.ok(BEWEGUNG.includes(`"${H.SEITE_PARAMETER}=`), "Landeseite unter anderem Namen");
  assert.ok(BEWEGUNG.includes(`"${H.VERWEIS_PARAMETER}=`), "Verweis unter anderem Namen");
  assert.ok(!/document\.cookie/.test(BEWEGUNG), "die Website setzt kein Cookie");
  // Dauerhaft ist seit dem 18.10.2026 genau eines: die Antwort auf den
  // Hinweis beim ersten Besuch (sx_hinweis) — sonst kaeme er bei jedem
  // Besuch wieder, und „Nicht merken" hielte nur bis zum Schliessen des Tabs.
  // Die Herkunft selbst bleibt im sessionStorage; kein zweiter Schluessel.
  const code = BEWEGUNG.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const dauerhaft = [...code.matchAll(/localStorage(\.\w+\(\s*"[^"]*")?/g)].map((x) => x[1] ?? "");
  assert.ok(dauerhaft.length > 0, "bewegung.js merkt sich die Antwort auf den Hinweis nicht");
  for (const d of dauerhaft) assert.match(d, /^\.(getItem|setItem)\(\s*"sx_hinweis"$/, `localStorage nur fuer sx_hinweis, gefunden: localStorage${d}`);
  assert.ok(/sessionStorage/.test(BEWEGUNG));
});

// ── Stripe: jede echte Zahlung und jede Erstattung erreicht die Bilanz ──────

const RECHNUNG = {
  id: "in_1",
  amount_paid: 3900,
  currency: "chf",
  billing_reason: "subscription_create",
  subscription: "sub_1",
  status_transitions: { paid_at: 1_790_000_000 },
};

test("zahlungAusRechnung: erste, Verlaengerung, 0-Franken-Rechnung", () => {
  const z = zahlungAusRechnung(RECHNUNG, "u1", "monat", JETZT);
  assert.deepEqual(z, { id: "in_1", userId: "u1", art: "erst", plan: "monat", betragRappen: 3900, waehrung: "chf", bezahltAm: new Date(1_790_000_000_000) });
  assert.equal(zahlungAusRechnung({ ...RECHNUNG, billing_reason: "subscription_cycle" }, "u1", null, JETZT).art, "verlaengerung");
  assert.equal(zahlungAusRechnung({ ...RECHNUNG, amount_paid: 0 }, "u1", null, JETZT), null, "ein 100-%-Gutschein bewegt kein Geld");
});

function deps(protokoll) {
  return {
    preise: { monat: "price_m", jahr: "price_j" },
    beansprucheUpdate: async () => true,
    gibUpdateFrei: async () => {},
    holeSubscription: async () => ({
      id: "sub_1",
      status: "active",
      customer: "cus_1",
      metadata: { userId: "u1" },
      items: { data: [{ price: { id: "price_m" }, current_period_end: 1_792_000_000 }] },
      current_period_end: 1_792_000_000,
    }),
    findeUserIdZuStripeCustomer: async () => "u1",
    setzeStripeCustomerId: async () => {},
    setzeAboZustand: async () => "geschrieben",
    merkeErsteZahlung: async () => {},
    holeEmpfehlungZurueck: async () => 0,
    meldeZahlungsverzug: async () => ({ status: "x", grund: "" }),
    merkeZahlung: async (z) => protokoll.push(z),
  };
}

test("Webhook: invoice.paid schreibt die Zahlung in die Bilanz", async () => {
  const p = [];
  const r = await verarbeiteStripeEvent({ id: "evt_1", type: "invoice.paid", created: 1_790_000_000, data: { object: RECHNUNG } }, deps(p));
  assert.equal(r.ok, true);
  assert.equal(p.length, 1);
  assert.deepEqual([p[0].art, p[0].betragRappen, p[0].plan], ["erst", 3900, "monat"]);
});

test("Webhook: eine Erstattung kommt NEGATIV und als Summe der Charge an", async () => {
  const p = [];
  const charge = { id: "ch_9", customer: "cus_1", amount: 3900, amount_refunded: 2000, currency: "chf" };
  await verarbeiteStripeEvent({ id: "evt_2", type: "charge.refunded", created: 1_790_000_000, data: { object: charge } }, deps(p));
  assert.deepEqual([p[0].id, p[0].art, p[0].betragRappen], ["erstattung:ch_9", "erstattung", -2000]);
});

test("Webhook: ohne merkeZahlung (alte Aufrufer, Tests) laeuft alles wie vorher", async () => {
  const d = deps([]);
  delete d.merkeZahlung;
  const r = await verarbeiteStripeEvent({ id: "evt_3", type: "invoice.paid", created: 1_790_000_000, data: { object: RECHNUNG } }, d);
  assert.equal(r.ok, true);
});
