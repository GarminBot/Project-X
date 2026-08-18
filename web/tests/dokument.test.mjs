// Phase 2: Dateien duerfen nie stillschweigend verschwinden.
//
// Der gemeldete Fall war ein PDF, das "nie ankam". Die Produktionsdaten zeigen
// das Gegenteil — der Gedaechtnis-Eintrag entstand mit 7'007 Zeichen. Was
// fehlte, war die Rueckmeldung: der Chat-Aufruf danach lief in die Frist, die
// Function in den harten Abbruch, und der Athlet sah gar nichts.
//
// Ueber Telegram gab es den echten stillen Ausfall: dort existierte
// ueberhaupt kein Dokument-Zweig, der Handler endete mit `if (!text) return;`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dokumentArt, bildTypFuer } from "../lib/telegramDatei.ts";

test("Dokument-Erkennung: jeder Fall landet in einem Zweig", async (t) => {
  await t.test("PDF wird gelesen", () => {
    assert.equal(dokumentArt("application/pdf"), "pdf");
  });

  await t.test("ein Foto 'als Datei' bleibt ein Foto", () => {
    for (const m of ["image/jpeg", "image/jpg", "image/png", "image/webp"]) {
      assert.equal(dokumentArt(m), "bild", m);
    }
  });

  await t.test("Telegrams Zusatzparameter stoeren nicht", () => {
    // Telegram haengt gelegentlich Parameter an ("application/pdf; qs=0.001").
    assert.equal(dokumentArt("application/pdf; qs=0.001"), "pdf");
    assert.equal(dokumentArt("IMAGE/JPEG"), "bild");
    assert.equal(dokumentArt("  application/pdf  "), "pdf");
  });

  await t.test("alles andere bekommt eine ehrliche Absage, nicht Schweigen", () => {
    for (const m of [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "application/zip",
      "video/mp4",
      "application/octet-stream",
      undefined,
      "",
    ]) {
      assert.equal(dokumentArt(m), "unbekannt", String(m));
    }
  });

  await t.test("ein PDF darf NIE als Bild durchgehen", () => {
    // Genau dieser Fall waere ein 400 bei Anthropic: der Coach kann nur
    // image/jpeg|png|webp, ein PDF unter falschem Typ waere ein Fehler ohne
    // erkennbare Ursache.
    assert.notEqual(dokumentArt("application/pdf"), "bild");
  });
});

test("Bildtyp: der Coach bekommt nur, was er versteht", async (t) => {
  await t.test("die drei echten Typen kommen durch", () => {
    assert.equal(bildTypFuer("image/png"), "image/png");
    assert.equal(bildTypFuer("image/webp"), "image/webp");
    assert.equal(bildTypFuer("image/jpeg"), "image/jpeg");
  });

  await t.test("image/jpg ist derselbe wie image/jpeg", () => {
    assert.equal(bildTypFuer("image/jpg"), "image/jpeg");
  });

  await t.test("Unbekanntes faellt auf jpeg zurueck statt zu werfen", () => {
    // Erreichbar ist das nur ueber den Bild-Zweig, der schon geprueft hat —
    // ein Rueckfall ist trotzdem besser als eine Ausnahme im Webhook.
    assert.equal(bildTypFuer(undefined), "image/jpeg");
    assert.equal(bildTypFuer("image/heic"), "image/jpeg");
  });
});
