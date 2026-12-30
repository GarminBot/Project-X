// Die Schlagzeile der Verbindungen-Seite: welches Urteil gewinnt.
//
// Der Anlass fuer den Test: die erste Fassung sagte "die ersten Daten kommen
// mit dem naechsten Abruf" ueber einer Garmin-Verbindung, deren Sitzung seit
// einer Stunde abgelaufen war — der Abruf-Fehler stand nur klein in der
// Zeile darunter. Die Schlagzeile ist das Erste, was der Athlet liest; sie
// darf nichts versprechen, was die Zeile darunter widerlegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verbindungenSchlagzeile, aufzaehlung, lieferweg } from "../lib/verbindungenKlartext.ts";

const frisch = { wann: "vor 4 Min", still: false, tage: 0, at: "2026-09-05T15:00:00Z" };
const alt = { wann: "vor 12 Tagen", still: true, tage: 12, at: "2026-08-24T15:00:00Z" };

test("nichts verbunden — und nur ein Messenger", () => {
  assert.deepEqual(verbindungenSchlagzeile([], []), {
    kopf: "Noch nichts verbunden",
    rest: "— fang mit deiner Uhr an, der Rest ergibt sich von selbst.",
  });
  const s = verbindungenSchlagzeile([], ["Telegram"]);
  assert.equal(s.kopf, "Telegram");
  assert.match(s.rest, /fehlt noch deine Uhr/);
});

test("der gemeldete Fall: abgelaufene Sitzung, nie geliefert — KEIN Versprechen", () => {
  const s = verbindungenSchlagzeile([{ name: "Garmin Connect", abrufFehler: true, lieferung: null }], []);
  assert.equal(s.kopf, "Garmin Connect");
  assert.match(s.rest, /fehlgeschlagen/);
  assert.doesNotMatch(s.rest, /die ersten kommen/);
});

test("ein Teilfehler neben einer frischen Lieferung ist kein Defekt", () => {
  const s = verbindungenSchlagzeile([{ name: "Garmin Connect", abrufFehler: true, lieferung: frisch }], []);
  assert.equal(s.rest, "liefert deine Daten — zuletzt vor 4 Min.");
});

test("Rangfolge: Pause vor Fehler vor Stille vor Frische", () => {
  const g = [
    { name: "Garmin Connect", lieferung: frisch },
    { name: "Strava", abrufFehler: true, lieferung: alt },
  ];
  assert.match(verbindungenSchlagzeile(g, []).rest, /bei Strava ist der letzte Abruf fehlgeschlagen/);
  assert.match(verbindungenSchlagzeile([...g, { name: "Polar Flow", pauseBis: "17:40", lieferung: frisch }], []).rest, /Polar Flow pausiert bis 17:40 Uhr/);
  assert.match(verbindungenSchlagzeile([{ name: "Garmin Connect", lieferung: frisch }, { name: "Strava", lieferung: alt }], []).rest, /Strava hat seit 12 Tagen nichts geliefert/);
  assert.equal(verbindungenSchlagzeile([{ name: "Garmin Connect", lieferung: frisch }, { name: "Strava", lieferung: { ...frisch, wann: "vor 9 Min", at: "2026-09-05T14:55:00Z" } }], []).rest, "liefern deine Daten — zuletzt vor 4 Min.");
});

test("gilt ein Zugang nicht mehr, steht das zuerst — egal, was frueher kam", () => {
  const garmin = { name: "Garmin Connect", lieferung: frisch, neuVerbinden: true, abrufFehler: true };
  assert.equal(verbindungenSchlagzeile([garmin], []).rest, "liefert keine Daten — verbinde es unten einmal neu.");
  const mitPause = [{ name: "Polar Flow", lieferung: frisch, pauseBis: "17:40" }, garmin];
  assert.equal(verbindungenSchlagzeile(mitPause, []).rest, "liefern deine Daten — Garmin Connect musst du einmal neu verbinden.");
});

test("frisch verbunden, noch kein Abruf: das Versprechen ist hier richtig", () => {
  assert.equal(verbindungenSchlagzeile([{ name: "Whoop", lieferung: null }], []).rest, "liefert deine Daten — die ersten kommen mit dem nächsten Abruf.");
  // Garmins offizieller Weg: Garmin schickt, hier ruft niemand ab.
  const garmin = { name: "Garmin Connect", lieferung: null, schicktSelbst: true };
  assert.equal(verbindungenSchlagzeile([garmin], []).rest, "liefert deine Daten — die ersten kommen, sobald deine Uhr synchronisiert.");
  assert.match(verbindungenSchlagzeile([garmin, { name: "Whoop", lieferung: null }], []).rest, /mit dem nächsten Abruf\.$/);
});

test("neben „Verbunden“ steht, wie die Daten kommen", () => {
  const strava = { nurAnzeige: true };
  const garmin = { schicktSelbst: true };
  assert.equal(lieferweg([strava]), "neue Einheiten meldet Strava");
  assert.equal(lieferweg([garmin]), "neue Daten kommen von selbst");
  assert.equal(lieferweg([garmin, strava]), "neue Daten kommen von selbst");
  assert.equal(lieferweg([garmin, {}]), "Abruf alle paar Minuten");
});

test("nur Strava: kein Versprechen, dass der Coach Daten hat — ein Defekt geht vor", () => {
  const strava = { name: "Strava", lieferung: frisch, nurAnzeige: true };
  assert.equal(verbindungenSchlagzeile([strava], []).rest, "ist verbunden — für deinen Coach fehlt noch deine Uhr.");
  assert.equal(verbindungenSchlagzeile([{ ...strava, lieferung: null }], []).rest, "ist verbunden — für deinen Coach fehlt noch deine Uhr.");
  assert.match(verbindungenSchlagzeile([{ ...strava, abrufFehler: true, lieferung: null }], []).rest, /fehlgeschlagen/);
  assert.match(verbindungenSchlagzeile([{ name: "Garmin Connect", lieferung: frisch }, strava], []).rest, /^liefern deine Daten/);
});

test("Kopf: bis drei Namen ausgeschrieben, darueber gezaehlt; Verb im Plural", () => {
  const drei = ["Garmin Connect", "Strava", "Whoop"].map((name) => ({ name, lieferung: frisch }));
  assert.equal(verbindungenSchlagzeile(drei, []).kopf, "Garmin Connect, Strava und Whoop");
  assert.match(verbindungenSchlagzeile(drei, []).rest, /^liefern/);
  assert.equal(verbindungenSchlagzeile([...drei, { name: "Polar Flow", lieferung: frisch }], []).kopf, "4 Quellen");
  assert.equal(aufzaehlung(["a"]), "a");
  assert.equal(aufzaehlung(["a", "b"]), "a und b");
  assert.equal(aufzaehlung([]), "");
});
