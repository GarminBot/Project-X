// Welche Datenquelle gilt, wenn mehrere dasselbe liefern — EINE Reihenfolge
// fuer das ganze Projekt.
//
// WARUM DAS EIN EIGENES MODUL IST: bis hierher gab es DREI fest verdrahtete
// Listen, die dasselbe entscheiden sollten und schon auseinandergelaufen
// waren — lib/repo.ts (was Dashboard und Data Engine lesen),
// lib/analyticsShaping.ts (welche Zeile bei einem Duplikat die Basis ist) und
// lib/sync.ts (worauf die Nachricht nach dem Training beruht). Sie
// unterschieden sich bereits: "Manuell" stand in einer davor, in einer
// dahinter und in der dritten gar nicht drin. Dasselbe Training konnte damit
// im Chat anders aussehen als auf /analytics.
//
// Dieses Modul hat bewusst keine Importe (auch keine aus db/ oder repo), damit
// es von reinen Rechenmodulen genauso genutzt werden kann wie von den Seiten.

/** Von Hand vom Athleten erfasste Werte und Einheiten. */
export const MANUAL_SOURCE = "Manuell";

/**
 * Werkseinstellung: Geraete, die selbst am Handgelenk/Finger messen, zuerst —
 * Portale wie Strava sind bei den meisten Athleten nur die Weiterleitung
 * genau so einer Aufzeichnung, keine eigene Messung.
 *
 * Ausdruecklich vom Nutzer so gewuenscht: "priorisierung ist hier immer eine
 * app welche direkt die daten von einer uhr oder einem armband bekommt, nur
 * wenn das nicht geht, soll auf strava oder sonst eine drittanbieterapp
 * zurueckgegriffen werden."
 *
 * Die Reihenfolge INNERHALB der Geraete ist keine Qualitaetsaussage — sie ist
 * nur ein Startwert, den jeder Athlet auf /verbindungen selbst umsortieren
 * kann (athlete_profiles.source_priority).
 */
export const DEFAULT_SOURCE_PRIORITY: string[] = [
  "Garmin",
  "Polar",
  "Suunto",
  "Whoop",
  "Oura",
  "Apple Health",
  "Strava",
];

/**
 * Loest die gespeicherte Wunsch-Reihenfolge eines Athleten auf.
 *
 * Zwei Regeln, beide wichtig:
 *
 *  1. Unbekannte Eintraege fliegen raus (Altbestand, Tippfehler, eine Quelle,
 *     die es nicht mehr gibt) — sonst wuerde eine tote Zeichenkette echte
 *     Quellen nach hinten schieben.
 *  2. Eine Quelle, die in der gespeicherten Liste FEHLT, haengt hinten an
 *     statt zu verschwinden. Ohne diese Regel waere jede kuenftig ergaenzte
 *     Quelle fuer alle Athleten, die ihre Reihenfolge einmal gespeichert
 *     haben, stillschweigend unsichtbar — der Fehler faellt erst auf, wenn
 *     jemand seine Daten vermisst.
 *
 * Dass eine neu dazugekommene Quelle damit zunaechst HINTER Strava landet, ist
 * bewusst in Kauf genommen: eine gespeicherte Reihenfolge ist eine bewusste
 * Entscheidung des Athleten, und die darf ein Update nicht eigenmaechtig
 * umsortieren. Auf /verbindungen erscheint sie sichtbar am Ende der Liste und
 * ist mit zwei Klicks nach oben geschoben.
 *
 * Die Eingabe wird bewusst NICHT dem Typ geglaubt: die Spalte ist `jsonb`, und
 * Postgres nimmt dort auch ein Objekt, eine Zahl oder `true` an — Drizzle
 * typisiert nur zur Uebersetzungszeit. Ein einziger solcher Wert haette diese
 * Funktion werfen lassen, und sie laeuft in getAthleteProfile, also auf
 * praktisch jeder authentifizierten Seite: das Konto waere komplett vom Netz.
 * Deshalb `Array.isArray` statt `?? []`.
 */
export function resolveSourceOrder(gespeichert?: unknown): string[] {
  const bekannt = new Set(DEFAULT_SOURCE_PRIORITY);
  const out: string[] = [];
  for (const eintrag of Array.isArray(gespeichert) ? gespeichert : []) {
    if (typeof eintrag !== "string") continue;
    if (!bekannt.has(eintrag)) continue;
    if (out.includes(eintrag)) continue;
    out.push(eintrag);
  }
  for (const quelle of DEFAULT_SOURCE_PRIORITY) {
    if (!out.includes(quelle)) out.push(quelle);
  }
  return out;
}

/**
 * Setzt `quelle` direkt vor (`hoch`) bzw. hinter (`runter`) `nachbar`.
 *
 * WARUM NICHT "EINEN PLATZ WEITER": auf /verbindungen sind nur Quellen
 * sichtbar, die verbunden sind oder Daten haben — zwischen zwei sichtbaren
 * Zeilen koennen also unsichtbare stehen. Ein Schritt um genau einen Platz in
 * der VOLLEN Liste tauschte dann mit einer unsichtbaren Quelle, und der Klick
 * sah wirkungslos aus. Bei der haeufigsten echten Konfiguration (nur Garmin
 * und Strava, dazwischen vier ungenutzte) waren das vier Klicks ohne jede
 * sichtbare Aenderung, bevor beim fuenften etwas passierte.
 *
 * Ausschneiden und Einfuegen statt Tausch: ein Tausch ueber die Luecke hinweg
 * haette die Gegenseite ans andere Ende geworfen (Garmin ploetzlich hinter
 * Polar, Whoop und Oura, die noch gar nichts liefern). So behalten alle
 * uebrigen Quellen ihre relative Reihenfolge.
 *
 * Gibt `null` zurueck, wenn nichts zu tun ist oder die Eingabe nicht
 * zusammenpasst — der Aufrufer speichert dann nichts, statt eine verdrehte
 * Liste zu schreiben.
 */
export function verschiebeQuelle(
  reihenfolge: string[],
  quelle: string,
  nachbar: string,
  richtung: "hoch" | "runter",
): string[] | null {
  const i = reihenfolge.indexOf(quelle);
  const n = reihenfolge.indexOf(nachbar);
  if (i === -1 || n === -1 || i === n) return null;
  // Der Nachbar muss auf der Seite liegen, in die verschoben werden soll —
  // sonst ist das Formular manipuliert und wuerde die Liste verdrehen.
  if (richtung === "hoch" ? n > i : n < i) return null;

  const neu = reihenfolge.filter((q) => q !== quelle);
  const nachIndex = neu.indexOf(nachbar);
  neu.splice(richtung === "hoch" ? nachIndex : nachIndex + 1, 0, quelle);
  return neu;
}

/**
 * Rang einer Quelle in einer Reihenfolge. Unbekanntes landet hinten, statt
 * versehentlich ganz vorne (indexOf liefert -1, und -1 sortiert vor 0).
 */
export function quellenRang(reihenfolge: string[], quelle: string): number {
  const i = reihenfolge.indexOf(quelle);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

/**
 * Die vollstaendige Reihenfolge inklusive "Manuell" — und zwar GANZ VORNE.
 *
 * Eine von Hand eingetragene Angabe ist eine bewusste Aussage des Athleten
 * ("hab nur 5 Stunden geschlafen", "das war ein Fussballmatch, kein Lauf") und
 * schlaegt deshalb jede Messung. Das war fuer Gesundheitsdaten schon so und
 * gilt jetzt auch fuer Aktivitaeten — vorher stand "Manuell" dort mitten in
 * der Geraeteliste, was dieselbe Angabe je nach Datenart unterschiedlich
 * gewichtete.
 *
 * Zu verlieren gibt es dabei nichts: fehlende Messwerte (Puls, Pace, Distanz)
 * werden feldweise aus der Geraetezeile nachgezogen, die manuelle Zeile
 * bestimmt nur Titel, Art und die Werte, die sie selbst traegt.
 */
export function mitManuell(reihenfolge: string[]): string[] {
  return [MANUAL_SOURCE, ...reihenfolge.filter((q) => q !== MANUAL_SOURCE)];
}

/**
 * Sortiert beliebige Zeilen nach der Quellen-Reihenfolge — stabil, damit
 * gleichrangige Zeilen ihre Eingangsreihenfolge behalten (sonst haenge das
 * Ergebnis von der Datenbank-Sortierung ab, und der Prompt-Cache waere
 * entwertet).
 */
export function sortiereNachQuelle<T>(items: T[], quelleVon: (item: T) => string, reihenfolge: string[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const ra = quellenRang(reihenfolge, quelleVon(a.item));
      const rb = quellenRang(reihenfolge, quelleVon(b.item));
      return ra === rb ? a.i - b.i : ra - rb;
    })
    .map((x) => x.item);
}

/**
 * Die eine Quelle, die angezeigt wird, wenn der Athlet nicht selbst umschaltet:
 * die hoechstpriorisierte unter den tatsaechlich vorhandenen.
 *
 * "Manuell" gewinnt hier bewusst NICHT — sonst haette ein einzelner von Hand
 * nachgetragener Wert die ganze Geraetequelle verdraengt. Manuelle Angaben
 * werden stattdessen ueberall feldweise ergaenzt (siehe lib/repo.ts).
 */
export function waehlePrimaerquelle(vorhanden: string[], reihenfolge: string[]): string | undefined {
  const geraete = vorhanden.filter((q) => q !== MANUAL_SOURCE);
  if (geraete.length === 0) return vorhanden[0];
  return sortiereNachQuelle(geraete, (q) => q, reihenfolge)[0];
}
