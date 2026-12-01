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

test("Google abgebrochen, dann per E-Mail: «Adresse existiert schon» heisst Einheitsantwort und Mail, nicht 500", async () => {
  const { istAdresseVergeben } = await import("../lib/supabase/adresseVergeben.ts");
  const { AuthApiError } = await import("@supabase/auth-js");
  // So kommt der Fehler aus der installierten Bibliothek (GoTrueAdminApi -> AuthApiError mit code).
  assert.equal(istAdresseVergeben(new AuthApiError("A user with this email address has already been registered", 422, "email_exists")), true);
  assert.equal(istAdresseVergeben(new AuthApiError("User already registered", 422, "user_already_exists")), true);
  assert.equal(istAdresseVergeben(new AuthApiError("Password should be at least 6 characters", 422, "weak_password")), false);
  assert.equal(istAdresseVergeben(new AuthApiError("boom", 500, "unexpected_failure")), false);
  assert.equal(istAdresseVergeben(null), false);
  assert.equal(istAdresseVergeben(new AuthApiError("A user with this email address has already been registered", 422, undefined)), false, "nur der Code zaehlt, nie der Text");

  const konto = lies("lib/supabase/konto.ts");
  assert.equal((konto.match(/vergeben: istAdresseVergeben\(error\)/g) ?? []).length, 2, "beide Wege des Anlegens melden die vergebene Adresse");

  const route = lies("app/api/auth/signup/route.ts");
  const zweig = route.slice(route.indexOf("if (!angelegt.ok) {"), route.indexOf("const userId = angelegt.id;"));
  assert.match(zweig, /if \(angelegt\.vergeben && mailVersandKonfiguriert\(\)\) \{/);
  assert.doesNotMatch(zweig, /status: 409/, "ein zweiter 409 waere ein Adressverzeichnis");
  assert.match(zweig, /sendeMail\(\{ an: email, \.\.\.kontoMitGoogleMail\(\) \}\)/, "die Person erfaehrt nicht, dass es mit Google weitergeht");
  assert.match(zweig, /return Response\.json\(\{ ok: true, postfach: true, email \}\);/, "nicht dieselbe Antwort wie jede Registrierung");
  assert.ok(zweig.indexOf("gibEinladungZurueck") < zweig.indexOf("angelegt.vergeben"), "der Einladungscode wird nicht verbrannt");

  const { kontoMitGoogleMail } = await import("../lib/mail.ts");
  const mail = kontoMitGoogleMail();
  assert.match(mail.betreff, /Google/);
  assert.match(JSON.stringify(mail), /Mit Google anmelden/);
});

test("Drossel am Anlass: 60 je IP und Stunde, und der Text nennt Wartezeit und Ausweg", async () => {
  const { SIGNUP_REGEL, SIGNUP_ADRESSE_REGEL, registrierungGedrosseltText } = await import("../lib/rateLimit.ts");
  assert.equal(SIGNUP_REGEL.maxVersuche, 60);
  assert.equal(SIGNUP_REGEL.fensterMinuten, 60);
  assert.equal(SIGNUP_ADRESSE_REGEL.maxVersuche, 5);

  const ip = registrierungGedrosseltText(1430, "ip");
  assert.match(ip, /in 24 Minuten/, "die Wartezeit kommt aus der Sperre");
  assert.match(ip, /mobilen Daten bzw\. einem anderen Netz/);
  assert.match(registrierungGedrosseltText(20, "ip"), /in einer Minute/);
  assert.match(registrierungGedrosseltText(3600, "adresse"), /in 60 Minuten/);
  assert.doesNotMatch(registrierungGedrosseltText(3600, "adresse"), /anderen Netz/, "an der Adresse hilft kein anderes Netz");

  const route = lies("app/api/auth/signup/route.ts");
  assert.match(route, /registrierungGedrosseltText\(drossel\.sperreSekunden, !proIp\.erlaubt \? "ip" : "adresse"\)/);
  assert.doesNotMatch(route, /Bitte später nochmal\./);
  const willkommen = lies("lib/willkommenAction.ts");
  assert.match(willkommen, /pruefeUndZaehle\("signup", ip, SIGNUP_REGEL\)/, "Google zaehlt am selben Zaehler");
  assert.match(willkommen, /registrierungGedrosseltText\(drossel\.sperreSekunden, "ip"\)/);
});

test("nach einer gelungenen E-Mail-Registrierung ist das Code-Cookie weg — vorher fuellte /login den Code wieder vor", () => {
  const route = lies("app/api/auth/signup/route.ts");
  const nachAnlegen = route.slice(route.indexOf("const userId = angelegt.id;"));
  // Beide Erfolgswege: mit Bestaetigungsmail und ohne Mailversand.
  assert.match(nachAnlegen, /await vergissCodeCookie\(\);\n\s*return Response\.json\(\{ ok: true, postfach: true, email \}\);/);
  assert.match(nachAnlegen, /await vergissCodeCookie\(\);\n\s*return Response\.json\(\{ ok: true, redirect: fuerKiApps/);
  assert.match(route, /\(await cookies\(\)\)\.delete\(CODE_COOKIE\)/);
  // Vor dem Anlegen (bekannte Adresse, Anmeldung ueber Google) bleibt es: dort geht es mit Google weiter.
  const vorAnlegen = route.slice(0, route.indexOf("const userId = angelegt.id;"));
  assert.doesNotMatch(vorAnlegen, /vergissCodeCookie\(\)/);
});
