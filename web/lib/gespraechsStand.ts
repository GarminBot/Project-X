// Die Tore am Schluss jedes Schreibers (R-141, R-151, 24.12.2026): welche Frage jetzt keiner stellt
// (lib/engines/frageTor.ts), welchen Hinweis er diese Woche schon hatte (lib/engines/hinweise.ts), und ganz
// zuletzt, was er in keinem Text lesen will (lib/textVorlieben.ts, R-136).
//
// Am SCHLUSS und frisch aus der Datenbank: waehrend das Modell schreibt, kann er geantwortet haben.
// Geladen wird nur, wenn der Text ueberhaupt fragt oder einen Hinweis gibt, und vom Verlauf nur, was
// zaehlt: seine Nachrichten und die Absaetze des Coachs mit einer Frage, bzw. mit einem Wort des
// Hinweises. Das sind 4 bis 40 kB statt 130.
//
// Eine Pruefung darf nie die Nachricht kosten: scheitert das Laden, bleibt der Text, wie er ist.

import { groupLikelyDuplicateActivities, mergeDuplicateActivities } from "./analyticsShaping";
import { fragtNichts, ohneGesperrte, type FrageStand, type GestricheneFrage, type TorEinheit, type TorOptionen } from "./engines/frageTor";
import { gesperrteHinweise, hatWochenhinweis, hinweiseIm, HINWEIS_WOERTER, ohneHinweise, type HinweisThema } from "./engines/hinweise";
import { PLAN_WERKZEUGE } from "./engines/planAbsicht";
import { ladeCoachAbsaetze, ladeFrageVerlauf, ladeTextVorlieben } from "./repo";
import { resolveSourceOrder } from "./sourcePriority";
import { STARTWERTE } from "./startwerte";
import { betrifftVorlieben, ohneVorlieben, type VorliebenOptionen } from "./textVorlieben";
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

/**
 * Dieselbe Nachricht ohne die Hinweise, die er diese Woche schon hatte, und ohne die Saetze der
 * Lastpruefung, wenn sich am Plan nichts aendert. `aktuell`: im Chat die Nachricht, auf die er antwortet;
 * `werkzeuge`: was in dieser Antwort lief; `lastHinweis`: heute gehoert die Last in die Nachricht
 * (lib/overload.ts grosserTag). Wirft nie.
 */
export async function durchsHinweisTor(
  userId: string,
  text: string,
  opt: { aktuell?: string; werkzeuge?: readonly string[]; letzte?: readonly string[]; jetzt?: Date; lastHinweis?: boolean } = {},
): Promise<{ text: string; gestrichen: { thema: HinweisThema; satz: string }[] }> {
  if (hinweiseIm(text).length === 0) return { text, gestrichen: [] };
  try {
    const seit = new Date((opt.jetzt ?? new Date()).getTime() - STARTWERTE.gespraech.hinweisTage * 86_400_000);
    const letzte = opt.letzte ?? (hatWochenhinweis(text) ? await ladeCoachAbsaetze(userId, seit, HINWEIS_WOERTER) : []);
    const geaendert = opt.lastHinweis === true || (opt.werkzeuge?.some((w) => PLAN_WERKZEUGE.includes(w)) ?? false);
    const r = ohneHinweise(text, gesperrteHinweise(text, { letzte, aktuell: opt.aktuell, geaendert }));
    for (const g of r.gestrichen) console.log(`Hinweis gestrichen (${g.thema}): ${g.satz.slice(0, 80)}`);
    return r;
  } catch (err) {
    console.error(`Hinweis-Tor fuer ${userId} gescheitert, der Text bleibt:`, err);
    return { text, gestrichen: [] };
  }
}

/**
 * Nimmt heraus, was er nicht lesen will. Frisch geladen: gesetzt haben kann er es in dieser Nachricht. Fuer
 * einen Strom (Web-Chat) einmal holen und mit `laufend` auf den Anfang anwenden. Wirft nie.
 */
export async function vorliebenFilter(userId: string, opt: VorliebenOptionen = {}): Promise<(text: string, laufend?: boolean) => string> {
  const vorlieben = await ladeTextVorlieben(userId).catch((err) => {
    console.error(`Textvorlieben fuer ${userId} nicht ladbar, der Text bleibt:`, err);
    return [];
  });
  return vorlieben.length === 0 ? (text) => text : (text, laufend) => ohneVorlieben(text, vorlieben, { ...opt, laufend });
}

/** Das letzte Tor jedes Schreibers: danach kommt nichts mehr dazu. `aktuell` wie beim Hinweis-Tor. Wirft nie. */
export async function durchsVorliebenTor(userId: string, text: string, opt: VorliebenOptionen = {}): Promise<string> {
  return betrifftVorlieben(text) ? (await vorliebenFilter(userId, opt))(text) : text;
}
