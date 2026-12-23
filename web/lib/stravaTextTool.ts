// Coach-Werkzeug: die Zeile in der Strava-Beschreibung an- oder abschalten.
//
// Nach jedem Training schreibt Sniixx "<Einheit> · Trainingsplan von Sniixx
// Coach / sniixx.com" in die Beschreibung der Strava-Aktivitaet
// (lib/stravaBeschreibung.ts). "Schreib gar nichts mehr auf Strava" soll im
// Chat gehen wie auf /verbindungen.
//
// ── NUR NOCH DER SCHALTER (23.12.2026) ─────────────────────────────────────
//
// Bis dahin konnte der Coach auch einzelne Einheiten anzeigen, ergaenzen und
// entfernen. Dafuer las das Werkzeug die Strava-Aktivitaeten eines Tages und
// gab ihre Titel ans Modell zurueck. Strava-Daten gehen an kein Modell mehr,
// auch nicht die Auskunft, OB an einem Tag etwas liegt (lib/stravaGrenze.ts).
// Einzelne Einheiten aendert der Athlet selbst auf /analytics.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { setStravaBeschreibungAn } from "./repo";

export type StravaTextToolInput = { an?: boolean };

export const STRAVA_TEXT_TOOL: Anthropic.Tool = {
  name: "edit_strava_description",
  description:
    "Schaltet die Zeile an oder ab, die Sniixx nach dem Training in die Strava-Beschreibung schreibt ('<Einheit> · Trainingsplan von Sniixx Coach' und 'sniixx.com'). " +
    "Gilt fuer alle kuenftigen Einheiten. Einzelne Einheiten siehst und aenderst du nicht, das macht der Athlet auf /analytics unter «Deine Strava-Einheiten».",
  input_schema: {
    type: "object",
    properties: {
      an: { type: "boolean", description: "true = nach jedem Training schreiben, false = nicht mehr." },
    },
    required: ["an"],
    additionalProperties: false,
  },
};

export async function executeStravaTextTool(userId: string, input: StravaTextToolInput): Promise<string> {
  if (typeof input.an !== "boolean") return "Bei edit_strava_description fehlt 'an' (true oder false).";
  await setStravaBeschreibungAn(userId, input.an);
  revalidatePath("/verbindungen");
  return input.an
    ? "Ab jetzt steht nach jedem Training die Zeile in der Strava-Beschreibung — sofern Strava das Schreiben erlaubt."
    : "Sniixx schreibt nach dem Training nichts mehr auf Strava. Was schon dasteht, bleibt; einzelne Einheiten ändert er selbst auf /analytics.";
}
