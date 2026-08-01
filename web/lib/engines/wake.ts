// Wann ist der Athlet wirklich wach — und ist der Schlaf FERTIG aufgezeichnet?
//
// DER URSPRÜNGLICH GEMELDETE FEHLER: Um 05:04 Uhr ging eine Alarm-Nachricht
// raus ("nur 3 Stunden Schlaf"). Der Athlet schlief noch; Garmin hatte erst
// einen Teil der Nacht geschrieben. Die endgültige Zahl war 4.6 Stunden.
//
// DIE LOGIK IN VIER SIGNALEN (in dieser Reihenfolge geprüft):
//
//  1. UHRZEIT: Ist eine Wunschzeit gesetzt, passiert vor ihr nichts — Punkt.
//     Sie wird MINUTENGENAU ausgewertet (früher zählte nur die Stunde:
//     "07:30" wirkte wie "07:00").
//  2. GERÄTE-URTEIL: Garmin markiert eine unfertige Nacht als AUTO_TENTATIVE,
//     WHOOP als PENDING_SCORE. Solange das dransteht, wird der Wert noch
//     korrigiert (live belegt: 4.1 h vorläufig wurden 10.3 h).
//  3. WACH-DAUER: Seit sleep_end_at (Ende der Nacht laut Gerät) müssen
//     mindestens `wachMinuten` (Standard 20) vergangen sein. Das ist das
//     ehrliche "er ist wirklich aufgestanden"-Signal — wer nur kurz wach ist
//     und weiterschläft, bekommt vom Gerät später ein NEUES Nachtende.
//  4. STABILITÄT: Ohne sleep_end_at (ältere Zeilen, Apple-Health-Kurzbefehl)
//     bleibt die Näherung: der Wert muss sich zwischen zwei Beobachtungen
//     nicht mehr verändert haben (`stabilMinuten`).
//
// OHNE WUNSCHZEIT ("Uhrzeit löschen" auf /profil) gilt: Nachricht, sobald die
// Signale 2-4 stehen — frühestens ab `fruehestensStunde` (Standard 6). Für
// echte Frühaufsteher gibt es eine AUSNAHME unterhalb dieser Grenze: ab
// `nachtSchutzStunde` (Standard 4) darf gesendet werden, wenn die Nacht
// ABGESCHLOSSEN ist, mindestens `minSchlafFruehstart` Stunden (Standard 5)
// geschlafen wurde UND die Wach-Dauer erfüllt ist. Ein kurzes nächtliches
// Erwachen fällt durch alle drei Bedingungen: das Gerät hat die Nacht dann
// nicht final abgeschlossen, die Schlafdauer ist zu kurz, und vor
// `nachtSchutzStunde` geht ohnehin nie etwas raus.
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

export function pruefeAufwachen(params: {
  /** Aktueller Schlafwert für heute, oder null wenn noch keiner da ist. */
  sleepHours: number | null;
  /**
   * Urteil des Geräts, ob die Nacht fertig ausgewertet ist (Garmin
   * "AUTO_TENTATIVE" / WHOOP "PENDING_SCORE" = wird noch korrigiert).
   */
  sleepStatus?: string | null;
  /** Ende der Nacht laut Gerät — Basis der Wach-Dauer. */
  sleepEndAt?: Date | string | null;
  /** Bisher beobachteter Zustand aus dem Profil. */
  vorher: WakeState | null | undefined;
  todayIso: string;
  aktuelleStunde: number;
  /** Minute innerhalb der Stunde (0-59) — für minutengenaue Wunschzeiten. */
  aktuelleMinute?: number;
  /** Wunschzeit aus der Profileinstellung (null = keine gesetzt). */
  wunschStunde: number | null;
  wunschMinute?: number;
  /** Liefert das Gerät überhaupt jemals Schlafdaten? */
  schlafSignalMoeglich: boolean;
  jetzt?: Date;
  geduldStunden?: number;
  stabilMinuten?: number;
  fruehestensStunde?: number;
  /** Ab wann er als "aufgestanden" gilt: Minuten seit Nachtende. */
  wachMinuten?: number;
  /** Absolute Untergrenze — vor dieser Stunde nie eine Nachricht. */
  nachtSchutzStunde?: number;
  /** Frühstarter-Ausnahme nur, wenn mindestens so viele Stunden geschlafen. */
  minSchlafFruehstart?: number;
}): WakeCheck {
  const { sleepHours, sleepStatus, vorher, todayIso, aktuelleStunde, wunschStunde, schlafSignalMoeglich } = params;
  const GEDULD_STUNDEN = params.geduldStunden ?? 3;
  const STABIL_AB_MINUTEN = params.stabilMinuten ?? 12;
  const FRUEHESTENS_STUNDE = params.fruehestensStunde ?? 6;
  const WACH_MINUTEN = params.wachMinuten ?? 20;
  const NACHT_SCHUTZ_STUNDE = params.nachtSchutzStunde ?? 4;
  const MIN_SCHLAF_FRUEHSTART = params.minSchlafFruehstart ?? 5;
  const jetzt = params.jetzt ?? new Date();
  const jetztMin = aktuelleStunde * 60 + (params.aktuelleMinute ?? 0);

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

  // ── Signale VOR der Entscheidung berechnen ───────────────────────────────
  // Wach-Dauer: nur belastbar, wenn das Nachtende zu HEUTE gehört — ein
  // sleepEndAt von gestern (heutige Zeile noch ohne Schlaf) wäre sonst eine
  // stundenlange "Wach-Dauer" für eine Nacht, die noch gar nicht vorbei ist.
  const endeMs =
    params.sleepEndAt != null
      ? typeof params.sleepEndAt === "string"
        ? Date.parse(params.sleepEndAt)
        : params.sleepEndAt.getTime()
      : NaN;
  const wachSeitMin =
    Number.isFinite(endeMs) && sleepHours != null ? Math.max(0, (jetzt.getTime() - endeMs) / 60_000) : null;

  const geraetSagtVorlaeufig = Boolean(sleepStatus && /TENTATIVE|PENDING/i.test(sleepStatus));
  const stabilSeit = vorher?.seenAt && !wertGeaendert ? (jetzt.getTime() - Date.parse(vorher.seenAt)) / 60_000 : 0;
  // "Nacht abgeschlossen": Gerät sagt final UND der Wert bewegt sich nicht
  // mehr. Mit bekanntem Nachtende zählt zusätzlich die echte Wach-Dauer;
  // ohne bleibt die Stabilitätsdauer die Näherung dafür.
  const nachtFertig = sleepHours != null && !geraetSagtVorlaeufig && !wertGeaendert && stabilSeit >= STABIL_AB_MINUTEN;
  const langGenugWach = wachSeitMin != null ? wachSeitMin >= WACH_MINUTEN : stabilSeit >= WACH_MINUTEN;

  // ── Regel 1: nie vor der Wunschzeit / Untergrenze ────────────────────────
  const untergrenzeMin = wunschStunde != null ? wunschStunde * 60 + (params.wunschMinute ?? 0) : FRUEHESTENS_STUNDE * 60;
  if (jetztMin < untergrenzeMin) {
    if (wunschStunde != null) {
      const hh = String(wunschStunde).padStart(2, "0");
      const mm = String(params.wunschMinute ?? 0).padStart(2, "0");
      return { bereit: false, grund: `Noch vor der eingestellten Zeit (${hh}:${mm}).`, neuerZustand };
    }
    // Keine Wunschzeit: Frühstarter-Ausnahme. Alle drei Bedingungen zusammen
    // schliessen das nächtliche Kurz-Aufwachen aus — und vor der absoluten
    // Nachtschutz-Grenze geht nie etwas raus.
    if (
      schlafSignalMoeglich &&
      aktuelleStunde >= NACHT_SCHUTZ_STUNDE &&
      nachtFertig &&
      (sleepHours ?? 0) >= MIN_SCHLAF_FRUEHSTART &&
      langGenugWach
    ) {
      return {
        bereit: true,
        grund: `Früh auf den Beinen: Nacht abgeschlossen (${sleepHours} h), seit ${
          wachSeitMin != null ? Math.round(wachSeitMin) : Math.round(stabilSeit)
        } Min wach.`,
        neuerZustand,
      };
    }
    return {
      bereit: false,
      grund:
        aktuelleStunde < NACHT_SCHUTZ_STUNDE
          ? `Mitten in der Nacht (vor ${NACHT_SCHUTZ_STUNDE} Uhr) — keine Nachricht, egal was die Uhr sagt.`
          : `Noch vor ${FRUEHESTENS_STUNDE} Uhr und die Nacht ist nicht eindeutig abgeschlossen (Frühstart braucht: Nacht final, mind. ${MIN_SCHLAF_FRUEHSTART} h Schlaf, ${WACH_MINUTEN} Min wach).`,
      neuerZustand,
    };
  }

  // Geräte ohne Schlafaufzeichnung: die Uhrzeit ist das einzige Kriterium.
  if (!schlafSignalMoeglich) {
    return { bereit: true, grund: "Kein schlaffähiges Gerät — Uhrzeit entscheidet.", neuerZustand };
  }

  const geduldAbgelaufen = jetztMin >= untergrenzeMin + GEDULD_STUNDEN * 60;

  // ── Regel 2: Schlafwert muss da und fertig sein ──────────────────────────
  if (sleepHours == null) {
    return geduldAbgelaufen
      ? { bereit: true, grund: "Kein Schlafwert, aber Wartezeit abgelaufen — Nachricht ohne Schlafzahlen.", neuerZustand }
      : { bereit: false, grund: "Noch kein Schlafwert für heute — der Athlet schläft vermutlich noch.", neuerZustand };
  }

  if (geraetSagtVorlaeufig) {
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
          grund: `Schlafwert steht erst bei ${sleepHours} h und wächst noch — das Gerät schreibt die Nacht gerade weiter.`,
          neuerZustand,
        };
  }

  if (stabilSeit < STABIL_AB_MINUTEN && !geduldAbgelaufen) {
    return {
      bereit: false,
      grund: `Schlafwert ${sleepHours} h ist erst seit ${Math.round(stabilSeit)} Min unverändert (nötig: ${STABIL_AB_MINUTEN}).`,
      neuerZustand,
    };
  }

  // ── Regel 3: wirklich aufgestanden? ──────────────────────────────────────
  // Mit bekanntem Nachtende ist das eine Messung, keine Heuristik.
  if (wachSeitMin != null && wachSeitMin < WACH_MINUTEN && !geduldAbgelaufen) {
    return {
      bereit: false,
      grund: `Nacht ist abgeschlossen, aber er ist erst seit ${Math.round(wachSeitMin)} Min wach (nötig: ${WACH_MINUTEN}).`,
      neuerZustand,
    };
  }

  return {
    bereit: true,
    grund:
      wachSeitMin != null
        ? `Schlaf ${sleepHours} h abgeschlossen, seit ${Math.round(wachSeitMin)} Min wach.`
        : `Schlaf ${sleepHours} h ist seit ${Math.round(stabilSeit)} Min stabil — Nacht abgeschlossen.`,
    neuerZustand,
  };
}
