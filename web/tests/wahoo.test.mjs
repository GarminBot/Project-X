// Wahoo: die Einheiten-Fallen dieser API, gegen den echten Parser.
//
// Wahoos Cloud API hat drei Eigenheiten, die alle STILL falsch werden:
// Dezimalzahlen kommen als Zeichenkette, `starts` ist UTC waehrend die Zone in
// der Zusammenfassung steht, und Distanz/Dauer sind Meter und Sekunden. Keine
// davon wirft, keine faellt beim Typecheck auf — sie ergeben nur falsche
// Zahlen in der Trainingslast.
//
// Ohne echten Zugang (Wahoo verlangt eine Freigabe) sind das die einzigen
// Pruefungen, die hier ueberhaupt moeglich sind. Deshalb pruefen sie den
// ECHTEN Parser mit Wahoos dokumentierter Antwortform, nicht einen Nachbau.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchWahooWorkouts, leseWahooEinheit, WAHOO_SOURCE } from "../lib/wahoo.ts";

/** Eine Einheit in Wahoos Antwortform — Zahlen als Zeichenkette, wie dokumentiert. */
function einheit(u = {}, s = {}) {
  return {
    id: 12345,
    starts: "2026-08-30T05:42:11Z",
    minutes: 77,
    name: "Morning Ride",
    workout_type_id: 0,
    workout_summary: {
      distance_accum: "42350.5",
      duration_active_accum: "4620.0",
      duration_total_accum: "4980.0",
      heart_rate_avg: "142.7",
      power_avg: "213.4",
      power_bike_np_last: "236.8",
      speed_avg: "9.16",
      ascent_accum: "412.0",
      calories_accum: "980.0",
      time_zone: "Europe/Zurich",
      ...s,
    },
    ...u,
  };
}

test("Zahlen kommen als Zeichenkette und werden trotzdem richtig gelesen", () => {
  const a = leseWahooEinheit(einheit(), "Europe/Zurich");
  assert.equal(a.distanceKm, 42.35, "Meter durch 1000");
  assert.equal(a.durationMin, 77, "Sekunden durch 60");
  assert.equal(a.avgHr, 143);
  assert.equal(a.avgWatts, 213);
  assert.equal(a.normalizedWatts, 237, "Normalized Power aus power_bike_np_last");
  assert.equal(a.source, WAHOO_SOURCE);
  assert.equal(a.type, "Rad");
});

// DIE WICHTIGSTE PRUEFUNG DER DATEI.
//
// `Number("")` und `Number(null)` sind beide 0. Ein stumpfer Cast macht aus
// einem fehlenden Wert eine gemessene Null — und eine 0-km-Einheit mit Puls 0
// wandert in CTL/ATL/TSB und in die Duplikat-Erkennung.
test("fehlende Werte werden NICHT zu null-Messwerten", () => {
  const a = leseWahooEinheit(
    einheit({}, { heart_rate_avg: "", power_avg: null, power_bike_np_last: undefined }),
    "Europe/Zurich",
  );
  assert.equal(a.avgHr, null, "leere Zeichenkette ist kein Puls");
  assert.equal(a.avgWatts, null, "null ist keine Leistung");
  assert.equal(a.normalizedWatts, null);
});

test("unplausible Werte fallen raus statt sich fortzupflanzen", () => {
  const a = leseWahooEinheit(einheit({}, { heart_rate_avg: "0", power_avg: "-5" }), "Europe/Zurich");
  assert.equal(a.avgHr, null);
  assert.equal(a.avgWatts, null);
});

// `starts` ist UTC, die Zone steht in der Zusammenfassung. Wer das Datum aus
// dem UTC-Stempel schneidet, verschiebt jede Abendeinheit um einen Tag — und
// groupLikelyDuplicateActivities verlangt `a.date === b.date` als HARTE
// Vorbedingung: die Strava-Kopie wird dann nicht mehr zugeordnet und dieselbe
// Fahrt zaehlt doppelt.
test("das Datum kommt aus der Zone der Einheit, nicht aus UTC", () => {
  // 22:30 UTC = 00:30 Ortszeit am FOLGETAG (Sommerzeit, +02:00).
  const a = leseWahooEinheit(einheit({ starts: "2026-08-30T22:30:00Z" }), "Europe/Zurich");
  assert.equal(a.date, "2026-08-31", "UTC-Schnitt haette den 30. ergeben");
  assert.equal(a.startedAt, "2026-08-31T00:30:00");
});

test("ohne Zone in der Einheit gilt die des Athleten", () => {
  const ohne = einheit();
  delete ohne.workout_summary.time_zone;
  const a = leseWahooEinheit(ohne, "America/New_York");
  // 05:42 UTC = 01:42 in New York (-04:00), also derselbe Tag.
  assert.equal(a.startedAt, "2026-08-30T01:42:00");
});

test("ohne Messung ist es ein Termin, keine Einheit — auch unsere eigenen Plan-Einheiten", () => {
  // Frueher: "workout_summary ist null, solange die Einheit nicht fertig
  // gewertet ist" — und die Einheit kam mit der geplanten Dauer herein. Seit
  // wir selbst Termine anlegen (POST /v1/workouts mit plan_id), waren das in
  // Produktion (24.09.2026) 27 Echos unserer eigenen Plan-Einheiten, die als
  // erledigtes Training zaehlten.
  assert.equal(leseWahooEinheit(einheit({ workout_summary: null }), "Europe/Zurich"), null);
  assert.equal(leseWahooEinheit(einheit({ workout_summary: {} }), "Europe/Zurich"), null, "leere Zusammenfassung");
  assert.equal(
    leseWahooEinheit(einheit({ workout_summary: { time_zone: "Europe/Zurich", distance_accum: "0.0", duration_active_accum: "" } }), "Europe/Zurich"),
    null,
    "nur Nullen und Leeres",
  );
  // Genau die Form, in der unser Push in Produktion zurueckkam.
  const echo = {
    id: 497986863,
    starts: "2026-09-25T10:00:00.000Z",
    minutes: 45,
    name: "Lockere Grundlage",
    workout_token: "sniixx-5d0c9a1e-0000-4000-8000-000000000000",
    workout_type_id: 1,
    plan_id: 88123,
    workout_summary: null,
  };
  assert.equal(leseWahooEinheit(echo, "Europe/Zurich"), null);
  // Fuehrt der Athlet den Termin aus und Wahoo haengt die Messung daran, ist es eine Einheit.
  const ausgefuehrt = leseWahooEinheit(
    { ...echo, workout_summary: { duration_active_accum: "2700.0", distance_accum: "7400.0", heart_rate_avg: "138.0", time_zone: "Europe/Zurich" } },
    "Europe/Zurich",
  );
  assert.equal(ausgefuehrt.durationMin, 45);
  assert.equal(ausgefuehrt.distanceKm, 7.4);
  assert.equal(ausgefuehrt.title, "Lockere Grundlage");
});

test("Dauer bevorzugt die aktive Zeit, faellt aber sauber zurueck", () => {
  const nurGesamt = einheit();
  delete nurGesamt.workout_summary.duration_active_accum;
  assert.equal(leseWahooEinheit(nurGesamt, "Europe/Zurich").durationMin, 83, "duration_total_accum");

  const keine = einheit();
  delete keine.workout_summary.duration_active_accum;
  delete keine.workout_summary.duration_total_accum;
  assert.equal(leseWahooEinheit(keine, "Europe/Zurich").durationMin, 77, "Feld minutes");
});

test("Sportarten treffen die Namen der anderen Quellen", () => {
  const art = (id) => leseWahooEinheit(einheit({ workout_type_id: id }), "Europe/Zurich").type;
  assert.equal(art(0), "Rad", "BIKING");
  assert.equal(art(1), "Lauf", "RUNNING");
  assert.equal(art(12), "Rad", "BIKING_INDOOR");
  assert.equal(art(61), "Rad", "BIKING_INDOOR_TRAINER");
  assert.equal(art(25), "Schwimmen", "SWIMMING_LAP");
  assert.equal(art(42), "Krafttraining", "WORKOUT");
  assert.equal(art(66), "Yoga");
  // Als «Sonstiges» zaehlte eine Runde wie vier Stunden Ausdauer (R-161).
  assert.equal(art(46), "Golf", "GOLFING");
  // Unbekannt und UNKNOWN werden ehrlich unspezifisch statt geraten.
  assert.equal(art(255), "Sonstiges", "UNKNOWN");
  assert.equal(art(999), "Sonstiges", "nicht dokumentierte Kennung");
});

test("Muell ergibt keine Einheit statt einer kaputten", () => {
  assert.equal(leseWahooEinheit(null, "Europe/Zurich"), null);
  assert.equal(leseWahooEinheit("kaputt", "Europe/Zurich"), null);
  assert.equal(leseWahooEinheit({}, "Europe/Zurich"), null, "ohne id und starts");
  assert.equal(leseWahooEinheit({ id: 1 }, "Europe/Zurich"), null, "ohne starts");
  assert.equal(leseWahooEinheit({ id: 1, starts: "irgendwas" }, "Europe/Zurich"), null);
});

// ── Blaettern ───────────────────────────────────────────────────────────────
//
// Die Liste hat keinen Datumsfilter, ist aber laut Dokumentation immer
// absteigend nach `starts` sortiert. Genau darauf beruht der Abbruch — wenn
// der nicht greift, holt jeder Sync die komplette Historie.

function stubFetch(seiten) {
  const aufrufe = [];
  global.fetch = async (url) => {
    const u = new URL(String(url));
    aufrufe.push(u.pathname + u.search);
    const seite = Number(u.searchParams.get("page"));
    return new Response(JSON.stringify({ workouts: seiten[seite - 1] ?? [], page: seite }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return aufrufe;
}

test("blaettert bis zur Fenstergrenze und hoert dann auf", async () => {
  const echt = global.fetch;
  try {
    const neu = (tag, id) => einheit({ id, starts: `2026-08-${tag}T10:00:00Z` });
    // Seite 1 voll (50) und komplett im Fenster, Seite 2 faellt heraus.
    const seite1 = Array.from({ length: 50 }, (_, i) => neu("25", 1000 + i));
    const seite2 = [neu("01", 2000), neu("02", 2001)];
    const aufrufe = stubFetch([seite1, seite2]);

    const seit = Date.parse("2026-08-20T00:00:00Z");
    const out = await fetchWahooWorkouts("token", seit, "Europe/Zurich");

    assert.equal(out.length, 50, "nur was im Fenster liegt");
    assert.equal(aufrufe.length, 2, "die zweite Seite wird geholt und beendet das Blaettern");
    assert.ok(aufrufe[0].includes("page=1"), "Seiten sind 1-basiert");
  } finally {
    global.fetch = echt;
  }
});

test("eine nicht volle Seite beendet das Blaettern", async () => {
  const echt = global.fetch;
  try {
    const aufrufe = stubFetch([[einheit({ id: 1 })]]);
    const out = await fetchWahooWorkouts("token", Date.parse("2026-01-01T00:00:00Z"), "Europe/Zurich");
    assert.equal(out.length, 1);
    assert.equal(aufrufe.length, 1);
  } finally {
    global.fetch = echt;
  }
});

test("dieselbe Einheit auf zwei Seiten wird nicht doppelt uebernommen", async () => {
  const echt = global.fetch;
  try {
    // Rutscht waehrend des Blaetterns alles um eine Position, taucht ein
    // Eintrag auf beiden Seiten auf.
    const seite1 = Array.from({ length: 50 }, (_, i) => einheit({ id: 100 + i }));
    const seite2 = [einheit({ id: 149 }), einheit({ id: 200 })];
    stubFetch([seite1, seite2]);
    const out = await fetchWahooWorkouts("token", Date.parse("2026-01-01T00:00:00Z"), "Europe/Zurich");
    const ids = out.map((a) => a.externalId);
    assert.equal(new Set(ids).size, ids.length, "keine doppelten Kennungen");
    assert.equal(out.length, 51);
  } finally {
    global.fetch = echt;
  }
});

test("im Blaettern bleiben nur gemessene Einheiten — Termine fallen heraus", async () => {
  const echt = global.fetch;
  try {
    const termin = (id, tag) => ({ id, starts: `2026-09-${tag}T10:00:00Z`, minutes: 50, name: "Lockere Grundlage", workout_type_id: 1, plan_id: 7, workout_summary: null });
    stubFetch([[termin(1, "28"), einheit({ id: 2, starts: "2026-09-21T06:00:00Z" }), termin(3, "21"), termin(4, "21")]]);
    const out = await fetchWahooWorkouts("token", Date.parse("2026-09-01T00:00:00Z"), "Europe/Zurich");
    assert.deepEqual(
      out.map((a) => a.externalId),
      ["2"],
      "drei Termine (davon zwei Kopien desselben Tages) sind kein Training",
    );
  } finally {
    global.fetch = echt;
  }
});

test("leere Antwort ist kein Fehler", async () => {
  const echt = global.fetch;
  try {
    stubFetch([[]]);
    const out = await fetchWahooWorkouts("token", Date.parse("2026-01-01T00:00:00Z"), "Europe/Zurich");
    assert.deepEqual(out, []);
  } finally {
    global.fetch = echt;
  }
});
