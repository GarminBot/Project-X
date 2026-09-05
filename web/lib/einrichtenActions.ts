"use server";

// Server-Aktionen der Einrichtung (/einrichten).
//
// Die meisten Angaben (Sportart, Level, Ziel, Stunden, Charakter, ...) gehen
// NICHT ueber diese Datei, sondern ueber denselben Weg wie auf /profil:
// patchProfil in lib/actions.ts mit seiner Erlaubnisliste. Hier steht nur,
// was die Einrichtung als ABLAUF braucht (Fortschritt merken, Abschluss) und
// was auf /profil keinen Einzelfeld-Weg hat: Koerperdaten, ein Wettkampf, das
// Wochenraster. Alle drei schreiben ueber die bestehenden Funktionen in
// lib/repo.ts und lib/skeleton.ts — keine zweite Wahrheit.

import { requireUser } from "./auth";
import { addRace, deleteRace, getAthleteProfile, getRaces, updateAthleteProfile } from "./repo";
import { mergeSkelett } from "./skeleton";
import { istSport } from "./framework";
import { todayIsoIn, zeitzoneOderZurich } from "./time";
import { speichereKoerperdaten, type KoerperEingabe } from "./koerperdaten";
import {
  istSchrittId,
  naechsterSchritt,
  neuerStand,
  pruefeWettkampfEingabe,
  skelettPatchAusRaster,
  TAGE,
  type RasterTag,
  type SchrittId,
  type WettkampfEingabe,
} from "./einrichten";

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

/** Schritt 2 — Koerperdaten. Leere Felder werden weggelassen, nicht als 0 gespeichert. */
export async function speichereKoerper(e: KoerperEingabe): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  const r = await speichereKoerperdaten(user.sub, {
    birthDate: e.birthDate || null,
    weightKg: e.weightKg ?? null,
    heightCm: e.heightCm ?? null,
    sex: e.sex ?? null,
  });
  return r.ok ? { ok: true } : { ok: false, text: r.text };
}

/** Schritt 5 — ein Wettkampf mit Datum und Prioritaet. */
export async function speichereWettkampf(
  e: WettkampfEingabe & { sport?: string },
): Promise<{ ok: true; id: string } | { ok: false; text: string }> {
  const user = await requireUser();
  const profil = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  const p = pruefeWettkampfEingabe(e, heute);
  if (!p.ok) return p;

  // Sportart nur, wenn sie zum Athleten gehoert — wie beim Formular auf
  // /plan: der Wettkampf einer Zweitsportart ist erlaubt, eine fremde nicht.
  const erlaubt = [profil.sport, ...profil.secondarySports];
  const sport = istSport(e.sport) && erlaubt.includes(e.sport) ? e.sport : profil.sport;

  // Doppelte vermeiden: derselbe Name am selben Tag ist derselbe Wettkampf.
  const vorhanden = await getRaces(user.sub);
  const doppelt = vorhanden.find((r) => r.date === p.wert.date && r.name.trim().toLowerCase() === p.wert.name.toLowerCase());
  if (doppelt) return { ok: true, id: doppelt.id };

  const id = await addRace(user.sub, { ...p.wert, sport, kind: "wettkampf" });
  return { ok: true, id };
}

export async function loescheWettkampf(id: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const ok = await deleteRace(user.sub, id);
  return { ok };
}

/**
 * Schritt 6 — das Wochenraster (Ruhetage und feste Termine) ins Skelett.
 * Merge, nicht Ersatz: was der Coach spaeter im Gespraech als Rolle setzt,
 * ueberlebt ein erneutes Speichern des Rasters.
 */
export async function speichereSkelett(raster: RasterTag[]): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  if (!Array.isArray(raster) || raster.length > TAGE.length) return { ok: false, text: "Ungültiges Raster." };
  const sauber: RasterTag[] = raster
    .filter((r) => r && TAGE.includes(r.tag) && ["frei", "ruhe", "fix"].includes(r.art))
    .map((r) => ({ tag: r.tag, art: r.art, ...(typeof r.hinweis === "string" && r.hinweis.trim() ? { hinweis: r.hinweis.trim().slice(0, 120) } : {}) }));

  const profil = await getAthleteProfile(user.sub);
  const { patch, entfernen, wortlaut } = skelettPatchAusRaster(sauber, profil.trainingSkeleton);
  if (patch.length === 0 && entfernen.length === 0) return { ok: true };

  const neu = mergeSkelett(profil.trainingSkeleton, patch, entfernen, { quelle: "profil", wortlaut });
  await updateAthleteProfile(user.sub, { trainingSkeleton: neu });
  return { ok: true };
}
