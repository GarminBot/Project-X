"use client";

// Ist der Bildschirm breit genug fuer die zweispaltige Karte (ab lg, 64rem)?
//
// NUR FUER DIE ANORDNUNG. Auf dem Laptop steht der Spieler rechts neben dem
// Aufbau, auf dem Handy unter der Uebung — gerendert wird er genau EINMAL,
// denn ein ausgeblendeter <iframe> laedt trotzdem, und dann ginge das Video
// zweimal an Google. Mit CSS allein (hidden/lg:block) ginge das nicht.
//
// Was die Seite TUT (Aufbau erzeugen, Urteile speichern), haengt nie davon ab
// (tests/planAufbauVerdrahtung.test.mjs). Der Server kennt die Breite nicht
// und rendert "schmal"; geoeffnet wird ein Video ohnehin erst nach einem Tipp.

import { useSyncExternalStore } from "react";

// DIESELBE Einheit wie Tailwinds lg (v4: 64rem). In Media Queries richtet sich
// rem nach der Standard-Schriftgroesse des Browsers — mit 1024px wuerden beide
// bei "Schrift gross" auseinanderfallen, und das Video landete in der per CSS
// versteckten rechten Spalte (Pruefer-Runde vom 24.09.2026).
const BREIT = "(min-width: 64rem)";

function abonniere(melde: () => void): () => void {
  const m = window.matchMedia(BREIT);
  m.addEventListener("change", melde);
  return () => m.removeEventListener("change", melde);
}

export function useBreit(): boolean {
  return useSyncExternalStore(
    abonniere,
    () => window.matchMedia(BREIT).matches,
    () => false,
  );
}
