// Die Ziellage aus der Datenbank (lib/ziellage.ts): fuer die Antworten der Werkzeuge, die Pruefung
// der Antworten und die Karte in der App. Der Coach-Kontext rechnet sie aus den Daten, die er schon
// geladen hat (lib/coach.ts); beide gehen durch ziellageAus und kommen auf dieselben Zahlen.

import { mergeDuplicateActivities } from "./analyticsShaping";
import { ladeEigenePrognose } from "./eigenePrognoseLaden";
import { fundamentSteuerungAus } from "./fundament";
import type { EigenePrognoseLage } from "./eigenePrognose";
import { getActivities, getAthleteProfile, getRaces, getSourceOrder, type AthleteProfile } from "./repo";
import { renntagAthlet, type RenntagRennen } from "./renntag";
import { gelaufeneRennen, nochNichtGelaufen, type RennAufzeichnung } from "./renntagAufzeichnung";
import { ungeklaerteSchwellen } from "./schwellenPruefung";
import { schwellenWidersprueche, type WiderspruchEinheit } from "./schwellenWiderspruch";
import { STARTWERTE } from "./startwerte";
import { sichtbareSchwellen } from "./thresholds";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich, zurichDayKey } from "./time";
import { ziellageAus, type Ziellage } from "./ziellage";
import type { Zielrennen } from "./zielleiter";

/** So weit zurueck widerspricht eine Einheit der hinterlegten Schwelle (dieselbe Spanne wie im Kontext). */
const WIDERSPRUCH_TAGE = 60;
const EINHEITEN_ZEILEN = 200;

/**
 * Die Ziellage aus schon geladenen Daten. Fuer die Analyse-Seite, die Profil, Wettkaempfe, Prognose
 * und Einheiten bis zu ihrer Sichtgrenze (lib/sichtgrenze.ts) ohnehin hat. `einheiten`: nach dem
 * Zusammenfuehren doppelter Aufzeichnungen.
 */
export function ziellageVon(a: { heute: string; profil: AthleteProfile; races: readonly (Zielrennen & RenntagRennen)[]; prognose: EigenePrognoseLage; einheiten: readonly (WiderspruchEinheit & RennAufzeichnung & { title: string })[] }): Ziellage {
  const { heute, profil } = a;
  const ab = shiftIsoDate(heute, -WIDERSPRUCH_TAGE);
  const schwellen = sichtbareSchwellen(profil.performanceSettings);
  const steuerung = fundamentSteuerungAus({
    eintrag: profil.fundament ?? null,
    level: profil.level,
    setupAm: profil.setupCompletedAt ? zurichDayKey(profil.setupCompletedAt) : null,
    heute,
  });
  const gelaufen = gelaufeneRennen({ heute, rennen: a.races, einheiten: a.einheiten, athlet: renntagAthlet(profil) });
  const lage = ziellageAus({
    heute,
    goal: profil.goal,
    sport: profil.sport,
    races: nochNichtGelaufen(a.races, gelaufen),
    prognose: a.prognose,
    schwellen: schwellen ? { ...schwellen, testVerlauf: profil.performanceSettings?.testVerlauf } : null,
    ungeklaert: [...schwellenWidersprueche(schwellen, a.einheiten.filter((e) => e.date >= ab)).map((w) => w.feld), ...ungeklaerteSchwellen(profil.performanceSettings)],
    trainingAgeYears: profil.trainingAgeYears,
    wiedereinstieg: steuerung.laeuft && steuerung.art === "wiedereinstieg",
  });
  const abRennen = shiftIsoDate(heute, -STARTWERTE.rennzeit.imKontextTage);
  return { ...lage, vorbei: gelaufen.flatMap(({ rennen, zeit }) => (rennen.date >= abRennen ? [zeit] : [])) };
}

export async function ladeZiellage(userId: string): Promise<Ziellage> {
  const profil = await getAthleteProfile(userId);
  // Sein Tag, nicht der von Zuerich: die Frist vor dem Wettkampf zaehlt bei ihm.
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  const [races, prognose, einheiten, reihenfolge] = await Promise.all([
    getRaces(userId),
    ladeEigenePrognose(userId, { heute, geburtsjahr: profil.birthYear ?? null }),
    getActivities(userId, EINHEITEN_ZEILEN),
    getSourceOrder(userId),
  ]);
  return ziellageVon({ heute, profil, races, prognose: prognose.lage, einheiten: mergeDuplicateActivities(einheiten, reihenfolge) });
}

/** Dasselbe, aber ohne die Antwort zu gefaehrden, an der es haengt: null, wenn etwas nicht zu laden ist. */
export async function ladeZiellageStill(userId: string): Promise<Ziellage | null> {
  try {
    return await ladeZiellage(userId);
  } catch (err) {
    console.warn(`Ziellage fuer ${userId} nicht ladbar:`, err);
    return null;
  }
}

/** Der Zusatz zur Antwort eines Werkzeugs, das ein Ziel, einen Test oder einen Wettkampf gespeichert hat. "" im Zweifel. */
export async function zielzusatz(userId: string, antwort: (z: Ziellage) => string): Promise<string> {
  const z = await ladeZiellageStill(userId);
  return z ? antwort(z) : "";
}
