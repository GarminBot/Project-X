// Die Eingabepruefung fuer MX-Messwerte (R-55 / R-56).
//
// Getrennt von lib/mxMessung.ts, weil das dort die RECHNUNG ist und hier die
// ANNAHME steht: das Werkzeug liefert flache Felder (gripLinksPre …), weil
// ein flaches Schema fuer das Modell leichter zu treffen ist als ein
// verschachteltes — gespeichert wird aber die verschachtelte Form.

import { MX_BIBLIOTHEK } from "./mxBibliothek";
import { GRIP_MAX_KG, GRIP_MIN_KG } from "./mxMessung";
import type { MxMessung } from "@/db/schema";

export type MxEingabe = {
  gripLinksPre?: number;
  gripLinksPost?: number;
  gripLinksPlus10?: number;
  gripRechtsPre?: number;
  gripRechtsPost?: number;
  gripRechtsPlus10?: number;
  armPumpRpe?: number;
  cardioRpe?: number;
  armRpe?: number;
  mentalRpe?: number;
  baustein?: string;
};

export type MxPruefung =
  | { ok: true; messung: MxMessung | null }
  | { ok: false; fehler: string };

const RPE_MIN = 0;
const RPE_MAX = 10;

/**
 * Pruefen und in die Speicherform bringen.
 *
 * LEHNT AB statt still zu verwerfen — dieselbe Regel wie in healthLogTool:
 * im Gespraech ist die Rueckfrage moeglich, und ein verschluckter Wert ist
 * fuer den Athleten von einem Fehler nicht zu unterscheiden.
 */
export function pruefeMxMessung(e: MxEingabe): MxPruefung {
  const griffe: Array<[string, number | undefined]> = [
    ["Griffkraft links vor der Moto", e.gripLinksPre],
    ["Griffkraft links danach", e.gripLinksPost],
    ["Griffkraft links nach 10 Min", e.gripLinksPlus10],
    ["Griffkraft rechts vor der Moto", e.gripRechtsPre],
    ["Griffkraft rechts danach", e.gripRechtsPost],
    ["Griffkraft rechts nach 10 Min", e.gripRechtsPlus10],
  ];
  for (const [name, wert] of griffe) {
    if (wert == null) continue;
    if (typeof wert !== "number" || !Number.isFinite(wert) || wert < GRIP_MIN_KG || wert > GRIP_MAX_KG) {
      return {
        ok: false,
        fehler: `${wert} kg fuer ${name} ist unplausibel (erwartet ${GRIP_MIN_KG} bis ${GRIP_MAX_KG} kg). Frag nochmal nach, bevor ich das eintrage.`,
      };
    }
  }

  const rpes: Array<[string, number | undefined]> = [
    ["Arm-Pump-RPE", e.armPumpRpe],
    ["Cardio-RPE", e.cardioRpe],
    ["Arm-RPE", e.armRpe],
    ["Mental-RPE", e.mentalRpe],
  ];
  for (const [name, wert] of rpes) {
    if (wert == null) continue;
    if (!Number.isInteger(wert) || wert < RPE_MIN || wert > RPE_MAX) {
      return {
        ok: false,
        fehler: `${wert} fuer ${name} liegt ausserhalb der Skala ${RPE_MIN}-${RPE_MAX}.`,
      };
    }
  }

  let baustein: string | undefined;
  if (e.baustein) {
    const gesucht = e.baustein.trim().toUpperCase();
    const treffer = MX_BIBLIOTHEK.find((b) => b.id === gesucht);
    if (!treffer) {
      return {
        ok: false,
        fehler: `"${e.baustein}" ist kein Baustein der Bibliothek. Gueltig sind MX01 bis MX12 (16.4.7).`,
      };
    }
    baustein = treffer.id;
  }

  // Die Eingabe hat dieselbe FLACHE Form wie die Speicherung — das ist kein
  // Zufall, sondern der Grund fuer die flache Form: so merged Postgres beim
  // Nachreichen korrekt (siehe MxMessung in db/schema.ts).
  const messung: MxMessung = {
    ...(e.gripLinksPre != null ? { gripLinksPre: e.gripLinksPre } : {}),
    ...(e.gripLinksPost != null ? { gripLinksPost: e.gripLinksPost } : {}),
    ...(e.gripLinksPlus10 != null ? { gripLinksPlus10: e.gripLinksPlus10 } : {}),
    ...(e.gripRechtsPre != null ? { gripRechtsPre: e.gripRechtsPre } : {}),
    ...(e.gripRechtsPost != null ? { gripRechtsPost: e.gripRechtsPost } : {}),
    ...(e.gripRechtsPlus10 != null ? { gripRechtsPlus10: e.gripRechtsPlus10 } : {}),
    ...(e.armPumpRpe != null ? { armPumpRpe: e.armPumpRpe } : {}),
    ...(e.cardioRpe != null ? { cardioRpe: e.cardioRpe } : {}),
    ...(e.armRpe != null ? { armRpe: e.armRpe } : {}),
    ...(e.mentalRpe != null ? { mentalRpe: e.mentalRpe } : {}),
    ...(baustein ? { baustein } : {}),
  };

  return { ok: true, messung: Object.keys(messung).length > 0 ? messung : null };
}

/** Hat die Messung ueberhaupt einen Griffwert? */
export function hatGrip(m: MxMessung | null | undefined): boolean {
  if (!m) return false;
  return (
    m.gripLinksPre != null ||
    m.gripLinksPost != null ||
    m.gripLinksPlus10 != null ||
    m.gripRechtsPre != null ||
    m.gripRechtsPost != null ||
    m.gripRechtsPlus10 != null
  );
}

