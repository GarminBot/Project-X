// Einstieg auf dem iPhone — Metro waehlt diese Datei fuer iOS
// (src/einstieg.android.ts fuer Android). So laedt Android nie HealthKit und
// iOS nie Health Connect: beide Bibliotheken haben nur ihre eine Plattform,
// und ein Import der fremden stuerzte die App beim Start ab.
//
// Dieselbe Reihenfolge wie vorher in index.ts: zuerst die Oberflaeche, dann
// der Hintergrund (er definiert die Aufgabe im globalen Scope).
//
// Seit dem 16.12.2026 haengt sich hier auch das Widget an (src/widget.ts):
// nach jedem Lauf und bei jedem Oeffnen holt es den Plan neu. Ebenfalls nur
// iPhone — Widgets gibt es mit expo-widgets nur dort.
import { starteHintergrund as hintergrund } from "./hintergrund";
import { starteWidget } from "./widget";

export { default as App } from "../App";

export async function starteHintergrund(): Promise<void> {
  // Zuerst: der Hoerer muss stehen, bevor ein Hintergrund-Lauf fertig wird.
  starteWidget();
  await hintergrund();
}
