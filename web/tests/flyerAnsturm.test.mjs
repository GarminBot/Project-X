// Der Ansturm nach dem Flyer am Chlauslauf (5.12.2026) — was am 31.10.2026
// behoben wurde, damit Fremde hinter derselben Adresse sich registrieren,
// anmelden und ihre Uhr verbinden koennen, und was dabei nicht kaputtgehen
// darf. Ohne Datenbank; die Zaehler selbst prueft flyerAnsturmDb.test.mjs.
//
//   Drosseln     WLAN und Mobilfunk-NAT am Anlass teilen sich EINE IPv4
//   Supabase     eine Drosselung dort ist kein falsches Passwort
//   Strava       10 Plaetze ohne Review: "voll" statt "spaeter nochmal",
//                Freigabe zurueckziehen beim Trennen und Loeschen
//   Planlauf     ein Lauf muss rund hundert Konten tragen, nicht zwanzig
//   Logs         keine E-Mail-Adressen im Vercel-Log
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const quelle = (pfad) => readFileSync(new URL(`../${pfad}`, import.meta.url), "utf8");

const { LOGIN_REGEL, LOGIN_IP_REGEL, SIGNUP_REGEL, SIGNUP_ADRESSE_REGEL, GARMIN_LOGIN_REGEL } = await import("../lib/rateLimit.ts");

test("Drosseln: zwanzig Registrierungen hinter einer Adresse, aber hoechstens fuenf je E-Mail", () => {
  // Am Anlass sitzen Dutzende hinter derselben IPv4 (app.sniixx.com hat kein IPv6).
  assert.ok(SIGNUP_REGEL.maxVersuche >= 60, `nur ${SIGNUP_REGEL.maxVersuche} Registrierungen je IP und Stunde`);
  assert.equal(SIGNUP_ADRESSE_REGEL.maxVersuche, 5, "die Grenze je E-Mail-Adresse bleibt bei fuenf");
  assert.ok(SIGNUP_REGEL.fensterMinuten <= 60);
  // Ein Skript gegen EINE Adresse bleibt trotzdem kurz.
  assert.ok(SIGNUP_ADRESSE_REGEL.maxVersuche <= 5);
  assert.ok(SIGNUP_ADRESSE_REGEL.sperreMinuten >= 30);
});

test("Drosseln: Anmeldung je IP 60 in 15 Minuten, je Konto unveraendert fuenf", () => {
  assert.ok(LOGIN_IP_REGEL.maxVersuche >= 60, `nur ${LOGIN_IP_REGEL.maxVersuche} Anmeldungen je IP`);
  assert.equal(LOGIN_IP_REGEL.fensterMinuten, LOGIN_REGEL.fensterMinuten);
  assert.equal(LOGIN_REGEL.maxVersuche, 5, "je Konto bleibt es bei fuenf Fehlversuchen — Raten bleibt aussichtslos");
});

test("Drosseln: die Registrierung zaehlt IP UND Adresse, beide im Zweifel sperrend", () => {
  const route = quelle("app/api/auth/signup/route.ts");
  assert.match(route, /pruefeUndZaehle\("signup",\s*ipAus\(req\),\s*SIGNUP_REGEL,\s*"sperren"\)/);
  assert.match(route, /pruefeUndZaehle\("signup-adresse",\s*email\.trim\(\)\.toLowerCase\(\),\s*SIGNUP_ADRESSE_REGEL,\s*"sperren"\)/);
  // Gesperrt, wenn EINER der beiden Zaehler nein sagt.
  assert.match(route, /const drossel = !proIp\.erlaubt \? proIp : proAdresse;/);
  const login = quelle("app/api/auth/login/route.ts");
  assert.match(login, /pruefeUndZaehle\("login-ip",\s*ip,\s*LOGIN_IP_REGEL,\s*"sperren"\)/);
});

test("Garmin verbinden: hoechstens drei Anlaeufe je 30 Minuten und Konto — gezaehlt VOR dem Login, zurueckgesetzt erst nach dem Erfolg", () => {
  assert.ok(GARMIN_LOGIN_REGEL.maxVersuche <= 3, "Garmins Anti-Bot sperrte das Konto nach zwei Fehlversuchen");
  assert.ok(GARMIN_LOGIN_REGEL.fensterMinuten >= 30);
  const src = quelle("lib/actions.ts");
  const start = src.indexOf("export async function connectGarminAction");
  const ende = src.indexOf("export async function confirmGarminMfaAction");
  const fn = src.slice(start, ende);
  const zaehlen = fn.indexOf('pruefeUndZaehle("garmin-login", user.sub, GARMIN_LOGIN_REGEL)');
  const login = fn.indexOf("connectGarminForUser(");
  const fehlschlag = fn.indexOf("if (!result.ok)");
  const zurueck = fn.indexOf('limitZuruecksetzen("garmin-login", user.sub)');
  assert.ok(zaehlen > 0, "der Garmin-Login wird nicht gezaehlt");
  assert.ok(zaehlen < login, "gezaehlt werden muss VOR dem Login bei Garmin");
  assert.ok(fehlschlag > login && zurueck > fehlschlag, "zurueckgesetzt werden darf erst nach dem Erfolg");
});

const { anmeldeFehler, istSupabaseDrossel, DROSSEL_TEXT, AUSFALL_TEXT, FALSCH_TEXT } = await import("../lib/anmeldeFehler.ts");

test("Supabase: eine Drosselung oder ein Ausfall ist NICHT 'Passwort falsch'", () => {
  assert.equal(anmeldeFehler({ status: 429, code: "over_request_rate_limit" }).fehler, DROSSEL_TEXT);
  assert.equal(anmeldeFehler({ status: 429 }).fehler, DROSSEL_TEXT, "429 ohne Code");
  assert.equal(anmeldeFehler({ code: "over_request_rate_limit" }).fehler, DROSSEL_TEXT, "Code ohne Status");
  assert.equal(anmeldeFehler({ status: 500 }).fehler, AUSFALL_TEXT);
  assert.equal(anmeldeFehler({ status: 503, code: "unexpected_failure" }).fehler, AUSFALL_TEXT);
  // Alles andere bleibt EINE Meldung — ob eine Adresse ein Konto hat, verraet sie nicht.
  assert.equal(anmeldeFehler({ status: 400, code: "invalid_credentials" }).fehler, FALSCH_TEXT);
  assert.equal(anmeldeFehler({ status: 400, code: "user_not_found" }).fehler, FALSCH_TEXT);
  assert.equal(anmeldeFehler({}).fehler, FALSCH_TEXT);
  const unbestaetigt = anmeldeFehler({ status: 400, code: "email_not_confirmed" });
  assert.equal(unbestaetigt.unbestaetigt, true);
  assert.notEqual(unbestaetigt.fehler, FALSCH_TEXT);
  assert.equal(istSupabaseDrossel({ status: 400, code: "invalid_credentials" }), false);
});

test("Supabase: meldeAn und die Bestaetigung nehmen dieselbe Zuordnung", () => {
  const konto = quelle("lib/supabase/konto.ts");
  const meldeAn = konto.slice(konto.indexOf("export async function meldeAn"), konto.indexOf("export async function", konto.indexOf("export async function meldeAn") + 10));
  assert.match(meldeAn, /return anmeldeFehler\(error\)/, "meldeAn muss die gemeinsame Zuordnung nehmen");
  assert.doesNotMatch(meldeAn, /"E-Mail oder Passwort ist falsch\."/, "ein eigener Text in meldeAn waere eine zweite Zuordnung");
  const route = quelle("app/api/auth/bestaetigen/route.ts");
  assert.match(route, /istSupabaseDrossel\(error\)[\s\S]{0,200}fehler=gedrosselt/, "gedrosselte Bestaetigung muss 'gedrosselt' melden");
});

const { loginFehlerText } = await import("../lib/loginFehler.ts");

test("Bestaetigung: gedrosselt hat einen eigenen Text, und ein alter Link raet zuerst zum Anmelden", () => {
  // Der Link ist bei einer Drosselung NICHT verbraucht — "nochmal antippen" stimmt.
  assert.match(loginFehlerText("gedrosselt") ?? "", /zwei Minuten/);
  // Oft hat ein Virenscanner des Mailanbieters den Link schon geoeffnet: die
  // Adresse ist bestaetigt, "nochmal registrieren" schickte im Kreis.
  assert.match(loginFehlerText("bestaetigung") ?? "", /zuerst, dich einfach anzumelden/);
});

const { istStravaVoll, stravaKapazitaet, STRAVA_VOLL_TEXT } = await import("../lib/stravaKapazitaet.ts");
const { exchangeStravaCode, deauthorizeStrava, StravaTokenFehler } = await import("../lib/strava.ts");

test("Strava: nur 403 beim Token-Tausch heisst 'voll' — 400 (Code verbraucht), 401 (App-Schluessel), 429 und 5xx nicht", () => {
  assert.equal(istStravaVoll(403), true);
  for (const s of [400, 401, 404, 429, 500, 503]) assert.equal(istStravaVoll(s), false, String(s));
});

test("Strava: die Kapazitaet kommt aus STRAVA_KAPAZITAET, sonst zehn; 0 oder Unsinn heisst 'keine Grenze bekannt'", () => {
  const vorher = process.env.STRAVA_KAPAZITAET;
  try {
    delete process.env.STRAVA_KAPAZITAET;
    assert.equal(stravaKapazitaet(), 10);
    process.env.STRAVA_KAPAZITAET = "25";
    assert.equal(stravaKapazitaet(), 25);
    process.env.STRAVA_KAPAZITAET = "0";
    assert.equal(stravaKapazitaet(), null);
    process.env.STRAVA_KAPAZITAET = "viele";
    assert.equal(stravaKapazitaet(), null);
  } finally {
    if (vorher === undefined) delete process.env.STRAVA_KAPAZITAET;
    else process.env.STRAVA_KAPAZITAET = vorher;
  }
});

/** fetch fuer die Dauer eines Tests ersetzen; gibt die Aufrufe zurueck. */
async function mitFetch(antwort, fn) {
  const echt = globalThis.fetch;
  const aufrufe = [];
  globalThis.fetch = async (url, init = {}) => {
    aufrufe.push({ url: String(url), init });
    return antwort(String(url), init);
  };
  try {
    await fn(aufrufe);
  } finally {
    globalThis.fetch = echt;
  }
}

test("Strava: der Token-Tausch behaelt Status und Rumpf, statt nur 'fehlgeschlagen' zu werfen", async () => {
  await mitFetch(
    () => new Response(JSON.stringify({ message: "Limit of connected athletes exceeded" }), { status: 403 }),
    async () => {
      const fehler = await exchangeStravaCode("code-1").then(
        () => null,
        (e) => e,
      );
      assert.ok(fehler instanceof StravaTokenFehler, "kein StravaTokenFehler");
      assert.equal(fehler.status, 403);
      assert.match(fehler.rumpf, /Limit of connected athletes exceeded/);
      assert.equal(istStravaVoll(fehler.status), true);
    },
  );
});

test("Strava: Freigabe zurueckziehen schickt das Token an /oauth/deauthorize — und wirft nie", async () => {
  await mitFetch(
    () => new Response("{}", { status: 200 }),
    async (aufrufe) => {
      await deauthorizeStrava("tok-123");
      assert.equal(aufrufe.length, 1);
      assert.equal(aufrufe[0].url, "https://www.strava.com/oauth/deauthorize");
      assert.equal(aufrufe[0].init.method, "POST");
      assert.equal(new URLSearchParams(aufrufe[0].init.body).get("access_token"), "tok-123");
    },
  );
  // Strava sagt nein (Token schon widerrufen) oder das Netz faellt aus: das
  // Trennen bzw. Loeschen darf daran nie haengen bleiben.
  await mitFetch(
    () => new Response("unauthorized", { status: 401 }),
    async () => {
      await deauthorizeStrava("tok-123");
    },
  );
  await mitFetch(
    () => {
      throw new TypeError("fetch failed");
    },
    async () => {
      await deauthorizeStrava("tok-123");
    },
  );
});

test("Strava: Rueckweg und Start sagen 'voll' mit Ausweg; Trennen und Loeschen ziehen die Freigabe zurueck, ohne daran zu haengen", () => {
  assert.match(STRAVA_VOLL_TEXT, /Garmin|Apple Health/, "der Text muss einen Ausweg nennen");
  const callback = quelle("app/api/connections/strava/callback/route.ts");
  assert.match(callback, /err instanceof StravaTokenFehler && istStravaVoll\(err\.status\)\) return oauthFehler\(STRAVA_VOLL_TEXT\)/);
  const start = quelle("app/api/connections/strava/authorize/route.ts");
  assert.match(start, /stravaVollFuer\(/, "der Start muss fragen, ob DIESER Athlet keinen Platz mehr bekommt");
  const trennen = quelle("lib/verbindungTrennen.ts");
  const block = trennen.slice(trennen.indexOf('if (provider === "strava")'), trennen.indexOf('if (provider === "strava")') + 600);
  assert.match(block, /deauthorizeStrava\(await frischesToken\(userId, "strava"\)\)/);
  assert.match(block, /catch \(err\)/, "ein Fehler beim Zurueckziehen darf das Trennen nicht abbrechen");
  const konto = quelle("lib/supabase/konto.ts");
  const loeschen = konto.slice(konto.indexOf("export async function loescheKontoUeberall"));
  const zurueck = loeschen.indexOf("deauthorizeStrava(");
  assert.ok(zurueck > 0, "Konto loeschen zieht die Strava-Freigabe nicht zurueck");
  assert.match(loeschen.slice(0, zurueck + 400), /catch \(err\)/, "ein Fehler dort darf das Loeschen nie aufhalten");
});

test("Planlauf: das Zeitbudget traegt viele Konten und laesst dem letzten samt Neuaufbau Luft bis maxDuration", () => {
  const src = quelle("app/api/cron/plan-review/route.ts");
  const max = Number(src.match(/export const maxDuration = (\d+);/)?.[1]);
  // LAUF_BUDGET_MS seit dem 12.11.2026 (vorher ROLL_BUDGET_MS, als der Lauf noch rollte).
  const budget = Number(src.match(/const LAUF_BUDGET_MS = ([\d_]+);/)?.[1].replaceAll("_", ""));
  const neuaufbauten = Number(src.match(/const MAX_REGENERATIONS_PER_RUN = (\d+);/)?.[1]);
  assert.ok(max >= 800, `maxDuration ${max}`);
  // Gemessen 31.10.: ~2 s Vorpruefung je Konto. 45 s trugen rund 20 Konten — neue
  // stehen hinten und waeren nie drangekommen.
  assert.ok(budget >= 300_000, `Zeitbudget ${budget} ms traegt keine hundert Konten`);
  // Reserve fuer den letzten Athleten: ein Neuaufbau mit zweitem Versuch (p90 61 s,
  // Schreibreserve 90 s).
  assert.ok(max * 1000 - budget >= 300_000, `nur ${(max * 1000 - budget) / 1000} s Reserve bis maxDuration`);
  assert.ok(neuaufbauten >= 1 && neuaufbauten <= 3, `${neuaufbauten} Neuaufbauten je Lauf`);
});

test("Logs: der Probezeit-Versand schreibt keine E-Mail-Adresse ins Log", () => {
  const src = quelle("lib/probezeitMail.ts");
  const logs = src.split("\n").filter((z) => /console\.(log|warn|error|info)\(/.test(z));
  assert.ok(logs.length >= 3, "keine Logzeilen gefunden — prueft dieser Test noch etwas?");
  for (const z of logs) assert.doesNotMatch(z, /\.email\b|\bemail\b|\ban\b\s*\$\{k\.email/, `Adresse im Log: ${z.trim()}`);
});
