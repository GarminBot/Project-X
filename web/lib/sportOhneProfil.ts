// Eine Sportart ohne eigenes Profil: das Team erfaehrt es einmal (Phase 3, Paket «sport»).
//
// Der Athlet merkt nichts davon: fuer ihn gilt ein allgemeines Profil (lib/sportProfil.ts), vorsichtig
// gewaehlt. Ob die Sportart ein eigenes verdient, entscheidet das Team — dafuer muss es wissen, dass es
// sie gibt. Einmal je Sportart, nicht je Lauf und nicht je Konto, und nur am Tag: nichts davon eilt.
//
// Laeuft im stuendlichen Waechter (app/api/cron/watchdog). Ohne Name und ohne Kennung des Kontos.

import { falte } from "./falte";
import { sendeOpsHinweis } from "./opsAlarm";
import { leseSportartenAllerKonten } from "./repo";
import { ALLGEMEINE_PROFILE, sportProfil } from "./sportProfil";
import { currentHourZurich } from "./time";

const VON_UHR = 8;
const BIS_UHR = 20;

export type SportOhneProfil = { sport: string; schluessel: string; konten: number; gilt: string };

/** Die Sportarten ohne eigenes Profil, je Schreibweise einmal («Rudern», «rudern»). */
export function sportartenOhneProfil(alle: readonly { sport: string; konten: number }[]): SportOhneProfil[] {
  const out = new Map<string, SportOhneProfil>();
  for (const { sport, konten } of alle) {
    const { profil, eigenes, name } = sportProfil(sport);
    if (eigenes || !sport.trim()) continue;
    const schluessel = `sport-ohne-profil-${falte(name)}`;
    out.set(schluessel, { sport: name, schluessel, konten: konten + (out.get(schluessel)?.konten ?? 0), gilt: profil.id === ALLGEMEINE_PROFILE.ausdauer.id ? "Ausdauersport" : "Spielsport" });
  }
  return [...out.values()];
}

export const hinweisText = (s: SportOhneProfil): string =>
  `Sportart ohne eigenes Profil: ${s.sport} (${s.konten} Konto${s.konten === 1 ? "" : "s"}).\n\n` +
  `Es gilt das allgemeine Profil «${s.gilt}»: Vorgaben nur nach Anstrengung, vorsichtige Steigerung. Ein eigenes Profil ist ein Eintrag in lib/sportProfil.ts. Diese Meldung kommt nur einmal.`;

/** Meldet jede neue Sportart ohne Profil. Wirft nie: ein Hinweis darf den Waechter nicht mitreissen. */
export async function meldeSportOhneProfil(stunde = currentHourZurich()): Promise<string[]> {
  try {
    if (stunde < VON_UHR || stunde >= BIS_UHR) return [];
    const gemeldet: string[] = [];
    for (const s of sportartenOhneProfil(await leseSportartenAllerKonten())) if (await sendeOpsHinweis(s.schluessel, hinweisText(s))) gemeldet.push(s.sport);
    return gemeldet;
  } catch (err) {
    console.error("meldeSportOhneProfil fehlgeschlagen:", err);
    return [];
  }
}
