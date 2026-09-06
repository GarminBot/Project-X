/**
 * Ohne Supabase-Konfiguration muss getCurrentUser() die Seite trotzdem als
 * dynamisch markieren.
 *
 * WARUM DAS EINE WAECHTER-PRUEFUNG BRAUCHT: der Rueckgabewert ist in beiden
 * Faellen `null` — ein Verhaltenstest sieht den Unterschied also gar nicht.
 * Entscheidend ist, WANN die Seite gerendert wird. Faellt das Signal weg,
 * haelt Next die geschuetzten Seiten fuer statisch, rendert sie beim BAUEN
 * vorab, und /admin bricht mit "Nicht angemeldet." ab. Genau daran ist die
 * Vorschau-Bereitstellung von PR #1 gescheitert, und laut dem Kommentar im
 * catch-Block darunter war es nicht das erste Mal.
 *
 * Die Pruefung liest deshalb den Quelltext. Gegenprobe gemacht: nimmt man die
 * connection()-Zeile heraus, faellt sie durch.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const quelle = readFileSync(path.join(process.cwd(), "lib", "auth.ts"), "utf8");

/** Der Rumpf des Zweiges, der bei fehlender Konfiguration zurueckkehrt. */
function konfigZweig() {
  const start = quelle.indexOf("if (!process.env.NEXT_PUBLIC_SUPABASE_URL");
  assert.notEqual(start, -1, "Der Konfigurations-Zweig in getCurrentUser() heisst nicht mehr so — Pruefung anpassen, nicht loeschen.");
  const ende = quelle.indexOf("\n  }", start);
  assert.notEqual(ende, -1, "Ende des Zweiges nicht gefunden.");
  return quelle.slice(start, ende);
}

test("der Zweig ohne Konfiguration beruehrt eine Request-Zeit-API", () => {
  const zweig = konfigZweig();
  assert.match(
    zweig,
    /await connection\(\)/,
    "Ohne await connection() gilt die Seite als statisch, /admin wird beim Bauen vorab gerendert und der Build bricht ab.",
  );
});

test("das Signal steht VOR dem return, nicht dahinter", () => {
  const zweig = konfigZweig();
  const signal = zweig.indexOf("await connection()");
  const rueckgabe = zweig.indexOf("return null");
  assert.notEqual(signal, -1, "kein connection()-Aufruf im Zweig");
  assert.notEqual(rueckgabe, -1, "kein return null im Zweig");
  assert.ok(signal < rueckgabe, "connection() muss vor dem return stehen, sonst laeuft es nie");
});

test("connection kommt aus next/server", () => {
  // Es gibt kein zweites connection() in Next — ein Tippfehler im Modulnamen
  // waere zur Bauzeit ein Fehler, aber ein selbst gebautes connection() waere
  // stillschweigend wirkungslos.
  assert.match(quelle, /import\((["'])next\/server\1\)/, "connection() muss aus next/server stammen");
});
