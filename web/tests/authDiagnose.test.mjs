// Die Messung der Supabase-Site-URL — mit abgefangenem Netz.
//
// Warum ueberhaupt Tests fuer eine Diagnose: sie darf unter keinen Umstaenden
// die /admin-Seite abschiessen. Eine Diagnose, die selbst wirft, ist keine.
import { test } from "node:test";
import assert from "node:assert/strict";

const echtesFetch = globalThis.fetch;
function stubFetch(antwort) {
  globalThis.fetch = async () => antwort;
}
function mitLocation(ziel) {
  return { headers: new Headers(ziel ? { location: ziel } : {}) };
}

test.afterEach(() => {
  globalThis.fetch = echtesFetch;
});

test("liest die Site URL aus der Weiterleitung", async () => {
  const { messeSiteUrl } = await import("../lib/authDiagnose.ts");
  // Genau die Form, die Supabase am 09.09.2026 geantwortet hat.
  stubFetch(
    mitLocation("https://project-x-project-ai-coach.vercel.app/?error=invalid_request&error_code=bad_oauth_callback"),
  );
  assert.equal(await messeSiteUrl("https://x.supabase.co"), "https://project-x-project-ai-coach.vercel.app");
});

test("ohne Location-Header und bei einem Netzfehler: null, nie ein Wurf", async () => {
  const { messeSiteUrl } = await import("../lib/authDiagnose.ts");
  stubFetch(mitLocation(null));
  assert.equal(await messeSiteUrl("https://x.supabase.co"), null);

  globalThis.fetch = async () => {
    throw new Error("Netz weg");
  };
  assert.equal(await messeSiteUrl("https://x.supabase.co"), null);

  // Unlesbares Ziel darf ebenfalls nicht werfen.
  stubFetch(mitLocation("keine-adresse"));
  assert.equal(await messeSiteUrl("https://x.supabase.co"), null);
});

test("gleiche Adresse: gut — und nennt trotzdem die nicht messbare Allowlist", async () => {
  process.env.APP_URL = "https://sniixx.com";
  const { pruefeAnmeldewege } = await import("../lib/authDiagnose.ts");
  stubFetch(mitLocation("https://sniixx.com/?error=invalid_request"));
  const b = await pruefeAnmeldewege("https://x.supabase.co");
  assert.equal(b.stimmt, true);
  assert.equal(b.siteUrl, "https://sniixx.com");
  // Der gute Fall darf sich nicht als vollstaendige Pruefung lesen.
  assert.match(b.rat ?? "", /Allowlist/);
  assert.match(b.rat ?? "", /sniixx\.com\/\*\*/);
});

test("der gemeldete Fall: verschiedene Adressen, mit konkretem Rat", async () => {
  process.env.APP_URL = "https://sniixx.com";
  const { pruefeAnmeldewege } = await import("../lib/authDiagnose.ts");
  stubFetch(mitLocation("https://project-x-project-ai-coach.vercel.app/?error=invalid_request"));
  const b = await pruefeAnmeldewege("https://x.supabase.co");
  assert.equal(b.stimmt, false);
  assert.match(b.text, /verschieden/);
  assert.match(b.rat ?? "", /Site URL auf https:\/\/sniixx\.com/);
});

test("ohne Projekt-URL und bei nicht messbarer Site URL: warn statt Fehlurteil", async () => {
  process.env.APP_URL = "https://sniixx.com";
  const { pruefeAnmeldewege } = await import("../lib/authDiagnose.ts");

  const ohne = await pruefeAnmeldewege(null);
  assert.equal(ohne.stimmt, null);
  assert.match(ohne.text, /NEXT_PUBLIC_SUPABASE_URL/);

  stubFetch(mitLocation(null));
  const unklar = await pruefeAnmeldewege("https://x.supabase.co");
  // Nicht messbar ist NICHT dasselbe wie falsch — sonst stuende auf /admin ein
  // roter Befund, weil Supabase gerade langsam war.
  assert.equal(unklar.stimmt, null);
});
