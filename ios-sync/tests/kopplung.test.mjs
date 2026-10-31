// Der Kopplungs-Link (src/kopplung.ts) — die Umkehrung von
// web/lib/syncAppLink.ts. Ein Link, den der Server erzeugt, muss hier
// verlustfrei ankommen; alles andere muss abgelehnt werden.
import { test } from "node:test";
import assert from "node:assert/strict";

const { kopplungAus, syncUrl, kopplungKurz, falschePlattform } = await import("../src/kopplung.ts");

// Genau so baut der Server den Link (syncAppPairLink): encodeURIComponent
// auf Token und Adresse.
const TOKEN = "abc-DEF_123456789012345678";
const baue = (token, url) => `aicoach-sync://pair?token=${encodeURIComponent(token)}&url=${encodeURIComponent(url)}`;

test("ein vom Server erzeugter Link kommt verlustfrei an", () => {
  const k = kopplungAus(baue(TOKEN, "https://project-x-gamma-five.vercel.app"));
  assert.deepEqual(k, { token: TOKEN, url: "https://project-x-gamma-five.vercel.app", plattform: "ios" });
  assert.equal(syncUrl(k), "https://project-x-gamma-five.vercel.app/api/connections/apple-health/sync");
  assert.equal(kopplungKurz(k), "project-x-gamma-five.vercel.app · Token …5678");
});

test("Schraegstrich am Ende faellt weg, Gross/Klein im Schema ist egal, Whitespace auch", () => {
  assert.equal(kopplungAus(baue(TOKEN, "https://x.example/"))?.url, "https://x.example");
  assert.equal(kopplungAus("  " + baue(TOKEN, "https://x.example").replace("aicoach-sync", "AICOACH-SYNC") + " ")?.token, TOKEN);
});

test("Entwicklungs-Build: http auf localhost und lokale Netze erlaubt, sonst nur https", () => {
  assert.ok(kopplungAus(baue(TOKEN, "http://localhost:3000")));
  assert.ok(kopplungAus(baue(TOKEN, "http://192.168.1.20:3000")));
  assert.equal(kopplungAus(baue(TOKEN, "http://example.com")), null, "http nach draussen: nein");
});

test("abgelehnt: falsches Schema, fehlende Teile, unplausibles Token", () => {
  assert.equal(kopplungAus(null), null);
  assert.equal(kopplungAus(""), null);
  assert.equal(kopplungAus("https://x.example/pair?token=abc"), null);
  assert.equal(kopplungAus("aicoach-sync://pair?token=" + TOKEN), null, "ohne url");
  assert.equal(kopplungAus("aicoach-sync://pair?url=https%3A%2F%2Fx.example"), null, "ohne token");
  assert.equal(kopplungAus(baue("kurz", "https://x.example")), null, "Token zu kurz");
  assert.equal(kopplungAus(baue("hat leerzeichen drin 1234567890", "https://x.example")), null);
  assert.equal(kopplungAus("aicoach-sync://anders?token=" + TOKEN), null, "anderer Pfad");
});

test("Android-Code (p=android): eigener Empfaenger, und die falsche Plattform wird beim Koppeln erkannt", () => {
  const android = kopplungAus(baue(TOKEN, "https://app.sniixx.com") + "&p=android");
  assert.equal(android.plattform, "android");
  assert.equal(syncUrl(android), "https://app.sniixx.com/api/connections/health-connect/sync");
  const ios = kopplungAus(baue(TOKEN, "https://app.sniixx.com"));
  assert.equal(ios.plattform, "ios", "ohne p ist es ein iPhone-Code — wie jeder Link vor dem 31.10.2026");
  assert.equal(syncUrl(ios), "https://app.sniixx.com/api/connections/apple-health/sync");
  assert.equal(falschePlattform(android, "android"), null);
  assert.equal(falschePlattform(ios, "ios"), null);
  assert.match(falschePlattform(ios, "android"), /iPhone/);
  assert.match(falschePlattform(android, "ios"), /Android/);
});
