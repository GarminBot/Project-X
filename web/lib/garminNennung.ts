// Die Quelle neben Werten aus Garmin-Geraeten: "Garmin Forerunner 965".
//
// WARUM: Wo die App Werte einer Garmin-Uhr zeigt, steht die Quelle mit dem
// Geraet dabei — in jeder Ansicht, jedem Bild zum Teilen und jedem Export. Sie
// steht beim Titel und offen da: nie im "i", in einem title-Attribut oder in
// einem zugeklappten Block, und nie abgeschnitten.
//
// EIN WORTLAUT, HIER. Seiten setzen sich die Angabe nicht selbst zusammen,
// sonst heisst dasselbe Geraet auf jeder Seite anders. Drei Regeln:
//
//   1. Das Modell kommt nur aus der Aufzeichnung selbst (garmin_detail.geraet).
//      Fehlt es — aeltere Einheiten, alle Gesundheitswerte —, steht "Garmin".
//      Nie das Modell einer anderen Einheit einsetzen: wer zwei Geraete hat,
//      laese sonst eine Nacht, die der Radcomputer gemessen haben soll.
//   2. Was ein anderes Geraet gemessen hat, heisst nie Garmin — auch wenn es in
//      der Spalte garmin_detail liegt (dann steht dort `quelle`).
//   3. Was WIR rechnen, ist nicht Garmins Zahl: "aus Daten von …", und
//      "teilweise", sobald eine andere Quelle mitzaehlt.
//
// Rein und ohne Importe: Server, Browser, Bild und Tests lesen dieselbe Regel.
// Gezeichnet wird sie in components/GarminNennung.tsx, der Waechter ist
// tests/garminNennungAnsichten.test.mjs.

/** Der Quellenname, unter dem der Sync Garmin-Zeilen ablegt (activities.source, health_metrics.source). */
export const GARMIN = "Garmin";

/**
 * Die Nennung einer Garmin-Quelle, sonst null.
 *
 * Der Geraetename kommt mal mit, mal ohne den Marken-Vorsatz ("Garmin
 * Forerunner 965", "Forerunner 965") und heisst bei manchen Aufzeichnungen
 * "unknown" — das ist kein Modell.
 */
export function garminNennung(e: { source?: string | null; geraet?: unknown }): string | null {
  if (e.source !== GARMIN) return null;
  const modell = (typeof e.geraet === "string" ? e.geraet : "").replace(/\s+/g, " ").trim().replace(/^garmin[®™]?(?=\s|$)\s*/i, "");
  return modell && !/^unknown\b/i.test(modell) ? `${GARMIN} ${modell}` : GARMIN;
}

/** Was eine Einheit fuer ihre Quellenangabe mitbringt — getActivities und mergeDuplicateActivities liefern es. */
export type EinheitMitQuelle = {
  source: string;
  garminDetail?: unknown;
  /**
   * Nennungen weiterer Garmin-Aufzeichnungen DERSELBEN Einheit, wenn eine andere
   * Zeile sie fuehrt (mergeDuplicateActivities): Puls, Strecke oder Runden
   * koennen dann von der Uhr stammen, obwohl "Apple Health" oder "Manuell" vorn steht.
   */
  garminDabei?: string[] | null;
};

/** Die Nennung der EIGENEN Zeile. Das Modell zaehlt nur aus Garmins eigenem Detail (Regel 2). */
function eigeneNennung(a: EinheitMitQuelle): string | null {
  const d = a.garminDetail as { geraet?: unknown; quelle?: unknown } | null | undefined;
  return garminNennung({ source: a.source, geraet: d && !d.quelle ? d.geraet : null });
}

/** Ohne Wiederholung; das blosse "Garmin" faellt weg, sobald dieselbe Einheit ein Modell nennt. */
function eindeutig(namen: readonly string[]): string[] {
  const alle = [...new Set(namen)];
  return alle.some((n) => n.startsWith(`${GARMIN} `)) ? alle.filter((n) => n !== GARMIN) : alle;
}

/** Alle Garmin-Nennungen einer Einheit, die fuehrende zuerst. Leer: Garmin hat nichts beigetragen. */
export function garminDerEinheit(a: EinheitMitQuelle): string[] {
  const eigene = eigeneNennung(a);
  return eindeutig([...(eigene ? [eigene] : []), ...(a.garminDabei ?? [])]);
}

/** Die Quellenangabe EINER Einheit, die fuehrende zuerst: "Garmin Forerunner 965", "Polar + Garmin Edge 1040", "Polar". */
export function quelleDerEinheit(a: EinheitMitQuelle): string {
  return eindeutig([eigeneNennung(a) ?? a.source, ...(a.garminDabei ?? [])]).join(" + ");
}

/** Dieselbe Angabe fuer die Zeilen einer Gruppe (dieselbe Einheit aus mehreren Quellen). */
export function quelleDerGruppe(gruppe: readonly EinheitMitQuelle[]): string {
  return eindeutig(gruppe.flatMap((a) => [eigeneNennung(a) ?? a.source, ...(a.garminDabei ?? [])])).join(" + ");
}

/**
 * Was mergeDuplicateActivities der fuehrenden Zeile mitgibt: die Garmin-Nennungen
 * der uebrigen Zeilen. null, wenn keine dabei ist — die Zeile bleibt dann, wie sie war.
 */
export function garminDabeiAus(uebrige: readonly EinheitMitQuelle[]): string[] | null {
  const namen = eindeutig(uebrige.flatMap(garminDerEinheit));
  return namen.length > 0 ? namen : null;
}

/**
 * Die Nennung fuer den KOPF einer Liste: nur, wenn sie fuer jeden Eintrag gilt.
 * Sonst null, und jede Zeile nennt ihre eigene Quelle — bei zwei Geraeten sagte
 * ein gemeinsamer Kopf ueber die Haelfte der Zeilen etwas Falsches.
 */
export function gemeinsameNennung(einheiten: readonly EinheitMitQuelle[]): string | null {
  const [erste, ...rest] = [...new Set(einheiten.map(quelleDerEinheit))];
  return erste != null && rest.length === 0 && (erste === GARMIN || erste.startsWith(`${GARMIN} `)) ? erste : null;
}

/** Wer die Eingaben eines Werts geliefert hat: die Garmin-Nennungen, und ob sonst noch jemand. */
export type Quellen = { garmin: string[]; andere: boolean };

export const KEINE_QUELLEN: Quellen = { garmin: [], andere: false };

/**
 * Fuer Rechnungen, in denen neben den Messwerten immer Angaben des Athleten
 * stecken (Kalorienbedarf aus Groesse und Alter, der Plan aus seinen Zielen):
 * dort stammt nie ALLES von Garmin, also immer "teilweise".
 */
export const EIGENE_ANGABEN: Quellen = { garmin: [], andere: true };

/** Die Quellen einer Menge von Einheiten (Trainingslast, Wochensummen, Zonenzeiten). */
export function quellenDerEinheiten(einheiten: readonly EinheitMitQuelle[]): Quellen {
  return {
    garmin: [...new Set(einheiten.flatMap(garminDerEinheit))],
    andere: einheiten.some((a) => a.source !== GARMIN),
  };
}

/**
 * Die Quellen von Gesundheitswerten: je Tag und Feld die Quelle, aus der der
 * GEZEIGTE Wert stammt (`herkunft`, lib/healthMerge.ts). Ein unterdrueckter Wert
 * steht dort als null und zaehlt nicht. Modelle gibt es hier nicht (Regel 1).
 */
export function quellenDerTage<T extends { source: string; herkunft?: Partial<Record<string, { quelle: string }>> }>(
  tage: readonly T[],
  felder: readonly (keyof T & string)[],
): Quellen {
  return quellenAusNamen(tage.flatMap((t) => felder.filter((f) => t[f] != null).map((f) => t.herkunft?.[f]?.quelle ?? t.source)));
}

/** Dasselbe aus blossen Quellennamen ("Garmin", "Polar"); null und leer zaehlen nicht. */
export function quellenAusNamen(namen: readonly (string | null | undefined)[]): Quellen {
  const da = namen.filter((n): n is string => Boolean(n));
  return { garmin: da.includes(GARMIN) ? [GARMIN] : [], andere: da.some((n) => n !== GARMIN) };
}

export function vereineQuellen(...alle: readonly Quellen[]): Quellen {
  return { garmin: [...new Set(alle.flatMap((q) => q.garmin))], andere: alle.some((q) => q.andere) };
}

/**
 * Fuer Werte, die wir rechnen oder aus mehreren Quellen zusammenfuehren:
 * "aus Daten von Garmin Forerunner 965", "teilweise aus Daten von
 * Garmin-Geräten". Ohne Garmin null — dann gibt es nichts zu nennen.
 *
 * Mit Modell nur, solange JEDES bekannt ist und die Zeile lesbar bleibt: ein
 * Modell neben einem unbekannten Geraet laese sich, als kaeme alles von ihm.
 *
 * `ohneModell` fuer das, was kein Geraet misst: das Ernaehrungsprotokoll kommt
 * aus der App "Garmin Connect".
 */
export function ausGarminDaten(q: Quellen, ohneModell = OHNE_MODELL): string | null {
  const geraete = garminGeraete(q, ohneModell);
  return geraete && `${q.andere ? "teilweise " : ""}aus Daten von ${geraete}`;
}

/** So heissen sie, wenn nicht jedes Modell bekannt ist oder es zu viele sind. */
export const OHNE_MODELL = "Garmin-Geräten";

/** Nur die Geraete daraus: "Garmin Edge 1040 und Garmin Forerunner 965", "Garmin-Geräten"; ohne Garmin null. */
export function garminGeraete(q: Quellen, ohneModell = OHNE_MODELL): string | null {
  if (q.garmin.length === 0) return null;
  return q.garmin.length <= 2 && !q.garmin.includes(GARMIN) ? q.garmin.join(" und ") : ohneModell;
}

/**
 * Die Zeile unter einer Nachricht des Coachs. "Mit" stimmt auch dann, wenn noch
 * andere Quellen darin stecken — in einem Text des Coachs ist das der Normalfall.
 */
export const mitGarminDaten = (geraete: string): string => `Mit Daten von ${geraete}`;

/** Fuer Werte, die wir zeigen, wie sie gemessen wurden: ein Geraet beim Namen, sonst wie ausGarminDaten. */
export function vonGarminGemessen(q: Quellen): string | null {
  return q.garmin.length === 1 && !q.andere ? q.garmin[0] : ausGarminDaten(q);
}

/**
 * Die Nennung fuer ein Bild zu EINER Einheit: das Geraet, wenn Garmins Zeile die
 * Zahlen traegt — auch mit einer Kopie daneben —, sonst Garmin als
 * Mit-Quelle ("teilweise aus Daten von …"). null ohne Garmin.
 */
export function nennungDerEinheit(fuehrend: EinheitMitQuelle, weitere: readonly EinheitMitQuelle[]): string | null {
  return eigeneNennung(fuehrend) ?? ausGarminDaten(quellenDerEinheiten([fuehrend, ...weitere]));
}

/** Die Nennung als eigene Zeile statt mitten im Satz: "Teilweise aus Daten von …". */
export function alsZeile(nennung: string): string {
  return nennung.charAt(0).toUpperCase() + nennung.slice(1);
}
