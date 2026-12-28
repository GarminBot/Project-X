// Was vom Marketing-Team in der App geblieben ist (28.12.2026): die Einstellungen-Zeile, der stuendliche
// Lauf /api/cron/stimmen und die Umleitungen der alten Adressen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

process.env.DATABASE_URL ??= "postgres://niemand@127.0.0.1:1/keine";
process.env.CRON_SECRET = "stimmen-test-geheim";

const { saeubere, zusammengefuehrt } = await import("../lib/marketing/einstellungen.ts");
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Speichern laesst Felder stehen, die diese Seite nicht kennt", () => {
  const alt = { aktiv: true, monatsBudget: 500, usdChf: 0.85, konten: { metaSeite: "4711", metaPixel: "777", githubRepo: "a/b" } };
  const zeile = zusammengefuehrt(alt, saeubere({ usdChf: 0.9, eurChf: 0.95, konten: { githubRepo: "c/d" } }));
  assert.equal(zeile.aktiv, true);
  assert.equal(zeile.monatsBudget, 500);
  assert.equal(zeile.usdChf, 0.9);
  assert.equal(zeile.konten.metaSeite, "4711", "ein Konto-Feld des Teams bleibt");
  assert.equal(zeile.konten.githubRepo, "c/d");
  assert.ok(!("metaPixel" in zeile.konten), "ein geleertes Feld ist weg, nicht der alte Wert");
});

test("Speichern haelt eine leere oder kaputte Zeile aus", () => {
  for (const alt of [undefined, null, "kaputt", [], { konten: "kaputt" }]) {
    assert.deepEqual(zusammengefuehrt(alt, saeubere({})).konten, { githubZweig: "main" });
  }
});

test("/api/cron/stimmen laeuft stuendlich, der alte Takt ist weg", () => {
  const pfade = JSON.parse(lies("vercel.json")).crons;
  assert.deepEqual(pfade.filter((c) => /stimmen|marketing/.test(c.path)), [{ path: "/api/cron/stimmen", schedule: "5 * * * *" }]);
  assert.ok(existsSync(new URL("../app/api/cron/stimmen/route.ts", import.meta.url)));
  assert.ok(!existsSync(new URL("../app/api/cron/marketing/route.ts", import.meta.url)));
});

test("/api/cron/stimmen antwortet ohne Geheimnis mit 401 und tut nichts", async () => {
  const { GET } = await import("../app/api/cron/stimmen/route.ts");
  for (const kopf of [{}, { authorization: "Bearer falsch" }]) {
    const res = await GET(new Request("https://app.sniixx.com/api/cron/stimmen?warten=1", { headers: kopf }));
    assert.equal(res.status, 401);
  }
});

test("alte Adressen unter /admin/marketing leiten um, jede auf ihre neue Seite", async () => {
  const { match } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp");
  const { default: config } = await import("../next.config.ts");
  const regeln = await config.redirects();
  const ziel = (pfad) => regeln.find((r) => match(r.source)(pfad))?.destination;
  assert.equal(ziel("/admin/marketing"), "/admin");
  assert.equal(ziel("/admin/marketing/freigaben/abc"), "/admin");
  assert.equal(ziel("/admin/marketing/finanzen"), "/admin/finanzen");
  assert.equal(ziel("/admin/marketing/finanzen/export"), "/admin/finanzen/export");
  assert.equal(ziel("/admin/marketing/einstellungen"), "/admin/einstellungen");
  assert.equal(ziel("/admin/finanzen"), undefined, "die neuen Adressen leiten nicht weiter");
  for (const r of regeln.filter((x) => x.source.startsWith("/admin/marketing"))) assert.equal(r.permanent, false);
});
