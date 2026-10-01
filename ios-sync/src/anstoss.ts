// Entpreller fuer Hintergrund-Ereignisse.
//
// HealthKit meldet jeden Typ einzeln: ein Uhr-Sync loest binnen einer
// Sekunde Dutzende Observer aus (Puls, Schritte, Energie, Distanz, …), und
// beim Kaltstart feuert JEDER registrierte Observer einmal — rund 190 Mal.
// Jedes Ereignis einen eigenen Lauf starten zu lassen waere Unsinn: der
// Lauf liest ohnehin ALLE Typen ab ihrem Anker.
//
// Regel: das erste Ereignis stellt einen Timer, weitere Ereignisse in der
// Wartezeit aendern nichts (kein Verlaengern — sonst schiebt ein Rinnsal den
// Lauf ewig hinaus). Kommt waehrend eines Laufs etwas herein, folgt danach
// GENAU EIN weiterer Lauf, falls das juengste Ereignis noch frisch genug ist
// (nachlaufFensterMs). Was danach noch hereinfaellt, zaehlt `verworfen`.
//
// Importiert nichts — pruefbar mit node:test (tests/anstoss.test.mjs).

export type Timer = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

export type AnstossOptionen = {
  /** Der eigentliche Lauf. Darf werfen — der Entpreller faengt es. */
  starte: (typen: string[]) => Promise<unknown>;
  verzoegerungMs: number;
  /** Nach einem Lauf, in den Ereignisse hineinfielen: noch einmal? Hat Vorrang vor nachlaufFensterMs. */
  darfNachlaufen?: () => boolean;
  /**
   * Nachlauf nur, wenn das JUENGSTE Ereignis hoechstens so alt ist. Jedes
   * HealthKit-Ereignis oeffnet sein eigenes Hintergrundfenster — gemessen wird
   * also ab dem Ereignis, das noch keinen Lauf hatte, nicht ab dem ersten des
   * Schubs. Ohne Angabe: immer nachlaufen.
   */
  nachlaufFensterMs?: number;
  /** Uhr fuer nachlaufFensterMs (Tests). */
  jetzt?: () => number;
  timer?: Timer;
};

export type Anstoss = {
  melde(typ: string): void;
  /**
   * `verworfen`: Typen, die WAEHREND eines Laufs gemeldet wurden und keinen
   * Nachlauf mehr bekamen. HealthKit hat ihr Ereignis da schon quittiert — es
   * kommt nicht noch einmal. Die Daten gehen nicht verloren (der Anker steht),
   * aber der Anlass, sie zu holen.
   */
  stand(): { gemeldet: number; laeufe: number; wartet: boolean; laeuft: boolean; verworfen: number };
  /** Wartenden Timer verwerfen (z.B. beim Entkoppeln). */
  abbrechen(): void;
};

export function erzeugeAnstoss(o: AnstossOptionen): Anstoss {
  const t: Timer = o.timer ?? {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  };
  let ausstehend: unknown = null;
  let laeuft = false;
  let nachlauf = false;
  let gemeldet = 0;
  let laeufe = 0;
  let verworfen = 0;
  let letzteMeldung = 0;
  const uhr = o.jetzt ?? (() => Date.now());
  const darfNachlaufen = (): boolean =>
    o.darfNachlaufen ? o.darfNachlaufen() : o.nachlaufFensterMs == null || uhr() - letzteMeldung <= o.nachlaufFensterMs;
  let typen = new Set<string>();

  async function ausfuehren(): Promise<void> {
    ausstehend = null;
    if (laeuft) {
      nachlauf = true;
      return;
    }
    laeuft = true;
    try {
      let runde = 0;
      do {
        nachlauf = false;
        const jetzt = [...typen];
        typen = new Set();
        laeufe++;
        try {
          await o.starte(jetzt);
        } catch {
          // Der Lauf protokolliert selbst; hier nur weiter.
        }
        runde++;
      } while (nachlauf && runde < 2 && darfNachlaufen());
      // Hereingefallen, aber kein Nachlauf mehr: zaehlen, damit das Protokoll
      // zeigt, ob hier etwas liegen bleibt. Die Typen bleiben im Set und
      // gehen mit dem naechsten Lauf mit.
      if (nachlauf) verworfen += Math.max(1, typen.size);
    } finally {
      laeuft = false;
      nachlauf = false;
    }
  }

  return {
    melde(typ) {
      gemeldet++;
      letzteMeldung = uhr();
      typen.add(typ);
      if (laeuft) {
        nachlauf = true;
        return;
      }
      if (ausstehend !== null) return;
      ausstehend = t.setTimeout(() => void ausfuehren(), o.verzoegerungMs);
    },
    stand() {
      return { gemeldet, laeufe, wartet: ausstehend !== null, laeuft, verworfen };
    },
    abbrechen() {
      if (ausstehend !== null) t.clearTimeout(ausstehend);
      ausstehend = null;
      typen = new Set();
    },
  };
}
