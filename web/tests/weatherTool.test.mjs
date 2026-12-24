// Wetter fuer einen beliebigen Ort.
//
// ── DIE ZUSAGE, DIE HIER HAENGT ────────────────────────────────────────────
// Ein Wettkampfort ist selten der Wohnort. Vor diesem Werkzeug konnte der
// Coach das Wetter dort nur ueber die Websuche holen — und die kann es
// nachweislich nicht: live geprueft am 01.09.2026 lieferte sie fuer "Wetter
// Davos morgen" eine Vorhersage vom 11.05.2026 und daneben eine zweite
// Quelle mit 22 °C, waehrend die erste 4-8 °C nannte.
//
// Der zweite Test ist der wichtigere: der System-Prompt des Coachs ist
// durchgehend in ASCII-Umschreibung geschrieben, er wird also "Zuerich"
// schreiben. Open-Meteo kennt nur "Zürich". Ohne den Rueckfall waere die
// groesste Stadt des Landes nicht abfragbar gewesen — im ersten Testlauf
// genau so passiert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WEATHER_TOOL, executeWeatherTool } from "../lib/weatherTool.ts";
import { getWeather, weatherToText } from "../lib/weather.ts";
import { WERKZEUG_KATALOG } from "../lib/werkzeugKatalog.ts";

/** Antwortform von Open-Meteo, gekuerzt aus einem echten Abruf. */
const GEO = { results: [{ latitude: 46.8, longitude: 9.83 }] };
const TAGE = {
  daily: {
    time: ["2026-09-01", "2026-09-02"],
    temperature_2m_min: [9.4, 8.6],
    temperature_2m_max: [18.2, 19.1],
    weather_code: [3, 95],
    precipitation_sum: [0, 6.4],
    precipitation_probability_max: [5, 100],
    wind_speed_10m_max: [12, 26],
  },
};

/** fetch-Attrappe: merkt sich die abgefragten Ortsnamen. */
function holenMit(treffer) {
  const gefragt = [];
  const holen = async (url) => {
    const u = String(url);
    if (u.includes("geocoding-api")) {
      const name = decodeURIComponent(new URL(u).searchParams.get("name") ?? "");
      gefragt.push(name);
      return { ok: true, json: async () => (treffer.includes(name) ? GEO : { results: [] }) };
    }
    return { ok: true, json: async () => TAGE };
  };
  return { holen, gefragt };
}

test("die Vorhersage wird lesbar aufbereitet", async (t) => {
  const { holen } = holenMit(["Davos"]);
  const echt = globalThis.fetch;
  globalThis.fetch = holen;
  t.after(() => { globalThis.fetch = echt; });

  const s = await executeWeatherTool("egal", { ort: "Davos", tage: 2 });
  assert.match(s, /Davos/);
  assert.match(s, /keine Websuche/, "die Herkunft muss dranstehen");
  assert.match(s, /9 bis 18 °C/, "gerundete Min/Max");
  // Regen und Wind NUR wenn sie eine Rolle spielen — sonst ist jede Zeile
  // voller Nullen und das Wesentliche geht darin unter.
  const [, tag1, tag2] = s.split("\n");
  assert.ok(!tag1.includes("Regen"), `Tag ohne Regen soll ihn nicht nennen: ${tag1}`);
  assert.match(tag2, /Regen 100 % \/ 6.4 mm/);
  assert.match(tag2, /Wind bis 26 km\/h/);
});

test("ASCII-Umschreibung wird aufgeloest — der Coach schreibt 'Zuerich'", async (t) => {
  // Nur "Zürich" ist bekannt; der erste Versuch muss scheitern und der
  // zweite mit rueckverwandelten Umlauten treffen.
  const { holen, gefragt } = holenMit(["Zürich"]);
  const echt = globalThis.fetch;
  globalThis.fetch = holen;
  t.after(() => { globalThis.fetch = echt; });

  const s = await executeWeatherTool("egal", { ort: "Zuerich", tage: 1 });
  assert.match(s, /Wettervorhersage/, "der Umlaut-Rueckfall hat nicht gegriffen");
  assert.deepEqual(gefragt, ["Zuerich", "Zürich"], "erst wie geschrieben, dann mit Umlauten");
});

test("ein unbekannter Ort wird NICHT geraten", async (t) => {
  const { holen } = holenMit([]);
  const echt = globalThis.fetch;
  globalThis.fetch = holen;
  t.after(() => { globalThis.fetch = echt; });

  const s = await executeWeatherTool("egal", { ort: "Xyzabc" });
  assert.match(s, /keine Vorhersage holen/);
  assert.ok(!s.includes("°C"), "eine erfundene Vorhersage fuer einen Wettkampfort waere schlimmer als nichts");
});

// ── Das Wetter von heute im Kontext ─────────────────────────────────────────

test("ohne Antwort des Dienstes gibt es kein Wetter, auch kein ausgedachtes", async (t) => {
  const echt = globalThis.fetch;
  t.after(() => { globalThis.fetch = echt; });
  const { holen } = holenMit(["Bern"]);
  const HEUTE = { current: { temperature_2m: 1.6, weather_code: 3 }, daily: { temperature_2m_max: [4.2] } };
  const mitAntwort = (antwort) => async (url) => (String(url).includes("geocoding-api") ? holen(url) : antwort());

  globalThis.fetch = mitAntwort(() => ({ ok: true, json: async () => HEUTE }));
  assert.equal(weatherToText(await getWeather("Bern")), "aktuell 2°C, Tageshöchstwert 4°C, bedeckt");
  // Bis zum 24.12.2026 stand in jedem dieser Faelle «aktuell 20°C, Tageshöchstwert 24°C, wechselhaft» im Kontext.
  for (const [name, antwort] of [
    ["gestoert", () => ({ ok: false, status: 503, json: async () => ({}) })],
    ["leer", () => ({ ok: true, json: async () => ({}) })],
    ["ohne Zahl", () => ({ ok: true, json: async () => ({ current: { weather_code: 3 }, daily: { temperature_2m_max: [] } }) })],
    ["nicht erreichbar", () => { throw new Error("fetch failed"); }],
  ]) {
    globalThis.fetch = mitAntwort(antwort);
    assert.equal(await getWeather("Bern"), null, name);
  }
  assert.doesNotMatch(weatherToText(null), /\d/, "keine Zahl, die der Coach nennen koennte");
  assert.match(weatherToText(null), /nicht abrufbar.*kein Wetter und keine Temperatur/);
});

test("fuer einen unbekannten Wohnort gibt es nicht das Wetter von Zuerich", async (t) => {
  const { holen } = holenMit(["Zürich"]);
  const echt = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes("geocoding-api") ? holen(url) : { ok: true, json: async () => ({ current: { temperature_2m: 8, weather_code: 0 }, daily: { temperature_2m_max: [12] } }) });
  t.after(() => { globalThis.fetch = echt; });
  assert.equal(await getWeather("Xyzabc"), null, "im Kontext stuende sonst «Wetter in Xyzabc: aktuell 8°C»");
  assert.equal((await getWeather("Zürich")).tempC, 8);
});

test("ohne Ort kommt eine Rueckfrage, kein Absturz", async () => {
  assert.match(await executeWeatherTool("egal", {}), /Kein Ort angegeben/);
  assert.match(await executeWeatherTool("egal", { ort: "   " }), /Kein Ort angegeben/);
});

test("ueber sieben Tage wird die Unsicherheit benannt", async (t) => {
  const viele = {
    daily: {
      time: Array.from({ length: 10 }, (_, i) => `2026-09-${String(i + 1).padStart(2, "0")}`),
      temperature_2m_min: Array(10).fill(9),
      temperature_2m_max: Array(10).fill(18),
      weather_code: Array(10).fill(3),
      precipitation_sum: Array(10).fill(0),
      precipitation_probability_max: Array(10).fill(0),
      wind_speed_10m_max: Array(10).fill(5),
    },
  };
  const echt = globalThis.fetch;
  globalThis.fetch = async (url) =>
    String(url).includes("geocoding-api")
      ? { ok: true, json: async () => GEO }
      : { ok: true, json: async () => viele };
  t.after(() => { globalThis.fetch = echt; });

  const s = await executeWeatherTool("egal", { ort: "Davos", tage: 10 });
  assert.match(s, /unzuverlaessig/, "ohne den Hinweis liest sich Tag 10 wie Tag 1");
});

test("das Werkzeug verweist ausdruecklich von der Websuche weg", () => {
  // Ohne diesen Satz wuerde der Coach eine Wetterfrage ueber
  // consult_framework recherchieren — und veraltete Werte bekommen.
  assert.match(WEATHER_TOOL.description, /Websuche/);
  assert.match(WEATHER_TOOL.description, /consult_framework/);
  assert.ok(WEATHER_TOOL.input_schema.required.includes("ort"));
});

test("der Katalog kennt das Werkzeug", () => {
  // tests/werkzeugKatalog.test.mjs prueft das ohnehin gegen COACH_TOOLS —
  // hier steht es nochmal, weil der Katalog der Ort ist, an dem der Coach
  // liest, WANN er es nimmt.
  const e = WERKZEUG_KATALOG.find((x) => x.name === WEATHER_TOOL.name);
  assert.ok(e, "kein Katalogeintrag");
  assert.match(e.wann, /Wohnort/, "der eigentliche Anlass fehlt");
  assert.match(e.achtung, /consult_framework/);
});
