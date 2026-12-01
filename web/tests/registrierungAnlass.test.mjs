// Die Registrierung am Anlass (Chlauslauf, 05.12.2026): viele Neue in
// wenigen Stunden, fast alle am Handy, viele hinter derselben Adresse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Google abgebrochen oder gescheitert: der Code aus dem Cookie geht mit, das Formular steht auf Registrieren", async () => {
  const { loginNachGoogleAbbruch } = await import("../lib/codeCookie.ts");
  assert.equal(loginNachGoogleAbbruch("CHLAUSLAUF", false), "/login?neu=1&einladung=CHLAUSLAUF");
  assert.equal(loginNachGoogleAbbruch("chlauslauf", true), "/login?fehler=google&neu=1&einladung=CHLAUSLAUF");
  assert.equal(loginNachGoogleAbbruch(null, false), "/login", "ohne Code wie bisher");
  assert.equal(loginNachGoogleAbbruch(undefined, true), "/login?fehler=google");
  assert.equal(loginNachGoogleAbbruch("<script>x</script>&neu=0", false), "/login?neu=1&einladung=SCRIPTXSCRIPTNEU0", "nur Buchstaben und Ziffern");
  assert.equal(loginNachGoogleAbbruch("A".repeat(60), false).length, "/login?neu=1&einladung=".length + 40, "hoechstens 40 Zeichen");

  const rueckruf = lies("app/api/auth/callback/route.ts");
  assert.equal((rueckruf.match(/loginNachGoogleAbbruch\(cookieCode,/g) ?? []).length, 2, "beide Rueckwege nach /login tragen den Code");
  assert.doesNotMatch(rueckruf, /new URL\("\/login/, "ein Rueckweg nach /login ohne Code");

  const login = lies("app/login/page.tsx");
  assert.match(login, /normalisiereCookieCode\(einladung \|\| \(await cookies\(\)\)\.get\(CODE_COOKIE\)\?\.value\)/, "die Seite liest den Code nicht aus dem Cookie");
});
