// Der Einrichtungs-Link fuer den fertigen Apple-Health-Kurzbefehl.
//
// Die eine Falle hier ist die Kodierung: die uebergebene Adresse traegt `?`,
// `&`, `=` und ein base64url-Token. Ein unkodiertes `&` wuerde den aeusseren
// shortcuts://-Link zerlegen — der Kurzbefehl bekaeme dann nur den Teil bis
// zum Token und speicherte eine kaputte Adresse, und zwar OHNE Fehlermeldung
// (genau die Fehlerklasse, die beim Health-Auto-Export-Deep-Link schon einmal
// verhindert wurde).
import { test } from "node:test";
import assert from "node:assert/strict";
import { APPLE_SHORTCUT_NAME, shortcutEinrichtenLink } from "../lib/appleShortcutLink.ts";

// Realistische Adresse: base64url-Token mit `-` und `_`, wie randomBytes(24)
// sie erzeugt (lib/actions.ts connectAppleHealthAction).
const ADRESSE = "https://project-x.vercel.app/api/connections/apple-health/ingest?token=aB-c_D1&extra=1";

test("Roundtrip: die Adresse kommt byte-identisch wieder heraus", () => {
  const link = shortcutEinrichtenLink(ADRESSE);
  const query = link.slice(link.indexOf("?") + 1);
  const params = new URLSearchParams(query);
  assert.equal(params.get("name"), APPLE_SHORTCUT_NAME);
  assert.equal(params.get("input"), "text");
  assert.equal(params.get("text"), ADRESSE);
});

test("das innere & ist kodiert — sonst zerlegt es den aeusseren Link", () => {
  const link = shortcutEinrichtenLink(ADRESSE);
  const textTeil = link.slice(link.indexOf("&text=") + "&text=".length);
  assert.ok(!textTeil.includes("&"), "rohes & im text-Parameter");
  assert.ok(!textTeil.includes("?"), "rohes ? im text-Parameter");
  assert.ok(textTeil.includes("%26"), "das & der Adresse muss als %26 ankommen");
  assert.ok(textTeil.includes("%3F"), "das ? der Adresse muss als %3F ankommen");
});

test("Leerzeichen im Namen als %20, nie als + (Apples eigenes Beispielformat)", () => {
  const link = shortcutEinrichtenLink(ADRESSE);
  assert.ok(link.includes("name=AI-Coach%20Sync"), link);
  assert.ok(!link.includes("name=AI-Coach+Sync"));
});

test("Schema und Aufbau bleiben stabil — daran haengt der geteilte Kurzbefehl", () => {
  const link = shortcutEinrichtenLink(ADRESSE);
  assert.ok(link.startsWith("shortcuts://run-shortcut?name="), link);
});
