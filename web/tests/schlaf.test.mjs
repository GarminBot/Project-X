// Phase 3: Teil-Scan erkennen, Vorbehalt setzen, Korrektur schicken.
//
// Der gemeldete Fall: die Uhr verliert die Verbindung zum Handy, Garmins Cloud
// haelt einen Teil-Scan von 4.1 h, und unsere Naeherung liest ihn als fertig —
// er ist ja maximal stabil, weil nichts mehr nachkommt. Die Morgennachricht
// ging mit 4 h raus; tatsaechlich waren es 10.3.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KORREKTUR_SCHWELLE_H,
  istBestaetigt,
  schlafGuete,
  schlafNorm,
  teilscanVerdacht,
} from "../lib/engines/schlafGuete.ts";
import { pruefeKorrektur } from "../lib/schlafKorrektur.ts";

test("Status-Klassifikation: die drei echten Garmin-Werte", async (t) => {
  await t.test("enhanced_confirmed_final ist fertig", () => {
    assert.equal(schlafGuete("enhanced_confirmed_final"), "final");
    assert.equal(istBestaetigt("enhanced_confirmed_final"), true);
  });

  await t.test("enhanced_confirmed ist NICHT fertig — der eigentliche Fund", () => {
    // Ueber 90 Produktionsnaechte: 84x final, 6x das hier, 0x AUTO_TENTATIVE.
    // Bisher fiel dieser Wert durch beide Pruefungen in die Naeherung.
    assert.equal(schlafGuete("enhanced_confirmed"), "gewertet");
    assert.equal(istBestaetigt("enhanced_confirmed"), false);
  });

  await t.test("AUTO_TENTATIVE und PENDING_SCORE bleiben vorlaeufig", () => {
    assert.equal(schlafGuete("AUTO_TENTATIVE"), "vorlaeufig");
    assert.equal(schlafGuete("PENDING_SCORE"), "vorlaeufig");
  });

  await t.test("ohne Status ist es unbekannt, nicht final", () => {
    // Polar, Suunto, Oura, Apple Health liefern keinen.
    for (const s of [null, undefined, "", "   "]) assert.equal(schlafGuete(s), "unbekannt", String(s));
    assert.equal(istBestaetigt(null), false);
  });

  await t.test("WHOOP SCORED gilt als fertig (Regression)", () => {
    assert.equal(schlafGuete("SCORED"), "final");
  });
});

test("Teil-Scan: beide Signale muessen zusammenkommen", async (t) => {
  const norm = 8;

  await t.test("der gemeldete Fall wird erkannt", () => {
    const b = teilscanVerdacht({ stunden: 4.1, status: "enhanced_confirmed", norm });
    assert.equal(b.verdacht, true);
    assert.match(b.grund, /Teil-Scan/);
  });

  await t.test("kurze Nacht MIT Bestaetigung ist echt, kein Verdacht", () => {
    // Es gibt wirklich kurze Naechte, und gerade dann soll der Coach etwas
    // dazu sagen. Blockieren waere hier der Fehler.
    assert.equal(teilscanVerdacht({ stunden: 4.1, status: "enhanced_confirmed_final", norm }).verdacht, false);
  });

  await t.test("normale Nacht ohne Bestaetigung ist kein Verdacht", () => {
    assert.equal(teilscanVerdacht({ stunden: 7.5, status: "enhanced_confirmed", norm }).verdacht, false);
  });

  await t.test("ohne Norm greift die absolute Schwelle", () => {
    assert.equal(teilscanVerdacht({ stunden: 3.2, status: "enhanced_confirmed", norm: null }).verdacht, true);
    assert.equal(teilscanVerdacht({ stunden: 6.0, status: "enhanced_confirmed", norm: null }).verdacht, false);
  });

  await t.test("kein Wert, kein Verdacht", () => {
    assert.equal(teilscanVerdacht({ stunden: null, status: "enhanced_confirmed", norm }).verdacht, false);
  });
});

test("Norm: Median, und erst ab genug Naechten", async (t) => {
  await t.test("unter zehn Naechten gibt es keine Norm", () => {
    assert.equal(schlafNorm([7, 8, 7.5, 8.2, 7.8]), null);
  });

  await t.test("ein einzelner Teil-Scan zieht den Median nicht", () => {
    // Genau deshalb Median statt Mittelwert: sonst senkt ein Teil-Scan die
    // Schwelle, an der der naechste auffallen soll.
    const mitAusreisser = [8, 8, 8, 8, 8, 8, 8, 8, 8, 0.5];
    assert.equal(schlafNorm(mitAusreisser), 8);
  });

  await t.test("Nullen und Muell fallen raus", () => {
    assert.equal(schlafNorm([8, 8, 8, 8, 8, 8, 8, 8, 8, 8, null, undefined, 0, NaN]), 8);
  });
});

test("Korrektur: wann sie faellig ist und wie sie klingt", async (t) => {
  const basis = { gemeldet: 4.1, aktuell: 10.3, status: "enhanced_confirmed_final", briefingGesendet: true, schonKorrigiert: false };

  await t.test("der gemeldete Fall loest aus", () => {
    const k = pruefeKorrektur(basis);
    assert.equal(k.faellig, true);
    assert.match(k.text, /Teil-Scan/);
    assert.match(k.text, /4\.1 h/);
    assert.match(k.text, /10\.3 h/);
  });

  await t.test("ohne verschickte Morgennachricht gibt es nichts zu korrigieren", () => {
    assert.equal(pruefeKorrektur({ ...basis, briefingGesendet: false }).faellig, false);
  });

  await t.test("hoechstens einmal pro Tag", () => {
    assert.equal(pruefeKorrektur({ ...basis, schonKorrigiert: true }).faellig, false);
  });

  await t.test("unter der Schwelle ist es Rauschen", () => {
    assert.equal(pruefeKorrektur({ ...basis, gemeldet: 7.5, aktuell: 8.2 }).faellig, false);
    // Genau auf der Schwelle zaehlt noch.
    assert.equal(pruefeKorrektur({ ...basis, gemeldet: 7, aktuell: 7 + KORREKTUR_SCHWELLE_H }).faellig, true);
  });

  await t.test("gegen einen selbst unbestaetigten Wert wird NICHT korrigiert", () => {
    // Sonst korrigiert man einen Zwischenstand mit dem naechsten und schickt
    // mehrere Nachrichten hintereinander.
    assert.equal(pruefeKorrektur({ ...basis, status: "enhanced_confirmed" }).faellig, false);
  });

  await t.test("ein ausgeloester Alarm wird ausdruecklich zurueckgenommen", () => {
    const k = pruefeKorrektur({ ...basis, alarmGesendet: true });
    assert.match(k.text, /gegenstandslos|vergiss/);
  });

  await t.test("auch nach unten wird korrigiert, aber anders formuliert", () => {
    const k = pruefeKorrektur({ ...basis, gemeldet: 9, aktuell: 6 });
    assert.equal(k.faellig, true);
    assert.doesNotMatch(k.text, /Teil-Scan/);
    assert.match(k.text, /weniger als gedacht/);
  });

  await t.test("aus einer Schlafdauer folgt kein Urteil und keine haertere Einheit, nur seine Erholung (R-142)", () => {
    const erholung = "Erholung 74/100 (Bereit)";
    for (const lage of [basis, { ...basis, alarmGesendet: true }, { ...basis, gemeldet: 9, aktuell: 6 }]) {
      const ohne = pruefeKorrektur(lage).text, mit = pruefeKorrektur({ ...lage, erholung }).text;
      for (const text of [ohne, mit]) {
        assert.doesNotMatch(text, /erholt|ambitioniert|getrost|Plan gilt/);
        assert.doesNotMatch(text, /geaendert|fuehl/, "Umlaute im Text an ihn");
      }
      assert.doesNotMatch(ohne, /Erholung/);
      assert.ok(mit.includes(` Mit dem neuen Wert: ${erholung}.`), mit);
    }
    assert.match(pruefeKorrektur(basis).text, /Dein Training für heute bleibt, wie es ist\.$/);
    // Ist das Training gemacht, steht nichts mehr dazu (26.12.2026).
    assert.match(pruefeKorrektur({ ...basis, noch: false }).text, /h Schlaf\.$/);
    assert.match(pruefeKorrektur({ ...basis, gemeldet: 9, aktuell: 6, noch: false }).text, /weniger als gedacht\.$/);
  });

  await t.test("Zahlen als Ziffern, keine ausgeschriebenen Woerter", () => {
    assert.doesNotMatch(pruefeKorrektur(basis).text, /\bvier\b|\bzehn\b/i);
  });
});

test("Zustand: der gemeldete Wert ueberlebt die naechsten Laeufe", async (t) => {
  const { pruefeAufwachen } = await import("../lib/engines/wake.ts");
  const HEUTE = "2026-08-18";
  const basis = {
    todayIso: HEUTE,
    schlafSignalMoeglich: true,
    wunschStunde: null,
    aktuelleStunde: 9,
    aktuelleMinute: 0,
    jetzt: new Date(`${HEUTE}T09:00:00Z`),
  };

  await t.test("gemeldetStunden bleibt erhalten, wenn sich der Wert aendert", () => {
    // DER FEHLER, DEN DIESE PRUEFUNG FAENGT: neuerZustand wurde frueher
    // komplett neu gebaut. Jeder Lauf haette damit den gemeldeten Wert
    // geloescht — und ohne ihn kann die Korrektur nie feststellen, DASS sich
    // etwas geaendert hat.
    const r = pruefeAufwachen({
      ...basis,
      sleepHours: 10.3,
      sleepStatus: "enhanced_confirmed_final",
      vorher: { date: HEUTE, sleepHours: 4.1, sleepStatus: "enhanced_confirmed", seenAt: `${HEUTE}T06:00:00Z`, gemeldetStunden: 4.1, gemeldetAm: `${HEUTE}T06:05:00Z` },
    });
    assert.equal(r.neuerZustand?.gemeldetStunden, 4.1);
    assert.equal(r.neuerZustand?.sleepHours, 10.3);
  });

  await t.test("korrekturGesendet ueberlebt ebenfalls", () => {
    const r = pruefeAufwachen({
      ...basis,
      sleepHours: 10.5,
      sleepStatus: "enhanced_confirmed_final",
      vorher: { date: HEUTE, sleepHours: 10.3, sleepStatus: "enhanced_confirmed_final", seenAt: `${HEUTE}T08:00:00Z`, gemeldetStunden: 4.1, korrekturGesendet: true },
    });
    assert.equal(r.neuerZustand?.korrekturGesendet, true);
  });

  await t.test("an einem NEUEN Tag wird bewusst neu angefangen", () => {
    const r = pruefeAufwachen({
      ...basis,
      sleepHours: 7.9,
      sleepStatus: "enhanced_confirmed_final",
      vorher: { date: "2026-08-17", sleepHours: 4.1, seenAt: "2026-08-17T06:00:00Z", gemeldetStunden: 4.1, korrekturGesendet: true },
    });
    assert.equal(r.neuerZustand?.gemeldetStunden, undefined);
    assert.equal(r.neuerZustand?.korrekturGesendet, undefined);
    assert.equal(r.neuerZustand?.date, HEUTE);
  });
});
