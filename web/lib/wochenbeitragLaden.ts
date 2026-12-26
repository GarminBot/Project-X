// Der Satz zum Beitrag der Woche (lib/wochenbeitrag.ts) fuer die erste Morgennachricht der Woche.
// Gerechnet aus demselben Pruef-Kontext wie Netz und /plan (lib/wochenvertragNetz.ts ladeBilanzen).

import { claimNotification, confirmNotification, releaseNotification } from "./repo";
import { shiftIsoDate, wochenMontag } from "./time";
import { beitragSatz, wochenbeitrag, zielName } from "./wochenbeitrag";
import { ladeBilanzen } from "./wochenvertragNetz";
import { ladeZiellageStill } from "./ziellageLaden";

const ART = "wochenzeile";

/** Der Satz, oder null: kein Ziel, krank, oder die Woche ist noch nicht vom Coach geplant. */
export async function ladeWochensatz(userId: string, heute: string): Promise<string | null> {
  const [{ g, rows, pruef }, lage] = await Promise.all([ladeBilanzen(userId, heute), ladeZiellageStill(userId)]);
  const ziel = zielName({ goal: g.profile.goal, sport: g.profile.sport, heute, rennen: g.races });
  if (!ziel) return null;
  const montag = wochenMontag(heute);
  const sonntag = shiftIsoDate(montag, 6);
  const soll = pruef.soll(montag, sonntag);
  const b = wochenbeitrag({
    montag,
    sonntag,
    ab: heute,
    // Ein Platzhalter aus dem Standardplan ist keine Planung.
    zeilen: rows.filter((w) => w.herkunft !== "standard").map((w) => ({ date: w.date, title: w.title, detail: w.detail, sessionTyp: w.sessionTyp, durationMin: w.durationMin, arbeitMin: w.arbeitMin, outcome: w.outcome, watchSport: w.watchPlan?.sport ?? null })),
    ausnahmen: soll.ausnahmen,
    sport: g.profile.sport,
    zweitsportarten: g.profile.secondarySports,
    rennen: g.races,
    langAbMin: soll.langerLauf?.abMin ?? null,
    fundament: pruef.fundament.laeuft,
  });
  return b ? beitragSatz(b, ziel, lage?.leiter?.hebel ?? null) : null;
}

export type Wochenzeile = { satz: string; /** Nach dem Versand: true = zugestellt. Sonst wird die Zeile der Woche wieder frei. */ fertig: (zugestellt: boolean) => Promise<void> };

/**
 * Die Zeile fuer DIESE Woche, genau einmal: reserviert wie jede andere Nachricht. Ein Zusatz haelt
 * die Morgennachricht nie auf, darum null bei jedem Fehler.
 */
export async function wochenzeileFuer(userId: string, heute: string): Promise<Wochenzeile | null> {
  const woche = wochenMontag(heute);
  try {
    if (!(await claimNotification(userId, ART, woche))) return null;
    const satz = await ladeWochensatz(userId, heute).catch((err) => {
      console.warn(`Wochenzeile fuer ${userId} nicht zu rechnen:`, err);
      return null;
    });
    if (!satz) {
      await releaseNotification(userId, ART, woche);
      return null;
    }
    return {
      satz,
      // Nie ein Fehler nach dem Versand: sonst gaelte der Morgengruss als gescheitert und kaeme noch einmal.
      fertig: async (zugestellt) => {
        if (zugestellt) return confirmNotification(userId, ART, woche);
        await releaseNotification(userId, ART, woche).catch((err) => console.warn(`Wochenzeile fuer ${userId} nicht freigegeben:`, err));
      },
    };
  } catch (err) {
    console.warn(`Wochenzeile fuer ${userId} ausgelassen:`, err);
    return null;
  }
}
