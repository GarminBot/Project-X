// Abschnitt 14.2.1 / R-45 — Tagesfluessigkeitsbedarf.
//
// Der Abschnitt gibt die Zahlen vor; geprueft wird deshalb vor allem, dass
// die Bausteine STAPELN und dass Baustein 2 und 3 nach den TATSAECHLICHEN
// Bedingungen skalieren statt nach der Tageshoechsttemperatur — das ist der
// Fehler, den das Dokument ausdruecklich benennt.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  basisBedarf,
  bedingungFuerSession,
  FEUCHTE_AUFSCHLAG,
  hitzeZuschlag,
  renderRehydration,
  tagesFluessigkeit,
  trainingsZuschlag,
} from "../lib/hydration.ts";

const draussen = (tempC, feuchtePct = null) => ({ tempC, feuchtePct, quelle: "session", indoor: false });

test("Baustein 1: Basis nach Koerpergewicht", async (t) => {
  await t.test("30-35 ml/kg, als Spanne", () => {
    assert.deepEqual(basisBedarf(70), { minMl: 2100, maxMl: 2450 });
  });
});

test("Baustein 2: Hitze nur oberhalb 30 Grad und nur anteilig", async (t) => {
  await t.test("28 Grad loesen gar nichts aus", () => {
    assert.equal(hitzeZuschlag(28, "voll"), null);
  });

  await t.test("volle Exposition ist das Vierfache der teilweisen Untergrenze", () => {
    assert.deepEqual(hitzeZuschlag(34, "voll"), { minMl: 500, maxMl: 1000, label: "ueber 4 h in der Hitze" });
  });

  await t.test("Buerojob mit klimatisiertem Tag bekommt NICHTS", () => {
    // Genau der im Dokument genannte Fall: "weder ein klimatisierter Buerojob
    // ... bekommt den vollen Hitzezuschlag, nur weil irgendwo am Tag 38 Grad
    // gemessen wurden."
    assert.equal(hitzeZuschlag(38, "keine"), null);
  });

  await t.test("unbekannte Exposition wird wie teilweise behandelt", () => {
    assert.deepEqual(hitzeZuschlag(34, "unbekannt")?.minMl, 150);
    assert.match(hitzeZuschlag(34, "unbekannt").label, /angenommen/);
  });
});

test("Baustein 3: Training nach der Bedingung ZUM Trainingszeitpunkt", async (t) => {
  await t.test("eine Stunde kuehl", () => {
    const z = trainingsZuschlag(60, draussen(18));
    assert.deepEqual([z.minMl, z.maxMl], [500, 750]);
  });

  await t.test("eine Stunde warm", () => {
    const z = trainingsZuschlag(60, draussen(28));
    assert.deepEqual([z.minMl, z.maxMl], [750, 1250]);
  });

  await t.test("eine Stunde heiss", () => {
    const z = trainingsZuschlag(60, draussen(35));
    assert.deepEqual([z.minMl, z.maxMl], [1500, 2500]);
  });

  await t.test("die Dauer geht linear ein", () => {
    const z = trainingsZuschlag(120, draussen(18));
    assert.deepEqual([z.minMl, z.maxMl], [1000, 1500]);
  });

  await t.test("schwuel erhoeht, trocken nicht", () => {
    const schwuel = trainingsZuschlag(60, draussen(28, 80));
    const trocken = trainingsZuschlag(60, draussen(28, 30));
    assert.equal(schwuel.minMl, Math.round((750 * (1 + FEUCHTE_AUFSCHLAG)) / 50) * 50);
    assert.equal(trocken.minMl, 750);
    assert.match(schwuel.label, /schwuel/);
  });

  await t.test("hohe Feuchte bei 12 Grad aendert nichts", () => {
    // Bei Kaelte ist die Verdunstung nicht der limitierende Faktor.
    assert.equal(trainingsZuschlag(60, draussen(12, 90)).minMl, 500);
  });

  await t.test("Indoor faellt auf die unterste Stufe (Fallback des Dokuments)", () => {
    const z = trainingsZuschlag(60, { tempC: null, feuchtePct: null, quelle: "unbekannt", indoor: true });
    assert.deepEqual([z.minMl, z.maxMl], [500, 750]);
  });

  await t.test("ohne Dauer gibt es keinen Zuschlag", () => {
    assert.equal(trainingsZuschlag(0, draussen(30)), null);
  });
});

test("Engine-Regel: die drei Bausteine STAPELN sich", async (t) => {
  await t.test("Basis + Hitze + Training", () => {
    const b = tagesFluessigkeit({
      gewichtKg: 70,
      maxTempC: 34,
      exposition: "teilweise",
      sessions: [{ dauerMin: 60, bedingung: draussen(28) }],
    });
    // 2100-2450 + 150-350 + 750-1250
    assert.deepEqual([b.minMl, b.maxMl], [3000, 4050]);
    assert.equal(b.zeilen.length, 3);
  });

  await t.test("nur der hoechste Einzelwert waere FALSCH", () => {
    const b = tagesFluessigkeit({ gewichtKg: 70, maxTempC: 34, exposition: "voll", sessions: [{ dauerMin: 60, bedingung: draussen(35) }] });
    assert.ok(b.minMl > 1500, `gestapelt erwartet, war ${b.minMl}`);
  });

  await t.test("ohne Gewicht gibt es KEINE Zahl", () => {
    assert.equal(tagesFluessigkeit({ gewichtKg: null, maxTempC: 34 }), null);
    assert.equal(tagesFluessigkeit({ gewichtKg: 12, maxTempC: 34 }), null);
    assert.equal(tagesFluessigkeit({ gewichtKg: 400, maxTempC: 34 }), null);
  });

  await t.test("ruhiger, kuehler Tag: nur die Basis", () => {
    const b = tagesFluessigkeit({ gewichtKg: 70, maxTempC: 21 });
    assert.deepEqual([b.minMl, b.maxMl], [2100, 2450]);
    assert.equal(b.zeilen.length, 1);
  });
});

test("Rehydration fuer die abgeschlossene Einheit (5.12)", async (t) => {
  await t.test("nennt die Quelle der Temperatur", () => {
    const t1 = renderRehydration(60, draussen(31));
    assert.match(t1, /31 Grad bei der Einheit/);
    assert.match(t1, /Spanne/);
  });

  await t.test("sagt ehrlich, wenn nichts gemessen wurde", () => {
    const t2 = renderRehydration(60, { tempC: null, feuchtePct: null, quelle: "unbekannt", indoor: false });
    assert.match(t2, /keine Wetterdaten/);
  });

  await t.test("ohne Dauer keine Zeile", () => {
    assert.equal(renderRehydration(0, draussen(20)), null);
  });
});

test("Herkunft der Bedingungen", async (t) => {
  await t.test("Garmins Wetterfeld der Aktivitaet gewinnt und kostet keinen Abruf", async () => {
    let abrufe = 0;
    const echt = globalThis.fetch;
    globalThis.fetch = async () => {
      abrufe += 1;
      throw new Error("haette nicht abrufen duerfen");
    };
    try {
      const b = await bedingungFuerSession({
        detail: { wetter: { tempC: 26.4, feuchte: 71 } },
        datum: "2026-08-17",
        city: "Zuerich",
      });
      assert.deepEqual(b, { tempC: 26, feuchtePct: 71, quelle: "session", indoor: false });
      assert.equal(abrufe, 0);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("Indoor fragt gar nicht erst nach dem Wetter", async () => {
    let abrufe = 0;
    const echt = globalThis.fetch;
    globalThis.fetch = async () => {
      abrufe += 1;
      throw new Error("haette nicht abrufen duerfen");
    };
    try {
      const b = await bedingungFuerSession({ detail: null, datum: "2026-08-17", city: "Zuerich", indoor: true });
      assert.equal(b.indoor, true);
      assert.equal(b.quelle, "unbekannt");
      assert.equal(abrufe, 0);
    } finally {
      globalThis.fetch = echt;
    }
  });

  await t.test("ohne Wohnort und ohne Garmin-Wetter bleibt es unbekannt", async () => {
    const b = await bedingungFuerSession({ detail: null, datum: "2026-08-17", city: null });
    assert.equal(b.quelle, "unbekannt");
    assert.equal(b.tempC, null);
  });
});
