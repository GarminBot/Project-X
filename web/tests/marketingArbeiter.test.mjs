// Der Zugang fuer Claude-Code-Routinen (lib/marketing/arbeiter.ts) gegen die
// lokale Datenbank — ueber die echten Routen, wo es geht: Schluessel, Drossel,
// Start, Werkzeuge mit den Grenzen der App, eigene Bilder, Abschluss. Und dass
// die App dabei nie selbst ein Modell ruft, ausser der zweiten Meinung.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const m = zeile.match(/^(DATABASE_URL|ENCRYPTION_KEY|MARKETING_BILD_SCHLUESSEL)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");

// Telegram abfangen — /ende meldet neue Freigaben sofort. Ein Platzhalter-Token, damit der
// Versand bis zum abgefangenen Netzaufruf kommt.
process.env.TELEGRAM_BOT_TOKEN ||= "123456:test-token";
const echtesFetch = globalThis.fetch;
const netz = { telegram: [], fremd: [], fotoFehler: false };
globalThis.fetch = async (u, init) => {
  const url = String(u);
  if (url.includes("api.telegram.org")) {
    let body = {};
    try {
      body = JSON.parse(init?.body ?? "{}");
    } catch {
      body = {};
    }
    netz.telegram.push({ url, body });
    if (netz.fotoFehler && (url.endsWith("/sendPhoto") || url.endsWith("/sendMediaGroup"))) {
      return new Response(JSON.stringify({ ok: false, error_code: 400, description: "Bad Request: wrong file identifier/HTTP URL specified" }), { status: 400, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { "content-type": "application/json" } });
  }
  netz.fremd.push(url);
  return echtesFetch(u, init);
};

// Alle Importe VOR dem ersten test() (CLAUDE.md, Morgennachricht 01.10.).
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { count, eq, inArray, like } = await import("drizzle-orm");
const A = await import("../lib/marketing/arbeiter.ts");
const E = await import("../lib/marketing/einstellungen.ts");
const { faelligeRollen, heuteGelaufen, marketingTakt, TAKT_SETTINGS_ID } = await import("../lib/marketing/takt.ts");
const { raeumeBilderAuf } = await import("../lib/marketing/bilderSpeicher.ts");
const { meldeWartende } = await import("../lib/marketing/freigabeTelegram.ts");
const { entscheideUndFuehreAus } = await import("../lib/marketing/entscheiden.ts");
const { vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { neuesWissen } = await import("../lib/marketing/wissen.ts");
const { bildUrl } = await import("../lib/marketing/bilder.ts");
const routeStart = await import("../app/api/marketing/arbeiter/start/route.ts");
const routeWerkzeug = await import("../app/api/marketing/arbeiter/werkzeug/route.ts");
const routeBild = await import("../app/api/marketing/arbeiter/bild/route.ts");
const routeEnde = await import("../app/api/marketing/arbeiter/ende/route.ts");
const routeLage = await import("../app/api/marketing/arbeiter/lage/route.ts");
const sharp = (await import("sharp")).default;
const { marketingExklusiv } = await import("./marketingSperre.mjs");
let sperreFrei = null;

const MARKER = `Arbeiter${randomUUID().slice(0, 6)}`;
const ADRESSE = "https://app.test/api/marketing/arbeiter";
let SCHLUESSEL = "";
let altEinst = null;
let altArbeiter = null;
let altTakt = null;
const angelegt = { users: [], laeufe: [], wissen: [] };

const png = (b, h) => sharp({ create: { width: b, height: h, channels: 3, background: "#D92B20" } }).png().toBuffer();
const anfrage = (pfad, { methode = "POST", rumpf, schluessel = SCHLUESSEL, ip = "10.0.0.1", typ = "application/json" } = {}) =>
  new Request(`${ADRESSE}${pfad}`, {
    method: methode,
    headers: { ...(schluessel ? { authorization: `Bearer ${schluessel}` } : {}), "x-forwarded-for": ip, "content-type": typ },
    body: methode === "GET" ? undefined : rumpf instanceof Uint8Array || Buffer.isBuffer(rumpf) ? rumpf : JSON.stringify(rumpf ?? {}),
  });
const antwort = async (r) => ({ status: r.status, daten: await r.json() });
const lauf = async (id) => (await db.select().from(S.marketingLaeufe).where(eq(S.marketingLaeufe.id, id)))[0];
const freigeben = async () => ({ urteil: "freigeben", gruende: [], aenderung: "" });

before(async () => {
  sperreFrei = await marketingExklusiv();
  [altEinst] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  [altArbeiter] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, A.ARBEITER_SETTINGS_ID));
  [altTakt] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, TAKT_SETTINGS_ID));
  const admin = randomUUID();
  await db.insert(S.users).values({ id: admin, email: `${MARKER.toLowerCase()}@test.local`, name: `Admin ${MARKER}` });
  await db.insert(S.athleteProfiles).values({ userId: admin, role: "admin" });
  angelegt.users.push(admin);
  // Telegram fuer die Freigaben: der Test-Admin bekommt eine Verknuepfung.
  await db.insert(S.connections).values({ userId: admin, provider: "telegram", externalId: "987650" }).onConflictDoNothing();
  vergissBetreiber();
  // Marke & Recht bleibt hier in der App (zweite Meinung sofort) — die
  // Vorschlaege dieser Datei sollen auf dich warten, nicht auf die Routine.
  // Marke & Recht als Routine: tests/marketingRecht.test.mjs.
  await E.speichereEinstellungen(
    { ...E.VORGABEN, motor: { ...E.VORGABEN.motor, social: "abo", designer: "abo", seo: "abo", recht: "app", analyst: "abo" }, autonomie: { ...E.VORGABEN.autonomie, social: 3 } },
    null,
  );
  SCHLUESSEL = await A.erzeugeSchluessel(null);
});

/** Vor jedem Test ohne Abo-Laeufe — sonst stoesst die Tagesgrenze (4 je Rolle) an Laeufe der Tests davor. Lokal sind es nur Testdaten. */
beforeEach(async () => {
  const ids = (await db.select({ id: S.marketingLaeufe.id }).from(S.marketingLaeufe).where(eq(S.marketingLaeufe.anlass, "abo"))).map((r) => r.id);
  if (!ids.length) return;
  await db.delete(S.marketingAktionen).where(inArray(S.marketingAktionen.laufId, ids));
  await db.delete(S.marketingBilder).where(inArray(S.marketingBilder.laufId, ids));
  await db.delete(S.marketingLaeufe).where(inArray(S.marketingLaeufe.id, ids));
});

after(async () => {
  const ids = (await db.select({ id: S.marketingLaeufe.id }).from(S.marketingLaeufe).where(eq(S.marketingLaeufe.anlass, "abo"))).map((r) => r.id);
  const alle = [...new Set([...ids, ...angelegt.laeufe])];
  if (alle.length) {
    await db.delete(S.marketingAktionen).where(inArray(S.marketingAktionen.laufId, alle));
    await db.delete(S.marketingBilder).where(inArray(S.marketingBilder.laufId, alle));
    await db.delete(S.marketingLaeufe).where(inArray(S.marketingLaeufe.id, alle));
  }
  await db.delete(S.marketingBilder).where(eq(S.marketingBilder.rolle, `test-${MARKER}`));
  if (angelegt.wissen.length) await db.delete(S.marketingWissen).where(inArray(S.marketingWissen.id, angelegt.wissen));
  await db.delete(S.rateLimits).where(like(S.rateLimits.bucket, "marketing-arbeiter%"));
  for (const [id, alt] of [[E.MARKETING_SETTINGS_ID, altEinst], [A.ARBEITER_SETTINGS_ID, altArbeiter], [TAKT_SETTINGS_ID, altTakt]]) {
    await db.delete(S.engineSettings).where(eq(S.engineSettings.id, id));
    if (alt) await db.insert(S.engineSettings).values(alt);
  }
  if (angelegt.users.length) await db.delete(S.users).where(inArray(S.users.id, angelegt.users));
  vergissBetreiber();
  globalThis.fetch = echtesFetch;
  await sperreFrei?.();
});

// ── Schluessel und Drossel ─────────────────────────────────────────────────

test("Ohne oder mit falschem Schluessel kein Zugang — gespeichert ist nur der Hash", async () => {
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", schluessel: "", ip: "10.1.0.1" }))).status, 401);
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", schluessel: `sxm_${"x".repeat(43)}`, ip: "10.1.0.1" }))).status, 401);
  const ok = await antwort(await routeLage.GET(anfrage("/lage", { methode: "GET", ip: "10.1.0.1" })));
  assert.equal(ok.status, 200);
  // Seit dem 11.10.2026 koennen alle zehn Rollen ueber das Abo laufen (ABO_ROLLEN):
  // der Analyst, hier auf „abo“ gestellt, zaehlt mit; recht steht hier auf „app“.
  assert.deepEqual(ok.daten.ueberClaudeCode.sort(), ["analyst", "designer", "seo", "social"]);
  const [z] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, A.ARBEITER_SETTINGS_ID));
  assert.ok(!JSON.stringify(z.settings).includes(SCHLUESSEL), "der Schluessel steht nicht in der Datenbank");
  assert.equal(z.settings.hash.length, 64);
  assert.ok(z.settings.zuletzt, "die letzte Nutzung ist vermerkt");
});

test("Wer raet, ist nach 20 Fehlversuchen draussen — ein Erfolg setzt den Zaehler zurueck", async () => {
  const ip = "10.2.0.1";
  const falsch = () => routeLage.GET(anfrage("/lage", { methode: "GET", schluessel: "falsch-falsch-falsch-falsch", ip }));
  for (let i = 0; i < 19; i++) assert.equal((await falsch()).status, 401);
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", ip }))).status, 200, "der eigene Schluessel kommt durch");
  // Nur wenn der Erfolg den Zaehler zurueckgesetzt hat, ist hier noch Platz:
  // ohne Zuruecksetzen stuende er nach 19 + 1 + 19 bei 39 von 20.
  for (let i = 0; i < 19; i++) assert.equal((await falsch()).status, 401);
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", ip }))).status, 200, "der Erfolg hat den Zaehler zurueckgesetzt");
  for (let i = 0; i < 20; i++) await falsch();
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", ip }))).status, 429, "nach 20 Fehlversuchen auch mit dem richtigen nicht");
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", ip: "10.2.0.2" }))).status, 200, "andere IP nicht betroffen");
});

test("Widerrufen: danach kommt niemand mehr herein, ein neuer Schluessel gilt sofort", async () => {
  await A.widerrufeSchluessel();
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", ip: "10.3.0.1" }))).status, 401);
  SCHLUESSEL = await A.erzeugeSchluessel(null);
  assert.equal((await routeLage.GET(anfrage("/lage", { methode: "GET", ip: "10.3.0.1" }))).status, 200);
});

// ── Start ──────────────────────────────────────────────────────────────────

test("Start: eine Rolle in der App wird abgewiesen, eine ueber Claude Code bekommt Prompt, Auftrag und ihre Werkzeuge", async () => {
  const app = await antwort(await routeStart.POST(anfrage("/start", { rumpf: { rolle: "cmo" } })));
  assert.equal(app.status, 409);
  assert.match(app.daten.fehler, /läuft in der App/);
  const r = await antwort(await routeStart.POST(anfrage("/start", { rumpf: { rolle: "social" } })));
  assert.equal(r.status, 200, JSON.stringify(r.daten));
  angelegt.laeufe.push(r.daten.laufId);
  assert.match(r.daten.system, /Social/i);
  const namen = r.daten.werkzeuge.map((w) => w.name);
  assert.ok(namen.includes("vorschlag_instagram_beitrag"), namen.join(", "));
  assert.ok(!namen.some((n) => n.startsWith("vorschlag_google")), "keine Werkzeuge anderer Rollen");
  assert.match(r.daten.hinweis, /eigene Folie/i);
  assert.equal((await lauf(r.daten.laufId)).anlass, "abo");
  const doppelt = await antwort(await routeStart.POST(anfrage("/start", { rumpf: { rolle: "social" } })));
  assert.equal(doppelt.status, 409, "derselbe Lauf nicht zweimal gleichzeitig");
  await A.beendeLauf({ laufId: r.daten.laufId, zusammenfassung: "Test" });
});

test("Start: der Designer ohne Auftrag hat nichts zu tun — kurz protokolliert, kein offener Lauf", async () => {
  const r = await antwort(await routeStart.POST(anfrage("/start", { rumpf: { rolle: "designer" } })));
  assert.equal(r.status, 200);
  assert.equal(r.daten.ok, false);
  assert.equal(r.daten.nichtsZuTun, true);
  const [z] = await db.select().from(S.marketingLaeufe).where(eq(S.marketingLaeufe.rolle, "designer")).orderBy(S.marketingLaeufe.startAm);
  assert.ok(z && z.status === "uebersprungen");
  const w = await neuesWissen({ art: "auftrag", titel: `Folien ${MARKER}`, text: "Drei Folien zur Erholung.", daten: { an: "designer", von: "cmo" }, von: "cmo" });
  angelegt.wissen.push(w);
  const mit = await antwort(await routeStart.POST(anfrage("/start", { rumpf: { rolle: "designer" } })));
  assert.equal(mit.daten.ok, true, "mit offenem Auftrag laeuft er");
  await A.beendeLauf({ laufId: mit.daten.laufId, zusammenfassung: "Test" });
});

// ── Werkzeuge und Bilder ───────────────────────────────────────────────────

test("Werkzeug: ein Lese-Werkzeug laeuft und steht im Lauf; ein fremder oder beendeter Lauf nicht", async () => {
  const s = await A.starteLauf("social");
  const r = await antwort(await routeWerkzeug.POST(anfrage("/werkzeug", { rumpf: { laufId: s.laufId, name: "bild_vorlagen_lesen", eingabe: {} } })));
  assert.equal(r.status, 200);
  assert.match(r.daten.text, /eigen: deine selbst gestaltete Folie/, "ueber Claude Code gibt es die eigene Folie");
  assert.equal((await lauf(s.laufId)).schritte.length, 1);
  assert.equal((await routeWerkzeug.POST(anfrage("/werkzeug", { rumpf: { laufId: randomUUID(), name: "inhalte_lesen", eingabe: {} } }))).status, 404);
  const fremd = await antwort(await routeWerkzeug.POST(anfrage("/werkzeug", { rumpf: { laufId: s.laufId, name: "vorschlag_google_kampagne", eingabe: {} } })));
  assert.match(fremd.daten.text, /Unbekanntes Werkzeug/, "Werkzeuge anderer Rollen gibt es fuer sie nicht");
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
  assert.equal((await routeWerkzeug.POST(anfrage("/werkzeug", { rumpf: { laufId: s.laufId, name: "inhalte_lesen", eingabe: {} } }))).status, 409);
});

test("Bild: nur genaue Masse, nur Bilder, neu kodiert als PNG — und nur Rollen mit Bildern", async () => {
  const s = await A.starteLauf("social");
  const falsch = await antwort(await routeBild.POST(anfrage(`/bild?laufId=${s.laufId}&format=hoch`, { rumpf: await png(1000, 1000), typ: "image/png" })));
  assert.equal(falsch.status, 422);
  assert.match(falsch.daten.fehler, /1080×1350/);
  const kein = await routeBild.POST(anfrage(`/bild?laufId=${s.laufId}&format=hoch`, { rumpf: Buffer.from("kein bild"), typ: "image/png" }));
  assert.equal(kein.status, 415);
  const jpeg = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#FAF7F6" } }).jpeg().toBuffer();
  const ok = await antwort(await routeBild.POST(anfrage(`/bild?laufId=${s.laufId}&format=hoch`, { rumpf: jpeg, typ: "image/jpeg" })));
  assert.equal(ok.status, 200, JSON.stringify(ok.daten));
  const [b] = await db.select().from(S.marketingBilder).where(eq(S.marketingBilder.id, ok.daten.bildId));
  assert.equal((await sharp(b.png).metadata()).format, "png", "als PNG gespeichert");
  assert.equal(b.format, "hoch");
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
  const seo = await A.starteLauf("seo");
  const verboten = await routeBild.POST(anfrage(`/bild?laufId=${seo.laufId}&format=hoch`, { rumpf: jpeg, typ: "image/jpeg" }));
  assert.equal(verboten.status, 403, "der SEO-Experte laedt keine Bilder");
  await A.beendeLauf({ laufId: seo.laufId, zusammenfassung: "Test" });
});

test("Vorschlag mit eigener Folie: ohne Bild ungueltig, im falschen Format ungueltig — mit Bild wartet er auf dich, auch auf Stufe 3", async () => {
  const s = await A.starteLauf("social");
  const quadrat = await A.speichereBild({ laufId: s.laufId, format: "quadrat", daten: await png(1080, 1080) });
  const hoch = await A.speichereBild({ laufId: s.laufId, format: "hoch", daten: await png(1080, 1350) });
  const beitrag = (bild) => ({
    folien: [{ vorlage: "eigen", fotos: [], titel: "Dein Plan kennt deine Nacht", text: "Schlechte Nacht? Der Plan passt sich an.", ...(bild ? { bild } : {}) }],
    beschriftung: "Schlechte Nacht, und der Plan bleibt gleich? Bei Sniixx nicht.",
    geplantFuer: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    begruendung: "Test",
  });
  const ohne = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitrag(null) }, new Date(), { zweiteMeinung: freigeben });
  assert.match(ohne.text, /UNGUELTIG/);
  const erfunden = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitrag(randomUUID()) }, new Date(), { zweiteMeinung: freigeben });
  assert.match(erfunden.text, /gibt es nicht/);
  const format = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitrag(quadrat.bildId) }, new Date(), { zweiteMeinung: freigeben });
  assert.match(format.text, /Format quadrat hochgeladen, hier braucht es hoch/);
  const gut = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitrag(hoch.bildId) }, new Date(), { zweiteMeinung: freigeben });
  assert.match(gut.text, /^WARTET/, gut.text);
  const [z] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.laufId, s.laufId));
  assert.equal(z.status, "wartet", "Stufe 3 reicht nicht — ein Bild prueft der Code nicht");
  assert.equal(z.pruefung.eigeneBilder, 1);
  const e = await antwort(await routeEnde.POST(anfrage("/ende", { rumpf: { laufId: s.laufId, zusammenfassung: "Ein Beitrag vorgeschlagen." } })));
  assert.equal(e.status, 200, JSON.stringify(e.daten));
  assert.equal(e.daten.vorschlaege, 1);
  assert.equal((await lauf(s.laufId)).status, "fertig");
});

test("Ueber das Abo nur eigene Folien: eine fertige App-Vorlage (abgelehnt am 11.10.) ist ungueltig und erzeugt keine Zeile", async () => {
  const s = await A.starteLauf("social");
  const hoch = await A.speichereBild({ laufId: s.laufId, format: "hoch", daten: await png(1080, 1350) });
  const folien = [
    { vorlage: "eigen", fotos: [], bild: hoch.bildId, titel: "Dein Plan kennt deine Nacht", text: "Schlechte Nacht? Der Plan passt sich an." },
    { vorlage: "liste", titel: "So reagiert Sniixx", text: "Erholung gegen deine eigene Norm" },
  ];
  const eingabe = { folien, beschriftung: "Schlechte Nacht? Bei Sniixx nicht.", geplantFuer: new Date(Date.now() + 3 * 86_400_000).toISOString(), begruendung: "Test" };
  const r = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe }, new Date(), { zweiteMeinung: freigeben });
  assert.match(r.text, /^UNGUELTIG: Die Vorlagen liste sind abgelehnt/, r.text);
  assert.equal((await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.laufId, s.laufId))).length, 0, "keine Zeile");
  const nurEigen = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: { ...eingabe, folien: [folien[0]] } }, new Date(), { zweiteMeinung: freigeben });
  assert.match(nurEigen.text, /^WARTET/, "mit nur eigenen Folien geht es — die Sperre trifft nur die alten Vorlagen");
});

test("Grenzen zaehlen aus der Datenbank: hoechstens 6 Vorschlaege und 80 Schritte je Lauf", async () => {
  const s = await A.starteLauf("social");
  for (let i = 0; i < 6; i++) {
    await db.insert(S.marketingAktionen).values({ rolle: "social", laufId: s.laufId, typ: "instagram.beitrag", nutzlast: {}, titel: `G${i} ${MARKER}`, begruendung: "x", stufe: 3, status: "wartet" });
  }
  const r = await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: {} }, new Date(), { zweiteMeinung: freigeben });
  assert.match(r.text, /Höchstens 6 Vorschläge/);
  await db.update(S.marketingLaeufe).set({ schritte: Array.from({ length: 80 }, () => ({ werkzeug: "inhalte_lesen", eingabe: "", ergebnis: "" })) }).where(eq(S.marketingLaeufe.id, s.laufId));
  await assert.rejects(() => A.rufeWerkzeug({ laufId: s.laufId, name: "inhalte_lesen", eingabe: {} }), /Höchstens 80/);
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
});

test("Wird die Rolle mitten im Lauf zurueck in die App gestellt, endet der Lauf beim naechsten Schritt", async () => {
  const s = await A.starteLauf("social");
  const e = await E.ladeEinstellungen();
  await E.speichereEinstellungen({ ...e, motor: { ...e.motor, social: "app" } }, null);
  const r = await antwort(await routeWerkzeug.POST(anfrage("/werkzeug", { rumpf: { laufId: s.laufId, name: "inhalte_lesen", eingabe: {} } })));
  assert.equal(r.status, 423);
  await E.speichereEinstellungen({ ...e, motor: { ...e.motor, social: "abo" } }, null);
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
});

test("Bild-Adresse: ein eigenes Bild kommt nur in seinem Format zurueck", async () => {
  const s = await A.starteLauf("social");
  const b = await A.speichereBild({ laufId: s.laufId, format: "hoch", daten: await png(1080, 1350) });
  assert.ok(await A.ladeEigenesBild(b.bildId, "hoch"));
  assert.equal(await A.ladeEigenesBild(b.bildId, "quadrat"), null);
  assert.equal(await A.ladeEigenesBild("kein-uuid", "hoch"), null);
  const url = bildUrl("https://app.test", { vorlage: "eigen", titel: "T", bild: b.bildId }, "hoch", { jpeg: true });
  assert.match(url, /v=eigen/);
  assert.match(url, /a=jpg/);
  await A.beendeLauf({ laufId: s.laufId, zusammenfassung: "Test" });
});

// ── Takt ───────────────────────────────────────────────────────────────────

test("Takt: Rollen ueber Claude Code startet er nicht — und ihre Laeufe gelten erst nach drei Stunden als abgebrochen", async () => {
  // Ein Montag, 12 Uhr in Zuerich: Social waere faellig.
  const montag = new Date("2026-10-12T10:00:00Z");
  const ohne = faelligeRollen({ jetzt: montag, heuteGelaufen: new Set(), mitAuftrag: new Set(), analystHeuteFertig: true });
  assert.ok(ohne.some((f) => f.rolle === "social"));
  const mit = faelligeRollen({ jetzt: montag, heuteGelaufen: new Set(), mitAuftrag: new Set(), analystHeuteFertig: true, ueberAbo: new Set(["social"]) });
  assert.ok(!mit.some((f) => f.rolle === "social"));
  const jetzt = Date.now();
  const [abo1h] = await db.insert(S.marketingLaeufe).values({ rolle: "social", anlass: "abo", status: "laeuft", startAm: new Date(jetzt - 3_600_000) }).returning();
  const [abo4h] = await db.insert(S.marketingLaeufe).values({ rolle: "seo", anlass: "abo", status: "laeuft", startAm: new Date(jetzt - 4 * 3_600_000) }).returning();
  const [app30] = await db.insert(S.marketingLaeufe).values({ rolle: "analyst", anlass: "takt", status: "laeuft", startAm: new Date(jetzt - 30 * 60_000) }).returning();
  angelegt.laeufe.push(abo1h.id, abo4h.id, app30.id);
  await marketingTakt({ mitRollen: false });
  assert.equal((await lauf(abo1h.id)).status, "laeuft", "eine Stunde ist fuer Opus normal");
  assert.equal((await lauf(abo4h.id)).status, "fehler");
  assert.match((await lauf(abo4h.id)).fehler, /nicht abgeschlossen/);
  assert.equal((await lauf(app30.id)).status, "fehler", "ein App-Lauf nach 20 Minuten wie bisher");
});

test("Kein Modellaufruf der App ausser der zweiten Meinung — der Zugang selbst ruft kein Modell", () => {
  assert.equal(netz.fremd.filter((u) => /openrouter|anthropic/.test(u)).length, 0, netz.fremd.join(", "));
});

// ── Aus der Pruefung vom 10.10.2026 ────────────────────────────────────────

const beitragMit = (i, folie) => ({
  folien: [folie ?? { vorlage: "titel", titel: `Plan ${i}`, text: `Dein Plan passt sich an, Woche ${i}.` }],
  beschriftung: `Beitrag ${i}: dein Plan kennt deine Nacht und deinen Kalender.`,
  geplantFuer: new Date(Date.now() + (3 + i) * 86_400_000).toISOString(),
  begruendung: `Test ${i}`,
});

test("Gleichzeitig: neun Vorschlaege auf einmal, genau sechs kommen durch — die Sperre auf dem Lauf haelt die Grenze", async () => {
  const s = await A.starteLauf("social");
  // Ueber das Abo nur eigene Folien (seit 11.10.) — sonst waeren alle neun ungueltig und die Grenze ungeprueft.
  const b = await A.speichereBild({ laufId: s.laufId, format: "hoch", daten: await png(1080, 1350) });
  const langsam = async () => {
    await new Promise((r) => setTimeout(r, 40));
    return { urteil: "freigeben", gruende: [], aenderung: "" };
  };
  const r = await Promise.all(
    Array.from({ length: 9 }, (_, i) =>
      A.rufeWerkzeug(
        { laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitragMit(i, { vorlage: "eigen", fotos: [], bild: b.bildId, titel: `Plan ${i}`, text: `Dein Plan passt sich an, Woche ${i}.` }) },
        new Date(),
        { zweiteMeinung: langsam },
      ),
    ),
  );
  const abgewiesen = r.filter((x) => /Höchstens 6 Vorschläge/.test(x.text));
  assert.equal(abgewiesen.length, 3, r.map((x) => x.text.slice(0, 40)).join(" | "));
  const [{ n }] = await db.select({ n: count() }).from(S.marketingAktionen).where(eq(S.marketingAktionen.laufId, s.laufId));
  assert.equal(Number(n), 6);
  assert.equal((await lauf(s.laufId)).schritte.length, 10, "jeder Aufruf ein Schritt, keiner verloren (9 Vorschlaege + 1 Bild)");
});

test("Gleichzeitig: zwei Starts derselben Rolle — genau einer laeuft", async () => {
  const [a, b] = await Promise.allSettled([A.starteLauf("seo"), A.starteLauf("seo")]);
  const gut = [a, b].filter((x) => x.status === "fulfilled" && x.value.ok);
  const nein = [a, b].filter((x) => x.status === "rejected");
  assert.equal(gut.length, 1);
  assert.equal(nein.length, 1);
  assert.equal(nein[0].reason.status, 409);
  assert.match(nein[0].reason.message, /gerade ein anderer Lauf|läuft schon/);
});

test("Abgestuerzte Routine: ein still stehender Lauf wird nach 30 Minuten abgeloest, ein arbeitender nicht", async () => {
  const s = await A.starteLauf("seo");
  const vor = (min) => new Date(Date.now() - min * 60_000);
  await db.update(S.marketingLaeufe).set({ startAm: vor(50), schritte: [{ werkzeug: "inhalte_lesen", eingabe: "", ergebnis: "", am: vor(5).toISOString() }] }).where(eq(S.marketingLaeufe.id, s.laufId));
  await assert.rejects(() => A.starteLauf("seo"), /läuft schon/);
  await db.update(S.marketingLaeufe).set({ schritte: [{ werkzeug: "inhalte_lesen", eingabe: "", ergebnis: "", am: vor(40).toISOString() }] }).where(eq(S.marketingLaeufe.id, s.laufId));
  const neu = await A.starteLauf("seo");
  assert.equal(neu.ok, true);
  const alt = await lauf(s.laufId);
  assert.equal(alt.status, "fehler");
  assert.match(alt.fehler, /Abgelöst/);
});

test("Tagesgrenzen: hoechstens 4 Laeufe je Rolle und 60 Bilder am Tag", async () => {
  for (let i = 0; i < 4; i++) await db.insert(S.marketingLaeufe).values({ rolle: "seo", anlass: "abo", status: "fertig", startAm: new Date(Date.now() - (i + 1) * 60_000) });
  await assert.rejects(() => A.starteLauf("seo"), (err) => err.status === 429 && /4-mal/.test(err.message));
  const s = await A.starteLauf("social");
  const klein = await png(10, 10);
  await db.insert(S.marketingBilder).values(Array.from({ length: 60 }, () => ({ rolle: `test-${MARKER}`, format: "hoch", png: klein, bytes: klein.byteLength, sha256: "x" })));
  const gross = await png(1080, 1350);
  await assert.rejects(() => A.speichereBild({ laufId: s.laufId, format: "hoch", daten: gross }), (err) => err.status === 429 && /60 je Tag/.test(err.message));
  await db.delete(S.marketingBilder).where(eq(S.marketingBilder.rolle, `test-${MARKER}`));
});

test("Aufraeumen: unbenutzte Bilder nach 30 Tagen weg — verwendete und junge bleiben", async () => {
  const klein = await png(10, 10);
  const alt = new Date(Date.now() - 31 * 86_400_000);
  const [weg] = await db.insert(S.marketingBilder).values({ rolle: `test-${MARKER}`, format: "hoch", png: klein, bytes: 1, sha256: "x", createdAt: alt }).returning();
  const [benutzt] = await db.insert(S.marketingBilder).values({ rolle: `test-${MARKER}`, format: "hoch", png: klein, bytes: 1, sha256: "x", createdAt: alt }).returning();
  const [jung] = await db.insert(S.marketingBilder).values({ rolle: `test-${MARKER}`, format: "hoch", png: klein, bytes: 1, sha256: "x" }).returning();
  const [aktion] = await db
    .insert(S.marketingAktionen)
    .values({ rolle: "social", typ: "instagram.beitrag", nutzlast: { folien: [{ vorlage: "eigen", bild: benutzt.id, titel: "T" }] }, titel: `Aufraeumen ${MARKER}`, begruendung: "x", stufe: 3, status: "ausgefuehrt" })
    .returning();
  try {
    assert.ok((await raeumeBilderAuf()) >= 1);
    const da = new Set((await db.select({ id: S.marketingBilder.id }).from(S.marketingBilder).where(eq(S.marketingBilder.rolle, `test-${MARKER}`))).map((b) => b.id));
    assert.ok(!da.has(weg.id), "das alte, unbenutzte ist weg");
    assert.ok(da.has(benutzt.id), "das verwendete bleibt");
    assert.ok(da.has(jung.id), "das junge bleibt");
  } finally {
    await db.delete(S.marketingAktionen).where(eq(S.marketingAktionen.id, aktion.id));
    await db.delete(S.marketingBilder).where(eq(S.marketingBilder.rolle, `test-${MARKER}`));
  }
});

test("Telegram: eigene Folien kommen als Bilder vor der Freigabe — ohne Bilder kein Ja-Knopf, und der Ja-Weg prueft das", async () => {
  const s = await A.starteLauf("social");
  const b = await A.speichereBild({ laufId: s.laufId, format: "hoch", daten: await png(1080, 1350) });
  const eigen = (i) => ({ vorlage: "eigen", fotos: [], bild: b.bildId, titel: `Eigene Folie ${i}`, text: "Dein Plan kennt deine Nacht." });
  await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitragMit(1, eigen(1)) }, new Date(), { zweiteMeinung: freigeben });
  netz.telegram.length = 0;
  await meldeWartende();
  const [z1] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.laufId, s.laufId));
  const fotos = netz.telegram.filter((t) => t.url.endsWith("/sendPhoto") || t.url.endsWith("/sendMediaGroup"));
  assert.equal(fotos.length, 1, "die Bilder gehen vor der Nachricht hinaus");
  assert.match(JSON.stringify(fotos[0].body), /a=jpg/);
  const nachricht = netz.telegram.find((t) => t.url.endsWith("/sendMessage") && JSON.stringify(t.body.reply_markup ?? {}).includes(z1.id));
  assert.ok(nachricht, "die Freigabe-Nachricht kam");
  assert.ok(JSON.stringify(nachricht.body.reply_markup).includes(`mk:j:${z1.id}`), "mit gezeigten Bildern gibt es das Ja");
  assert.match(nachricht.body.text, /selbst gestaltet/);
  assert.equal(z1.telegram.bilderGezeigt, true);

  netz.fotoFehler = true;
  try {
    await A.rufeWerkzeug({ laufId: s.laufId, name: "vorschlag_instagram_beitrag", eingabe: beitragMit(2, eigen(2)) }, new Date(), { zweiteMeinung: freigeben });
    netz.telegram.length = 0;
    await meldeWartende();
  } finally {
    netz.fotoFehler = false;
  }
  const z2 = (await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.laufId, s.laufId))).find((a) => a.id !== z1.id);
  const ohne = netz.telegram.find((t) => t.url.endsWith("/sendMessage") && JSON.stringify(t.body.reply_markup ?? {}).includes(z2.id));
  assert.ok(ohne);
  assert.ok(!JSON.stringify(ohne.body.reply_markup).includes(`mk:j:${z2.id}`), "ohne Bilder kein Ja-Knopf");
  assert.equal(z2.telegram.bilderGezeigt, false);
  const e = await entscheideUndFuehreAus(z2.id, "ja", undefined, { ueberTelegram: true });
  assert.equal(e.ok, false);
  assert.match(e.kurz, /auf der Seite/);
  assert.equal((await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, z2.id)))[0].status, "wartet", "das Ja ueber Telegram zaehlt nicht");
});

test("Heute gelaufen: auch Laeufe einer Routine zaehlen — eine zurueckgestellte Rolle laeuft nicht zweimal", async () => {
  await db.insert(S.marketingLaeufe).values({ rolle: "cmo", anlass: "abo", status: "fertig", startAm: new Date() });
  assert.ok((await heuteGelaufen(new Date())).some((g) => g.rolle === "cmo"));
});

test("Designer: eine eigene Folie im Kreativ-Vorschlag muss es geben, im Format ihres Einsatzes", async () => {
  const w = await neuesWissen({ art: "auftrag", titel: `Kreativ ${MARKER}`, text: "Drei Folien.", daten: { an: "designer", von: "cmo" }, von: "cmo" });
  angelegt.wissen.push(w);
  const s = await A.starteLauf("designer");
  const b = await A.speichereBild({ laufId: s.laufId, format: "hoch", daten: await png(1080, 1350) });
  const variante = (bild) => ({ fuer: "instagram", varianten: [{ vorlage: "eigen", titel: "Folie", text: "Text", bild, fotos: [] }], begruendung: "Test" });
  const erfunden = await A.rufeWerkzeug({ laufId: s.laufId, name: "kreativ_vorschlagen", eingabe: variante(randomUUID()) });
  assert.match(erfunden.text, /gibt es nicht im Format hoch/);
  const meta = await A.rufeWerkzeug({ laufId: s.laufId, name: "kreativ_vorschlagen", eingabe: { ...variante(b.bildId), fuer: "meta" } });
  assert.match(meta.text, /gibt es nicht im Format quadrat/, "ein Hochformat-Bild taugt nicht fuer eine Meta-Anzeige");
  const gut = await A.rufeWerkzeug({ laufId: s.laufId, name: "kreativ_vorschlagen", eingabe: variante(b.bildId) });
  assert.match(gut.text, /abgelegt/);
  const kreativ = (await db.select().from(S.marketingWissen).where(eq(S.marketingWissen.art, "kreativ"))).filter((k) => JSON.stringify(k.daten).includes(b.bildId));
  assert.equal(kreativ.length, 1);
  angelegt.wissen.push(kreativ[0].id);
});

test("Der eindeutige Index laesst nur einen laufenden Abo-Lauf je Rolle zu — und starteLauf erkennt den Verstoss", async () => {
  await db.insert(S.marketingLaeufe).values({ rolle: "seo", anlass: "abo", status: "laeuft" });
  let fehler = null;
  try {
    await db.insert(S.marketingLaeufe).values({ rolle: "seo", anlass: "abo", status: "laeuft" });
  } catch (err) {
    fehler = err;
  }
  assert.ok(fehler, "die Datenbank nimmt keinen zweiten laufenden Abo-Lauf derselben Rolle");
  assert.equal(A.istDoppelt(fehler), true, "und starteLauf macht daraus ein 409");
  await db.insert(S.marketingLaeufe).values({ rolle: "seo", anlass: "takt", status: "laeuft" });
  await db.insert(S.marketingLaeufe).values({ rolle: "social", anlass: "abo", status: "laeuft" });
  assert.equal(A.istDoppelt(new Error("irgendwas")), false);
  await db.delete(S.marketingLaeufe).where(eq(S.marketingLaeufe.anlass, "takt"));
});
