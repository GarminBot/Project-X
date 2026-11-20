// Das Abo (lib/abo.ts) und sein Anschluss an die Probezeit (lib/probezeit.ts).
//
// Die Regel "gilt das Abo?" ist rein und wird hier Fall fuer Fall festgehalten;
// dazu die Waechter, die dieses Bauwerk zusammenhalten: die Rechtstexte sind
// oeffentlich und sagen, was Stripe fuer TWINT verlangt, /abo bleibt hinter
// der Anmeldung, und es gibt genau EINEN Schreibpfad fuer den Abo-Zustand.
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

const { aboAktiv, aboLage, zustandAusSubscription, planAusPreisId, idVon, datumText, PREISE, JAHR_ERSPARNIS_CHF, ABO_KULANZ_TAGE, ZAHLUNGSVERZUG_TAGE, LEERES_ABO } =
  await import("../lib/abo.ts");
const { probezeitLage, probezeitText, hinweisAnzeigen, probezeitFuer, probezeitCacheLeeren, probezeitSperrtext } = await import("../lib/probezeit.ts");
const { istOeffentlich, OEFFENTLICH_EXAKT } = await import("../lib/oeffentlichePfade.ts");
const { inhaltsSeite } = await import("../lib/landingDoc.ts");
const { publicAppUrl } = await import("../lib/appUrl.ts");
const { stripeKonfiguriert, stripePreise } = await import("../lib/stripe.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohne = (p) =>
  lies(p)
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

const TAG = 86_400_000;
const JETZT = new Date("2026-09-08T10:00:00Z");
const inTagen = (n) => new Date(JETZT.getTime() + n * TAG);
const abo = (status, bisTage, extra = {}) => ({ ...LEERES_ABO, status, bis: bisTage == null ? null : inTagen(bisTage), ...extra });

test("aboAktiv: active/trialing bis Periodenende plus Kulanz, past_due bis zur Verzugsfrist, alles andere nie", () => {
  for (const s of ["active", "trialing"]) {
    assert.equal(aboAktiv(abo(s, 20), JETZT), true, `${s} mitten in der Periode`);
    assert.equal(aboAktiv(abo(s, -ABO_KULANZ_TAGE), JETZT), true, `${s} am letzten Kulanztag`);
    assert.equal(aboAktiv(abo(s, -ABO_KULANZ_TAGE - 1), JETZT), false, `${s} einen Tag nach der Kulanz — der Webhook blieb aus, der Zugang laeuft aus`);
  }
  assert.equal(aboAktiv(abo("past_due", -ZAHLUNGSVERZUG_TAGE), JETZT), true, "offene Zahlung: Zugang bleibt bis zur Frist");
  assert.equal(aboAktiv(abo("past_due", -ZAHLUNGSVERZUG_TAGE - 1), JETZT), false);
  for (const s of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"]) {
    assert.equal(aboAktiv(abo(s, 20), JETZT), false, `${s} gilt nie, auch mit Periodenende in der Zukunft`);
  }
  assert.equal(aboAktiv(null, JETZT), false);
  assert.equal(aboAktiv(LEERES_ABO, JETZT), false);
  // Ohne Periodenende: ein aktiver Status gilt (kein zahlender Kunde soll an einem fehlenden Feld scheitern), ein beendeter nicht.
  assert.equal(aboAktiv(abo("active", null), JETZT), true);
  assert.equal(aboAktiv(abo("canceled", null), JETZT), false);
  // Ein unlesbares Datum zaehlt wie "kein Datum".
  assert.equal(aboAktiv({ status: "active", bis: "kein datum" }, JETZT), true);
});

test("zustandAusSubscription: Periodenende auf der Position (basil) vor der Subscription (alt), Plan aus der Preis-ID, Kunde als Text oder Objekt", () => {
  const preise = { monat: "price_m", jahr: "price_j" };
  const basil = {
    id: "sub_1",
    status: "active",
    customer: { id: "cus_1" },
    cancel_at_period_end: true,
    current_period_end: 1_000, // die alte Stelle — darf NICHT gewinnen
    items: { data: [{ current_period_end: 1_800_000_000, price: { id: "price_j" } }] },
    metadata: { userId: " u-1 " },
  };
  const r = zustandAusSubscription(basil, preise);
  assert.equal(r.userId, "u-1");
  assert.deepEqual(r.zustand, {
    status: "active",
    bis: new Date(1_800_000_000 * 1000),
    plan: "jahr",
    kuendigt: true,
    subscriptionId: "sub_1",
    customerId: "cus_1",
    // Ohne Pause-Metadaten keine Pause (lib/aboPause.ts).
    pauseAb: null,
    pauseBis: null,
  });

  const alt = { id: "sub_2", status: "past_due", customer: "cus_2", current_period_end: 1_700_000_000, items: { data: [{ price: { id: "price_m" } }] } };
  const a = zustandAusSubscription(alt, preise);
  assert.equal(a.userId, null);
  assert.equal(a.zustand.bis.getTime(), 1_700_000_000 * 1000);
  assert.equal(a.zustand.plan, "monat");
  assert.equal(a.zustand.kuendigt, false);
  assert.equal(a.zustand.customerId, "cus_2");

  // Unbekannte Preis-ID ohne Takt: kein Plan — nie geraten.
  assert.equal(zustandAusSubscription({ id: "s", status: "active", customer: null, items: { data: [{ price: { id: "price_x" } }] } }, preise).zustand.plan, null);
  assert.equal(planAusPreisId(null, preise), null);
  assert.equal(planAusPreisId("price_m", { monat: null, jahr: null }), null);
  assert.equal(planAusPreisId(null, preise, { interval: "month", interval_count: 1 }), null, "ohne Preis kein Plan, auch mit Takt");
});

test("Preiswechsel: ein Abo auf dem alten Preis bleibt Monats- oder Jahresabo (Takt des Preises)", () => {
  // Nach dem Wechsel vom 20.11.2026 nennt die Umgebung nur noch die neuen
  // Preis-IDs. Die bestehenden Abos laufen auf den alten, bis der Betreiber
  // sie umstellt — und duerfen bis dahin ihren Plan nicht verlieren.
  const preise = { monat: "price_m_neu", jahr: "price_j_neu" };
  const monat = { interval: "month", interval_count: 1 };
  const jahr = { interval: "year", interval_count: 1 };
  assert.equal(planAusPreisId("price_m_alt", preise, monat), "monat");
  assert.equal(planAusPreisId("price_j_alt", preise, jahr), "jahr");
  assert.equal(planAusPreisId("price_j_alt", preise, { interval: "year" }), "jahr", "ohne interval_count heisst es einmal");
  // Die ID aus der Umgebung geht vor: sie ist die Zuordnung, die der Betreiber gesetzt hat.
  assert.equal(planAusPreisId("price_m_neu", preise, jahr), "monat");
  assert.equal(planAusPreisId("price_j_neu", preise, monat), "jahr");
  // Ein anderer Takt ist keiner unserer Plaene.
  assert.equal(planAusPreisId("price_x", preise, { interval: "month", interval_count: 3 }), null);
  assert.equal(planAusPreisId("price_x", preise, { interval: "week", interval_count: 1 }), null);
  assert.equal(planAusPreisId("price_x", preise, { interval: null }), null);
  assert.equal(planAusPreisId("price_x", preise, null), null);

  // Durch die ganze Zuordnung: so kommt eine Subscription im Webhook an (die
  // Position traegt den vollen Preis samt recurring).
  const alt = (id, takt) => ({ id: "sub_alt", status: "active", customer: "cus_9", items: { data: [{ current_period_end: 1_800_000_000, price: { id, recurring: takt } }] } });
  assert.equal(zustandAusSubscription(alt("price_m_alt", monat), preise).zustand.plan, "monat");
  assert.equal(zustandAusSubscription(alt("price_j_alt", jahr), preise).zustand.plan, "jahr");
  assert.equal(zustandAusSubscription(alt("price_m_neu", monat), preise).zustand.plan, "monat");
  assert.equal(idVon(undefined), null);
  assert.equal(idVon({ id: "x" }), "x");
});

test("aboLage: ein Satz je Lage, mit Datum in der Zeitzone des Athleten", () => {
  const tz = "Europe/Zurich";
  assert.equal(aboLage(null, { jetzt: JETZT, timezone: tz }).text, "Kein Abo.");
  const aktiv = aboLage(abo("active", 20, { plan: "monat" }), { jetzt: JETZT, timezone: tz });
  assert.equal(aktiv.aktiv, true);
  assert.match(aktiv.text, /^Monatlich aktiv — verlängert sich am 28\.09\.2026\.$/);
  const gekuendigt = aboLage(abo("active", 20, { plan: "jahr", kuendigt: true }), { jetzt: JETZT, timezone: tz });
  assert.match(gekuendigt.text, /Jährlich gekündigt — läuft noch bis 28\.09\.2026/);
  assert.equal(gekuendigt.kuendigt, true);
  const verzug = aboLage(abo("past_due", -2, { plan: "monat" }), { jetzt: JETZT, timezone: tz });
  assert.equal(verzug.aktiv, true);
  assert.equal(verzug.verzug, true);
  assert.equal(verzug.verzugBis, "2026-09-13");
  assert.match(verzug.text, /Zahlung offen/);
  const beendet = aboLage(abo("canceled", -10), { jetzt: JETZT, timezone: tz });
  assert.equal(beendet.aktiv, false);
  assert.match(beendet.text, /Abo beendet am 29\.08\.2026/);
  assert.match(aboLage(abo("past_due", -30), { jetzt: JETZT, timezone: tz }).text, /Zahlung fehlgeschlagen/);
  // Die Periode endet um 23:30Z — in Zuerich ist das schon der naechste Tag.
  const spaet = aboLage({ ...LEERES_ABO, status: "active", bis: new Date("2026-11-06T23:30:00Z") }, { jetzt: JETZT, timezone: tz });
  assert.equal(spaet.bis, "2026-11-07");
  assert.equal(datumText(null), "—");
});

test("probezeitLage: ein gueltiges Abo gewinnt vor Freischaltung und Anker — ein beendetes faellt auf den Anker zurueck", () => {
  const anker = { setupCompletedAt: inTagen(-60), timezone: "Europe/Zurich", jetzt: JETZT, heute: "2026-09-08" };
  const mitAbo = probezeitLage({ ...anker, abo: abo("active", 20, { plan: "monat" }) });
  assert.equal(mitAbo.status, "abo");
  assert.match(mitAbo.abo.text, /Monatlich aktiv/);
  assert.equal(probezeitText(mitAbo), mitAbo.abo.text, "der Text der Lage IST der Abo-Satz");
  // Freischaltung und Abo zugleich: das Abo ist die Wahrheit, die Freischaltung waere nur ein Geschenk.
  assert.equal(probezeitLage({ ...anker, freiDauerhaft: true, abo: abo("active", 20) }).status, "abo");
  // Beendetes Abo: die normale Lage aus dem Anker (hier: abgelaufen).
  assert.equal(probezeitLage({ ...anker, abo: abo("canceled", -5) }).status, "abgelaufen");
  // Ausdruecklich uebergebenes aboAktiv ueberstimmt (Tests, Sonderfaelle).
  assert.equal(probezeitLage({ ...anker, abo: abo("canceled", -5), aboAktiv: true }).status, "abo");
  assert.equal(probezeitLage({ ...anker, abo: abo("active", 20), aboAktiv: false }).status, "abgelaufen");
  // Ohne abo-Feld: wie bisher.
  assert.equal(probezeitLage({ ...anker }).status, "abgelaufen");
});

test("hinweisAnzeigen beim Abo: nur bei offener Zahlung — und der Sperrtext nennt den Weg zum Abo", () => {
  const AN = { COACH_PROBEZEIT_AKTIV: "1" };
  const anker = { setupCompletedAt: inTagen(-60), timezone: "Europe/Zurich", jetzt: JETZT, heute: "2026-09-08" };
  assert.equal(hinweisAnzeigen(probezeitLage({ ...anker, abo: abo("active", 20) }), AN), false);
  assert.equal(hinweisAnzeigen(probezeitLage({ ...anker, abo: abo("past_due", -1) }), AN), true, "der Athlet soll vom Verzug erfahren, BEVOR der Zugang auslaeuft");
  assert.equal(hinweisAnzeigen(probezeitLage({ ...anker, abo: abo("past_due", -1) }), {}), false, "ohne Schalter nichts");
  // Die Adresse kommt aus APP_URL (heute sniixx.com, nach dem Wechsel app.sniixx.com).
  for (const text of [probezeitSperrtext(14), probezeitSperrtext(30), probezeitSperrtext(null)]) {
    assert.ok(text.includes(`(${new URL(publicAppUrl()).host}/abo)`), text);
  }
});

test("Preise: 29 CHF im Monat, 299 CHF im Jahr (seit 20.11.2026) — wie in den AGB, im Impressum und auf der Startseite", async () => {
  // Bewusst festgenagelt: ein Preiswechsel ist ein Entscheid, kein Nebeneffekt.
  // Wer hier aendert, aendert auch die Preise bei Stripe (DEPLOYMENT.md 12f).
  assert.equal(PREISE.monat.chf, 29);
  assert.equal(PREISE.jahr.chf, 299);
  assert.equal(PREISE.jahr.jeMonat, 24.92);
  assert.equal(JAHR_ERSPARNIS_CHF, 49);
  // Die Texte sind von Hand geschrieben (Rechtstexte: was dort steht, ist
  // vereinbart). Deshalb liest dieser Test sie gegen PREISE: jeder
  // Frankenbetrag darin ist einer der Preise, und beide Preise stehen drin.
  // Am 20.11.2026 haette sonst ein vergessener alter Preis in den AGB
  // ueberlebt.
  const { MCP_PREISE } = await import("../lib/mcp/zugang.ts");
  const erlaubt = new Set([PREISE.monat.chf, PREISE.jahr.chf, PREISE.jahr.jeMonat, MCP_PREISE.monat.chf, MCP_PREISE.jahr.chf]);
  for (const seite of ["agb", "impressum", "landing"]) {
    // Mit dem Kopf: die Beschreibung der AGB fuer Suchmaschinen nennt die Preise auch.
    const { kopf, text: rumpf } = inhaltsSeite(seite);
    const text = [...Object.values(kopf).filter((v) => typeof v === "string"), rumpf].join("\n");
    assert.match(text, new RegExp(`(?<![\\d.])${PREISE.monat.chf} CHF`), `${seite}: Monatspreis`);
    assert.match(text, new RegExp(`(?<![\\d.])${PREISE.jahr.chf} CHF`), `${seite}: Jahrespreis`);
    const betraege = [...text.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*CHF/g)].map((m) => Number(m[1]));
    for (const b of betraege) assert.ok(erlaubt.has(b), `${seite}: ${b} CHF ist keiner der Preise aus lib/abo.ts`);
  }
  // /abo rechnet die Ersparnis des Jahresabos, statt sie zu umschreiben: bis
  // zum 20.11.2026 stand dort „zwei Monate geschenkt“ (bei 299 sind es 1.7).
  const abo = ohne("../app/abo/page.tsx");
  assert.doesNotMatch(abo, /Monate? geschenkt/);
  assert.match(abo, /\$\{JAHR_ERSPARNIS_CHF\} CHF weniger als zwölf Monate einzeln/);
});

test("Waechter: die Rechtstexte sind oeffentlich, /abo und der Rest nicht", () => {
  for (const p of ["/impressum", "/agb", "/api/webhooks/stripe"]) {
    assert.equal(istOeffentlich(p), true, `${p} muss ohne Konto erreichbar sein`);
    assert.equal(istOeffentlich(p + "/"), true);
  }
  for (const p of ["/abo", "/impressumx", "/agb-alt", "/api/webhooks/stripe/x", "/api/abo"]) {
    assert.equal(istOeffentlich(p), false, `${p} muss geschuetzt bleiben`);
  }
  assert.ok(OEFFENTLICH_EXAKT.includes("/api/webhooks/stripe"));
});

test("Waechter: Impressum und AGB tragen, was Stripe fuer die TWINT-Freischaltung prueft", () => {
  const imp = inhaltsSeite("impressum");
  assert.equal(imp.kopf.titel, "Impressum");
  for (const s of ["Sniixx Intelligence", "Einzelfirma", "Fynn Zumstein", "Haltenstrasse 10", "5444 Künten", "Schweiz", "info@sniixx.com", "Stripe", "TWINT"]) {
    assert.ok(imp.text.includes(s), `Impressum ohne "${s}"`);
  }
  const agb = inhaltsSeite("agb");
  assert.equal(agb.kopf.titel, "Allgemeine Geschäftsbedingungen");
  for (const s of ["30 Tage", "keine medizinische Anwendung", "TWINT", "Kündigung", "jederzeit", "Widerrufsrecht", "Schweizer Recht", "Stripe", "Sniixx Intelligence"]) {
    assert.ok(agb.text.includes(s), `AGB ohne "${s}"`);
  }
  // Die Datenschutzerklaerung nennt Stripe als Zahlungsdienstleister und die Aufbewahrung der Belege.
  const ds = inhaltsSeite("datenschutz");
  assert.match(ds.text, /\*\*Zahlung\.\*\*/);
  assert.match(ds.text, /Stripe Payments Europe/);
  assert.match(ds.text, /zehn Jahren/);
  // Und beide neuen Texte ohne kaputte Kodierung.
  for (const s of [imp.text, agb.text, ds.text]) assert.equal(s.includes(String.fromCharCode(0xfffd)), false);
});

test("Waechter: Fusszeile verlinkt Impressum, AGB und Datenschutz; die zwei Seiten rufen keine Athletendaten", () => {
  const layout = lies("../app/layout.tsx");
  // Seit dem 25.09.2026 ueber lib/wechsel.ts: heute die eigene Seite, nach
  // dem Wechsel die Fassung der Website (tests/wechsel.test.mjs).
  for (const p of ["/impressum", "/agb", "/datenschutz"]) assert.ok(layout.includes(`href={rechtstextAdresse("${p}", publicAppUrl())}`), `Fusszeile ohne ${p}`);
  for (const seite of ["impressum", "agb"]) {
    const src = ohne(`../app/${seite}/page.tsx`);
    assert.equal(/requireExistingUser|getCurrentUser|repo/.test(src), false, `${seite}: liest keine Athletendaten`);
    assert.match(src, new RegExp(`inhaltsSeite\\("${seite}"\\)`));
  }
});

test("Waechter: Stripe ohne Schluessel ist ehrlich aus — und die Route exportiert nur Handler", () => {
  const aus = stripeKonfiguriert({});
  assert.equal(aus.ok, false);
  assert.deepEqual(aus.fehlt, ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONAT", "STRIPE_PRICE_JAHR"]);
  const teils = stripeKonfiguriert({ STRIPE_SECRET_KEY: "sk", STRIPE_WEBHOOK_SECRET: "wh", STRIPE_PRICE_MONAT: "m" });
  assert.deepEqual(teils.ok === false && teils.fehlt, ["STRIPE_PRICE_JAHR"]);
  const an = stripeKonfiguriert({ STRIPE_SECRET_KEY: " sk ", STRIPE_WEBHOOK_SECRET: "wh", STRIPE_PRICE_MONAT: "m", STRIPE_PRICE_JAHR: "j" });
  assert.deepEqual(an, { ok: true, secretKey: "sk", webhookSecret: "wh", preise: { monat: "m", jahr: "j" } });
  assert.deepEqual(stripePreise({}), { monat: null, jahr: null });

  const route = ohne("../app/api/webhooks/stripe/route.ts");
  const exporte = [...route.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]).sort();
  assert.deepEqual(exporte, ["POST", "maxDuration", "runtime"], "eine Route-Datei darf nichts anderes exportieren");
  assert.equal(route.includes("next/server"), false, "ohne next/server bleibt der Handler im Test-Runner ladbar");
  // Die Seite /abo verlangt eine Sitzung und schreibt den Zustand nur ueber den
  // einen Pfad — seit dem 04.11.2026 ueber lib/aboAbgleich.ts, das dafuer
  // setzeAboZustand nimmt (getestet in tests/aboKuendigung.test.mjs).
  const seite = ohne("../app/abo/page.tsx");
  assert.match(seite, /requireExistingUser\(\)/);
  assert.match(seite, /gleicheAboAb\(/);
  assert.match(ohne("../lib/aboAbgleich.ts"), /setzeAboZustand\(/);
});

test("Waechter: genau EIN Schreibpfad fuer den Abo-Zustand (repo.setzeAboZustand) — kein Formular, kein Werkzeug", () => {
  const repo = ohne("../lib/repo.ts");
  assert.equal((repo.match(/aboStatus: z\.status/g) ?? []).length, 1);
  for (const datei of ["../lib/settingsTool.ts", "../lib/actions.ts", "../lib/adminActions.ts", "../lib/einrichtenActions.ts", "../lib/aboActions.ts"]) {
    const src = ohne(datei);
    assert.equal(/aboStatus|aboBis|aboPlan|aboKuendigt/.test(src), false, `${datei} fasst den Abo-Zustand an`);
  }
  // Die Aktionen schreiben hoechstens die Kundennummer — und nur die.
  const aktionen = ohne("../lib/aboActions.ts");
  assert.match(aktionen, /setzeStripeCustomerId\(/);
  assert.match(aktionen, /formData\.get\("agb"\) !== "on"/, "ohne AGB-Haken keine Weiterleitung");
  assert.match(aktionen, /pruefeUndZaehle\("abo"/, "Checkout-Sitzungen sind gezaehlt");
});

// ── Gegen die echte Datenbank: das Gate ────────────────────────────────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { darfChatten } = await import("../lib/budget.ts");
const { leseProbezeitAnker, leseAbo } = await import("../lib/repo.ts");

async function konto(extra = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `abo-${randomUUID()}@test.local`, name: "Abo" })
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

test("Gate: ein aktives Abo oeffnet den Chat trotz abgelaufener Probezeit — ein beendetes nicht", async (t) => {
  const bezahlt = await konto({ aboStatus: "active", aboBis: new Date(Date.now() + 20 * TAG), aboPlan: "jahr", stripeCustomerId: "cus_test_" + randomUUID() });
  const beendet = await konto({ aboStatus: "canceled", aboBis: new Date(Date.now() - 5 * TAG), aboPlan: "monat" });
  const verzug = await konto({ aboStatus: "past_due", aboBis: new Date(Date.now() - 2 * TAG), aboPlan: "monat" });
  t.after(async () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
    for (const uid of [bezahlt, beendet, verzug]) await db.delete(users).where(eq(users.id, uid));
  });

  const anker = await leseProbezeitAnker(bezahlt);
  assert.equal(anker.abo.status, "active");
  assert.equal(anker.abo.plan, "jahr");
  assert.ok(anker.abo.customerId.startsWith("cus_test_"));
  assert.deepEqual(await leseAbo(beendet), {
    status: "canceled",
    bis: (await leseAbo(beendet)).bis,
    plan: "monat",
    kuendigt: false,
    subscriptionId: null,
    customerId: null,
    pauseAb: null,
    pauseBis: null,
  });
  assert.equal(await leseAbo(randomUUID()), null);

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  assert.equal((await probezeitFuer(bezahlt)).status, "abo");
  assert.equal((await darfChatten(bezahlt)).erlaubt, true, "bezahlt: der Coach arbeitet");
  assert.equal((await probezeitFuer(beendet)).status, "abgelaufen");
  assert.equal((await darfChatten(beendet)).erlaubt, false, "beendet und Probezeit vorbei: Sperre");
  assert.equal((await probezeitFuer(verzug)).status, "abo", "offene Zahlung innerhalb der Frist: noch Zugang");
  assert.equal((await darfChatten(verzug)).erlaubt, true);
});
