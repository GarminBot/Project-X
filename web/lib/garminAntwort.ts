// Tolerantes Lesen von Garmin-Antworten — bewusst OHNE jeden Import.
//
// WARUM EIN EIGENES MODUL: Diese Funktionen sind die Stelle, an der in diesem
// Projekt schon mehrfach etwas still schiefgegangen ist (eine Reihe, die
// dauerhaft leer blieb; Felder, die nie gelesen wurden). Sie gehoeren
// pruefbar — und pruefbar heisst hier: ohne das garmin-connect-sdk zu laden,
// das sich ausserhalb von Next.js nicht importieren laesst. Deshalb liegen
// sie getrennt von lib/garminWeekly.ts, genau wie lib/restingHrMethod.ts
// getrennt von den Rechenmodulen liegt.

export type Obj = Record<string, unknown>;

export const istObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * Eine Liste aus einer Antwort holen, die entweder selbst eine Liste ist oder
 * sie unter einem von mehreren moeglichen Schluesseln versteckt. Garmin ist
 * hier von Endpunkt zu Endpunkt uneinheitlich.
 *
 * Steigt durch OBJEKT-Zwischenebenen ab. Das ist der belegte Grund fuer die
 * Rekursion: Garmins Ruhepuls-Reihe liegt unter
 * `allMetrics.metricsMap.WELLNESS_RESTING_HEART_RATE` — `metricsMap` ist ein
 * Objekt, kein Array. Die frueherer Fassung akzeptierte nur Arrays und suchte
 * danach nur EINE Ebene generisch weiter; sie haette also dauerhaft eine
 * leere Reihe geliefert, und zwar lautlos.
 */
export function sammleListe(daten: unknown, schluessel: string[], tiefe = 4): Obj[] {
  if (Array.isArray(daten)) return daten.filter(istObj);
  if (!istObj(daten) || tiefe < 0) return [];
  // 1) Benannte Schluessel zuerst — auf DIESER Ebene, dann tiefer.
  for (const k of schluessel) {
    const v = daten[k];
    if (Array.isArray(v)) return v.filter(istObj);
  }
  for (const k of schluessel) {
    const v = daten[k];
    if (istObj(v)) {
      const treffer = sammleListe(v, schluessel, tiefe - 1);
      if (treffer.length > 0) return treffer;
    }
  }
  // 2) Generisch: das erste Array mit Objekten, notfalls verschachtelt.
  //    Bewusst NACH den benannten Schluesseln — sonst gewinnt bei einer
  //    Antwort mit mehreren Metriken die falsche Reihe.
  for (const v of Object.values(daten)) {
    if (Array.isArray(v) && v.some(istObj)) return v.filter(istObj);
  }
  for (const v of Object.values(daten)) {
    if (istObj(v)) {
      const treffer = sammleListe(v, schluessel, tiefe - 1);
      if (treffer.length > 0) return treffer;
    }
  }
  return [];
}

/**
 * Die tatsaechlichen Schluessel einer Antwort in einem Satz — fuer den Fall
 * "Antwort da, aber kein Feld lesbar". Gleiches Muster wie `pruefe()` in
 * lib/garminMetrics.ts: ein falscher Feldname wird sichtbar, statt geraten
 * werden zu muessen.
 */
export function beschreibeForm(daten: unknown): string {
  if (Array.isArray(daten)) {
    const erstes = daten.find(istObj);
    return `Liste[${daten.length}]${erstes ? ` von {${Object.keys(erstes).slice(0, 12).join(", ")}}` : ""}`;
  }
  if (istObj(daten)) return `{${Object.keys(daten).slice(0, 12).join(", ")}}`;
  return typeof daten;
}
