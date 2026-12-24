// Laedt, was das Frage-Tor braucht, und schickt einen fertigen Text hindurch (R-141, R-151, 24.12.2026).
//
// Am SCHLUSS jedes Schreibers und frisch aus der Datenbank: waehrend das Modell schreibt, kann er
// geantwortet haben. Geladen wird nur, wenn der Text ueberhaupt fragt, und vom Verlauf nur, was zaehlt:
// seine Nachrichten und die Absaetze des Coachs mit einer Frage. Das sind 4 bis 40 kB statt 130.
//
// Eine Pruefung darf nie die Nachricht kosten: scheitert das Laden, bleibt der Text, wie er ist.

import { groupLikelyDuplicateActivities, mergeDuplicateActivities } from "./analyticsShaping";
import { fragtNichts, ohneGesperrte, type FrageStand, type GestricheneFrage, type TorEinheit, type TorOptionen } from "./engines/frageTor";
import { ladeFrageVerlauf } from "./repo";
import { resolveSourceOrder } from "./sourcePriority";
import { STARTWERTE } from "./startwerte";
import { zeitzoneOderZurich } from "./time";

type RohEinheit = TorEinheit & Parameters<typeof groupLikelyDuplicateActivities>[0][number];

/** Doppelte Aufzeichnungen zusammengefuehrt, dazu welche Kopie zu welcher Einheit gehoert. */
export function einheitenFuerTor(roh: readonly RohEinheit[], reihenfolge: string[]): { einheiten: TorEinheit[]; gleiche: Map<string, string> } {
  const einheiten: TorEinheit[] = [];
  const gleiche = new Map<string, string>();
  for (const gruppe of groupLikelyDuplicateActivities([...roh])) {
    const [e] = mergeDuplicateActivities(gruppe.activities, reihenfolge);
    einheiten.push(e);
    for (const kopie of gruppe.activities) gleiche.set(kopie.id, e.id);
  }
  return { einheiten, gleiche };
}

export async function ladeFrageStand(userId: string): Promise<FrageStand> {
  const { zeilen, einheiten: roh, profil } = await ladeFrageVerlauf(userId, STARTWERTE.gespraech.fragenTage);
  return {
    zeilen,
    ...einheitenFuerTor(roh, resolveSourceOrder(profil?.sourcePriority ?? null)),
    beschwerden: profil?.beschwerden ?? null,
    zone: zeitzoneOderZurich(profil?.timezone),
  };
}

/** Dieselbe Nachricht ohne die Fragen, die jetzt keiner stellen soll. Wirft nie. */
export async function durchsFrageTor(
  userId: string,
  text: string,
  opt: TorOptionen & { stand?: FrageStand; jetzt?: Date } = {},
): Promise<{ text: string; gestrichen: GestricheneFrage[] }> {
  if (!text.trim() || fragtNichts(text, opt.aktuell != null)) return { text, gestrichen: [] };
  try {
    const r = ohneGesperrte(text, opt.stand ?? (await ladeFrageStand(userId)), opt.jetzt ?? new Date(), opt);
    for (const g of r.gestrichen) console.log(`Frage gestrichen (${g.grund}, ${g.feld ?? "ohne Feld"}): ${g.frage.slice(0, 80)}`);
    return r;
  } catch (err) {
    console.error(`Frage-Tor fuer ${userId} gescheitert, der Text bleibt:`, err);
    return { text, gestrichen: [] };
  }
}
