// Ein Feld, das von selbst speichert, ohne beim Weitergehen etwas zu verlieren.
//
// WARUM ES DAS GIBT (Chlauslauf-Audit, 01.12.2026): die Einrichtung speicherte
// Texte nur bei `onBlur` und gab "Weiter" erst frei, wenn der Wert gespeichert
// war. Am Handy (iOS Safari) verliert ein Feld beim Tippen auf einen Knopf den
// Fokus nicht zuverlaessig, auf einen deaktivierten gar nicht: der Neue hatte
// getippt und sah einen grauen Knopf, oder sein Gewicht ging beim Tipp auf
// "Weiter" still verloren. Eine Wahl (Sportart, Stunden, Coach) stand im
// Funkloch nur als "nicht gespeichert" daneben, und "Weiter" ging mit der
// Spaltenvorgabe weiter.
//
// Die Regeln, alle hier und rein (ohne React, damit sie ein Test pruefen kann):
// - `setze` merkt den getippten Wert und speichert ihn nach einer kurzen Pause
//   (beim Tippen ist nicht jeder Buchstabe eine Aktion).
// - `sichere` speichert SOFORT, was gerade dasteht, und meldet, ob es geklappt
//   hat. Die Navigation ruft es vor dem Weitergehen und wartet darauf.
// - Gespeichert wird der Reihe nach, und jeder Lauf nimmt den Wert, der beim
//   Start gerade dasteht: der zuletzt gewaehlte Wert gewinnt immer, ein
//   Zwischenwert wird uebersprungen statt nachgereicht.
// - `offen` heisst: was dasteht, ist (noch) nicht gespeichert — laeuft gerade,
//   wartet auf die Pause oder ist gescheitert.

export type SpeicherErgebnis = { ok: boolean; text?: string };
export type SpeicherZustand = "ruht" | "laeuft" | "fertig" | "fehler";
export type SpeicherStand = { zustand: SpeicherZustand; fehler?: string; offen: boolean };

/** Was ein Feld sagt, wenn die Aktion gar nicht zurueckkam (Funkloch). */
export const VERBINDUNG_FEHLT = "nicht gespeichert — Verbindung?";

type Uhr = {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

export type FeldSpeicher<T> = {
  /** Neuer Wert aus der Eingabe; gespeichert wird nach der Pause. */
  setze(wert: T): void;
  /** Speichert sofort, was dasteht. Wirft nie. */
  sichere(): Promise<SpeicherErgebnis>;
  /** Steht etwas da, das (noch) nicht gespeichert ist? */
  offen(): boolean;
  wert(): T;
  /** Neue Speicherfunktion (sie haengt oft an Props). */
  setzeSpeichere(fn: (wert: T) => Promise<SpeicherErgebnis>): void;
};

export function feldSpeicher<T>(opts: {
  /** Der Wert, der schon gespeichert ist. */
  gespeichert: T;
  speichere: (wert: T) => Promise<SpeicherErgebnis>;
  gleich?: (a: T, b: T) => boolean;
  /** Pause nach der letzten Eingabe; 0 = sofort speichern (eine Wahl); null = nur auf Abruf. */
  verzoegerungMs?: number | null;
  melde?: (stand: SpeicherStand) => void;
  uhr?: Uhr;
}): FeldSpeicher<T> {
  const gleich = opts.gleich ?? ((a: T, b: T) => Object.is(a, b));
  const uhr: Uhr = opts.uhr ?? {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  };
  const verzoegerung = opts.verzoegerungMs === undefined ? 600 : opts.verzoegerungMs;
  let speichere = opts.speichere;
  let gespeichert = opts.gespeichert;
  let aktuell = opts.gespeichert;
  let timer: unknown = null;
  let laufend = 0;
  let letzterFehler: string | undefined;
  let kette: Promise<SpeicherErgebnis> = Promise.resolve({ ok: true });

  const offen = () => !gleich(aktuell, gespeichert);

  const melde = (zustand: SpeicherZustand) => opts.melde?.({ zustand, fehler: zustand === "fehler" ? letzterFehler : undefined, offen: offen() });

  function sichere(): Promise<SpeicherErgebnis> {
    if (timer !== null) {
      uhr.clearTimeout(timer);
      timer = null;
    }
    laufend += 1;
    kette = kette.then(async () => {
      // Der Wert beim START dieses Laufs, nicht beim Einreihen: so gewinnt die
      // letzte Eingabe, und ein Zwischenwert wird gar nicht erst geschickt.
      const wert = aktuell;
      if (gleich(wert, gespeichert)) return { ok: true };
      melde("laeuft");
      let r: SpeicherErgebnis;
      try {
        r = await speichere(wert);
      } catch {
        r = { ok: false, text: VERBINDUNG_FEHLT };
      }
      if (r.ok) {
        gespeichert = wert;
        letzterFehler = undefined;
      } else {
        letzterFehler = r.text ?? VERBINDUNG_FEHLT;
      }
      return r;
    });
    const dieser = kette;
    return dieser.then((r) => {
      laufend -= 1;
      if (r.ok && offen()) {
        // Waehrend des Laufs kam eine neue Eingabe: der Lauf war fuer den alten
        // Wert. Wer auf das Ergebnis wartet (die Navigation), will das Neue
        // gespeichert wissen — also gleich noch einmal.
        return sichere();
      }
      if (laufend === 0) melde(r.ok ? "fertig" : "fehler");
      return r;
    });
  }

  return {
    setze(wert: T) {
      aktuell = wert;
      if (timer !== null) uhr.clearTimeout(timer);
      timer = null;
      if (verzoegerung === null) {
        // Nur auf Abruf (onBlur, Weiter): eine Zahl halb getippt ("7" statt
        // "72") ist kein Wert, der eine Fehlermeldung verdient.
        opts.melde?.({ zustand: "ruht", offen: offen() });
        return;
      }
      if (verzoegerung <= 0) {
        void sichere();
        return;
      }
      opts.melde?.({ zustand: "ruht", offen: offen() });
      timer = uhr.setTimeout(() => {
        timer = null;
        void sichere();
      }, verzoegerung);
    },
    sichere,
    offen,
    wert: () => aktuell,
    setzeSpeichere(fn) {
      speichere = fn;
    },
  };
}

/**
 * Mehrere Felder eines Schritts vor dem Weitergehen sichern. Scheitert eines,
 * geht es nicht weiter, und der Satz sagt, warum.
 */
export async function sichereAlle(felder: Iterable<() => Promise<SpeicherErgebnis>>): Promise<SpeicherErgebnis> {
  let fehler: string | undefined;
  for (const sichere of felder) {
    let r: SpeicherErgebnis;
    try {
      r = await sichere();
    } catch {
      r = { ok: false, text: VERBINDUNG_FEHLT };
    }
    if (!r.ok && fehler === undefined) fehler = r.text ?? VERBINDUNG_FEHLT;
  }
  if (fehler === undefined) return { ok: true };
  return { ok: false, text: `Noch nicht alles gespeichert (${fehler}). Prüf die Angabe oder deine Verbindung und tipp nochmal auf Weiter.` };
}
