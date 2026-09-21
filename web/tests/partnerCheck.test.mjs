// Der Eigen-Check (E5 Fall B): meine Verabredung gegen meinen Plan und mein Gate.
// Rein, ohne Datenbank. Nur das eigene Konto — hier verlaesst nichts das Konto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eigenCheckText, pruefeVerabredung } from "../lib/partnerCheck.ts";

const termin = (typ = "locker", dauerMin = 60, art = "partner") => ({ typ, dauerMin, art });

test("ohne Plan und ohne Gate: nichts zu sagen", () => {
  const c = pruefeVerabredung(termin(), null, null);
  assert.deepEqual(c, { konflikt: false, grund: null, empfehlung: "halten" });
  assert.equal(eigenCheckText(c), null);
});

test("Gate: Ruhetag-Angebot heisst absagen (locker: kleiner), jede Reduktion heisst kleiner", () => {
  assert.equal(pruefeVerabredung(termin("hart"), { kategorie: "hart", dauerMin: 60 }, { art: "ruhetag-anbieten", grund: "Stress 9/10" }).empfehlung, "absagen");
  assert.equal(pruefeVerabredung(termin("locker"), { kategorie: "locker", dauerMin: 60 }, { art: "ruhetag-anbieten" }).empfehlung, "kleiner");
  for (const art of ["volumen", "eine-stufe-runter", "zwei-stufen-runter", "reduzieren"]) {
    const c = pruefeVerabredung(termin("hart"), { kategorie: "hart", dauerMin: 60 }, { art });
    assert.equal(c.konflikt, true, art);
    assert.equal(c.empfehlung, "kleiner", art);
  }
  // Unveraendert und Praevention-erhoehen sind kein Konflikt.
  assert.equal(pruefeVerabredung(termin(), { kategorie: "locker", dauerMin: 60 }, { art: "unveraendert" }).konflikt, false);
  assert.equal(pruefeVerabredung(termin("kraft"), { kategorie: "kraft", dauerMin: 45 }, { art: "praevention-erhoehen" }).konflikt, false);
});

test("eigener Plan: Wettkampf und Ruhetag sind Konflikte, ein fester Termin nur fuer die Verabredung", () => {
  assert.equal(pruefeVerabredung(termin(), { kategorie: "wettkampf", dauerMin: 90 }, null).empfehlung, "absagen");
  assert.equal(pruefeVerabredung(termin("locker"), { kategorie: "ruhe", dauerMin: 0 }, null).empfehlung, "kleiner");
  assert.equal(pruefeVerabredung(termin("hart"), { kategorie: "ruhe", dauerMin: 0 }, null).empfehlung, "absagen");
  assert.equal(pruefeVerabredung(termin(), { kategorie: "fix", dauerMin: 90 }, null).konflikt, true);
  // Ein Clublauf IST der feste Termin des Tages — kein Konflikt mit sich selbst.
  assert.equal(pruefeVerabredung(termin("locker", 60, "runclub"), { kategorie: "fix", dauerMin: 60 }, null).konflikt, false);
});

test("Struktur passt nicht ganz: Hinweis, kein Konflikt", () => {
  const h = pruefeVerabredung(termin("hart"), { kategorie: "locker", dauerMin: 45 }, null);
  assert.equal(h.konflikt, false);
  assert.match(h.grund, /deiner Intensität/);
  assert.match(eigenCheckText(h), /^Hinweis:/);

  const l = pruefeVerabredung(termin("lang", 150), { kategorie: "lang", dauerMin: 90 }, null);
  assert.match(l.grund, /90 Min vor, die Verabredung 150/);
  assert.equal(pruefeVerabredung(termin("lang", 100), { kategorie: "lang", dauerMin: 90 }, null).grund, null, "30 Min Unterschied sind kein Thema");

  const k = pruefeVerabredung(termin("kraft"), { kategorie: "locker", dauerMin: 60 }, null);
  assert.match(k.grund, /beide Kraft/);
});

test("der Kontext-Satz nennt die drei Wege und die Empfehlung — und dass die App nichts schickt", () => {
  const c = pruefeVerabredung(termin("hart"), { kategorie: "hart", dauerMin: 60 }, { art: "eine-stufe-runter", grund: "HRV zwei Tage tief" });
  const t = eigenCheckText(c);
  assert.match(t, /^KONFLIKT: Dein Zustand spricht für weniger an diesem Tag \(HRV zwei Tage tief\)/);
  assert.match(t, /Termin halten wie geplant \/ Termin halten, aber kleiner \/ absagen/);
  assert.match(t, /empfohlen: Termin halten, aber kleiner/);
  assert.match(t, /du schickst nichts an den Partner/);
});
