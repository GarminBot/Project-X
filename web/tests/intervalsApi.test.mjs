// Was WIRKLICH bei Intervals.icu ankommt (lib/intervals.ts, lib/uhr/intervalsZiel.ts).
//
// Geprueft wird die vollstaendig zusammengesetzte Anfrage, nicht ein Teilstueck
// davon. Der Grund steht im Projekt: bei WHOOP waren die Live-Werkzeuge
// monatelang tot, weil der Pfad doppelt zusammengesetzt wurde
// (/developer/v2/v2/recovery) — und der Test war gruen, weil er mit
// `url.includes(teil)` verglich. Der doppelte Pfad enthielt den Teil ja.
import { test } from "node:test";
import assert from "node:assert/strict";

const intervals = await import("../lib/intervals.ts");
const { intervalsZiel } = await import("../lib/uhr/intervalsZiel.ts");

const SCHLUESSEL = "abc123xyz";
const echterFetch = globalThis.fetch;

/** Faengt jeden Aufruf ab und zeichnet ihn vollstaendig auf. */
function fange(antworten) {
  const log = [];
  let i = 0;
  globalThis.fetch = async (url, init = {}) => {
    const kopf = new Headers(init.headers ?? {});
    log.push({
      url: String(url),
      methode: init.method ?? "GET",
      auth: kopf.get("authorization"),
      agent: kopf.get("user-agent"),
      body: init.body ? JSON.parse(String(init.body)) : null,
    });
    const a = antworten[Math.min(i++, antworten.length - 1)];
    return new Response(a.body ?? "[]", { status: a.status ?? 200, headers: a.headers ?? {} });
  };
  return log;
}
const zurueck = () => {
  globalThis.fetch = echterFetch;
};

test("HTTP Basic mit dem Benutzernamen API_KEY — nicht mit dem Schluessel als Namen", async () => {
  const log = fange([{ body: JSON.stringify({ id: "i123", name: "Testa" }) }]);
  try {
    await intervals.pruefeIntervalsSchluessel(SCHLUESSEL);
  } finally {
    zurueck();
  }
  const erwartet = "Basic " + Buffer.from(`API_KEY:${SCHLUESSEL}`).toString("base64");
  assert.equal(log[0].auth, erwartet);
  // Ohne eigenen User-Agent weist Cloudflare die Anfrage teils ab.
  assert.ok(log[0].agent && log[0].agent.length > 0, "ein User-Agent muss mit");
});

test("Die Adresse ist vollstaendig richtig — Host und Pfad, ohne Doppelung", async () => {
  const log = fange([{ body: JSON.stringify({ id: "i123" }) }]);
  try {
    await intervals.pruefeIntervalsSchluessel(SCHLUESSEL);
  } finally {
    zurueck();
  }
  assert.equal(log[0].url, "https://intervals.icu/api/v1/athlete/0");
  assert.equal(new URL(log[0].url).host, "intervals.icu");
  assert.doesNotMatch(new URL(log[0].url).pathname, /\/api\/v1\/api\/v1|\/\//, "kein doppeltes Pfadstueck");
});

test("Der Athlet: Weitergabe-Schalter und Schwellen werden gelesen", async () => {
  const log = fange([
    {
      body: JSON.stringify({
        id: "i611360",
        name: "Lena",
        icu_garmin_upload_workouts: true,
        wahoo_upload_workouts: false,
        coros_upload_workouts: true,
        zepp_upload_workouts: true,
        sportSettings: [{ types: ["Run"], threshold_pace: 3.9, lthr: 172 }, { types: ["Ride"], ftp: 250 }],
      }),
    },
  ]);
  let a;
  try {
    a = await intervals.pruefeIntervalsSchluessel(SCHLUESSEL);
  } finally {
    zurueck();
  }
  assert.equal(a.id, "i611360");
  assert.equal(a.weitergabe.garmin, true);
  assert.equal(a.weitergabe.wahoo, false);
  assert.equal(a.weitergabe.coros, true);
  // Zepp (Amazfit) steht in der Spezifikation mit demselben Schalter — ohne
  // ihn sah ein Amazfit-Athlet „kein Gerät eingestellt“.
  assert.equal(a.weitergabe.zepp, true);
  assert.equal(a.weitergabe.huawei, false);
  assert.equal(a.hatSchwellenpace, true, "ohne sie laesst Intervals Tempo-Vorgaben still weg");
  assert.equal(a.hatFtp, true);
  assert.equal(log.length, 1, "ein Abruf, nicht zwei");
});

test("Anlegen: bulk mit upsert, alle drei Parameter ausdruecklich", async () => {
  const log = fange([{ body: JSON.stringify([{ id: 9911 }]) }]);
  try {
    await intervals.legeIntervalsEventAn(SCHLUESSEL, {
      category: "WORKOUT",
      type: "Run",
      start_date_local: "2026-09-15T00:00:00",
      name: "Intervalle",
      description: "- 10m",
      external_id: "sniixx-abc",
    });
  } finally {
    zurueck();
  }
  const u = new URL(log[0].url);
  assert.equal(u.pathname, "/api/v1/athlete/0/events/bulk");
  assert.equal(u.searchParams.get("upsert"), "true");
  assert.equal(u.searchParams.get("upsertOnUid"), "false", "in der Spezifikation als Pflicht gefuehrt");
  assert.equal(u.searchParams.get("updatePlanApplied"), "false");
  assert.equal(log[0].methode, "POST");
  assert.ok(Array.isArray(log[0].body), "der Rumpf ist eine Liste, auch bei einem Event");
  assert.equal(log[0].body[0].external_id, "sniixx-abc");
});

test("Loeschen trifft die Event-Nummer — und schickt dann NUR sie", async () => {
  // Ueber `external_id` loescht Intervals laut Spezifikation nur Events der
  // aufrufenden OAuth-App; wir rufen mit dem Schluessel des Athleten. Und
  // schickt man beides, nimmt Intervals die external_id — dann waere die
  // Nummer wirkungslos.
  const log = fange([{ status: 200, body: JSON.stringify({ eventsDeleted: 1 }) }]);
  try {
    await intervals.loescheIntervalsEvent(SCHLUESSEL, { eventId: "98765", externeId: "sniixx-abc" });
  } finally {
    zurueck();
  }
  assert.equal(new URL(log[0].url).pathname, "/api/v1/athlete/0/events/bulk-delete");
  assert.equal(log[0].methode, "PUT");
  assert.deepEqual(log[0].body, [{ id: 98765 }], "die Nummer als Zahl, ohne external_id daneben");
});

test("Ohne Event-Nummer bleibt die eigene Kennung der Rueckfall", async () => {
  const log = fange([{ status: 200, body: JSON.stringify({ eventsDeleted: 1 }) }]);
  try {
    await intervals.loescheIntervalsEvent(SCHLUESSEL, { externeId: "sniixx-abc" });
  } finally {
    zurueck();
  }
  assert.deepEqual(log[0].body, [{ external_id: "sniixx-abc" }]);
});

test("Ohne jede Kennung geht kein Aufruf hinaus", async () => {
  const log = fange([{ status: 200 }]);
  try {
    await intervals.loescheIntervalsEvent(SCHLUESSEL, {});
  } finally {
    zurueck();
  }
  assert.equal(log.length, 0);
});

test("Anlegen liefert die Nummer UND wie viele Schritte Intervals im Text erkannt hat", async () => {
  fange([{ body: JSON.stringify([{ id: 9911, workout_doc: { steps: [{ duration: 600 }, { reps: 4, steps: [{}, {}] }] } }]) }]);
  let neu;
  try {
    neu = await intervals.legeIntervalsEventAn(SCHLUESSEL, {
      category: "WORKOUT",
      type: "Run",
      start_date_local: "2026-09-15T00:00:00",
      name: "Intervalle",
      description: "- 10m",
      external_id: "sniixx-abc",
    });
  } finally {
    zurueck();
  }
  assert.deepEqual(neu, { id: "9911", schritte: 2 }, "oberste Ebene: ein Schritt und ein Wiederholungsblock");
});

test("Sagt die Antwort nichts ueber Schritte, wird keine Zahl erfunden", async () => {
  fange([{ body: JSON.stringify([{ id: 9911 }]) }]);
  let neu;
  try {
    neu = await intervals.legeIntervalsEventAn(SCHLUESSEL, {
      category: "WORKOUT",
      type: "Run",
      start_date_local: "2026-09-15T00:00:00",
      name: "Intervalle",
      description: "- 10m",
      external_id: "sniixx-abc",
    });
  } finally {
    zurueck();
  }
  assert.deepEqual(neu, { id: "9911", schritte: null });
});

test("429 wird als Drosselung erkannt, 401 sagt was zu tun ist", async () => {
  let log = fange([{ status: 429, headers: { "retry-after": "60" } }]);
  try {
    await assert.rejects(
      () => intervals.legeIntervalsEventAn(SCHLUESSEL, { category: "WORKOUT", type: "Run", start_date_local: "x", name: "n", description: "d", external_id: "e" }),
      (err) => {
        assert.equal(err.gedrosselt, true);
        assert.match(err.message, /60s/);
        return true;
      },
    );
  } finally {
    zurueck();
  }
  log = fange([{ status: 401 }]);
  try {
    await assert.rejects(
      () => intervals.pruefeIntervalsSchluessel("falsch"),
      (err) => {
        assert.equal(err.gedrosselt, false);
        assert.match(err.message, /Schlüssel/);
        assert.match(err.message, /neuen/, "der Athlet muss wissen, was er tun soll");
        return true;
      },
    );
  } finally {
    zurueck();
  }
  assert.equal(log.length, 1);
});

// ── Der Adapter: die Reihenfolge, an der die Doppel haengen ────────────────

const AUFTRAG = {
  zeile: {
    id: "pw-1",
    title: "6x800m Schwelle",
    detail: "Schwellenintervalle",
    date: "2026-09-15",
    startTime: "17:30",
    watchEligible: true,
    watchPlan: null,
  },
  plan: {
    sport: "running",
    steps: [{ kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 3.9, max: 4.1 } }],
  },
  verluste: [],
  schwellen: { lthrRun: 172, thresholdPaceMinPerKm: 4.2 },
};

test("Zweiter Push: ERST loeschen, DANN anlegen — nie umgekehrt", async () => {
  const log = fange([{ body: JSON.stringify({ eventsDeleted: 1 }) }, { body: JSON.stringify([{ id: 42 }]) }]);
  let res;
  try {
    res = await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, { externeId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  assert.equal(res.ok, true);
  assert.equal(log.length, 2);
  assert.match(log[0].url, /bulk-delete/, "zuerst raeumen");
  assert.match(log[1].url, /events\/bulk\?/, "dann anlegen");
  assert.deepEqual(res.kennungen, { externeId: "sniixx-pw-1", eventId: "42" });
});

test("Zweiter Push mit bekannter Event-Nummer raeumt ueber die Nummer ab", async () => {
  const log = fange([{ body: JSON.stringify({ eventsDeleted: 1 }) }, { body: JSON.stringify([{ id: 43 }]) }]);
  let res;
  try {
    res = await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, { externeId: "sniixx-pw-1", eventId: "42" });
  } finally {
    zurueck();
  }
  assert.equal(res.ok, true);
  assert.deepEqual(log[0].body, [{ id: 42 }], "nicht ueber die external_id — die gilt nur fuer OAuth-Apps");
  assert.deepEqual(res.kennungen, { externeId: "sniixx-pw-1", eventId: "43" });
});

test("Die erkannten Schritte stehen als Beleg bei den Kennungen", async () => {
  fange([{ body: JSON.stringify([{ id: 44, workout_doc: { steps: [{ distance: 800 }] } }]) }]);
  let res;
  try {
    res = await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, null);
  } finally {
    zurueck();
  }
  assert.deepEqual(res.kennungen, { externeId: "sniixx-pw-1", eventId: "44", schritte: "1/1" }, "erkannt/gesendet");
});

test("Entfernen nimmt die Event-Nummer, auch ohne eigene Kennung", async () => {
  const log = fange([{ body: JSON.stringify({ eventsDeleted: 1 }) }]);
  let res;
  try {
    res = await intervalsZiel.entferne({ apiKey: SCHLUESSEL }, { eventId: "77" });
  } finally {
    zurueck();
  }
  assert.equal(res.ok, true);
  assert.deepEqual(log[0].body, [{ id: 77 }]);
});

test("Erster Push loescht nichts — es gibt nichts zu loeschen", async () => {
  const log = fange([{ body: JSON.stringify([{ id: 7 }]) }]);
  try {
    await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, null);
  } finally {
    zurueck();
  }
  assert.equal(log.length, 1);
  assert.match(log[0].url, /events\/bulk\?/);
});

test("Scheitert das Loeschen, wird NICHTS angelegt — sonst laegen zwei da", async () => {
  const log = fange([{ status: 500, body: "kaputt" }]);
  let res;
  try {
    res = await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, { externeId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  assert.equal(res.ok, false);
  assert.equal(log.length, 1, "kein Anlegen nach einem gescheiterten Aufraeumen");
  assert.deepEqual(res.kennungen, { externeId: "sniixx-pw-1" }, "die Kennung bleibt, sonst ist der Eintrag verloren");
});

test("Scheitert das Anlegen, geht die Kennung trotzdem zurueck", async () => {
  fange([{ status: 500, body: "kaputt" }]);
  let res;
  try {
    res = await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, null);
  } finally {
    zurueck();
  }
  assert.equal(res.ok, false);
  assert.deepEqual(res.kennungen, { externeId: "sniixx-pw-1" }, "der Aufruf kann durchgelaufen und nur die Antwort weg sein");
});

test("Der Rumpf traegt Startzeit, Sportart und die Zielfamilie", async () => {
  const log = fange([{ body: JSON.stringify([{ id: 1 }]) }]);
  try {
    await intervalsZiel.schreibe({ apiKey: SCHLUESSEL }, AUFTRAG, null);
  } finally {
    zurueck();
  }
  const e = log[0].body[0];
  assert.equal(e.start_date_local, "2026-09-15T17:30:00", "lokale Zeit OHNE Zonenangabe");
  assert.equal(e.type, "Run");
  assert.equal(e.category, "WORKOUT");
  assert.equal(e.target, "PACE", "im Plan steht nur Pace");
  assert.equal(e.external_id, "sniixx-pw-1");
  assert.match(e.description, /800mtr/);
});

test("Ohne Startzeit steht Mitternacht — keine erfundene Uhrzeit", async () => {
  const log = fange([{ body: JSON.stringify([{ id: 1 }]) }]);
  try {
    await intervalsZiel.schreibe(
      { apiKey: SCHLUESSEL },
      { ...AUFTRAG, zeile: { ...AUFTRAG.zeile, startTime: null } },
      null,
    );
  } finally {
    zurueck();
  }
  assert.equal(log[0].body[0].start_date_local, "2026-09-15T00:00:00");
});

test("Gemischte Zielarten ergeben AUTO statt einer geratenen Familie", async () => {
  const log = fange([{ body: JSON.stringify([{ id: 1 }]) }]);
  try {
    await intervalsZiel.schreibe(
      { apiKey: SCHLUESSEL },
      {
        ...AUFTRAG,
        plan: {
          sport: "running",
          steps: [
            { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 130, max: 150 } },
            { kind: "single", stepType: "interval", distanceMeters: 800, target: { type: "pace", min: 3.9, max: 4.1 } },
          ],
        },
      },
      null,
    );
  } finally {
    zurueck();
  }
  assert.equal(log[0].body[0].target, "AUTO");
});

test("Der echte Endpunkt existiert und verlangt Anmeldung", { concurrency: false }, async () => {
  // Ein einziger echter Aufruf, ohne Schluessel. Er belegt Host und Pfad
  // gegen den ECHTEN Server — eine Attrappe kann sich in beidem irren.
  let res;
  try {
    res = await echterFetch("https://intervals.icu/api/v1/athlete/0", {
      headers: { "user-agent": "Sniixx-Test/1.0" },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    return; // Kein Netz im Testlauf — dann sagt dieser Test nichts aus.
  }
  assert.ok([401, 403].includes(res.status), `erwartet 401/403, bekam ${res.status}`);
});
