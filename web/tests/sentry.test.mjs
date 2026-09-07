/**
 * Sentry ist vorbereitet, aber ohne SENTRY_DSN inaktiv — und was rausgeht,
 * traegt keine Gesundheitsdaten.
 *
 * ── ZWEI ZUSAGEN ───────────────────────────────────────────────────────────
 * 1. Ohne die Variable passiert NICHTS: kein init, kein Versand. Das ist die
 *    Verriegelung, die jeder externe Dienst in diesem Projekt hat.
 * 2. Ein Fehlerbericht ist ein Datenabfluss an einen Dritten. Diese App
 *    traegt Gesundheitsdaten (Art. 9) und Chat-Inhalte — der Filter
 *    (lib/sentryFilter.ts) ist deshalb rein und wird hier gegen die Felder
 *    geprueft, die in einem echten Ereignis vorkommen.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { bereinigeEreignis, bereinigeWerte, SENSIBEL } = await import("../lib/sentryFilter.ts");
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("ohne SENTRY_DSN wird nichts initialisiert", async (t) => {
  for (const datei of ["../sentry.server.config.ts", "../sentry.edge.config.ts"]) {
    await t.test(`${datei}: init steht hinter der Variable`, () => {
      const s = lies(datei);
      const init = s.indexOf("Sentry.init(");
      const riegel = s.indexOf("if (process.env.SENTRY_DSN)");
      assert.ok(riegel >= 0, "der Riegel fehlt");
      assert.ok(init > riegel, "Sentry.init steht VOR dem Riegel");
      assert.match(s, /beforeSend: \(ereignis\) => bereinigeEreignis\(ereignis\)/, "der Filter haengt nicht am Versand");
      assert.match(s, /sendDefaultPii: false/);
      assert.match(s, /tracesSampleRate: 0/);
    });
  }

  await t.test("instrumentation.ts verdrahtet nur ueber die Konfigurationsdateien", () => {
    const s = lies("../instrumentation.ts");
    assert.match(s, /import\("\.\/sentry\.server\.config"\)/);
    assert.match(s, /export const onRequestError = Sentry\.captureRequestError;/);
    assert.ok(!s.includes("Sentry.init("), "instrumentation.ts darf nicht selbst initialisieren — sonst umgeht es den Riegel");
  });

  await t.test("kein NEXT_PUBLIC_SENTRY_DSN — der Client ist bewusst noch nicht dabei", () => {
    // Kommentare duerfen den spaeteren Schritt benennen; Code nicht.
    for (const datei of ["../instrumentation.ts", "../sentry.server.config.ts", "../lib/sentryFilter.ts"]) {
      const code = lies(datei)
        .split("\n")
        .filter((z) => !/^\s*(\/\/|\*|\/\*)/.test(z))
        .join("\n");
      assert.ok(!code.includes("NEXT_PUBLIC_"), `${datei} liest eine oeffentliche Variable`);
    }
  });
});

test("der Filter entfernt, was nicht raus darf", async (t) => {
  const ereignis = {
    message: "Planerstellung fehlgeschlagen",
    request: {
      url: "https://sniixx.com/api/cron/activity-check?secret=abc",
      method: "GET",
      query_string: "secret=abc",
      data: { schlafStunden: 6.5, notiz: "geheim" },
      cookies: { "sb-access-token": "x" },
      headers: { authorization: "Bearer x", cookie: "a=b", "user-agent": "curl", "x-forwarded-for": "1.2.3.4" },
    },
    user: { id: "u1", email: "a@b.ch", ip_address: "1.2.3.4", username: "fynn" },
    extra: { hrv: 55, ruhepuls: 48, athletId: "u1", chatVerlauf: ["hi"], stufe: 3 },
    contexts: { athlet: { gewichtKg: 70, sportart: "laufen" } },
    tags: { route: "/plan", zyklusTag: "12" },
    breadcrumbs: [
      { category: "fetch", data: { url: "/api/coach", body: { message: "…" } }, message: "x".repeat(400) },
      { category: "console", message: "kurz" },
    ],
  };
  const e = bereinigeEreignis(ereignis);

  await t.test("die Anfrage behaelt Route und Methode, verliert alles Persoenliche", () => {
    assert.equal(e.request.url, "https://sniixx.com/api/cron/activity-check");
    assert.equal(e.request.method, "GET");
    assert.equal("data" in e.request, false);
    assert.equal("cookies" in e.request, false);
    assert.equal("query_string" in e.request, false);
    assert.deepEqual(e.request.headers, { "user-agent": "curl" });
  });

  await t.test("vom Nutzer bleibt nur die Kennung", () => {
    assert.deepEqual(e.user, { id: "u1" });
  });

  await t.test("Gesundheits- und Chatfelder sind ersetzt, harmlose bleiben", () => {
    assert.equal(e.extra.hrv, "[entfernt]");
    assert.equal(e.extra.ruhepuls, "[entfernt]");
    assert.equal(e.extra.chatVerlauf, "[entfernt]");
    assert.equal(e.extra.athletId, "u1");
    assert.equal(e.extra.stufe, 3);
    assert.equal(e.contexts.athlet.gewichtKg, "[entfernt]");
    assert.equal(e.contexts.athlet.sportart, "laufen");
    assert.equal(e.tags.zyklusTag, "[entfernt]");
    assert.equal(e.tags.route, "/plan");
  });

  await t.test("Breadcrumbs verlieren Anhaenge und werden gekuerzt", () => {
    assert.equal(e.breadcrumbs[0].data.body, "[entfernt]");
    assert.ok(e.breadcrumbs[0].message.length <= 201);
    assert.equal(e.breadcrumbs[1].message, "kurz");
  });

  await t.test("die Meldung selbst bleibt — sonst waere der Bericht wertlos", () => {
    assert.equal(e.message, "Planerstellung fehlgeschlagen");
  });

  await t.test("das Original wird nicht veraendert", () => {
    assert.equal(ereignis.extra.hrv, 55);
    assert.equal(ereignis.user.email, "a@b.ch");
  });
});

test("die Feldnamen-Regel trifft die Datentypen dieses Projekts", () => {
  // Aus db/schema.ts und lib/appleHealthPayload.ts — was dort steht, muss
  // hier haengenbleiben.
  for (const n of ["sleepHours", "restingHr", "hrv", "weightKg", "menstrualFlow", "calories", "carbs", "protein", "fat", "vo2max", "bodyBattery", "chatSummary", "messageText", "accessToken", "passwort"]) {
    assert.ok(SENSIBEL.test(n), `${n} rutscht durch`);
  }
  for (const n of ["userId", "route", "sportart", "digest", "status", "dauerMs"]) {
    assert.ok(!SENSIBEL.test(n), `${n} wird faelschlich entfernt`);
  }
  // Rekursion mit Tiefenbegrenzung — ein zyklisches oder sehr tiefes Objekt
  // darf den Versand nicht haengen lassen.
  let tief = { a: 1 };
  for (let i = 0; i < 10; i++) tief = { ebene: tief };
  assert.doesNotThrow(() => bereinigeWerte(tief));
});
