// Der Name des Sitzungs-Cookies darf NICHT an der Domain haengen.
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// supabase-js bildet ihn sonst aus dem ersten Segment des Hostnamens
// (SupabaseClient.ts: `sb-${baseUrl.hostname.split('.')[0]}-auth-token`).
// Mit einer Vanity-Subdomain oder einer eigenen Domain heisst das Cookie
// damit anders — und jeder Athlet ist beim Deploy abgemeldet. Gefunden am
// 09.09.2026, bevor die Umstellung gemacht wurde.
//
// ── UND DIE FALLE, IN DIE DIESER TEST SELBST GETAPPT IST ───────────────────
// Bis zum 20.09.2026 prueste er den Wert gegen die Adresse aus .env.local und
// nannte sie im Kommentar "die Adresse, die heute in Produktion steht". Das
// stimmte nicht: lokal laeuft die Projekt-Adresse, in Vercel die
// Vanity-Domain. Der Test war also gruen fuer einen Wert, der beim Deploy
// genau den Schaden angerichtet haette, den die Konstante verhindern soll.
//
// Deshalb steht unten die Adresse aus PRODUKTION, und daneben, woran sie
// gemessen wurde — an der laufenden Anwendung, nicht an einer Env-Datei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// Gemessen am 20.09.2026: GET https://sniixx.com/api/auth/google antwortet mit
//   Location:   https://sniixx-auth.supabase.co/auth/v1/authorize?...
//   Set-Cookie: sb-sniixx-auth-auth-token-code-verifier=...
// Die zweite Zeile ist der Praefix, den supabase-js dort tatsaechlich setzt.
const PRODUKTION = "https://sniixx-auth.supabase.co";

test("der Schluessel ist genau der, den PRODUKTION heute ableitet", async () => {
  const { SITZUNGS_SCHLUESSEL, AUTH_EINSTELLUNGEN } = await import("../lib/supabase/cookies.ts");
  const abgeleitet = `sb-${new URL(PRODUKTION).hostname.split(".")[0]}-auth-token`;
  assert.equal(
    SITZUNGS_SCHLUESSEL,
    abgeleitet,
    "der feste Name weicht von dem ab, den Produktion heute benutzt — dieser Deploy meldet jeden Athleten ab",
  );
  assert.equal(AUTH_EINSTELLUNGEN.storageKey, SITZUNGS_SCHLUESSEL, "die Auth-Einstellungen tragen den Namen nicht");
});

test("er bleibt derselbe, egal welche Adresse das Projekt bekommt", async () => {
  const { SITZUNGS_SCHLUESSEL } = await import("../lib/supabase/cookies.ts");
  // Das ist der ganze Zweck. Die erste Adresse ist die lokale: genau sie stand
  // bis zum 20.09.2026 faelschlich in der Konstante — sie muss abweichen,
  // sonst misst dieser Test nichts.
  for (const url of [
    "https://poabzozwbovukuqpberh.supabase.co",
    "https://sniixx.supabase.co",
    "https://auth.sniixx.com",
    "http://127.0.0.1:54321",
  ]) {
    const abgeleitet = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
    assert.notEqual(abgeleitet, SITZUNGS_SCHLUESSEL, `${url} ergaebe zufaellig denselben Namen — der Test misst dann nichts`);
  }
});

test("beide Client-Erzeuger benutzen dieselben Einstellungen", () => {
  // Der teure Fehler waere, dass einer den Namen setzt und der andere nicht:
  // dann schreibt der eine ein Cookie, das der andere nicht liest, und
  // Athleten fliegen bei jedem Seitenwechsel heraus.
  for (const datei of ["../lib/supabase/server.ts", "../proxy.ts"]) {
    const t = lies(datei);
    assert.match(t, /cookieOptions:\s*COOKIE_EINSTELLUNGEN/, `${datei} setzt die gemeinsamen Cookie-Einstellungen nicht`);
    // Und den NAMEN — genau das, was der Kommentar oben verspricht. Bis zum
    // 20.09.2026 prueste diese Schleife nur cookieOptions, die es lange vor
    // dieser Arbeit schon gab: der Waechter blieb gruen, als AUTH_EINSTELLUNGEN
    // versuchsweise aus proxy.ts entfernt wurde.
    assert.match(t, /auth:\s*AUTH_EINSTELLUNGEN/, `${datei} setzt den festen Cookie-Namen nicht`);
  }

  // Die Frist auf den Auth-Aufrufen darf dabei nicht verlorengehen: eine
  // frueher liegengebliebene Fassung dieser Arbeit hatte `global: { fetch }`
  // durch `auth:` ERSETZT statt beides zu setzen — ein haengender
  // Supabase-Endpunkt haette danach wieder jede Anfrage festgehalten.
  for (const datei of ["../lib/supabase/server.ts", "../proxy.ts"]) {
    assert.match(lies(datei), /global:\s*\{\s*fetch:\s*fetchMitFrist\(\)\s*\}/, `${datei} hat die Auth-Frist verloren`);
  }
});

test("kein Skript baut den Namen daneben selbst zusammen", () => {
  // scripts/phase6.mjs baute das Sitzungs-Cookie aus der Env-Adresse — nach
  // der Umstellung waere das ein Name, den die Anwendung gar nicht mehr
  // liest, und der Nachweis liefe stillschweigend in lauter 401.
  const t = lies("../scripts/phase6.mjs");
  assert.match(t, /SITZUNGS_SCHLUESSEL/, "phase6.mjs benutzt die gemeinsame Konstante nicht");
  assert.ok(
    !/`sb-\$\{[^}]*\}-auth-token/.test(t),
    "phase6.mjs leitet den Cookie-Namen wieder selbst aus der Adresse ab",
  );
});
