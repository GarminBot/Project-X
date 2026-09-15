// COROS: die Adressen aus dem Partner-Antrag — Status-Check antwortet 200,
// beide Empfangsadressen sind ohne Session erreichbar (sie pruefen
// client/secret selbst, siehe tests/corosWebhook.test.mjs).
//
// Die POST-Routen selbst werden hier NICHT importiert: sie ziehen next/server
// (after), das der Test-Runner nicht aufloesen kann. Ihre Logik liegt in
// lib/corosWebhook.ts und wird dort geprueft.
import test from "node:test";
import assert from "node:assert/strict";
import { istOeffentlich } from "../lib/oeffentlichePfade.ts";
import * as status from "../app/api/webhooks/coros/status/route.ts";

test("Status-Adresse antwortet 200 mit JSON und meldet beide Empfaenger als bereit", async () => {
  const res = await status.GET();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ok");
  assert.equal(body.coros.push, "ready");
  assert.equal(body.coros.daily, "ready");
  const head = await status.HEAD();
  assert.equal(head.status, 200);
});

test("alle drei Adressen sind ohne Session erreichbar, ein Nachbarpfad nicht", () => {
  assert.equal(istOeffentlich("/api/webhooks/coros"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/daily"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/daily/"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/status"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/status/"), true);
  assert.equal(istOeffentlich("/api/webhooks/corosx"), false);
  assert.equal(istOeffentlich("/api/webhooks/coros/irgendwas"), false);
});
