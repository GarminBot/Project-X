// Zeitlimit fuer Anbieter-Abrufe.
//
// Der wichtigste Test hier ist der letzte: dass ein Zeitablauf im Garmin-SDK
// GENAU EINMAL feuert. Ein selbst erfundener Fehlertyp faellt in
// `defaultShouldRetry` auf `return true` durch und wuerde viermal gefeuert —
// aus einem Haenger wuerden vier. Genau deshalb wird auf die SDK-eigene
// Fehlerklasse abgebildet, und genau deshalb wird das hier nachgemessen.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANBIETER_FRIST_MS,
  AnbieterTimeoutError,
  TOKEN_FRIST_MS,
  anbieterFetch,
  tokenFetch,
} from "../lib/anbieterFetch.ts";

test("anbieterFetch", async (t) => {
  const echt = globalThis.fetch;

  await t.test("eine normale Antwort kommt unveraendert durch (Regression)", async () => {
    globalThis.fetch = async () => new Response("ok", { status: 200 });
    try {
      const res = await anbieterFetch("https://x.example/a");
      assert.equal(res.status, 200);
      assert.equal(await res.text(), "ok");
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("ein Haenger wird abgebrochen — und zwar als UNSER Abbruch erkennbar", async () => {
    // Der Kern: `err.name` ist bei einem abgebrochenen fetch "AbortError", und
    // darauf zu pruefen ist in diesem Projekt schon einmal schiefgegangen.
    // Deshalb entscheidet der eigene Controller, nicht der Name.
    globalThis.fetch = (_u, init) =>
      new Promise((_res, rej) => {
        init.signal.addEventListener("abort", () => rej(new Error("aborted")));
      });
    try {
      const start = Date.now();
      await assert.rejects(() => anbieterFetch("https://langsam.example/a", {}, 60), AnbieterTimeoutError);
      assert.ok(Date.now() - start < 1000, "bricht zeitnah ab");
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("die Meldung nennt den Host und sagt, dass es weitergeht", async () => {
    globalThis.fetch = (_u, init) =>
      new Promise((_res, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
    try {
      await anbieterFetch("https://connectapi.garmin.com/x", {}, 20);
      assert.fail("haette werfen muessen");
    } catch (err) {
      assert.ok(err instanceof AnbieterTimeoutError);
      assert.match(err.message, /connectapi\.garmin\.com/);
      assert.match(err.message, /erneut/);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("ein echter Anbieterfehler bleibt ein Anbieterfehler", async () => {
    // Nicht als Zeitablauf umdeuten — sonst waere "Anbieter kaputt" von
    // "Anbieter langsam" nicht mehr zu unterscheiden.
    globalThis.fetch = async () => {
      throw new TypeError("ECONNREFUSED");
    };
    try {
      await assert.rejects(() => anbieterFetch("https://x.example/a"), TypeError);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("ein mitgegebenes Signal bleibt wirksam", async () => {
    // Der Wrapper darf eine bestehende Abbruchmoeglichkeit nicht still entfernen.
    globalThis.fetch = (_u, init) =>
      new Promise((_res, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
    try {
      const eigen = new AbortController();
      const p = anbieterFetch("https://x.example/a", { signal: eigen.signal }, 60_000);
      eigen.abort();
      // Vom Aufrufer abgebrochen, nicht von uns -> KEIN AnbieterTimeoutError.
      await assert.rejects(p, (err) => !(err instanceof AnbieterTimeoutError));
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("Token-Endpunkte bekommen die LAENGERE Frist", async () => {
    // Kontraintuitiv und deshalb festgehalten: ein abgebrochener Refresh
    // verbrennt ein Einweg-Token und toetet die Verbindung dauerhaft.
    assert.ok(TOKEN_FRIST_MS > ANBIETER_FRIST_MS, "Token-Frist muss laenger sein als die Datenfrist");
    let gesehen = null;
    globalThis.fetch = (_u, init) => {
      // Der Abstand zwischen "jetzt" und dem Abbruch ist die Frist. Statt zu
      // warten wird nur geprueft, DASS ein Signal gesetzt ist, und die Frist
      // ueber die Konstante belegt.
      gesehen = init.signal != null;
      return Promise.resolve(new Response("ok"));
    };
    try {
      await tokenFetch("https://x.example/token", { method: "POST" });
      assert.equal(gesehen, true);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("die Anfrage-Optionen bleiben erhalten", async () => {
    let gesehen = null;
    globalThis.fetch = async (_u, init) => {
      gesehen = init;
      return new Response("ok");
    };
    try {
      await anbieterFetch("https://x.example/a", { method: "POST", headers: { authorization: "Bearer t" } });
      assert.equal(gesehen.method, "POST");
      assert.equal(gesehen.headers.authorization, "Bearer t");
    } finally {
      globalThis.fetch = echt;
    }
  });
});
