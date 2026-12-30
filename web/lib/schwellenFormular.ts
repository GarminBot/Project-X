// Das Schwellen-Formular auf /analytics (components/analytics/
// PerformanceThresholdsForm.tsx): lesen, pruefen, unter der Sperre schreiben.
//
// Stand bis zum 17.10.2026 direkt in savePerformanceSettingsAction
// (lib/actions.ts). Hierher gezogen, damit es sich gegen die Datenbank pruefen
// laesst — die Action braucht eine Sitzung (requireUser), und die gibt es im
// Test nicht (tests/schwellenSchreibwege.test.mjs).
//
// BEWUSST KEINE "use server"-Datei: dort ist jede exportierte async-Funktion
// eine oeffentlich aufrufbare Server Action, und eine, die die userId als
// Argument nimmt, schriebe in jedes beliebige Konto. Die Action in
// lib/actions.ts holt die userId aus der Sitzung und ruft nur diese Funktion.

import type { PerformanceSettings } from "@/db/schema";
import { aendereLeistungsschwellen } from "./repo";
import { ohneOffene } from "./schwellenPruefung";
import { SCHWELLEN_GRENZEN, schwelleIstPlausibel, schwellenpaceAusEingabe, type SchwellenFeld } from "./thresholds";

// Speist lib/trainingLoad.ts (CTL/ATL/TSB, Zonen) — leere Felder werden zu
// undefined statt 0, damit die Engine sauber auf "nicht gesetzt" statt auf
// einen (falschen) Nullwert zurückfällt.
function numOrUndefined(formData: FormData, key: string): number | undefined {
  const raw = formData.get(key)?.toString().trim();
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Wie numOrUndefined, aber verwirft, was kein Schwellenwert sein kann.
 *
 * Das Formular auf /analytics und das Coach-Werkzeug waren die zwei von vier
 * Schreibwegen ohne Pruefung — ausgerechnet die zwei, an denen ein Mensch bzw.
 * das Modell eine Zahl setzt. Ein Tippfehler (50 statt 5.0 min/km) landete
 * damit ungebremst in derselben Spalte, aus der die Zonen kommen.
 *
 * Die Eingabefelder tragen dieselben Grenzen als min/max, der Browser meldet
 * es also direkt am Feld. Das hier ist der Riegel dahinter — fuer den Fall,
 * dass jemand die HTML-Pruefung umgeht.
 */
function schwelleAusFormular(formData: FormData, feld: SchwellenFeld): number | undefined {
  const n = numOrUndefined(formData, feld);
  if (n == null) return undefined;
  if (schwelleIstPlausibel(feld, n)) return n;
  console.warn(`savePerformanceSettings: ${feld}=${n} liegt ausserhalb ${SCHWELLEN_GRENZEN[feld].join("-")} — nicht gespeichert.`);
  return undefined;
}

export async function speichereSchwellenFormular(userId: string, formData: FormData): Promise<void> {
  // ── WAS DAS FORMULAR NICHT KENNT, DARF ES NICHT LOESCHEN ───────────────
  //
  // Hier stand ein vollstaendiges Ersetzen. performance_settings traegt aber
  // mehr als die Formularfelder: `__garmin` merkt sich, welche Schwellen von
  // Garmin uebernommen wurden — genau die Notiz, an der haengt, ob ein Wert
  // beim naechsten Snapshot aktualisiert werden darf oder als selbst gesetzt
  // gilt. Sie verschwand bei JEDEM Speichern auf /analytics.
  //
  // Die Folge ist tueckisch: danach gilt jeder Wert als manuell gepflegt, und
  // Garmin aktualisiert ihn nie wieder. Der Athlet merkt nur, dass seine
  // Schwelle einfriert.
  //
  // Dasselbe Merge-Muster wie in lib/performanceTool.ts — dort war es von
  // Anfang an richtig, nur dieser zweite Schreibweg zog nicht mit.
  //
  // ── UND ZWAR DER STAND IM MOMENT DES SCHREIBENS ────────────────────────
  //
  // `bisher` kam bis zum 17.10.2026 aus getAthleteProfile, geschrieben wurde
  // danach mit updateAthleteProfile. Was ein anderer Weg dazwischen schrieb —
  // der Coach eine Hyrox-Division, der Garmin-Abgleich seine Notiz samt
  // Schwellenpace —, ersetzte das Formular durch den alten Stand. Jetzt liest
  // aendereLeistungsschwellen unter einer Zeilensperre, und auch der Rueckfall
  // bei einer vertippten Pace ist der aktuelle Wert, nicht der von vorher.
  const gespeichert = await aendereLeistungsschwellen(userId, (alt) => {
    const bisher = alt ?? {};
    const settings: PerformanceSettings = {
      ...bisher,
      ftpWatts: schwelleAusFormular(formData, "ftpWatts"),
      lthrRide: schwelleAusFormular(formData, "lthrRide"),
      lthrRun: schwelleAusFormular(formData, "lthrRun"),
      strydCpWatts: schwelleAusFormular(formData, "strydCpWatts"),
      // Als "m:ss" gelesen, nicht als Zahl (lib/thresholds.ts paceAusText) — und
      // ein Tippfehler loescht den bisherigen Wert nicht, nur ein leeres Feld.
      thresholdPaceMinPerKm: schwellenpaceAusEingabe(formData.get("thresholdPaceMinPerKm") as string | null, bisher.thresholdPaceMinPerKm),
      customZones: {
        ride: {
          z1Max: numOrUndefined(formData, "rideZ1Max"),
          z2Max: numOrUndefined(formData, "rideZ2Max"),
          z3Max: numOrUndefined(formData, "rideZ3Max"),
          z4Max: numOrUndefined(formData, "rideZ4Max"),
        },
        run: {
          z1Max: numOrUndefined(formData, "runZ1Max"),
          z2Max: numOrUndefined(formData, "runZ2Max"),
          z3Max: numOrUndefined(formData, "runZ3Max"),
          z4Max: numOrUndefined(formData, "runZ4Max"),
        },
      },
      preferPowerTargets: formData.get("preferPowerTargets") === "on",
    };
    // Was er hier selbst aendert, beantwortet die offene Frage zu diesem Feld (lib/schwellenPruefung.ts).
    // Ein unveraendertes Feld nicht: das Formular schickt immer alle Werte mit.
    return ohneOffene(
      settings,
      (Object.keys(SCHWELLEN_GRENZEN) as SchwellenFeld[]).filter((f) => settings[f] !== bisher[f]),
    );
  });
  // Wie getAthleteProfile auf dem alten Weg: ohne Profil ist das Speichern
  // gescheitert, nicht still gelungen.
  if (!gespeichert) throw new Error("Athletenprofil nicht gefunden.");
}
