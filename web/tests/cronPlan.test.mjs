// vercel.json und die Cron-Routen passen zusammen — seit dem Pro-Tarif ohne
// Attrappen.
//
// ── WARUM ES DIE ATTRAPPEN GAB ─────────────────────────────────────────────
// Vercels Hobby-Tarif liess jeden Cron-Job nur einmal taeglich laufen, und ein
// haeufigerer Ausdruck brach beim Deploy das GESAMTE Projekt. Wer dreimal am
// Tag planen wollte, brauchte drei Routen mit eigenem Pfad
// (plan-review, -2, -3), die dieselbe Funktion re-exportierten. Sechs der
// zehn Eintraege waren solche Attrappen.
//
// Mit Pro sind echte Intervalle erlaubt. Dieser Test haelt fest, dass die
// Attrappen nicht zurueckkommen, dass jeder Eintrag auf eine existierende
// Route zeigt, und dass die Vercel-Route des Takts ihren eigenen Pfad behaelt
// — daran unterscheidet activity-check, wer angeklopft hat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const wurzel = new URL("../", import.meta.url);
const vercel = JSON.parse(readFileSync(new URL("vercel.json", wurzel), "utf8"));
const routen = readdirSync(new URL("app/api/cron/", wurzel));

test("jeder Cron-Eintrag zeigt auf eine Route, die es gibt", () => {
  for (const c of vercel.crons) {
    const name = c.path.replace(/^\/api\/cron\//, "");
    assert.ok(existsSync(new URL(`app/api/cron/${name}/route.ts`, wurzel)), `${c.path} hat keine Route`);
    assert.match(c.schedule, /^(\*\/\d+|\d+) (\*|[\d,]+) \* \* \*$/, `${c.path}: ${c.schedule} ist kein getragener Ausdruck`);
  }
});

test("keine Attrappen mehr — weder als Route noch als Eintrag", () => {
  for (const r of routen) {
    assert.doesNotMatch(r, /-\d$/, `${r}: nummerierte Zweitroute — auf Pro ist das ein Intervall, keine Route`);
    assert.notEqual(r, "activity-check-daily", "heisst jetzt activity-check-vercel");
  }
  const pfade = vercel.crons.map((c) => c.path);
  assert.equal(new Set(pfade).size, pfade.length, "doppelter Pfad in vercel.json");
});

test("mehrere Zeiten am Tag stehen in EINEM Ausdruck", () => {
  const plan = vercel.crons.find((c) => c.path === "/api/cron/plan-review");
  const morgen = vercel.crons.find((c) => c.path === "/api/cron/morning-briefing");
  assert.ok(plan && morgen, "plan-review und morning-briefing fehlen");
  // Dieselben Zeiten wie die frueheren drei Routen — nur ohne Attrappen.
  assert.equal(plan.schedule, "30 3,11,19 * * *");
  assert.equal(morgen.schedule, "0 6,9,10 * * *");
});

test("Vercels Takt-Route behaelt ihren eigenen Pfad", async (t) => {
  await t.test("activity-check-vercel ist ein reiner Re-Export mit Literalen", () => {
    const s = readFileSync(new URL("app/api/cron/activity-check-vercel/route.ts", wurzel), "utf8");
    assert.match(s, /export \{ GET \} from "\.\.\/activity-check\/route";/);
    // runtime und maxDuration muessen statisch lesbare Literale sein — ein
    // Re-Export laesst den Build fehlschlagen.
    assert.match(s, /export const runtime = "nodejs";/);
    assert.match(s, /export const maxDuration = \d+;/);
  });

  await t.test("und activity-check erkennt beide Endungen — die alte und die neue", () => {
    // Ein noch laufender alter "-daily"-Eintrag darf nicht als externer Tick
    // zaehlen, sonst saehe ein Ausfall des externen Dienstes wie Normalbetrieb aus.
    const s = readFileSync(new URL("app/api/cron/activity-check/route.ts", wurzel), "utf8");
    const m = s.match(/const vercelTick = (.+);/);
    assert.ok(m, "vercelTick nicht gefunden");
    const erkennt = new Function("pathname", `return ${m[1].replace("new URL(anfrageUrl).pathname", "pathname")};`);
    assert.equal(erkennt("/api/cron/activity-check-vercel"), true);
    assert.equal(erkennt("/api/cron/activity-check-daily"), true);
    assert.equal(erkennt("/api/cron/activity-check"), false);
  });

  await t.test("Vercel ruft die eigene Route, nicht den externen Pfad", () => {
    const pfade = vercel.crons.map((c) => c.path);
    assert.ok(pfade.includes("/api/cron/activity-check-vercel"));
    assert.ok(!pfade.includes("/api/cron/activity-check"), "der externe Pfad gehoert dem externen Dienst");
  });
});

test("maxDuration bleibt innerhalb dessen, was Pro mit Fluid compute zulaesst", () => {
  // 800 s ist Vercels Obergrenze auf Pro. Auf Hobby (300) bricht ein Build mit
  // 800 ab — gewollt, siehe app/api/internal/plan-regenerate/route.ts.
  const dateien = [];
  const gehe = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const u = new URL(e.name + (e.isDirectory() ? "/" : ""), dir);
      if (e.isDirectory()) gehe(u);
      else if (e.name === "route.ts" || e.name === "page.tsx") dateien.push(u);
    }
  };
  gehe(new URL("app/", wurzel));
  let geprueft = 0;
  for (const u of dateien) {
    const m = readFileSync(u, "utf8").match(/export const maxDuration = (\d+);/);
    if (!m) continue;
    geprueft++;
    assert.ok(Number(m[1]) <= 800, `${u.pathname}: maxDuration ${m[1]} liegt ueber 800`);
  }
  assert.ok(geprueft >= 10, "es wurden verdaechtig wenige Routen gefunden");
  // Der vollstaendige Plan-Neuaufbau bekommt den vollen Deckel.
  for (const p of ["app/api/internal/plan-regenerate/route.ts", "app/api/cron/plan-review/route.ts"]) {
    assert.match(readFileSync(new URL(p, wurzel), "utf8"), /export const maxDuration = 800;/, p);
  }
});
