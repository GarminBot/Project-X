/**
 * Ein Domainwechsel darf Telegram nicht dauerhaft abschalten.
 *
 * ── DER VORFALL ────────────────────────────────────────────────────────────
 * Nach dem Wechsel auf sniixx.com kam kein einziges Telegram-Update mehr an.
 * Gemessen: die alte Adresse antwortet mit 308 auf sniixx.com, und Telegram
 * folgt bei einem Webhook keiner Weiterleitung. Der Kanal war tot.
 *
 * Das Bittere daran war nicht der Ausfall, sondern dass er sich nicht heilen
 * konnte: ALLE Selbstheilungs-Pfade starten in istEchterTelegramAufruf(),
 * also bei einem eingehenden Update — und genau das kam ja nicht mehr an. Und
 * auf /admin stand die ganze Zeit "gesichert ✓", weil dort nur unsere eigene
 * Aufzeichnung stand, nicht das, was Telegram tatsaechlich hat.
 *
 * Geprueft werden hier die beiden Entscheidungen, ohne Netz und ohne
 * Datenbank — der Rest der Funktion ist Ein- und Ausgabe.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { entscheideVorab, entscheideNachAbfrage, ABFRAGE_ABSTAND_MS } from "../lib/telegramWebhook.ts";

const JETZT = 1_757_000_000_000;
const NEU = "https://sniixx.com/api/telegram/webhook";
const ALT = "https://project-x-gamma-five.vercel.app/api/telegram/webhook";

/** Vollstaendige Eingabe mit sinnvollen Vorgaben. */
function eingabe(ueberschreibe = {}) {
  return { token: true, geheimnis: true, erwartet: NEU, jetzt: JETZT, ...ueberschreibe };
}

test("der Normalfall kostet keinen Netzaufruf", () => {
  const e = entscheideVorab(eingabe({ gemerkt: NEU }));
  assert.equal(e.art, "unveraendert");
});

test("ein Domainwechsel loest eine Abfrage aus", () => {
  const e = entscheideVorab(eingabe({ gemerkt: ALT, letzteAbfrage: 0 }));
  assert.equal(e.art, "fragen");
});

test("ohne gemerkte Adresse wird gefragt (Zeile aus der Zeit davor)", () => {
  const e = entscheideVorab(eingabe({ letzteAbfrage: 0 }));
  assert.equal(e.art, "fragen");
});

test("eine zweite Abfrage kurz danach wird gedrosselt", () => {
  const gerade = entscheideVorab(eingabe({ gemerkt: ALT, letzteAbfrage: JETZT - 60_000 }));
  assert.equal(gerade.art, "uebersprungen");
  assert.equal(gerade.grund, "gedrosselt");

  // Genau an der Grenze ist die Drossel abgelaufen.
  const spaeter = entscheideVorab(eingabe({ gemerkt: ALT, letzteAbfrage: JETZT - ABFRAGE_ABSTAND_MS }));
  assert.equal(spaeter.art, "fragen");
});

test("ohne Token oder Geheimnis passiert gar nichts", () => {
  assert.equal(entscheideVorab(eingabe({ token: false })).art, "uebersprungen");
  assert.equal(entscheideVorab(eingabe({ geheimnis: false })).art, "uebersprungen");
});

test("eine lokale Adresse wird NIE registriert", () => {
  // Sonst zeigte der echte Bot auf einen Entwicklungsrechner und waere fuer
  // alle tot.
  for (const url of [
    "http://localhost:3000/api/telegram/webhook",
    "http://127.0.0.1:3000/api/telegram/webhook",
  ]) {
    const e = entscheideVorab(eingabe({ erwartet: url, letzteAbfrage: 0 }));
    assert.equal(e.art, "uebersprungen", url);
    assert.equal(e.grund, "lokale Adresse");
  }
});

test("die Drossel steht NACH der Localhost-Sperre", () => {
  // Sonst haette eine lokale Umgebung die Drossel gefuellt und die echte
  // Pruefung damit ausgebremst.
  const e = entscheideVorab(eingabe({ erwartet: "http://localhost:3000/x", letzteAbfrage: 0, gemerkt: ALT }));
  assert.equal(e.grund, "lokale Adresse");
});

test("stimmt die registrierte Adresse, wird nicht neu registriert", () => {
  const e = entscheideNachAbfrage(NEU, NEU);
  assert.equal(e.art, "bestaetigt");
});

test("der gemeldete Fall: Telegram zeigt auf die alte Domain", () => {
  const e = entscheideNachAbfrage(NEU, ALT);
  assert.equal(e.art, "registrieren");
  assert.equal(e.alt, ALT);
});

test("gar keine Adresse bei Telegram wird lesbar benannt", () => {
  const e = entscheideNachAbfrage(NEU, "");
  assert.equal(e.art, "registrieren");
  assert.equal(e.alt, "(keine)");
});

test("ist Telegram nicht erreichbar, wird nichts registriert", () => {
  // Wichtig: NICHT "registrieren" — sonst schriebe ein Netzfehler eine
  // Adresse fest, die wir gar nicht bestaetigen konnten.
  const e = entscheideNachAbfrage(NEU, null);
  assert.equal(e.art, "fehlgeschlagen");
});
