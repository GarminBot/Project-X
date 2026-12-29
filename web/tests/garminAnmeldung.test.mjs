// Die Anmeldung bei Garmin haengt am Konto, nicht am Browser (lib/garminAnmeldung.ts, 29.12.2026).
//
// Auf dem Handy faengt jemand im Browser von Telegram an, und Garmin kommt im Browser des Geraets zurueck.
// Dort fehlten die Cookies, und vom 24. bis 28.12. scheiterte bei allen vier Konten der erste Versuch. Hier laufen
// die beiden echten Routen mit zwei Browsern gegen die lokale Datenbank. Garmin ist nachgestellt: sein Code
// gilt einmal und nur zusammen mit dem Geheimnis der Anmeldung, zu der er gehoert.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
const APP = "https://app.example.invalid";
process.env.APP_URL = APP;
process.env.ENCRYPTION_KEY = "ab".repeat(32);
process.env.GARMIN_CLIENT_ID = "unsere-id";
process.env.GARMIN_CLIENT_SECRET = "unser-geheimnis";
// Nur, damit lib/auth.ts nach einer Sitzung fragt; die liefert globalThis.__angemeldet (tests/hook.mjs).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "attrappe";

const { and, eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, connections, mcpKonten, users } = await import("../db/schema.ts");
const { encrypt } = await import("../lib/vault.ts");
const { beginneGarminAnmeldung, pruefeGarminAnmeldung, GARMIN_ANMELDUNG_MINUTEN } = await import("../lib/garminAnmeldung.ts");
const { anmeldeAdresse, erlaubtesZiel, zielStattStartseite, GARMIN_RUECKKEHR, ZIEL_PARAMETER } = await import("../lib/anmeldeZiel.ts");
const { einwilligungsZiel } = await import("../lib/einwilligung.ts");
const { GET: authorize } = await import("../app/api/connections/garmin/authorize/route.ts");
const { GET: callback } = await import("../app/api/connections/garmin/callback/route.ts");

// ── Garmin, nachgestellt ─────────────────────────────────────────────────────
const echtesFetch = globalThis.fetch;
const echtesWarn = console.warn;
const codes = new Map(); // Code → Pruefwert der Anmeldung, zu der er gehoert
let rechte = [];
let tausche = 0;
let protokoll = [];
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url));
  if (u.pathname.endsWith("/oauth/token")) {
    tausche++;
    const f = new URLSearchParams(init.body);
    const erwartet = codes.get(f.get("code"));
    codes.delete(f.get("code"));
    const passt = erwartet && createHash("sha256").update(f.get("code_verifier")).digest("base64url") === erwartet;
    return passt ? Response.json({ access_token: `zugang-${f.get("code")}`, refresh_token: "r", expires_in: 86_400 }) : Response.json({ error: "invalid_grant" }, { status: 400 });
  }
  if (u.pathname.endsWith("/user/id")) return Response.json({ userId: `garmin-${new Headers(init.headers).get("authorization")}` });
  if (u.pathname.endsWith("/user/permissions")) return Response.json({ permissions: rechte });
  return new Response(null, { status: 204 });
};
/** Jemand stimmt auf der Freigabeseite zu: die Adresse, auf die Garmin danach leitet. */
function stimmeZu(freigabe) {
  const code = `c${randomUUID()}`;
  codes.set(code, freigabe.searchParams.get("code_challenge"));
  const u = new URL(freigabe.searchParams.get("redirect_uri"));
  u.search = String(new URLSearchParams({ code, state: freigabe.searchParams.get("state") }));
  return u;
}

// ── Konten und Browser ───────────────────────────────────────────────────────
const konten = [];
async function konto({ garmin = true, ...profil } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `ganm-${id}@test.invalid`, name: "Lea Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, einwilligungAm: new Date(), ...profil });
  if (garmin) await db.insert(connections).values({ userId: id, provider: "garmin", accessTokenEnc: encrypt("paket"), meta: { autoPushWorkouts: true } });
  return id;
}
/** Ein Browser mit eigenen Cookies, in dem dieses Konto angemeldet ist (oder niemand). */
const browser = (sub) => ({ sub, cookies: new Map() });
async function ruf(route, adresse, b) {
  globalThis.__angemeldet = b.sub ? { sub: b.sub, email: "lea@test.invalid" } : undefined;
  globalThis.__cookies = b.cookies;
  const antwort = await route(new Request(new URL(adresse, APP)));
  assert.equal(antwort.status, 302);
  return new URL(antwort.headers.get("location"));
}
const beginne = (b, zusatz = "") => ruf(authorize, `/api/connections/garmin/authorize${zusatz}`, b);
const garminVon = async (userId) =>
  (await db.select().from(connections).where(and(eq(connections.userId, userId), eq(connections.provider, "garmin"))))[0];
const wegVon = async (userId) => (await garminVon(userId))?.meta?.weg ?? "passwort";
const seite = (u) => u.pathname + u.search;

beforeEach(() => {
  rechte = ["ACTIVITY_EXPORT", "HEALTH_EXPORT", "WORKOUT_IMPORT", "COURSE_IMPORT", "MCT_EXPORT"];
  tausche = 0;
  protokoll = [];
  globalThis.__nachAntwort = [];
  console.warn = (...a) => protokoll.push(a.join(" "));
});
after(async () => {
  globalThis.fetch = echtesFetch;
  console.warn = echtesWarn;
  globalThis.__angemeldet = globalThis.__cookies = globalThis.__nachAntwort = undefined;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

test("angefangen in einem Browser, zurueck in einem anderen: verbunden, beim ersten Versuch", async () => {
  const id = await konto();
  const telegram = browser(id), geraet = browser(id);
  const freigabe = await beginne(telegram);
  assert.equal(freigabe.origin + freigabe.pathname, "https://connect.garmin.com/oauth2Confirm");
  assert.deepEqual([...telegram.cookies.keys()].filter((k) => k.startsWith("garmin")), [], "wieder ein Cookie, das im anderen Browser fehlt");

  assert.equal(seite(await ruf(callback, stimmeZu(freigabe), geraet)), "/verbindungen?connected=garmin");
  assert.equal(await wegVon(id), "offiziell");
  assert.equal((await garminVon(id)).meta.autoPushWorkouts, true, "seine Einstellung bleibt");
  assert.equal(globalThis.__nachAntwort.length, 1, "der Verlauf wird danach angestossen");
  assert.deepEqual(protokoll, []);
});

test("im zweiten Browser ist niemand angemeldet: die Anmeldung dort stellt die Verbindung fertig", async () => {
  const id = await konto();
  const rueckkehr = stimmeZu(await beginne(browser(id)));

  // Ohne Sitzung verbindet die Route nie, auch wenn alles andere stimmt.
  await assert.rejects(() => ruf(callback, rueckkehr, browser(null)), /Nicht angemeldet/);
  assert.equal(tausche, 0, "der Code von Garmin ist damit nicht verbraucht");
  assert.equal(await wegVon(id), "passwort");

  // Proxy → Anmeldeseite → nach der Anmeldung, mit den Funktionen, die dort laufen.
  const login = new URL(anmeldeAdresse("GET", rueckkehr.pathname, rueckkehr.searchParams), APP);
  assert.equal(login.pathname, "/login");
  const danach = zielStattStartseite("/", erlaubtesZiel(login.searchParams.get(ZIEL_PARAMETER)));
  assert.equal(danach, seite(rueckkehr), "direkt in die Route: der Umweg ueber eine Seite verbrauchte den Code");
  assert.equal(seite(await ruf(callback, danach, browser(id))), "/verbindungen?connected=garmin");
  assert.equal(await wegVon(id), "offiziell");
});

test("im zweiten Browser ist ein anderes Konto angemeldet: nichts wird verbunden, und Garmin wird nicht gefragt", async () => {
  // Zugleich der Angriff: jemand schickt einem anderen seine eigene Rueckleitung.
  const [a, b] = [await konto(), await konto({ garmin: false })];
  const zurueck = await ruf(callback, stimmeZu(await beginne(browser(a))), browser(b));
  assert.equal(zurueck.pathname, "/verbindungen");
  assert.match(zurueck.searchParams.get("error"), /anderes Sniixx-Konto.*kam nicht zustande/);
  assert.equal(zurueck.searchParams.get("connected"), null);
  assert.equal(tausche, 0);
  assert.equal(await wegVon(a), "passwort");
  assert.equal(await garminVon(b), undefined);
});

test("selbst mit dem richtigen state gilt Garmins Code nur fuer die Anmeldung, zu der er gehoert", async () => {
  const id = await konto();
  const [eins, zwei] = [await beginne(browser(id)), await beginne(browser(id))];
  const vertauscht = stimmeZu(eins);
  vertauscht.searchParams.set("state", zwei.searchParams.get("state"));
  assert.match((await ruf(callback, vertauscht, browser(id))).searchParams.get("error"), /nicht bestätigt/);
  assert.equal(tausche, 1);
  assert.equal(await wegVon(id), "passwort");
});

test("nach dem Verbinden geht es dort weiter, wo jemand war, auch ohne das Cookie des ersten Browsers", async () => {
  // Mitten in der Einrichtung: dorthin zurueck, nicht auf die Verbindungen.
  const neu = await konto({ garmin: false, coachIntroCompleted: false });
  assert.equal(seite(await ruf(callback, stimmeZu(await beginne(browser(neu), "?zurueck=/einrichten?schritt=geraete")), browser(neu))), "/einrichten?schritt=geraete&connected=garmin");
  // Ein Konto fuer KI-Apps durchlaeuft die Einrichtung nicht.
  const ki = await konto({ garmin: false, coachIntroCompleted: false });
  await db.insert(mcpKonten).values({ userId: ki });
  assert.equal(seite(await ruf(callback, stimmeZu(await beginne(browser(ki))), browser(ki))), "/verbindungen?connected=garmin");
  // Derselbe Browser: der gemerkte Rueckweg gilt wie bisher.
  const id = await konto();
  const einer = browser(id);
  assert.equal(seite(await ruf(callback, stimmeZu(await beginne(einer, "?zurueck=/ki")), einer)), "/ki?connected=garmin");
});

test("fehlt die Einwilligung noch, kommt sie zuerst, und danach dieselbe Meldung", async () => {
  // Wer sich fuer die Rueckkehr anmeldet, kommt an /einwilligung vorbei (zielStattStartseite).
  const id = await konto({ einwilligungAm: null });
  rechte = ["ACTIVITY_EXPORT", "HEALTH_EXPORT"];
  const zuerst = await ruf(callback, stimmeZu(await beginne(browser(id))), browser(id));
  assert.equal(zuerst.pathname, "/einwilligung");
  const danach = new URL(einwilligungsZiel(zuerst.searchParams.get("weiter")), APP);
  assert.equal(danach.pathname, "/verbindungen");
  assert.equal(danach.searchParams.get("connected"), "garmin");
  assert.match(danach.searchParams.get("error"), /^Garmin ist verbunden, aber nicht freigegeben ist: .+ den verbundenen Apps ein\.$/);
});

test("jeder Abbruch sagt, dass die Verbindung nicht zustande kam, und steht im Protokoll, ohne den Code", async () => {
  const id = await konto();
  const b = browser(id);
  const alt = beginneGarminAnmeldung(id, Date.now() - (GARMIN_ANMELDUNG_MINUTEN + 1) * 60_000).state;
  const gut = beginneGarminAnmeldung(id).state;
  for (const [suche, satz, grund] of [
    [`error=access_denied&state=${gut}`, /musst du bei Garmin zustimmen/, /\(ohne Freigabe\), Angaben: state, error$/],
    [`state=${gut}`, /musst du bei Garmin zustimmen/, /\(ohne Freigabe\), Angaben: state$/],
    ["", /musst du bei Garmin zustimmen/, /\(ohne Freigabe\), Angaben: keine$/],
    ["GEHEIM%0Aerfunden=1", /musst du bei Garmin zustimmen/, /\(ohne Freigabe\), Angaben: keine$/],
    [`code=GEHEIM&state=${alt}`, /zu lange gedauert/, /\(abgelaufen\)/],
    ["code=GEHEIM&state=0123", /nicht prüfen/, /\(unlesbar\)/],
    ["code=GEHEIM", /nicht prüfen/, /\(unlesbar\)/],
  ]) {
    protokoll = [];
    const u = await ruf(callback, `${GARMIN_RUECKKEHR}?${suche}`, b);
    const text = u.searchParams.get("error");
    assert.match(text, satz, suche);
    assert.match(text, /Verbindung (mit Garmin )?kam nicht zustande/, suche);
    assert.equal(protokoll.length, 1, suche);
    assert.match(protokoll[0], grund, suche);
    assert.doesNotMatch(protokoll[0], /GEHEIM|[0-9a-f]{16}/, "ein Wert aus der Adresse im Protokoll");
  }
  assert.equal(tausche, 0);
  assert.equal(await wegVon(id), "passwort");
});

test("der state: eigene Form, jedes Mal ein anderer, und kein Zeichen laesst sich aendern", () => {
  const id = randomUUID();
  const t = Date.UTC(2026, 11, 30, 10, 0, 0);
  const { state, challenge } = beginneGarminAnmeldung(id, t);
  assert.match(state, /^[0-9a-f]{48}$/);
  assert.notEqual(beginneGarminAnmeldung(id, t).state, state);
  const { verifier } = pruefeGarminAnmeldung(id, state, t);
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/, "die Form, die PKCE verlangt");
  assert.equal(createHash("sha256").update(verifier).digest("base64url"), challenge);

  for (let i = 0; i < state.length; i++) {
    const anders = state.slice(0, i) + (state[i] === "0" ? "1" : "0") + state.slice(i + 1);
    assert.deepEqual(pruefeGarminAnmeldung(id, anders, t), { grund: "anderes Konto" }, `Zeichen ${i}`);
  }
  for (const form of [null, "", state.slice(1), `${state}0`, state.toUpperCase().replace(/^\d+$/, "X"), ` ${state}`]) {
    if (form === state) continue;
    assert.deepEqual(pruefeGarminAnmeldung(id, form, t), { grund: "unlesbar" }, String(form));
  }
  assert.deepEqual(pruefeGarminAnmeldung(randomUUID(), state, t), { grund: "anderes Konto" });

  const frist = GARMIN_ANMELDUNG_MINUTEN * 60_000;
  assert.ok("verifier" in pruefeGarminAnmeldung(id, state, t + frist));
  assert.deepEqual(pruefeGarminAnmeldung(id, state, t + frist + 1), { grund: "abgelaufen" });
});

test("ohne Schluessel gibt es keine Anmeldung statt einer unsicheren", () => {
  const gemerkt = process.env.ENCRYPTION_KEY;
  try {
    for (const leer of ["", "  "]) {
      process.env.ENCRYPTION_KEY = leer;
      assert.throws(() => beginneGarminAnmeldung("x"), /ENCRYPTION_KEY fehlt/);
      assert.throws(() => pruefeGarminAnmeldung("x", "0".repeat(48)), /ENCRYPTION_KEY fehlt/);
    }
    process.env.ENCRYPTION_KEY = "cd".repeat(32);
    const fremd = beginneGarminAnmeldung("x").state;
    process.env.ENCRYPTION_KEY = gemerkt;
    assert.deepEqual(pruefeGarminAnmeldung("x", fremd), { grund: "anderes Konto" });
  } finally {
    process.env.ENCRYPTION_KEY = gemerkt;
  }
});
