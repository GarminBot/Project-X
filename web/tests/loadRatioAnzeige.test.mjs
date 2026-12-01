// Ein Konto mit genau einer Einheit: die Load Ratio ist «noch nicht
// aussagekräftig» (acwrTragfaehigAus, lib/injuryKriterien.ts) — dann steht
// keine Zahl und kein voller Balken daneben (Chlauslauf-Audit, 01.12.2026).
// Vorher zeigten Dashboard und /analytics «4.00» mit vollem Balken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const WEB = new URL("..", import.meta.url);
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("der Balken ohne Wert: «—» statt einer Zahl, kein Messbalken", () => {
  const html = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/loadRatioAnzeigeRender.mjs"], { cwd: WEB, encoding: "utf8" }));
  assert.match(html.mit, /4\.00/);
  assert.match(html.mit, /role="meter"/);
  assert.doesNotMatch(html.ohne, /4\.00/);
  assert.doesNotMatch(html.ohne, /role="meter"/, "ohne Wert ist der Balken leer");
  assert.match(html.ohne, />—</);
});

test("Verdrahtung: Dashboard und Analyse geben ohne tragfaehige Grundlast keine Zahl weiter", () => {
  const dash = lies("app/page.tsx");
  assert.match(dash, /wert: acwr > 0 \? \(acwrOk \? acwr\.toFixed\(2\) : "—"\) : null,/, "das Dashboard zeigt die Zahl trotzdem");
  const heute = lies("components/analytics/klartext/Heute.tsx");
  assert.match(heute, /wert=\{acwrTragfaehig \? acwr : null\}/, "/analytics zeigt die Zahl trotzdem");
  assert.match(lies("app/analytics/page.tsx"), /acwrTragfaehig=\{acwrOk\}/);
});
