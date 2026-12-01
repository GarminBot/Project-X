// "Kam meine Morgennachricht heute — und wenn nein, warum nicht?"
//
// ── WARUM DAS EIN EIGENES MODUL IST ────────────────────────────────────────
//
// Die Antwort gab es nur auf /admin. Von vier Konten kann genau eines dorthin
// (requireAdmin antwortet fuer alle anderen mit 404) — die uebrigen drei
// sahen auf /profil nur den Schalter und das Uhrzeitfeld, also die Eingabe,
// nie das Ergebnis. Blieb die Nachricht aus, war das von aussen ununter-
// scheidbar von "der Coach hatte heute nichts zu sagen".
//
// Zwei Kopien derselben Ableitung waeren die falsche Loesung: sie driften
// auseinander, und dann widersprechen sich ausgerechnet die beiden Seiten,
// die dieselbe Frage beantworten sollen. Also EINE Funktion, beide Seiten
// rufen sie.
//
// Der Grund kommt aus dem PROTOKOLL des letzten Hintergrund-Laufs, nicht aus
// einer erneuten Rechnung: nur so steht da, was der Sender tatsaechlich
// entschieden hat, statt was er jetzt entscheiden wuerde.

import type { ProactiveRunLog } from "@/db/schema";

export type Ton = "gut" | "warn" | "schlecht" | undefined;
export type Lage = { text: string; ton: Ton };

/** Alter eines Zeitstempels in Minuten. */
export function alterInMinuten(iso: string | Date | null | undefined, jetzt = Date.now()): number | null {
  if (!iso) return null;
  const ms = iso instanceof Date ? iso.getTime() : Date.parse(iso);
  return Number.isFinite(ms) ? Math.round((jetzt - ms) / 60000) : null;
}

export function alterText(min: number | null): string {
  if (min == null) return "nie";
  if (min < 1) return "gerade eben";
  if (min < 90) return `vor ${min} Min`;
  const std = Math.round(min / 60);
  return std < 48 ? `vor ${std} Std` : `vor ${Math.round(std / 24)} Tagen`;
}

export type BriefingEingabe = {
  aktiv: boolean;
  /** Tag des letzten bestaetigten Versands, im ORTSDATUM des Athleten. */
  datum: string | null;
  /** Laufende Reservierung (athlete_profiles.morning_briefing_claimed_at). */
  reserviertSeit: string | Date | null | undefined;
  lauf: ProactiveRunLog | null;
};

/**
 * @param heute Ortsdatum des Athleten — NICHT das Serverdatum. `datum` wird in
 *              seiner Zone geschrieben, ein UTC-Vergleich waere zwischen
 *              Mitternacht und 02 Uhr Sommerzeit einen Tag daneben.
 */
export function briefingLage(
  a: BriefingEingabe,
  heute: string,
  jetzt = Date.now(),
  /**
   * "athlet" auf /coach: ein neues Konto (noch nie ein Morgengruss, noch kein
   * Lauf) liest keine Betriebssprache in Rot. /admin/technik bleibt bei der
   * Diagnose (Vorgabe "admin").
   */
  sicht: "athlet" | "admin" = "admin",
): Lage {
  if (!a.aktiv) return { text: "ausgeschaltet", ton: undefined };
  if (a.datum === heute) return { text: "heute gesendet", ton: "gut" };

  // Reservierung laeuft gerade — normal fuer wenige Sekunden, sonst haengt es.
  const reserviertSeit = alterInMinuten(a.reserviertSeit, jetzt);
  if (reserviertSeit != null && reserviertSeit < 10) {
    return { text: "läuft gerade", ton: undefined };
  }

  const lauf = a.lauf;
  if (!lauf) {
    // Fuer ein neues Konto ist das kein Fehler, sondern der Anfang. Fuer eines,
    // das schon Morgengruesse bekam, bleibt es die Diagnose in Rot.
    if (sicht === "athlet" && a.datum == null) return { text: "noch keine — die erste kommt an einem der nächsten Morgen", ton: undefined };
    return { text: "offen — noch kein Hintergrund-Lauf", ton: "schlecht" };
  }
  if (lauf.briefing === "fehler") return { text: `Fehler: ${lauf.briefingGrund}`.slice(0, 80), ton: "schlecht" };
  // Probezeit abgelaufen oder Notbremse: ein Zustand, kein Fehler — wie "ausgeschaltet".
  if (lauf.briefing === "ausgesetzt") return { text: `ausgesetzt — ${lauf.briefingGrund}`.slice(0, 80), ton: undefined };
  if (lauf.briefing === "wartet") return { text: `offen — ${lauf.briefingGrund}`.slice(0, 80), ton: "warn" };
  // Fenster zu: heute kommt garantiert nichts mehr. Rot, nicht gelb — "offen"
  // wuerde suggerieren, es koennte noch kommen.
  if (lauf.briefing === "verpasst") return { text: `verpasst — ${lauf.briefingGrund}`.slice(0, 80), ton: "schlecht" };
  // "gesendet"/"schon-gesendet" im Protokoll, aber Datum nicht heute: der Lauf
  // ist von gestern und heute war der Sender noch nicht dran.
  return { text: `offen — letzter Lauf ${alterText(alterInMinuten(lauf.at, jetzt))}`, ton: "warn" };
}

export function tonKlasse(ton: Ton): string {
  return ton === "gut"
    ? "text-emerald-700 dark:text-emerald-400"
    : ton === "warn"
      ? "text-amber-700 dark:text-amber-400"
      : ton === "schlecht"
        ? "text-rose-600 dark:text-rose-400"
        : "text-faint";
}
