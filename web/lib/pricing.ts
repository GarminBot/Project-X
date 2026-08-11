// Preistabelle und Kostenrechnung aus dem `usage`-Feld der API-Antwort.
//
// WARUM EINE EIGENE DATEI: die Preise sind eine Konfiguration, die sich ohne
// Code-Aenderung verschiebt (Einfuehrungspreise laufen aus, Modelle kommen
// dazu). Sie gehoeren an EINE Stelle, sonst driftet die Kostenanzeige auf
// /admin von der Budget-Drosselung ab und beide behaupten etwas anderes.
//
// STAND 08/2026, aus der offiziellen Preisliste:
//   Haiku 4.5  $1 / $5   pro Mio. Tokens (ein/aus)
//   Sonnet 5   $3 / $15  regulaer — $2 / $10 Einfuehrungspreis bis 31.08.2026
//
// Der Einfuehrungspreis ist BEWUSST mit Ablaufdatum hinterlegt und nicht als
// feste Zahl: waere er hart eingetragen, wuerde die App ab dem 01.09.2026
// dauerhaft zu niedrige Kosten anzeigen und das Budget zu spaet greifen —
// ein stiller Fehler, den niemand bemerkt, bis die Rechnung kommt.

/** Was ein Modell pro EINER Million Tokens kostet. */
export type Preis = {
  /** Frischer, ungecachter Input. */
  ein: number;
  /** Erzeugte Tokens (inkl. Thinking — Denk-Tokens sind Output). */
  aus: number;
};

type Eintrag = Preis & {
  /** Ab diesem Tag (ISO) gilt `danach` statt der Werte oben. */
  bis?: string;
  danach?: Preis;
};

export const PREISE: Record<string, Eintrag> = {
  "claude-haiku-4-5": { ein: 1.0, aus: 5.0 },
  "claude-sonnet-5": { ein: 2.0, aus: 10.0, bis: "2026-08-31", danach: { ein: 3.0, aus: 15.0 } },
  "claude-sonnet-4-6": { ein: 3.0, aus: 15.0 },
  "claude-opus-5": { ein: 5.0, aus: 25.0 },
  "claude-opus-4-8": { ein: 5.0, aus: 25.0 },
};

/** Unbekanntes Modell: mit dem teuersten bekannten rechnen statt mit 0. */
const NOTFALL: Preis = { ein: 5.0, aus: 25.0 };

/**
 * Multiplikatoren auf den Input-Preis.
 *
 * Alle drei stehen so in der offiziellen Doku. Der 1-Stunden-Cache kostet beim
 * SCHREIBEN das Doppelte — das ist der Posten, der in der Messung vom 09.08.
 * den groessten Anteil hatte (13'433 geschriebene Tokens in einem einzigen
 * Wortwechsel), und deshalb der wichtigste Hebel ueberhaupt.
 */
export const CACHE_LESEN = 0.1;
export const CACHE_SCHREIBEN_5MIN = 1.25;
export const CACHE_SCHREIBEN_1H = 2.0;
/** Batch API: halber Preis auf Input UND Output. */
export const BATCH_FAKTOR = 0.5;

export function preisFuer(modell: string, heute = new Date()): Preis {
  const e = PREISE[modell];
  if (!e) return NOTFALL;
  if (e.bis && e.danach && heute.toISOString().slice(0, 10) > e.bis) return e.danach;
  return { ein: e.ein, aus: e.aus };
}

/** Die vier Zahlen, die jede Antwort im `usage`-Feld mitliefert. */
export type Verbrauch = {
  ein: number;
  cacheGelesen: number;
  cacheGeschrieben: number;
  aus: number;
};

export function leseVerbrauch(usage: unknown): Verbrauch {
  const u = usage as Record<string, unknown> | null | undefined;
  const z = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    ein: z(u?.input_tokens),
    cacheGelesen: z(u?.cache_read_input_tokens),
    cacheGeschrieben: z(u?.cache_creation_input_tokens),
    aus: z(u?.output_tokens),
  };
}

/**
 * Kosten in US-Dollar.
 *
 * `cacheTtl` bestimmt den Schreib-Aufschlag. Wir setzen ihn beim Aufrufen
 * bewusst mit, statt ihn zu raten: 5 Minuten und 1 Stunde unterscheiden sich
 * um 60 % im Schreibpreis, und die Anfragen im Projekt nutzen beides.
 */
export function kosten(
  modell: string,
  v: Verbrauch,
  opt: { cacheTtl?: "5m" | "1h"; batch?: boolean; heute?: Date } = {},
): number {
  const p = preisFuer(modell, opt.heute);
  const schreibFaktor = opt.cacheTtl === "1h" ? CACHE_SCHREIBEN_1H : CACHE_SCHREIBEN_5MIN;
  const roh =
    (v.ein * p.ein +
      v.cacheGelesen * p.ein * CACHE_LESEN +
      v.cacheGeschrieben * p.ein * schreibFaktor +
      v.aus * p.aus) /
    1_000_000;
  return opt.batch ? roh * BATCH_FAKTOR : roh;
}

export function formatUsd(betrag: number): string {
  if (betrag >= 1) return `$${betrag.toFixed(2)}`;
  if (betrag >= 0.01) return `$${betrag.toFixed(3)}`;
  return `$${betrag.toFixed(4)}`;
}
