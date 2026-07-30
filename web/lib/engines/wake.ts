// Wann ist der Athlet wirklich wach — und ist der Schlaf FERTIG aufgezeichnet?
//
// DER GEMELDETE FEHLER: Um 05:04 Uhr ging eine Alarm-Nachricht raus ("nur 3
// Stunden Schlaf"). Der Athlet schlief zu dem Zeitpunkt noch; Garmin hatte
// erst einen Teil der Nacht geschrieben. Die endgültige Zahl war 4.6 Stunden.
// Der Coach hat also über einen Zwischenstand geurteilt und den Athleten dabei
// geweckt.
//
// Zwei Regeln, die zusammen greifen müssen:
//
//  1. UHRZEIT: Vor der eingestellten Wunschzeit passiert nichts. Punkt. Das
//     allein hätte den 05:04-Fall verhindert (eingestellt war 10:00).
//  2. STABILITÄT: Ein Schlafwert gilt erst als fertig, wenn er sich zwischen
//     zwei Beobachtungen nicht mehr verändert hat. Wächst er noch, schreibt
//     Garmin gerade weiter — dann ist jede Aussage darüber vorläufig.
//
// Beobachtet wird in athlete_profiles.wake_state (JSONB). Das kostet nichts:
// der Hintergrund-Lauf kommt ohnehin regelmässig vorbei.

import type { WakeState } from "@/db/schema";

export type WakeCheck = {
  /** Darf jetzt eine schlafbezogene Nachricht raus? */
  bereit: boolean;
  /** Kurzbegründung — geht in die Admin-Ansicht und ins Log. */
  grund: string;
  /** Neuer Zustand, den der Aufrufer speichern soll (null = unverändert). */
  neuerZustand: WakeState | null;
};

// Wie lange nach der Wunschzeit noch auf einen stabilen Schlafwert gewartet
// wird. Danach geht die Nachricht ohne Schlafzahlen raus, statt gar nicht.

// So lange muss ein Schlafwert unverändert geblieben sein, damit er als
// abgeschlossen gilt.


export function pruefeAufwachen(params: {
  /** Aktueller Schlafwert für heute, oder null wenn noch keiner da ist. */
  sleepHours: number | null;
  /**
   * Garmins eigene Angabe, ob die Nacht fertig ausgewertet ist
   * ("AUTO_TENTATIVE" = wird noch korrigiert). Deutlich verlässlicher als die
   * Stabilitätsheuristik unten: die erkennt nur, dass sich ein Wert gerade
   * nicht ändert — Garmin weiss, ob er noch wird.
   */
  sleepStatus?: string | null;
  /** Bisher beobachteter Zustand aus dem Profil. */
  vorher: WakeState | null | undefined;
  todayIso: string;
  aktuelleStunde: number;
  /** Untergrenze aus der Profileinstellung (null = keine gesetzt). */
  wunschStunde: number | null;
  /** Liefert das Gerät überhaupt jemals Schlafdaten? */
  schlafSignalMoeglich: boolean;
  jetzt?: Date;
  geduldStunden?: number;
  stabilMinuten?: number;
  fruehestensStunde?: number;
}): WakeCheck {
  const { sleepHours, sleepStatus, vorher, todayIso, aktuelleStunde, wunschStunde, schlafSignalMoeglich } = params;
  const GEDULD_STUNDEN = params.geduldStunden ?? 3;
  const STABIL_AB_MINUTEN = params.stabilMinuten ?? 12;
  const FRUEHESTENS_STUNDE = params.fruehestensStunde ?? 6;
  const jetzt = params.jetzt ?? new Date();

  // Beobachtung fortschreiben — unabhängig davon, ob wir senden dürfen.
  const gleicherTag = vorher?.date === todayIso;
  const wertGeaendert = !gleicherTag || vorher?.sleepHours !== sleepHours;
  const neuerZustand: WakeState | null =
    sleepHours == null
      ? gleicherTag
        ? null
        : { date: todayIso, sleepHours: null, seenAt: jetzt.toISOString() }
      : wertGeaendert
        ? { date: todayIso, sleepHours, seenAt: jetzt.toISOString() }
        : null;

  // ── Regel 1: nie vor der Wunschzeit ──────────────────────────────────────
  // Ohne gesetzte Zeit gilt eine vernünftige Morgenstunde.
  //
  // HIER LAG DER GEMELDETE FEHLER. Vorher stand hier bei einem Gerät MIT
  // Schlafaufzeichnung eine 0 — mit der Absicht "dann entscheidet das
  // Schlafsignal allein". Die Wartezeit weiter unten rechnet aber ab der
  // Untergrenze: 0 + 3 Stunden heisst, dass ab 03:00 nachts "die Wartezeit
  // abgelaufen" war und damit BEIDE Stabilitätsregeln übersprungen wurden.
  // Genau so kam die Nachricht um 05:04 über einen halb geschriebenen
  // Schlafwert zustande. Und weil das Feld standardmässig leer ist, betraf es
  // jeden Athleten, der nie eine Zeit eingestellt hat.
  const untergrenze = wunschStunde ?? FRUEHESTENS_STUNDE;
  if (aktuelleStunde < untergrenze) {
    return { bereit: false, grund: `Noch vor der eingestellten Zeit (${untergrenze} Uhr).`, neuerZustand };
  }

  // Geräte ohne Schlafaufzeichnung: die Uhrzeit ist das einzige Kriterium.
  if (!schlafSignalMoeglich) {
    return { bereit: true, grund: "Kein schlaffähiges Gerät — Uhrzeit entscheidet.", neuerZustand };
  }

  const geduldAbgelaufen = aktuelleStunde >= untergrenze + GEDULD_STUNDEN;

  // ── Regel 2: Schlafwert muss fertig sein ─────────────────────────────────
  if (sleepHours == null) {
    return geduldAbgelaufen
      ? { bereit: true, grund: "Kein Schlafwert, aber Wartezeit abgelaufen — Nachricht ohne Schlafzahlen.", neuerZustand }
      : { bereit: false, grund: "Noch kein Schlafwert für heute — der Athlet schläft vermutlich noch.", neuerZustand };
  }

  // Das Urteil des Geräts geht vor: Garmin markiert eine unfertige Nacht als
  // AUTO_TENTATIVE (live belegt: 4.1 h vorläufig wurden 10.3 h), WHOOP als
  // PENDING_SCORE (score_state, solange die Nacht noch ausgewertet wird).
  // Beide heissen dasselbe — der Wert wird sich noch ändern.
  if (sleepStatus && /TENTATIVE|PENDING/i.test(sleepStatus)) {
    return geduldAbgelaufen
      ? { bereit: true, grund: `Das Gerät meldet den Schlafwert noch als vorläufig (${sleepStatus}), Wartezeit aber abgelaufen.`, neuerZustand }
      : {
          bereit: false,
          grund: `Das Gerät markiert die Nacht noch als vorläufig (${sleepStatus}) — der Wert wird sich noch ändern.`,
          neuerZustand,
        };
  }

  if (wertGeaendert) {
    return geduldAbgelaufen
      ? { bereit: true, grund: "Schlafwert noch in Bewegung, aber Wartezeit abgelaufen.", neuerZustand }
      : {
          bereit: false,
          grund: `Schlafwert steht erst bei ${sleepHours} h und wächst noch — Garmin schreibt die Nacht gerade weiter.`,
          neuerZustand,
        };
  }

  const stabilSeit = vorher?.seenAt ? (jetzt.getTime() - Date.parse(vorher.seenAt)) / 60_000 : 0;
  if (stabilSeit < STABIL_AB_MINUTEN && !geduldAbgelaufen) {
    return {
      bereit: false,
      grund: `Schlafwert ${sleepHours} h ist erst seit ${Math.round(stabilSeit)} Min unverändert (nötig: ${STABIL_AB_MINUTEN}).`,
      neuerZustand,
    };
  }

  return { bereit: true, grund: `Schlaf ${sleepHours} h ist seit ${Math.round(stabilSeit)} Min stabil — Nacht abgeschlossen.`, neuerZustand };
}
