// Sprachnachricht aus dem Web-Chat: die Pruefung vor der Transkription und
// der Weg durch die Route — ohne Netz (fetch abgefangen), ohne Sitzung.
//
// Die Fachlogik liegt in lib/sprachnachrichtWeb.ts, damit sie hier ohne
// Cookies pruefbar ist; die Route selbst wird nur auf das Eine geprueft, das
// sie ohne Sitzung tun darf: ablehnen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  const i = zeile.indexOf("=");
  if (i < 0) continue;
  const name = zeile.slice(0, i).trim();
  if (!process.env[name]) process.env[name] = zeile.slice(i + 1).trim().replace(/^"|"$/g, "");
}
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "test-key";
process.env.SESSION_SECRET ??= "test-session-secret";
delete process.env.OPENROUTER_PROVIDER;
delete process.env.COACH_TRANSKRIPTIONS_MODELL;

const { verarbeiteSprachnachricht } = await import("../lib/sprachnachrichtWeb.ts");
const { POST } = await import("../app/api/coach/sprachnachricht/route.ts");
const { TRANSKRIPTION } = await import("../lib/llm/modelle.ts");
const { MAX_WEB_AUFNAHME_BYTES } = await import("../lib/sprachAufnahme.ts");

const USER = randomUUID();
const echtesFetch = globalThis.fetch;

const antwort = (text) =>
  new Response(
    JSON.stringify({
      id: "gen-test",
      model: TRANSKRIPTION,
      provider: "Google",
      choices: [{ message: { role: "assistant", content: text }, finish_reason: "stop" }],
      usage: { prompt_tokens: 400, completion_tokens: 40, cost: 0.0001 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

async function mitNetz(text, arbeit) {
  const aufrufe = [];
  globalThis.fetch = async (url, init) => {
    aufrufe.push({ url: String(url), rumpf: init?.body ? JSON.parse(init.body) : null });
    return antwort(text);
  };
  try {
    return { ergebnis: await arbeit(), aufrufe };
  } finally {
    globalThis.fetch = echtesFetch;
  }
}

/** Ein Formular, wie components/SprachAufnahme.tsx es abschickt. */
function formular({ typ = "audio/webm;codecs=opus", name = "aufnahme.webm", groesse = 20_000, dauer = 12 } = {}) {
  const fd = new FormData();
  fd.append("audio", new File([new Uint8Array(groesse)], name, { type: typ }), name);
  fd.append("dauer", String(dauer));
  return fd;
}

test("Absagen VOR der Transkription — jede ohne Netz", async (t) => {
  await t.test("kein Anhang -> 400", async () => {
    const { ergebnis, aufrufe } = await mitNetz("x", () => verarbeiteSprachnachricht(USER, new FormData()));
    assert.equal(ergebnis.status, 400);
    assert.equal(aufrufe.length, 0);
  });
  await t.test("unbekanntes Format -> 415 mit dem Format", async () => {
    const { ergebnis, aufrufe } = await mitNetz("x", () =>
      verarbeiteSprachnachricht(USER, formular({ typ: "audio/midi", name: "song.mid" })),
    );
    assert.equal(ergebnis.status, 415);
    assert.match(ergebnis.body.meldung, /audio\/midi/);
    assert.equal(aufrufe.length, 0);
  });
  await t.test("zu lang -> 413", async () => {
    const { ergebnis, aufrufe } = await mitNetz("x", () => verarbeiteSprachnachricht(USER, formular({ dauer: 600 })));
    assert.equal(ergebnis.status, 413);
    assert.match(ergebnis.body.meldung, /5 Minuten/);
    assert.equal(aufrufe.length, 0);
  });
  await t.test("zu gross -> 413", async () => {
    const { ergebnis, aufrufe } = await mitNetz("x", () =>
      verarbeiteSprachnachricht(USER, formular({ groesse: MAX_WEB_AUFNAHME_BYTES + 1 })),
    );
    assert.equal(ergebnis.status, 413);
    assert.equal(aufrufe.length, 0);
  });
  await t.test("praktisch leer -> 422", async () => {
    const { ergebnis, aufrufe } = await mitNetz("x", () => verarbeiteSprachnachricht(USER, formular({ groesse: 10 })));
    assert.equal(ergebnis.status, 422);
    assert.equal(aufrufe.length, 0);
  });
});

test("Chrome-Aufnahme (webm/opus) und Safari-Aufnahme (mp4) werden transkribiert", async (t) => {
  await t.test("webm: der Request traegt input_audio mit format webm", async () => {
    const { ergebnis, aufrufe } = await mitNetz("Ich bin heute 45 Minuten gelaufen.", () =>
      verarbeiteSprachnachricht(USER, formular()),
    );
    assert.equal(ergebnis.status, 200);
    assert.deepEqual(ergebnis.body, { ok: true, text: "Ich bin heute 45 Minuten gelaufen.", dauerMs: ergebnis.body.dauerMs });
    assert.equal(aufrufe.length, 1);
    const teil = aufrufe[0].rumpf.messages.find((m) => m.role === "user").content[0];
    assert.equal(teil.type, "input_audio");
    assert.equal(teil.input_audio.format, "webm");
    assert.equal(aufrufe[0].rumpf.model, TRANSKRIPTION);
  });
  await t.test("mp4 (Safari) -> m4a", async () => {
    const { ergebnis, aufrufe } = await mitNetz("Hallo.", () =>
      verarbeiteSprachnachricht(USER, formular({ typ: "audio/mp4", name: "aufnahme.m4a" })),
    );
    assert.equal(ergebnis.status, 200);
    assert.equal(aufrufe[0].rumpf.messages.find((m) => m.role === "user").content[0].input_audio.format, "m4a");
  });
  await t.test("nichts verstanden -> 422 mit ehrlicher Meldung", async () => {
    const { ergebnis } = await mitNetz("[unverstaendlich]", () => verarbeiteSprachnachricht(USER, formular()));
    assert.equal(ergebnis.status, 422);
    assert.match(ergebnis.body.meldung, /nichts verstanden/);
  });
  await t.test("OpenRouter nicht scharf -> 503", async () => {
    process.env.ENABLE_OPENROUTER = "0";
    try {
      const { ergebnis, aufrufe } = await mitNetz("x", () => verarbeiteSprachnachricht(USER, formular()));
      assert.equal(ergebnis.status, 503);
      assert.equal(aufrufe.length, 0);
    } finally {
      process.env.ENABLE_OPENROUTER = "1";
    }
  });
});

test("die Route lehnt ohne Sitzung ab, bevor sie das Formular anfasst", async () => {
  // Im Test gibt es keine Cookies (tests/hook.mjs laesst cookies() werfen) —
  // genau der Fall "nicht angemeldet".
  const res = await POST(new Request("https://beispiel.invalid/api/coach/sprachnachricht", { method: "POST", body: formular() }));
  assert.equal(res.status, 401);
  const j = await res.json();
  assert.equal(j.ok, false);
});
