// Die Korrektur: "am Morgen war das nur ein Teil-Scan".
//
// ── WARUM LAENGER WARTEN KEINE LOESUNG IST ─────────────────────────────────
// Das Dilemma ist unaufloesbar: wartet man auf den sicheren Wert, kommt die
// Morgennachricht irgendwann um 16:50 und niemand braucht sie mehr; sendet man
// frueh, steht eine falsche Zahl darin. Erst eine Korrektur loest das auf —
// dann darf die erste Nachricht wieder zur richtigen Zeit rausgehen.
//
// ── WAS SIE NICHT IST ──────────────────────────────────────────────────────
// Keine zweite Morgennachricht. Zwei Saetze, die den Irrtum geradebiegen. Was das
// fuer heute heisst, sagt nur seine gerechnete Erholung (R-142, 24.12.2026): bis
// dahin riet der Text nach einer Stunde mehr Schlaf, das Training «eine Stufe
// ambitionierter» anzugehen. Ohne Modellaufruf: der Inhalt steht fest
// (alter Wert, neuer Wert, Differenz), und ein zweiter bezahlter Aufruf fuer
// zwei Saetze waere Verschwendung — beim Post-Workout-Textbaustein war genau
// das die Beschwerde, hier ist es umgekehrt: hier GIBT es nichts zu
// formulieren, nur eine Zahl richtigzustellen.

import type { WakeState } from "@/db/schema";
import { KORREKTUR_SCHWELLE_H, brauchtKorrektur, istBestaetigt } from "./engines/schlafGuete";

export type KorrekturLage = {
  faellig: boolean;
  grund: string;
  /** Fertiger Text — nur gesetzt, wenn faellig. */
  text?: string;
};

/**
 * Ist eine Korrektur faellig, und wie lautet sie?
 *
 * Reine Funktion: keine Datenbank, kein Netz, kein Modell. Damit ist genau die
 * Entscheidung pruefbar, auf die es ankommt.
 */
export function pruefeKorrektur(p: {
  /** Wert, mit dem die Morgennachricht rausging. */
  gemeldet: number | null | undefined;
  /** Was jetzt in der Datenbank steht. */
  aktuell: number | null | undefined;
  /** Status des AKTUELLEN Werts. */
  status: string | null | undefined;
  /** Wurde fuer heute ueberhaupt schon eine Morgennachricht verschickt? */
  briefingGesendet: boolean;
  /** Ist die Korrektur fuer heute schon raus? */
  schonKorrigiert: boolean;
  /** Ging damals ein Schlaf-Alarm mit raus? Dann wird er zurueckgenommen. */
  alarmGesendet?: boolean;
  /** Seine Erholung mit dem neuen Wert, aus `erholungText` ("Erholung 72/100 (Moderat)"). Fehlt sie, steht nichts dazu. */
  erholung?: string | null;
  /** false = das Training des Tages ist gemacht (lib/tagesStand.ts nochTraining): dann sagt der Text nichts mehr dazu. */
  noch?: boolean | null;
}): KorrekturLage {
  if (!p.briefingGesendet) return { faellig: false, grund: "Heute ging noch keine Morgennachricht raus." };
  if (p.schonKorrigiert) return { faellig: false, grund: "Korrektur ist heute schon raus." };
  if (p.gemeldet == null) return { faellig: false, grund: "Kein gemeldeter Wert hinterlegt." };
  if (p.aktuell == null) return { faellig: false, grund: "Kein aktueller Wert." };

  // Nur gegen einen BESTAETIGTEN Wert korrigieren. Sonst korrigiert man einen
  // Zwischenstand mit dem naechsten Zwischenstand und schickt womoeglich
  // mehrere Nachrichten hintereinander.
  if (!istBestaetigt(p.status)) {
    return { faellig: false, grund: `Der neue Wert (${p.aktuell} h) ist selbst noch nicht bestaetigt — abwarten.` };
  }
  if (!brauchtKorrektur(p.gemeldet, p.aktuell)) {
    const d = Math.abs((p.aktuell ?? 0) - (p.gemeldet ?? 0));
    return { faellig: false, grund: `Unterschied ${d.toFixed(1)} h liegt unter der Schwelle (${KORREKTUR_SCHWELLE_H} h).` };
  }

  const mehr = p.aktuell > p.gemeldet;
  const diff = Math.abs(p.aktuell - p.gemeldet);
  const zahl = (n: number) => n.toFixed(1).replace(/\.0$/, "");

  // Bewusst kurz und ohne Floskel. Der Athlet soll in einem Blick sehen: alte
  // Zahl war falsch, neue Zahl stimmt, das aendert (oder aendert nicht) etwas.
  const kopf = mehr
    ? `Kurze Korrektur: heute Morgen hatte ich nur einen Teil-Scan — deine Uhr hatte noch nicht fertig synchronisiert. Statt ${zahl(p.gemeldet)} h waren es ${zahl(p.aktuell)} h Schlaf.`
    : `Kurze Korrektur: der Schlafwert von heute Morgen hat sich noch geändert — statt ${zahl(p.gemeldet)} h sind es ${zahl(p.aktuell)} h.`;

  const erholung = p.erholung ? ` Mit dem neuen Wert: ${p.erholung}.` : "";
  const folge = mehr
    ? p.alarmGesendet
      ? ` Mein Hinweis auf zu wenig Schlaf ist damit gegenstandslos.${erholung}`
      : `${erholung}${p.noch === false ? "" : " Dein Training für heute bleibt, wie es ist."}`
    : ` Das ist weniger als gedacht.${erholung}${p.noch === false ? "" : " Falls du heute etwas Hartes vorhast, schau nochmal, wie du dich fühlst."}`;

  return { faellig: true, grund: `Abweichung ${zahl(diff)} h (gemeldet ${zahl(p.gemeldet)}, jetzt ${zahl(p.aktuell)}).`, text: kopf + folge };
}

/** Zustand nach einer verschickten Korrektur — der Aufrufer speichert ihn. */
export function nachKorrektur(vorher: WakeState): WakeState {
  return { ...vorher, korrekturGesendet: true };
}
