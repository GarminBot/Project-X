// Verbinden, Verlauf, Freigaben und Abmelden der offiziellen Garmin-Anbindung
// (lib/garminOffiziell.ts, lib/garmin.ts, lib/garminWeg.ts).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (name === "DATABASE_URL" || name === "ENCRYPTION_KEY") process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "unser-geheimnis";
process.env.APP_URL = "https://app.example.invalid";

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, users } = await import("../db/schema.ts");
const { decrypt, encrypt } = await import("../lib/vault.ts");
const { exchangeGarminCode, garminAuthorizeUrl, VERLAUF_ARTEN } = await import("../lib/garmin.ts");
const { frischesToken, NichtVerbundenError } = await import("../lib/anbieterZugang.ts");
const { einmalJeTag, getConnection, getVerbundeneApps, merkeSyncSpur, setGarminAutoPush, setzeGarminMeta } = await import("../lib/repo.ts");
const g = await import("../lib/garminOffiziell.ts");
after(() => db.$client.end?.());

const echtesFetch = globalThis.fetch;
let nr = 0;
const eindeutig = () => `${Date.now()}-${process.pid}-${++nr}`;
async function konto(t, conn) {
  const [u] = await db.insert(users).values({ email: `goff-${eindeutig()}@example.invalid`, name: "G" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  if (conn) await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: encrypt("zugang"), refreshTokenEnc: encrypt("erneuern"), expiresAt: new Date(Date.now() + 86_400_000), ...conn });
  t.after(async () => {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, u.id));
  });
  return u.id;
}
const TOKEN = { access_token: "a1", refresh_token: "r1", expires_in: 86_400 };
const ALLE = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT", "HISTORICAL_DATA_EXPORT"];

/** Garmin nachgestellt: jeder Aufruf wird mitgeschrieben. */
function garmin(t, { id = "nutzer-1", rechte = ALLE, verlauf = () => 202, abmelden = 204 } = {}) {
  const aufrufe = [];
  t.after(() => (globalThis.fetch = echtesFetch));
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    aufrufe.push({ methode: init.method ?? "GET", pfad: u.pathname, suche: u.searchParams, kopf: init.headers });
    if (u.pathname.endsWith("/user/id")) return Response.json({ userId: id });
    if (u.pathname.endsWith("/user/permissions")) return rechte === null ? new Response("", { status: 500 }) : Response.json({ permissions: rechte });
    if (u.pathname.endsWith("/user/registration")) return new Response(null, { status: abmelden });
    if (u.pathname.includes("/backfill/")) {
      const status = verlauf(u.pathname.split("/").pop(), aufrufe.filter((a) => a.pfad.includes("/backfill/")).length);
      return new Response(status === 202 ? null : JSON.stringify({ errorMessage: "nein" }), { status });
    }
    throw new Error(`Unerwarteter Aufruf ${u}`);
  };
  return aufrufe;
}

test("die Freigabeseite: alle Angaben sind da, und das Geheimnis steht nicht in der Adresse", () => {
  // Dass Pruefwert und Geheimnis zusammenpassen, prueft tests/garminAnmeldung.test.mjs.
  const challenge = createHash("sha256").update("x").digest("base64url");
  const u = new URL(garminAuthorizeUrl("st", challenge));
  assert.equal(u.protocol, "https:");
  assert.equal(u.searchParams.get("client_id"), "unsere-id");
  assert.equal(u.searchParams.get("code_challenge"), challenge);
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("state"), "st");
  assert.equal(u.searchParams.get("redirect_uri"), "https://app.example.invalid/api/connections/garmin/callback");
  assert.ok(!String(u).includes("unser-geheimnis"));
});

test("eine Antwort ohne Erneuerungs-Token gilt nicht als verbunden", async (t) => {
  t.after(() => (globalThis.fetch = echtesFetch));
  globalThis.fetch = async () => Response.json({ access_token: "x" });
  await assert.rejects(() => exchangeGarminCode("c", "v"), /ohne Token/);
});

test("verbinden: Token verschluesselt, Weg, Nutzer und Freigaben stehen fest, der Verlauf ist vorgemerkt", async (t) => {
  const userId = await konto(t);
  garmin(t, { rechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT"] });
  const e = await g.verbindeOffiziell(userId, TOKEN);
  assert.deepEqual(e, { uhrReste: 0, fehlendeRechte: ["WORKOUT_IMPORT"] });
  const c = await getConnection(userId, "garmin");
  assert.notEqual(c.accessTokenEnc, "a1");
  assert.equal(decrypt(c.accessTokenEnc), "a1");
  assert.equal(decrypt(c.refreshTokenEnc), "r1");
  assert.equal(c.externalId, "nutzer-1");
  assert.equal(c.meta.weg, "offiziell");
  assert.equal(Object.keys(c.meta.garminVerlauf.teile).length, 2 * VERLAUF_ARTEN.length);
  assert.equal(await frischesToken(userId, "garmin"), "a1");
});

test("nennt Garmin die Freigaben gerade nicht, wird trotzdem verbunden — und nichts behauptet", async (t) => {
  const userId = await konto(t);
  garmin(t, { rechte: null });
  assert.equal((await g.verbindeOffiziell(userId, TOKEN)).fehlendeRechte, null);
  assert.deepEqual(g.fehlendeRechte(await getConnection(userId, "garmin")), []);
});

test("Wechsel vom alten Weg: Einstellung bleibt, Sperre und Fehler nicht", async (t) => {
  const userId = await konto(t, { meta: { autoPushWorkouts: true, letzteLieferung: { at: "x", anzahl: 3 }, fehlerSeit: "2026-12-01T00:00:00Z", gesperrtBis: "2099-01-01T00:00:00Z" } });
  await assert.rejects(() => frischesToken(userId, "garmin"), NichtVerbundenError, "das Paket des alten Wegs ist kein Token");
  garmin(t);
  await g.verbindeOffiziell(userId, TOKEN);
  const { meta } = await getConnection(userId, "garmin");
  assert.equal(meta.autoPushWorkouts, true);
  assert.equal(meta.letzteLieferung.anzahl, 3);
  assert.equal(meta.fehlerSeit, undefined);
  assert.equal(meta.gesperrtBis, undefined);
});

test("fuer den Coach ist Garmin nur verbunden, solange der Zugang gilt", async (t) => {
  // Am 28.12.2026 schrieb ein Athlet «Gemacht», und der Coach bestaetigte: «Gut, dann läuft es ab jetzt
  // direkt über Garmin». Das Verbinden war gescheitert, der Coach sah nur die alte Zeile.
  const userId = await konto(t, { meta: { autoPushWorkouts: true } });
  await db.insert(connections).values({ userId, provider: "polar", accessTokenEnc: encrypt("x") });
  assert.deepEqual([...(await getVerbundeneApps(userId))], ["polar"], "eine Zeile aus der Zeit des Passworts");
  garmin(t, { id: eindeutig() });
  await g.verbindeOffiziell(userId, TOKEN);
  assert.deepEqual([...(await getVerbundeneApps(userId))].sort(), ["garmin", "polar"]);
  await setzeGarminMeta(userId, { garminBeendetAm: new Date().toISOString() });
  assert.deepEqual([...(await getVerbundeneApps(userId))], ["polar"], "Garmin hat den Zugang beendet");
  garmin(t, { id: eindeutig() });
  await g.verbindeOffiziell(userId, TOKEN);
  assert.deepEqual([...(await getVerbundeneApps(userId))].sort(), ["garmin", "polar"], "neu verbunden");
  assert.deepEqual([...(await getVerbundeneApps(await konto(t)))], []);
});

test("60 Tage Verlauf: zwei Fenster je Art, lueckenlos, keines laenger als ein Monat", async (t) => {
  const userId = await konto(t);
  const aufrufe = garmin(t);
  await g.verbindeOffiziell(userId, TOKEN);
  await g.starteVerlauf(userId);
  const f = aufrufe.filter((a) => a.pfad.includes("/backfill/"));
  assert.equal(f.length, 2 * VERLAUF_ARTEN.length);
  const akt = f.filter((a) => a.pfad.endsWith("/activities")).map((a) => [Number(a.suche.get("summaryStartTimeInSeconds")), Number(a.suche.get("summaryEndTimeInSeconds"))]);
  assert.equal(akt.length, 2);
  assert.equal(f[0].pfad.split("/").pop(), "activities", "die Trainings zuerst");
  const jeFenster = VERLAUF_ARTEN.length;
  assert.deepEqual(f.slice(0, jeFenster).map((a) => a.suche.get("summaryEndTimeInSeconds")), new Array(jeFenster).fill(String(akt[0][1])), "die juengsten 30 Tage zuerst");
  for (const [von, bis] of akt) assert.ok(bis - von <= 30 * 86_400);
  assert.equal(akt[1][1] + 1, akt[0][0], "ohne Luecke und ohne Ueberlappung");
  assert.ok(Math.abs(akt[0][1] - akt[1][0] - 60 * 86_400) < 5);
  // Ein zweiter Lauf fragt nichts mehr an.
  await g.starteVerlauf(userId);
  assert.equal(aufrufe.filter((a) => a.pfad.includes("/backfill/")).length, 2 * VERLAUF_ARTEN.length);
  // Und wer mit demselben Garmin-Konto neu verbindet, fordert ihn nicht nochmal an.
  await g.verbindeOffiziell(userId, TOKEN);
  await g.starteVerlauf(userId);
  assert.equal(aufrufe.filter((a) => a.pfad.includes("/backfill/")).length, 2 * VERLAUF_ARTEN.length);
});

test("Verlauf: eine Absage gilt, eine Pause nicht", async (t) => {
  const userId = await konto(t);
  garmin(t, { verlauf: (art, n) => (art === "activities" ? 403 : art === "sleeps" ? 409 : n >= 5 ? 429 : 202) });
  await g.verbindeOffiziell(userId, TOKEN);
  await g.starteVerlauf(userId);
  let v = g.leseVerlauf((await getConnection(userId, "garmin")).meta);
  assert.equal(v.teile["activities:1"].stand, "abgelehnt");
  assert.equal(v.teile["sleeps:1"].stand, "angefordert", "409 heisst: schon angefordert");
  const offen = () => Object.values(v.teile).filter((x) => x.stand === "offen").length;
  assert.ok(offen() > 0, "bei 429 wird aufgehoert, nicht aufgegeben");
  garmin(t);
  await g.starteVerlauf(userId);
  v = g.leseVerlauf((await getConnection(userId, "garmin")).meta);
  assert.equal(offen(), 0);
  assert.equal(v.teile["activities:1"].stand, "abgelehnt", "nicht endlos wiederholt");
});

test("eine spaeter erteilte Freigabe holt den Verlauf nach", async (t) => {
  const userId = await konto(t);
  const aufrufe = garmin(t, { rechte: ["ACTIVITY_EXPORT", "HISTORICAL_DATA_EXPORT"] });
  await g.verbindeOffiziell(userId, TOKEN);
  await g.starteVerlauf(userId);
  const gefragt = () => aufrufe.filter((a) => a.pfad.includes("/backfill/")).map((a) => a.pfad.split("/").pop());
  assert.deepEqual([...new Set(gefragt())], ["activities"], "ohne Freigabe gar nicht erst fragen");
  await g.setzeGarminRechte(userId, ALLE);
  await g.starteVerlauf(userId);
  assert.equal(gefragt().length, 2 * VERLAUF_ARTEN.length);
});

test("gibt Garmin unserem Zugang keinen Verlauf, wird nicht gefragt — und sobald doch, kommt er", async (t) => {
  const userId = await konto(t);
  const ohne = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT"];
  const aufrufe = garmin(t, { rechte: ohne });
  await g.verbindeOffiziell(userId, TOKEN);
  await g.starteVerlauf(userId);
  const gefragt = () => aufrufe.filter((a) => a.pfad.includes("/backfill/")).length;
  assert.equal(gefragt(), 0);
  assert.deepEqual(g.fehlendeRechte(await getConnection(userId, "garmin")), [], "das kann der Athlet nicht einschalten");
  // Ein Konto vom 22.12.2026: drei Teile hat Garmin damals schon abgelehnt, und
  // die Arten, die seither dazukamen, stehen dort gar nicht.
  const v = g.leseVerlauf((await getConnection(userId, "garmin")).meta);
  for (const k of ["activities:1", "sleeps:1", "dailies:1"]) v.teile[k] = { stand: "abgelehnt", grund: "412" };
  for (const k of ["nutrition:1", "nutrition:2", "skinTemp:1"]) delete v.teile[k];
  await setzeGarminMeta(userId, { garminVerlauf: v });
  await g.setzeGarminRechte(userId, ALLE);
  await g.starteVerlauf(userId);
  assert.equal(gefragt(), 2 * VERLAUF_ARTEN.length);
});

test("der regelmaessige Lauf: fragt die Freigaben einmal am Tag, nennt was fehlt, ein Ausfall ist kein Fehler", async (t) => {
  const userId = await konto(t);
  const aufrufe = garmin(t, { rechte: ["ACTIVITY_EXPORT", "HEALTH_EXPORT"] });
  await g.verbindeOffiziell(userId, TOKEN);
  aufrufe.length = 0;
  await g.syncGarminOffiziell(userId);
  await g.syncGarminOffiziell(userId);
  assert.equal(aufrufe.filter((a) => a.pfad.endsWith("/permissions")).length, 1);
  const { meta, lastSyncedAt } = await getConnection(userId, "garmin");
  assert.ok(lastSyncedAt);
  assert.match(JSON.stringify(meta.letzterSync.teile), /ausgeschaltet: Trainings auf die Uhr/);
  assert.equal(meta.fehlerSeit, undefined);
});

test("einmalJeTag: einmal je Konto, Schluessel und Tag", async (t) => {
  const userId = await konto(t, { meta: { gesperrtBis: null } });
  assert.equal(await einmalJeTag(userId, "garmin", "garminRechteAm", "2026-12-01"), true);
  assert.equal(await einmalJeTag(userId, "garmin", "garminRechteAm", "2026-12-01"), false, "am selben Tag nochmal");
  assert.equal(await einmalJeTag(userId, "garmin", "andererSchluessel", "2026-12-01"), true);
  assert.equal(await einmalJeTag(userId, "garmin", "garminRechteAm", "2026-12-02"), true, "am naechsten Tag wieder");
  assert.equal((await getConnection(userId, "garmin")).meta.gesperrtBis, null, "die anderen Schluessel bleiben stehen");
});

test("die alten Schreibwege lassen die Marke stehen", async (t) => {
  const userId = await konto(t);
  garmin(t);
  await g.verbindeOffiziell(userId, TOKEN);
  await Promise.all([
    setGarminAutoPush(userId, true),
    setzeGarminMeta(userId, { a: 1, b: null }),
    merkeSyncSpur(userId, "garmin", [{ name: "x", ergebnis: "y" }], 1),
  ]);
  const { meta } = await getConnection(userId, "garmin");
  assert.deepEqual([meta.weg, meta.autoPushWorkouts, meta.a, "b" in meta, meta.letzteLieferung.anzahl], ["offiziell", true, 1, false, 1]);
  await setzeGarminMeta(userId, { a: null });
  assert.equal("a" in (await getConnection(userId, "garmin")).meta, false);
});

test("trennen meldet bei Garmin ab — ausser ein zweites Konto haengt an derselben Uhr", async (t) => {
  const id = `g-${eindeutig()}`;
  const offiziell = { externalId: id, meta: { weg: "offiziell" } };
  const a = await konto(t, offiziell);
  const b = await konto(t, offiziell);
  const aufrufe = garmin(t, { id });
  await g.meldeOffiziellAb(a);
  assert.equal(aufrufe.length, 0);
  await db.delete(connections).where(eq(connections.userId, a));
  const { trenneVerbindung } = await import("../lib/verbindungTrennen.ts");
  await trenneVerbindung(b, "garmin");
  assert.deepEqual(aufrufe.map((x) => `${x.methode} ${x.pfad}`), ["DELETE /partner-gateway/rest/user/registration"]);
  assert.equal((await getConnection(b, "garmin")) ?? null, null);
  // Beim alten Weg geht nichts an Garmins Schnittstelle.
  const c = await konto(t, { meta: {} });
  aufrufe.length = 0;
  await trenneVerbindung(c, "garmin");
  assert.equal(aufrufe.length, 0);
});

test("neu verbunden mit einem ANDEREN Garmin-Konto: das alte wird abgemeldet, sein Rest verfaellt", async (t) => {
  const alt = `g-${eindeutig()}`;
  const userId = await konto(t, { externalId: alt, meta: { weg: "offiziell", autoPushWorkouts: true } });
  const { garminPushEingang } = await import("../db/schema.ts");
  const wartet = () => db.select().from(garminPushEingang).where(eq(garminPushEingang.userId, userId));
  await db.insert(garminPushEingang).values({ userId, art: "dailies", inhalt: [{ userId: alt }] });

  // Dasselbe Konto noch einmal: nichts wird abgemeldet, nichts verworfen.
  let aufrufe = garmin(t, { id: alt });
  await g.verbindeOffiziell(userId, TOKEN);
  assert.equal(aufrufe.some((a) => a.methode === "DELETE"), false);
  assert.equal((await wartet()).length, 1);

  const neu = `g-${eindeutig()}`;
  aufrufe = garmin(t, { id: neu });
  await g.verbindeOffiziell(userId, { ...TOKEN, access_token: "a2", refresh_token: "r2" });
  const ab = aufrufe.filter((a) => a.methode === "DELETE");
  assert.deepEqual(ab.map((a) => a.pfad), ["/partner-gateway/rest/user/registration"]);
  assert.equal(ab[0].kopf.Authorization, "Bearer a1", "mit dem Token des ALTEN Kontos — mit dem neuen meldeten wir das neue ab");
  assert.equal((await wartet()).length, 0);
  const c = await getConnection(userId, "garmin");
  assert.deepEqual([c.externalId, decrypt(c.accessTokenEnc), c.meta.autoPushWorkouts], [neu, "a2", true]);
});

test("Token-Erneuerung ueberholt: ein getrenntes Konto bleibt getrennt, ein neu verbundenes behaelt sein Token", async (t) => {
  const abgelaufen = { externalId: `g-${eindeutig()}`, meta: { weg: "offiziell" }, expiresAt: new Date(Date.now() - 60_000) };
  const waehrenddessen = (tu) => {
    globalThis.fetch = async () => {
      await tu();
      return Response.json({ access_token: "spaet", refresh_token: "spaet-r", expires_in: 86_400 });
    };
  };
  const a = await konto(t, abgelaufen);
  waehrenddessen(() => db.delete(connections).where(eq(connections.userId, a)));
  await assert.rejects(() => frischesToken(a, "garmin"), NichtVerbundenError);
  assert.equal((await getConnection(a, "garmin")) ?? null, null, "die Erneuerung legt die Verbindung nicht wieder an");

  const b = await konto(t, abgelaufen);
  waehrenddessen(() =>
    db.update(connections).set({ accessTokenEnc: encrypt("frisch"), refreshTokenEnc: encrypt("frisch-r"), expiresAt: new Date(Date.now() + 86_400_000) }).where(eq(connections.userId, b)),
  );
  assert.equal(await frischesToken(b, "garmin"), "frisch");
  assert.equal(decrypt((await getConnection(b, "garmin")).refreshTokenEnc), "frisch-r");
});

test("trennen gelingt auch, wenn Garmin nicht antwortet", async (t) => {
  const userId = await konto(t, { externalId: `g-${eindeutig()}`, meta: { weg: "offiziell" } });
  garmin(t, { abmelden: 503 });
  const { trenneVerbindung } = await import("../lib/verbindungTrennen.ts");
  await trenneVerbindung(userId, "garmin");
  assert.equal((await getConnection(userId, "garmin")) ?? null, null);
});
