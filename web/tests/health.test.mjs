// /api/health: die Adresse fuer das Uptime-Monitoring.
//
// Zusagen: 503 NUR bei toter Datenbank; ein toter Hintergrund-Takt ist
// "eingeschraenkt" mit 200; die Adresse ist ohne Sitzung erreichbar; im Rumpf
// steht kein Geheimnis und die Antwort wird nie zwischengespeichert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bewerteHealth } from "../lib/health.ts";
import { istOeffentlich } from "../lib/oeffentlichePfade.ts";

test("Bewertung: nur die Datenbank entscheidet ueber 503", () => {
  const basis = { dbMs: 12, taktGrenzeMin: 60, version: "abc1234 (main)" };
  const gut = bewerteHealth({ ...basis, dbOk: true, taktAlterMin: 7 });
  assert.equal(gut.status, "ok");
  assert.equal(gut.http, 200);
  assert.equal(gut.takt.ok, true);

  const taktTot = bewerteHealth({ ...basis, dbOk: true, taktAlterMin: 61 });
  assert.equal(taktTot.status, "eingeschraenkt", "toter Takt ist kein Ausfall der App");
  assert.equal(taktTot.http, 200, "der Uptime-Dienst darf bei totem Takt NICHT alarmieren — das tut der Watchdog");
  assert.equal(taktTot.takt.ok, false);

  const nieGetickt = bewerteHealth({ ...basis, dbOk: true, taktAlterMin: null });
  assert.equal(nieGetickt.status, "eingeschraenkt");
  assert.equal(nieGetickt.takt.alterMin, null);

  const dbTot = bewerteHealth({ ...basis, dbOk: false, dbMs: 5001, taktAlterMin: 3 });
  assert.equal(dbTot.status, "ausfall");
  assert.equal(dbTot.http, 503);
  assert.equal(dbTot.db.ok, false);

  const genauAnDerGrenze = bewerteHealth({ ...basis, dbOk: true, taktAlterMin: 60 });
  assert.equal(genauAnDerGrenze.status, "ok", "die Grenze selbst gilt noch als frisch (wie im Watchdog)");
});

test("die Adresse ist oeffentlich, ihre Nachbarn nicht", () => {
  assert.equal(istOeffentlich("/api/health"), true);
  assert.equal(istOeffentlich("/api/health/"), true, "der Proxy laeuft VOR Nexts Trailing-Slash-Umleitung");
  for (const nachbar of ["/api/healthx", "/api/health/db", "/api/healt", "/health"]) {
    assert.equal(istOeffentlich(nachbar), false, `${nachbar} muss geschuetzt bleiben`);
  }
});

// ── Die Route selbst, gegen die lokale Datenbank ───────────────────────────

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test spricht eine Datenbank an — nur gegen eine lokale.");
}

const route = await import("../app/api/health/route.ts");

test("GET antwortet mit 200, no-store und ohne Geheimnisse; HEAD ohne Rumpf", async () => {
  const res = await route.GET();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store", "ein Gesundheitsstand gehoert in keinen Zwischenspeicher");
  const body = await res.json();
  assert.equal(body.db.ok, true);
  assert.equal(typeof body.db.ms, "number");
  assert.ok(["ok", "eingeschraenkt"].includes(body.status));
  assert.equal(typeof body.takt.grenzeMin, "number");
  const text = JSON.stringify(body);
  // Kein Verbindungsstring, kein Schluessel, kein Hostname, keine Zeilenzahl.
  assert.doesNotMatch(text, /postgres|supabase|password|secret|sk_|Bearer|localhost/i, `Geheimnis im Rumpf: ${text}`);
  assert.equal(Object.keys(body).sort().join(","), "db,http,status,takt,version,zeit", "der Rumpf hat genau die dokumentierten Felder");

  const head = await route.HEAD();
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});
