// Der Bezugsrahmen von „Marke & Recht“ — EINE Quelle fuer beide Wege:
//
//   App     die zweite Meinung in schlageVor (rechtMeinung.ts, OpenRouter)
//   Abo     die Claude-Code-Routine (System-Prompt von /start, prompt.ts)
//
// Woran gemessen wird, darf nicht davon abhaengen, wer urteilt: derselbe
// Auftrag, dieselbe Preisliste, dieselben belegten Aussagen, dieselbe Marke,
// dieselben Vorgaben des Inhabers. Ohne Modell und ohne Netz — nur Text.

import { preislisteText } from "./preisliste";
import { ROLLE_VON } from "./rollen";
import { ladeWissen } from "./wissen";

/** Auftrag, Preisliste, belegte Aussagen, Marke und Vorgaben — wie ihn die zweite Meinung seit dem 09.10.2026 bekommt. */
export async function rechtRahmen(): Promise<string> {
  const wissen = await ladeWissen(["marke", "aussage", "vorgabe"]);
  return [
    ROLLE_VON.recht.auftrag,
    "",
    preislisteText(),
    "",
    "## Belegte Aussagen, Marke und Vorgaben",
    ...wissen.map((w) => `- [${w.art}] ${w.titel}: ${w.text}`),
  ].join("\n");
}
