// Live-Werkzeug fuer Google Health.
//
// EIN Werkzeug, bewusst: was Google Health an Werten liefert, legt der Sync
// ohnehin ab (Trainings, Schlaf, Ruhepuls, HRV, SpO2, Gewicht, Schritte).
// Was der Sync NICHT ablegt und was der Coach trotzdem braucht, ist die
// Frage "haengt ueberhaupt ein Geraet dran, und wann hat es zuletzt
// gesynct?" — die haeufigste Ursache fuer "von meinem Fitbit kommt nichts".
//
// Fremdgeraete (Zepp, Samsung, Xiaomi) stehen NICHT in Googles Geraeteliste:
// die kennt nur Erstanbieter-Tracker (Fitbit, Pixel Watch). Sie sind nur an
// der Herkunft der Werte erkennbar — deshalb liefert das Werkzeug beides:
// die Geraeteliste UND die Herkunfts-Namen der letzten Tage aus der
// Datenbank.

import type { LiveWerkzeug } from "./hilfe";
import { block } from "./hilfe";
import { fetchGoogleHealthDevices, GOOGLE_HEALTH_SOURCE } from "../googleHealth";

function seit(iso: string | null): string {
  if (!iso) return "letzter Sync unbekannt";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "letzter Sync unbekannt";
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return "gerade gesynct";
  if (min < 60) return `letzter Sync vor ${min} Min`;
  if (min < 48 * 60) return `letzter Sync vor ${Math.round(min / 60)} Std`;
  return `letzter Sync vor ${Math.round(min / 1440)} Tagen`;
}

const GERAETE: LiveWerkzeug = {
  provider: "google_health",
  suchbegriffe:
    "Google Health, Fitbit, Pixel Watch, Zepp, Amazfit, Xiaomi, Mi Fitness, Samsung Health, Health Connect, Geraete, gekoppelt, Akku, letzter Sync, warum kommt nichts",
  definition: {
    name: "get_google_health_devices",
    description:
      "Welche Geraete am Google-Health-Konto haengen (Fitbit, Pixel Watch) mit letztem Sync und Akkustand — und welche Apps zuletzt Werte geliefert haben (auch Fremdgeraete wie Zepp oder Samsung ueber Health Connect). Hol das, wenn der Athlet fragt, warum von einem Geraet nichts ankommt.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  async ausfuehren(userId, token) {
    const geraete = await fetchGoogleHealthDevices(token);
    const zeilen: (string | null)[] = geraete.map((g) => {
      const name = g.displayName ?? [g.manufacturer, g.model].filter(Boolean).join(" ") ?? g.deviceType ?? "Geraet";
      const akku = g.batteryLevel != null ? `, Akku ${Math.round(g.batteryLevel)} %` : "";
      return `- ${name}${g.deviceType ? ` (${g.deviceType})` : ""}: ${seit(g.lastSyncTime)}${akku}`;
    });

    // Herkunft der letzten 14 Tage aus der Datenbank — dort stehen auch die
    // Fremdgeraete, die Google nicht als "gekoppelt" fuehrt.
    try {
      const { leseHealthHerkuenfte } = await import("../repo");
      const herkuenfte = await leseHealthHerkuenfte(userId, GOOGLE_HEALTH_SOURCE, 14);
      if (herkuenfte.length > 0) {
        zeilen.push(`Werte der letzten 14 Tage kamen von: ${herkuenfte.map((h) => `${h.origin} (${h.tage} Tage)`).join(", ")}`);
      } else {
        zeilen.push("In den letzten 14 Tagen sind keine Tageswerte mit Herkunft angekommen.");
      }
    } catch (err) {
      console.warn("get_google_health_devices: Herkuenfte nicht lesbar:", err);
    }

    if (geraete.length === 0) {
      zeilen.unshift(
        "Kein Fitbit und keine Pixel Watch am Konto gekoppelt. Fremdgeraete (Zepp, Samsung, Xiaomi) erscheinen hier nie — sie kommen nur ueber die Google-Health-App mit Health-Connect-Freigabe auf dem Android-Telefon.",
      );
    }
    return block("Google Health — Geraete", zeilen);
  },
};

export const GOOGLE_HEALTH_LIVE: LiveWerkzeug[] = [GERAETE];
