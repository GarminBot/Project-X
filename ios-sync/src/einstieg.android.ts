// Einstieg auf Android (Health Connect) — das Gegenstueck zu
// src/einstieg.ios.ts. Laedt die Android-Oberflaeche und die WorkManager-
// Aufgabe; HealthKit (src/hk.ts) wird hier nie importiert.
export { default as App } from "../AppAndroid";
export { starteHcHintergrund as starteHintergrund } from "./hcHintergrund";
