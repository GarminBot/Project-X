// Der gespeicherte Stand, gegen den pruefeSpeicherBehauptung
// (lib/engines/nachfassen.ts) eine Antwort haelt — aus der Datenbank, fuer
// BEIDE Chat-Schleifen (lib/chatbot.ts, app/api/coach/route.ts). Eine eigene
// Datei, damit die Pruefung in lib/engines/ rein bleibt und die zwei Schleifen
// nicht zwei Fassungen derselben Abfragen tragen.

import type { SpeicherStand } from "./engines/nachfassen";
import { ladePlanSicht } from "./plan";
import { getAthleteProfile, getEinheitenDerTage, getMemoryEntries, getOffeneNachrichten } from "./repo";
import { todayIsoIn, zeitzoneOderZurich } from "./time";

export function speicherStandFuer(userId: string): SpeicherStand {
  return {
    gedaechtnisSeit: async (seit) => (await getMemoryEntries(userId)).filter((e) => e.createdAt.getTime() >= seit.getTime()).length,
    offeneNachrichten: async () =>
      (await getOffeneNachrichten(userId)).map((n) => ({ sendAt: n.sendAt, anlass: n.anlass, wiederholung: n.wiederholung })),
    profil: async () => {
      const p = await getAthleteProfile(userId);
      return {
        zone: zeitzoneOderZurich(p.timezone),
        morgengruss: { an: p.morningBriefingEnabled, zeit: p.morningBriefingTime?.trim() || null },
      };
    },
    einheiten: (tage) => getEinheitenDerTage(userId, tage),
    planUndRegeln: async () => {
      const profil = await getAthleteProfile(userId);
      const { tage } = await ladePlanSicht(userId, profil);
      return { heute: todayIsoIn(zeitzoneOderZurich(profil.timezone)), regeln: profil.trainingSkeleton?.festeRegeln ?? [], plan: tage };
    },
  };
}
