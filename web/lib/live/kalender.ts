// Live-Werkzeug fuer den Kalender (Phase 10).
//
// Gespeichert wird bewusst nur ein 21-Tage-Fenster. Der Grund steht am
// Schema: gespeicherter privater Kalenderverlauf ist Haftung ohne Gegenwert.
// Diese Linie bleibt — und genau deshalb gibt es dieses Werkzeug: gefragt wird
// auf Nachfrage, gespeichert wird nichts.
//
// DIE ZWEI FREIGABEN GELTEN UNVERAENDERT. Ein gesperrter Kalender wird nicht
// einmal abgerufen, und ohne Titel-Freigabe kommt "belegt" statt des Namens.
// Der Live-Weg darf keine Tuer sein, die um eine Einstellung herumfuehrt.

import type { LiveWerkzeug } from "./hilfe";
import { block } from "./hilfe";
import { holeRohTermine } from "../calendar/sync";
import { normalisiereTermin } from "../calendar/normalize";
import { getAthleteProfile, getReadableCalendars } from "../repo";
import { shiftIsoDate, todayIsoIn, zeitzoneOderZurich } from "../time";

/** Wie weit ein Live-Abruf hoechstens vorausschaut. Ein Jahr reicht fuer jede Saisonfrage. */
const MAX_TAGE = 365;
/** Hoechstens so viele Kalender pro Aufruf — jeder ist ein fremder Server. */
const MAX_KALENDER = 4;
/** Hoechstens so viele Termine in der Antwort. */
const MAX_TERMINE = 40;

const TERMINE: LiveWerkzeug = {
  // Der Kalender haengt nicht an EINER Verbindung — deshalb wird das Token
  // hier nicht ueber frischesToken geholt, sondern pro Kalender im
  // Sync-Helfer. `provider` ist trotzdem gesetzt, weil das Geruest es
  // verlangt; die Zugangspruefung macht der Aufruf selbst.
  provider: "google_calendar",
  ohneToken: true,
  suchbegriffe:
    "Kalender, Termine, Terminkalender, was steht an, wann habe ich Zeit, Ferien, Urlaub, Reise, abwesend, naechster Monat, in drei Wochen, Kalendereintrag, calendar, events, schedule, vacation",
  definition: {
    name: "get_calendar_events",
    description:
      "Termine aus den freigegebenen Kalendern — auch WEITER VORAUS als die 21 Tage, die in deinem Kontext stehen. Fuer Fragen nach Ferien, Reisen oder der Planung in einigen Wochen. Wird nicht gespeichert.",
    input_schema: {
      type: "object",
      properties: {
        von: { type: "string", description: "Erster Tag (YYYY-MM-DD). Ohne Angabe: heute." },
        bis: { type: "string", description: "Letzter Tag (YYYY-MM-DD). Ohne Angabe: 60 Tage voraus." },
      },
      additionalProperties: false,
    },
  },
  async ausfuehren(userId, _token, input) {
    const profil = await getAthleteProfile(userId);
    const zeitzone = zeitzoneOderZurich(profil.timezone);
    const heute = todayIsoIn(zeitzone);
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    const von = typeof input.von === "string" && iso.test(input.von) ? input.von : heute;
    const bisRoh = typeof input.bis === "string" && iso.test(input.bis) ? input.bis : shiftIsoDate(heute, 60);
    const grenze = shiftIsoDate(von, MAX_TAGE);
    const bis = bisRoh > grenze ? grenze : bisRoh;
    if (bis < von) return "Das Ende liegt vor dem Anfang — so ergibt der Zeitraum keinen Sinn.";

    const kalender = (await getReadableCalendars(userId)).slice(0, MAX_KALENDER);
    if (kalender.length === 0) {
      return "Kein Kalender ist freigegeben. Der Athlet schaltet das auf /verbindungen frei — ohne Freigabe rufe ich keinen Kalender ab.";
    }

    const tokenCache: { google?: string; microsoft?: string; msAdresse?: string | null } = {};
    const zeilen: { start: string; text: string }[] = [];
    const fehler: string[] = [];
    for (const k of kalender) {
      try {
        const roh = await holeRohTermine(userId, k, von, bis, tokenCache, zeitzone);
        for (const r of roh) {
          const t = normalisiereTermin(r, zeitzone, { titelErlaubt: k.includeTitles });
          if (!t) continue;
          const wann = t.startTime ? `${t.startDate} ${t.startTime}` : `${t.startDate} (ganztaegig)`;
          const bisText = t.endDate !== t.startDate ? ` bis ${t.endDate}` : "";
          zeilen.push({ start: t.startDate, text: `- ${wann}${bisText}: ${t.title ?? "belegt"}` });
        }
      } catch (err) {
        fehler.push(`${k.name}: ${err instanceof Error ? err.message : "Abruf fehlgeschlagen"}`);
      }
    }

    zeilen.sort((a, b) => a.start.localeCompare(b.start));
    const gekuerzt = zeilen.length > MAX_TERMINE;
    const text = block(
      `Termine ${von} bis ${bis}`,
      zeilen.slice(0, MAX_TERMINE).map((z2) => z2.text),
    );
    const ohneTitel = kalender.filter((k) => !k.includeTitles).length;
    const hinweise = [
      gekuerzt ? `(${zeilen.length} Termine, die ersten ${MAX_TERMINE} gezeigt)` : null,
      ohneTitel > 0 ? `(${ohneTitel} Kalender ohne Titel-Freigabe — dort steht nur "belegt")` : null,
      fehler.length ? `Nicht erreichbar: ${fehler.join("; ")}` : null,
    ].filter(Boolean);
    return hinweise.length ? `${text}\n${hinweise.join("\n")}` : text;
  },
};

export const KALENDER_LIVE: LiveWerkzeug[] = [TERMINE];
