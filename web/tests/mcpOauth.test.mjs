// Der MCP: OAuth-Regeln (lib/mcp/oauth.ts) Fall fuer Fall, dann der ganze Weg
// gegen die lokale Datenbank — registrieren, zustimmen, Token holen, Werkzeuge
// rufen, erneuern, widerrufen. Geprueft wird der Code, der in Produktion
// antwortet: die Funktionen hinter den Routen, mit echten Request-Objekten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, randomBytes, randomUUID } from "node:crypto";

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
process.env.APP_URL = "https://app.sniixx.com";
delete process.env.COACH_PROBEZEIT_AKTIV;

const o = await import("../lib/mcp/oauth.ts");
const { registrierungsAntwort, tokenAntwort, widerrufsAntwort, schutzMetadatenAntwort, serverMetadatenAntwort } = await import("../lib/mcp/oauthEndpunkte.ts");
const { entscheideZustimmung, vonUnsererSeite } = await import("../lib/mcp/zustimmung.ts");
const { erneuere, pruefeZugangstoken, trenneVerbindung, listeVerbindungen, raeumeMcpAuf } = await import("../lib/mcp/oauthRepo.ts");
const { mcpAntwort, originZulaessig } = await import("../lib/mcp/endpunkt.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, mcpKonten, mcpVerbindungen, mcpClients } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const A = o.mcpAdressen("https://app.sniixx.com");
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

// ── Reine Regeln ─────────────────────────────────────────────────────────────

test("PKCE S256: das Beispiel aus RFC 7636 stimmt, ein anderer Verifier nicht", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
  assert.equal(o.challengeGueltig(challenge), true);
  assert.equal(o.pkceStimmt(verifier, challenge), true);
  assert.equal(o.pkceStimmt(verifier.slice(0, -1) + "A", challenge), false);
  assert.equal(o.pkceStimmt("zu-kurz", challenge), false);
  assert.equal(o.pkceStimmt(null, challenge), false);
  assert.equal(o.challengeGueltig("plain-wert"), false);
});

test("Rueckwege: https immer, http nur auf Loopback, kein Code-Schema, kein Fragment", () => {
  assert.equal(o.pruefeRueckweg(CLAUDE).ok, true);
  assert.equal(o.pruefeRueckweg("http://localhost:3118/callback").ok, true);
  assert.equal(o.pruefeRueckweg("http://127.0.0.1:9000/cb").ok, true);
  assert.equal(o.pruefeRueckweg("cursor://anysphere.cursor-retrieval/oauth/callback").ok, true);
  assert.equal(o.pruefeRueckweg("http://boese.example/cb").ok, false);
  assert.equal(o.pruefeRueckweg("javascript:alert(1)").ok, false);
  assert.equal(o.pruefeRueckweg("data:text/html,x").ok, false);
  assert.equal(o.pruefeRueckweg("https://claude.ai/cb#frag").ok, false);
  assert.equal(o.pruefeRueckweg("https://user:pw@claude.ai/cb").ok, false);
  assert.equal(o.pruefeRueckweg("").ok, false);
});

test("Rueckweg passt exakt — auf Loopback ohne Port, sonst nie", () => {
  const reg = ["http://localhost:3118/callback", CLAUDE];
  assert.equal(o.rueckwegPasst(reg, CLAUDE), true);
  assert.equal(o.rueckwegPasst(reg, "http://localhost:51234/callback"), true, "Claude Code waehlt den Port je Sitzung");
  assert.equal(o.rueckwegPasst(reg, "http://localhost:51234/anders"), false, "der Pfad muss gleich sein");
  assert.equal(o.rueckwegPasst(reg, "http://127.0.0.1:3118/callback"), false, "anderer Host");
  assert.equal(o.rueckwegPasst(reg, "https://claude.ai/api/mcp/auth_callback?x=1"), false);
  assert.equal(o.rueckwegPasst(["https://a.example/cb"], "https://a.example:8443/cb"), false, "ausserhalb von Loopback zaehlt der Port");
});

test("Rechte: unbekannte uebergangen, Schreiben bringt Lesen mit, leer heisst beides", () => {
  assert.deepEqual(o.leseScope(null), ["mcp:read", "mcp:write"]);
  assert.deepEqual(o.leseScope("openid profile offline_access"), ["mcp:read", "mcp:write"]);
  assert.deepEqual(o.leseScope("mcp:read"), ["mcp:read"]);
  assert.deepEqual(o.leseScope("mcp:write"), ["mcp:read", "mcp:write"]);
});

test("Registrierung: ohne Methode client_secret_basic (RFC 7591), none bleibt none, schlechte Rueckwege fallen", () => {
  const ohne = o.pruefeRegistrierung({ redirect_uris: [CLAUDE] });
  assert.equal(ohne.ok && ohne.antrag.authMethode, "client_secret_basic");
  const claude = o.pruefeRegistrierung({ redirect_uris: [CLAUDE, CLAUDE], token_endpoint_auth_method: "none", client_name: "Claude\u0000‮" });
  assert.ok(claude.ok);
  assert.deepEqual(claude.antrag.redirectUris, [CLAUDE], "doppelte Rueckwege einmal");
  assert.equal(claude.antrag.name, "Claude", "Steuerzeichen raus");
  assert.equal(o.pruefeRegistrierung({ redirect_uris: ["http://boese.example/cb"] }).fehler, "invalid_redirect_uri");
  assert.equal(o.pruefeRegistrierung({}).fehler, "invalid_redirect_uri");
  assert.equal(o.pruefeRegistrierung({ redirect_uris: [CLAUDE], token_endpoint_auth_method: "private_key_jwt" }).fehler, "invalid_client_metadata");
  assert.equal(o.pruefeRegistrierung({ redirect_uris: [CLAUDE], grant_types: ["client_credentials"] }).fehler, "invalid_client_metadata");
});

test("Autorisierung: fremder Client und fremder Rueckweg nie umleiten, sonst zurueck zur App", () => {
  const client = { redirectUris: [CLAUDE] };
  const gut = { response_type: "code", client_id: "x", redirect_uri: CLAUDE, code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", state: "s1", resource: A.ressource };
  assert.equal(o.pruefeAutorisierung(gut, null, A.ressource).art, "fehlerseite");
  assert.equal(o.pruefeAutorisierung({ ...gut, redirect_uri: "https://boese.example/cb" }, client, A.ressource).art, "fehlerseite");
  const ohnePkce = o.pruefeAutorisierung({ ...gut, code_challenge: null }, client, A.ressource);
  assert.equal(ohnePkce.art, "zurueck");
  assert.equal(ohnePkce.fehler, "invalid_request");
  assert.equal(o.pruefeAutorisierung({ ...gut, code_challenge_method: "plain" }, client, A.ressource).fehler, "invalid_request");
  assert.equal(o.pruefeAutorisierung({ ...gut, response_type: "token" }, client, A.ressource).fehler, "unsupported_response_type");
  assert.equal(o.pruefeAutorisierung({ ...gut, resource: "https://andere.example/mcp" }, client, A.ressource).fehler, "invalid_target");
  assert.equal(o.pruefeAutorisierung({ ...gut, resource: "HTTPS://APP.SNIIXX.COM/mcp/" }, client, A.ressource).art, "ok", "Gross und Schraegstrich zaehlen nicht");
  const ok = o.pruefeAutorisierung({ ...gut, redirect_uri: null }, client, A.ressource);
  assert.equal(ok.art, "ok", "ein einziger registrierter Rueckweg darf fehlen");
  assert.equal(ok.anfrage.redirectUri, CLAUDE);
});

test("Metadaten: was Claude und die Spezifikation verlangen — und kein halbes CIMD", async () => {
  const s = await schutzMetadatenAntwort().json();
  assert.equal(s.resource, "https://app.sniixx.com/mcp");
  assert.deepEqual(s.authorization_servers, ["https://app.sniixx.com"]);
  const m = await serverMetadatenAntwort().json();
  assert.equal(m.issuer, "https://app.sniixx.com");
  assert.deepEqual(m.code_challenge_methods_supported, ["S256"]);
  assert.ok(m.token_endpoint_auth_methods_supported.includes("none"));
  assert.equal(m.registration_endpoint, "https://app.sniixx.com/api/mcp/oauth/register");
  assert.equal(m.authorization_endpoint, "https://app.sniixx.com/api/mcp/oauth/autorisieren");
  assert.equal("client_id_metadata_document_supported" in m, false, "CIMD erst ankuendigen, wenn es gebaut ist");
  assert.match(o.wwwAuthenticate(A), /^Bearer resource_metadata="https:\/\/app\.sniixx\.com\/\.well-known\/oauth-protected-resource\/mcp", scope="mcp:read mcp:write"$/);
});

test("Origin: Server ohne Kopf ja, https ja, localhost ja, null und http nein", () => {
  assert.equal(originZulaessig(null), true);
  assert.equal(originZulaessig("https://claude.ai"), true);
  assert.equal(originZulaessig("http://localhost:6274"), true);
  assert.equal(originZulaessig("null"), false);
  assert.equal(originZulaessig("http://boese.example"), false);
});

test("Zustimmung: nur ein Formular von unserer Seite zaehlt", () => {
  const mit = (h) => new Request("https://app.sniixx.com/api/mcp/entscheid", { method: "POST", headers: h });
  assert.equal(vonUnsererSeite(mit({ origin: "https://app.sniixx.com" })), true);
  assert.equal(vonUnsererSeite(mit({ origin: "https://boese.example" })), false);
  assert.equal(vonUnsererSeite(mit({ "sec-fetch-site": "same-origin" })), true);
  assert.equal(vonUnsererSeite(mit({ "sec-fetch-site": "cross-site" })), false);
});

// ── Der ganze Weg gegen die Datenbank ────────────────────────────────────────

async function konto() {
  const [u] = await db.insert(users).values({ email: `mcp-${randomUUID()}@example.invalid`, name: "MCP Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", goal: "Halbmarathon unter 1:45", einwilligungAm: new Date() });
  return u.id;
}

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

// Je Lauf eine eigene Adresse aus dem Testnetz 198.18.0.0/15 (RFC 2544): die
// Drossel fuer Registrierungen zaehlt je IP in der Datenbank. Mit einer festen
// Adresse scheiterte nach rund 15 Laeufen in einer Stunde jede Registrierung
// mit 429 (gefunden bei den Gegenproben am 16.11.2026).
const TEST_IP = `198.${18 + (randomBytes(1)[0] % 2)}.${randomBytes(1)[0]}.${1 + (randomBytes(1)[0] % 254)}`;

async function registriere(extra = {}) {
  const r = await registrierungsAntwort(
    new Request(A.registrieren, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": TEST_IP },
      body: JSON.stringify({ redirect_uris: [CLAUDE], token_endpoint_auth_method: "none", client_name: "Claude", ...extra }),
    }),
  );
  assert.equal(r.status, 201);
  return r.json();
}

async function verbinde(userId, { schreiben = true, scope } = {}) {
  const client = await registriere();
  const { verifier, challenge } = pkce();
  const felder = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: CLAUDE, code_challenge: challenge, code_challenge_method: "S256", state: "zustand-123", resource: A.ressource, ...(scope ? { scope } : {}) });
  const e = await entscheideZustimmung({ userId, felder, erlauben: true, schreiben });
  assert.equal(e.art, "umleiten");
  const ziel = new URL(e.ziel);
  assert.equal(ziel.origin + ziel.pathname, CLAUDE);
  assert.equal(ziel.searchParams.get("state"), "zustand-123");
  assert.equal(ziel.searchParams.get("iss"), "https://app.sniixx.com");
  const code = ziel.searchParams.get("code");
  assert.match(code, /^sxc_/);
  const r = await tokenAntwort(
    new Request(A.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: CLAUDE, client_id: client.client_id, code_verifier: verifier, resource: A.ressource }),
    }),
  );
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const t = await r.json();
  return { client, code, verifier, ...t };
}

async function rpc(token, method, params, id = 1) {
  const r = await mcpAntwort(
    new Request(A.ressource, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(id == null ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id, method, params }),
    }),
    { verbundeneApps: async () => new Set(["garmin"]) },
  );
  return r;
}

test("der ganze Weg: registrieren, zustimmen, Token, initialize, Werkzeuge, ohne Strava", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const heute = todayIsoZurich();
  await db.insert(activities).values([
    { userId, date: heute, title: "Lauf Garmin", type: "Lauf", source: "Garmin", distanceKm: 10, durationMin: 50, avgHr: 150, startedAt: `${heute}T07:00:00` },
    { userId, date: heute, title: "Nur auf Strava", type: "Rad", source: "Strava", distanceKm: 40, durationMin: 80, startedAt: `${heute}T17:00:00` },
    // Derselbe Lauf, von Garmin zu Strava hochgeladen: steht ueber Garmin da, zaehlt nicht als "nur Strava".
    { userId, date: heute, title: "Morning Run", type: "Run", source: "Strava", distanceKm: 10.02, durationMin: 50, avgHr: 151, startedAt: `${heute}T07:00:00Z` },
    // Nur Strava, aber vor einem Jahr: ausserhalb der 28 Tage von get_activities.
    { userId, date: shiftIsoDate(heute, -400), title: "Alte Strava-Fahrt", type: "Rad", source: "Strava", distanceKm: 30, durationMin: 60, startedAt: `${shiftIsoDate(heute, -400)}T09:00:00Z` },
  ]);

  const v = await verbinde(userId);
  assert.match(v.access_token, /^sxa_/);
  assert.match(v.refresh_token, /^sxr_/);
  assert.equal(v.token_type, "Bearer");
  assert.equal(v.scope, "mcp:read mcp:write");

  // Ohne Token: 401 mit dem Kopf, der bei Claude die Anmeldung ausloest.
  const ohne = await rpc(null, "initialize", {});
  assert.equal(ohne.status, 401);
  assert.match(ohne.headers.get("www-authenticate"), /resource_metadata="https:\/\/app\.sniixx\.com\/\.well-known\/oauth-protected-resource\/mcp"/);
  const falsch = await rpc("sxa_falsch", "initialize", {});
  assert.equal(falsch.status, 401);
  assert.match(falsch.headers.get("www-authenticate"), /error="invalid_token"/);

  const init = await (await rpc(v.access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).json();
  assert.equal(init.result.protocolVersion, "2025-06-18", "eine bekannte Version wird gespiegelt");
  assert.deepEqual(init.result.capabilities, { tools: { listChanged: false } });
  assert.equal(init.result.serverInfo.name, "sniixx");
  const unbekannt = await (await rpc(v.access_token, "initialize", { protocolVersion: "1999-01-01" })).json();
  assert.equal(unbekannt.result.protocolVersion, "2025-11-25");

  const notiz = await rpc(v.access_token, "notifications/initialized", {}, null);
  assert.equal(notiz.status, 202);
  assert.equal(await notiz.text(), "");

  const liste = await (await rpc(v.access_token, "tools/list", {})).json();
  const namen = liste.result.tools.map((w) => w.name);
  for (const n of ["get_athlete_profile", "get_training_plan", "get_activities", "get_health_metrics", "get_training_load", "edit_planned_workouts", "get_live_garmin_data"]) {
    assert.ok(namen.includes(n), `${n} fehlt`);
  }
  for (const n of ["consult_framework", "update_training_plan", "edit_strava_description", "get_strava_gear", "get_whoop_recovery"]) {
    assert.ok(!namen.includes(n), `${n} darf nicht dabei sein`);
  }
  for (const w of liste.result.tools) {
    assert.equal(typeof w.annotations.title, "string", `${w.name}: title`);
    for (const k of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"]) assert.equal(typeof w.annotations[k], "boolean", `${w.name}: ${k}`);
    const s = JSON.stringify(w);
    assert.doesNotMatch(s, /consult_framework|Referenzdokument|\bR-\d|deinem Kontext/, `${w.name} spricht vom Coach-Inneren`);
  }

  const profil = await (await rpc(v.access_token, "tools/call", { name: "get_athlete_profile", arguments: {} })).json();
  assert.equal(profil.result.isError, false);
  assert.match(profil.result.content[0].text, /Sniixx-Profil[\s\S]*Halbmarathon unter 1:45/);

  const einheiten = await (await rpc(v.access_token, "tools/call", { name: "get_activities", arguments: {} })).json();
  const text = einheiten.result.content[0].text;
  assert.match(text, /Lauf Garmin/);
  assert.doesNotMatch(text, /Nur auf Strava/, "Strava bleibt draussen");
  assert.match(text, /Hinweis: 1 Einheit\(en\) in diesem Zeitraum kommen nur von Strava/, "nur die Fahrt, nicht der hochgeladene Lauf und nicht die alte Fahrt");
  assert.doesNotMatch(text, /Morning Run|Alte Strava-Fahrt/);

  for (const name of ["get_training_plan", "get_health_metrics", "get_training_load", "get_races", "get_nutrition", "get_coach_memory"]) {
    const r = await (await rpc(v.access_token, "tools/call", { name, arguments: {} })).json();
    assert.equal(r.result.isError, false, `${name}: ${JSON.stringify(r)}`);
    assert.ok(r.result.content[0].text.length > 0, `${name} ohne Text`);
  }
  const strava = await (await rpc(v.access_token, "tools/call", { name: "get_strava_gear", arguments: {} })).json();
  assert.equal(strava.error.code, -32602, "ein Strava-Werkzeug gibt es hier nicht");
  const weg = await (await rpc(v.access_token, "resources/list", {})).json();
  assert.equal(weg.error.code, -32601);

  const [vb] = await listeVerbindungen(userId);
  assert.equal(vb.clientName, "Claude");
  assert.ok(vb.aufrufe >= 8, "jeder Werkzeug-Aufruf zaehlt");
  const [k] = await db.select().from(mcpKonten).where(eq(mcpKonten.userId, userId));
  assert.ok(k?.probeAb, "die Probezeit beginnt mit der ersten Zustimmung");
});

test("ein Code gilt einmal — beim zweiten Mal faellt die Verbindung, die er erzeugt hat", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const v = await verbinde(userId);
  const nochmal = await tokenAntwort(
    new Request(A.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: v.code, redirect_uri: CLAUDE, client_id: v.client.client_id, code_verifier: v.verifier }),
    }),
  );
  assert.equal(nochmal.status, 400);
  assert.equal((await nochmal.json()).error, "invalid_grant");
  assert.equal(await pruefeZugangstoken(v.access_token, A.ressource), null, "die Tokens des ersten Tauschs gelten nicht mehr");
});

test("falscher Verifier, fremde App, falscher Rueckweg: invalid_grant", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const client = await registriere();
  const fremd = await registriere();
  const { challenge } = pkce();
  const holeCode = async () => {
    const e = await entscheideZustimmung({ userId, felder: new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: CLAUDE, code_challenge: challenge, code_challenge_method: "S256" }), erlauben: true, schreiben: true });
    return new URL(e.ziel).searchParams.get("code");
  };
  const tausche = (felder) => tokenAntwort(new Request(A.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", ...felder }) }));
  assert.equal((await (await tausche({ code: await holeCode(), client_id: client.client_id, code_verifier: pkce().verifier })).json()).error, "invalid_grant");
  assert.equal((await (await tausche({ code: await holeCode(), client_id: fremd.client_id, code_verifier: pkce().verifier })).json()).error, "invalid_grant");
  assert.equal((await (await tausche({ code: await holeCode(), client_id: client.client_id, redirect_uri: "https://claude.ai/anders", code_verifier: pkce().verifier })).json()).error, "invalid_grant");
  const unbekannt = await tausche({ code: "sxc_x", client_id: "sxk_gibtsnicht" });
  assert.equal(unbekannt.status, 401);
  assert.equal((await unbekannt.json()).error, "invalid_client");
});

test("Ablehnen schickt access_denied zurueck, ohne Code", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const client = await registriere();
  const e = await entscheideZustimmung({ userId, felder: new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: CLAUDE, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "z" }), erlauben: false, schreiben: true });
  const ziel = new URL(e.ziel);
  assert.equal(ziel.searchParams.get("error"), "access_denied");
  assert.equal(ziel.searchParams.get("code"), null);
  assert.equal(ziel.searchParams.get("state"), "z");
});

test("Erneuerung: neues Paar, das alte gilt nicht mehr; Wettlauf schont die Verbindung, Diebstahl nicht", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const v = await verbinde(userId);
  const r = await tokenAntwort(new Request(A.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: v.refresh_token, client_id: v.client.client_id }) }));
  assert.equal(r.status, 200);
  const neu = await r.json();
  assert.notEqual(neu.refresh_token, v.refresh_token);
  assert.ok(await pruefeZugangstoken(neu.access_token, A.ressource));
  // Dasselbe alte Token gleich danach: ein Wettlauf. Abgelehnt, Verbindung bleibt.
  const gleich = await erneuere({ refreshToken: v.refresh_token, clientId: v.client.client_id, scope: null, resource: null });
  assert.equal(gleich.ok, false);
  assert.ok(await pruefeZugangstoken(neu.access_token, A.ressource), "ein Wettlauf kappt die Verbindung nicht");
  // Zehn Minuten spaeter: ein gestohlenes Token. Die ganze Verbindung faellt.
  const spaeter = await erneuere({ refreshToken: v.refresh_token, clientId: v.client.client_id, scope: null, resource: null }, new Date(Date.now() + 10 * 60_000));
  assert.equal(spaeter.ok, false);
  assert.equal(await pruefeZugangstoken(neu.access_token, A.ressource), null);
  const [vb] = await db.select().from(mcpVerbindungen).where(eq(mcpVerbindungen.userId, userId));
  assert.equal(vb.widerrufGrund, "wiederverwendung");
});

test("nur Lesen: Schreibwerkzeuge fehlen in der Liste und antworten mit 403 insufficient_scope", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const v = await verbinde(userId, { schreiben: false });
  assert.equal(v.scope, "mcp:read");
  const liste = await (await rpc(v.access_token, "tools/list", {})).json();
  assert.ok(!liste.result.tools.some((w) => w.name === "edit_planned_workouts"));
  const r = await rpc(v.access_token, "tools/call", { name: "edit_planned_workouts", arguments: { operations: [] } });
  assert.equal(r.status, 403);
  const kopf = r.headers.get("www-authenticate");
  assert.match(kopf, /error="insufficient_scope"/);
  assert.match(kopf, /scope="mcp:read mcp:write"/, "die Rechte, die es braucht — samt den schon erteilten");
  assert.match(kopf, /resource_metadata="/);
});

test("ein Token gilt nur fuer die Adresse, fuer die es ausgestellt wurde (RFC 8707)", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const v = await verbinde(userId);
  assert.equal((await rpc(v.access_token, "ping", {})).status, 200);
  const fremd = await mcpAntwort(
    new Request("https://anders.example/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${v.access_token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    }),
    { basis: "https://anders.example", verbundeneApps: async () => new Set() },
  );
  assert.equal(fremd.status, 401, "ein Token fuer app.sniixx.com/mcp gilt nicht an einer anderen Adresse");
  assert.match(fremd.headers.get("www-authenticate") ?? "", /invalid_token/);
});

test("Widerruf und Trennen: danach 401", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const v1 = await verbinde(userId);
  const w = await widerrufsAntwort(new Request(A.widerrufen, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: v1.refresh_token, client_id: v1.client.client_id }) }));
  assert.equal(w.status, 200);
  assert.equal((await rpc(v1.access_token, "ping", {})).status, 401);
  const v2 = await verbinde(userId);
  const [aktiv] = await listeVerbindungen(userId);
  assert.equal(await trenneVerbindung(randomUUID(), aktiv.id), false, "nur die eigene");
  assert.equal(await trenneVerbindung(userId, aktiv.id), true);
  assert.equal((await rpc(v2.access_token, "ping", {})).status, 401);
  assert.equal((await listeVerbindungen(userId)).length, 0);
});

test("Zugang: abgelaufene MCP-Probezeit sperrt die Werkzeuge, die Verbindung bleibt", async (t) => {
  const userId = await konto();
  t.after(async () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    await db.delete(users).where(eq(users.id, userId));
  });
  const v = await verbinde(userId);
  await db.update(mcpKonten).set({ probeAb: new Date(Date.now() - 10 * 86_400_000) }).where(eq(mcpKonten.userId, userId));
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  const r = await (await rpc(v.access_token, "tools/call", { name: "get_athlete_profile", arguments: {} })).json();
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /Probezeit für Sniixx in KI-Apps endete am .* 9 CHF im Monat oder 69 CHF im Jahr.*app\.sniixx\.com\/ki/s);
  assert.equal((await rpc(v.access_token, "ping", {})).status, 200, "die Verbindung selbst bleibt");
  // Mit einem laufenden MCP-Abo geht es ohne neue Anmeldung weiter.
  await db.update(mcpKonten).set({ aboStatus: "active", aboBis: new Date(Date.now() + 20 * 86_400_000), aboPlan: "monat" }).where(eq(mcpKonten.userId, userId));
  const wieder = await (await rpc(v.access_token, "tools/call", { name: "get_athlete_profile", arguments: {} })).json();
  assert.equal(wieder.result.isError, false);
});

test("Aufraeumen nimmt unbenutzte Apps nach einer Woche weg, verbundene bleiben", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const leer = await registriere();
  const v = await verbinde(userId);
  await db.update(mcpClients).set({ createdAt: new Date(Date.now() - 8 * 86_400_000) }).where(eq(mcpClients.clientId, leer.client_id));
  await db.update(mcpClients).set({ createdAt: new Date(Date.now() - 8 * 86_400_000) }).where(eq(mcpClients.clientId, v.client.client_id));
  const r = await raeumeMcpAuf();
  assert.ok(r.clients >= 1);
  assert.equal((await db.select().from(mcpClients).where(eq(mcpClients.clientId, leer.client_id))).length, 0);
  assert.equal((await db.select().from(mcpClients).where(eq(mcpClients.clientId, v.client.client_id))).length, 1);
});

test("schreiben ueber den MCP: Claude setzt einen Tag, get_training_plan zeigt ihn", async (t) => {
  const userId = await konto();
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const v = await verbinde(userId);
  const morgen = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const r = await (
    await rpc(v.access_token, "tools/call", {
      name: "edit_planned_workouts",
      arguments: {
        operations: [{ action: "set", date: morgen, title: "Lockerer Dauerlauf MCP", detail: "45 Min locker im Grundlagenbereich.", durationMin: 45, sessionTyp: "z1z2", watchEligible: true, watchSport: "running" }],
      },
    })
  ).json();
  assert.equal(r.result.isError, false, JSON.stringify(r));
  assert.doesNotMatch(r.result.content[0].text, /^Nichts geändert/);
  const plan = await (await rpc(v.access_token, "tools/call", { name: "get_training_plan", arguments: { von: morgen, bis: morgen } })).json();
  assert.match(plan.result.content[0].text, /Lockerer Dauerlauf MCP/);
});

// ── Die Autorisierungs-Route (lib/mcp/autorisieren.ts) ───────────────────────

const { autorisierungsAntwort } = await import("../lib/mcp/autorisieren.ts");
const { istOeffentlich, istOeffentlicheSeite } = await import("../lib/oeffentlichePfade.ts");

test("Autorisierung: ohne Sitzung zur Anmeldung, ohne Einwilligung zur Einwilligung, sonst zur Zustimmung — immer mit Cookie", async () => {
  const client = await registriere();
  const q = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: CLAUDE, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "z", resource: A.ressource });
  const frage = (sitzung, eingewilligt) =>
    autorisierungsAntwort(new Request(`${A.autorisieren}?${q}`), { basis: "https://app.sniixx.com", sitzung: async () => sitzung, eingewilligt: async () => eingewilligt, sicher: true });
  const ohne = await frage(null, true);
  assert.equal(ohne.status, 303);
  assert.equal(ohne.headers.get("location"), "https://app.sniixx.com/login");
  assert.match(ohne.headers.get("set-cookie"), /^sx_mcp_auftrag=.+; Path=\/; Max-Age=1800; HttpOnly; SameSite=Lax; Secure$/);
  const ungefragt = await frage({ sub: "u" }, false);
  assert.equal(ungefragt.headers.get("location"), "https://app.sniixx.com/einwilligung?weiter=%2Fapi%2Fmcp%2Fweiter");
  const bereit = await frage({ sub: "u" }, true);
  assert.match(bereit.headers.get("location"), /^https:\/\/app\.sniixx\.com\/ki\/verbinden\?response_type=code&client_id=/);
  assert.ok(bereit.headers.get("set-cookie"), "auch mit Sitzung: der zweite Faktor fuehrt sonst ins Leere");
});

test("Autorisierung: fehlerhafte Anfrage zurueck zur App, fremder Rueckweg nie", async () => {
  const client = await registriere();
  const d = { basis: "https://app.sniixx.com", sitzung: async () => null, eingewilligt: async () => true, sicher: false };
  const ohnePkce = await autorisierungsAntwort(new Request(`${A.autorisieren}?${new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: CLAUDE, state: "s" })}`), d);
  assert.equal(ohnePkce.status, 302);
  const ziel = new URL(ohnePkce.headers.get("location"));
  assert.equal(ziel.origin + ziel.pathname, CLAUDE);
  assert.equal(ziel.searchParams.get("error"), "invalid_request");
  assert.equal(ziel.searchParams.get("state"), "s");
  const fremd = await autorisierungsAntwort(
    new Request(`${A.autorisieren}?${new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: "https://boese.example/cb", code_challenge: pkce().challenge, code_challenge_method: "S256" })}`),
    d,
  );
  assert.match(fremd.headers.get("location"), /^https:\/\/app\.sniixx\.com\/ki\/verbinden\?/, "die Seite sagt, was nicht stimmt");
  assert.doesNotMatch(fremd.headers.get("location"), /^https:\/\/boese/);
});

test("oeffentlich: der MCP und seine Metadaten ohne Sitzung, aber nicht als Seite; Entscheid, Weiter und /ki geschuetzt", () => {
  for (const p of ["/mcp", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server", "/api/mcp/oauth/token", "/api/mcp/oauth/register", "/api/mcp/oauth/revoke", "/api/mcp/oauth/autorisieren", "/ki/verbinden"]) {
    assert.equal(istOeffentlich(p), true, `${p} muss ohne Sitzung erreichbar sein`);
  }
  for (const p of ["/mcp", "/.well-known/oauth-authorization-server"]) {
    assert.equal(istOeffentlicheSeite(p), false, `${p} ist keine Seite — keine Supabase-Abfrage je Aufruf`);
  }
  assert.equal(istOeffentlicheSeite("/ki/verbinden"), true, "die Zustimmung braucht die aufgefrischte Sitzung");
  for (const p of ["/api/mcp/entscheid", "/api/mcp/weiter", "/ki", "/ki/anderes", "/mcpx", "/mcp/verbinden"]) {
    assert.equal(istOeffentlich(p), false, `${p} muss hinter der Anmeldung bleiben`);
  }
});
