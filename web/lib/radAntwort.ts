// Die Antwort auf die Frage, ob wieder ein Rad da ist (lib/radFrage.ts), ohne Modell: derselbe Weg wie die
// Fahrtag-Rueckfrage (lib/fahrtagAntwort.ts), aufgerufen vom Messenger (lib/chatbot.ts) und vom Web-Chat
// (app/api/coach/route.ts).
//
// «Ja, wieder da»: zu tun ist nichts, die Sperre endet von selbst. «Noch nicht»: sie laeuft eine Woche weiter, und an
// ihrem neuen letzten Tag fragt er wieder. Alles andere («erst am 12.») geht an den Coach; vergisst er dabei die Regel,
// fasst der Code nach (lib/engines/nachfassen.ts).

import { mergeRegeln, normalisiereRegeln } from "./festeRegeln";
import { wochenplanungAb } from "./planFenster";
import { gefragteSperre, leseRadAntwort, letzteRadFrage, nochNichtText, verlaengert, wiederDaText, type PlanFolge } from "./radFrage";
import { addCoachMessage, getAthleteProfile, getCoachMessages, updateAthleteProfile } from "./repo";
import { STARTWERTE } from "./startwerte";
import { imGespraech } from "./planProtokoll";
import { ohneSprachMarker } from "./telegramDatei";
import { shiftIsoDate, wochenMontag, zurichDayKey } from "./time";

const { antwortTage } = STARTWERTE.geraet;

export type RadAntwort = { text: string; art: "wieder-da" | "noch-nicht" };

/** Gibt null zurueck, wenn die Nachricht nicht zu dieser Frage gehoert: dann laeuft alles wie bisher. Speichert beide Seiten selbst. */
export async function beantworteRadFrage(userId: string, eingang: string, jetzt = new Date()): Promise<RadAntwort | null> {
  const satz = ohneSprachMarker(eingang);
  if (leseRadAntwort(satz, true) == null) return null;
  const frage = letzteRadFrage(await getCoachMessages(userId, antwortTage + 2, 80));
  const da = frage?.offen ? leseRadAntwort(satz, frage.direkt) : null;
  if (!frage || da == null) return null;
  const heute = zurichDayKey(jetzt);
  const { trainingSkeleton: skelett } = await getAthleteProfile(userId);
  const sperre = gefragteSperre(skelett?.festeRegeln, frage, heute);
  if (!skelett || !sperre) return null;

  let antwort: RadAntwort;
  if (da) {
    antwort = { art: "wieder-da", text: wiederDaText(sperre, heute) };
  } else {
    const neu = verlaengert(sperre, heute);
    // gesetztAm bleibt: den Neuaufbau stoesst planFolge an, sonst kaeme nachts noch einer dazu.
    await updateAthleteProfile(userId, { trainingSkeleton: { ...skelett, festeRegeln: mergeRegeln(skelett.festeRegeln ?? [], normalisiereRegeln([neu]), [], heute) } });
    antwort = { art: "noch-nicht", text: nochNichtText(neu, await planFolge(userId, heute, jetzt)) };
  }
  await addCoachMessage(userId, "user", eingang);
  await addCoachMessage(userId, "assistant", antwort.text);
  return antwort;
}

/** Was mit dem Plan geschieht, wie nach einer neuen Regel im Gespraech (lib/settingsTool.ts): neu gebaut wird nur, wenn etwas dagegen steht. */
async function planFolge(userId: string, heute: string, jetzt: Date): Promise<PlanFolge> {
  try {
    const { regelVerstoesseAn, setzeRegelnImPlanDurch } = await import("./festeRegelnNetz");
    await setzeRegelnImPlanDurch(userId, heute);
    if ((await regelVerstoesseAn(userId, heute)).length === 0) return "steht";
  } catch (err) {
    console.error(`Rad-Antwort ${userId}: Regeln nicht im Plan durchgesetzt:`, err);
  }
  // Am Sonntag vor 18 Uhr plant die Wochenplanung ohnehin gleich alles ab morgen.
  const wochenplanung = wochenplanungAb(shiftIsoDate(wochenMontag(heute), 7));
  if (jetzt < wochenplanung && zurichDayKey(wochenplanung) === heute) return "heute-abend";
  try {
    const { deferPlanRegeneration } = await import("./plan");
    await imGespraech(async () => deferPlanRegeneration(userId, "weiter ohne Rad"));
  } catch (err) {
    console.error(`Rad-Antwort ${userId}: Neuaufbau nicht angestossen:`, err);
  }
  return "neu";
}
