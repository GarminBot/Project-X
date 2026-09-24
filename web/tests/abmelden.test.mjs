// Abbestellen mit einem Klick (lib/abmelden.ts) — das Token und die Kopfzeilen.
// Der Weg durch Mail, Route und Datenbank steht in tests/essplanFluss.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.ENCRYPTION_KEY = "ab".repeat(32);
const { abmeldeToken, pruefeAbmeldeToken, abmeldeLink, abmeldeKopf, istAbmeldeZweck } = await import("../lib/abmelden.ts");

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("das Token gilt fuer genau dieses Konto und genau diesen Zweck", () => {
  const t = abmeldeToken(A, "essplan");
  assert.ok(t && t.length >= 40, "Token zu kurz oder fehlt");
  assert.equal(pruefeAbmeldeToken(A, "essplan", t), true);
  assert.equal(pruefeAbmeldeToken(B, "essplan", t), false, "ein Token bestellt nicht fuer ein anderes Konto ab");
  assert.equal(pruefeAbmeldeToken(A, "werbung", t), false, "unbekannter Zweck");
  assert.equal(pruefeAbmeldeToken(A, "essplan", t.slice(0, -1) + (t.at(-1) === "A" ? "B" : "A")), false, "ein veraendertes Zeichen");
  assert.equal(pruefeAbmeldeToken(A, "essplan", ""), false);
  assert.equal(pruefeAbmeldeToken("", "essplan", t), false);
  assert.equal(istAbmeldeZweck("essplan"), true);
  assert.equal(istAbmeldeZweck("__proto__"), false);
});

test("das Token haengt am Schluessel: ein anderer ENCRYPTION_KEY, und das alte gilt nicht mehr", () => {
  const t = abmeldeToken(A, "essplan");
  const vorher = process.env.ENCRYPTION_KEY;
  try {
    process.env.ENCRYPTION_KEY = "cd".repeat(32);
    assert.notEqual(abmeldeToken(A, "essplan"), t);
    assert.equal(pruefeAbmeldeToken(A, "essplan", t), false);
  } finally {
    process.env.ENCRYPTION_KEY = vorher;
  }
});

test("ohne Schluessel gibt es keinen Link und keinen Kopf — statt eines unsicheren", () => {
  const vorher = process.env.ENCRYPTION_KEY;
  try {
    delete process.env.ENCRYPTION_KEY;
    assert.equal(abmeldeToken(A, "essplan"), null);
    assert.equal(abmeldeLink("https://sniixx.com", A, "essplan"), null);
    assert.equal(abmeldeKopf(null), undefined);
    assert.equal(pruefeAbmeldeToken(A, "essplan", "irgendwas"), false);
  } finally {
    process.env.ENCRYPTION_KEY = vorher;
  }
});

test("Link und Kopfzeilen nach RFC 8058: https, One-Click, kein mailto", () => {
  const link = abmeldeLink("https://sniixx.com/", A, "essplan");
  const u = new URL(link);
  assert.equal(u.origin + u.pathname, "https://sniixx.com/api/abmelden");
  assert.equal(u.searchParams.get("u"), A);
  assert.equal(u.searchParams.get("z"), "essplan");
  assert.equal(pruefeAbmeldeToken(A, "essplan", u.searchParams.get("t")), true, "das Token im Link muss gelten");
  const kopf = abmeldeKopf(link);
  assert.equal(kopf["List-Unsubscribe"], `<${link}>`);
  assert.equal(kopf["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(!kopf["List-Unsubscribe"].includes("mailto:"), "eine Abmeldung per Mail muesste jemand von Hand erledigen");
});
