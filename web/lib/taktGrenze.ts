// Grenzen fuer eine Runde im Takt des activity-check (Pruefer-Befund
// 01.12.2026). Die Vorschritte dort laufen vor dem Athleten-Lauf, je Konto
// nacheinander. Ohne Obergrenze frisst ein Tag, an dem viele Meldungen
// gleichzeitig faellig werden (14 bzw. 30 Tage nach dem Chlauslauf), Takt um
// Takt — und der Sync aller Athleten steht. Ohne Importe.

export const TAKT_HOECHSTENS = 10;
export const TAKT_FRIST_MS = 10_000;

export type TaktGrenze = {
  /** Kein Platz oder keine Zeit mehr: die Runde endet, der Rest kommt im naechsten Takt. */
  voll(): boolean;
  /** Eine Meldung ist wirklich hinausgegangen (oder gescheitert) — sie belegt einen Platz. */
  gezaehlt(): void;
};

export function taktGrenze(opts: { hoechstens?: number; bisMs?: number; uhr?: () => number } = {}): TaktGrenze {
  const hoechstens = opts.hoechstens ?? TAKT_HOECHSTENS;
  const uhr = opts.uhr ?? Date.now;
  const bis = opts.bisMs ?? uhr() + TAKT_FRIST_MS;
  let n = 0;
  return {
    voll: () => n >= hoechstens || uhr() >= bis,
    gezaehlt: () => {
      n += 1;
    },
  };
}

/**
 * Zufaellige Reihenfolge (Fisher-Yates). Warum zufaellig und nicht nach der
 * Liste: ein Konto, dessen Meldung schon draussen ist, bleibt den ganzen Tag
 * "faellig" nach der reinen Regel und kostet eine Abfrage der Reservierung.
 * In fester Reihenfolge stuenden diese Konten in jedem Takt vorn, die Frist
 * liefe ab, und die Konten dahinter kaemen nie dran. Zufaellig kommt jedes
 * Konto ueber die Takte eines Tages sicher an die Reihe.
 */
export function gemischt<T>(liste: readonly T[], zufall: () => number = Math.random): T[] {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
