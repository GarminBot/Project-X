// Der Batch-Parser der Android-Sync-App (lib/healthConnect/format.ts): Form
// pruefen, ohne Datenbank. Dieselbe Regel wie beim iOS-Format: ein kaputter
// Datensatz faellt EINZELN mit Grund, ein kaputter Batch als Ganzes. Dazu
// die Regel, an der das Loeschen im Fenster haengt: vollstaendig ist nur, was
// ausdruecklich `true` ist.
import { test } from "node:test";
import assert from "node:assert/strict";

const { parseHcBatch, HC_GRENZEN } = await import("../lib/healthConnect/format.ts");

const BASIS = {
  format: "hc1",
  app: { version: "0.2.0", build: "1", android: "34" },
  device: { tzOffsetMin: 60, model: "SM-S918B", hersteller: "samsung" },
  trigger: "vordergrund",
  fenster: { von: "2026-10-24", bis: "2026-10-31" },
  vollstaendig: { einheiten: true, naechte: true, messungen: true, tage: true },
};
const einheit = (over = {}) => ({
  id: "e-1",
  herkunft: "com.sec.android.app.shealth",
  geraet: "Galaxy Watch7",
  start: "2026-10-30T16:00:00Z",
  ende: "2026-10-30T16:45:00Z",
  startOffsetMin: 60,
  typ: "RUNNING",
  distanzM: 8200,
  pulsMittel: 152,
  ...over,
});

test("ein sauberer Batch kommt vollstaendig durch", () => {
  const r = parseHcBatch({
    ...BASIS,
    einheiten: [einheit()],
    naechte: [{ id: "n-1", herkunft: "com.huami.watch.hmwatchmanager", start: "2026-10-30T22:10:00Z", ende: "2026-10-31T05:40:00Z", phasen: [{ start: "2026-10-30T22:10:00Z", ende: "2026-10-30T23:00:00Z", stufe: "deep" }] }],
    messungen: [{ id: "m-1", art: "ruhepuls", zeit: "2026-10-31T06:00:00Z", wert: 48, herkunft: "com.huami.watch.hmwatchmanager" }],
    tage: [{ datum: "2026-10-31", schritte: 9843.4, aktivKcal: 512, herkunft: ["com.sec.android.app.shealth"] }],
    protokoll: [{ at: "2026-10-31T06:01:00Z", trigger: "hintergrund", dauerMs: 900, samples: 4, ergebnis: "ok" }],
  });
  assert.equal(r.ok, true, r.fehler);
  assert.equal(r.batch.einheiten.length, 1);
  assert.ok(r.batch.einheiten[0].start instanceof Date);
  assert.equal(r.batch.einheiten[0].stub, false);
  assert.equal(r.batch.naechte[0].phasen[0].stufe, "DEEP", "Stufe wird gross geschrieben angenommen");
  assert.equal(r.batch.messungen[0].wert, 48);
  assert.equal(r.batch.tage[0].schritte, 9843, "Schritte ganzzahlig");
  assert.deepEqual(r.batch.vollstaendig, { einheiten: true, naechte: true, messungen: true, tage: true });
  assert.equal(r.batch.protokoll.length, 1);
  assert.equal(r.abgelehnt.length, 0);
});

test("Batch-Fehler: falsches Format, keine Version, kein Offset, kein Fenster, verdrehtes oder zu langes Fenster", () => {
  assert.equal(parseHcBatch("x").ok, false);
  assert.equal(parseHcBatch({ ...BASIS, format: "v1" }).ok, false, "ein iOS-Batch ist kein hc1");
  assert.equal(parseHcBatch({ ...BASIS, app: {} }).ok, false);
  assert.equal(parseHcBatch({ ...BASIS, device: { tzOffsetMin: 900 } }).ok, false);
  assert.equal(parseHcBatch({ ...BASIS, device: { tzOffsetMin: 60.5 } }).ok, false);
  assert.equal(parseHcBatch({ ...BASIS, fenster: undefined }).ok, false);
  assert.equal(parseHcBatch({ ...BASIS, fenster: { von: "2026-10-31", bis: "2026-10-24" } }).ok, false);
  assert.equal(parseHcBatch({ ...BASIS, fenster: { von: "2026-02-30", bis: "2026-03-01" } }).ok, false, "kein gueltiger Kalendertag");
  assert.equal(parseHcBatch({ ...BASIS, fenster: { von: "2026-01-01", bis: "2026-10-31" } }).ok, false, `ueber ${HC_GRENZEN.fensterTage} Tage`);
  const zuViele = Array.from({ length: HC_GRENZEN.einheiten + 1 }, (_, i) => einheit({ id: `e-${i}` }));
  assert.equal(parseHcBatch({ ...BASIS, einheiten: zuViele }).ok, false);
});

test("vollstaendig zaehlt nur bei ausdruecklichem true — fehlt das Feld, wird nichts geloescht", () => {
  const r = parseHcBatch({ ...BASIS, vollstaendig: { einheiten: "true", naechte: 1, messungen: true } });
  assert.equal(r.ok, true);
  assert.deepEqual(r.batch.vollstaendig, { einheiten: false, naechte: false, messungen: true, tage: false });
  const ohne = parseHcBatch({ ...BASIS, vollstaendig: undefined });
  assert.deepEqual(ohne.batch.vollstaendig, { einheiten: false, naechte: false, messungen: false, tage: false });
});

test("kaputte Datensaetze fallen einzeln, mit Grund — der Rest kommt durch", () => {
  const r = parseHcBatch({
    ...BASIS,
    einheiten: [
      einheit({ id: "gut" }),
      einheit({ id: "ohne-typ", typ: "" }),
      einheit({ id: "verdreht", start: "2026-10-30T17:00:00Z", ende: "2026-10-30T16:00:00Z" }),
      einheit({ id: "zu-lang", ende: "2026-11-01T16:45:00Z" }),
      einheit({ id: "a b" }),
    ],
    messungen: [
      { id: "m-1", art: "blutdruck", zeit: "2026-10-31T06:00:00Z", wert: 120 },
      { id: "m-2", art: "gewicht", zeit: "kaputt", wert: 70 },
      { id: "m-3", art: "gewicht", zeit: "2026-10-31T06:00:00Z" },
    ],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.batch.einheiten.map((e) => e.id), ["gut"]);
  assert.equal(r.batch.messungen.length, 0);
  const gruende = r.abgelehnt.map((a) => a.grund).join(" | ");
  assert.match(gruende, /typ fehlt/);
  assert.match(gruende, /ende vor start/);
  assert.match(gruende, /ueber 24 Stunden/);
  assert.match(gruende, /id fehlt oder unzulaessig/);
  assert.match(gruende, /unbekannte Messart blutdruck/);
  assert.match(gruende, /zeit unlesbar/);
  assert.match(gruende, /wert fehlt/);
});

test("Stub: nur Kennung und Zeit zaehlen — ohne Typ gueltig, alle Messwerte leer", () => {
  const r = parseHcBatch({ ...BASIS, einheiten: [{ id: "s-1", stub: true, start: "2026-10-30T16:00:00Z", ende: "2026-10-30T16:45:00Z", pulsMittel: 150 }] });
  assert.equal(r.ok, true);
  const [s] = r.batch.einheiten;
  assert.equal(s.stub, true);
  assert.equal(s.typ, "");
  assert.equal(s.pulsMittel, null, "ein Stub traegt keine Werte");
});

test("unplausible Einzelwerte werden null statt Fehler: negative Distanz, Bewegungszeit laenger als die Spanne", () => {
  const r = parseHcBatch({ ...BASIS, einheiten: [einheit({ distanzM: -5, aktivSek: 99999 })] });
  const [e] = r.batch.einheiten;
  assert.equal(e.distanzM, null);
  assert.equal(e.aktivSek, null, "mehr Bewegungszeit als Spanne gibt es nicht");
});

test("unbekannte Schlafstufe zaehlt als UNKNOWN, statt die Nacht zu verwerfen", () => {
  const r = parseHcBatch({
    ...BASIS,
    naechte: [{ id: "n-1", start: "2026-10-30T22:00:00Z", ende: "2026-10-31T06:00:00Z", phasen: [{ start: "2026-10-30T22:00:00Z", ende: "2026-10-30T23:00:00Z", stufe: "TRAEUMEN" }] }],
  });
  assert.equal(r.batch.naechte[0].phasen[0].stufe, "UNKNOWN");
});

test("dieselbe Kennung zweimal: die spaetere gewinnt", () => {
  const r = parseHcBatch({ ...BASIS, einheiten: [einheit({ distanzM: 1000 }), einheit({ distanzM: 2000 })] });
  assert.equal(r.batch.einheiten.length, 1);
  assert.equal(r.batch.einheiten[0].distanzM, 2000);
});
