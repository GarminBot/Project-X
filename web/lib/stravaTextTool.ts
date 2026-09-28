// Coach-Werkzeug: die Zeile in der Strava-Beschreibung anpassen.
//
// Nach jedem Training schreibt Sniixx "<Einheit> · Trainingsplan von Sniixx
// Coach / sniixx.com" in die Beschreibung der Strava-Aktivitaet
// (lib/stravaBeschreibung.ts). Entschieden am 28.09.2026: der Athlet soll das
// auch im Chat anpassen koennen — "schreib noch dazu, dass ich mit Robin
// gelaufen bin", "nimm das bei der Radfahrt wieder weg", "schreib gar nichts
// mehr auf Strava".
//
// Angefasst wird nur unser eigener Block, nie der Rest der Beschreibung — die
// Regeln dafuer stehen in lib/stravaBeschreibung.ts (setzeBlock), der Ablauf
// in lib/stravaBeschreibungAblauf.ts. Dieses Werkzeug findet nur die Einheit
// und uebersetzt das Ergebnis in einen Satz.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { getStravaZeilenAmTag, setStravaBeschreibungAn } from "./repo";
import { beschreibeVonHand, stravaSicht } from "./stravaBeschreibungAblauf";
import { todayIsoZurich } from "./time";

export type StravaTextToolInput = {
  action: "anzeigen" | "ergaenzen" | "standard" | "entfernen" | "automatik";
  activityId?: string;
  date?: string;
  text?: string;
  an?: boolean;
};

export const STRAVA_TEXT_TOOL: Anthropic.Tool = {
  name: "edit_strava_description",
  description:
    "Die Zeile, die Sniixx nach dem Training in die Strava-Beschreibung schreibt ('<Einheit> · Trainingsplan von Sniixx Coach' und 'sniixx.com'). " +
    "anzeigen: was bei einer Einheit gerade drinsteht. ergaenzen: eigenen Text des Athleten ueber die Signatur setzen (ersetzt einen frueheren). " +
    "standard: nur die Signatur (auch zum erstmaligen Schreiben). entfernen: unseren Block weg, die Einheit bleibt danach ohne. " +
    "automatik: das Schreiben nach jedem Training an- oder abschalten. Der Rest der Beschreibung (vom Athleten oder anderen Apps) bleibt immer unberuehrt.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["anzeigen", "ergaenzen", "standard", "entfernen", "automatik"] },
      activityId: { type: "string", description: "id der Einheit aus der Aktivitaetsliste. Ohne id: die Strava-Einheit am Datum." },
      date: { type: "string", description: "YYYY-MM-DD, Default heute. Nur ohne activityId." },
      text: {
        type: "string",
        description:
          "Bei ergaenzen: der Text in den Worten des Athleten, hoechstens 300 Zeichen. Oeffentlich sichtbar — nichts, was er nicht ausdruecklich so geschrieben haben will.",
      },
      an: { type: "boolean", description: "Bei automatik: true = nach jedem Training schreiben, false = nicht mehr." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

/** Die Einheit, um die es geht: per id, sonst die eine Strava-Aktivitaet am Datum. */
async function findeEinheit(
  userId: string,
  input: StravaTextToolInput,
): Promise<{ id: string } | { frage: string }> {
  if (input.activityId) return { id: input.activityId };
  const datum = input.date ?? todayIsoZurich();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return { frage: `"${datum}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.` };
  const amTag = await getStravaZeilenAmTag(userId, datum);
  // Je realer Einheit eine Strava-Zeile — die Garmin-Kopie derselben Einheit
  // zaehlt nicht doppelt.
  const mitStrava = groupLikelyDuplicateActivities(amTag)
    .map((g) => g.activities.find((a) => a.source === "Strava" && a.externalId))
    .filter((a): a is NonNullable<typeof a> => a != null);
  if (mitStrava.length === 0) return { frage: `Am ${datum} liegt keine Strava-Aktivität.` };
  if (mitStrava.length > 1) {
    return {
      frage:
        `Am ${datum} liegen ${mitStrava.length} Strava-Aktivitäten — welche ist gemeint? ` +
        mitStrava.map((a) => `${a.title} [id ${a.id}]`).join(", "),
    };
  }
  return { id: mitStrava[0].id };
}

export async function executeStravaTextTool(userId: string, input: StravaTextToolInput): Promise<string> {
  if (input.action === "automatik") {
    if (typeof input.an !== "boolean") return "Bei 'automatik' fehlt 'an' (true oder false).";
    await setStravaBeschreibungAn(userId, input.an);
    revalidatePath("/verbindungen");
    return input.an
      ? "Ab jetzt steht nach jedem Training die Zeile in der Strava-Beschreibung — sofern Strava das Schreiben erlaubt."
      : "Sniixx schreibt nach dem Training nichts mehr auf Strava. Was schon dasteht, bleibt; einzelne Einheiten lassen sich weiter von Hand beschreiben.";
  }

  // Fehlende Angaben zuerst: sonst fragt das Werkzeug zurueck, WELCHE
  // Einheit gemeint ist, und meldet den fehlenden Text erst im zweiten Anlauf.
  if (input.action === "ergaenzen" && !input.text?.trim()) {
    return "Bei 'ergaenzen' fehlt der Text. Für nur die Signatur: 'standard'.";
  }

  const einheit = await findeEinheit(userId, input);
  if ("frage" in einheit) return einheit.frage;

  if (input.action === "anzeigen") {
    const s = await stravaSicht(userId, einheit.id);
    if (s.lage === "keine-strava") return "Diese Einheit liegt nicht auf Strava.";
    if (s.lage === "nicht-verbunden") return "Strava ist nicht verbunden.";
    const automatik = s.automatisch ? "Automatik an" : "Automatik aus";
    const recht = s.lage === "ohne-recht" ? " Sniixx darf auf Strava noch nicht schreiben — Strava auf /verbindungen einmal neu verbinden." : "";
    const st = s.stand;
    if (st?.stand === "geschrieben" && st.text) return `Auf Strava steht von uns (${automatik}):\n${st.text}${recht}`;
    if (st?.stand === "entfernt") return `Für diese Einheit wurde unser Text entfernt (${automatik}).${recht}`;
    if (st?.stand === "fehler") return `Der letzte Versuch ist gescheitert: ${st.fehler ?? "unbekannt"} (${automatik}).${recht}`;
    if (st?.stand === "weg") return "Die Aktivität gibt es auf Strava nicht mehr.";
    return `Von uns steht dort noch nichts (${automatik}).${recht}`;
  }

  const r = await beschreibeVonHand(
    userId,
    einheit.id,
    input.action === "entfernen" ? { art: "entfernen" } : { art: "setzen", zusatz: input.action === "ergaenzen" ? (input.text ?? null) : null },
  );
  return r.text ? `${r.meldung}\n${r.text}` : r.meldung;
}
