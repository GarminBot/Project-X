"use server";

// Der Aufbau einer Einheit fuer die Karte auf /plan (lib/uhr/aufbau.ts).
//
// Die Leseansicht zeigt die Schrittfolge, die auch auf die Uhr geht. Die
// entsteht erst, wenn jemand sie braucht (lib/watchStepGen.ts) — beim Push,
// beim .fit-Download, und seit dem 23.09.2026 auch, wenn der Athlet die
// Einheit auf /plan oeffnet (Handy und Laptop). Erzeugt wird ueber DENSELBEN Weg wie beim
// Push (beschaffeStruktur: Drossel, Speichern, Pruefungen), damit das, was die
// Seite zeigt, und das, was spaeter auf der Uhr liegt, dasselbe ist.

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { getAthleteProfile, getPlannedWorkoutById, markiereUhrVeraltet } from "./repo";
import { beschaffeStruktur } from "./uhr/struktur";
import { fremdeSchritte } from "./uhr/strukturPruefung";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "./time";

export type AufbauErgebnis = { ok: true } | { ok: false; error: string };

/**
 * Beschafft die Schrittfolge einer Einheit, falls sie fehlt.
 *
 * `neu`: eine gespeicherte Schrittfolge mit Befund (Intervalle fehlen,
 * Uebungen ohne Namen, Saetze gefaltet) bewusst neu bauen — der Knopf auf der
 * Karte. Ohne Befund bleibt sie, wie sie ist.
 */
export async function aufbauAction(workoutId: string, neu = false): Promise<AufbauErgebnis> {
  const user = await requireUser();
  const w = await getPlannedWorkoutById(user.sub, workoutId);
  if (!w) return { ok: false, error: "Diese Einheit gibt es nicht mehr — lade die Seite neu." };
  if (!w.watchEligible) return { ok: false, error: "Für diese Einheit gibt es keinen Aufbau (Ruhetag oder fester Termin)." };

  // Nur der genaue Horizont: die grobe Vorschau (Tage 8-14) ist ein Satz und
  // wird ausformuliert, bevor sie drankommt — eine Schrittfolge aus einem
  // Satz waere geraten. Vergangenes braucht keinen Aufbau mehr.
  const profil = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  if (w.date < heute || w.date > shiftIsoDate(heute, 6)) {
    return { ok: false, error: "Der genaue Aufbau entsteht für die nächsten sieben Tage." };
  }

  const hatte = (w.watchPlan?.steps?.length ?? 0) > 0;
  if (hatte && !neu && !fremdeSchritte(w)) return { ok: true };
  const vorher = JSON.stringify(w.watchPlan?.steps ?? []);

  const r = await beschaffeStruktur(user.sub, w);
  if (!r.ok && r.nichtsFuerDieUhr) return { ok: false, error: r.error };
  if (!r.ok) {
    // Der rohe Fehler ("401 {"type":"error"…}") ist fuer das Log, nicht fuer
    // den Athleten — im Browser gesehen. Die Drossel sagt es selbst verstaendlich.
    console.error(`aufbauAction: Aufbau fuer ${w.id} nicht erzeugt — ${r.error}`);
    return { ok: false, error: r.error.startsWith("Kurze Pause") ? r.error : "Der Aufbau liess sich gerade nicht erstellen — die Beschreibung des Coachs gilt. Später nochmals öffnen." };
  }

  // Lag die alte Fassung schon auf der Uhr, ist sie jetzt veraltet.
  if (hatte && r.erzeugt && JSON.stringify(r.watchPlan.steps) !== vorher) {
    await markiereUhrVeraltet(w.id);
  }
  revalidatePath("/plan");
  return { ok: true };
}
