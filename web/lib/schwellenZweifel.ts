// Der Coach hat eine gespeicherte Schwelle selbst falsch genannt: das wird festgehalten (R-133 e).
// Das Erkennen steht in lib/engines/schwellenZweifel.ts, die Wirkung in lib/schwellenPruefung.ts.

import { angezweifelteFelder } from "./engines/schwellenZweifel";
import { aendereLeistungsschwellen, getAthleteProfile } from "./repo";
import { angezweifelteSchwellen } from "./schwellenPruefung";
import { sichtbareSchwellen } from "./thresholds";
import { todayIsoZurich } from "./time";

/** Fuer den Text, der an den Athleten geht. Wirft nie: die Antwort haengt nicht daran. */
export async function merkeSchwellenZweifel(userId: string, text: string): Promise<void> {
  // Ohne eines dieser Woerter gibt es nichts zu lesen.
  if (!/schwelle|ftp|lthr/i.test(text)) return;
  try {
    const profil = await getAthleteProfile(userId);
    const felder = angezweifelteFelder(text, sichtbareSchwellen(profil.performanceSettings));
    if (felder.length === 0) return;
    await aendereLeistungsschwellen(userId, (alt) => {
      const schon = angezweifelteSchwellen(alt).map((z) => z.feld);
      const neu = felder.filter((f) => typeof alt?.[f] === "number" && alt.__bestaetigt?.[f] !== alt[f] && !schon.includes(f));
      if (!alt || neu.length === 0) return null;
      const am = todayIsoZurich();
      return { ...alt, __zweifel: { ...(alt.__zweifel ?? {}), ...Object.fromEntries(neu.map((f) => [f, { wert: alt[f] as number, am }])) } };
    });
  } catch (err) {
    console.error(`Zweifel an einer Schwelle nicht festgehalten (${userId.slice(0, 8)}):`, err);
  }
}
