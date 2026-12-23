// Stammdaten aus Apple Health ins Profil — Koerpergroesse, Geburtsdatum,
// Geschlecht, FTP. Nur, wo im Profil NICHTS steht.
//
// ── WARUM ─────────────────────────────────────────────────────────────────
//
// Der Tagesbedarf (lib/tdee.ts, 6.5) braucht Gewicht, Groesse, Geburtsjahr
// und Geschlecht; ohne eines davon rechnet er nicht, sondern meldet "fehlt".
// Die Sync-App holt genau diese vier seit Phase 2 — Groesse als Quantity-Typ,
// Geburtsdatum und Geschlecht als Merkmale — und der Server legte sie in den
// Tresor, ohne sie je ins Profil zu tragen. Ein Athlet, der die App gekoppelt
// hatte, bekam also weiterhin "Fuer den Grundumsatz fehlt: Koerpergroesse".
//
// ── DIE REGEL: ERGAENZEN, NIE UEBERSCHREIBEN ───────────────────────────────
//
// Was der Athlet auf /profil oder im Gespraech eingetragen hat, bleibt. Apple
// fuellt nur Luecken. Das ist dieselbe Vorsicht wie bei den Schwellenwerten
// aus Garmin (lib/garminMetrics.ts uebernehmeSchwellenwerte): fuer die FTP
// merkt sich `performanceSettings.__apple`, welchen Wert WIR aus Apple
// geschrieben haben — nur der darf spaeter von Apple aktualisiert werden.
//
// Zum Geschlecht: RF-16 verbietet, es aus ANDEREN Daten abzuleiten (Name,
// Zyklusdaten). Apples "Biologisches Geschlecht" ist die eigene Angabe des
// Athleten in seiner Health-App, freigegeben fuer diese App — keine Ableitung.
// Uebernommen werden nur "weiblich" und "maennlich"; "andere" und "nicht
// gesetzt" lassen das Feld leer, weil lib/geschlecht.ts nur m/w kennt und ein
// drittes Etikett dort zu "unbekannt" wuerde.
//
// Der reine Teil (stammdatenAus, profilPatch, ftpAusApple) ist ohne Datenbank
// testbar.

import { aendereLeistungsschwellen, getAthleteProfile, updateAthleteProfile } from "@/lib/repo";
import type { PerformanceSettings } from "@/db/schema";
import type { SyncSample } from "./batch";
import { springtZuWeit } from "@/lib/schwellenPruefung";

const Q = "HKQuantityTypeIdentifier";
const X = "HKCharacteristicTypeIdentifier";

export type StammdatenVorschlag = {
  heightCm?: number;
  birthDate?: string;
  birthYear?: number;
  sex?: "m" | "w";
  ftpWatts?: number;
};

function letzter(samples: SyncSample[], type: string): SyncSample | null {
  let best: SyncSample | null = null;
  for (const s of samples) {
    if (s.type !== type) continue;
    if (!best || s.end.getTime() > best.end.getTime()) best = s;
  }
  return best;
}

/** Groesse in cm, egal in welcher Einheit HealthKit sie geliefert hat. */
export function groesseCm(value: number, unit: string | null): number | null {
  const u = (unit ?? "cm").toLowerCase().trim();
  const cm = u === "m" ? value * 100 : u === "in" ? value * 2.54 : u === "ft" ? value * 30.48 : u === "mm" ? value / 10 : value;
  const gerundet = Math.round(cm);
  return gerundet >= 100 && gerundet <= 250 ? gerundet : null;
}

/** HKBiologicalSex: 1 female, 2 male (0 notSet, 3 other) — oder der Text der App. */
export function geschlechtAus(value: number | null, wert: unknown): "m" | "w" | null {
  const t = typeof wert === "string" ? wert.toLowerCase() : "";
  if (t === "weiblich" || t === "female" || value === 1) return "w";
  if (t === "maennlich" || t === "männlich" || t === "male" || value === 2) return "m";
  return null;
}

export function stammdatenAus(samples: SyncSample[], jetzt = new Date()): StammdatenVorschlag {
  const out: StammdatenVorschlag = {};

  const hoehe = letzter(samples, Q + "Height");
  if (hoehe?.value != null) {
    const cm = groesseCm(hoehe.value, hoehe.unit);
    if (cm != null) out.heightCm = cm;
  }

  const geburt = letzter(samples, X + "DateOfBirth");
  const wert = geburt?.metadata?.wert;
  if (typeof wert === "string" && /^\d{4}-\d{2}-\d{2}$/.test(wert)) {
    const jahr = Number(wert.slice(0, 4));
    if (jahr >= 1900 && jahr <= jetzt.getUTCFullYear() - 10) {
      out.birthDate = wert;
      out.birthYear = jahr;
    }
  }

  const sex = letzter(samples, X + "BiologicalSex");
  if (sex) {
    const g = geschlechtAus(sex.value, sex.metadata?.wert);
    if (g) out.sex = g;
  }

  const ftp = letzter(samples, Q + "CyclingFunctionalThresholdPower");
  if (ftp?.value != null && ftp.value >= 50 && ftp.value <= 600) out.ftpWatts = Math.round(ftp.value);

  return out;
}

/**
 * Was davon ins Profil geschrieben wird — rein, damit die Ergaenzen-nie-
 * Ueberschreiben-Regel ohne Datenbank pruefbar ist. Ohne die FTP: die gehoert
 * zu den Leistungsschwellen und wird unter deren Sperre entschieden
 * (ftpAusApple).
 */
export function profilPatch(
  vorschlag: StammdatenVorschlag,
  profil: { heightCm: number | null; birthYear: number | null; sex: string | null },
): { patch: Record<string, unknown>; gesetzt: string[] } {
  const patch: Record<string, unknown> = {};
  const gesetzt: string[] = [];
  if (vorschlag.heightCm != null && profil.heightCm == null) {
    patch.heightCm = vorschlag.heightCm;
    gesetzt.push(`Groesse ${vorschlag.heightCm} cm`);
  }
  if (vorschlag.birthDate && profil.birthYear == null) {
    patch.birthDate = vorschlag.birthDate;
    patch.birthYear = vorschlag.birthYear;
    gesetzt.push(`Geburtsdatum ${vorschlag.birthDate}`);
  }
  if (vorschlag.sex && !profil.sex?.trim()) {
    patch.sex = vorschlag.sex;
    gesetzt.push(`Geschlecht ${vorschlag.sex}`);
  }
  return { patch, gesetzt };
}

/**
 * Die FTP aus Apple Health: der neue Stand der Leistungsschwellen, oder null,
 * wenn es nichts zu schreiben gibt. Rein — laeuft im Rueckruf von
 * aendereLeistungsschwellen, also auf dem gesperrten Stand im Moment des
 * Schreibens.
 */
export function ftpAusApple(ftpWatts: number, bisher: PerformanceSettings | null): PerformanceSettings | null {
  const ps: PerformanceSettings = { ...(bisher ?? {}) };
  const zuletztVonApple = (ps.__apple as Record<string, number> | undefined)?.ftpWatts ?? null;
  // Leer, oder zuletzt von uns aus Apple gesetzt: dann darf Apple nachziehen.
  // Ein selbst getippter Wert (oder einer aus Garmin) bleibt.
  const darf = ps.ftpWatts == null || ps.ftpWatts === zuletztVonApple;
  if (!darf || ps.ftpWatts === ftpWatts) return null;
  // Ein Sprung wartet auf seine Antwort, wie bei Garmin (lib/schwellenPruefung.ts, 23.12.2026).
  const jetzt = ps.ftpWatts;
  if (jetzt != null && springtZuWeit("ftpWatts", jetzt, ftpWatts)) {
    if (ps.__offen?.ftpWatts || ps.__bestaetigt?.ftpWatts === jetzt) return null;
    const grund = `Apple Health meldet ${ftpWatts} W statt ${jetzt} W`;
    return { ...ps, __offen: { ...(ps.__offen ?? {}), ftpWatts: { wert: ftpWatts, vorwert: jetzt, seit: new Date().toISOString(), quelle: "apple", grund } } };
  }
  ps.ftpWatts = ftpWatts;
  ps.__apple = { ...(ps.__apple ?? {}), ftpWatts };
  return ps;
}

/** Schreibt, was fehlt. Wirft nie — eine Stammdaten-Notiz darf den Batch nicht kippen. */
export async function ergaenzeStammdaten(userId: string, samples: SyncSample[]): Promise<string[]> {
  const vorschlag = stammdatenAus(samples);
  if (Object.keys(vorschlag).length === 0) return [];
  try {
    const profil = await getAthleteProfile(userId);
    if (!profil) return [];
    const { patch, gesetzt } = profilPatch(vorschlag, {
      heightCm: profil.heightCm ?? null,
      birthYear: profil.birthYear ?? null,
      sex: profil.sex ?? null,
    });
    if (gesetzt.length > 0) await updateAthleteProfile(userId, patch as Parameters<typeof updateAthleteProfile>[1]);
    // ── DIE FTP UNTER DER SPERRE ────────────────────────────────────────────
    //
    // Bis zum 17.10.2026 stand sie im selben Patch, gerechnet aus dem Profil
    // oben, und ging mit den ganzen performance_settings zurueck. Trug der
    // Athlet in diesem Moment auf /analytics seine FTP ein (oder setzte der
    // Coach eine Schwelle), war der Wert danach weg — die FTP sogar durch
    // Apples ersetzt, obwohl die Regel in ftpAusApple genau das ausschliesst.
    const ftp = vorschlag.ftpWatts;
    if (ftp != null) {
      let uebernommen = false;
      await aendereLeistungsschwellen(userId, (bisher) => {
        const neu = ftpAusApple(ftp, bisher);
        uebernommen = neu?.ftpWatts === ftp;
        return neu;
      });
      if (uebernommen) gesetzt.push(`FTP ${ftp} W`);
    }
    if (gesetzt.length === 0) return [];
    console.log(`HealthKit: Stammdaten aus Apple Health ergaenzt fuer ${userId}: ${gesetzt.join(", ")}`);
    return gesetzt;
  } catch (err) {
    console.error(`HealthKit: Stammdaten fuer ${userId} nicht uebernommen:`, err);
    return [];
  }
}
