// Der ganze Bestaetigungs-Fluss, einmal durchgespielt.
//
// Gegen die ECHTE Supabase-Instanz (auth.users) und die LOKALE Datenbank —
// nur der Mailversand ist abgefangen, damit keine Mail rausgeht. Genau das
// ist der Punkt: die Kette Registrierung -> Token -> Link -> verifyOtp ->
// Sitzung laesst sich nicht aus Einzelteilen erschliessen, sie muss einmal
// laufen.
//
// Legt ein Wegwerf-Konto an und raeumt es in jedem Fall wieder ab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(/\r?\n/)) {
  const t = zeile.trim();
  if (!t || t.startsWith("#")) continue;
  const i = t.indexOf("=");
  if (i < 0) continue;
  const name = t.slice(0, i);
  if (!process.env[name]) process.env[name] = t.slice(i + 1).replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
const supabaseDa = Boolean(process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);

// Der Versand wird abgefangen; alles andere geht ans echte Netz.
process.env.RESEND_API_KEY = "re_test_e2e";
process.env.MAIL_ABSENDER = "Sniixx Test <test@sniixx.example>";
process.env.APP_URL = "http://localhost:3000";
// Damit die Registrierung ohne Einladungscode durchgeht.
process.env.COACH_INVITE_REQUIRED = "0";
// DIESER TEST IST DIE AUSNAHME, gegen die lib/supabase/gespalten.ts sonst
// sperrt: lokale Datenbank (oben erzwungen) plus das gehostete
// Supabase-Projekt. Genau diese Kombination legt echte Logins an — hier ist
// das gewollt und der Test raeumt sie am Ende wieder ab. Ueberall sonst ist es
// die Falle, die am 08.09.2026 gefunden wurde.
process.env.SUPABASE_ZUGANG_GESPALTEN_OK = "1";

const echtesFetch = globalThis.fetch;
/** Was "verschickt" wurde. */
const postfach = [];
globalThis.fetch = async (url, opt) => {
  if (String(url).startsWith("https://api.resend.com/")) {
    postfach.push(JSON.parse(opt.body));
    return new Response(JSON.stringify({ id: "test-mail-id" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return echtesFetch(url, opt);
};

// ── WAS DIESER TEST NICHT BEWEIST, UND WARUM ──────────────────────────────
// Der Test-Runner stubt `next/headers` mit einer Funktion, die wirft ("cookies()
// gibt es im Test nicht"). Die Bestaetigungs-Route laesst sich deshalb nicht
// als Ganzes aufrufen — ihr `supabaseServer()` scheitert an dieser Stelle,
// nicht am Token.
//
// Nachgebaut wird deshalb GENAU der Kern der Route: derselbe
// `createServerClient` mit denselben Cookie-Einstellungen, nur mit einem
// Test-Speicher statt des Request-Stores. Damit ist belegt, dass der Token aus
// der Mail eine Sitzung erzeugt und die Adresse bestaetigt.
// NICHT belegt ist, dass Next die gesetzten Cookies an die Antwort haengt —
// das ist Framework-Verhalten und haengt an keiner Zeile dieses Projekts.
const { createServerClient } = await import("@supabase/ssr");
const { COOKIE_EINSTELLUNGEN, supabaseZugang } = await import("../lib/supabase/cookies.ts");
const cookieSpeicher = new Map();
function clientWieInDerRoute() {
  const { url, key } = supabaseZugang();
  return createServerClient(url, key, {
    cookieOptions: COOKIE_EINSTELLUNGEN,
    cookies: {
      getAll: () => [...cookieSpeicher.entries()].map(([name, value]) => ({ name, value })),
      setAll: (zuSetzen) => {
        for (const { name, value } of zuSetzen) cookieSpeicher.set(name, value);
      },
    },
  });
}

const { db } = await import("../db/index.ts");
const { users } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

test("Registrierung, Mail, Bestaetigung — der ganze Weg", { skip: !supabaseDa && "Supabase-Zugang fehlt" }, async () => {
  const { POST } = await import("../app/api/auth/signup/route.ts");
  const { legeKontoAn, istAdresseBestaetigt, loescheKontoUeberall } = await import("../lib/supabase/konto.ts");
  const mail = `e2e-${Date.now()}@sniixx-probe.invalid`;
  // NICHT "TestPasswort!2026": seit dem 09.09.2026 lehnt die Registrierung ein
  // Passwort ab, das den eigenen Namen enthaelt — und der Athlet hier heisst
  // "E2E Test". Der Test fiel prompt darueber, und zwar zu Recht.
  const pw = "Wolkenbruch-am-Jura-88";
  let userId = null;

  try {
    // ── 1) Registrieren ─────────────────────────────────────────────────
    const antwort = await POST(
      new Request("http://localhost:3000/api/auth/signup", {
        method: "POST",
        // ── EIGENE IP JE LAUF ──────────────────────────────────────────
        // Die Signup-Drossel zaehlt 5 pro Stunde und IP, gespeichert in der
        // Datenbank — sie ueberlebt den Testlauf. Mit einer festen Adresse
        // zaehlt sich dieser Test nach ein paar Durchlaeufen selbst aus und
        // scheitert dann mit "Zu viele Registrierungen" (genau so passiert).
        // Der Bereich 203.0.113.0/24 ist fuer Dokumentation reserviert
        // (RFC 5737) und gehoert niemandem.
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `203.0.113.${(Date.now() % 200) + 10}`,
        },
        body: JSON.stringify({ name: "E2E Test", email: mail, password: pw }),
      }),
    );
    const daten = await antwort.json();
    assert.equal(antwort.status, 200, `Registrierung fehlgeschlagen: ${JSON.stringify(daten)}`);
    assert.equal(daten.postfach, true, "die Registrierung endet nicht im Postfach");
    assert.ok(!daten.redirect, "es darf keine Sitzung und keinen Weiterleitungs-Sprung geben");

    const [zeile] = await db.select({ id: users.id }).from(users).where(eq(users.email, mail));
    assert.ok(zeile, "die Zeile in public.users fehlt");
    userId = zeile.id;

    // ── 2) Das Konto ist UNBESTAETIGT ───────────────────────────────────
    assert.equal(await istAdresseBestaetigt(userId), false, "das Konto wurde bestaetigt angelegt");

    // ── 3) Genau EINE Mail, mit einem brauchbaren Link ──────────────────
    assert.equal(postfach.length, 1, "es wurde nicht genau eine Mail verschickt");
    assert.deepEqual(postfach[0].to, [mail]);
    assert.match(postfach[0].subject, /Bestätige/i);
    const treffer = /http:\/\/localhost:3000\/api\/auth\/bestaetigen\?token=([^\s]+)/.exec(postfach[0].text);
    assert.ok(treffer, `kein Bestaetigungslink in der Mail: ${postfach[0].text.slice(0, 200)}`);
    const token = decodeURIComponent(treffer[1]);

    // ── 4) Den Token einloesen — wie es die Route tut ───────────────────
    const { error: verifyFehler } = await clientWieInDerRoute().auth.verifyOtp({ token_hash: token, type: "signup" });
    assert.equal(verifyFehler, null, `verifyOtp fehlgeschlagen: ${verifyFehler?.code} ${verifyFehler?.message}`);
    assert.ok(cookieSpeicher.size > 0, "es wurde keine Sitzung gesetzt");

    // ── 5) Jetzt IST die Adresse bestaetigt ─────────────────────────────
    assert.equal(await istAdresseBestaetigt(userId), true, "die Adresse ist nach dem Klick nicht bestaetigt");

    // ── 6) Derselbe Token ein zweites Mal wird abgelehnt ────────────────
    cookieSpeicher.clear();
    const { error: zweiter } = await clientWieInDerRoute().auth.verifyOtp({ token_hash: token, type: "signup" });
    assert.ok(zweiter, "ein verbrauchter Token wird nicht abgelehnt");

    // ── 7) Und die Route selbst weist ohne Token ab, ohne Supabase zu fragen
    const { GET } = await import("../app/api/auth/bestaetigen/route.ts");
    const ohne = await GET(new Request("http://localhost:3000/api/auth/bestaetigen"));
    assert.equal(ohne.status, 307);
    assert.match(ohne.headers.get("location") ?? "", /\/login\?fehler=bestaetigung$/);

    // ── 8) Und der Rueckfall: ohne Mailversand wird bestaetigt angelegt ─
    const gemerkt = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    const zweite = `e2e2-${Date.now()}@sniixx-probe.invalid`;
    const ohneMail = await legeKontoAn({ email: zweite, passwort: pw, name: "Ohne Mail" });
    process.env.RESEND_API_KEY = gemerkt;
    assert.equal(ohneMail.ok, true);
    if (ohneMail.ok) {
      assert.equal(ohneMail.bestaetigungsToken, null, "ohne Mailversand darf es keinen Token geben");
      assert.equal(await istAdresseBestaetigt(ohneMail.id), true, "ohne Mailversand muss bestaetigt angelegt werden");
      await loescheKontoUeberall(ohneMail.id).catch(() => {});
    }
  } finally {
    if (userId) await loeschen(userId);
  }

  async function loeschen(id) {
    const { loescheKontoUeberall } = await import("../lib/supabase/konto.ts");
    await loescheKontoUeberall(id).catch(async () => {
      await db.delete(users).where(eq(users.id, id)).catch(() => {});
    });
  }
});
