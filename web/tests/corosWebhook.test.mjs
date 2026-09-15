// Echtheitspruefung und Lesen der COROS-Pushes (lib/corosWebhook.ts).
import test from "node:test";
import assert from "node:assert/strict";
import {
  COROS_ZEIT_TOLERANZ_MS,
  corosAbgelehnt,
  corosOk,
  corosPushZugangsdaten,
  eindeutigeOpenIds,
  leseDailyPush,
  leseSportPush,
  pruefeCorosPush,
} from "../lib/corosWebhook.ts";

const URL_OHNE = new URL("https://sniixx.com/api/webhooks/coros");
const H = (o) => new Headers(o);

function mitUmgebung(werte, fn) {
  const alt = {};
  for (const k of ["COROS_PUSH_CLIENT", "COROS_PUSH_SECRET", "COROS_CLIENT_ID", "COROS_CLIENT_SECRET"]) {
    alt[k] = process.env[k];
    delete process.env[k];
  }
  Object.assign(process.env, werte);
  try {
    return fn();
  } finally {
    for (const k of Object.keys(alt)) {
      if (alt[k] === undefined) delete process.env[k];
      else process.env[k] = alt[k];
    }
  }
}

test("ohne hinterlegte Zugangsdaten: 503, nicht 401 — der Fehler liegt bei uns, nicht bei COROS", () => {
  mitUmgebung({}, () => {
    assert.equal(corosPushZugangsdaten(), null);
    const p = pruefeCorosPush(H({ client: "a", secret: "b" }), URL_OHNE);
    assert.deepEqual(p.ok, false);
    assert.equal(p.status, 503);
  });
});

test("client/secret im Header — passt oder 401; die OAuth-Zugangsdaten sind der Rueckfall", () => {
  mitUmgebung({ COROS_PUSH_CLIENT: "push-c", COROS_PUSH_SECRET: "push-s" }, () => {
    assert.deepEqual(pruefeCorosPush(H({ client: "push-c", secret: "push-s" }), URL_OHNE), { ok: true });
    assert.equal(pruefeCorosPush(H({ client: "push-c", secret: "falsch" }), URL_OHNE).status, 401);
    assert.equal(pruefeCorosPush(H({ client: "push-c" }), URL_OHNE).status, 401);
    assert.equal(pruefeCorosPush(H({}), URL_OHNE).status, 401);
    // Laengenunterschied darf nicht werfen (timingSafeEqual verlangt gleiche Laenge).
    assert.equal(pruefeCorosPush(H({ client: "push-c", secret: "push-s-mehr" }), URL_OHNE).status, 401);
  });
  mitUmgebung({ COROS_CLIENT_ID: "oauth-c", COROS_CLIENT_SECRET: "oauth-s" }, () => {
    assert.deepEqual(corosPushZugangsdaten(), { client: "oauth-c", secret: "oauth-s" });
    assert.deepEqual(pruefeCorosPush(H({ client: "oauth-c", secret: "oauth-s" }), URL_OHNE), { ok: true });
  });
  // Push-Werte gewinnen vor den OAuth-Werten, wenn beide da sind.
  mitUmgebung({ COROS_PUSH_CLIENT: "p", COROS_PUSH_SECRET: "q", COROS_CLIENT_ID: "oauth-c", COROS_CLIENT_SECRET: "oauth-s" }, () => {
    assert.equal(pruefeCorosPush(H({ client: "oauth-c", secret: "oauth-s" }), URL_OHNE).status, 401);
  });
});

test("beim Tagesdaten-Push duerfen client/secret in der URL stehen; ein alter Zeitstempel ist eine Wiedereinspielung", () => {
  mitUmgebung({ COROS_PUSH_CLIENT: "c", COROS_PUSH_SECRET: "s" }, () => {
    const jetzt = 1_800_000_000_000;
    const url = (q) => new URL(`https://sniixx.com/api/webhooks/coros/daily?${q}`);
    assert.deepEqual(pruefeCorosPush(H({}), url("client=c&secret=s"), jetzt), { ok: true });
    // Sekunden und Millisekunden, beide frisch.
    assert.deepEqual(pruefeCorosPush(H({}), url(`client=c&secret=s&timestamp=${Math.floor(jetzt / 1000)}`), jetzt), { ok: true });
    assert.deepEqual(pruefeCorosPush(H({}), url(`client=c&secret=s&timestamp=${jetzt - 5000}`), jetzt), { ok: true });
    // Zu alt.
    const alt = pruefeCorosPush(H({}), url(`client=c&secret=s&timestamp=${jetzt - COROS_ZEIT_TOLERANZ_MS - 1}`), jetzt);
    assert.equal(alt.status, 401);
    assert.match(alt.grund, /Zeitstempel/);
    // Unlesbar: wird nicht als Beweis gegen den Push gewertet.
    assert.deepEqual(pruefeCorosPush(H({}), url("client=c&secret=s&timestamp=gestern&signature=x&nonce=y"), jetzt), { ok: true });
    // Header gewinnt vor Query.
    assert.equal(pruefeCorosPush(H({ client: "c", secret: "falsch" }), url("client=c&secret=s"), jetzt).status, 401);
  });
});

test("leseSportPush: das 5.3-Beispiel liefert openId und labelId; Muell ergibt eine leere Liste", () => {
  const body = {
    sportDataList: [
      { openId: "38a5b4e1f9c2d7a6", labelId: "4181e7a4", mode: 8, subMode: 1, distance: 1000 },
      { openId: "38a5b4e1f9c2d7a6", labelId: 41817 },
      { labelId: "ohne-openid" },
      null,
      { openId: "  " },
    ],
  };
  const e = leseSportPush(body);
  assert.deepEqual(e, [
    { openId: "38a5b4e1f9c2d7a6", labelId: "4181e7a4" },
    { openId: "38a5b4e1f9c2d7a6", labelId: "41817" },
  ]);
  assert.deepEqual(eindeutigeOpenIds(e), ["38a5b4e1f9c2d7a6"]);
  assert.deepEqual(leseSportPush(null), []);
  assert.deepEqual(leseSportPush({ sportDataList: "x" }), []);
  assert.deepEqual(leseSportPush({}), []);
});

test("leseDailyPush: batchDailyList -> openIds mit Tageszahl", () => {
  const e = leseDailyPush({ batchDailyList: [{ openId: "a", dailyList: [{}, {}, {}] }, { openId: "b" }, { dailyList: [] }] });
  assert.deepEqual(e, [
    { openId: "a", tage: 3 },
    { openId: "b", tage: 0 },
  ]);
  assert.deepEqual(leseDailyPush({}), []);
});

test("die Antwort an COROS ist exakt {result:'0000', message:'ok'} — COROS liest den Rumpf", async () => {
  const ok = corosOk();
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { result: "0000", message: "ok" });
  assert.equal(ok.headers.get("cache-control"), "no-store");
  const ab = corosAbgelehnt({ status: 401, grund: "client/secret stimmen nicht." });
  assert.equal(ab.status, 401);
  const rumpf = await ab.json();
  assert.notEqual(rumpf.result, "0000", "eine Absage darf nie wie ein Erfolg aussehen");
  assert.equal(corosAbgelehnt({ status: 503, grund: "x" }).status, 503);
});
