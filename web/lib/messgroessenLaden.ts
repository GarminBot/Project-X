// Laedt und rechnet die Messgroessen (lib/messgroessen.ts) fuer /admin/technik: alle Konten, acht Wochen.
// Rund 2 MB Text und einige Sekunden Rechnen, darum nur auf Klick und nicht bei jedem Aufruf der Seite.

import { leseAussagen } from "./heartbeat";
import { messTreffer, messWochen, messZeilen, tagVon, type MessZeile, type Treffer } from "./messgroessen";
import { getZeilenFuerMessgroessen } from "./repo";
import { shiftIsoDate, todayIsoIn } from "./time";

const WOCHEN = 8;

export type MessStand = {
  /** Die Montage, die laufende Woche zuletzt. */
  wochen: string[];
  zeilen: MessZeile[];
  /** Die einzelnen Treffer dieser und der letzten Woche, neueste zuerst: bei wem und wann. */
  zuletzt: Treffer[];
};

export async function ladeMessgroessen(heute = todayIsoIn(null)): Promise<MessStand> {
  const wochen = messWochen(heute, WOCHEN);
  // Einen Tag mehr: seine erste Nachricht am Montag kann auf eine vom Sonntag antworten.
  const ab = new Date(`${shiftIsoDate(wochen[0], -1)}T00:00:00Z`);
  const [z, gezaehlt] = await Promise.all([getZeilenFuerMessgroessen(ab), leseAussagen()]);
  const berichte = z.berichte.flatMap((b) => (b.am ? [{ userId: b.userId, tag: b.schluessel.slice(0, 10), am: b.am }] : []));
  const treffer = messTreffer(z.nachrichten, berichte, z.naechte, z.einheiten);
  return {
    wochen,
    zeilen: messZeilen(treffer, wochen, gezaehlt),
    zuletzt: treffer.filter((t) => t.id !== "nachrichten" && tagVon(t.am) >= wochen[WOCHEN - 2]).sort((a, b) => b.am.getTime() - a.am.getTime()),
  };
}
