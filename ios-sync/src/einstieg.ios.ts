// Einstieg auf dem iPhone — Metro waehlt diese Datei fuer iOS
// (src/einstieg.android.ts fuer Android). So laedt Android nie HealthKit und
// iOS nie Health Connect: beide Bibliotheken haben nur ihre eine Plattform,
// und ein Import der fremden stuerzte die App beim Start ab.
//
// Dieselbe Reihenfolge wie vorher in index.ts: zuerst die Oberflaeche, dann
// der Hintergrund (er definiert die Aufgabe im globalen Scope).
export { default as App } from "../App";
export { starteHintergrund } from "./hintergrund";
