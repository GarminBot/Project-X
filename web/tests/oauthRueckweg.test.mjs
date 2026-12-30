// Der Athlet las woertlich "strava_denied" — und manchmal eine 500-Seite.
//
// In denselben acht Callbacks lagen drei verschiedene Konventionen nebeneinander:
//
//   - Rohe Codewoerter als Fehlertext ("strava_denied", "whoop_denied", ...).
//     Sieben von acht. Auf /verbindungen als roter Kasten, im Chat als
//     "Das Verbinden hat nicht geklappt: strava_denied".
//   - VORKODIERTER Text (encodeURIComponent) bei vier Callbacks, obwohl
//     rueckwegUrl ueber searchParams.set ohnehin kodiert. Ergebnis:
//     "Google%20hat%20den%20Zugriff%20verweigert." — und zwar genau beim
//     Kennenlernen, wo ein neuer Tester zum ersten Mal etwas verbindet.
//   - Ein zweiter decodeURIComponent an drei Anzeigestellen, obwohl Next die
//     searchParams laengst dekodiert hat. Bei einem Text mit einem einzelnen
//     Prozentzeichen wirft der zweite Durchgang einen URIError, und statt der
//     Fehlermeldung erscheint eine 500-Seite.
//
// Dazu: acht von acht beantworteten einen State-Fehler mit einer nackten
// Textseite ohne Rueckweg, und fuenf liessen den Token-Tausch ungeschuetzt —
// faellt der Anbieter kurz aus, wirft die Route und Next zeigt die generische
// 500-Seite. Wer aus dem Chat heraus verbindet, verliert dabei den Faden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ANBIETER = [
  "garmin",
  "google-calendar",
  "google-health",
  "microsoft-calendar",
  "oura",
  "polar",
  "strava",
  "suunto",
  "whoop",
];

/**
 * Kommentare ausklammern.
 *
 * Ein Kommentar, der sagt "hier stand frueher X", behauptet X nicht — er
 * erklaert, warum es weg ist. Ohne diese Trennung schlaegt jede dieser
 * Pruefungen auf ihrer eigenen Begruendung an; genau das ist beim ersten Lauf
 * passiert (zweimal).
 */
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

const datei = (p) => ohneKommentare(readFileSync(new URL(p, import.meta.url), "utf8"));

const callback = (a) => datei(`../app/api/connections/${a}/callback/route.ts`);

test("OAuth-Rueckwege", async (t) => {
  await t.test("keine nackte Textseite mehr — jeder Abbruch fuehrt zurueck", () => {
    for (const a of ANBIETER) {
      const s = callback(a);
      assert.ok(
        !/new Response\((?![^)]*JSON)/.test(s.replace(/Response\.redirect/g, "")),
        `${a}: beantwortet einen Fehler wieder mit einer nackten Response`,
      );
      assert.ok(/oauthFehler/.test(s), `${a}: benutzt den gemeinsamen Rueckweg nicht`);
      assert.ok(/import \{[^}]*oauthFehler/.test(s), `${a}: oauthFehler ist nicht importiert`);
    }
  });

  await t.test("kein rohes Codewort als Fehlertext", () => {
    for (const a of ANBIETER) {
      assert.ok(!/_denied/.test(callback(a)), `${a}: schickt wieder ein Codewort an den Athleten`);
    }
  });

  await t.test("kodiert wird genau einmal, naemlich in rueckwegUrl", () => {
    for (const a of ANBIETER) {
      assert.ok(
        !/encodeURIComponent/.test(callback(a)),
        `${a}: kodiert doppelt — der Athlet liest Prozent-Kauderwelsch`,
      );
    }
    const helfer = datei("../lib/oauthReturn.ts");
    assert.match(helfer, /searchParams\.set\(k, v\)/, "rueckwegUrl kodiert gar nicht mehr");
  });

  await t.test("der Token-Tausch ist ueberall abgesichert", () => {
    // Faellt der Anbieter kurz aus oder ist ein Secret falsch gesetzt, darf das
    // keine 500-Seite ergeben — das state-Cookie ist zu diesem Zeitpunkt schon
    // geloescht, ein Neuladen fuehrt also nicht zurueck in den Ablauf.
    for (const a of ANBIETER) {
      const s = callback(a);
      const m = /(?:const|let)\s+token[^;]*?=\s*await\s+exchange\w+\(/.exec(s);
      if (!m) continue; // Kalender-Callbacks haben eine eigene Struktur
      const davor = s.slice(0, m.index);
      assert.ok(
        /try\s*\{[^}]*$/.test(davor.split("export async function GET")[1] ?? ""),
        `${a}: der Token-Tausch liegt nicht in einem try`,
      );
    }
  });

  await t.test("Garmin nutzt den gemeinsamen Rueckweg statt APP_URL", () => {
    // Ohne gesetztes APP_URL leitete der Callback als einziger auf localhost —
    // und ignorierte den gemerkten Rueckweg, kam der Athlet aus dem Chat.
    const s = callback("garmin");
    assert.ok(!/APP_URL/.test(s), "Garmin baut die Adresse wieder selbst");
    // Was dabei herauskommt, prueft tests/garminAnmeldung.test.mjs an der echten Route.
    assert.match(s, /new URL\(await rueckwegUrl\(params, /, "der Erfolgsweg fuehrt nicht ueber rueckwegUrl");
    assert.match(s, /return zurueck\(user\.sub, .*\{ connected: "garmin" \}/);
  });
});

test("wer aus der Einrichtung zum Verbinden kommt, landet danach wieder in der Einrichtung", async () => {
  // Bis zum 24.12.2026 trug auf /verbindungen nur das Passwort-Formular den Rueckweg weiter. Wer sich
  // beim Anbieter anmeldete, blieb danach auf /verbindungen stehen, mitten in der Einrichtung.
  const { anmeldeWeg, istErlaubterRueckweg } = await import("../lib/oauthReturn.ts");
  const link = anmeldeWeg("/api/connections/garmin/authorize", "/einrichten?schritt=geraete");
  const gelesen = new URL(link, "https://app.example").searchParams.get("zurueck");
  assert.equal(gelesen, "/einrichten?schritt=geraete");
  assert.ok(istErlaubterRueckweg(gelesen));
  assert.equal(anmeldeWeg("/api/connections/garmin/authorize", null), "/api/connections/garmin/authorize");
  // Jeder Link der Seite geht durch diese Funktion, und jede Anmeldung merkt sich den Rueckweg.
  const seite = datei("../app/verbindungen/page.tsx");
  assert.equal(seite.split("href={anmelden(").length - 1, 7);
  assert.doesNotMatch(seite, /href=\{(GARMIN_ANMELDEN|p\.authorizeHref)\}/);
  for (const a of ANBIETER) assert.match(datei(`../app/api/connections/${a}/authorize/route.ts`), /await merkeRueckweg\(req\)/, a);
});

test("Anzeige dekodiert nicht ein zweites Mal", async (t) => {
  const SEITEN = ["../app/verbindungen/page.tsx", "../app/page.tsx", "../app/profil/page.tsx"];

  await t.test("kein decodeURIComponent auf searchParams", () => {
    for (const p of SEITEN) {
      assert.ok(!/decodeURIComponent/.test(datei(p)), `${p}: dekodiert wieder doppelt`);
    }
  });

  await t.test("ein Text mit Prozentzeichen wuerde den alten Weg werfen", () => {
    // Der Beleg fuer den 500er — falls jemand den Decode zurueckbaut, zeigt
    // dieser Fall, was daran kaputt war.
    assert.throws(() => decodeURIComponent("Rate 100% erreicht"), /URI malformed/);
  });
});

test("der Garmin-Banner behauptet keinen Sync mehr", async (t) => {
  await t.test("kein 'erster Sync ist gelaufen'", () => {
    const s = datei("../app/verbindungen/page.tsx");
    assert.ok(!/erster Sync ist gelaufen/.test(s), "der Banner behauptet den Sync wieder");
    assert.match(s, /die ersten Daten kommen mit dem nächsten Abruf/, "der ehrliche Text fehlt");
  });

  await t.test("und connectGarminAction synct tatsaechlich nicht (die Begruendung)", () => {
    const a = datei("../lib/actions.ts");
    const i = a.indexOf("export async function connectGarminAction");
    assert.ok(i > 0, "connectGarminAction ist weg");
    const block = a.slice(i, a.indexOf("\n}", i));
    assert.ok(
      !/syncAllProviders|syncGarmin/.test(block),
      "Garmin synct beim Verbinden jetzt doch — dann darf der Banner es wieder sagen",
    );
  });
});
