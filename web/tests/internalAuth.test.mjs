// Interne Routen haben ein eigenes Geheimnis, und das steht nie in der URL.
//
// Der Befund (05.09.2026): CRON_SECRET sicherte die Cron-Routen (per URL vom
// externen Dienst aufgerufen, Query-Parameter noetig) UND die internen Routen,
// die eine fremde userId entgegennehmen. Der Query-Weg landet in Logs. Diese
// Tests halten fest, dass die beiden Welten getrennt sind — und dass niemand
// die Trennung durch einen von Hand gebauten Header wieder aufhebt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const { istInternerAufruf, internerAuthHeader } = await import("../lib/internalAuth.ts");
const { isAuthorizedCronCall } = await import("../lib/cronAuth.ts");
const WURZEL = fileURLToPath(new URL("..", import.meta.url));

const intern = (auth, query = "") =>
  new Request(`https://beispiel.invalid/api/internal/plan-regenerate${query}`, {
    method: "POST",
    headers: auth ? { authorization: auth } : {},
  });
const cron = (auth, query = "") =>
  new Request(`https://beispiel.invalid/api/cron/activity-check${query}`, {
    headers: auth ? { authorization: auth } : {},
  });

test("mit INTERNAL_SECRET: nur das eigene Geheimnis, nur als Bearer", () => {
  process.env.INTERNAL_SECRET = "intern-xyz";
  process.env.CRON_SECRET = "cron-abc";
  assert.equal(istInternerAufruf(intern("Bearer intern-xyz")), true);
  assert.equal(istInternerAufruf(intern("Bearer cron-abc")), false, "das Cron-Geheimnis oeffnet die internen Routen nicht mehr");
  assert.equal(istInternerAufruf(intern(null, "?secret=intern-xyz")), false, "der Query-Weg zaehlt hier NIE");
  assert.equal(istInternerAufruf(intern("Bearer intern-xy")), false, "ein Praefix reicht nicht");
  assert.equal(istInternerAufruf(intern("intern-xyz")), false, "ohne Bearer-Schema nicht");
  assert.equal(istInternerAufruf(intern(null)), false);
});

test("ohne INTERNAL_SECRET: Rueckfall auf CRON_SECRET — der Query-Weg bleibt trotzdem zu", () => {
  delete process.env.INTERNAL_SECRET;
  process.env.CRON_SECRET = "cron-abc";
  assert.equal(istInternerAufruf(intern("Bearer cron-abc")), true, "sonst waere der Deploy vor dem Setzen der Variable ein stiller Ausfall");
  assert.equal(istInternerAufruf(intern(null, "?secret=cron-abc")), false);
});

test("ohne beides: alles zu, auch mit leerem Bearer", () => {
  delete process.env.INTERNAL_SECRET;
  delete process.env.CRON_SECRET;
  assert.equal(istInternerAufruf(intern("Bearer ")), false);
  assert.equal(istInternerAufruf(intern("Bearer undefined")), false);
  assert.equal(istInternerAufruf(intern(null)), false);
});

test("Aufrufer und Pruefer nutzen dasselbe Geheimnis", () => {
  process.env.INTERNAL_SECRET = "intern-xyz";
  const req = new Request("https://beispiel.invalid/api/internal/proactive", { method: "POST", headers: internerAuthHeader() });
  assert.equal(istInternerAufruf(req), true);
  delete process.env.INTERNAL_SECRET;
  process.env.CRON_SECRET = "cron-abc";
  const req2 = new Request("https://beispiel.invalid/api/internal/proactive", { method: "POST", headers: internerAuthHeader() });
  assert.equal(istInternerAufruf(req2), true, "auch im Rueckfall passen beide Seiten zusammen");
});

test("die Cron-Routen erlauben den Query-Weg weiterhin — der externe Dienst braucht ihn", () => {
  process.env.CRON_SECRET = "cron-abc";
  process.env.INTERNAL_SECRET = "intern-xyz";
  assert.equal(isAuthorizedCronCall(cron(null, "?secret=cron-abc")), true);
  assert.equal(isAuthorizedCronCall(cron("Bearer cron-abc")), true);
  assert.equal(isAuthorizedCronCall(cron("Bearer intern-xyz")), false, "das interne Geheimnis oeffnet die Cron-Routen nicht");
  assert.equal(isAuthorizedCronCall(cron(null, "?secret=cron-ab")), false);
});

test("Waechter: jede interne Route prueft ueber istInternerAufruf oder requireAdmin, keine ueber den Cron-Pruefer", () => {
  const dir = join(WURZEL, "app", "api", "internal");
  const routen = readdirSync(dir).map((n) => join(dir, n, "route.ts"));
  assert.ok(routen.length >= 3, "es gibt mindestens drei interne Routen");
  for (const r of routen) {
    const src = readFileSync(r, "utf8").replace(/\/\/.*$/gm, "");
    const name = r.slice(WURZEL.length);
    assert.match(src, /istInternerAufruf\(|requireAdmin\(/, `${name}: keine interne Zugangspruefung`);
    assert.doesNotMatch(src, /isAuthorizedCronCall/, `${name}: der Cron-Pruefer erlaubt den Query-Weg — hier verboten`);
    assert.doesNotMatch(src, /process\.env\.CRON_SECRET/, `${name}: liest das Cron-Geheimnis direkt statt ueber lib/internalAuth.ts`);
  }
});

test("Waechter: kein Aufrufer baut den Bearer-Header selbst aus CRON_SECRET", () => {
  const aufrufer = ["lib/plan.ts", "lib/proactive.ts", "app/api/cron/activity-check/route.ts"];
  for (const a of aufrufer) {
    const src = readFileSync(join(WURZEL, a), "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(src, /Bearer \$\{process\.env\.CRON_SECRET/, `${a}: Header von Hand gebaut — internerAuthHeader() nehmen`);
    assert.match(src, /internerAuthHeader\(\)/, `${a}: ruft keine interne Route ueber internerAuthHeader()`);
  }
});
