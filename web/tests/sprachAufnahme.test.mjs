// Die Formatwahl im Browser — ohne Browser.
//
// waehleAufnahmeFormat bekommt die Pruefung als Funktion; hier antworten
// drei nachgestellte Browser auf dieselbe Kandidatenliste so, wie sie es
// wirklich tun (Chromium gemessen am 03.09.2026, Safari und Firefox nach
// ihrer Dokumentation).
import { test } from "node:test";
import assert from "node:assert/strict";

const { AUFNAHME_KANDIDATEN, MAX_AUFNAHME_SEKUNDEN, formatDauer, kannAufnehmen, waehleAufnahmeFormat } =
  await import("../lib/sprachAufnahme.ts");

test("die Formatwahl je Browser", (t) => {
  t.test("Chromium: kann alles — nimmt Opus in WebM (kleiner, besser fuer Sprache)", () => {
    const chromium = (m) => ["audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/mp4;codecs=opus", "audio/webm;codecs=opus", "audio/webm"].includes(m);
    assert.deepEqual(waehleAufnahmeFormat(chromium), { mime: "audio/webm;codecs=opus", format: "webm", endung: "webm" });
  });
  t.test("Safari/iOS: nur MP4 — wird m4a", () => {
    const safari = (m) => m === "audio/mp4" || m === "audio/mp4;codecs=mp4a.40.2";
    assert.equal(waehleAufnahmeFormat(safari).format, "m4a");
  });
  t.test("aelteres Firefox: nur Ogg/Opus — wird ogg", () => {
    assert.equal(waehleAufnahmeFormat((m) => m === "audio/ogg;codecs=opus").format, "ogg");
  });
  t.test("gar nichts -> null, und ein werfendes isTypeSupported bricht nicht", () => {
    assert.equal(waehleAufnahmeFormat(() => false), null);
    assert.equal(
      waehleAufnahmeFormat((m) => {
        if (m.includes("webm")) throw new Error("unbekannt");
        return m === "audio/mp4";
      }).format,
      "m4a",
    );
  });
  t.test("jeder Kandidat hat ein Format, das der Server kennt", () => {
    for (const k of AUFNAHME_KANDIDATEN) assert.ok(["webm", "ogg", "m4a"].includes(k.format), k.mime);
  });
});

test("Dauer-Anzeige und Umgebung", () => {
  assert.equal(formatDauer(0), "0:00");
  assert.equal(formatDauer(7), "0:07");
  assert.equal(formatDauer(67.9), "1:07");
  assert.equal(formatDauer(-3), "0:00");
  assert.equal(MAX_AUFNAHME_SEKUNDEN, 300);
  // Auf dem Server (und in Node) gibt es kein Mikrofon — der Knopf darf dort nie rendern.
  assert.equal(kannAufnehmen(), false);
});
