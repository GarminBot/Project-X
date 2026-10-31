// Was die App auf ANDROID behaelt — dieselbe Regel wie speicher.ts:
// Kopplung im sicheren Speicher (expo-secure-store, auf Android der
// Keystore), der Zustand als Datei, Gesundheitsdaten NICHTS. Im Zustand steht
// nur, welche Einheit mit welcher Aenderungszeit schon geschickt ist — eine
// Kennung und ein Zeitstempel, kein Wert.

import { File, Paths } from "expo-file-system";
import { leererHcZustand, type HcZustand } from "./hcLauf";
import { entkoppeln as entkoppelnSchluessel } from "./speicher";

export { ladeKopplung, speichereKopplung } from "./speicher";

const ZUSTAND_DATEI = "aicoach-sync-hc-zustand.json";

function datei(): File {
  return new File(Paths.document, ZUSTAND_DATEI);
}

export async function ladeHcZustand(): Promise<HcZustand> {
  const f = datei();
  if (!f.exists) return leererHcZustand();
  try {
    const roh = JSON.parse(await f.text()) as Partial<HcZustand>;
    // Fehlende Felder (aeltere App-Version) bekommen die Vorgabe.
    return {
      ...leererHcZustand(),
      ...roh,
      gesendet: roh.gesendet && typeof roh.gesendet === "object" ? roh.gesendet : {},
      protokoll: Array.isArray(roh.protokoll) ? roh.protokoll : [],
      freigaben: Array.isArray(roh.freigaben) ? roh.freigaben : [],
    };
  } catch {
    return leererHcZustand();
  }
}

export async function speichereHcZustand(z: HcZustand): Promise<void> {
  const f = datei();
  if (!f.exists) f.create();
  f.write(JSON.stringify(z));
}

/** Kopplung loeschen und den Zustand mit ihr — ein neues Konto hat von alledem nichts. */
export async function entkoppelnHc(): Promise<void> {
  await entkoppelnSchluessel();
  const f = datei();
  if (f.exists) f.delete();
}
