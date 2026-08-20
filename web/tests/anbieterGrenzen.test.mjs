// Drei Stellen, an denen wir gegen fremde Grenzen laufen.
//
// 1) GARMIN. Die drei Gesundheits-Schleifen brechen bei einem 429 ab
//    (`if (rateLimited) break;`), der Kennzahlen-Schnappschuss lief danach
//    trotzdem — eine weitere Anfrage gegen eine Schnittstelle, die gerade
//    gesagt hat, es sei genug. Bei einer INOFFIZIELLEN API ist das die
//    Anfrage, die man sich nicht leisten sollte.
//
//    Bewusst NICHT gebaut: eine installationsweite Garmin-Sperre. Sie waere
//    selbstvergiftend — ein einziges Konto mit dauerhaft abweisender
//    Garmin-Seite (geflaggt, Passwort geaendert) wuerde bei jedem Ablauf der
//    Sperre erneut ausloesen und Garmin fuer ALLE Konten abschalten, und weil
//    die Sperre auch den Ausloeser blockiert, kann sich der Zustand nicht
//    selbst aufloesen.
//
// 2) SSRF. Ein abschliessender Punkt umging die ganze Sperrliste:
//    "localhost." ist derselbe Host wie "localhost" (die Wurzel der
//    Namenshierarchie explizit benannt), aber kein einziger Vergleich traf
//    ihn. Zwei Zeichen im Formular.
//    Dazu: CalDAV authentifiziert per Basic-Auth — ueber http: ginge das
//    Passwort im Klartext durchs Netz.
//
// 3) STRAVA. Ein 429 wurde im Aktivitaets-Abruf als gewoehnlicher Fehler
//    behandelt ("fehlgeschlagen: 429"). Stravas Kontingent gilt aber fuer die
//    GANZE ANWENDUNG, nicht pro Athlet — die Meldung fuehrte die Suche also
//    zu den Zugangsdaten des einen Athleten statt zur echten Ursache.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { istInternerHost, pruefeZiel, ZielVerbotenError } from "../lib/sicherFetch.ts";
import { StravaLimitError, pruefeLimit } from "../lib/strava.ts";

const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
const datei = (p) => ohneKommentare(readFileSync(new URL(p, import.meta.url), "utf8"));

test("ein abschliessender Punkt umgeht die Sperrliste nicht mehr", async (t) => {
  await t.test("die Klassiker mit Punkt sind gesperrt", () => {
    for (const h of [
      "localhost.",
      "a.localhost.",
      "metadata.google.internal.",
      "foo.local.",
      "LOCALHOST.",
    ]) {
      assert.equal(istInternerHost(h), true, `${h} kommt durch`);
    }
  });

  await t.test("ohne Punkt weiterhin gesperrt (Regression)", () => {
    for (const h of ["localhost", "metadata.google.internal", "foo.local", "::1", "127.0.0.1", "169.254.169.254"]) {
      assert.equal(istInternerHost(h), true, `${h} kommt durch`);
    }
  });

  await t.test("echte Adressen bleiben erlaubt (Regression)", () => {
    for (const h of ["caldav.icloud.com", "www.strava.com", "graph.microsoft.com", "example.com."]) {
      assert.equal(istInternerHost(h), false, `${h} wird faelschlich gesperrt`);
    }
  });
});

test("CalDAV nur ueber https", async (t) => {
  await t.test("http wird abgelehnt", () => {
    assert.throws(() => pruefeZiel("http://caldav.example.com/", { nurHttps: true }), ZielVerbotenError);
  });

  await t.test("https geht durch", () => {
    assert.equal(pruefeZiel("https://caldav.example.com/", { nurHttps: true }).protocol, "https:");
  });

  await t.test("ohne den Schalter bleibt http erlaubt (Regression)", () => {
    // ICS-Abos duerfen weiterhin http — dort geht kein Passwort mit.
    assert.equal(pruefeZiel("http://example.com/feed.ics").protocol, "http:");
  });

  await t.test("und beide CalDAV-Eingaenge setzen ihn", () => {
    assert.match(datei("../lib/calendarActions.ts"), /pruefeZiel\(serverUrl, \{ nurHttps: true \}\)/);
    assert.match(datei("../lib/calendar/caldav.ts"), /pruefeZiel\(ziel, \{ nurHttps: true \}\)/);
  });
});

test("Stravas Kontingent wird als solches erkannt", async (t) => {
  const antwort = (status, kopf = {}) => new Response("", { status, headers: kopf });

  await t.test("429 wirft eine eigene Klasse", () => {
    assert.throws(() => pruefeLimit(antwort(429), "Aktivitäten"), StravaLimitError);
  });

  await t.test("und die Meldung nennt die Ursache statt einer Zahl", () => {
    try {
      pruefeLimit(antwort(429), "Aktivitäten");
      assert.fail("hat nicht geworfen");
    } catch (e) {
      assert.match(e.message, /Kontingent/, "die Meldung erklaert nichts");
      assert.match(e.message, /ganze Anwendung/, "der entscheidende Hinweis fehlt");
      assert.ok(!/^Strava-Aktivitäten-Abruf fehlgeschlagen/.test(e.message));
    }
  });

  await t.test("jeder andere Status laeuft durch (Regression)", () => {
    for (const s of [200, 401, 404, 500]) {
      assert.doesNotThrow(() => pruefeLimit(antwort(s), "Aktivitäten"));
    }
  });

  await t.test("die Pruefung steht VOR der allgemeinen Fehlerbehandlung", () => {
    // Sonst geht der Fall in einem "fehlgeschlagen: 429" unter.
    const s = datei("../lib/strava.ts");
    const i = s.indexOf("pruefeLimit(res,");
    const j = s.indexOf("Strava-Aktivitäten-Abruf fehlgeschlagen");
    assert.ok(i > 0 && j > i, "die 429-Pruefung steht nicht vor der allgemeinen");
  });
});

test("nach einem Garmin-Limit folgt keine weitere Anfrage", async (t) => {
  await t.test("der Schnappschuss haengt am rateLimited-Flag", () => {
    const s = datei("../lib/garminConnect.ts");
    assert.match(
      s,
      /if \(!rateLimited\) snapshot = await syncGarminSnapshot\(userId\);/,
      "der Schnappschuss laeuft wieder unbedingt",
    );
  });

  await t.test("dasselbe Flag bremst auch die Gesundheits-Schleifen (Regression)", () => {
    const s = datei("../lib/garminConnect.ts");
    const treffer = s.match(/if \(rateLimited\) break;/g) ?? [];
    assert.ok(treffer.length >= 3, `nur ${treffer.length} Schleifen brechen ab — erwartet mindestens 3`);
  });
});
