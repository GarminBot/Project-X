// Abo pausieren (03.11.2026) — lib/aboPause.ts und alles, was daran haengt.
//
// Fynn: "man soll ein abo pausieren können. zumbeispiel über den winter oder
// so. dann geht natürlich nichts mehr, aber danach läuft halt noch das
// beständige abo weiter. synchronisiert wird es noch, aber keine ki aufrufe
// wo geld kosten würden... auch kann er nichts schreiben oder wenn er
// schreibt, kommt eine automatische nachricht, dass es pausiert ist, und dort
// kann er mit einem button das abo wieder aktivieren."
//
// Gewaehlt aus drei Entwuerfen: A „Zeit anhaengen“, hoechstens 6 Monate,
// Bestaetigen im Chat, Erinnerung vor dem Ende, neuer Plan danach. Die Daten
// in den Faellen unten sind die der zwei echten Abos am 03.11.2026: das
// Monatsabo verlaengert sich am 11.11.2026, das Jahresabo ist bis zum
// 26.10.2027 bezahlt.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { pausenDurchgangExklusiv } from "./aboDurchgangSperre.mjs";

process.env.APP_URL = "https://sniixx.com";
process.env.SESSION_SECRET ??= "test-sitzung-abo-pause";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.TELEGRAM_BOT_TOKEN = "123:abo-pause";
process.env.WHATSAPP_TOKEN = "EAAtest";
process.env.WHATSAPP_PHONE_NUMBER_ID = "123456789";
process.env.WHATSAPP_APP_SECRET = "0".repeat(32);
process.env.STRIPE_SECRET_KEY = "sk_test_abo_pause";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
process.env.STRIPE_PRICE_MONAT = "price_m";
process.env.STRIPE_PRICE_JAHR = "price_j";
delete process.env.RESEND_API_KEY;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

// ── NETZ: Telegram und Meta werden mitgeschrieben, alles andere ist gesperrt ──
// Ein Modellaufruf (OpenRouter) oder ein Download wuerde hier auffallen: in
// der Pause darf keiner entstehen.
const echtesFetch = globalThis.fetch;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
let telegram = [];
let meta = [];
let sonst = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  const rumpf = typeof init?.body === "string" ? (() => { try { return JSON.parse(init.body); } catch { return null; } })() : null;
  if (u.startsWith("https://api.telegram.org/")) {
    telegram.push({ methode: u.split("/").pop(), rumpf: rumpf ?? {} });
    return json({ ok: true, result: { message_id: 900 + telegram.length } });
  }
  if (u.startsWith("https://graph.facebook.com/")) {
    meta.push({ url: u, rumpf });
    return json({ messaging_product: "whatsapp", messages: [{ id: `wamid.${meta.length}` }] });
  }
  sonst.push(u);
  throw new Error(`Netz im Test gesperrt: ${u.slice(0, 80)}`);
};
const neu = () => {
  telegram = [];
  meta = [];
  sonst = [];
};

// Schwere Module VOR dem ersten Datenbank-Test laden (tests/stripeWebhook: der
// Import blockiert sonst den ersten Verbindungsaufbau).
const P = await import("../lib/aboPause.ts");
const A = await import("../lib/abo.ts");
// Der Betrag in den Texten kommt aus PREISE (lib/abo.ts), hier nie getippt:
// beim Preiswechsel vom 20.11.2026 standen hier fuenfmal „39 CHF“.
const MONATSPREIS = `${A.PREISE.monat.chf} CHF`;
const PZ = await import("../lib/probezeit.ts");
const M = await import("../lib/chatMarker.ts");
const TT = await import("../lib/telegramTasten.ts");
const WF = await import("../lib/whatsappFassung.ts");
const ST = await import("../lib/stripe.ts");
const { planRefreshNeed } = await import("../lib/plan.ts");
const { kurzStatus } = await import("../lib/adminUebersicht.ts");
const B = await import("../lib/budget.ts");
const AB = await import("../lib/aboPauseAblauf.ts");
const ER = await import("../lib/aboPauseErinnerung.ts");
const { handleTelegramUpdate } = await import("../lib/telegram.ts");
const { handleWhatsAppUpdate } = await import("../lib/whatsapp.ts");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { verarbeiteSprachnachricht } = await import("../lib/sprachnachrichtWeb.ts");
await import("../lib/deliver.ts");

const ZONE = "Europe/Zurich";
const mitternacht = (iso) => P.mitternacht(iso, ZONE);
const tagPlus = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const zuerichTag = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(d);

// Die zwei echten Abos am 03.11.2026 (Zuerich), nur lesend nachgesehen.
const MONATSABO = {
  status: "active",
  bis: new Date("2026-11-10T23:00:00Z"),
  plan: "monat",
  kuendigt: false,
  subscriptionId: "sub_monat",
  customerId: "cus_monat",
  pauseAb: null,
  pauseBis: null,
};
const JAHRESABO = { ...MONATSABO, plan: "jahr", bis: new Date("2027-10-25T22:00:00Z"), subscriptionId: "sub_jahr" };
const HEUTE_1411 = new Date("2026-11-03T13:00:00Z");

// ── DIE REGELN, REIN ──────────────────────────────────────────────────────────

test("Monatsabo, Pause 3 Monate ab heute: die 8 bezahlten Tage haengen hinten an", () => {
  const r = P.planePause({ abo: MONATSABO, abIso: "2026-11-03", bisIso: "2027-02-03", zone: ZONE, jetzt: HEUTE_1411 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.gutschriftTage, 8);
  assert.equal(r.plan.zahlungIso, "2027-02-11");
  // Mitternacht in Zuerich: der Coach ruht ab 03.11. 00:00, ist am 03.02. 00:00 zurueck.
  assert.equal(r.plan.ab.toISOString(), "2026-11-02T23:00:00.000Z");
  assert.equal(r.plan.bis.toISOString(), "2027-02-02T23:00:00.000Z");
  assert.equal(r.plan.zahlung.toISOString(), "2027-02-10T23:00:00.000Z");
});

test("Jahresabo, Pause Dezember bis Februar: das bezahlte Jahr verlaengert sich um die Pause", () => {
  const r = P.planePause({ abo: JAHRESABO, abIso: "2026-12-01", bisIso: "2027-03-01", zone: ZONE, jetzt: HEUTE_1411 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.gutschriftTage, 329);
  // 26.10.2027 + 90 Tage Pause = 24.01.2028 — wie in den Entwuerfen.
  assert.equal(r.plan.zahlungIso, "2028-01-24");
  assert.equal(r.plan.zahlung.toISOString(), "2028-01-23T23:00:00.000Z", "im Winter UTC+1");
});

test("Zeitumstellung: Kalendertage, nicht Millisekunden", () => {
  // Pause beginnt im Sommer (UTC+2), die bezahlte Zeit endet im Winter (UTC+1).
  // In Millisekunden sind das 22 Tage und eine Stunde — aufgerundet waeren es
  // 23, also ein geschenkter Tag. Gezaehlt werden Kalendertage: 22.
  const abo = { ...MONATSABO, bis: new Date("2026-11-10T23:00:00Z") };
  const r = P.planePause({ abo, abIso: "2026-10-20", bisIso: "2026-11-20", zone: ZONE, jetzt: new Date("2026-10-20T08:00:00Z") });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.gutschriftTage, 22);
  const msTage = (abo.bis.getTime() - r.plan.ab.getTime()) / 86_400_000;
  assert.ok(Math.ceil(msTage) === 23, `der Gegenfall muss sich unterscheiden (ms: ${msTage})`);
  assert.equal(r.plan.zahlungIso, "2026-12-12");
});

test("Endet die Periode mitten am Tag, zaehlt ihr letzter Tag ganz", () => {
  const abo = { ...MONATSABO, bis: new Date("2026-11-11T13:23:00Z") }; // 14:23 Zuerich
  const r = P.planePause({ abo, abIso: "2026-11-03", bisIso: "2026-12-03", zone: ZONE, jetzt: HEUTE_1411 });
  assert.ok(r.ok);
  assert.equal(r.plan.gutschriftTage, 9);
});

test("Was nicht geht — mit dem Grund, den die Seite anzeigt", () => {
  const plane = (abIso, bisIso, abo = MONATSABO) => {
    const r = P.planePause({ abo, abIso, bisIso, zone: ZONE, jetzt: HEUTE_1411 });
    return r.ok ? "ok" : r.grund;
  };
  assert.equal(plane("2026-11-02", "2027-01-02"), "ab-vergangen");
  assert.equal(plane("2026-11-12", "2027-01-12"), "ab-zu-spaet", "nach dem Ende der bezahlten Zeit laege eine Verlaengerung dazwischen");
  assert.equal(plane("2026-11-11", "2027-01-11"), "ok", "am letzten Tag geht es noch, dann haengt nichts an");
  assert.equal(plane("2026-11-03", "2026-11-09"), "zu-kurz");
  assert.equal(plane("2026-11-03", "2026-11-10"), "ok");
  assert.equal(plane("2026-11-03", "2027-05-03"), "ok", "genau 6 Monate");
  assert.equal(plane("2026-11-03", "2027-05-04"), "zu-lang");
  assert.equal(plane("2026-11-03", "2027-02-30"), "datum");
  assert.equal(plane("2026-11-03", "2027-02-03", { ...MONATSABO, kuendigt: true }), "gekuendigt");
  assert.equal(plane("2026-11-03", "2027-02-03", { ...MONATSABO, status: "canceled" }), "kein-abo");
  assert.equal(plane("2026-11-03", "2027-02-03", { ...MONATSABO, status: "past_due" }), "kein-abo");
  assert.equal(plane("2026-11-03", "2027-02-03", { ...MONATSABO, subscriptionId: null }), "kein-abo");
  const pausiert = { ...MONATSABO, status: "trialing", bis: new Date("2027-02-10T23:00:00Z"), pauseAb: new Date("2026-11-02T23:00:00Z"), pauseBis: new Date("2027-02-02T23:00:00Z") };
  assert.equal(plane("2026-11-03", "2027-02-03", pausiert), "schon-pausiert");
  for (const g of Object.keys(P.PAUSE_ABLEHNUNG_TEXT)) assert.ok(P.PAUSE_ABLEHNUNG_TEXT[g].length > 10, g);
});

test("plusMonate: der letzte Tag des Monats, auch im Schaltjahr", () => {
  assert.equal(P.plusMonate("2026-08-31", 6), "2027-02-28");
  assert.equal(P.plusMonate("2027-08-31", 6), "2028-02-29");
  assert.equal(P.plusMonate("2026-11-03", 6), "2027-05-03");
  assert.equal(P.plusMonate("2026-12-15", 1), "2027-01-15");
});

const LAUFENDE_PAUSE = {
  ...MONATSABO,
  status: "trialing",
  bis: new Date("2027-02-10T23:00:00Z"), // 11.02. — die 8 Tage hinten dran
  pauseAb: new Date("2026-11-02T23:00:00Z"),
  pauseBis: new Date("2027-02-02T23:00:00Z"),
};

test("Wieder aktivieren mitten in der Pause: der Coach ist sofort da, die 8 Tage laufen ab heute", () => {
  const r = P.planeReaktivierung({ abo: LAUFENDE_PAUSE, zone: ZONE, jetzt: new Date("2026-12-15T10:00:00Z") });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.art, "frueher");
  assert.equal(r.plan.gutschriftTage, 8);
  assert.equal(r.plan.zahlungIso, "2026-12-23");
  assert.equal(r.plan.sofort, false);
  assert.equal(r.plan.zahlung.toISOString(), "2026-12-22T23:00:00.000Z");
  assert.equal(P.reaktivierungsText(r.plan, LAUFENDE_PAUSE), `Ab sofort läuft dein Abo wieder. Nächste Zahlung: 23.12.2026, ${MONATSPREIS}.`);
});

test("Wieder aktivieren ohne angehaengte Tage: heute wird bezahlt", () => {
  const ohne = { ...LAUFENDE_PAUSE, bis: LAUFENDE_PAUSE.pauseBis };
  const r = P.planeReaktivierung({ abo: ohne, zone: ZONE, jetzt: new Date("2026-12-15T10:00:00Z") });
  assert.ok(r.ok);
  assert.equal(r.plan.sofort, true);
  assert.equal(r.plan.zahlung, "jetzt");
  const sofort = P.reaktivierungsText(r.plan, ohne);
  assert.ok(sofort.includes(`Heute werden ${MONATSPREIS} belastet`), sofort);
});

test("Eine vereinbarte, noch nicht begonnene Pause zuruecknehmen: die alte Zahlung gilt wieder", () => {
  const geplant = { ...LAUFENDE_PAUSE, pauseAb: new Date("2026-11-30T23:00:00Z"), pauseBis: new Date("2027-02-28T23:00:00Z"), bis: new Date("2027-03-02T23:00:00Z") };
  // Bezahlt bis 11.11., Pause vom 01.12. — der Coach laeuft also normal; die
  // 2 angehaengten Tage stammen aus dem Plan (hier: bis 03.03.).
  const r = P.planeReaktivierung({ abo: geplant, zone: ZONE, jetzt: HEUTE_1411 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.plan.art, "zuruecknehmen");
  assert.equal(r.plan.gutschriftTage, 2);
  assert.equal(r.plan.zahlungIso, "2026-12-03");
  assert.match(P.reaktivierungsText(r.plan, geplant), /^Die Pause fällt weg/);
});

test("Ohne Pause gibt es nichts zu aktivieren", () => {
  const r = P.planeReaktivierung({ abo: MONATSABO, zone: ZONE, jetzt: HEUTE_1411 });
  assert.deepEqual(r, { ok: false, grund: "keine-pause" });
  const vorbei = P.planeReaktivierung({ abo: LAUFENDE_PAUSE, zone: ZONE, jetzt: new Date("2027-02-05T10:00:00Z") });
  assert.deepEqual(vorbei, { ok: false, grund: "keine-pause" });
});

test("Ende verschieben: die angehaengten Tage bleiben, die Grenze gilt ab dem ersten Pausentag", () => {
  const jetzt = new Date("2026-12-15T10:00:00Z");
  const laenger = P.planePauseEnde({ abo: LAUFENDE_PAUSE, bisIso: "2027-03-03", zone: ZONE, jetzt });
  assert.ok(laenger.ok, JSON.stringify(laenger));
  assert.equal(laenger.plan.abIso, "2026-11-03");
  assert.equal(laenger.plan.gutschriftTage, 8);
  assert.equal(laenger.plan.zahlungIso, "2027-03-11");
  const kurz = P.planePauseEnde({ abo: LAUFENDE_PAUSE, bisIso: "2027-05-04", zone: ZONE, jetzt });
  assert.deepEqual(kurz, { ok: false, grund: "zu-lang" });
  assert.deepEqual(P.planePauseEnde({ abo: LAUFENDE_PAUSE, bisIso: "2026-12-15", zone: ZONE, jetzt }), { ok: false, grund: "bis-vergangen" });
  assert.deepEqual(P.planePauseEnde({ abo: MONATSABO, bisIso: "2027-03-03", zone: ZONE, jetzt }), { ok: false, grund: "keine-pause" });
});

test("Die Erinnerung: ab drei Tagen vor dem Ende, bis zum Vortag", () => {
  const am = (iso) => P.erinnerungFaellig({ abo: LAUFENDE_PAUSE, zone: ZONE, jetzt: new Date(`${iso}T09:00:00Z`) });
  assert.equal(am("2027-01-30"), null);
  assert.deepEqual(am("2027-01-31"), { bisIso: "2027-02-03", zahlungIso: "2027-02-11", rest: 3, gekuendigt: false });
  assert.equal(am("2027-02-02")?.rest, 1);
  assert.equal(am("2027-02-03"), null, "am Tag des Endes laeuft die Pause nicht mehr");
  // Auf Reisen: die Pause endet um Mitternacht Zuerich (23:00 UTC), in New York
  // ist es dann noch der 02.02. — der Tag des Endes, die Pause laeuft aber noch.
  // Hier traegt allein die Grenze „mindestens einen Tag vorher“: ohne sie kaeme
  // eine Erinnerung „in 0 Tagen“ (G36).
  const reise = P.erinnerungFaellig({ abo: LAUFENDE_PAUSE, zone: "America/New_York", jetzt: new Date("2027-02-02T20:00:00Z") });
  assert.equal(A.aboPausiert(LAUFENDE_PAUSE, new Date("2027-02-02T20:00:00Z")), true, "der Fall muss in der Pause liegen");
  assert.equal(reise, null);
  const text = P.pauseErinnerungText({ ...am("2027-01-31"), abo: LAUFENDE_PAUSE });
  assert.match(text, /^In 3 Tagen, am 03\.02\.2027, ist deine Pause vorbei\./);
  assert.ok(text.includes(`Nächste Zahlung am 11.02.2027 (${MONATSPREIS})`), text);
  assert.match(P.pauseErinnerungText({ ...am("2027-02-02"), abo: LAUFENDE_PAUSE }), /^Morgen, am 03\.02\.2027/);
});

test("Texte: Datum und Betrag stehen drin, kein ß", () => {
  const r = P.planePause({ abo: MONATSABO, abIso: "2026-11-03", bisIso: "2027-02-03", zone: ZONE, jetzt: HEUTE_1411 });
  const z = P.pauseZusammenfassung(r.plan, MONATSABO);
  assert.match(z, /Pause vom 03\.11\.2026 bis 03\.02\.2027/);
  assert.match(z, /8 bezahlte Tage hängen hinten an\./);
  assert.ok(z.includes(`Nächste Zahlung am 11.02.2027 (${MONATSPREIS}).`), z);
  const ohne = P.planePause({ abo: MONATSABO, abIso: "2026-11-11", bisIso: "2027-02-11", zone: ZONE, jetzt: HEUTE_1411 });
  assert.doesNotMatch(P.pauseZusammenfassung(ohne.plan, MONATSABO), /hängen|hängt/, "ohne angehaengte Tage kein Satz darueber");
  const alle = [z, P.pauseAntwort("2027-02-03"), P.pauseHinweis("2027-02-03"), ...Object.values(P.PAUSE_ABLEHNUNG_TEXT)];
  for (const t of alle) assert.doesNotMatch(t, /ß/, t);
  assert.match(P.pauseAntwort("2027-02-03"), /^Dein Abo ist bis 03\.02\.2027 pausiert/);
  assert.ok(P.pauseAntwort("2027-02-03").includes(M.ABO_AKTIVIEREN_MARKER), "ohne den Marker gibt es keinen Knopf");
});

// ── DER ZUSTAND: aus Stripe gelesen, von den Gates gefragt ───────────────────

test("Eine Pause zaehlt nur in Stripes Testphase und nur zwischen ab und bis", () => {
  const mitte = new Date("2026-12-15T10:00:00Z");
  assert.equal(A.aboPausiert(LAUFENDE_PAUSE, mitte), true);
  assert.equal(A.aboPausiert({ ...LAUFENDE_PAUSE, status: "active" }, mitte), false, "Testphase im Dashboard beendet: der Athlet zahlt, der Coach arbeitet");
  assert.equal(A.aboPausiert(LAUFENDE_PAUSE, new Date("2026-11-02T22:59:00Z")), false);
  assert.equal(A.aboPausiert(LAUFENDE_PAUSE, new Date("2027-02-02T23:00:00Z")), false, "bis ist der erste Tag zurueck");
  assert.equal(A.aboPauseGeplant(LAUFENDE_PAUSE, new Date("2026-11-01T10:00:00Z")), true);
  assert.equal(A.aboPausiert({ ...LAUFENDE_PAUSE, pauseBis: LAUFENDE_PAUSE.pauseAb }, mitte), false, "ab == bis ist keine Pause");
});

test("zustandAusSubscription liest die Pause aus den Metadaten — ein leerer Wert heisst keine", () => {
  const sub = (metadata) => ({
    id: "sub_1",
    status: "trialing",
    customer: "cus_1",
    items: { data: [{ current_period_end: Date.parse("2027-02-10T23:00:00Z") / 1000, price: { id: "price_m" } }] },
    metadata,
  });
  const { zustand } = A.zustandAusSubscription(sub({ userId: "u", pause_ab: "2026-11-02T23:00:00.000Z", pause_bis: "2027-02-02T23:00:00.000Z" }), { monat: "price_m", jahr: "price_j" });
  assert.equal(zustand.pauseAb.toISOString(), "2026-11-02T23:00:00.000Z");
  assert.equal(zustand.pauseBis.toISOString(), "2027-02-02T23:00:00.000Z");
  const leer = A.zustandAusSubscription(sub({ userId: "u", pause_ab: "", pause_bis: "" }), {}).zustand;
  assert.equal(leer.pauseAb, null);
  assert.equal(leer.pauseBis, null);
  assert.equal(A.zustandAusSubscription(sub({ pause_ab: "kaputt" }), {}).zustand.pauseAb, null);
});

test("der Webhook traegt die Pause wie jeden anderen Zustand in die Datenbank", async () => {
  const { verarbeiteStripeEvent } = await import("../lib/stripeWebhook.ts");
  const gesetzt = [];
  const ev = {
    id: `evt_${randomUUID()}`,
    type: "customer.subscription.updated",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: "sub_w",
        status: "trialing",
        customer: "cus_w",
        items: { data: [{ current_period_end: Date.parse("2027-02-10T23:00:00Z") / 1000, price: { id: "price_m" } }] },
        metadata: { userId: "u-w", plan: "monat", pause_ab: "2026-11-02T23:00:00.000Z", pause_bis: "2027-02-02T23:00:00.000Z" },
      },
    },
  };
  const r = await verarbeiteStripeEvent(ev, {
    preise: { monat: "price_m", jahr: "price_j" },
    beansprucheUpdate: async () => true,
    gibUpdateFrei: async () => {},
    holeSubscription: async () => {
      throw new Error("nicht holen — der Zustand steht im Ereignis");
    },
    findeUserIdZuStripeCustomer: async () => null,
    setzeStripeCustomerId: async () => {},
    setzeAboZustand: async (u, z) => {
      gesetzt.push([u, z]);
      return "geschrieben";
    },
    merkeErsteZahlung: async () => {},
    holeEmpfehlungZurueck: async () => 0,
    meldeZahlungsverzug: async () => ({ status: "-", grund: "" }),
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(gesetzt[0][0], "u-w");
  assert.equal(gesetzt[0][1].pauseAb.toISOString(), "2026-11-02T23:00:00.000Z");
  assert.equal(gesetzt[0][1].pauseBis.toISOString(), "2027-02-02T23:00:00.000Z");
  assert.equal(A.aboPausiert(gesetzt[0][1], new Date("2026-12-15T10:00:00Z")), true);
});

test("aboLage: was auf /abo, dem Dashboard und /admin steht", () => {
  const mitte = new Date("2026-12-15T10:00:00Z");
  const l = A.aboLage(LAUFENDE_PAUSE, { jetzt: mitte, timezone: ZONE });
  assert.deepEqual(l.pause, { ab: "2026-11-03", bis: "2027-02-03", laeuft: true });
  assert.equal(l.text, "Monatlich pausiert bis 03.02.2027 — der Coach ruht, deine Trainings werden weiter synchronisiert. Nächste Zahlung am 11.02.2027.");
  const vorher = A.aboLage(LAUFENDE_PAUSE, { jetzt: new Date("2026-11-01T10:00:00Z"), timezone: ZONE });
  assert.match(vorher.text, /^Monatlich aktiv — Pause vom 03\.11\.2026 bis 03\.02\.2027 vereinbart/);
  const danach = A.aboLage(LAUFENDE_PAUSE, { jetzt: new Date("2027-02-05T10:00:00Z"), timezone: ZONE });
  assert.equal(danach.text, "Monatlich aktiv — nächste Zahlung am 11.02.2027.", "die angehaengten Tage sind keine Testphase");
  assert.equal(danach.pause, null);
});

test("probezeitLage: die Pause kommt vor dem Abo, der Coach ruht, der Sync nicht", () => {
  const mitte = new Date("2026-12-15T10:00:00Z");
  const lage = PZ.probezeitLage({ setupCompletedAt: new Date("2026-08-01"), timezone: ZONE, abo: LAUFENDE_PAUSE, jetzt: mitte, heute: "2026-12-15" });
  assert.equal(lage.status, "pausiert");
  assert.equal(lage.bis, "2027-02-03");
  const an = { COACH_PROBEZEIT_AKTIV: "1" };
  assert.equal(PZ.modellRuht(lage, an), true);
  assert.equal(PZ.syncRuht(lage, an), false);
  assert.equal(PZ.hinweisAnzeigen(lage, an), true);
  assert.equal(PZ.modellRuht(lage, {}), false, "ohne Schalter keine Bezahlschranke — auch keine Pause");
  assert.match(PZ.probezeitText(lage), /pausiert bis 03\.02\.2027/);
  // /admin: die Kontozeile sagt, dass das Konto pausiert — nicht "Abo monatlich".
  assert.deepEqual(kurzStatus(lage, true), { text: "Abo pausiert bis 03.02.2027", ton: "neutral" });
  const nachher = PZ.probezeitLage({ setupCompletedAt: new Date("2026-08-01"), timezone: ZONE, abo: LAUFENDE_PAUSE, jetzt: new Date("2027-02-05T10:00:00Z"), heute: "2027-02-05" });
  assert.equal(nachher.status, "abo");
});

// ── DER KNOPF: ein Marker, je Kanal gebaut ───────────────────────────────────

test("Marker: im Web ein Verweis, in Telegram ein Rueckruf, in WhatsApp ein Knopf", () => {
  const roh = P.pauseAntwort("2027-02-03");
  const m = M.leseMarker(roh);
  assert.equal(m.aboAktivieren, true);
  assert.doesNotMatch(m.text, /\[\[|abo-aktivieren/);
  assert.equal(M.leseMarker("Hallo").aboAktivieren, false);
  assert.equal(M.ohneCodeMarker(roh).includes("[["), false, "das Modell sieht den Marker nie");
  assert.ok(M.markerAlsText(m, "https://sniixx.com").join("\n").includes("https://sniixx.com/abo?aktivieren=1#pause"));
  assert.match(M.strippeMarker(roh, "https://sniixx.com"), /Abo wieder aktivieren: https:\/\/sniixx\.com\/abo\?aktivieren=1#pause$/);

  const tg = TT.telegramFassung(roh, "https://sniixx.com");
  const knoepfe = tg.tastatur.inline_keyboard.flat();
  assert.deepEqual(knoepfe, [{ text: "Abo wieder aktivieren", callback_data: "ap:r" }]);
  assert.doesNotMatch(tg.text, /aktivieren:/, "der Knopf, nicht auch noch die Zeile");
  assert.match(tg.zusatzOhneTastatur, /\/abo\?aktivieren=1#pause/, "lehnt Telegram die Knoepfe ab, kommt die Adresse");
  // Auch lokal (http): ein Rueckruf braucht keine https-Adresse.
  assert.ok(TT.telegramFassung(roh, "http://localhost:3000").tastatur);

  assert.deepEqual(TT.leseTastenDaten("ap:r"), { art: "abo", schritt: "angebot" });
  assert.deepEqual(TT.leseTastenDaten("ap:j"), { art: "abo", schritt: "ja" });
  assert.deepEqual(TT.leseTastenDaten("ap:n"), { art: "abo", schritt: "nein" });
  assert.equal(TT.leseTastenDaten("ap:x"), null);

  const wa = WF.whatsappFassung(roh, "https://sniixx.com");
  assert.equal(wa.aboKnopf, true);
  assert.doesNotMatch(wa.stuecke.join(" "), /aktivieren:/);
  assert.match(wa.aboAlsText, /https:\/\/sniixx\.com\/abo\?aktivieren=1#pause/);
  assert.ok(WF.ABO_KNOPF_TITEL.length <= WF.KNOPF_TITEL_MAX);
  for (const k of WF.ABO_BESTAETIGUNG_KNOEPFE) assert.ok(k.titel.length <= WF.KNOPF_TITEL_MAX, k.titel);
  assert.deepEqual(WF.leseWhatsAppTipp("ap:j"), { daten: { art: "abo", schritt: "ja" }, gesendetSek: null });
});

test("planRefreshNeed: nach dem Ende der Pause einmal neu planen", () => {
  const profil = (letzte) => ({
    coachIntroCompleted: true,
    planLastRegeneratedAt: letzte,
    planLastAttemptAt: letzte,
    trainingSkeleton: null,
    settingsChangedAt: null,
  });
  const ende = mitternacht("2027-02-03");
  const r = planRefreshNeed(profil(new Date("2026-10-20T03:00:00Z")), "2027-02-20", "2027-02-04", [], [], false, [], 0, [], ende);
  assert.equal(r.needed, true);
  assert.match(r.reason, /^Abo-Pause vorbei/);
  const schon = planRefreshNeed(profil(new Date("2027-02-03T02:00:00Z")), "2027-02-20", "2027-02-04", [], [], false, [], 0, [], ende);
  assert.doesNotMatch(schon.reason, /Abo-Pause/, "nach dem Neuaufbau ist der Fall erledigt");
  const laeuft = planRefreshNeed(profil(new Date("2026-10-20T03:00:00Z")), "2027-02-20", "2027-02-01", [], [], false, [], 0, [], ende);
  assert.doesNotMatch(laeuft.reason, /Abo-Pause/, "waehrend der Pause wird nicht neu geplant");
  const ohne = planRefreshNeed(profil(new Date("2026-10-20T03:00:00Z")), "2027-02-20", "2027-02-04", [], [], false, [], 0, [], null);
  assert.doesNotMatch(ohne.reason, /Abo-Pause/);
});

test("AGB 5b sagt, was der Code rechnet", () => {
  const agb = readFileSync(new URL("../content/agb.md", import.meta.url), "utf8");
  const i = agb.indexOf("## 5b. Pausieren");
  assert.ok(i > 0, "der Abschnitt fehlt");
  const abschnitt = agb.slice(i, agb.indexOf("\n## ", i + 5));
  assert.ok(abschnitt.includes(`mindestens ${P.PAUSE_MIN_TAGE} Tage`), "Mindestdauer");
  assert.ok(abschnitt.includes(`höchstens ${P.PAUSE_MAX_MONATE} Monate`), "Hoechstdauer");
  assert.equal(P.PAUSE_ERINNERUNG_TAGE, 3);
  assert.ok(abschnitt.includes("Drei Tage vor dem Ende"), "Erinnerung");
  assert.match(abschnitt, /nächste Belastung verschiebt sich um die Länge der Pause/);
  assert.doesNotMatch(abschnitt, /ß/);
});

// ── STRIPE: EIN Aufruf mit trial_end und den Metadaten ───────────────────────

const stripeAufrufe = [];
let stripeVerhalten = null;
const subUser = new Map();
function baueSub(id, params) {
  const jetztSek = Math.floor(Date.now() / 1000);
  const sofort = params.trial_end === "now";
  const meta = { userId: subUser.get(id) ?? "", plan: "monat" };
  for (const [k, v] of Object.entries(params.metadata ?? {})) if (v) meta[k] = v;
  return {
    id,
    status: sofort ? "active" : "trialing",
    customer: "cus_test",
    cancel_at_period_end: false,
    items: { data: [{ current_period_end: sofort ? jetztSek + 30 * 86_400 : params.trial_end, price: { id: "price_m" } }] },
    metadata: meta,
  };
}
ST.setzeStripeClientFuerTest(
  {
    subscriptions: {
      update: async (id, params, opts) => {
        stripeAufrufe.push({ id, params, opts });
        if (stripeVerhalten) return stripeVerhalten(id, params);
        return baueSub(id, params);
      },
    },
  },
  process.env.STRIPE_SECRET_KEY,
);
after(() => ST.setzeStripeClientFuerTest(null));

test("setzeAboTestphase: trial_end, keine Gutschrift, die Pause als Metadaten", async () => {
  stripeAufrufe.length = 0;
  const ende = new Date("2027-02-10T23:00:00Z");
  await ST.setzeAboTestphase({ subscriptionId: "sub_x", trialEnde: ende, pause: { ab: new Date("2026-11-02T23:00:00Z"), bis: new Date("2027-02-02T23:00:00Z") }, art: "pause" });
  const { params, opts } = stripeAufrufe[0];
  assert.equal(params.trial_end, ende.getTime() / 1000);
  assert.equal(params.proration_behavior, "none", "die angehaengten Tage sind bezahlt — nichts gutschreiben");
  assert.deepEqual(params.metadata, { pause_ab: "2026-11-02T23:00:00.000Z", pause_bis: "2027-02-02T23:00:00.000Z" });
  assert.equal(params.payment_behavior, undefined, "ohne sofortige Zahlung kein Zahlungsverhalten");
  assert.match(opts.idempotencyKey, /^abo-pause-sub_x-/);

  await ST.setzeAboTestphase({ subscriptionId: "sub_x", trialEnde: "jetzt", pause: { ab: null, bis: null }, art: "frueher" });
  const zwei = stripeAufrufe[1].params;
  assert.equal(zwei.trial_end, "now");
  assert.equal(zwei.payment_behavior, "error_if_incomplete", "scheitert die Zahlung, bleibt die Pause — kein Zahlungsverzug");
  assert.deepEqual(zwei.metadata, { pause_ab: "", pause_bis: "" }, "ein leerer Wert loescht das Metadatum bei Stripe");
});

// ── DIE ECHTEN WEGE, LOKALE DATENBANK ────────────────────────────────────────

test("echte Wege gegen die lokale Datenbank", { skip: LOKAL ? false : "nur gegen eine lokale Datenbank" }, async (t) => {
  const { db } = await import("../db/index.ts");
  const S = await import("../db/schema.ts");
  const { eq, and, inArray } = await import("drizzle-orm");

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  PZ.probezeitCacheLeeren();
  const konten = [];
  after(async () => {
    if (konten.length) await db.delete(S.users).where(inArray(S.users.id, konten));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    PZ.probezeitCacheLeeren();
    globalThis.fetch = echtesFetch;
  });

  const heute = zuerichTag(new Date());
  let nummer = 41790000900 + Math.floor(Math.random() * 90);
  /** Ein Konto mit Abo; `pause` in Tagen relativ zu heute (Zuerich). */
  async function konto({ pause = null, gutschrift = 8, telegramChat = null, whatsapp = false } = {}) {
    const id = randomUUID();
    konten.push(id);
    const sub = `sub_${id.slice(0, 8)}`;
    subUser.set(sub, id);
    await db.insert(S.users).values({ id, email: `abo-pause-${id}@test.invalid`, name: "Paula Pause" });
    const abIso = pause ? tagPlus(heute, pause.ab) : null;
    const bisIso = pause ? tagPlus(heute, pause.bis) : null;
    const ende = mitternacht(tagPlus(pause ? bisIso : heute, gutschrift));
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
      aboKuendigt: false,
      aboSubscriptionId: sub,
      stripeCustomerId: `cus_${id.slice(0, 8)}`,
      aboPauseAb: pause ? mitternacht(abIso) : null,
      aboPauseBis: pause ? mitternacht(bisIso) : null,
    });
    let to = null;
    if (telegramChat != null) await db.insert(S.connections).values({ userId: id, provider: "telegram", externalId: String(telegramChat) });
    if (whatsapp) {
      to = String(nummer++);
      await db.insert(S.connections).values({ userId: id, provider: "whatsapp", externalId: to });
    }
    return { id, sub, to, abIso, bisIso };
  }

  await t.test("Gates: Chat bekommt die Antwort mit Knopf, Hintergrund ist ausgesetzt, jeder Modellweg gesperrt", async () => {
    const p = await konto({ pause: { ab: -30, bis: 60 } });
    const frei = await konto();
    PZ.probezeitCacheLeeren();
    const chat = await B.darfChatten(p.id);
    assert.equal(chat.erlaubt, false);
    assert.equal(chat.nachricht, P.pauseAntwort(p.bisIso));
    const proaktiv = await B.darfProaktiv(p.id, "briefing");
    assert.equal(proaktiv.erlaubt, false);
    assert.equal(proaktiv.nachricht, `Abo pausiert bis ${A.datumText(p.bisIso)} — briefing ausgesetzt.`);
    const alarm = await B.darfProaktiv(p.id, "alert");
    assert.equal(alarm.erlaubt, false, "auch der Alarm kostet ein Modell — in der Pause nicht");
    await assert.rejects(() => B.sperreBeiGesamtbudget("meal", p.id), (e) => e.name === "AboPausiert" && /pausiert/.test(e.message));
    await assert.rejects(() => B.sperreBeiGesamtbudget("alert", p.id), (e) => e.name === "AboPausiert");
    assert.equal(await B.aboPauseAntwort(p.id), P.pauseAntwort(p.bisIso));
    assert.equal((await B.darfChatten(frei.id)).erlaubt, true);
    await B.sperreBeiGesamtbudget("meal", frei.id);
    assert.equal(await B.aboPauseAntwort(frei.id), null);
  });

  await t.test("pausieren und zurueck: Stripe bekommt trial_end, die Datenbank die Kopie, die Gates sehen sie sofort", async () => {
    const k = await konto();
    // Der Chat laeuft — und die Gates haben das Konto damit im Zwischenspeicher.
    // Ohne Leeren nach dem Pausieren saehen sie bis zu einer Minute den alten Stand.
    assert.equal((await B.darfChatten(k.id)).erlaubt, true);
    stripeAufrufe.length = 0;
    const bisIso = P.plusMonate(heute, 3);
    const r = await AB.pausiereAbo(k.id, { abIso: heute, bisIso });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match(r.text, /Nächste Zahlung am/);
    assert.equal(stripeAufrufe.length, 1);
    const { params } = stripeAufrufe[0];
    const erwartet = mitternacht(tagPlus(bisIso, 8));
    assert.equal(params.trial_end, erwartet.getTime() / 1000);
    assert.equal(params.metadata.pause_ab, mitternacht(heute).toISOString());
    assert.equal(params.metadata.pause_bis, mitternacht(bisIso).toISOString());
    const [zeile] = await db.select().from(S.athleteProfiles).where(eq(S.athleteProfiles.userId, k.id));
    assert.equal(zeile.aboStatus, "trialing");
    assert.equal(zeile.aboPauseAb.toISOString(), mitternacht(heute).toISOString());
    assert.equal(zeile.aboBis.toISOString(), erwartet.toISOString());
    // Im selben Zug: der Zwischenspeicher ist geleert, der Chat antwortet automatisch.
    assert.equal((await B.darfChatten(k.id)).erlaubt, false);

    stripeAufrufe.length = 0;
    const zurueck = await AB.reaktiviereAbo(k.id);
    assert.equal(zurueck.ok, true, JSON.stringify(zurueck));
    assert.match(zurueck.text, /^Dein Abo läuft wieder/);
    const z = stripeAufrufe[0].params;
    const morgen8 = mitternacht(tagPlus(heute, 8));
    assert.equal(z.trial_end, morgen8.getTime() / 1000, "die 8 angehaengten Tage laufen ab heute");
    assert.equal(z.metadata.pause_ab, mitternacht(heute).toISOString(), "die Pause hat stattgefunden");
    assert.ok(Math.abs(Date.parse(z.metadata.pause_bis) - Date.now()) < 60_000, "und endet jetzt");
    assert.equal((await B.darfChatten(k.id)).erlaubt, true);
    const [danach] = await db.select().from(S.athleteProfiles).where(eq(S.athleteProfiles.userId, k.id));
    assert.ok(danach.aboPauseBis.getTime() <= Date.now(), "abo_pause_bis bleibt als Spur fuer die Planpflege");
  });

  await t.test("eine vereinbarte Pause zuruecknehmen loescht sie bei Stripe", async () => {
    const k = await konto({ pause: { ab: 5, bis: 40 }, gutschrift: 3 });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    const r = await AB.reaktiviereAbo(k.id);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match(r.text, /Pause ist gestrichen/);
    const { params } = stripeAufrufe[0];
    assert.deepEqual(params.metadata, { pause_ab: "", pause_bis: "" });
    const alteZahlung = mitternacht(tagPlus(k.abIso, 3));
    assert.equal(params.trial_end, alteZahlung.getTime() / 1000);
    const [zeile] = await db.select().from(S.athleteProfiles).where(eq(S.athleteProfiles.userId, k.id));
    assert.equal(zeile.aboPauseAb, null);
    assert.equal(zeile.aboPauseBis, null);
  });

  await t.test("lehnt die Karte ab, bleibt die Pause — und der Athlet liest es", async () => {
    const k = await konto({ pause: { ab: -10, bis: 20 }, gutschrift: 0 });
    PZ.probezeitCacheLeeren();
    stripeAufrufe.length = 0;
    stripeVerhalten = () => {
      const e = new Error("Your card was declined.");
      e.type = "StripeCardError";
      e.statusCode = 402;
      throw e;
    };
    try {
      const r = await AB.reaktiviereAbo(k.id);
      assert.equal(r.ok, false);
      assert.equal(r.grund, "zahlung");
      assert.equal(r.text, AB.ZAHLUNG_TEXT);
      assert.equal(stripeAufrufe[0].params.trial_end, "now");
      assert.equal(stripeAufrufe[0].params.payment_behavior, "error_if_incomplete");
    } finally {
      stripeVerhalten = null;
    }
    PZ.probezeitCacheLeeren();
    assert.equal((await B.darfChatten(k.id)).erlaubt, false, "nichts geschrieben, die Pause laeuft weiter");
  });

  await t.test("Telegram: Antwort mit Knopf, ohne Modell und ohne Download — dann Angebot, dann Ja", async () => {
    const chat = 8_800_000_000 + Math.floor(Math.random() * 99_999_999);
    const k = await konto({ pause: { ab: -20, bis: 30 }, telegramChat: chat });
    PZ.probezeitCacheLeeren();
    const nachricht = (extra) => ({ message: { message_id: 10, date: Math.floor(Date.now() / 1000), chat: { id: chat, type: "private" }, ...extra } });
    const an = () => telegram.filter((x) => x.methode === "sendMessage" && x.rumpf.chat_id === chat);

    neu();
    await handleTelegramUpdate(nachricht({ text: "Wie sieht mein Plan morgen aus?" }));
    assert.deepEqual(sonst, [], "kein Modellaufruf");
    assert.equal(an().length, 1);
    assert.match(an()[0].rumpf.text, /pausiert/);
    assert.deepEqual(an()[0].rumpf.reply_markup.inline_keyboard.flat().map((x) => x.callback_data), ["ap:r"]);

    neu();
    await handleTelegramUpdate(nachricht({ voice: { file_id: "stimme", duration: 4, mime_type: "audio/ogg" } }));
    assert.deepEqual(sonst, []);
    assert.equal(telegram.some((x) => x.methode === "getFile"), false, "keine Aufnahme geholt");
    assert.match(an()[0]?.rumpf.text ?? "", /pausiert/);

    neu();
    await handleTelegramUpdate(nachricht({ photo: [{ file_id: "foto" }], caption: "Mein Znacht" }));
    assert.equal(telegram.some((x) => x.methode === "getFile"), false, "kein Foto geholt");
    assert.match(an()[0]?.rumpf.text ?? "", /pausiert/);

    const knopf = (data, message_id) => ({
      callback_query: { id: `cb-${randomUUID()}`, data, message: { message_id, date: Math.floor(Date.now() / 1000), chat: { id: chat, type: "private" } } },
    });
    neu();
    await handleTelegramUpdate(knopf("ap:r", 11));
    const angebot = an()[0];
    assert.match(angebot.rumpf.text, /^Ab sofort läuft dein Abo wieder\. Nächste Zahlung: /);
    assert.deepEqual(angebot.rumpf.reply_markup.inline_keyboard.flat().map((x) => x.callback_data), ["ap:j", "ap:n"]);

    neu();
    stripeAufrufe.length = 0;
    // GLEICHZEITIG, und Stripe antwortet verzoegert: so lesen beide Tipps den
    // pausierten Stand, bevor einer schreibt. Nacheinander getippt faende der
    // zweite schlicht keine Pause mehr — dann prueft der Test die Sperre nicht
    // (G18: ohne sie blieb die sequenzielle Fassung gruen).
    stripeVerhalten = async (id, params) => {
      await new Promise((r) => setTimeout(r, 400));
      return baueSub(id, params);
    };
    try {
      await Promise.all([handleTelegramUpdate(knopf("ap:j", 12)), handleTelegramUpdate(knopf("ap:j", 12))]);
    } finally {
      stripeVerhalten = null;
    }
    assert.equal(stripeAufrufe.length, 1, "zwei Tipps auf Ja ergeben EINEN Aufruf bei Stripe");
    assert.match(an().map((x) => x.rumpf.text).join(" "), /Dein Abo läuft wieder/);
    assert.equal(await B.aboPauseAntwort(k.id), null);
  });

  await t.test("Telegram: Abbrechen laesst die Pause laufen", async () => {
    const chat = 8_800_000_000 + Math.floor(Math.random() * 99_999_999);
    const k = await konto({ pause: { ab: -20, bis: 30 }, telegramChat: chat });
    PZ.probezeitCacheLeeren();
    neu();
    stripeAufrufe.length = 0;
    await handleTelegramUpdate({ callback_query: { id: "cb-n", data: "ap:n", message: { message_id: 20, date: Math.floor(Date.now() / 1000), chat: { id: chat, type: "private" } } } });
    assert.equal(stripeAufrufe.length, 0);
    assert.ok(telegram.some((x) => x.methode === "answerCallbackQuery" && /Pause läuft weiter/.test(x.rumpf.text ?? "")));
    assert.notEqual(await B.aboPauseAntwort(k.id), null);
  });

  await t.test("WhatsApp: Antwort mit Knopf, dann Angebot mit Ja und Abbrechen", async () => {
    const k = await konto({ pause: { ab: -20, bis: 30 }, whatsapp: true });
    PZ.probezeitCacheLeeren();
    const eingang = (nachricht) => ({
      entry: [{ changes: [{ value: { messages: [{ from: k.to, id: `wamid.ein.${randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), ...nachricht }] } }] }],
    });
    const knoepfe = () => meta.filter((m) => m.rumpf?.type === "interactive").map((m) => m.rumpf.interactive);

    neu();
    await handleWhatsAppUpdate(eingang({ type: "text", text: { body: "Hallo Coach" } }));
    assert.deepEqual(sonst, [], "kein Modellaufruf");
    const [antwort] = knoepfe();
    assert.match(antwort.body.text, /pausiert/);
    assert.deepEqual(antwort.action.buttons.map((b) => b.reply.id), ["ap:r"]);

    neu();
    await handleWhatsAppUpdate(eingang({ type: "audio", audio: { id: "media1", mime_type: "audio/ogg", voice: true } }));
    assert.deepEqual(sonst, []);
    assert.equal(meta.some((m) => m.url.includes("media1")), false, "keine Aufnahme geholt");

    neu();
    await handleWhatsAppUpdate(eingang({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "ap:r", title: WF.ABO_KNOPF_TITEL } }, context: { id: "wamid.knopf1" } }));
    const [angebot] = knoepfe();
    assert.match(angebot.body.text, /^Ab sofort läuft dein Abo wieder/);
    assert.deepEqual(angebot.action.buttons.map((b) => b.reply.id), ["ap:j", "ap:n"]);

    neu();
    stripeAufrufe.length = 0;
    await handleWhatsAppUpdate(eingang({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "ap:n", title: "Abbrechen" } }, context: { id: "wamid.knopf2" } }));
    assert.equal(stripeAufrufe.length, 0);
    assert.notEqual(await B.aboPauseAntwort(k.id), null);

    // Ja, zweimal gleichzeitig unter DERSELBEN Nachricht (Meta schickt jeden
    // Tipp als eigene Nachricht, die Kennung der Knopf-Nachricht steht in
    // context.id): EIN Aufruf bei Stripe. Verzoegert wie bei Telegram, sonst
    // faende der zweite Tipp nur keine Pause mehr.
    neu();
    stripeAufrufe.length = 0;
    stripeVerhalten = async (id, params) => {
      await new Promise((r) => setTimeout(r, 400));
      return baueSub(id, params);
    };
    // Die Kennung ist je Lauf neu: die Reservierung bleibt in verarbeitete_updates
    // stehen, ein zweiter Testlauf faende sonst „schon beansprucht“.
    const knopfNachricht = `wamid.knopf3.${randomUUID()}`;
    const ja = () => eingang({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "ap:j", title: "Ja, aktivieren" } }, context: { id: knopfNachricht } });
    try {
      await Promise.all([handleWhatsAppUpdate(ja()), handleWhatsAppUpdate(ja())]);
    } finally {
      stripeVerhalten = null;
    }
    assert.equal(stripeAufrufe.length, 1, "zwei Tipps auf Ja ergeben EINEN Aufruf bei Stripe");
    assert.ok(meta.some((m) => /Dein Abo läuft wieder/.test(m.rumpf?.text?.body ?? "")), "die Bestaetigung kommt");
    assert.equal(await B.aboPauseAntwort(k.id), null);
  });

  await t.test("Hintergrund: kein Morgengruss, faellige Nachrichten entfallen, Serien laufen weiter", async () => {
    const k = await konto({ pause: { ab: -20, bis: 30 } });
    PZ.probezeitCacheLeeren();
    const [einmal] = await db
      .insert(S.scheduledMessages)
      .values({ userId: k.id, sendAt: new Date(Date.now() - 5 * 60_000), text: "Denk an die Physio!", anlass: "Erinnerung" })
      .returning({ id: S.scheduledMessages.id });
    neu();
    const out = await runDueProactiveWork(k.id);
    assert.deepEqual(sonst, [], "kein Modellaufruf");
    assert.equal(telegram.length + meta.length, 0, "keine Nachricht");
    assert.equal(out.briefing, "ausgesetzt", "ein Zustand, kein Fehler");
    assert.match(out.briefingGrund, /^Abo pausiert bis /);
    assert.equal(out.geplantEntfallen, 1);
    const [zeile] = await db.select().from(S.scheduledMessages).where(eq(S.scheduledMessages.id, einmal.id));
    assert.ok(zeile.canceledAt, "entfallen statt gesendet");
    assert.equal(zeile.sentAt, null);
  });

  await t.test("Erinnerung: einmal, drei Tage vor dem Ende, mit Datum und Betrag", async (u) => {
    // Derselbe Durchgang laeuft in tests/aboKuendigung.test.mjs, und er nimmt alle Konten.
    u.after(await pausenDurchgangExklusiv());
    const chat = 8_800_000_000 + Math.floor(Math.random() * 99_999_999);
    const k = await konto({ pause: { ab: -40, bis: 3 }, telegramChat: chat });
    PZ.probezeitCacheLeeren();
    const zehnUhr = new Date(mitternacht(heute).getTime() + 10 * 3_600_000);
    neu();
    const r = await ER.pruefePauseErinnerungen({ COACH_PROBEZEIT_AKTIV: "1" }, zehnUhr);
    const an = telegram.filter((x) => x.methode === "sendMessage" && x.rumpf.chat_id === chat);
    assert.equal(an.length, 1, JSON.stringify(r));
    assert.match(an[0].rumpf.text, new RegExp(`^In 3 Tagen, am ${A.datumText(k.bisIso).replace(/\./g, "\\.")}, ist deine Pause vorbei`));
    assert.match(an[0].rumpf.text, new RegExp(`Nächste Zahlung am .* \\(${MONATSPREIS}\\)`));
    const [verlauf] = await db.select().from(S.coachMessages).where(and(eq(S.coachMessages.userId, k.id), eq(S.coachMessages.role, "assistant")));
    assert.match(verlauf.content, /ist deine Pause vorbei/, "auch im Chatverlauf");
    neu();
    await ER.pruefePauseErinnerungen({ COACH_PROBEZEIT_AKTIV: "1" }, zehnUhr);
    assert.equal(telegram.filter((x) => x.methode === "sendMessage" && x.rumpf.chat_id === chat).length, 0, "einmal je Pause");
    // Nachts nicht.
    const k2 = await konto({ pause: { ab: -40, bis: 3 }, telegramChat: chat + 1 });
    neu();
    await ER.pruefePauseErinnerungen({ COACH_PROBEZEIT_AKTIV: "1" }, new Date(mitternacht(heute).getTime() + 3 * 3_600_000));
    assert.equal(telegram.filter((x) => x.rumpf.chat_id === chat + 1).length, 0, `um 03 Uhr nicht (${k2.id})`);
  });

  await t.test("Sprachnachricht im Browser: keine Transkription, ein Satz mit dem Weg", async () => {
    const k = await konto({ pause: { ab: -20, bis: 30 } });
    PZ.probezeitCacheLeeren();
    const form = new FormData();
    form.set("audio", new Blob([new Uint8Array(400)], { type: "audio/webm" }), "aufnahme.webm");
    form.set("dauer", "3");
    neu();
    const r = await verarbeiteSprachnachricht(k.id, form);
    assert.deepEqual(sonst, [], "kein Modellaufruf");
    assert.equal(r.status, 403);
    assert.equal(r.body.grund, "pausiert");
    assert.equal(r.body.meldung, P.pauseHinweis(k.bisIso));
  });
});
