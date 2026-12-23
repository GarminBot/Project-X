// merkeNutzung (lib/mcp/oauthRepo.ts) loggte bei einem Fehlschlag nur
// "Failed query: …" — die Ursache aus der Datenbank fehlte (Chlauslauf-Audit,
// 01.12.2026). Gegen die lokale Datenbank mit einer kaputten Kennung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen eine lokale Datenbank");

const { merkeNutzung } = await import("../lib/mcp/oauthRepo.ts");

test("merkeNutzung: die Logzeile nennt die Ursache, nicht nur «Failed query»", async () => {
  const zeilen = [];
  const alt = console.error;
  console.error = (...a) => zeilen.push(a.map(String).join(" "));
  try {
    await merkeNutzung("xyz");
  } finally {
    console.error = alt;
  }
  // Node schreibt seine Warnungen («(node:123) …») auch ueber console.error. Unter Last fiel die zum
  // Modultyp in dieses Fenster, und der Test zaehlte zwei Zeilen (23.12.2026).
  const eigene = zeilen.filter((z) => !/^\(node:\d+\)/.test(z));
  assert.equal(eigene.length, 1, `wirft nie, loggt einmal: ${zeilen.join(" || ")}`);
  // Die Ursache (Text der Datenbank) steht vor dem aeusseren "Failed query".
  assert.ok(!eigene[0].startsWith("[MCP] Nutzung nicht vermerkt: Failed query"), `die Ursache fehlt: ${eigene[0]}`);
  assert.ok(eigene[0].indexOf(" — Failed query") > "[MCP] Nutzung nicht vermerkt: ".length, eigene[0]);
  assert.match(eigene[0], /Failed query/, "der aeussere Text bleibt dabei");
});
