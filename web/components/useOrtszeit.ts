"use client";

/**
 * Die Uhr des Athleten, live im Browser.
 *
 * WARUM useSyncExternalStore und kein setState im Effekt: die Seite wird auf
 * dem Server mit der Uhrzeit des Aufrufs gerendert. Beim Hydrieren muss der
 * Client dasselbe zeigen (sonst meckert React), danach darf er weiterticken.
 * Genau dafuer hat useSyncExternalStore einen Server-Schnappschuss (null =
 * "nimm den Wert vom Server") und einen Client-Schnappschuss (die Minute
 * jetzt). Ein setState in useEffect waere hier ein Lint-Fehler und ein
 * Kaskaden-Render.
 *
 * Getickt wird alle 15 Sekunden und beim Zurueckkehren in den Tab — eine
 * Minute Aufloesung reicht fuer die Anzeige, und ein Tab im Hintergrund muss
 * nicht rechnen.
 */

import { useSyncExternalStore } from "react";

function abonniere(cb: () => void): () => void {
  const id = setInterval(cb, 15_000);
  const sichtbar = () => {
    if (document.visibilityState === "visible") cb();
  };
  document.addEventListener("visibilitychange", sichtbar);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", sichtbar);
  };
}

/** Minuten seit Mitternacht in der Zeitzone — oder null, wenn sie unbekannt ist. */
export function minutenJetzt(zeitzone: string): number {
  let zone = zeitzone;
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  } catch {
    zone = "Europe/Zurich";
    parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  }
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return (h % 24) * 60 + m;
}

/**
 * Minuten seit Mitternacht, live — null bis zur Hydrierung (dann gilt der
 * Wert, den der Server geliefert hat).
 */
export function useOrtszeitMinuten(zeitzone: string | null | undefined): number | null {
  const zone = zeitzone || "Europe/Zurich";
  return useSyncExternalStore(
    abonniere,
    () => minutenJetzt(zone),
    () => null,
  );
}

export function minutenAlsUhr(minuten: number): string {
  const h = Math.floor(minuten / 60) % 24;
  const m = minuten % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
