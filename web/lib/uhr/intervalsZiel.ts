// Intervals.icu als Push-Ziel — der erste Adapter auf dem zielunabhaengigen
// Ablauf (lib/uhr/zielPush.ts).

import {
  IntervalsFehler,
  legeIntervalsEventAn,
  loescheIntervalsEvent,
  type IntervalsEvent,
} from "../intervals";
import { getConnection } from "../repo";
import { decrypt } from "../vault";
import { INTERVALS, baueIntervalsText, intervalsSportTyp } from "./intervalsText";
import type { SchreibErgebnis, ZielAdapter, ZielAuftrag } from "./zielPush";

export type IntervalsZugang = { apiKey: string };

/**
 * Unsere Kennung fuer ein Intervals-Event.
 *
 * Bewusst aus der Kennung der geplanten Einheit ABGELEITET statt zufaellig:
 * derselbe Tag ergibt immer dieselbe Kennung, ein zweiter Lauf ueberschreibt
 * also statt danebenzulegen — auch dann noch, wenn unsere Zeile in
 * `watch_ziele` verlorengegangen waere. Dasselbe Prinzip wie beim
 * Kalender-Spiegel (lib/calendar/write.ts).
 */
export function intervalsExterneId(plannedWorkoutId: string): string {
  return `sniixx-${plannedWorkoutId}`;
}

/**
 * Wonach die Uhr steuern soll, wenn mehrere Vorgaben im Spiel sind.
 *
 * Intervals traegt je Schritt genau eine Vorgabe, aber das Event sagt, welche
 * Familie gemeint ist. Wir leiten sie aus dem ab, was im Plan tatsaechlich
 * steht — nicht aus der Sportart, denn ein Laeufer mit Leistungsmesser
 * trainiert nach Watt.
 */
function zielFamilie(auftrag: ZielAuftrag): IntervalsEvent["target"] {
  const typen = new Set<string>();
  for (const s of auftrag.plan.steps) {
    if (s.kind === "single") {
      if (s.target) typen.add(s.target.type);
    } else {
      for (const k of s.steps) if (k.target) typen.add(k.target.type);
    }
  }
  if (typen.size !== 1) return "AUTO";
  if (typen.has("power")) return "POWER";
  if (typen.has("pace")) return "PACE";
  if (typen.has("heart_rate")) return "HR";
  return "AUTO";
}

/**
 * Der Zeitpunkt in Intervals — lokale Zeit OHNE Zonenangabe.
 *
 * Ohne Startzeit Mitternacht: Intervals legt die Einheit dann auf den Tag,
 * und genau das ist gemeint. Eine erfundene Uhrzeit waere schlechter, weil sie
 * auf der Uhr wie eine Verabredung aussaehe.
 */
function zeitpunkt(datum: string, startTime: string | null | undefined): string {
  const zeit = startTime && /^\d{1,2}:\d{2}$/.test(startTime) ? startTime.padStart(5, "0") : "00:00";
  return `${datum}T${zeit}:00`;
}

export const intervalsZiel: ZielAdapter<IntervalsZugang> = {
  kennung: "intervals",
  faehigkeiten: INTERVALS,
  /**
   * Vierzehn Tage, obwohl Geraete nur SIEBEN bekommen.
   *
   * Der Rest ist nicht umsonst: in Intervals selbst steht damit der ganze Plan
   * im Kalender, und was in das Sieben-Tage-Fenster hineinrutscht, ist dann
   * schon da statt erst beim naechsten Lauf. Die Ratengrenze traegt das
   * muehelos (5000 Aufrufe am Tag).
   *
   * Seit dem 12.11.2026 endet es trotzdem am genau geplanten Teil
   * (zielFensterBis): Intervals gibt seine naechsten sieben Tage an die Uhr
   * weiter, und die Vorschau-Woche gehoert nicht dorthin.
   */
  fensterTage: 14,

  async zugang(userId) {
    const v = await getConnection(userId, "intervals");
    if (!v?.accessTokenEnc) return { ok: false, grund: "Intervals.icu ist nicht verbunden." };
    try {
      return { ok: true, zugang: { apiKey: decrypt(v.accessTokenEnc) } };
    } catch {
      return { ok: false, grund: "Der gespeicherte Intervals-Schlüssel liess sich nicht lesen. Bitte neu verbinden." };
    }
  },

  async schreibe(zugang, auftrag, alt): Promise<SchreibErgebnis> {
    const externeId = intervalsExterneId(auftrag.zeile.id);
    const { text, verluste } = baueIntervalsText(auftrag.plan, auftrag.zeile.detail, auftrag.schwellen);
    if (!text) {
      return { ok: false, error: "Aus dieser Einheit liess sich kein Trainingstext bauen." };
    }

    // ERST RAEUMEN, DANN ANLEGEN — auch wenn `upsert=true` mitgeht.
    //
    // Zwei Gruende: (1) ein Nutzerbericht vom 17.07.2026 sagt, dass eine
    // AENDERUNG an einem bestehenden Event den Export zur Uhr NICHT erneut
    // ausloest, ein Loeschen-und-neu-Anlegen aber schon. (2) Ob der
    // `external_id`-Abgleich fuer Aufrufer mit API-Schluessel (statt OAuth)
    // traegt, ist nicht belegt — die Spezifikation knuepft Upsert UND Loeschen
    // ueber die eigene Kennung an „the same OAuth application". Geraeumt wird
    // deshalb ueber die Event-Nummer (loescheIntervalsEvent), so haengt nichts
    // daran.
    if (alt?.eventId || alt?.externeId) {
      try {
        await loescheIntervalsEvent(zugang.apiKey, alt);
      } catch (err) {
        // Bleibt der alte Eintrag stehen, darf KEIN zweiter danebenkommen.
        return { ...fehler(err), kennungen: alt };
      }
    }

    try {
      const neu = await legeIntervalsEventAn(zugang.apiKey, {
        category: "WORKOUT",
        type: intervalsSportTyp(auftrag.plan.sport),
        start_date_local: zeitpunkt(auftrag.zeile.date, auftrag.zeile.startTime),
        name: auftrag.zeile.title.slice(0, 200),
        description: text,
        external_id: externeId,
        target: zielFamilie(auftrag),
      });
      return {
        ok: true,
        kennungen: {
          externeId,
          ...(neu.id ? { eventId: neu.id } : {}),
          // Der Beleg, dass Intervals unseren Text als Training gelesen hat:
          // die Zahl der Schritte in SEINER Fassung (`workout_doc`), neben der
          // Zahl, die wir geschickt haben. Kein Code liest sie — sie ist fuer
          // den Blick in `watch_ziele`, weil eine Einheit ohne Schritte sonst
          // genauso „gesetzt“ aussieht wie eine richtige.
          ...(neu.schritte != null ? { schritte: `${neu.schritte}/${auftrag.plan.steps.length}` } : {}),
        },
        verluste,
      };
    } catch (err) {
      // Die Kennung geht MIT: der Aufruf kann durchgelaufen sein und erst die
      // Antwort verlorengegangen. Ohne sie bliebe der Eintrag unauffindbar.
      return { ...fehler(err), kennungen: { externeId } };
    }
  },

  async entferne(zugang, kennungen) {
    // Ohne Kennung gibt es beim Anbieter nichts zu treffen — das ist der
    // gewuenschte Zustand, kein Fehler.
    if (!kennungen.eventId && !kennungen.externeId) return { ok: true };
    try {
      // „Events that do not exist are ignored" — ein bereits verschwundener
      // Eintrag gilt damit als erledigt.
      await loescheIntervalsEvent(zugang.apiKey, kennungen);
      return { ok: true };
    } catch (err) {
      return fehler(err);
    }
  },
};

function fehler(err: unknown): { ok: false; error: string; gedrosselt?: boolean } {
  if (err instanceof IntervalsFehler) return { ok: false, error: err.message, gedrosselt: err.gedrosselt };
  return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei Intervals.icu." };
}
