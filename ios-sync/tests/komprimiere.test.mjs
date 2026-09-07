// gzip fuer den Upload (src/komprimiere.ts) — Rundlauf gegen Nodes zlib, das
// auch der Server benutzt, und die Groessenordnung der Ersparnis.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";

const { gzipJson, istGzip } = await import("../src/komprimiere.ts");

test("Rundlauf: was fflate packt, liest zlib wieder — byte-gleich", () => {
  const batch = { app: { version: "0.1.0" }, samples: [{ uuid: "A", type: "HKQuantityTypeIdentifierHeartRate", value: 61.5, start: "2026-09-05T06:00:00.000Z" }], umlaut: "Zürich – Ærø" };
  const bytes = gzipJson(batch);
  assert.ok(istGzip(bytes), "Magic Bytes 1f 8b — daran erkennt der Server das Format");
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(bytes)).toString("utf8")), batch);
});

test("ein Stueck mit 2000 Werten schrumpft auf einen Bruchteil", () => {
  const samples = Array.from({ length: 2000 }, (_, i) => ({
    uuid: `6F1A2B3C-${String(i).padStart(4, "0")}-4C5D-8E9F-0A1B2C3D4E5F`,
    type: "HKQuantityTypeIdentifierActiveEnergyBurned",
    start: new Date(1_757_000_000_000 + i * 60_000).toISOString(),
    end: new Date(1_757_000_000_000 + i * 60_000 + 59_000).toISOString(),
    value: Math.round(Math.sin(i) * 100) / 100 + 1,
    unit: "kcal",
    sourceBundle: "com.apple.health.116C1D90-92C8-4827-A61F-6215D2A5A24D",
    sourceName: "Apple Watch von Fynn",
    device: "Apple Watch",
    metadata: null,
  }));
  const roh = Buffer.byteLength(JSON.stringify({ samples }));
  const gepackt = gzipJson({ samples }).length;
  assert.ok(gepackt < roh / 6, `${gepackt} von ${roh} Bytes — erwartet unter einem Sechstel`);
});

test("istGzip: leer, zu kurz und Klartext sind kein gzip", () => {
  assert.equal(istGzip(new Uint8Array()), false);
  assert.equal(istGzip(new Uint8Array([0x1f])), false);
  assert.equal(istGzip(new TextEncoder().encode('{"a":1}')), false);
});
