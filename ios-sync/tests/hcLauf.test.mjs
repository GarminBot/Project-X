// Ein Sync-Lauf auf Android (src/hcLauf.ts) mit einer Health-Connect-Attrappe
// und einem aufzeichnenden Upload. Festgehalten werden die Regeln, an denen
// haengt, dass nichts verloren geht und nichts falsch geloescht wird:
//   - "gesendet" waechst erst nach der Bestaetigung des Servers
//   - unveraenderte Einheiten gehen als Stub, geaenderte ganz
//   - eine Art, deren Lesen scheitert, ist NICHT vollstaendig (der Server
//     loescht dann nichts)
//   - geteilte Pakete: nur das letzte behauptet "vollstaendig" und traegt
//     jede Kennung als Stub
//   - das Fenster wird erst schmal, wenn der erste Lauf alles abgeliefert hat
import { test } from "node:test";
import assert from "node:assert/strict";

const { hcLauf, leererHcZustand, nachNeuerHcKopplung, ERST_FENSTER_TAGE } = await import("../src/hcLauf.ts");

const KOPPLUNG = { token: "t".repeat(20), url: "https://app.sniixx.com", plattform: "android" };
const JETZT = new Date("2026-10-31T09:00:00Z");
const ALLES = new Set(["einheiten", "naechte", "puls", "distanz", "ruhepuls", "hrv", "gewicht", "schritte", "aktivKcal", "hintergrund"]);

function einheit(id, tag, geaendert = "2026-10-30T18:00:00Z") {
  return { id, herkunft: "com.sec.android.app.shealth", geraet: "Galaxy Watch7", start: `${tag}T16:00:00.000Z`, ende: `${tag}T16:45:00.000Z`, startOffsetMin: 60, typ: "RUNNING", titel: null, aktivSek: null, geaendert };
}

function adapter(over = {}) {
  const aufrufe = { details: [], einheiten: [], tage: [] };
  const a = {
    aufrufe,
    status: async () => "ok",
    freigaben: async () => new Set(ALLES),
    einheiten: async (von, bis) => {
      aufrufe.einheiten.push({ von, bis });
      return [einheit("e1", "2026-10-30"), einheit("e2", "2026-10-29")];
    },
    details: async (e) => {
      aufrufe.details.push(e.id);
      return { pulsMittel: 150, distanzM: 8000, verlauf: null };
    },
    naechte: async () => [{ id: "n1", herkunft: "com.sec.android.app.shealth", geraet: null, start: "2026-10-30T22:00:00.000Z", ende: "2026-10-31T05:30:00.000Z", endeOffsetMin: 60, phasen: [] }],
    messungen: async () => [{ id: "m1", herkunft: null, geraet: null, art: "ruhepuls", zeit: "2026-10-31T06:00:00.000Z", offsetMin: 60, wert: 49 }],
    tage: async (von, bis) => {
      aufrufe.tage.push({ von, bis });
      return [{ datum: "2026-10-31", schritte: 4000, aktivKcal: 120, herkunft: ["com.sec.android.app.shealth"] }];
    },
    ...over,
  };
  return a;
}

function antwort(over = {}) {
  return { ok: true, einheiten: { geschrieben: 0, uebersprungen: 0, geloescht: 0, fehlend: [] }, tage: 1, rejected: [], verworfen: [], fensterTage: 8, serverTime: JETZT.toISOString(), dauerMs: 10, ...over };
}

function uploader(antworten = []) {
  const batches = [];
  let i = 0;
  const upload = async (k, b) => {
    batches.push(b);
    const r = antworten[i++] ?? { ok: true, antwort: antwort() };
    return r;
  };
  return { upload, batches };
}

const basis = (over = {}) => ({
  trigger: "test",
  kopplung: KOPPLUNG,
  zustand: leererHcZustand(),
  app: { version: "0.2.0", build: null, android: "34" },
  device: { tzOffsetMin: 60, model: "SM-S918B", hersteller: "samsung" },
  zeitbudgetMs: 60_000,
  uploadFristMs: 60_000,
  jetzt: () => JETZT,
  ...over,
});

test("erster Lauf: 30-Tage-Fenster, alles ganz, 'gesendet' erst nach der Bestaetigung, danach schmales Fenster", async () => {
  const hc = adapter();
  const { upload, batches } = uploader();
  const e = await hcLauf(basis({ hc, upload }));
  assert.equal(batches.length, 1);
  const b = batches[0];
  assert.equal(b.format, "hc1");
  assert.equal(b.fenster.bis, "2026-10-31");
  assert.equal(b.fenster.von, "2026-10-02", `${ERST_FENSTER_TAGE} Tage inklusive heute`);
  assert.deepEqual(b.vollstaendig, { einheiten: true, naechte: true, messungen: true, tage: true });
  assert.equal(b.einheiten.filter((x) => !x.stub).length, 2);
  assert.equal(b.einheiten[0].pulsMittel, 150, "Details sind dabei");
  assert.equal("geaendert" in b.einheiten[0], false, "die Aenderungszeit bleibt auf dem Telefon");
  assert.deepEqual(e.zustand.gesendet, { e1: "2026-10-30T18:00:00Z", e2: "2026-10-30T18:00:00Z" });
  assert.equal(e.zustand.erstLaufFertig, true);
  assert.equal(e.zustand.fensterTage, 8, "das Fenster kommt vom Server");
  assert.match(e.eintrag.ergebnis, /^ok — 2 Trainings, 1 Nacht, 1 Messwerte, 1 Tage/);

  // Zweiter Lauf: schmales Fenster, unveraenderte Einheiten als Stub, keine Details mehr.
  hc.aufrufe.details.length = 0;
  const zwei = uploader();
  const e2 = await hcLauf(basis({ hc, upload: zwei.upload, zustand: e.zustand }));
  assert.equal(zwei.batches[0].fenster.von, "2026-10-24", "acht Tage");
  assert.ok(zwei.batches[0].einheiten.every((x) => x.stub), "unveraendert = Stub");
  assert.deepEqual(hc.aufrufe.details, [], "keine Details fuer Unveraendertes");
  assert.deepEqual(e2.zustand.gesendet, e.zustand.gesendet);
});

test("eine in Health Connect GEAENDERTE Einheit geht ganz, die andere bleibt Stub", async () => {
  const zustand = { ...leererHcZustand(), erstLaufFertig: true, gesendet: { e1: "2026-10-30T18:00:00Z", e2: "alt" } };
  const hc = adapter();
  const { upload, batches } = uploader();
  const e = await hcLauf(basis({ hc, upload, zustand }));
  const [b] = batches;
  assert.equal(b.einheiten.find((x) => x.id === "e1").stub, true);
  assert.equal(b.einheiten.find((x) => x.id === "e2").stub, undefined);
  assert.deepEqual(hc.aufrufe.details, ["e2"]);
  assert.equal(e.zustand.gesendet.e2, "2026-10-30T18:00:00Z");
});

test("Upload scheitert: nichts wird als geschickt vermerkt — der naechste Lauf schickt dasselbe", async () => {
  const { upload } = uploader([{ ok: false, fehler: "HTTP 500 — Verarbeitung fehlgeschlagen", status: 500 }]);
  const e = await hcLauf(basis({ hc: adapter(), upload }));
  assert.deepEqual(e.zustand.gesendet, {});
  assert.equal(e.zustand.erstLaufFertig, false);
  assert.equal(e.mehr, true);
  assert.match(e.eintrag.ergebnis, /Upload fehlgeschlagen/);
});

test("401: Token abgewiesen — Sperre bis zur neuen Kopplung, die sie (und das Geschickte) aufhebt", async () => {
  const { upload } = uploader([{ ok: false, fehler: "HTTP 401", status: 401 }]);
  const e = await hcLauf(basis({ hc: adapter(), upload }));
  assert.equal(e.zustand.tokenUngueltig, true);
  const zwei = uploader();
  const e2 = await hcLauf(basis({ hc: adapter(), upload: zwei.upload, zustand: e.zustand }));
  assert.equal(zwei.batches.length, 0, "gesperrt: kein Upload mehr");
  assert.match(e2.eintrag.ergebnis, /neu koppeln/);
  const neu = nachNeuerHcKopplung({ ...e.zustand, gesendet: { x: "1" }, erstLaufFertig: true });
  assert.equal(neu.tokenUngueltig, false);
  assert.deepEqual(neu.gesendet, {}, "ein neuer Code kann ein anderes Konto sein");
  assert.equal(neu.erstLaufFertig, false);
});

test("Server meldet einen Stub als fehlend: beim naechsten Lauf geht die Einheit ganz", async () => {
  const zustand = { ...leererHcZustand(), erstLaufFertig: true, gesendet: { e1: "2026-10-30T18:00:00Z", e2: "2026-10-30T18:00:00Z" } };
  const { upload } = uploader([{ ok: true, antwort: antwort({ einheiten: { geschrieben: 0, uebersprungen: 0, geloescht: 0, fehlend: ["e1"] } }) }]);
  const e = await hcLauf(basis({ hc: adapter(), upload, zustand }));
  assert.equal(e.zustand.gesendet.e1, undefined);
  assert.ok(e.zustand.gesendet.e2);
});

test("Lesefehler einer Art: sie ist NICHT vollstaendig (der Server loescht nichts), die anderen gehen trotzdem", async () => {
  const hc = adapter({ einheiten: async () => { throw new Error("SecurityException: no background read"); } });
  const { upload, batches } = uploader();
  const e = await hcLauf(basis({ hc, upload }));
  assert.equal(batches[0].vollstaendig.einheiten, false);
  assert.equal(batches[0].vollstaendig.naechte, true);
  assert.equal(batches[0].einheiten.length, 0);
  assert.match(e.eintrag.ergebnis, /nicht lesbar: Trainings: SecurityException/);
  assert.equal(e.zustand.erstLaufFertig, false, "ein unvollstaendiger erster Lauf haelt das Fenster weit");
});

test("ohne Freigabe fuer eine Art wird sie gar nicht gelesen und nicht als vollstaendig gemeldet", async () => {
  const hc = adapter({ freigaben: async () => new Set(["naechte", "schritte"]) });
  const { upload, batches } = uploader();
  await hcLauf(basis({ hc, upload }));
  assert.deepEqual(hc.aufrufe.einheiten, []);
  assert.deepEqual(batches[0].vollstaendig, { einheiten: false, naechte: true, messungen: false, tage: true });
});

test("Zeit reicht nicht: eine geaenderte Einheit bleibt als Stub stehen, eine neue wartet — und das erste Fenster bleibt weit", async () => {
  let t = JETZT.getTime();
  const jetzt = () => new Date(t);
  const hc = adapter({
    einheiten: async () => [einheit("neu", "2026-10-30"), einheit("geaendert", "2026-10-29", "neu-geaendert")],
    details: async () => {
      t += 120_000; // jede Detail-Abfrage "dauert" zwei Minuten
      return {};
    },
  });
  const zustand = { ...leererHcZustand(), gesendet: { geaendert: "alt" } };
  const { upload, batches } = uploader();
  const e = await hcLauf(basis({ hc, upload, zustand, zeitbudgetMs: 60_000, jetzt }));
  const ids = batches[0].einheiten.map((x) => `${x.id}:${x.stub ? "stub" : "ganz"}`);
  assert.deepEqual(ids, ["neu:ganz", "geaendert:stub"], "die erste bekommt noch Details, dann ist das Budget weg");
  assert.equal(e.zustand.gesendet.geaendert, "alt", "die alte Fassung bleibt vermerkt — die neue kommt naechstes Mal");
  assert.equal(e.mehr, true);
  assert.equal(e.zustand.erstLaufFertig, false);
});

test("zu grosser Batch: Einheiten in Stuecken OHNE Vollstaendigkeit, das letzte traegt alle Kennungen als Stub", async () => {
  const gross = { schrittSek: 5, startAt: "2026-10-30T16:00:00Z", reihen: { heartRate: Array.from({ length: 540 }, () => 150) } };
  const hc = adapter({
    einheiten: async () => [einheit("a", "2026-10-30"), einheit("b", "2026-10-29"), einheit("c", "2026-10-28")],
    details: async () => ({ verlauf: gross }),
  });
  const { upload, batches } = uploader();
  const e = await hcLauf(basis({ hc, upload, maxBytes: 6_000 }));
  assert.ok(batches.length >= 3, `nur ${batches.length} Stuecke`);
  for (const b of batches.slice(0, -1)) {
    assert.equal(b.vollstaendig.einheiten, false, "ein Zwischenstueck darf nichts loeschen lassen");
    assert.ok(b.einheiten.every((x) => !x.stub));
  }
  const letztes = batches[batches.length - 1];
  assert.equal(letztes.vollstaendig.einheiten, true);
  assert.deepEqual(letztes.einheiten.map((x) => x.id).sort(), ["a", "b", "c"]);
  assert.ok(letztes.einheiten.every((x) => x.stub));
  assert.equal(letztes.naechte.length, 1, "Naechte und Tage kommen im letzten Stueck");
  assert.deepEqual(Object.keys(e.zustand.gesendet).sort(), ["a", "b", "c"]);
});

test("Health Connect fehlt oder ist nicht freigegeben: klarer Satz, kein Upload", async () => {
  for (const [status, satz] of [["update", /Update/], ["nein", /gibt es auf diesem Gerät nicht/]]) {
    const { upload, batches } = uploader();
    const e = await hcLauf(basis({ hc: adapter({ status: async () => status }), upload }));
    assert.equal(batches.length, 0);
    assert.match(e.eintrag.ergebnis, satz);
  }
  const { upload, batches } = uploader();
  const e = await hcLauf(basis({ hc: adapter({ freigaben: async () => new Set() }), upload }));
  assert.equal(batches.length, 0);
  assert.match(e.eintrag.ergebnis, /Alle freigeben/);
  const ohne = await hcLauf(basis({ hc: adapter(), upload, kopplung: null }));
  assert.equal(ohne.eintrag.ergebnis, "nicht gekoppelt");
});
