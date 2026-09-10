// Was der Anbieter WIRKLICH gesagt hat (lib/oauthFehler.ts).
//
// Der Anlass, 10.09.2026: beim Verbinden des Outlook-Kalenders stand auf
// /verbindungen nur "Microsoft-Anmeldung fehlgeschlagen (401)". Im Rumpf der
// Antwort stand die Ursache im Klartext ("AADSTS7000215: Invalid client secret
// provided") — unser Code warf sie weg. Dieselbe Klasse wie die Sync-Spur, die
// 200 Zeichen SQL behielt und die Ursache aus `cause` nicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenFehlerText } from "../lib/oauthFehler.ts";

// Die echten Antwortformen der beiden Anbieter.
const ms = (code, beschreibung) =>
  JSON.stringify({
    error: "invalid_client",
    error_description: `${code}: ${beschreibung}\r\nTrace ID: 8f2e-…\r\nCorrelation ID: 1a4c-…\r\nTimestamp: 2026-09-10 09:12:33Z`,
    error_codes: [Number(code.replace("AADSTS", ""))],
  });
const google = (error, beschreibung) => JSON.stringify({ error, error_description: beschreibung });

test("der gemeldete Fall: falsches Client-Secret nennt WERT statt Geheimnis-ID", () => {
  const t = tokenFehlerText("Microsoft", 401, ms("AADSTS7000215", "Invalid client secret provided."));
  assert.match(t, /Client-Secret/i);
  assert.match(t, /WERT/, "der entscheidende Hinweis fehlt — die Geheimnis-ID ist der haeufigste Fehlgriff");
  assert.ok(!t.includes("401"), "die nackte Statuszahl war ja gerade das Problem");
});

test("abgelaufenes Secret ist etwas anderes als ein falsches", () => {
  const t = tokenFehlerText("Microsoft", 401, ms("AADSTS7000222", "The provided client secret keys are expired."));
  assert.match(t, /abgelaufen/i);
  assert.match(t, /neues anlegen/i);
});

test("unbekannte App, falsche Rueckleit-Adresse, verbrauchter Code — je eigene Handlung", () => {
  assert.match(tokenFehlerText("Microsoft", 400, ms("AADSTS700016", "Application not found")), /Client-ID/i);
  assert.match(tokenFehlerText("Microsoft", 400, ms("AADSTS50011", "reply URL mismatch")), /Rückleit-Adresse/i);
  assert.match(tokenFehlerText("Microsoft", 400, ms("AADSTS70000", "code expired")), /nochmal verbinden/i);
});

test("Googles Kennungen kommen ebenso durch", () => {
  assert.match(tokenFehlerText("Google", 401, google("invalid_client", "Unauthorized")), /Client-ID oder Client-Secret/i);
  assert.match(tokenFehlerText("Google", 400, google("redirect_uri_mismatch", "Bad Request")), /Rückleit-Adresse/i);
  assert.match(tokenFehlerText("Google", 400, google("unauthorized_client", "…")), /Kontotyp/i);
});

test("die Anbieter-Kennung geht nie verloren — sie ist der Suchbegriff", () => {
  // Ein unbekannter AADSTS-Code neben einer generischen Kennung: die
  // Uebersetzung sagt, was zu tun ist, die Nummer fuehrt zur Anbieter-Doku.
  // Die Statuszahl entfaellt dann bewusst — sie traegt nichts mehr bei.
  const t = tokenFehlerText("Microsoft", 503, ms("AADSTS90099", "Etwas ganz Neues"));
  assert.match(t, /Client-Secret/i, "die Uebersetzung von invalid_client fehlt");
  assert.match(t, /AADSTS90099/, "die Kennung ist der einzige Anhaltspunkt fuer die naechste Suche");
});

test("bei einer SPEZIFISCHEN Regel wird die Nummer nicht doppelt angehaengt", () => {
  // AADSTS7000215 steht schon in der Regel — der Text nennt die Ursache
  // vollstaendig, die Nummer waere Rauschen in einer Oberflaechen-Meldung.
  const t = tokenFehlerText("Microsoft", 401, ms("AADSTS7000215", "Invalid client secret provided."));
  assert.ok(!t.includes("AADSTS"), `Nummer doppelt: ${t}`);
});

test("gar keine erkennbare Antwort faellt auf die alte Meldung zurueck", () => {
  assert.equal(tokenFehlerText("Google", 502, "<html>Bad Gateway</html>"), "Google-Anmeldung fehlgeschlagen (502).");
  assert.equal(tokenFehlerText("Google", 500, ""), "Google-Anmeldung fehlgeschlagen (500).");
});

test("NIE der ganze Rumpf — Trace-IDs und Zeitstempel bleiben draussen", () => {
  // Die Meldung steht auf /verbindungen. Sie soll sagen, was zu tun ist, nicht
  // Microsofts Diagnosedaten ausbreiten.
  const t = tokenFehlerText("Microsoft", 401, ms("AADSTS7000215", "Invalid client secret provided."));
  assert.ok(!t.includes("Trace ID"));
  assert.ok(!t.includes("Correlation"));
  assert.ok(!t.includes("2026-09-10"));
  assert.ok(t.length < 300, `zu lang fuer eine Oberflaechen-Meldung: ${t.length} Zeichen`);
});

test("robust gegen alles, was kein String ist", () => {
  for (const müll of [undefined, null, 42, {}, []]) {
    assert.match(tokenFehlerText("Google", 500, müll), /fehlgeschlagen \(500\)/);
  }
});

// ── Verdrahtung ─────────────────────────────────────────────────────────────
//
// Die Tests oben pruefen die reine Funktion. Das allein reicht nicht: eine
// Uebersetzung, die niemand aufruft, ist von einer fehlenden nicht zu
// unterscheiden — und genau das war der Zustand vor dem 10.09.2026. Die
// Gegenprobe zu diesem Test ist, die Verdrahtung in einem Modul zu entfernen.
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

for (const [datei, anbieter] of [
  ["lib/calendar/microsoft.ts", "Microsoft"],
  ["lib/calendar/google.ts", "Google"],
]) {
  test(`${anbieter}: der Token-Tausch reicht die Anbieter-Begruendung durch`, () => {
    const quelle = lies(datei);
    // Bewusst includes() statt eines Regex: ein Muster aus einem
    // Template-Literal frisst die Escapes ("\s" wird zu "s"), und der
    // Waechter war in seiner ersten Fassung genau daran blind.
    assert.ok(
      quelle.includes(`tokenFehlerText("${anbieter}", res.status, text)`),
      `${datei}: die Uebersetzung wird nicht aufgerufen — der Athlet sieht wieder nur die Statuszahl`,
    );
    // Und die alte Sackgasse darf nicht danebenstehen bleiben: eine nackte
    // Statuszahl im Wurf-Zweig heisst, dass ein Pfad weiterhin verschluckt.
    assert.ok(
      !quelle.includes(`${anbieter}-Anmeldung fehlgeschlagen (\${res.status})`),
      `${datei}: die alte Meldung ohne Begruendung steht noch im Code`,
    );
  });
}
