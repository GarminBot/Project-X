// Der Zugang fuer Claude-Code-Routinen (lib/marketing/arbeiter.ts) gegen die
// lokale Datenbank — ueber die echten Routen, wo es geht: Schluessel, Drossel,
// Start, Werkzeuge mit den Grenzen der App, eigene Bilder, Abschluss. Und dass
// die App dabei nie selbst ein Modell ruft, ausser der zweiten Meinung.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  const m = zeile.match(/^(DATABASE_URL|ENCRYPTION_KEY|MARKETING_BILD_SCHLUESSEL)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");

// Telegram abfangen — /ende meldet neue Freigaben sofort.
const echtesFetch = globalThis.fetch;
const netz = { telegram: [], fremd: [] };
globalThis.fetch = async (u, init) => {
  const url = String(u);
  if (url.includes("api.telegram.org")) {
    netz.telegram.push(url);
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { "content-type": "application/json" } });
  }
  netz.fremd.push(url);
  return echtesFetch(u, init);
};

// Alle Importe VOR dem ersten test() (CLAUDE.md, Morgennachricht 01.10.).
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { eq, inArray, like } = await import("drizzle-orm");
const A = await import("../lib/marketing/arbeiter.ts");
const E = await import("../lib/marketing/einstellungen.ts");
const { faelligeRollen, marketingTakt, TAKT_SETTINGS_ID } = await import("../lib/marketing/takt.ts");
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
  vergissBetreiber();
  await E.speichereEinstellungen(
    { ...E.VORGABEN, motor: { ...E.VORGABEN.motor, social: "abo", designer: "abo", seo: "abo", recht: "abo" }, autonomie: { ...E.VORGABEN.autonomie, social: 3 } },
    null,
  );
  SCHLUESSEL = await A.erzeugeSchluessel(null);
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
  assert.deepEqual(ok.daten.ueberClaudeCode.sort(), ["designer", "seo", "social"], "recht laeuft nie ueber das Abo, auch wenn es gespeichert ist");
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
    folien: [{ vorlage: "eigen", titel: "Dein Plan kennt deine Nacht", text: "Schlechte Nacht? Der Plan passt sich an.", ...(bild ? { bild } : {}) }],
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
