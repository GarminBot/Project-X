// COROS: die zwei Adressen aus dem Partner-Antrag muessen antworten, BEVOR
// die Anbindung gebaut ist — Status mit 200, Empfang ehrlich mit 501.
import test from "node:test";
import assert from "node:assert/strict";
import { istOeffentlich } from "../lib/oeffentlichePfade.ts";
import * as status from "../app/api/webhooks/coros/status/route.ts";
import * as empfang from "../app/api/webhooks/coros/route.ts";

test("Status-Adresse antwortet 200 mit JSON und sagt, dass der Push fehlt", async () => {
  const res = await status.GET();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ok");
  assert.equal(body.coros.push, "not-implemented");
  const head = await status.HEAD();
  assert.equal(head.status, 200);
});

test("Empfangs-Adresse nimmt nichts an: 501 statt 200 oder 404", async () => {
  for (const handler of [empfang.POST, empfang.GET]) {
    const res = await handler();
    assert.equal(res.status, 501);
    assert.match(await res.text(), /noch nicht umgesetzt/);
  }
});

test("beide Adressen sind ohne Session erreichbar, ein Nachbarpfad nicht", () => {
  assert.equal(istOeffentlich("/api/webhooks/coros"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/status"), true);
  assert.equal(istOeffentlich("/api/webhooks/coros/status/"), true);
  assert.equal(istOeffentlich("/api/webhooks/corosx"), false);
  assert.equal(istOeffentlich("/api/webhooks/coros/irgendwas"), false);
});
