// Der Gespraechsfaden fuer jeden Schreiber, der sich von selbst meldet (R-141, 24.12.2026): Morgengruss,
// Rueckmeldung nach dem Training, Gesundheits-Alarm, Naehrstoff-Hinweis.
//
// WARUM: bis dahin bekam nur der Chat den Faden. Die anderen sahen die letzten Nachrichten als Text und
// mussten selbst herauslesen, was schon gefragt, angeboten und zugesagt ist: dieselbe Frage kam an einem
// Tag bis zu viermal, jedes Mal von einem anderen Schreiber. Jetzt steht es gerechnet da, fuer alle gleich.
//
// Rein: alles kommt aus dem Zustand, den der Aufrufer ohnehin geladen hat.

import type { MorgenCheck, SkelettRegel } from "@/db/schema";
import { schonGenanntZeile, vonHeute } from "./engines/besprochen";
import { gesperrteThemen, type TorEinheit } from "./engines/frageTor";
import { fadenStandAus, fadenVonSichAus, renderFadenVonSichAus, type FadenZeile } from "./engines/gespraechsFaden";
import { schonGegeben } from "./engines/hinweise";
import { zeitzoneOderZurich } from "./time";
import { offeneZusagen } from "./zusagen";

export type SchreiberStand = {
  /** So, wie der Zustand ihn geladen hat (vier Tage), nicht auf zehn Beitraege gekuerzt. */
  verlauf: readonly FadenZeile[];
  einheiten: readonly TorEinheit[];
  tage: readonly { date: string; morgenCheck?: MorgenCheck | null }[];
  profil: { timezone?: string | null; beschwerden?: unknown; trainingSkeleton?: { festeRegeln?: SkelettRegel[] | null } | null };
  geplant?: Parameters<typeof offeneZusagen>[0]["nachrichten"];
  plan?: Parameters<typeof offeneZusagen>[0]["einheiten"];
};

/**
 * Der Block fuer den Aufruf, oder "". Wirft nie: ohne ihn schreibt das Modell wie bisher aus dem Verlauf.
 * `nachtwerte: false`: der Morgengruss nennt die Nacht vollstaendig, solange sie nicht besprochen ist (R-50).
 * `hinweise: false`: der Gesundheits-Alarm darf sagen, was er schon einmal geraten hat.
 */
export function fadenFuerSchreiber(s: SchreiberStand, opt: { einheit?: string; jetzt?: Date; nachtwerte?: boolean; hinweise?: boolean } = {}): string {
  try {
    const jetzt = opt.jetzt ?? new Date();
    const zone = zeitzoneOderZurich(s.profil.timezone);
    return renderFadenVonSichAus(fadenVonSichAus(s.verlauf, jetzt, fadenStandAus(s.einheiten, s.tage)), jetzt, zone, {
      zusagen: offeneZusagen({ regeln: s.profil.trainingSkeleton?.festeRegeln, nachrichten: s.geplant ?? [], einheiten: s.plan ?? [] }, zone, jetzt),
      gesperrt: gesperrteThemen({ zeilen: s.verlauf, einheiten: s.einheiten, beschwerden: s.profil.beschwerden, zone }, jetzt, { einheit: opt.einheit }),
      hinweise: opt.hinweise === false ? [] : schonGegeben(s.verlauf, jetzt),
      genannt: opt.nachtwerte === false ? null : schonGenanntZeile(vonHeute(s.verlauf, jetzt, zone), jetzt),
    });
  } catch (err) {
    console.error("Gespraechsfaden fuer eine Nachricht von sich aus nicht gebaut:", err);
    return "";
  }
}
