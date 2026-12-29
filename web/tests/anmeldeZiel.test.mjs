// Wer ohne Sitzung eine Seite aufruft, landet nach der Anmeldung dort
// (lib/anmeldeZiel.ts). Der Anlass: der Knopf unter einer Telegram-Nachricht
// oeffnet den Browser von Telegram, und dort ist oft niemand angemeldet.
//
// Der heikle Teil ist nicht das Merken, sondern das Einloesen: der Wert steht in
// der Adresse, also kann ihn jeder schreiben.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://app.sniixx.com";
const { anmeldeAdresse, erlaubtesZiel, istGarminRueckkehr, zielStattStartseite, GARMIN_RUECKKEHR, ZIEL_PARAMETER } = await import("../lib/anmeldeZiel.ts");
const { OEFFENTLICH_EXAKT } = await import("../lib/oeffentlichePfade.ts");
const { einwilligungsZiel } = await import("../lib/einwilligung.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ohneKommentare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Der ganze Weg: Proxy baut die Adresse, die Anmeldeseite liest sie wieder. */
function hinUndZurueck(pfad, methode = "GET") {
  const u = new URL(pfad, "https://app.sniixx.com");
  const adresse = new URL(anmeldeAdresse(methode, u.pathname, u.searchParams), "https://app.sniixx.com");
  assert.equal(adresse.pathname, "/login");
  return erlaubtesZiel(adresse.searchParams.get(ZIEL_PARAMETER));
}

test("die aufgerufene Seite kommt nach der Anmeldung wieder heraus, samt ihren Angaben", () => {
  for (const ziel of [
    "/verbindungen?fokus=garmin",
    "/plan",
    "/plan?woche=2026-12-28",
    "/aktivitaet/0c5e1a2b-7d44-4f0e-8a31-5b9d3e6f7a01",
    "/analytics?tab=schlaf&zeitraum=30",
  ]) {
    assert.equal(hinUndZurueck(ziel), ziel);
  }
  assert.equal(
    anmeldeAdresse("GET", "/verbindungen", new URLSearchParams("fokus=garmin")),
    "/login?weiter=%2Fverbindungen%3Ffokus%3Dgarmin",
  );
});

test("Umlaute, Leerzeichen und Zeitangaben gehen auf dem Weg nicht verloren", () => {
  const z = hinUndZurueck("/plan?ort=Zürich%20Nord%2BWest&um=2026-12-28T10:00");
  const u = new URL(z, "https://app.sniixx.com");
  assert.equal(u.searchParams.get("ort"), "Zürich Nord+West");
  assert.equal(u.searchParams.get("um"), "2026-12-28T10:00");
});

test("nie auf eine fremde Seite", () => {
  const T = String.fromCharCode(9);
  const N = String.fromCharCode(10);
  const R = String.fromCharCode(13);
  const B = String.fromCharCode(92);
  for (const boese of [
    "https://boese.example",
    "https://boese.example/plan",
    "http:boese.example",
    "//boese.example",
    "//boese.example/plan",
    "///boese.example",
    `/${B}boese.example`,
    `${B}${B}boese.example`,
    "/.//boese.example",
    "/..//boese.example",
    "/plan/..//boese.example",
    "/%2e//boese.example",
    `/${T}/boese.example`,
    `/${N}/boese.example`,
    `/${R}/boese.example`,
    `${T}//boese.example`,
    "javascript:alert(1)",
    "data:text/html,x",
    "/plan?x=<script>",
    " /plan",
    "plan",
    "",
  ]) {
    assert.equal(erlaubtesZiel(boese), null, JSON.stringify(boese));
  }
  for (const keinText of [undefined, null, 7, ["/plan", "/coach"], { a: 1 }]) assert.equal(erlaubtesZiel(keinText), null);
});

test("was durchkommt, bleibt auf dieser Seite, egal wie der Browser es liest", () => {
  // Zufaellig zusammengesetzte Adressen aus den Zeichen, mit denen man eine
  // Weiterleitung sonst austrickst. Gemessen wird am Ergebnis, nicht am Muster.
  const teile = ["/", "//", ".", "..", "%2f", "%2F", "%5c", "%2e", String.fromCharCode(92), "@", ":", "?", "#", "&", "=", "a", "plan", "boese.example", String.fromCharCode(9)];
  let samen = 20261224;
  const zufall = () => (samen = (samen * 1103515245 + 12345) % 2147483648) / 2147483648;
  let durch = 0;
  for (let i = 0; i < 40_000; i++) {
    const roh = "/" + Array.from({ length: 1 + Math.floor(zufall() * 6) }, () => teile[Math.floor(zufall() * teile.length)]).join("");
    const ziel = erlaubtesZiel(roh);
    if (ziel === null) continue;
    durch++;
    const u = new URL(ziel, "https://app.sniixx.com/login");
    assert.equal(u.origin, "https://app.sniixx.com", roh);
    assert.ok(!u.pathname.startsWith("//"), roh);
    assert.equal(erlaubtesZiel(ziel), ziel, `${roh}: das Ergebnis selbst muss die Pruefung bestehen`);
    assert.equal(einwilligungsZiel(ziel), ziel, `${roh}: /einwilligung muss es ebenfalls durchlassen`);
  }
  assert.ok(durch > 500, `nur ${durch} Adressen kamen durch, der Test misst nichts`);
});

test("kein Ziel, wo es keins gibt: Wurzel, API, oeffentliche Seiten, Absenden", () => {
  assert.equal(hinUndZurueck("/"), null);
  assert.equal(hinUndZurueck("/api/export"), null, "eine API-Route ist keine Seite");
  assert.equal(erlaubtesZiel("/login"), null, "sonst drehte sich die Anmeldung im Kreis");
  assert.equal(erlaubtesZiel("/login?weiter=%2Fplan"), null);
  for (const p of OEFFENTLICH_EXAKT) assert.equal(erlaubtesZiel(p), null, p);
  assert.equal(anmeldeAdresse("POST", "/plan", new URLSearchParams()), "/login", "ein POST laesst sich nicht wiederholen");
  assert.equal(anmeldeAdresse("GET", "/plan", new URLSearchParams("x=" + "a".repeat(400))), "/login", "eine sehr lange Adresse");
});

test("die Rueckkehr von Garmin ist die einzige API-Route, die ein Ziel sein darf, und sie geht direkt", () => {
  // Garmin kommt auf dem Handy oft in einem Browser zurueck, in dem niemand angemeldet ist
  // (lib/garminAnmeldung.ts). Der ganze Weg mit der echten Route: tests/garminAnmeldung.test.mjs.
  const ziel = `${GARMIN_RUECKKEHR}?code=d6-a8_b1.66&state=${"0f".repeat(24)}`;
  assert.equal(hinUndZurueck(ziel), ziel);
  const jedes = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
  assert.equal(new URL(hinUndZurueck(`${GARMIN_RUECKKEHR}?code=${encodeURIComponent(jedes)}&state=1`), "https://app.sniixx.com").searchParams.get("code"), jedes, "welche Zeichen darin stehen, bestimmt Garmin");
  assert.ok(hinUndZurueck(`${GARMIN_RUECKKEHR}?code=${"x".repeat(1200)}&state=1`), "wie lang der Code ist, bestimmt Garmin");
  assert.equal(hinUndZurueck(`${GARMIN_RUECKKEHR}?code=${"x".repeat(1600)}`), null);
  assert.equal(zielStattStartseite("/", ziel), ziel, "ueber /einwilligung fragte der Router das Ziel zweimal an, der Code gilt einmal");
  assert.equal(zielStattStartseite("/einrichten", ziel), null, "ein eben erstelltes Konto hat nichts angefangen");

  for (const pfad of [
    "/api/connections/garmin/authorize",
    "/api/connections/garmin/callback/x",
    "/api/connections/garmin/callbackx",
    "/api/connections/strava/callback?code=1&state=2",
    "/api/connections/../connections/strava/callback",
  ]) {
    assert.equal(erlaubtesZiel(pfad), null, pfad);
    assert.equal(istGarminRueckkehr(pfad), false, pfad);
  }
  for (const kein of [null, undefined, "", "/plan", `/plan?x=${GARMIN_RUECKKEHR}`]) assert.equal(istGarminRueckkehr(kein), false);
});

test("Nexts eigene Kennung gehoert nicht zum Ziel", () => {
  assert.equal(anmeldeAdresse("GET", "/plan", new URLSearchParams("_rsc=1abcd")), "/login?weiter=%2Fplan");
  assert.equal(hinUndZurueck("/verbindungen?fokus=garmin&_rsc=1abcd"), "/verbindungen?fokus=garmin");
});

test("ans Ziel geht es ueber die Einwilligung, und ein neues Konto zuerst in die Einrichtung", () => {
  // /verbindungen fragt die Einwilligung nicht selbst ab. Der direkte Sprung
  // liesse sie aus; bis zum 24.12.2026 fragte die Startseite nach jeder Anmeldung.
  const adresse = zielStattStartseite("/", "/verbindungen?fokus=garmin");
  assert.equal(adresse, "/einwilligung?weiter=%2Fverbindungen%3Ffokus%3Dgarmin");
  assert.equal(einwilligungsZiel(new URL(adresse, "https://app.sniixx.com").searchParams.get("weiter")), "/verbindungen?fokus=garmin");
  assert.match(ohneKommentare(lies("app/einwilligung/page.tsx")), /const weiter = einwilligungsZiel\(params\.weiter\);\s*if \(profile\.einwilligungAm\) redirect\(weiter\);/);
  assert.equal(zielStattStartseite(undefined, "/plan"), "/einwilligung?weiter=%2Fplan");
  assert.equal(zielStattStartseite("/einrichten", "/plan"), null, "die Einrichtung geht vor");
  assert.equal(zielStattStartseite("/ki", "/plan"), null, "ein Konto fuer KI-Apps geht auf /ki");
  assert.equal(zielStattStartseite("/", null), null, "wer /login direkt aufruft, landet wie bisher auf der Startseite");
  assert.equal(zielStattStartseite(undefined, null), null);
});

test("Proxy, Anmeldeseite und Formular benutzen es, auch nach dem zweiten Faktor", () => {
  const proxy = ohneKommentare(lies("proxy.ts"));
  assert.match(proxy, /new URL\(anmeldeAdresse\(request\.method, pathname, request\.nextUrl\.searchParams\), request\.url\)/);
  assert.doesNotMatch(proxy, /new URL\("\/login", request\.url\)/, "eine Umleitung verliert das Ziel");

  const seite = ohneKommentare(lies("app/login/page.tsx"));
  assert.match(seite, /ziel=\{erlaubtesZiel\(weiter\)\}/, "das Ziel kommt ungeprueft oder gar nicht ins Formular");

  const formular = ohneKommentare(lies("components/LoginFormular.tsx"));
  assert.match(formular, /const vonGarmin = istGarminRueckkehr\(ziel\);/, "wer von Garmin kommt, liest dort, warum er sich noch einmal anmeldet");
  const beide = [...formular.matchAll(/if \(gingAnsZiel\(data\.redirect\)\) return;\s*router\.push\(data\.redirect \?\? "\/"\);/g)];
  assert.equal(beide.length, 2, "Passwort und Code gehen beide zuerst ans Ziel, sonst dem Server nach");
  assert.equal(formular.split("router.push(data.redirect").length - 1, 2, "ein weiterer Weg geht am Ziel vorbei");
});
