"use server";

// Server-Aktionen der Einrichtung (/einrichten).
//
// Die eigentlichen Angaben (Sportart, Level, Ziel, ...) gehen NICHT ueber
// diese Datei, sondern ueber dieselben Wege wie auf /profil: patchProfil in
// lib/actions.ts mit seiner Erlaubnisliste, die Wettkampf-, Skelett- und
// Gedaechtnis-Funktionen in lib/repo.ts. Hier steht nur, was die Einrichtung
// als ABLAUF braucht: den Fortschritt merken und (Phase 3) den Abschluss.
//
// Damit gibt es keine zweite Wahrheit: der Ablauf schreibt in dieselben
// Spalten und ueber dieselben Funktionen wie Chat und Profil.

import { requireUser } from "./auth";
import { getAthleteProfile, updateAthleteProfile } from "./repo";
import { istSchrittId, naechsterSchritt, neuerStand, type SchrittId } from "./einrichten";

/**
 * Merkt, dass ein Schritt abgeschlossen ist, und sagt, welcher als Naechstes
 * kommt. Nur Fortschritt, nie Rueckschritt (siehe neuerStand).
 */
export async function merkeSchritt(id: string): Promise<{ ok: boolean; naechster: SchrittId; text?: string }> {
  const user = await requireUser();
  if (!istSchrittId(id)) return { ok: false, naechster: naechsterSchritt(null), text: "Unbekannter Schritt." };

  const profil = await getAthleteProfile(user.sub);
  // Nach dem Abschluss gibt es hier nichts mehr zu merken — die Seite leitet
  // ohnehin aufs Dashboard. Ein spaeter Aufruf (offener Tab) darf den Stand
  // nicht anfassen.
  if (profil.coachIntroCompleted) return { ok: true, naechster: naechsterSchritt(id) };

  const stand = neuerStand(profil.setupSchritt, id);
  if (stand !== profil.setupSchritt) {
    await updateAthleteProfile(user.sub, { setupSchritt: stand });
  }
  return { ok: true, naechster: naechsterSchritt(id) };
}
