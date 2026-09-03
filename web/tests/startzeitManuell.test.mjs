// Startzeit einer von Hand erfassten Einheit: "19:30" wird zur Ortszeit-Form,
// die der Zeitstrahl liest — und damit zum Block auf der Tagesachse. Vorher
// legte log_training jede Einheit ohne Startzeit an, und "Fussballtraining
// 19:30 bis 21:00" stand nur in der Liste, nicht an seiner Uhrzeit.
import test from "node:test";
import assert from "node:assert/strict";
import { startedAtAusUhrzeit } from "../lib/time.ts";
import { stundeAusZeitstempel } from "../lib/tagesachse.ts";

test("startedAtAusUhrzeit baut die Ortszeit-Form, die der Zeitstrahl liest", () => {
  assert.equal(startedAtAusUhrzeit("2026-09-03", "19:30"), "2026-09-03 19:30:00");
  assert.equal(startedAtAusUhrzeit("2026-09-03", "7:05"), "2026-09-03 07:05:00");
  assert.equal(startedAtAusUhrzeit("2026-09-03", "19.30 Uhr"), "2026-09-03 19:30:00");
  assert.equal(stundeAusZeitstempel(startedAtAusUhrzeit("2026-09-03", "19:30")), 19.5);
});

test("startedAtAusUhrzeit lehnt ab, was keine Uhrzeit ist", () => {
  assert.equal(startedAtAusUhrzeit("2026-09-03", "abends"), null);
  assert.equal(startedAtAusUhrzeit("2026-09-03", "25:00"), null);
  assert.equal(startedAtAusUhrzeit("2026-09-03", "19:60"), null);
  assert.equal(startedAtAusUhrzeit("2026-9-3", "19:30"), null);
});
