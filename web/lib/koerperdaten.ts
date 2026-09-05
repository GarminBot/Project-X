// Koerperdaten speichern — EIN Schreibweg fuer die Einrichtung (Schritt 2)
// und den aelteren JSON-Endpunkt app/api/auth/koerperdaten.
//
// WARUM UEBERHAUPT ABGEFRAGT: der Kalorienbedarf (Abschnitt 6.5) braucht
// Alter, Groesse, Geschlecht und Gewicht fuer Mifflin-St-Jeor. Fehlt eines,
// rechnet lib/tdee.ts bewusst gar nicht, statt zu raten.
//
// ALLE FELDER SIND OPTIONAL. Wer sein Gewicht nicht angeben will, wird nicht
// blockiert. Grenzen bewusst weit, aber nicht offen: sie fangen Vertipper und
// Einheiten-Verwechslungen ab (70 statt 170 cm, Pfund statt Kilo). Dieselben
// Werte wie in lib/settingsTool.ts und lib/healthMetricTool.ts.

import { getAthleteProfile, updateAthleteProfile, upsertHealthMetrics } from "./repo";
import { todayIsoIn, zeitzoneOderZurich } from "./time";

export type KoerperEingabe = {
  /** ISO-Tag. Leer = nicht angegeben. */
  birthDate?: string | null;
  weightKg?: number | null;
  heightCm?: number | null;
  sex?: "m" | "w" | "" | null;
};

export type KoerperErgebnis = { ok: true; gespeichert: string[] } | { ok: false; text: string };

export function pruefeKoerperEingabe(e: KoerperEingabe): { ok: true } | { ok: false; text: string } {
  if (e.birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.birthDate)) return { ok: false, text: "Geburtsdatum bitte als Datum angeben." };
    const jahr = Number(e.birthDate.slice(0, 4));
    const heuer = new Date().getUTCFullYear();
    if (jahr < heuer - 100 || jahr > heuer - 10) return { ok: false, text: "Das Geburtsdatum sieht nicht plausibel aus." };
  }
  if (e.weightKg != null && (!Number.isFinite(e.weightKg) || e.weightKg < 25 || e.weightKg > 250)) {
    return { ok: false, text: "Das Gewicht sieht nicht plausibel aus (25 bis 250 kg)." };
  }
  if (e.heightCm != null && (!Number.isInteger(e.heightCm) || e.heightCm < 100 || e.heightCm > 250)) {
    return { ok: false, text: "Die Grösse sieht nicht plausibel aus (100 bis 250 cm)." };
  }
  if (e.sex != null && e.sex !== "m" && e.sex !== "w" && e.sex !== "") {
    return { ok: false, text: "Unbekannte Angabe beim Geschlecht." };
  }
  return { ok: true };
}

export async function speichereKoerperdaten(userId: string, e: KoerperEingabe): Promise<KoerperErgebnis> {
  const p = pruefeKoerperEingabe(e);
  if (!p.ok) return p;

  const patch: Parameters<typeof updateAthleteProfile>[1] = {};
  const gespeichert: string[] = [];

  if (e.birthDate) {
    // Datum UND Jahr setzen: birthYear bleibt die Rechengroesse fuer
    // lib/tdee.ts, birthDate haelt fest, was tatsaechlich eingegeben wurde.
    patch.birthDate = e.birthDate;
    patch.birthYear = Number(e.birthDate.slice(0, 4));
    gespeichert.push("Geburtsdatum");
  }
  if (e.heightCm != null) {
    patch.heightCm = e.heightCm;
    gespeichert.push("Grösse");
  }
  if (e.sex != null && e.sex !== "") {
    patch.sex = e.sex;
    gespeichert.push("Geschlecht");
  }
  if (Object.keys(patch).length > 0) await updateAthleteProfile(userId, patch);

  // Das Gewicht ist ein Tageswert, kein Profilfeld — es gehoert in dieselbe
  // Zeitreihe, die auch Garmin/WHOOP fuellen, damit ein spaeterer Geraetewert
  // nahtlos daran anschliesst statt eine zweite Wahrheit zu bilden. Quelle
  // "Manuell", damit die feldweise Zusammenfuehrung in getHealthMetrics ihn
  // korrekt behandelt.
  if (e.weightKg != null) {
    const profile = await getAthleteProfile(userId);
    const heute = todayIsoIn(zeitzoneOderZurich(profile?.timezone));
    await upsertHealthMetrics(userId, "Manuell", [{ date: heute, weightKg: e.weightKg }]);
    gespeichert.push("Gewicht");
  }
  return { ok: true, gespeichert };
}
