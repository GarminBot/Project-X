// Haupt- und Zweitsportarten nach einer Wahl — EINE Regel fuer jeden Schreibweg.
//
// ── DER ANLASS (30.11.2026, Konto 9bb8c1ed) ─────────────────────────────────
// Ein Athlet mit Radsport als Hauptsportart und Laufsport unter «Dazu noch» waehlte auf
// /profil Laufsport als Hauptsportart. patchProfil nahm Laufsport aus den Zweitsportarten,
// legte Radsport aber NICHT dorthin: fuer einen Moment hatte das Profil nur noch Laufen.
// Genau in diesem Moment baute die App den Plan neu, mit dem Auftrag «Rad gehoert nicht
// mehr zu seinen Sportarten, plane dazu keine Einheit» — ein reiner Laufplan. Umgekehrt
// eine Viertelstunde vorher ein reiner Velo-Plan. Gewuenscht war eine Mischung.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Wird eine Zweitsportart zur Hauptsportart, TAUSCHEN die beiden: die bisherige
// Hauptsportart steht danach unter «Dazu noch», an der Stelle der neuen. Die Menge der
// Sportarten bleibt dieselbe, es ist kein Sportwechsel (lib/sportwechsel.ts). Nur wenn der
// Schreibweg die Zweitsportarten nicht selbst mitschickt — wer beide Felder setzt, bekommt
// genau das. Und nur nach der Einrichtung: dort ist die alte Hauptsportart vielleicht nur
// die Vorgabe der Spalte ("laufsport"), keine Wahl des Athleten (components/einrichten/
// SchrittSport.tsx). Eine Hauptsportart, die keine Zweitsportart war, ersetzt die alte wie
// bisher: das ist ein Wechsel.
//
// Immer gilt: die Hauptsportart steht nie zugleich unter den Zweitsportarten, und keine
// Zweitsportart doppelt. Vorher konnte das Werkzeug `sport` setzen, ohne die Liste
// anzufassen — dann stand dieselbe Sportart zweimal da.
//
// Rein, ohne Import: lib/repo.ts (updateAthleteProfile, der einzige Schreibweg) ruft sie,
// die Tests pruefen sie ohne Datenbank.

export type SportWahl = {
  /** Die Hauptsportart vor dem Schreiben. */
  altSport: string | null | undefined;
  /** Die Zweitsportarten vor dem Schreiben. */
  altZweit: readonly string[] | null | undefined;
  /** Die neue Hauptsportart, falls der Patch sie setzt. */
  neuSport?: string | null;
  /** Die neuen Zweitsportarten, falls der Patch sie setzt. */
  neuZweit?: readonly string[] | null;
  /** Nach der Einrichtung: dann tauschen Haupt- und Zweitsportart. */
  tauschen: boolean;
};

export type SportWahlErgebnis = {
  sport: string;
  secondarySports: string[];
  /** Die bisherige Hauptsportart ist unter «Dazu noch» gerueckt. */
  getauscht: boolean;
};

/** Die Sportarten nach einer Wahl — siehe Kopfkommentar. */
export function sportartenNachWahl(w: SportWahl): SportWahlErgebnis {
  const alt = (w.altSport ?? "").trim();
  const altZweit = [...(w.altZweit ?? [])].filter((x): x is string => typeof x === "string" && x.trim() !== "");
  const neu = typeof w.neuSport === "string" && w.neuSport.trim() !== "" ? w.neuSport.trim() : null;
  const sport = neu ?? alt;
  const zweitKamMit = w.neuZweit != null;
  let zweit = zweitKamMit ? [...w.neuZweit!].filter((x): x is string => typeof x === "string" && x.trim() !== "") : [...altZweit];

  let getauscht = false;
  if (w.tauschen && neu && alt && neu !== alt && !zweitKamMit && altZweit.includes(neu) && !altZweit.includes(alt)) {
    // An die Stelle der neuen Hauptsportart: die Reihenfolge bleibt, wie der Athlet sie kennt.
    zweit = zweit.map((x) => (x === neu ? alt : x));
    getauscht = true;
  }

  const gesehen = new Set<string>();
  const bereinigt: string[] = [];
  for (const x of zweit) {
    if (x === sport || gesehen.has(x)) continue;
    gesehen.add(x);
    bereinigt.push(x);
  }
  return { sport, secondarySports: bereinigt, getauscht };
}

/**
 * Wechsel, die so kurz nach dem letzten kommen, gehoeren zu derselben Folge (30.11.2026) —
 * fuer das Ereignis (lib/sportwechsel.ts sportwechselBuendeln) und das Skelett (lib/skeleton.ts
 * skelettNachSportwechselFolge). Hier, weil beide Module einander importieren wuerden.
 *
 * Gemessen am Konto 9bb8c1ed: zehn Aenderungen auf /profil in elf Minuten, darunter
 * «Laufsport abgelegt, Radsport neu» und 0.6 Sekunden spaeter das Gegenteil. Jede schrieb ihr
 * eigenes Ereignis; das letzte («Radsport neu») stand danach 28 Tage lang im Auftrag jedes
 * Neuaufbaus, obwohl Radsport vorher seine Hauptsportart war. Eine halbe Stunde deckt das
 * Herumprobieren; was spaeter kommt, ist ein neuer Entscheid.
 */
export const SPORTWECHSEL_FOLGE_MS = 30 * 60_000;

/** Die Menge der Sportarten (Haupt- und Zweitsportarten), ohne Reihenfolge — fuer Vergleiche. */
export function sportMenge(sport: string | null | undefined, zweit: readonly (string | null | undefined)[] | null | undefined): Set<string> {
  return new Set([sport, ...(zweit ?? [])].filter((x): x is string => typeof x === "string" && x.trim() !== ""));
}
