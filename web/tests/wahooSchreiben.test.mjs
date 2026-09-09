// Was WIRKLICH bei Wahoo ankommt (lib/wahooSchreiben.ts, lib/uhr/wahooZiel.ts).
//
// Wahoo ist zweistufig (Plan, dann Termin darauf) und hat KEINEN Upsert — zwei
// Kennungen, zwei Aufrufe, und beim zweiten Push muss zuerst geraeumt werden.
// Geprueft wird die vollstaendig zusammengesetzte Anfrage samt Rumpf, nicht ein
// Teilstueck davon.
//
// Die teuerste Falle sitzt in der Kodierung: die Plan-Datei geht als
// Base64-Data-URI in einem FORMULARFELD mit, und Base64 enthaelt `+` und `=`.
// Wahoos eigenes Beispiel benutzt schlichtes `-d` und wuerde eine zerstoerte
// Datei senden. Dass wir korrekt kodieren, ist deshalb ein eigener Test.
import { test } from "node:test";
import assert from "node:assert/strict";

const ws = await import("../lib/wahooSchreiben.ts");
const { wahooZiel } = await import("../lib/uhr/wahooZiel.ts");

const TOKEN = "wahoo-token";
const echterFetch = globalThis.fetch;

function fange(antworten) {
  const log = [];
  let i = 0;
  globalThis.fetch = async (url, init = {}) => {
    const kopf = new Headers(init.headers ?? {});
    const roh = init.body ? String(init.body) : null;
    log.push({
      url: String(url),
      methode: init.method ?? "GET",
      auth: kopf.get("authorization"),
      contentType: kopf.get("content-type"),
      roh,
      felder: roh ? Object.fromEntries(new URLSearchParams(roh)) : null,
    });
    const a = antworten[Math.min(i++, antworten.length - 1)];
    const status = a.status ?? 200;
    // 204 und 304 duerfen keinen Rumpf tragen — Response wirft sonst.
    const rumpf = status === 204 || status === 304 ? null : (a.body ?? "{}");
    return new Response(rumpf, { status, headers: a.headers ?? {} });
  };
  return log;
}
const zurueck = () => {
  globalThis.fetch = echterFetch;
};

test("Die Plan-Datei wird kodiert — sonst zerreisst Base64 das Formular", async () => {
  // Ein JSON, dessen Base64 garantiert `+` und `/` enthaelt.
  const json = JSON.stringify({ header: { name: "Ää üü ßß ~~~ ???" }, intervals: [] });
  const log = fange([{ body: JSON.stringify({ id: 5 }) }]);
  try {
    await ws.ladeWahooPlanHoch(TOKEN, { json, externalId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  const b64 = Buffer.from(json, "utf8").toString("base64");
  assert.ok(/[+/=]/.test(b64), "der Testfall muss Sonderzeichen enthalten, sonst prueft er nichts");
  // Der ROHE Rumpf darf das unkodierte Base64 NICHT enthalten.
  assert.ok(!log[0].roh.includes(`base64,${b64}`), "unkodiert waere die Datei beim Empfaenger zerstoert");
  // Zurueckgelesen muss aber exakt dasselbe herauskommen.
  assert.equal(log[0].felder["plan[file]"], `data:application/json;base64,${b64}`);
  assert.equal(Buffer.from(b64, "base64").toString("utf8"), json, "Rundlauf ohne Verlust");
});

test("Plan hochladen: Adresse, Methode, Pflichtfelder", async () => {
  const log = fange([{ body: JSON.stringify({ id: 5 }) }]);
  let id;
  try {
    id = await ws.ladeWahooPlanHoch(TOKEN, { json: "{}", externalId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  assert.equal(id, "5", "die Kennung kommt als Zeichenkette zurueck");
  assert.equal(log[0].url, "https://api.wahooligan.com/v1/plans");
  assert.equal(log[0].methode, "POST");
  assert.equal(log[0].auth, `Bearer ${TOKEN}`);
  assert.match(log[0].contentType, /x-www-form-urlencoded/);
  assert.equal(log[0].felder["plan[external_id]"], "sniixx-pw-1");
  assert.equal(log[0].felder["plan[filename]"], "plan.json");
  assert.ok(log[0].felder["plan[provider_updated_at]"], "Pflichtfeld laut Doku");
});

test("Termin anlegen: Verknuepfung ueber plan_id, day_code und starts gehen beide mit", async () => {
  const log = fange([{ body: JSON.stringify({ id: 56519 }) }]);
  try {
    await ws.terminiereWahooWorkout(TOKEN, {
      name: "Schwelle",
      kennung: "sniixx-pw-1",
      typId: 0,
      startsUtc: "2026-09-15T10:00:00.000Z",
      dayCode: 2450,
      minuten: 62,
      planId: "5",
    });
  } finally {
    zurueck();
  }
  assert.equal(log[0].url, "https://api.wahooligan.com/v1/workouts");
  const f = log[0].felder;
  assert.equal(f["workout[plan_id]"], "5");
  assert.equal(f["workout[workout_type_id]"], "0");
  assert.equal(f["workout[day_code]"], "2450");
  assert.equal(f["workout[starts]"], "2026-09-15T10:00:00.000Z");
  assert.equal(f["workout[minutes]"], "62");
  assert.equal(f["workout[workout_token]"], "sniixx-pw-1");
});

test("day_code trifft Wahoos eigene Beispiele", () => {
  // Wahoos Text sagt „(daycode of 1)" fuer den 01.01.2020, seine zwei
  // durchgerechneten Beispiele sagen etwas anderes — und die gewinnen:
  //   1/1/2021  = 366   (2020 war ein Schaltjahr)
  //   09/12/2024 = 1716 (Monat/Tag, also der 12. SEPTEMBER — mit dem
  //                      9. Dezember kaeme 1804 heraus, nicht 1716)
  // Beide gehen genau dann auf, wenn NICHT +1 gerechnet wird.
  assert.equal(ws.wahooDayCode("2021-01-01"), 366);
  assert.equal(ws.wahooDayCode("2024-09-12"), 1716);
  // Folge derselben Rechnung, auch wenn der Klammerzusatz etwas anderes sagt.
  assert.equal(ws.wahooDayCode("2020-01-01"), 0);
});

test("404 beim Loeschen gilt als Erfolg — der Eintrag ist ja weg", async () => {
  fange([{ status: 404 }]);
  try {
    await ws.loescheWahooPlan(TOKEN, "5");
    await ws.loescheWahooWorkout(TOKEN, "9");
  } finally {
    zurueck();
  }
  // Kein Wurf = bestanden.
});

test("429 ist Drosselung, 403 sagt was zu tun ist", async () => {
  fange([{ status: 429, headers: { "x-ratelimit-reset": "300" } }]);
  try {
    await assert.rejects(
      () => ws.ladeWahooPlanHoch(TOKEN, { json: "{}", externalId: "x" }),
      (e) => {
        assert.equal(e.gedrosselt, true);
        assert.match(e.message, /300s/);
        return true;
      },
    );
  } finally {
    zurueck();
  }
  fange([{ status: 403 }]);
  try {
    await assert.rejects(
      () => ws.ladeWahooPlanHoch(TOKEN, { json: "{}", externalId: "x" }),
      (e) => {
        // Der wahrscheinlichste Grund ist ein Token aus der Zeit vor den
        // Schreib-Scopes — und dann muss der Athlet neu verbinden.
        assert.match(e.message, /neu/);
        return true;
      },
    );
  } finally {
    zurueck();
  }
});

// ── Der Adapter ────────────────────────────────────────────────────────────

const RAD_PLAN = {
  sport: "cycling",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 20, target: { type: "power", min: 140, high: 160, max: 160 } },
    {
      kind: "repeat",
      iterations: 6,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 3, target: { type: "power", min: 240, max: 255 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
  ],
};
const AUFTRAG = {
  zeile: {
    id: "pw-1",
    title: "Schwellen-Mikrointervalle",
    detail: "6x3 Min an der Schwelle",
    date: "2026-09-15",
    startTime: "17:30",
    watchEligible: true,
    watchPlan: null,
  },
  plan: RAD_PLAN,
  verluste: [],
  schwellen: { ftpWatts: 250 },
};
const ZUGANG = { token: TOKEN, zone: "Europe/Zurich" };

test("Erster Push: Plan, dann Termin — zwei Aufrufe, zwei Kennungen", async () => {
  const log = fange([{ body: JSON.stringify({ id: 5 }) }, { body: JSON.stringify({ id: 900 }) }]);
  let res;
  try {
    res = await wahooZiel.schreibe(ZUGANG, AUFTRAG, null);
  } finally {
    zurueck();
  }
  assert.equal(res.ok, true);
  assert.equal(log.length, 2);
  assert.match(log[0].url, /\/v1\/plans$/, "zuerst der Plan");
  assert.match(log[1].url, /\/v1\/workouts$/, "dann der Termin");
  assert.deepEqual(res.kennungen, { planId: "5", workoutId: "900", externeId: "sniixx-pw-1" });
  assert.equal(log[1].felder["workout[plan_id]"], "5", "der Termin zeigt auf den eben angelegten Plan");
});

test("Zweiter Push raeumt zuerst ab — Termin vor Plan, dann neu", async () => {
  const log = fange([{ status: 204 }, { status: 204 }, { body: JSON.stringify({ id: 6 }) }, { body: JSON.stringify({ id: 901 }) }]);
  try {
    await wahooZiel.schreibe(ZUGANG, AUFTRAG, { planId: "5", workoutId: "900", externeId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  assert.equal(log.length, 4);
  assert.equal(log[0].methode, "DELETE");
  assert.match(log[0].url, /\/v1\/workouts\/900$/, "der Termin zuerst — ein Plan ohne Termin ist unsichtbar");
  assert.match(log[1].url, /\/v1\/plans\/5$/);
  assert.match(log[2].url, /\/v1\/plans$/);
  assert.match(log[3].url, /\/v1\/workouts$/);
});

test("Scheitert das Aufraeumen, wird NICHTS angelegt", async () => {
  const log = fange([{ status: 500, body: "kaputt" }]);
  let res;
  try {
    res = await wahooZiel.schreibe(ZUGANG, AUFTRAG, { planId: "5", workoutId: "900", externeId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  assert.equal(res.ok, false);
  assert.equal(log.length, 1, "sonst laegen zwei Plaene in der Bibliothek");
  assert.deepEqual(res.kennungen, { planId: "5", workoutId: "900", externeId: "sniixx-pw-1" });
});

test("Scheitert der Termin, geht die PLAN-Kennung trotzdem zurueck", async () => {
  fange([{ body: JSON.stringify({ id: 5 }) }, { status: 500, body: "kaputt" }]);
  let res;
  try {
    res = await wahooZiel.schreibe(ZUGANG, AUFTRAG, null);
  } finally {
    zurueck();
  }
  assert.equal(res.ok, false);
  assert.equal(res.kennungen.planId, "5", "der Plan liegt drueben — ohne Kennung waere er unauffindbar");
});

test("Ohne Startzeit MITTAGS Ortszeit — Mitternacht waere in UTC der Vortag", async () => {
  const log = fange([{ body: JSON.stringify({ id: 5 }) }, { body: JSON.stringify({ id: 900 }) }]);
  try {
    await wahooZiel.schreibe(ZUGANG, { ...AUFTRAG, zeile: { ...AUFTRAG.zeile, startTime: null } }, null);
  } finally {
    zurueck();
  }
  const starts = log[1].felder["workout[starts]"];
  assert.equal(starts.slice(0, 10), "2026-09-15", "derselbe Tag, nicht der Vortag");
  assert.equal(new Date(starts).toISOString().slice(0, 10), "2026-09-15");
});

test("Mit Startzeit wird die Ortszeit korrekt nach UTC gerechnet", async () => {
  const log = fange([{ body: JSON.stringify({ id: 5 }) }, { body: JSON.stringify({ id: 900 }) }]);
  try {
    await wahooZiel.schreibe(ZUGANG, AUFTRAG, null);
  } finally {
    zurueck();
  }
  // 17:30 in Zuerich ist im September (Sommerzeit, UTC+2) 15:30 UTC.
  assert.equal(log[1].felder["workout[starts]"], "2026-09-15T15:30:00.000Z");
});

test("Sportart wird zur workout_type_id: Rad 0, Laufen 1", async () => {
  let log = fange([{ body: JSON.stringify({ id: 5 }) }, { body: JSON.stringify({ id: 900 }) }]);
  try {
    await wahooZiel.schreibe(ZUGANG, AUFTRAG, null);
  } finally {
    zurueck();
  }
  assert.equal(log[1].felder["workout[workout_type_id]"], "0");

  log = fange([{ body: JSON.stringify({ id: 5 }) }, { body: JSON.stringify({ id: 900 }) }]);
  try {
    await wahooZiel.schreibe(
      ZUGANG,
      { ...AUFTRAG, plan: { ...RAD_PLAN, sport: "running" } },
      null,
    );
  } finally {
    zurueck();
  }
  assert.equal(log[1].felder["workout[workout_type_id]"], "1");
});

test("Eine Sportart, die Wahoo nicht kennt, wird gar nicht erst gesendet", async () => {
  const log = fange([{ body: "{}" }]);
  let res;
  try {
    res = await wahooZiel.schreibe(ZUGANG, { ...AUFTRAG, plan: { ...RAD_PLAN, sport: "yoga" } }, null);
  } finally {
    zurueck();
  }
  assert.equal(res.ok, false);
  assert.match(res.error, /Rad und Laufen/);
  assert.equal(log.length, 0, "kein Netzaufruf fuer etwas, das Wahoo nicht abbilden kann");
});

test("Das Fenster ist sieben Tage — genau Wahoos Anzeigeregel", () => {
  // „scheduled for the current day through six days from the current day"
  assert.equal(wahooZiel.fensterTage, 7);
});

test("Entfernen loescht Termin und Plan, in dieser Reihenfolge", async () => {
  const log = fange([{ status: 204 }, { status: 204 }]);
  let res;
  try {
    res = await wahooZiel.entferne(ZUGANG, { planId: "5", workoutId: "900", externeId: "sniixx-pw-1" });
  } finally {
    zurueck();
  }
  assert.equal(res.ok, true);
  assert.match(log[0].url, /workouts\/900$/);
  assert.match(log[1].url, /plans\/5$/);
});
