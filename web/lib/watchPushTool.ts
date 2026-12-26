// Gibt dem Coach ein Werkzeug, ein einzelnes Tageseinheit direkt aus dem
// Gespräch heraus auf die Garmin-Uhr zu pushen oder wieder zu entfernen —
// "der bot soll auch trainings auf die uhr pushen können" (Nutzerwunsch).
// Anders als das automatische Bulk-Push nach einer Regenerierung
// (lib/plan.ts pushEligibleWorkoutsToWatch, nur wenn der Nutzer Auto-Push
// aktiviert hat) ist ein expliziter Tool-Aufruf hier IMMER erlaubt — der
// Athlet bittet in diesem Moment selbst darum, das zählt als Freigabe,
// unabhängig von der /verbindungen-Einstellung. Analog zu lib/planTool.ts /
// lib/performanceTool.ts — von app/api/coach/route.ts und lib/chatbot.ts
// gemeinsam über lib/coachTools.ts genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import { beschreibeKalenderTag, holeKalenderTag } from "./garminKalender";
import { deleteGarminWorkoutById, entferneAusKalender, pushWorkoutToWatch, removeWorkoutFromWatch, type WatchPushResult } from "./garminWorkouts";
import { verlusteKurz } from "./uhr/abbildung";
import { slotLabel } from "@/db/schema";
import { findePlannedWorkoutByGarminId, getPlannedWorkoutsByDate, updateWatchPushResult } from "./repo";

export const WATCH_PUSH_TOOL: Anthropic.Tool = {
  name: "push_workout_to_watch",
  // Die Beschreibung ist SUCHTEXT: mit defer_loading (lib/modelRouting.ts)
  // wird dieses Werkzeug nur geladen, wenn die Suche es findet. Deshalb stehen
  // hier die Woerter, die in so einer Bitte wirklich vorkommen — loeschen,
  // Kalender, doppelt, aufraeumen. Ohne sie sucht das Modell an der Aufgabe
  // vorbei, und der Athlet bekommt wieder nur Rueckfragen.
  description:
    "Trainings auf der Uhr und im Garmin-Kalender: pushen, entfernen, loeschen, doppelte oder ueberzaehlige Eintraege eines Tages aufraeumen.",
  input_schema: {
    type: "object",
    properties: {
      date: { type: "string", description: "YYYY-MM-DD. Bei push/remove der Plantag, bei cleanup_date der aufzuraeumende Tag." },
      action: {
        type: "string",
        enum: ["push", "remove", "cleanup_date", "remove_by_id"],
        description:
          "push = auf die Uhr legen. remove = die Planeinheit von der Uhr nehmen. cleanup_date = an EINEM Tag alles wegnehmen, was zu keinem Plan gehoert (der Fall 'da stehen vier Trainings'); die Planeinheit bleibt. remove_by_id = ein einzelnes Workout ueber seine id endgueltig loeschen. Bei cleanup_date OHNE confirm bekommst du nur die Liste, mit confirm=true wird geraeumt.",
      },
      confirm: {
        type: "boolean",
        description:
          "Nur cleanup_date. true = jetzt aufraeumen; nimm das direkt, wenn der Athlet schon zugestimmt hat ('loesch die falschen', 'loesch alle', 'raeum auf') — dann NICHT nochmal fragen. Ohne confirm siehst du nur, was da liegt, und fragst ihn.",
      },
      garminWorkoutId: { type: "string", description: "Nur bei remove_by_id: die id aus der garmin_plan-Liste." },
      // FEHLTE BIS ZUM 21.09.2026 — der Handler las `slot` laengst, das Schema
      // kannte es nicht, und unter additionalProperties:false konnte das
      // Modell es nie mitgeben. An einem Doppeltag (8.4) traf jeder Aufruf die
      // erste Einheit; die Antwort riet "sag slot mit", was unmoeglich war.
      // Belegt an einem echten Konto: an fuenf Doppeltagen in Folge lag die
      // Morgeneinheit auf der Uhr, die Abend-Krafteinheit war nie versucht.
      slot: {
        type: "string",
        enum: ["am", "pm"],
        description:
          "Nur bei push/remove und nur, wenn an dem Tag ZWEI Einheiten stehen: welche gemeint ist. Ohne slot werden an einem Doppeltag BEIDE gepusht bzw. entfernt.",
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

export type WatchPushToolInput = {
  date?: string;
  action?: "push" | "remove" | "cleanup_date" | "remove_by_id";
  slot?: "am" | "pm";
  confirm?: boolean;
  garminWorkoutId?: string;
};

export async function executeWatchPushTool(userId: string, input: WatchPushToolInput): Promise<string> {
  // ── EINEN TAG AUFRAEUMEN ─────────────────────────────────────────────────
  //
  // Der Regelfall, den der Athlet tatsaechlich hat: "diesen Freitag stehen
  // vier Trainings drin, loesch die falschen drei". Er soll dafuer keine ids
  // abtippen muessen — welche Eintraege Altlasten sind, ist BERECHENBAR:
  // alles, dessen workoutId in keiner planned_workouts-Zeile steht.
  //
  // Die Regel rechnet, die KI formuliert nur. Genau deshalb entscheidet hier
  // Code, was eine Leiche ist, statt das Modell raten zu lassen.
  if (input.action === "cleanup_date") {
    const datum = input.date?.trim();
    if (!datum) return "Für welchen Tag? Ohne Datum räume ich nichts auf.";

    const liste = await holeKalenderTag(userId, datum).catch((err) => {
      console.error(`cleanup_date: Kalender für ${datum} nicht abrufbar:`, err);
      return null;
    });
    if (liste == null) return `Garmins Kalender für ${datum} ist gerade nicht abrufbar — nichts gelöscht.`;

    // scheduleId noetig, nicht workoutId: entfernt wird der TERMIN, nicht das
    // Workout (siehe entferneAusKalender). Ohne Termin-ID ist der Eintrag
    // nicht anfassbar — dann bleibt er lieber stehen.
    const altlasten = liste.filter((e) => e.herkunft === "altlast" && e.scheduleId);

    // VORSCHAU-MODUS — und der ist keine Bequemlichkeit, sondern noetig.
    //
    // Die Werkzeug-Schleife erlaubt genau EINE Runde pro Nachricht
    // (MAX_TOOL_ITERATIONS, aus Kostengruenden). Eine Kette "erst listen, dann
    // loeschen" passt damit nicht in einen Zug — genau daran ist der gemeldete
    // Wortwechsel gescheitert: der Coach hat gelistet, und danach konnte er
    // nichts mehr tun als reden. Ein Werkzeug, das BEIDE Schritte tragen kann,
    // loest das: ohne confirm zeigt es, mit confirm raeumt es.
    if (!input.confirm) {
      const vorschau = beschreibeKalenderTag(datum, liste);
      return altlasten.length === 0
        ? `${vorschau}\n\nNichts Überflüssiges — es gibt nichts aufzuräumen.`
        : `${vorschau}\n\nNoch nichts geändert. Frag ihn, ob die ${altlasten.length} ${altlasten.length === 1 ? "Altlast" : "Altlasten"} weg sollen, und ruf dann cleanup_date mit confirm=true erneut auf. Hat er es schon gesagt, mach das direkt.`;
    }

    if (altlasten.length === 0) {
      const eigene = liste.filter((e) => e.herkunft === "unser").length;
      return liste.length === 0
        ? `Am ${datum} steht auf der Uhr nichts — nichts aufzuräumen.`
        : `Am ${datum} steht nichts Überflüssiges: ${eigene === 1 ? "der eine Eintrag gehört" : `alle ${liste.length} Einträge gehören`} zum Plan oder sind Aufzeichnungen. Nichts gelöscht.`;
    }

    const entfernt: string[] = [];
    const fehler: string[] = [];
    // SEQUENZIELL, nicht Promise.all: jeder Aufruf baut eine Garmin-Sitzung
    // auf, und parallele Requests sind genau das Muster, auf das die
    // Anti-Bot-Erkennung anspringt — in diesem Projekt schon einmal nach zwei
    // Versuchen.
    for (const e of altlasten) {
      const result = await entferneAusKalender(userId, e.scheduleId!);
      if (result.ok) {
        entfernt.push(e.titel);
        continue;
      }
      fehler.push(`"${e.titel}": ${result.error}`);
      // Beim ersten Fehler abbrechen: laeuft die Sitzung nicht mehr oder
      // greift das Rate-Limit, scheitern die folgenden genauso.
      break;
    }

    const behalten = liste.filter((e) => e.herkunft !== "altlast");
    const uebersprungen = altlasten.length - entfernt.length - fehler.length;
    const teile = [
      entfernt.length > 0
        ? `${entfernt.length} ${entfernt.length === 1 ? "Altlast" : "Altlasten"} am ${datum} von der Uhr genommen (${entfernt.join(", ")}). Die Vorlagen bleiben in der Trainingsbibliothek, nur der Termin ist weg.`
        : null,
      behalten.length > 0 ? `Stehen geblieben: ${behalten.map((e) => `"${e.titel}"`).join(", ")}.` : null,
      fehler.length > 0
        ? `Nicht entfernt — ${fehler.join("; ")}.${uebersprungen > 0 ? ` ${uebersprungen} weitere wurden deshalb gar nicht erst versucht.` : ""}`
        : null,
    ].filter(Boolean);
    return teile.join(" ");
  }

  // ── ALTLASTEN UND DOPPEL DIREKT IN GARMIN LOESCHEN ───────────────────────
  //
  // Die Luecke, die bis hierher bestand: der Coach konnte nur Uhr-Eintraege
  // entfernen, deren garminWorkoutId in planned_workouts steht. Ein Workout,
  // dessen ID wir NICHT (mehr) kennen, war unerreichbar — genau die Doppel aus
  // der Zeit vor dem Idempotenz-Fix, bei denen die alte ID beim Ueberschreiben
  // verlorenging. Der Athlet musste sie von Hand in Garmin Connect loeschen.
  //
  // Sehen konnte der Coach sie laengst (get_live_garmin_data, Kategorie
  // garmin_plan, liefert Name UND id) — nur nichts damit anfangen.
  //
  // Bewusst OHNE automatische Doppel-Erkennung: aus der Liste laesst sich
  // nicht zuverlaessig unterscheiden, ob ein Workout ein verwaistes Doppel von
  // uns ist oder etwas, das der Athlet selbst in Garmin angelegt hat. Deshalb
  // nur der gezielte Weg — er nennt die id, der Coach loescht sie.
  if (input.action === "remove_by_id") {
    const id = input.garminWorkoutId?.trim();
    if (!id) return "Ohne id kann ich nichts löschen. Zeig ihm zuerst die Liste (get_live_garmin_data, category garmin_plan).";

    // Gehoert die id zu einer Zeile aus unserem Plan, muss die Zeile mit
    // aufgeraeumt werden — sonst zeigt /plan weiter "auf der Uhr" fuer etwas,
    // das dort nicht mehr liegt.
    const eigene = await findePlannedWorkoutByGarminId(userId, id);
    const result = await deleteGarminWorkoutById(userId, id, eigene?.garminScheduleId ?? null);
    if (!result.ok) return `Löschen in Garmin fehlgeschlagen: ${result.error}`;

    if (eigene) {
      await updateWatchPushResult(eigene.id, {
        watchStatus: "none",
        garminWorkoutId: null,
        garminScheduleId: null,
        watchPushError: null,
      });
      return `Workout ${id} in Garmin gelöscht. Es gehörte zu "${eigene.title}" (${eigene.date}) — die Einheit steht weiter im Plan, aber nicht mehr auf der Uhr.`;
    }
    return `Workout ${id} in Garmin gelöscht. Es stammte nicht aus dem Trainingsplan (Altlast oder selbst angelegt).`;
  }

  const date = input.date?.trim();
  if (!date) return "Kein Datum angegeben — nichts unternommen.";

  // Mit Slot genau die gemeinte Einheit, ohne Slot ALLE Einheiten des Tages
  // (8.4): "push mir den Mittwoch auf die Uhr" meint an einem Doppeltag beide.
  //
  // Bis zum 21.09.2026 nahm der Handler ohne Slot die ERSTE und bat um einen
  // Slot, den das Schema gar nicht anbot. Die zweite Einheit eines Doppeltags
  // war damit aus dem Gespraech heraus unerreichbar — weder pushbar noch
  // entfernbar.
  const alle = await getPlannedWorkoutsByDate(userId, date);
  if (alle.length === 0) return `Für ${date} gibt es keine geplante Einheit im aktuellen Trainingsplan.`;
  const gemeint = input.slot ? alle.filter((w) => w.slot === input.slot) : alle;
  if (gemeint.length === 0) {
    return `Für ${date} gibt es keine ${slotLabel(input.slot)}-Einheit — dort steht: ${alle
      .map((w) => `"${w.title}" (${slotLabel(w.slot) || "ganztags"})`)
      .join(", ")}.`;
  }
  // Bei einem Doppeltag traegt jede Antwortzeile den Tagesabschnitt, damit
  // der Coach die beiden auseinanderhalten kann.
  const wer = (w: (typeof alle)[number]) => `"${w.title}" (${date}${alle.length > 1 ? `, ${slotLabel(w.slot) || "ganztags"}` : ""})`;

  if (input.action === "remove") {
    const antworten: string[] = [];
    for (const workout of gemeint) {
      const result = await removeWorkoutFromWatch(userId, {
        id: workout.id,
        garminWorkoutId: workout.garminWorkoutId,
        garminScheduleId: workout.garminScheduleId,
      });
      antworten.push(result.ok ? `${wer(workout)} wurde von der Uhr entfernt.` : `${wer(workout)}: Entfernen von der Uhr fehlgeschlagen: ${result.error}`);
      // Laeuft die Sitzung nicht mehr oder greift das Rate-Limit, scheitert
      // die zweite genauso — und jeder weitere Versuch reizt Garmins Sperre.
      if (!result.ok && result.rateLimited) break;
    }
    return antworten.join(" ");
  }

  const antworten: string[] = [];
  for (const workout of gemeint) {
    // Die Schrittfolge muss NICHT vorliegen — sie wird beim Push aus dem
    // detail-Text erzeugt, falls sie fehlt (lib/watchStepGen.ts). Geprüft wird
    // nur noch, ob die Einheit überhaupt aufs Handgelenk gehört.
    if (!workout.watchEligible && workout.sessionTyp === "wettkampf") {
      antworten.push(`${wer(workout)}: Für diesen Renntag ist nichts für die Uhr vorgesehen. Will er es anders: manage_races, action renntag.`);
      continue;
    }
    if (!workout.watchEligible) {
      antworten.push(
        `${wer(workout)} gehört nicht auf die Uhr — es ist ein Ruhetag oder ein fest verankerter externer Termin. Soll es doch dorthin, setz den Tag per edit_planned_workouts mit watchEligible und passendem watchSport neu (jede Trainingsart ist möglich, z.B. 'strength' für Kraft/Core, 'cardio', 'hiit', 'yoga', 'rowing').`,
      );
      continue;
    }
    const result = await pushWorkoutToWatch(userId, {
      id: workout.id,
      title: workout.title,
      detail: workout.detail,
      date: workout.date,
      watchEligible: workout.watchEligible,
      watchPlan: workout.watchPlan,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
      startTime: workout.startTime,
      durationMin: workout.durationMin,
      arbeitMin: workout.arbeitMin,
      sessionTyp: workout.sessionTyp,
    });
    if (!result.ok) {
      antworten.push(`${wer(workout)}: Push auf die Uhr fehlgeschlagen: ${result.error}`);
      if (result.rateLimited) break;
      continue;
    }
    antworten.push(`${wer(workout)} ${sendeText(result)}`);
  }
  return antworten.join(" ");
}

/** Was nach dem Senden gilt, als Satz mit der Einheit davor. Auch lib/renntagAblauf.ts sagt es so. */
export function sendeText(result: Extract<WatchPushResult, { ok: true }>): string {
  // Was dabei verloren ging, sagt der Coach dem Athleten — nie still
  // (lib/uhr/abbildung.ts): die Startzeit, ein entfallenes Zielband, eine
  // unvollstaendige Struktur.
  const verluste = verlusteKurz(result.verluste ?? []);
  // Bestaetigt wird nur, was zurueckgelesen ist (R-135).
  const stand = result.abweichung
    ? `ist bei Garmin, aber mit anderen Werten als im Plan: ${result.abweichung.join("; ")}. Bestätige es so nicht. Nenn ihm den Unterschied und biet an, die Einheit neu zu senden.`
    : result.geprueft
      ? "liegt auf der Uhr. Zurückgelesen: Schritte, Dauer und Zielwerte stimmen."
      : "wurde an Garmin gesendet. Zurücklesen war nicht möglich, also sag «gesendet» und nicht «liegt auf der Uhr».";
  const alte = result.alteEntfernt
    ? ` ${result.alteEntfernt === 1 ? "Eine alte Fassung davon lag" : `${result.alteEntfernt} alte Fassungen davon lagen`} noch auf dem Tag, jetzt nicht mehr.`
    : "";
  return `${stand}${alte}${verluste ? ` Hinweis: ${verluste}` : ""}`;
}
