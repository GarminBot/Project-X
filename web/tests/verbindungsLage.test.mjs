// Was "verbunden" heisst — und was die Seite daraus macht.
//
// Anlass (11.09.2026): "wenn man auf verbinden drueckt, nimmt es dieses geraet
// direkt und setzt es oben, ohne richtig verbunden zu haben". Das traf genau
// einen Anbieter (Apple Health), weil dort die connections-Zeile schon beim
// Ausstellen des Kopplungs-Tokens entsteht.
//
// Geprueft wird beides: die reine Regel (lib/verbindungsLage.ts) UND die
// Zusage, dass die Seite sie ueberall benutzt, wo "verbunden" gilt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verbindungsLage, appleHealthHatGeliefert } from "../lib/verbindungsLage.ts";

const seite = readFileSync(new URL("../app/verbindungen/page.tsx", import.meta.url), "utf8");
const actions = readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8");
const komponente = readFileSync(new URL("../components/AppleHealthConnect.tsx", import.meta.url), "utf8");

// ── Die Regel ───────────────────────────────────────────────────────────────

test("Apple Health ohne jede Lieferung ist NICHT verbunden", () => {
  const l = verbindungsLage("apple_health", null);
  assert.equal(l.aktiv, false);
  assert.match(l.hinweis ?? "", /Einrichtung/i);
});

test("Apple Health nach dem ersten Lauf der Sync-App ist verbunden", () => {
  const meta = { syncApp: { letzterLauf: { at: "2026-09-11T08:00:00Z", samples: 412 } } };
  assert.deepEqual(verbindungsLage("apple_health", meta), { aktiv: true, hinweis: null });
});

test("Apple Health ueber den alten Kurzbefehl-Weg zaehlt ebenso", () => {
  // Ein Bestandsathlet, dessen Automation noch laeuft: das ist eine echte
  // Lieferung, auch wenn es nicht der Weg ist, den die Seite anbietet.
  const meta = { letzterErfolg: { at: "2026-09-10T05:12:00Z", gespeichert: 7 } };
  assert.equal(verbindungsLage("apple_health", meta).aktiv, true);
});

test("ein blosser Eingang OHNE gespeicherte Werte zaehlt nicht", () => {
  // letzterEingang steht auch nach einem Testlauf mit unersetzten Platzhaltern.
  // "Es hat geklingelt" ist nicht "es sind Daten da" — sonst waere der Fehler
  // nur eine Ebene tiefer gewandert.
  const meta = { letzterEingang: { at: "2026-09-11T07:00:00Z", ergebnis: "leer" } };
  assert.equal(verbindungsLage("apple_health", meta).aktiv, false);
});

test("kaputte oder halbe meta-Werte kippen nicht in 'verbunden'", () => {
  for (const meta of [
    {},
    { syncApp: null },
    { syncApp: {} },
    { syncApp: { letzterLauf: {} } },
    { syncApp: { letzterLauf: { at: "" } } },
    { syncApp: { letzterLauf: { at: 123 } } },
    { letzterErfolg: null },
    { letzterErfolg: { at: null } },
  ]) {
    assert.equal(appleHealthHatGeliefert(meta), false, `sollte nicht liefern: ${JSON.stringify(meta)}`);
  }
});

test("REGRESSION: jeder andere Anbieter ist allein durch seine Zeile verbunden", () => {
  // Deren Zeile entsteht erst nach dem OAuth-Callback, dem geglueckten Login,
  // dem geprueften Schluessel oder dem eingeloesten Code. Waere das hier
  // anders, wuerde eine funktionierende Garmin-Verbindung nach unten rutschen.
  for (const p of [
    "strava", "garmin", "whoop", "oura", "polar", "suunto", "wahoo", "google_health",
    "intervals", "zwift", "mywhoosh", "google_calendar", "microsoft_calendar",
    "telegram", "whatsapp",
  ]) {
    assert.deepEqual(verbindungsLage(p, null), { aktiv: true, hinweis: null }, p);
  }
});

// ── Die Verdrahtung ─────────────────────────────────────────────────────────

test("die Seite entscheidet 'verbunden' nirgends mehr an der blossen Existenz", () => {
  // Der alte Fehler war eine einzige Zeile: verbundene = filter(byProvider.has).
  // Kommt sie zurueck, faellt der Test.
  assert.ok(
    /const verbundene = sichtbareProvider\.filter\(istAktiv\)/.test(seite),
    "die obere Liste muss ueber istAktiv laufen",
  );
  assert.ok(
    !/const verbundene = sichtbareProvider\.filter\(\(p\) => byProvider\.has/.test(seite),
    "die obere Liste darf nicht an byProvider.has haengen",
  );
  // Die Reihenfolge der Quellen steht seit dem 06.12.2026 in derselben Liste
  // («Verbunden», lib/verbindungenKlartext.ts verbundenListe) und bekommt
  // genau diese Verbindungen — also auch nur, was istAktiv sagt. Bis dahin
  // rechnete die Seite eine eigene Menge mit aktivFuer(provider).
  assert.ok(
    /const verbundenZeilen = verbundenListe\(\s*profile\.sourcePriority,\s*verbundene\.map\(/.test(seite),
    "die Quellen-Reihenfolge muss die verbundenen Quellen aus istAktiv bekommen",
  );
  assert.ok(/const istAktiv = \(p: Provider\) => aktivFuer\(p\.id\);/.test(seite), "istAktiv muss ueber aktivFuer laufen");
});

test("die Lage kommt aus lib/verbindungsLage.ts, nicht aus einer zweiten Fassung in der Seite", () => {
  assert.ok(/from "@\/lib\/verbindungsLage"/.test(seite));
  assert.ok(
    !/syncApp.*letzterLauf/.test(seite.replace(/syncAppStand|syncAppLage/g, "")),
    "die Seite darf das Liefer-Signal nicht selbst auslesen",
  );
});

test("der Kopplungs-Code ueberlebt seine eigene Erzeugung", () => {
  // revalidatePath baut die Seite neu auf; dabei wandert die Zeile in eine
  // andere Liste, React baut die Komponente neu und der gerade erzeugte
  // QR-Code ist weg — gespeichert ist nur sein Hash, er ist also fuer immer
  // verloren. Der Aufruf darf in dieser Action nicht zurueckkommen.
  const block = actions.slice(
    actions.indexOf("export async function connectAppleHealthAction"),
    actions.indexOf("// Kennenlernphase"),
  );
  assert.ok(block.length > 200, "Anker nicht gefunden — Test zeigt sonst ins Leere");
  assert.ok(!/revalidatePath\(/.test(block), "connectAppleHealthAction darf die Seite nicht neu aufbauen");
});

test("die Apple-Karte behauptet an keiner Stelle 'verbunden', bevor Daten da sind", () => {
  assert.ok(!/Verbunden — jetzt die App koppeln/.test(komponente));
  assert.ok(/AppleZustand/.test(komponente), "drei Zustaende statt eines Schalters");
  assert.ok(/einrichtung/.test(komponente));
});
