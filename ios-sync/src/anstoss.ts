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
// GENAU EIN weiterer Lauf, falls der Aufrufer es erlaubt (im 25-Sekunden-
// Fenster meist nicht mehr).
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
  /** Nach einem Lauf, in den Ereignisse hineinfielen: noch einmal? */
  darfNachlaufen?: () => boolean;
  timer?: Timer;
};

export type Anstoss = {
  melde(typ: string): void;
  stand(): { gemeldet: number; laeufe: number; wartet: boolean; laeuft: boolean };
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
      } while (nachlauf && runde < 2 && (o.darfNachlaufen?.() ?? true));
    } finally {
      laeuft = false;
      nachlauf = false;
    }
  }

  return {
    melde(typ) {
      gemeldet++;
      typen.add(typ);
      if (laeuft) {
        nachlauf = true;
        return;
      }
      if (ausstehend !== null) return;
      ausstehend = t.setTimeout(() => void ausfuehren(), o.verzoegerungMs);
    },
    stand() {
      return { gemeldet, laeufe, wartet: ausstehend !== null, laeuft };
    },
    abbrechen() {
      if (ausstehend !== null) t.clearTimeout(ausstehend);
      ausstehend = null;
      typen = new Set();
    },
  };
}
