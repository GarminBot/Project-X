// Gemeinsames Geruest der Live-Werkzeuge (Phase 10).
//
// Sechs Anbieter, immer dieselben drei Fragen: ist er verbunden, was sagt die
// Schnittstelle, und was davon interessiert den Coach. Ohne ein Geruest waere
// jedes Werkzeug eine eigene Kopie aus Token holen, Fehler uebersetzen und
// Zahlen formatieren — und der sechste haette den ersten Fehler nicht mehr
// gekannt.

import type Anthropic from "@anthropic-ai/sdk";
import { NichtVerbundenError, frischesToken, type ZugangProvider } from "../anbieterZugang";

/**
 * Ein Live-Werkzeug: Definition, Suchbegriffe und Ausfuehrung an einem Ort.
 *
 * DIE SUCHBEGRIFFE STEHEN NEBEN DER DEFINITION, nicht in einer Tabelle
 * woanders. Zurueckgehaltene Werkzeuge findet das Modell ausschliesslich ueber
 * Name und Beschreibung — in Session 43 waren 12 von 24 Kategorien
 * unauffindbar, weil dort nur der Singular stand. Wer ein Werkzeug ergaenzt
 * und die Begriffe in einer entfernten Tabelle pflegen muesste, vergisst sie.
 */
export type LiveWerkzeug = {
  definition: Anthropic.Tool;
  suchbegriffe: string;
  /** `urteil`: hat er nach dem gefragt, was das Geraet selbst ueber seine Erholung sagt (R-142)? */
  ausfuehren: (userId: string, token: string, input: Record<string, unknown>, urteil: boolean) => Promise<string>;
} & (
  | { provider: ZugangProvider; ohneToken?: undefined }
  /**
   * Kein Anbieter-Token noetig — und deshalb auch KEIN provider.
   *
   * Der Kalender haengt nicht an EINER Verbindung: ein Athlet kann ein
   * ICS-Abo, einen CalDAV- und einen Google-Kalender gleichzeitig haben. Hier
   * einen Anbieter zu nennen, nur damit der Typ passt, waere eine Behauptung
   * ueber etwas, das gar nicht abgefragt wird — das Werkzeug holt seine
   * Zugaenge selbst, pro Kalender.
   */
  | { provider?: undefined; ohneToken: true }
);

/**
 * Ein Werkzeug bauen — mit Token-Beschaffung und Fehleruebersetzung drumherum.
 *
 * Der Aufrufer bekommt IMMER einen lesbaren Satz zurueck, nie eine Ausnahme:
 * ein Live-Abruf ist eine Zusatzleistung, und ein Anbieter-Problem darf die
 * Antwort an den Athleten nicht kippen. Genau das war bei einem rohen
 * SyntaxError aus einer HTML-Fehlerseite schon einmal der Fall.
 */
export async function mitZugang(
  werkzeug: LiveWerkzeug,
  userId: string,
  input: Record<string, unknown>,
  urteil = true,
): Promise<string> {
  let token = "";
  if (werkzeug.provider) {
    try {
      token = await frischesToken(userId, werkzeug.provider);
    } catch (err) {
      if (err instanceof NichtVerbundenError) {
        return `${err.message} Der Athlet kann das auf /verbindungen nachholen — bis dahin gilt, was in deinem Kontext steht.`;
      }
      return err instanceof Error ? err.message : `Zugang zu ${werkzeug.provider} nicht moeglich.`;
    }
  }
  try {
    return await werkzeug.ausfuehren(userId, token, input, urteil);
  } catch (err) {
    const text = err instanceof Error ? err.message : "unbekannter Fehler";
    return `${werkzeug.provider ?? "Der Anbieter"} hat den Abruf abgelehnt: ${text}`;
  }
}

/** Zahl mit fester Nachkommastelle, oder ein Strich statt einer erfundenen 0. */
export function z(wert: unknown, stellen = 0, einheit = ""): string {
  if (typeof wert !== "number" || !Number.isFinite(wert)) return "—";
  return `${wert.toFixed(stellen)}${einheit}`;
}

/** ISO-Datum vor n Tagen (UTC — fuer einen Abruf-Zeitraum genau genug). */
export function vorTagen(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Heute als ISO-Datum (UTC). */
export function heuteIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Zeilen zu einem Block — leere fallen weg.
 *
 * Ein "—" fuer jedes Feld, das der Anbieter nicht liefert, bliese die Antwort
 * auf und liesse ein leeres Ergebnis nach Daten aussehen.
 */
export function block(kopf: string, zeilen: (string | null)[]): string {
  const echte = zeilen.filter((z2): z2 is string => Boolean(z2));
  if (echte.length === 0) return `${kopf}: dazu liefert der Anbieter gerade nichts.`;
  return `${kopf}\n${echte.join("\n")}`;
}
