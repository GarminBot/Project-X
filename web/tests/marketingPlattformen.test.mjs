// Die Plattform-Adapter gegen aufgezeichnete Antworten (lib/marketing/plattformen/*).
//
// Ehrlich vorweg: gegen ein ECHTES Google-Ads-, Meta- oder GitHub-Konto ist
// nichts davon gelaufen — es gibt noch keins. Geprueft wird, was wir SENDEN
// (Pfad, Kopf, Rumpf nach der offiziellen Doku) und wie wir die Antwort LESEN.
// Dazu die Rueckmeldungen an die Plattformen gegen die lokale Datenbank.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) throw new Error("Nur gegen eine lokale Datenbank.");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
process.env.MARKETING_GOOGLE_CLIENT_ID = "client-id-test";
process.env.MARKETING_GOOGLE_CLIENT_SECRET = "client-secret-test";
process.env.GOOGLE_ADS_DEVELOPER_TOKEN = "dev-token-test";

const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const { setzeNetz, ohneGeheimnisse, PlattformFehler } = await import("../lib/marketing/plattformen/netz.ts");
const Z = await import("../lib/marketing/zugaenge.ts");
const G = await import("../lib/marketing/plattformen/google.ts");
const M = await import("../lib/marketing/plattformen/meta.ts");
const GH = await import("../lib/marketing/plattformen/github.ts");
const { rueckmeldungenSenden } = await import("../lib/marketing/datenAbgleich.ts");
const { VORGABEN } = await import("../lib/marketing/einstellungen.ts");
const { standardAusfuehrer } = await import("../lib/marketing/ausfuehrung.ts");

const E = { ...VORGABEN, konten: { googleAdsKunde: "123-456-7890", googleAdsManager: "111-222-3333", googleAdsConversionAbo: "555", googleAdsConversionEinrichtung: "556", metaWerbekonto: "act_42", metaPixel: "777", metaSeite: "888", instagramKonto: "999", githubRepo: "fynn/sniixx", githubZweig: "main" } };
const GOOGLE_REFRESH = "1//refresh-geheim-xyz";
const META_TOKEN = "EAAB" + "x".repeat(40);
const GITHUB_TOKEN = "github_pat_" + "y".repeat(40);

let alteZugaenge = null;
const aufrufe = [];
let antworten = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
function netzMit(liste) {
  antworten = liste;
  aufrufe.length = 0;
}
before(async () => {
  const [z] = await db.select().from(S.engineSettings).where(eq(S.engineSettings.id, Z.ZUGAENGE_SETTINGS_ID));
  alteZugaenge = z ?? null;
  await Z.speichereGeheimnis("google", GOOGLE_REFRESH, null);
  await Z.speichereGeheimnis("meta", META_TOKEN, null);
  await Z.speichereGeheimnis("github", GITHUB_TOKEN, null);
  setzeNetz(async (url, init) => {
    aufrufe.push({ url: String(url), init });
    const naechste = antworten.shift();
    if (!naechste) return json({ error: { message: `keine Antwort aufgezeichnet fuer ${url}` } }, 500);
    return typeof naechste === "function" ? naechste(String(url), init) : naechste;
  });
});
after(async () => {
  setzeNetz(null);
  await db.delete(S.engineSettings).where(eq(S.engineSettings.id, Z.ZUGAENGE_SETTINGS_ID));
  if (alteZugaenge) await db.insert(S.engineSettings).values(alteZugaenge);
});

const tokenAntwort = () => json({ access_token: "ya29.zugang-test", expires_in: 3600 });

test("Google: Token aus dem Tresor, Kopf mit Developer-Token und Verwaltungskonto, alle Seiten, Mikros in Rappen", async () => {
  G.vergissGoogleToken();
  netzMit([
    tokenAntwort(),
    json({ results: [{ segments: { date: "2026-10-08" }, campaign: { id: "11", name: "Hyrox" }, metrics: { costMicros: "1230000", clicks: "4", impressions: "120", conversions: 1 } }], nextPageToken: "s2" }),
    json({ results: [{ segments: { date: "2026-10-08" }, campaign: { id: "12", name: "Marathon" }, metrics: { costMicros: "999999", clicks: "1", impressions: "10", conversions: 0 } }] }),
  ]);
  const z = await G.googleKostenTage(E, "2026-10-06", "2026-10-08");
  assert.deepEqual(z.map((x) => [x.kampagneId, x.kostenRappen, x.klicks]), [["11", 123, 4], ["12", 100, 1]]);
  const tok = aufrufe[0];
  assert.match(tok.url, /oauth2\.googleapis\.com\/token/);
  assert.match(String(tok.init.body), /refresh_token=1%2F%2Frefresh-geheim-xyz/);
  const such = aufrufe[1];
  assert.equal(such.url, `https://googleads.googleapis.com/${G.GOOGLE_ADS_VERSION}/customers/1234567890/googleAds:search`);
  assert.equal(such.init.headers["developer-token"], "dev-token-test");
  assert.equal(such.init.headers["login-customer-id"], "1112223333");
  assert.match(JSON.parse(aufrufe[2].init.body).pageToken, /s2/);
  assert.match(JSON.parse(such.init.body).query, /BETWEEN '2026-10-06' AND '2026-10-08'/);
});

test("Google: Datum in einer GAQL-Abfrage nur im Format JJJJ-MM-TT (keine Abfrage aus Text)", async () => {
  await assert.rejects(() => G.googleKostenTage(E, "2026-10-06' OR 1=1 --", "2026-10-08"), /Format/);
});

test("Google: Budget aendern = Budget der Kampagne lesen, dann EIN Update mit Feldmaske — und das Rueckgaengig kennt den alten Wert", async () => {
  netzMit([
    json({ results: [{ campaignBudget: { resourceName: "customers/1234567890/campaignBudgets/88", amountMicros: "5000000" } }] }),
    json({ results: [{ resourceName: "customers/1234567890/campaignBudgets/88" }] }),
  ]);
  const r = await G.googleBudgetSetzen(E, "11", 600);
  const update = JSON.parse(aufrufe[1].init.body).operations[0];
  assert.deepEqual(update, { update: { resourceName: "customers/1234567890/campaignBudgets/88", amountMicros: "6000000" }, updateMask: "amountMicros" });
  assert.deepEqual(r.rueckgaengig, { typ: "google.budget", kampagneId: "11", rappen: 500 });
  await assert.rejects(() => G.googleBudgetSetzen(E, "11 OR 1=1", 600), /Ungueltige/);
});

test("Google: Conversion-Upload mit Einwilligung GRANTED, ohne IP, Zeit mit Zuercher Versatz — Teilfehler je Schluessel", async () => {
  netzMit([
    json({
      results: [{}, {}],
      partialFailureError: { details: [{ errors: [{ message: "GCLID zu alt", location: { fieldPathElements: [{ fieldName: "conversions", index: 1 }] } }] }] },
    }),
  ]);
  const r = await G.googleConversionsHochladen(E, [
    { schluessel: "google:abo:u1", gclid: "Cj0a", aktion: "555", zeit: new Date("2026-10-09T08:00:00Z"), wertChf: 39 },
    { schluessel: "google:abo:u2", gbraid: "gb1", aktion: "555", zeit: new Date("2026-12-09T08:00:00Z") },
  ]);
  const body = JSON.parse(aufrufe[0].init.body);
  assert.equal(body.partialFailure, true);
  assert.deepEqual(body.conversions[0], {
    gclid: "Cj0a",
    conversionAction: "customers/1234567890/conversionActions/555",
    conversionDateTime: "2026-10-09 10:00:00+02:00",
    conversionValue: 39,
    currencyCode: "CHF",
    orderId: "google:abo:u1",
    consent: { adUserData: "GRANTED" },
  });
  assert.equal(body.conversions[1].conversionDateTime, "2026-12-09 09:00:00+01:00", "Winterzeit");
  assert.ok(!JSON.stringify(body).match(/ip|email|hashed/i), "keine IP, keine E-Mail");
  assert.deepEqual([...r.entries()], [["google:abo:u1", null], ["google:abo:u2", "GCLID zu alt"]]);
});

test("Google: eine neue Kampagne wird pausiert angelegt und erst am Schluss eingeschaltet — Schweiz, Deutsch, nur Suche", async () => {
  const ok = (r) => json({ results: [{ resourceName: r }] });
  netzMit([
    ok("customers/1234567890/campaignBudgets/1"),
    ok("customers/1234567890/campaigns/2"),
    json({ results: [{}, {}] }),
    ok("customers/1234567890/adGroups/3"),
    json({ results: [{}] }),
    json({ results: [{}] }),
    ok("customers/1234567890/campaigns/2"),
  ]);
  const r = await G.googleKampagneAnlegen(E, {
    name: "Hyrox Zürich",
    tagesbudgetChf: 3,
    maxCpcChf: 0.9,
    suchbegriffe: [{ text: "hyrox trainingsplan", art: "wortgruppe" }],
    ausschluesse: ["job"],
    titel: ["A", "B", "C"],
    beschreibungen: ["Eins eins eins", "Zwei zwei zwei"],
    url: "https://sniixx.com/",
  });
  const kampagne = JSON.parse(aufrufe[1].init.body).operations[0].create;
  assert.equal(kampagne.status, "PAUSED");
  assert.deepEqual(kampagne.networkSettings, { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false });
  assert.equal(kampagne.containsEuPoliticalAdvertising, "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING");
  const kriterien = JSON.parse(aufrufe[2].init.body).operations.map((o) => o.create);
  assert.equal(kriterien[0].location.geoTargetConstant, "geoTargetConstants/2756");
  assert.equal(kriterien[1].language.languageConstant, "languageConstants/1001");
  assert.equal(kriterien[2].negative, true);
  assert.equal(JSON.parse(aufrufe[3].init.body).operations[0].create.cpcBidMicros, "900000");
  assert.deepEqual(JSON.parse(aufrufe[6].init.body).operations[0], { update: { resourceName: "customers/1234567890/campaigns/2", status: "ENABLED" }, updateMask: "status" });
  assert.deepEqual(r.ergebnis, { kampagneId: "2", anzeigengruppeId: "3", budget: "1" });
});

test("Meta: Kosten in Rappen, Einrichtungen aus den Aktionen", async () => {
  netzMit([json({ data: [{ date_start: "2026-10-08", campaign_id: "5", campaign_name: "M", spend: "12.34", clicks: "7", impressions: "800", actions: [{ action_type: "offsite_conversion.fb_pixel_complete_registration", value: "2" }] }] })]);
  const z = await M.metaKostenTage(E, "2026-10-06", "2026-10-08");
  assert.deepEqual(z[0], { datum: "2026-10-08", kampagneId: "5", kampagneName: "M", kostenRappen: 1234, klicks: 7, impressionen: 800, conversions: 2 });
  assert.match(aufrufe[0].url, new RegExp(`graph\\.facebook\\.com/${M.META_VERSION.replace(".", "\\.")}/act_42/insights`));
});

test("Meta Conversions API: nur Klick-Kennung und User-Agent — keine E-Mail, kein Name", async () => {
  netzMit([json({ events_received: 1 })]);
  await M.metaEreignisseSenden(E, [{ schluessel: "meta:einrichtung:u1", name: "CompleteRegistration", zeit: new Date("2026-10-09T08:00:00Z"), fbc: "fb.1.1790000000000.IwAR", userAgent: "Mozilla/5.0 Test" }]);
  const form = new URLSearchParams(aufrufe[0].init.body);
  const data = JSON.parse(form.get("data"));
  assert.deepEqual(data[0], {
    event_name: "CompleteRegistration",
    event_time: 1791532800,
    event_id: "meta:einrichtung:u1",
    action_source: "website",
    event_source_url: "https://app.sniixx.com/login",
    user_data: { fbc: "fb.1.1790000000000.IwAR", client_user_agent: "Mozilla/5.0 Test" },
  });
  assert.match(aufrufe[0].url, /\/777\/events$/);
});

test("Instagram: Karussell = Kinder-Container, dann Karussell-Container, dann Veroeffentlichen", async () => {
  netzMit([
    json({ id: "k1" }),
    json({ id: "k2" }),
    json({ status_code: "FINISHED" }),
    json({ status_code: "FINISHED" }),
    json({ id: "karussell" }),
    json({ status_code: "FINISHED" }),
    json({ id: "media-1" }),
    json({ permalink: "https://www.instagram.com/p/abc/" }),
  ]);
  const r = await M.instagramVeroeffentlichen(E, ["https://app.sniixx.com/api/marketing/bild?a", "https://app.sniixx.com/api/marketing/bild?b"], "Text");
  assert.deepEqual(r, { mediaId: "media-1", permalink: "https://www.instagram.com/p/abc/" });
  const kind = new URLSearchParams(aufrufe[0].init.body);
  assert.equal(kind.get("is_carousel_item"), "true");
  const karussell = new URLSearchParams(aufrufe[4].init.body);
  assert.deepEqual([karussell.get("media_type"), karussell.get("children"), karussell.get("caption")], ["CAROUSEL", "k1,k2", "Text"]);
  assert.equal(new URLSearchParams(aufrufe[6].init.body).get("creation_id"), "karussell");
});

test("Instagram ueber die Ausfuehrung: jede Folie als JPEG-Adresse — Instagram nimmt nur JPEG", async () => {
  // Bis zum 10.10.2026 gingen hier PNG-Adressen hinaus (next/og), und der erste
  // echte Beitrag waere an Instagram gescheitert („JPEG is the only image
  // format supported“). Geprueft dort, wo die Adressen entstehen.
  netzMit([
    json({ id: "k1" }),
    json({ id: "k2" }),
    json({ status_code: "FINISHED" }),
    json({ status_code: "FINISHED" }),
    json({ id: "karussell" }),
    json({ status_code: "FINISHED" }),
    json({ id: "media-2" }),
    json({ permalink: "https://www.instagram.com/p/def/" }),
  ]);
  const aktionId = randomUUID();
  try {
    await standardAusfuehrer(E)({
      id: aktionId,
      typ: "instagram.beitrag",
      rolle: "social",
      nutzlast: { folien: [{ vorlage: "titel", titel: "Eins", text: "" }, { vorlage: "liste", titel: "Zwei", text: "a; b" }], beschriftung: "Text", geplantFuer: new Date().toISOString() },
    });
    const adressen = aufrufe.slice(0, 2).map((a) => new URLSearchParams(a.init.body).get("image_url"));
    assert.equal(adressen.length, 2);
    for (const u of adressen) {
      assert.ok(new URL(u).pathname === "/api/marketing/bild", u);
      assert.equal(new URL(u).searchParams.get("a"), "jpg", u);
    }
  } finally {
    await db.delete(S.marketingInhalte).where(eq(S.marketingInhalte.externeId, "media-2"));
  }
});

test("Fehler der Plattform: kein Token im Fehlertext", async () => {
  netzMit([json({ error: { message: `Invalid OAuth access token ${META_TOKEN} access_token=${META_TOKEN}` } }, 400)]);
  await assert.rejects(
    () => M.metaKostenTage(E, "2026-10-06", "2026-10-08"),
    (err) => err instanceof PlattformFehler && err.status === 400 && !err.message.includes(META_TOKEN),
  );
  assert.ok(!ohneGeheimnisse(`Bearer ya29.abc.def token=${GITHUB_TOKEN}`).includes(GITHUB_TOKEN));
});

test("GitHub: Artikel nur unter site/content/wissen, bestehender mit sha ersetzt, Inhalt als Base64", async () => {
  netzMit([json({ sha: "alt123" }), json({ commit: { sha: "neu456" } })]);
  const inhalt = GH.artikelDatei({ titel: 'Tapering "richtig"', beschreibung: "B", suchbegriff: "tapering marathon", markdown: "# Text", datum: "2026-10-09" });
  const r = await GH.artikelSchreiben(E, "tapering-marathon", inhalt, "Wissen: Tapering");
  assert.deepEqual(r, { commit: "neu456", pfad: "site/content/wissen/tapering-marathon.md", vorher: "alt123" });
  assert.equal(aufrufe[1].url, "https://api.github.com/repos/fynn/sniixx/contents/site/content/wissen/tapering-marathon.md");
  const body = JSON.parse(aufrufe[1].init.body);
  assert.equal(body.sha, "alt123");
  assert.equal(body.branch, "main");
  assert.equal(Buffer.from(body.content, "base64").toString("utf8"), inhalt);
  assert.match(inhalt, /titel: "Tapering 'richtig'"/, "Anfuehrungszeichen brechen den Kopf nicht");
  // Seit dem 13.10.2026 traegt kein Artikel mehr Regelnummern im Kopf (lib/internesWissen.ts).
  assert.doesNotMatch(inhalt, /^regeln:/m);
  await assert.rejects(() => GH.artikelSchreiben(E, "../../web/proxy", "x", "y"), /Slug/);
});

// ── Rueckmeldungen gegen die Datenbank ────────────────────────────────────

test("Rueckmeldungen: Meta aelter als 7 Tage wird uebersprungen, fehlende Conversion-Aktion auch, der Rest gesendet", async () => {
  const id = randomUUID();
  await db.insert(S.users).values({ id, email: `rueck-${id}@test.local`, name: "Rueck" });
  const k = { am: new Date().toISOString(), gclid: "Cj0rueck", fbclid: "IwARrueck" };
  await db.insert(S.marketingHerkunft).values({ userId: id, kanal: "google-ads", erster: k, letzter: k, werbeEinwilligung: true, einwilligungAm: new Date(), userAgent: "Mozilla/5.0 Rueck" });
  const alt = new Date(Date.now() - 10 * 86_400_000);
  await db.insert(S.marketingRueckmeldungen).values([
    { schluessel: `google:abo:${id}`, userId: id, plattform: "google", ereignis: "abo", wertRappen: 3900, ereignisAm: new Date() },
    { schluessel: `google:registrierung:${id}`, userId: id, plattform: "google", ereignis: "registrierung", ereignisAm: new Date() },
    { schluessel: `meta:registrierung:${id}`, userId: id, plattform: "meta", ereignis: "registrierung", ereignisAm: alt },
    { schluessel: `meta:einrichtung:${id}`, userId: id, plattform: "meta", ereignis: "einrichtung", ereignisAm: new Date() },
  ]);
  G.vergissGoogleToken();
  netzMit([tokenAntwort(), json({ results: [{}] }), json({ events_received: 1 })]);
  try {
    const r = await rueckmeldungenSenden(E);
    const zeilen = Object.fromEntries((await db.select().from(S.marketingRueckmeldungen).where(eq(S.marketingRueckmeldungen.userId, id))).map((z) => [z.schluessel.split(":").slice(0, 2).join(":"), z.status]));
    assert.deepEqual(zeilen, {
      "google:abo": "gesendet",
      "google:registrierung": "uebersprungen",
      "meta:registrierung": "uebersprungen",
      "meta:einrichtung": "gesendet",
    });
    assert.ok(r.every((x) => x.ok), JSON.stringify(r));
  } finally {
    await db.delete(S.users).where(inArray(S.users.id, [id]));
  }
});
