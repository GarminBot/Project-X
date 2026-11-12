// Wahoo als Push-Ziel: ELEMNT, RIVAL und die Wahoo-App.
//
// Der Formatbauer (lib/uhr/wahooPlan.ts) stand seit dem 07.09.2026; hier
// kommt die Anbindung dazu. Wahoo ist zweistufig — erst der Plan, dann der
// Termin darauf (die Begruendung steht in lib/wahooSchreiben.ts).

import type { UhrZielKennungen } from "@/db/schema";
import { getAthleteProfile } from "../repo";
import { zeitzoneOderZurich } from "../time";
import {
  ladeWahooPlanHoch,
  loescheWahooPlan,
  loescheWahooWorkout,
  terminiereWahooWorkout,
  wahooDayCode,
  WahooSchreibFehler,
} from "../wahooSchreiben";
import { WAHOO, baueWahooPlan } from "./wahooPlan";
import type { SchreibErgebnis, ZielAdapter, ZielAuftrag } from "./zielPush";

export type WahooZugang = { token: string; zone: string };

/** Unsere Kennung — abgeleitet, damit sie ohne unsere Buchhaltung wiederfindbar bleibt. */
export function wahooExterneId(plannedWorkoutId: string): string {
  return `sniixx-${plannedWorkoutId}`;
}

/**
 * workout_type_id aus Wahoos Tabelle. Nur Rad und Laufen — der Formatbauer
 * lehnt alles andere ohnehin ab (plan.json kennt nur die Familien 0 und 1).
 */
function typId(sport: string): number {
  return sport === "cycling" ? 0 : 1;
}

/**
 * Der Startzeitpunkt in UTC.
 *
 * Ohne angegebene Uhrzeit MITTAGS Ortszeit, nicht Mitternacht: Mitternacht in
 * Zuerich ist 22:00 UTC des VORTAGS, und ein Kalender, der nach dem
 * UTC-Datum sortiert, zeigt die Einheit dann einen Tag zu frueh. Zwoelf Uhr
 * liegt in jeder Zeitzone am selben Tag.
 */
async function startZeitpunkt(datum: string, startTime: string | null | undefined, zone: string): Promise<string> {
  const { ortszeitZuDate } = await import("../scheduleTool");
  const zeit = startTime && /^\d{1,2}:\d{2}$/.test(startTime) ? startTime.padStart(5, "0") : "12:00";
  const d = ortszeitZuDate(`${datum}T${zeit}`, zone);
  return (d ?? new Date(`${datum}T12:00:00Z`)).toISOString();
}

/** Geschaetzte Dauer in Minuten — Wahoo verlangt das Feld. */
function minuten(auftrag: ZielAuftrag): number {
  let sek = 0;
  for (const s of auftrag.plan.steps) {
    if (s.kind === "single") sek += (s.durationMinutes ?? 0) * 60;
    else sek += s.iterations * s.steps.reduce((a, k) => a + (k.durationMinutes ?? 0) * 60, 0);
  }
  // Distanzbasierte Schritte tragen nichts bei; lieber eine kleine Zahl als
  // eine erfundene. Wahoo zeigt die Struktur ohnehin selbst.
  return Math.max(1, Math.round(sek / 60));
}

export const wahooZiel: ZielAdapter<WahooZugang> = {
  kennung: "wahoo",
  faehigkeiten: WAHOO,
  /**
   * Sieben Tage — nicht aus Vorsicht, sondern weil Wahoo genau so anzeigt:
   * „the plan must be attached to a workout that is scheduled for the current
   * day through six days from the current day". Was weiter vorn liegt, waere
   * hochgeladen und unsichtbar. Und nie ueber den genau geplanten Teil hinaus
   * (zielFensterBis, seit dem 12.11.2026).
   */
  fensterTage: 7,

  async zugang(userId) {
    try {
      const { frischesToken } = await import("../anbieterZugang");
      // Erst UNMITTELBAR vor dem Aufruf erneuern: Wahoo widerruft ein altes
      // Token erst, wenn mit dem neuen ein Aufruf gelungen ist, und erlaubt
      // seit dem 01.01.2026 hoechstens zehn nicht widerrufene je Athlet. Auf
      // Vorrat zu erneuern sammelt tote Tokens, bis die Verbindung stirbt.
      const token = await frischesToken(userId, "wahoo");
      const profil = await getAthleteProfile(userId);
      return { ok: true, zugang: { token, zone: zeitzoneOderZurich(profil.timezone) } };
    } catch (err) {
      return { ok: false, grund: err instanceof Error ? err.message : "Wahoo ist nicht verbunden." };
    }
  },

  async schreibe(zugang, auftrag, alt): Promise<SchreibErgebnis> {
    const externeId = wahooExterneId(auftrag.zeile.id);
    const gebaut = baueWahooPlan(auftrag.plan, auftrag.zeile.title, { beschreibung: auftrag.zeile.detail });
    if (!gebaut.ok) return { ok: false, error: gebaut.error };

    // ERST RAEUMEN, DANN ANLEGEN. Wahoo hat keinen Upsert — ein zweiter POST
    // mit derselben external_id ist nicht dokumentiert, und was nicht belegt
    // ist, wird hier nicht vorausgesetzt. Ohne das Aufraeumen staende beim
    // naechsten Push ein zweiter Plan daneben.
    if (alt) {
      try {
        await entferne(zugang, alt);
      } catch (err) {
        // Bleibt der alte Eintrag stehen, darf KEIN zweiter danebenkommen.
        return { ...fehler(err), kennungen: alt };
      }
    }

    let planId: string;
    try {
      planId = await ladeWahooPlanHoch(zugang.token, { json: JSON.stringify(gebaut.plan), externalId: externeId });
    } catch (err) {
      return fehler(err);
    }

    try {
      const workoutId = await terminiereWahooWorkout(zugang.token, {
        name: auftrag.zeile.title,
        kennung: externeId,
        typId: typId(auftrag.plan.sport),
        startsUtc: await startZeitpunkt(auftrag.zeile.date, auftrag.zeile.startTime, zugang.zone),
        dayCode: wahooDayCode(auftrag.zeile.date),
        minuten: minuten(auftrag),
        planId,
      });
      return { ok: true, kennungen: { planId, workoutId, externeId }, verluste: gebaut.verluste };
    } catch (err) {
      // Der Plan liegt bereits drueben. Seine Kennung MUSS zurueck, sonst ist
      // er unauffindbar und bleibt fuer immer in der Bibliothek des Athleten.
      return { ...fehler(err), kennungen: { planId, externeId } };
    }
  },

  async entferne(zugang, kennungen) {
    try {
      await entferne(zugang, kennungen);
      return { ok: true };
    } catch (err) {
      return fehler(err);
    }
  },
};

/** Termin vor Plan — ein Plan ohne Termin ist unsichtbar, umgekehrt bleibt eine Leiche. */
async function entferne(zugang: WahooZugang, k: UhrZielKennungen): Promise<void> {
  if (k.workoutId) await loescheWahooWorkout(zugang.token, k.workoutId);
  if (k.planId) await loescheWahooPlan(zugang.token, k.planId);
}

function fehler(err: unknown): { ok: false; error: string; gedrosselt?: boolean } {
  if (err instanceof WahooSchreibFehler) return { ok: false, error: err.message, gedrosselt: err.gedrosselt };
  return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei Wahoo." };
}
