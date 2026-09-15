// Jeder Weg ins Konto laeuft ueber lib/app.ts — EINE Variable statt vieler
// Adressen. Ein relativer Link wie href="/login" waere auf der Website ein
// 404, weil die App auf einer anderen Domain laeuft; ein fest getipptes
// "https://sniixx.com/login" bricht beim Wechsel auf app.sniixx.com.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appUrl, registrierenUrl, anmeldenUrl, indexieren, siteUrl } from "../lib/app.ts";
import { alleSeiten, HAUPT_SEITEN, RECHTS_SEITEN } from "../lib/navigation.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

function dateien(dir, endung, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (["node_modules", ".next", "out"].includes(name)) continue;
      dateien(p, endung, aus);
    } else if (endung.test(name)) aus.push(p);
  }
  return aus;
}

const APP_PFADE = ["/login", "/einrichten", "/plan", "/coach", "/profil", "/analytics", "/ernaehrung", "/verbindungen", "/abo", "/admin", "/passwort-neu", "/willkommen", "/tools", "/framework", "/api/"];

test("kein Quelltext verlinkt relativ in die App", () => {
  for (const f of [...dateien(path.join(SITE, "app"), /\.tsx?$/), ...dateien(path.join(SITE, "components"), /\.tsx?$/)]) {
    const roh = readFileSync(f, "utf8");
    for (const p of APP_PFADE) {
      assert.ok(!roh.includes(`href="${p}`), `${path.relative(SITE, f)} verlinkt relativ auf ${p} — das ist auf der Website ein 404`);
    }
    assert.ok(!/https?:\/\/(app\.)?sniixx\.com\/(login|einrichten|plan|coach|abo)/.test(roh), `${path.relative(SITE, f)} traegt die App-Adresse fest — lib/app.ts benutzen`);
  }
});

test("kein Inhaltstext verlinkt relativ in die App", () => {
  for (const f of dateien(path.join(SITE, "content"), /\.md$/)) {
    const roh = readFileSync(f, "utf8");
    for (const p of APP_PFADE) {
      assert.ok(!roh.includes(`](${p}`), `${path.relative(SITE, f)} verlinkt relativ auf ${p}`);
    }
  }
});

test("lib/app.ts: Vorgabe, Bereinigung, Registrierung", () => {
  const alt = { ...process.env };
  try {
    delete process.env.NEXT_PUBLIC_APP_URL;
    assert.equal(appUrl(), "https://sniixx.com");
    assert.equal(registrierenUrl(), "https://sniixx.com/login?neu=1");
    assert.equal(anmeldenUrl(), "https://sniixx.com/login");
    process.env.NEXT_PUBLIC_APP_URL = "app.sniixx.com/";
    assert.equal(appUrl(), "https://app.sniixx.com", "Schema ergaenzt, Schraegstrich weg");
    process.env.NEXT_PUBLIC_APP_URL = "nicht eine adresse";
    assert.equal(appUrl(), "https://sniixx.com", "Unlesbares faellt auf die Vorgabe");
    delete process.env.NEXT_PUBLIC_SITE_INDEXIEREN;
    assert.equal(indexieren(), false, "ohne Variable: nicht indexieren");
    process.env.NEXT_PUBLIC_SITE_INDEXIEREN = "1";
    assert.equal(indexieren(), true);
    process.env.NEXT_PUBLIC_SITE_URL = "https://neu.sniixx.com";
    assert.equal(siteUrl(), "https://neu.sniixx.com");
  } finally {
    process.env = alt;
  }
});

test("jede Seite der Navigation existiert als Route", () => {
  for (const s of [...HAUPT_SEITEN, ...RECHTS_SEITEN]) {
    const seite = path.join(SITE, "app", s.pfad.replace(/^\//, ""), "page.tsx");
    assert.ok(statSync(seite).isFile(), `${s.pfad} steht in der Navigation, aber ${path.relative(SITE, seite)} fehlt`);
  }
  assert.ok(alleSeiten().some((s) => s.pfad === "/"));
  const pfade = alleSeiten().map((s) => s.pfad);
  assert.equal(new Set(pfade).size, pfade.length, "doppelter Pfad in der Navigation");
});
