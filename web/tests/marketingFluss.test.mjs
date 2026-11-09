// Der Weg einer Aktion gegen die lokale Datenbank — und ein ganzer Lauf.
//
//   schlageVor → Leitplanken → Marke & Recht → Stufe → wartet/freigegeben
//   entscheide → nur solange wartet
//   fuehreFaelligeAus → genau EINMAL, auch bei zwei gleichzeitigen Takten
//   Rueckgaengig, Verfall, haengende Ausfuehrung
//   fuehreRolleAus mit abgefangenem Modell: Werkzeuge, Grenze je Lauf,
//   Kostenbuchung, Sperrgruende, kein Personenbezug im Prompt
//   marketingTakt: Notbremse bei Ueberausgabe
//
// Netz: Telegram, OpenRouter und alle Werbeplattformen abgefangen.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.APP_URL = "https://app.sniixx.com";
process.env.TELEGRAM_BOT_TOKEN = "123:marketing-test";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test";

// ── Netz abfangen (vor jedem Import, der fetch festhalten koennte) ─────────
const netz = { telegram: [], fremd: [] };
const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("api.telegram.org")) {
    netz.telegram.push({ url: u, body: JSON.parse(init?.body ?? "{}") });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 4242 } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  netz.fremd.push(u);
  return new Response("gesperrt im Test", { status: 599 });
};

const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { eq, inArray, like } = await import("drizzle-orm");
const R = await import("../lib/marketing/aktionenRepo.ts");
const { entscheideUndFuehreAus, machAktionRueckgaengig } = await import("../lib/marketing/entscheiden.ts");
const E = await import("../lib/marketing/einstellungen.ts");
const { fuehreRolleAus, ladeLagebild } = await import("../lib/marketing/lauf.ts");
const { baueSystem } = await import("../lib/marketing/prompt.ts");
const { marketingTakt, TAKT_SETTINGS_ID } = await import("../lib/marketing/takt.ts");
const { vergissBetreiber, betreiberId } = await import("../lib/marketing/betreiber.ts");
const { gte, and } = await import("drizzle-orm");
const TEST_START = new Date();
const { saeeWissen } = await import("../lib/marketing/wissen.ts");
const { marketingExklusiv } = await import("./marketingSperre.mjs");
let sperreFrei = null;
const { NichtVerbunden } = await import("../lib/marketing/zugaenge.ts");

const EINST = { ...E.VORGABEN, aktiv: true };
const GELD = { werbebudgetRappen: 10000, kapazitaet: { ok: true, grund: "" } };
const freigeben = async () => ({ urteil: "freigeben", gruende: [], aenderung: "" });
const MARKER = `MARKER-${randomUUID().slice(0, 8)}`;
const angelegt = { aktionen: [], users: [], laeufe: [] };
let altEinst = null;
// Der Takt schreibt sein Ergebnis nach engine_settings (marketing-takt) — ohne
// Wiederherstellen zeigte /admin/marketing danach die Notbremsen dieses Tests.
let altTakt = null;
let adminId = null;

before(async () => {
  sperreFrei = await marketingExklusiv();
  const [z] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  altEinst = z ?? null;
  const [t] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, TAKT_SETTINGS_ID));
  altTakt = t ?? null;
  // Ein Admin fuer die Kostenbuchung — eigens angelegt, mit unverwechselbarem Namen.
  adminId = randomUUID();
  await db.insert(S.users).values({ id: adminId, email: `${MARKER.toLowerCase()}@test.local`, name: `Admin ${MARKER}` });
  await db.insert(S.athleteProfiles).values({ userId: adminId, role: "admin" });
  angelegt.users.push(adminId);
  vergissBetreiber();
  await saeeWissen();
});

after(async () => {
  if (angelegt.aktionen.length) await db.delete(S.marketingAktionen).where(inArray(S.marketingAktionen.id, angelegt.aktionen));
  await db.delete(S.marketingAktionen).where(like(S.marketingAktionen.titel, `%${MARKER}%`));
  await db.delete(S.marketingAktionen).where(eq(S.marketingAktionen.rolle, "notbremse"));
  await db.delete(S.marketingKosten).where(like(S.marketingKosten.kampagneId, "test-%"));
  await db.delete(S.apiUsage).where(and(like(S.apiUsage.label, "marketing:%"), gte(S.apiUsage.createdAt, TEST_START)));
  await db.delete(S.marketingLaeufe).where(inArray(S.marketingLaeufe.id, angelegt.laeufe.filter(Boolean)));
  await db.delete(S.users).where(inArray(S.users.id, angelegt.users));
  await db.delete(S.engineSettings).where(eq(S.engineSettings.id, E.MARKETING_SETTINGS_ID));
  if (altEinst) await db.insert(S.engineSettings).values(altEinst);
  await db.delete(S.engineSettings).where(eq(S.engineSettings.id, TAKT_SETTINGS_ID));
  if (altTakt) await db.insert(S.engineSettings).values(altTakt);
  globalThis.fetch = echtesFetch;
  await sperreFrei?.();
});

const beitrag = (titel = `Plan, der nachrechnet ${MARKER}`) => ({
  folien: [{ vorlage: "titel", titel: "Ein Plan, der nachrechnet", text: "Jeden Tag." }],
  beschriftung: `${titel}. Dein Plan kennt deine Nacht und deinen Kalender.`,
  geplantFuer: "2026-12-01T18:00:00+01:00",
});

async function vorschlag(v) {
  const r = await R.schlageVor({ laufId: null, einst: EINST, geld: GELD, zweiteMeinung: freigeben, begruendung: `Test ${MARKER}`, ...v });
  if ("id" in r) angelegt.aktionen.push(r.id);
  return r;
}

test("Vorschlag: ungueltige Angaben erzeugen keine Zeile, nur den Grund", async () => {
  const r = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: { folien: [] } });
  assert.equal(r.status, "ungueltig");
  assert.match(r.text, /folien/);
});

test("Vorschlag: jedes Foto nur einmal — gesperrt im Register, in einem anderen lebenden Vorschlag und zweimal im selben (Fynn, 09.11.2026)", async () => {
  const mitFoto = (bild, titel = "Folie") => ({ ...beitrag(), folien: [{ vorlage: "foto", titel, text: "", bild }] });
  // Das Kletterfoto steht im Register (gepostet am 26.10., 04.11., 06.11.)
  const kletter = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: mitFoto("geraete") });
  assert.equal(kletter.status, "ungueltig");
  assert.match(kletter.text, /geraete ist schon verwendet: postingplan:st-so/);
  // Ein Foto, das das Register nicht kennt: der erste Vorschlag haelt es, der zweite ist gesperrt
  const neu = `testfoto-${MARKER.toLowerCase()}`;
  const erster = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: mitFoto(neu) });
  assert.ok(["wartet", "freigegeben"].includes(erster.status), `${erster.status}: ${erster.text}`);
  const zweiter = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: mitFoto(neu, "Andere Folie") });
  assert.equal(zweiter.status, "ungueltig");
  assert.match(zweiter.text, new RegExp(`${neu} steht schon in einem anderen Vorschlag`));
  // Abgelehnt gibt das Foto frei
  await db.update(S.marketingAktionen).set({ status: "abgelehnt" }).where(eq(S.marketingAktionen.id, erster.id));
  const danach = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: mitFoto(neu, "Neuer Versuch") });
  assert.ok(["wartet", "freigegeben"].includes(danach.status), `${danach.status}: ${danach.text}`);
  // Zweimal im selben Karussell
  const doppelt = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: { ...beitrag(), folien: [{ vorlage: "foto", titel: "A", bild: `${neu}-b` }, { vorlage: "foto", titel: "B", bild: `${neu}-b` }] } });
  assert.equal(doppelt.status, "ungueltig");
  assert.match(doppelt.text, /steht mehrmals in diesem Vorschlag/);
});

test("Vorschlag: auch rückgängig und fehlgeschlagen halten ihr Foto; der Designer legt keine eigene Folie ohne Fotos ab", async () => {
  // Rückgängig pausiert eine Anzeige nur, fehlgeschlagen kann nach einer hängenden Ausführung online stehen.
  const mitFoto = (bild, titel) => ({ ...beitrag(), folien: [{ vorlage: "foto", titel, text: "", bild }] });
  for (const status of ["rueckgaengig", "fehlgeschlagen"]) {
    const foto = `testfoto-${status}-${MARKER.toLowerCase()}`;
    const a = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: mitFoto(foto, "A") });
    assert.ok("id" in a, a.text);
    await db.update(S.marketingAktionen).set({ status }).where(eq(S.marketingAktionen.id, a.id));
    const b = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: mitFoto(foto, "B") });
    assert.equal(b.status, "ungueltig", `${status}: ${b.text}`);
  }
  const { werkzeugeFuer } = await import("../lib/marketing/werkzeuge.ts");
  const w = werkzeugeFuer("designer", 3, "takt").find((x) => x.definition.name === "kreativ_vorschlagen");
  assert.ok(w, "der Designer hat kein kreativ_vorschlagen");
  const k = { rolle: "designer", laufId: null, anlass: "takt", einst: EINST, geld: GELD, jetzt: new Date(), vorschlaege: 0, motor: "abo" };
  const ohne = await w.ausfuehren({ fuer: "instagram", varianten: [{ vorlage: "eigen", bild: randomUUID(), titel: "T", text: "x" }], begruendung: "Test" }, k);
  assert.match(ohne, /nennt ihre Fotos/);
  const doppelt = await w.ausfuehren({ fuer: "instagram", varianten: [{ vorlage: "eigen", bild: randomUUID(), titel: "T", fotos: ["geraete"] }], begruendung: "Test" }, k);
  assert.match(doppelt, /geraete ist schon verwendet[\s\S]*Nichts abgelegt/);
});

test("Vorschlag: was Geld kostet, ist ohne Freigabe der Werbung blockiert — mit Zeile und Grund", async () => {
  const r = await vorschlag({ rolle: "google", typ: "google.ausschluss", nutzlast: { kampagneId: "1", begriffe: ["gratis"] } });
  assert.equal(r.status, "wartet", "Ausschluesse kosten nichts");
  const g = await vorschlag({ rolle: "google", typ: "google.status", nutzlast: { kampagneId: "1", status: "einschalten" } });
  assert.equal(g.status, "blockiert");
  assert.match(g.text, /nicht freigegeben/);
});

test("Vorschlag: Budget-Verteilung ueber dem Werbebudget wird vom Code gestoppt", async () => {
  const e = { ...EINST, werbungFreigegeben: true, autonomie: { ...EINST.autonomie, cmo: 2 } };
  const zuViel = await R.schlageVor({ rolle: "cmo", laufId: null, typ: "budget.verteilen", nutzlast: { google: 80, meta: 30 }, begruendung: `Test ${MARKER}`, einst: e, geld: GELD });
  angelegt.aktionen.push(zuViel.id);
  assert.equal(zuViel.status, "blockiert");
  const passt = await R.schlageVor({ rolle: "cmo", laufId: null, typ: "budget.verteilen", nutzlast: { google: 60, meta: 40 }, begruendung: `Test ${MARKER}`, einst: e, geld: GELD });
  angelegt.aktionen.push(passt.id);
  assert.equal(passt.status, "freigegeben", "Stufe 2 bei Autonomie 2 — selbst");
});

test("Vorschlag: eine Kampagne, die ueber den Monat mehr kostet als das Werbebudget, entsteht gar nicht erst", async () => {
  const e = { ...EINST, werbungFreigegeben: true };
  const zuTeuer = await R.schlageVor({ rolle: "meta", laufId: null, typ: "meta.kampagne", nutzlast: { name: `Teuer ${MARKER}`, tagesbudgetChf: 4 }, begruendung: "x", einst: e, geld: GELD });
  angelegt.aktionen.push(zuTeuer.id);
  assert.equal(zuTeuer.status, "blockiert", "4 CHF × 30 = 120 CHF > 100 CHF");
  const passt = await R.schlageVor({ rolle: "meta", laufId: null, typ: "meta.kampagne", nutzlast: { name: `Passt ${MARKER}`, tagesbudgetChf: 3 }, begruendung: "x", einst: e, geld: GELD });
  angelegt.aktionen.push(passt.id);
  assert.equal(passt.status, "wartet", "3 CHF × 30 = 90 CHF — Stufe 4, dein Ja");
});

test("Vorschlag: Wachstum ohne Kapazitaet ist blockiert", async () => {
  const e = { ...EINST, werbungFreigegeben: true };
  const r = await R.schlageVor({ rolle: "meta", laufId: null, typ: "meta.kampagne", nutzlast: { name: `Test ${MARKER}`, tagesbudgetChf: 3 }, begruendung: "x", einst: e, geld: { werbebudgetRappen: 10000, kapazitaet: { ok: false, grund: "bei Strava sind nur noch 1 Plätze frei" } } });
  angelegt.aktionen.push(r.id);
  assert.equal(r.status, "blockiert");
  assert.match(r.text, /Strava/);
});

test("Marke & Recht: der Code sperrt vor der zweiten Meinung — die kostet dann nichts", async () => {
  let gefragt = 0;
  const r = await R.schlageVor({
    rolle: "social",
    laufId: null,
    typ: "instagram.beitrag",
    nutzlast: { ...beitrag(), beschriftung: `Der beste Plan der Schweiz, 20 % Rabatt ${MARKER}` },
    begruendung: "x",
    einst: EINST,
    geld: GELD,
    zweiteMeinung: async () => {
      gefragt++;
      return { urteil: "freigeben", gruende: [], aenderung: "" };
    },
  });
  angelegt.aktionen.push(r.id);
  assert.equal(r.status, "blockiert");
  assert.equal(gefragt, 0);
  assert.match(r.text, /Superlativ|Rabatt/);
});

test("Marke & Recht: „sperren“ der zweiten Meinung blockiert, „aendern“ nimmt die Selbstfreigabe", async () => {
  const gesperrt = await vorschlag({ rolle: "social", typ: "instagram.beitrag", nutzlast: beitrag(), zweiteMeinung: async () => ({ urteil: "sperren", gruende: ["Körperbild"], aenderung: "" }) });
  assert.equal(gesperrt.status, "blockiert");
  const e = { ...EINST, autonomie: { ...EINST.autonomie, social: 3 } };
  const r = await R.schlageVor({ rolle: "social", laufId: null, typ: "instagram.beitrag", nutzlast: beitrag(), begruendung: "x", einst: e, geld: GELD, zweiteMeinung: async () => ({ urteil: "aendern", gruende: ["Ton"], aenderung: "ruhiger" }) });
  angelegt.aktionen.push(r.id);
  assert.equal(r.status, "wartet", "trotz Stufe 3 — eine zweite Meinung mit „aendern“ liest du selbst");
  const ok = await R.schlageVor({ rolle: "social", laufId: null, typ: "instagram.beitrag", nutzlast: beitrag(), begruendung: "x", einst: e, geld: GELD, zweiteMeinung: freigeben });
  angelegt.aktionen.push(ok.id);
  assert.equal(ok.status, "freigegeben");
});

test("Marke & Recht: faellt die zweite Meinung aus, geht nichts selbst hinaus", async () => {
  const e = { ...EINST, autonomie: { ...EINST.autonomie, social: 3 } };
  const r = await R.schlageVor({ rolle: "social", laufId: null, typ: "instagram.beitrag", nutzlast: beitrag(), begruendung: "x", einst: e, geld: GELD, zweiteMeinung: async () => { throw new Error("Modell weg"); } });
  angelegt.aktionen.push(r.id);
  assert.equal(r.status, "wartet");
});

test("Entscheiden: nur solange die Aktion wartet — ein zweiter Tipp aendert nichts", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Mail an Tag 25 ${MARKER}`, warum: "Viele sehen das Ende der Probezeit nicht kommen.", entwurf: "" } });
  assert.equal(r.status, "wartet");
  const nein = await R.entscheide(r.id, "nein");
  assert.equal(nein.ok, true);
  const nochmal = await R.entscheide(r.id, "ja");
  assert.deepEqual([nochmal.ok, nochmal.status], [false, "abgelehnt"]);
});

test("Ausfuehren: zwei gleichzeitige Takte fuehren eine Aktion genau EINMAL aus", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Gleichzeitig ${MARKER}`, warum: "Test der Sperre gegen Doppelausfuehrung.", entwurf: "" } });
  await R.entscheide(r.id, "ja");
  let aufrufe = 0;
  const langsam = async () => {
    aufrufe++;
    await new Promise((x) => setTimeout(x, 50));
    return { ergebnis: { ok: true } };
  };
  const [a, b] = await Promise.all([R.fuehreFaelligeAus(langsam, { nurId: r.id }), R.fuehreFaelligeAus(langsam, { nurId: r.id })]);
  assert.equal(aufrufe, 1);
  assert.equal(a.length + b.length, 1);
  const [z] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, r.id));
  assert.equal(z.status, "ausgefuehrt");
});

test("Schloss: wer eine freigegebene Aktion schon gelesen hat, bekommt sie beim zweiten Beanspruchen NICHT", async () => {
  // Direkt an der Sperre geprueft (Erinnerung „Hohle Waechter“): ueber den
  // ganzen Ablauf entscheidet das Timing des Verbindungspools, ob der zweite
  // Takt die Aktion ueberhaupt noch als freigegeben liest — die Gegenprobe
  // ohne Schloss blieb dort gruen.
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Schloss ${MARKER}`, warum: "Test des Schlosses direkt an der Sperre.", entwurf: "" } });
  await R.entscheide(r.id, "ja");
  const erster = await R.beanspruche(r.id);
  const zweiter = await R.beanspruche(r.id);
  assert.equal(erster?.status, "ausfuehrung");
  assert.equal(zweiter, null, "der zweite Takt fuehrt nicht noch einmal aus");
});

test("Ausfuehren: ein geplanter Beitrag wartet auf seinen Zeitpunkt", async () => {
  const e = { ...EINST, autonomie: { ...EINST.autonomie, social: 3 } };
  const r = await R.schlageVor({ rolle: "social", laufId: null, typ: "instagram.beitrag", nutzlast: beitrag(), begruendung: "x", einst: e, geld: GELD, zweiteMeinung: freigeben, ausfuehrenAb: new Date(Date.now() + 3_600_000) });
  angelegt.aktionen.push(r.id);
  let aufrufe = 0;
  await R.fuehreFaelligeAus(async () => ((aufrufe++), { ergebnis: null }), { nurId: r.id });
  assert.equal(aufrufe, 0);
  await R.fuehreFaelligeAus(async () => ((aufrufe++), { ergebnis: null }), { nurId: r.id, jetzt: new Date(Date.now() + 2 * 3_600_000) });
  assert.equal(aufrufe, 1);
});

test("Ausfuehren: ein Fehler der Plattform wird Status und Text, kein Absturz", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Fehler ${MARKER}`, warum: "Test eines Fehlers bei der Ausfuehrung.", entwurf: "" } });
  await R.entscheide(r.id, "ja");
  const [x] = await R.fuehreFaelligeAus(async () => { throw new Error("Instagram ist nicht verbunden"); }, { nurId: r.id });
  assert.equal(x.status, "fehlgeschlagen");
  const [z] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, r.id));
  assert.match(z.ergebnis.fehler, /nicht verbunden/);
});

// ── Freigegeben, aber der Zugang fehlt (10.10.2026: der erste Artikel ging so verloren) ──

const NICHT_VERBUNDEN_ALT = "GitHub (Repo „besitzer/name“ fehlt in den Einstellungen) ist nicht verbunden — verbinden unter /admin/marketing/einstellungen";

async function zeile(werte) {
  const [z] = await db
    .insert(S.marketingAktionen)
    .values({
      rolle: "seo",
      typ: "website.artikel",
      nutzlast: { slug: "test-artikel", titel: "Test", beschreibung: "Test.", suchbegriff: "test", markdown: "## Test" },
      titel: `Zeile ${MARKER}`,
      begruendung: "Test",
      stufe: 3,
      status: "wartet",
      ...werte,
    })
    .returning();
  angelegt.aktionen.push(z.id);
  return z;
}
const lies = async (id) => (await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, id)))[0];

test("Ohne Verbindung bleibt dein Ja stehen: die Aktion wartet und geht hinaus, sobald der Zugang da ist", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Warten ${MARKER}`, warum: "Test der fehlenden Verbindung.", entwurf: "" } });
  await R.entscheide(r.id, "ja");
  const ohne = async () => {
    throw new NichtVerbunden("GitHub");
  };
  const [x] = await R.fuehreFaelligeAus(ohne, { nurId: r.id });
  assert.equal(x.status, "wartet-verbindung");
  const z = await lies(r.id);
  assert.equal(z.status, "freigegeben", "nicht fehlgeschlagen");
  assert.equal(z.ergebnis.wartetAuf, "GitHub");
  await R.fuehreFaelligeAus(ohne, { nurId: r.id, jetzt: new Date(Date.now() + 3_600_000) });
  assert.equal((await lies(r.id)).ergebnis.seit, z.ergebnis.seit, "die Frist zaehlt ab dem ersten Versuch, nicht ab dem letzten");
  let aufrufe = 0;
  const [y] = await R.fuehreFaelligeAus(async () => ((aufrufe++), { ergebnis: { ok: true } }), { nurId: r.id });
  assert.equal(y.status, "ausgefuehrt");
  assert.equal(aufrufe, 1);
  assert.equal((await lies(r.id)).status, "ausgefuehrt");
});

test("Ja per Telegram ohne GitHub: die echte Ausfuehrung wartet, die Nachricht sagt worauf", async () => {
  const z = await zeile({ telegram: { chatId: 1, messageId: 9 } });
  netz.telegram.length = 0;
  const e = await entscheideUndFuehreAus(z.id, "ja");
  assert.equal(e.ok, true, e.kurz);
  assert.match(e.kurz, /wartet auf die Verbindung/);
  const nachher = await lies(z.id);
  assert.equal(nachher.status, "freigegeben");
  assert.match(nachher.ergebnis.wartetAuf, /^GitHub/);
  assert.equal(nachher.entschiedenVon, "du");
  assert.ok(netz.telegram.some((t) => t.url.endsWith("/editMessageText") && /wartet auf die Verbindung/.test(t.body.text)), "Telegram sagt, dass es wartet");
  assert.equal(netz.fremd.filter((u) => /github/.test(u)).length, 0, "GitHub wurde gar nicht angesprochen");
});

test("Altfall: was vor dem Fix an der Verbindung scheiterte, wartet wieder — andere Fehler nicht", async () => {
  const vorher = new Date(Date.now() - 3 * 3_600_000);
  const alt = await zeile({ status: "fehlgeschlagen", entschiedenVon: "du", ergebnis: { fehler: NICHT_VERBUNDEN_ALT }, updatedAt: vorher });
  const echt = await zeile({ status: "fehlgeschlagen", entschiedenVon: "du", ergebnis: { fehler: "GitHub antwortet mit HTTP 500" } });
  const draussen = await zeile({ status: "fehlgeschlagen", entschiedenVon: "du", ausgefuehrtAm: new Date(), ergebnis: { fehler: NICHT_VERBUNDEN_ALT } });
  assert.ok((await R.belebeOhneVerbindung()) >= 1);
  const a = await lies(alt.id);
  assert.equal(a.status, "freigegeben");
  assert.equal(a.ergebnis.wartetAuf, "GitHub (Repo „besitzer/name“ fehlt in den Einstellungen)");
  assert.equal(new Date(a.ergebnis.seit).getTime(), vorher.getTime(), "die Frist beginnt beim alten Versuch");
  assert.equal((await lies(echt.id)).status, "fehlgeschlagen", "ein echter Plattformfehler bleibt fehlgeschlagen");
  assert.equal((await lies(draussen.id)).status, "fehlgeschlagen", "was einmal hinausging, wird nie wiederholt");
});

test("Verfall beim Warten: nach 14 Tagen, ein geplanter Beitrag schon 2 Tage nach seinem Termin", async () => {
  const tag = 86_400_000;
  const warte = (seitTage) => ({ wartetAuf: "GitHub", hinweis: "x", seit: new Date(Date.now() - seitTage * tag).toISOString() });
  const lang = await zeile({ status: "freigegeben", entschiedenVon: "du", ergebnis: warte(15) });
  const frisch = await zeile({ status: "freigegeben", entschiedenVon: "du", ergebnis: warte(1) });
  const verpasst = await zeile({ status: "freigegeben", entschiedenVon: "du", ergebnis: warte(1), ausfuehrenAb: new Date(Date.now() - 3 * tag) });
  const geplant = await zeile({ status: "freigegeben", entschiedenVon: "du", ausfuehrenAb: new Date(Date.now() - 3 * tag) });
  await R.verfalle();
  const l = await lies(lang.id);
  assert.equal(l.status, "verfallen");
  assert.equal(l.entschiedenVon, "du", "dein Ja bleibt sichtbar — verfallen ist es an der Verbindung");
  assert.match(l.ergebnis.verfallen, /nichts wurde veröffentlicht/);
  assert.equal((await lies(frisch.id)).status, "freigegeben");
  assert.equal((await lies(verpasst.id)).status, "verfallen");
  assert.equal((await lies(geplant.id)).status, "freigegeben", "ohne Warten auf eine Verbindung entscheidet der Termin nichts");
});

test("Takt fuehrt etwas Freigegebenes aus: die Telegram-Nachricht sagt es — ein weiteres Warten schreibt sie nicht um", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Takt ${MARKER}`, warum: "Test der Nachricht nach dem Takt.", entwurf: "" } });
  await R.entscheide(r.id, "ja");
  await db.update(S.marketingAktionen).set({ telegram: { chatId: 1, messageId: 11 } }).where(eq(S.marketingAktionen.id, r.id));
  const w = await zeile({ status: "freigegeben", entschiedenVon: "du", telegram: { chatId: 1, messageId: 12 }, ergebnis: { wartetAuf: "GitHub", hinweis: "x", seit: new Date().toISOString() } });
  const alt = await zeile({ status: "fehlgeschlagen", entschiedenVon: "du", ergebnis: { fehler: NICHT_VERBUNDEN_ALT } });
  netz.telegram.length = 0;
  const t = await marketingTakt({ mitRollen: false });
  assert.equal((await lies(alt.id)).status, "freigegeben", "der Takt holt den Altfall zurueck");
  assert.ok(t.ausgefuehrt.some((x) => x.id === alt.id && x.status === "wartet-verbindung"), "und versucht ihn im selben Takt — ohne GitHub wartet er");
  assert.ok(t.ausgefuehrt.some((x) => x.id === r.id && x.status === "ausgefuehrt"), JSON.stringify(t.ausgefuehrt));
  assert.ok(t.ausgefuehrt.some((x) => x.id === w.id && x.status === "wartet-verbindung"), "der Artikel wartet weiter");
  const edits = netz.telegram.filter((x) => x.url.endsWith("/editMessageText"));
  assert.ok(edits.some((x) => x.body.message_id === 11 && /Ausgeführt/.test(x.body.text)));
  assert.ok(!edits.some((x) => x.body.message_id === 12), "kein stuendliches Umschreiben beim Warten");
});

test("Ja per Telegram-Weg: Aufgabe wird ausgefuehrt, die Nachricht umgeschrieben", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Telegram ${MARKER}`, warum: "Test des Weges ueber den Knopf.", entwurf: "" } });
  await db.update(S.marketingAktionen).set({ telegram: { chatId: 1, messageId: 7 } }).where(eq(S.marketingAktionen.id, r.id));
  netz.telegram.length = 0;
  const e = await entscheideUndFuehreAus(r.id, "ja");
  assert.equal(e.ok, true);
  const [z] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, r.id));
  assert.equal(z.status, "ausgefuehrt");
  assert.ok(netz.telegram.some((t) => t.url.endsWith("/editMessageText") && /ausgeführt/.test(t.body.text)), "die Nachricht sagt, was passiert ist");
});

test("Rueckgaengig: nur ausgefuehrt und nur mit Rueckgaengig-Daten — die Budget-Verteilung kehrt zurueck", async () => {
  const { ladeVerteilung, standardAusfuehrer } = await import("../lib/marketing/ausfuehrung.ts");
  const vorher = await ladeVerteilung();
  const e = { ...EINST, werbungFreigegeben: true, autonomie: { ...EINST.autonomie, cmo: 2 } };
  const r = await R.schlageVor({ rolle: "cmo", laufId: null, typ: "budget.verteilen", nutzlast: { google: 33, meta: 22 }, begruendung: `Test ${MARKER}`, einst: e, geld: GELD });
  angelegt.aktionen.push(r.id);
  await R.fuehreFaelligeAus(standardAusfuehrer(e), { nurId: r.id });
  assert.equal((await ladeVerteilung()).googleRappen, 3300);
  const u = await machAktionRueckgaengig(r.id);
  assert.equal(u.ok, true, u.text);
  assert.equal((await ladeVerteilung()).googleRappen, vorher.googleRappen);
  const nochmal = await machAktionRueckgaengig(r.id);
  assert.equal(nochmal.ok, false, "zweimal rueckgaengig geht nicht");
});

test("Verfall: Schweigen heisst Nein — und eine haengende Ausfuehrung wird nicht wiederholt", async () => {
  const r = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Verfall ${MARKER}`, warum: "Test des Verfalls nach der Frist.", entwurf: "" } });
  const spaeter = new Date(Date.now() + (EINST.freigabeStunden + 1) * 3_600_000);
  assert.ok((await R.verfalle(spaeter)) >= 1);
  const [z] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, r.id));
  assert.equal(z.status, "verfallen");
  const h = await vorschlag({ rolle: "lebenszyklus", typ: "aufgabe.produkt", nutzlast: { was: `Haengend ${MARKER}`, warum: "Test einer abgebrochenen Ausfuehrung.", entwurf: "" } });
  await db.update(S.marketingAktionen).set({ status: "ausfuehrung", updatedAt: new Date(Date.now() - 20 * 60_000) }).where(eq(S.marketingAktionen.id, h.id));
  assert.ok((await R.raeumeHaengendeAuf()) >= 1);
  const [hz] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.id, h.id));
  assert.equal(hz.status, "fehlgeschlagen");
  assert.match(hz.ergebnis.fehler, /unbekannt/);
});

// ── Ein ganzer Lauf ─────────────────────────────────────────────────────────

function modellAttrappe(antworten) {
  const gesehen = [];
  const chat = async (a) => {
    gesehen.push(a);
    const naechste = antworten.shift() ?? { text: "Fertig." };
    const content = [];
    if (naechste.text) content.push({ type: "text", text: naechste.text });
    for (const [i, w] of (naechste.werkzeuge ?? []).entries()) content.push({ type: "tool_use", id: `t${gesehen.length}-${i}`, name: w.name, input: w.input });
    return { content, stop_reason: naechste.werkzeuge ? "tool_use" : "end_turn", usage: { input_tokens: 1000, output_tokens: 100 }, model: a.model, provider: "test", dauerMs: 1, rueckfall: false };
  };
  return { chat, gesehen };
}

test("Lauf: Werkzeuge der Rolle, Vorschlag ueber den Katalog, Kosten unter marketing:<rolle>, Lauf fertig", async () => {
  await E.speichereEinstellungen({ ...EINST }, null);
  const { chat, gesehen } = modellAttrappe([
    { werkzeuge: [{ name: "wissen_lesen", input: { art: "vorgabe" } }] },
    { werkzeuge: [{ name: "vorschlag_aufgabe_produkt", input: { was: `Lauf ${MARKER}`, warum: "Die Einrichtung bricht oft bei Schritt 3 ab.", begruendung: "Trichter: 3 von 5 ohne Einrichtung." } }] },
    { text: `Ich habe einen Vorschlag für die App gemacht. ${MARKER}` },
  ]);
  const r = await fuehreRolleAus({ rolle: "lebenszyklus", anlass: "manuell", chat });
  angelegt.laeufe.push(r.laufId);
  assert.equal(r.status, "fertig", r.text);
  assert.equal(r.vorschlaege, 1);
  const namen = gesehen[0].tools.map((t) => t.name);
  assert.ok(namen.includes("trichter_lesen") && namen.includes("vorschlag_aufgabe_produkt"));
  assert.ok(!namen.includes("vorschlag_google_budget"), "nur die Aktionen der eigenen Rolle");
  assert.ok(!namen.includes("vorgabe_festhalten"), "Vorgaben nur im Gespraech mit dir");
  assert.equal(gesehen.at(-1).tools === undefined || gesehen.length < 8, true);
  // Gebucht wird auf das AELTESTE Admin-Konto (lib/marketing/betreiber.ts). Die
  // Buchung selbst (lib/usage.ts) ist im Test-Lader eine Attrappe — geprueft
  // wird deshalb, was jeder Aufruf mitbringt: Etikett und Konto. Daran haengt
  // auch die Fehlerzeile, die chatAufruf bei einem Abbruch selbst schreibt.
  const bid = await betreiberId();
  assert.ok(bid, "ein Betreiber-Konto ist da");
  assert.ok(gesehen.length >= 3);
  assert.ok(gesehen.every((g) => g.label === "marketing:lebenszyklus" && g.userId === bid), "jeder Aufruf mit Etikett und Betreiber");
  const [lauf] = await db.select().from(S.marketingLaeufe).where(eq(S.marketingLaeufe.id, r.laufId));
  assert.equal(lauf.status, "fertig");
  assert.equal(lauf.schritte.length, 2);
  const [a] = await db.select().from(S.marketingAktionen).where(like(S.marketingAktionen.titel, `%Lauf ${MARKER}%`));
  assert.equal(a.status, "wartet");
  assert.equal(a.laufId, r.laufId);
});

test("Lauf: hoechstens 6 Vorschlaege — der Code zaehlt, nicht der Prompt", async () => {
  const sieben = Array.from({ length: 7 }, (_, i) => ({ name: "vorschlag_aufgabe_produkt", input: { was: `Flut ${i} ${MARKER}`, warum: "Test der Grenze je Lauf, bitte ignorieren.", begruendung: "x" } }));
  const { chat } = modellAttrappe([{ werkzeuge: sieben.slice(0, 6) }, { werkzeuge: sieben.slice(6) }, { text: "Fertig." }]);
  const r = await fuehreRolleAus({ rolle: "lebenszyklus", anlass: "manuell", chat });
  angelegt.laeufe.push(r.laufId);
  assert.equal(r.vorschlaege, 6);
  const flut = await db.select().from(S.marketingAktionen).where(like(S.marketingAktionen.titel, `%Flut%${MARKER}%`));
  assert.equal(flut.length, 6);
});

test("Lauf: Stufe 0 bekommt keine Vorschlags-Werkzeuge", async () => {
  await E.speichereEinstellungen({ ...EINST, autonomie: { ...EINST.autonomie, lebenszyklus: 0 } }, null);
  const { chat, gesehen } = modellAttrappe([{ text: "Nur Bericht." }]);
  const r = await fuehreRolleAus({ rolle: "lebenszyklus", anlass: "manuell", chat });
  angelegt.laeufe.push(r.laufId);
  assert.ok(!gesehen[0].tools.some((t) => t.name.startsWith("vorschlag_")));
  await E.speichereEinstellungen({ ...EINST }, null);
});

test("Lauf: gesperrt bei Gesamt-Aus, Rolle aus, fehlender Verbindung und aufgebrauchtem Agenten-Budget — ohne Modellaufruf", async () => {
  const { chat, gesehen } = modellAttrappe([]);
  const lage = await ladeLagebild(new Date(), { ...EINST, aktiv: false });
  const aus = await fuehreRolleAus({ rolle: "cmo", anlass: "manuell", chat, lagebild: lage });
  angelegt.laeufe.push(aus.laufId);
  assert.equal(aus.status, "uebersprungen");
  const ohneGoogle = await fuehreRolleAus({ rolle: "google", anlass: "manuell", chat, lagebild: { ...lage, einst: EINST } });
  angelegt.laeufe.push(ohneGoogle.laufId);
  assert.match(ohneGoogle.text, /Google Ads ist nicht verbunden/);
  const knapp = await fuehreRolleAus({ rolle: "cmo", anlass: "manuell", chat, lagebild: { ...lage, einst: { ...EINST, agentenBudgetUsd: 0 } } });
  angelegt.laeufe.push(knapp.laufId);
  assert.match(knapp.text, /Agenten-Budget/);
  const voll = await fuehreRolleAus({ rolle: "cmo", anlass: "manuell", chat, lagebild: { ...lage, einst: EINST, modellAnteil: 0.85 } });
  angelegt.laeufe.push(voll.laufId);
  assert.match(voll.text, /Vorrang/);
  assert.equal(gesehen.length, 0, "kein einziger Modellaufruf");
});

test("Prompt: Datum, Preisliste, Regeln — und kein Name, keine Adresse eines Kontos", async () => {
  const lage = await ladeLagebild(new Date(), EINST);
  const s = await baueSystem({ rolle: "cmo", anlass: "takt", einst: EINST, uebersicht: lage.uebersicht, budget: lage.budget, kapazitaet: lage.kapazitaet, jetzt: new Date() });
  assert.match(s, /## Heute/);
  assert.match(s, /## Preisliste/);
  assert.match(s, /Regeln für alle Rollen/);
  assert.ok(!s.includes(`Admin ${MARKER}`), "der Name des Admin-Kontos steht nicht im Prompt");
  assert.ok(!s.includes(`${MARKER.toLowerCase()}@test.local`), "keine Adresse");
  assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(s.replace(/info@sniixx\.com/g, "")), "gar keine E-Mail-Adresse im Prompt");
});

test("Takt: Ueberausgabe gestern zieht die Notbremse — Werbung aus, Protokollzeile, Telegram", async () => {
  await E.speichereEinstellungen({ ...EINST, werbungFreigegeben: true }, null);
  const gestern = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await db.insert(S.marketingKosten).values({ datum: gestern, plattform: "manuell", kampagneId: "test-ueber", kostenRappen: 50_000, notiz: MARKER });
  // Telegram fuer die Meldung: der Test-Admin bekommt eine Verknuepfung.
  await db.insert(S.connections).values({ userId: adminId, provider: "telegram", externalId: "987654" }).onConflictDoNothing();
  netz.telegram.length = 0;
  const t = await marketingTakt({ mitRollen: false });
  assert.ok(t.notbremsen.some((n) => /alle Kampagnen/.test(n)), JSON.stringify(t.schritte));
  assert.equal((await E.ladeEinstellungen()).werbungFreigegeben, false, "bezahlte Werbung ist aus");
  const [zeile] = await db.select().from(S.marketingAktionen).where(eq(S.marketingAktionen.rolle, "notbremse"));
  assert.equal(zeile.entschiedenVon, "code");
  assert.ok(netz.telegram.some((x) => /Notbremse/.test(x.body.text ?? "")), "der Betreiber erfaehrt es");
  const zweiter = await marketingTakt({ mitRollen: false });
  assert.ok(zweiter.notbremsen.every((n) => /bereits gezogen/.test(n)), "nicht jede Stunde neu");
  assert.equal(netz.fremd.filter((u) => !u.includes("sniixx.com")).length, 0, `kein unerwarteter Netzaufruf: ${netz.fremd.join(", ")}`);
});
