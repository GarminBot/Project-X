// Coach-Werkzeug: Trainings erfassen, ergänzen und löschen.
//
// Deckt zwei Lücken, die beide dasselbe Problem hatten — der Coach konnte
// etwas erfahren, aber nicht festhalten:
//
// 1. MANUELL ERFASSTE EINHEITEN. Bisher kamen Aktivitäten ausschliesslich aus
//    Strava/Garmin/Whoop/Oura. Ein Fussballmatch, eine Kraftsession ohne Uhr
//    oder ein Lauf mit vergessener Aufzeichnung existierten für Trainingslast,
//    Soll-Ist-Vergleich und Ernährungsbedarf schlicht nicht — obwohl der
//    Athlet sie im Chat erwähnt hatte.
//
// 2. RPE UND SUBJEKTIVES EMPFINDEN. Abschnitt 5.3 des Referenzdokuments nennt
//    Session-RPE die einzige validierte Belastungsmetrik ohne Wearable und für
//    Einsteiger die primäre Steuergrösse; 5.2 wertet einen über drei Einheiten
//    steigenden RPE-Trend als Überlastungssignal. Erfasst wurde er nie — und
//    gerechnet auch nicht, obwohl der Code das an zwei Stellen behauptete
//    (jetzt umgesetzt in lib/overload.ts, Signal "rpe"). Sagt der Athlet "war
//    brutal hart heute", gehört das an die Aktivität, nicht nur in den Verlauf.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import {
  addManualActivity,
  deleteActivity,
  getActivityByDateAndTitle,
  getPlannedWorkoutsByDate,
  korrigiereAktivitaet,
  setActivityStartedAt,
  updateActivityFeedback,
  setActivityMxMessung,
} from "./repo";
import { istGolf, istLastfrei } from "./lastfrei";
import { pruefeNeuesRpe } from "./rpeAblauf";
import { rpeNachfragen } from "./rpePruefung";
import { startedAtAusUhrzeit, todayIsoZurich } from "./time";
import { hatGrip, pruefeMxMessung, type MxEingabe } from "./mxEingabe";

export type TrainingLogToolInput = {
  action: "add" | "rate" | "update" | "delete";
  date?: string;
  title?: string;
  type?: string;
  durationMin?: number;
  /** Uhrzeit des Starts, "HH:MM" in der Ortszeit des Athleten. */
  startTime?: string;
  distanceKm?: number;
  avgHr?: number;
  rpe?: number;
  feeling?: string;
  activityId?: string;
  clearFeedback?: boolean;
  /** MX-Messwerte dieser Einheit (R-55/R-56): Griffkraft, RPE-Subscores, Baustein. */
  mx?: MxEingabe;
};

// Eine manuell erfasste Einheit wirkt auf allen vier Flächen: Dashboard,
// Analyse, Soll-Ist-Rückblick auf /plan und der tagesabhängige
// Ernährungsbedarf. Der Tool-Text verspricht genau das — vorher wurden nur
// die ersten beiden neu gebaut.
function revalidateAll() {
  revalidatePath("/");
  revalidatePath("/analytics");
  revalidatePath("/plan");
  revalidatePath("/ernaehrung");
}

export const TRAINING_LOG_TOOL: Anthropic.Tool = {
  name: "log_training",
  description:
    "Training von Hand erfassen, das kein Geraet aufgezeichnet hat (Fussballmatch, Kraft), oder ein bestehendes mit RPE und Empfinden bewerten. " +
    "'rate' braucht eine bereits aufgezeichnete Einheit. Fuer Fussball/Kraft/Yoga ohne Uhr gibt es keine — dort 'add' mit rpe und feeling in EINEM Aufruf. 'update' korrigiert falsch aufgezeichnete Messwerte (Distanz, Dauer, Puls) einer synchronisierten Einheit — der korrigierte Wert ueberlebt den naechsten Sync. 'delete' nimmt eine Einheit zurueck, die es so nicht gab: falsch eingetragen, doppelt, abgesagt.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "rate", "update", "delete"] },
      date: { type: "string", description: "YYYY-MM-DD, Default heute." },
      title: { type: "string", description: "Kurztitel, z.B. 'Fussballmatch'." },
      type: { type: "string", description: "Lauf, Rad, Schwimmen, Kraft, Fussball, Yoga, Golf, Sonstiges." },
      durationMin: {
        type: "integer",
        description:
          "Minuten. Bei 'add' weglassen, wenn der Athlet keine Dauer genannt hat — dann wird sie aus der geplanten Einheit desselben Tages uebernommen. Nennt er eine, gewinnt seine.",
      },
      startTime: {
        type: "string",
        description: "Startzeit HH:MM (Ortszeit), z.B. 19:30 — nennt der Athlet eine Uhrzeit oder einen Zeitraum, IMMER mitgeben: nur so steht die Einheit auf dem Zeitstrahl unter «Heute». Auch bei update nachtragbar.",
      },
      distanceKm: { type: "number", description: "km. Bei Kraft/Yoga weglassen." },
      avgHr: { type: "integer" },
      rpe: { type: "integer", description: "Belastungsempfinden 1-10." },
      feeling: { type: "string", description: "In seinen Worten." },
      activityId: { type: "string", description: "Bei rate/update/delete: id aus der Aktivitaetsliste." },
      mx: {
        type: "object",
        description:
          "NUR bei Motocross: Messwerte, die keine Uhr liefert (16.4.6/16.4.8). Griffkraft in kg je Hand vor der ersten Moto (pre), 30-60s danach (post) und nach zehn Minuten (plus10) — daraus rechne ich Kraftverlust und Erholung. Dazu optionale RPE-Subscores und welcher Baustein gefahren wurde. Trag ein, was er nennt; es muss nicht vollstaendig sein.",
        properties: {
          gripLinksPre: { type: "number" },
          gripLinksPost: { type: "number" },
          gripLinksPlus10: { type: "number" },
          gripRechtsPre: { type: "number" },
          gripRechtsPost: { type: "number" },
          gripRechtsPlus10: { type: "number" },
          armPumpRpe: { type: "integer", description: "Arm-Pump 0-10." },
          cardioRpe: { type: "integer", description: "Wie sehr ging die Luft aus, 0-10." },
          armRpe: { type: "integer", description: "Wie sehr waren die Arme dicht, 0-10." },
          mentalRpe: { type: "integer", description: "Wie fordernd war es im Kopf, 0-10." },
          baustein: { type: "string", description: "MX01 bis MX12 aus der Trainingsbibliothek (16.4.7)." },
        },
        additionalProperties: false,
      },
      clearFeedback: { type: "boolean", description: "Bei rate: RPE und Empfinden wieder leeren." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

// ── "10 VON 10" IST NICHT IMMER EIN RPE ──────────────────────────────────────
//
// Robin, 08.10.2026: "Es war richtig beschissen … Aber ich habe mich super
// gefühlt, ich bin 10 von 10." Gespeichert wurde RPE 10 (feeling: "… super
// gefühlt, 10/10"), und eine Woche lang rechnete die Ueberlastungs-Pruefung
// mit "RPE 6 → 6 → 10" und stufte die Schwelle der Folgewoche herunter. RPE 10
// heisst: am Limit, mehr ging nicht — "super gefühlt, 10/10" heisst das
// Gegenteil. Ein hohes RPE, das nur als Note neben Stimmungswoertern und
// ohne ein Wort fuer Anstrengung steht, wird deshalb nicht gespeichert,
// sondern nachgefragt.

// Nur GUTE Stimmung: "fühlte mich schlecht, 9/10" ist eher eine harte Einheit.
// Ohne \b hinter Umlaut und ß: dort ist in JavaScript keine Wortgrenze.
const STIMMUNG = /\b(?:super|mega|top|geil|genial|perfekt|toll|l(?:ä|ae)ssig|gut gef(?:ü|ue)hlt|gute laune)\b|\bspa(?:ss|ß)/i;
// "rpe9/10" hat zwischen e und 9 keine Wortgrenze; "schwere Beine" zaehlt.
const ANSTRENGUNG =
  /\brpe(?![a-z])|anstreng|\bstreng|\bhart|belast|intensiv|\bkaputt|\bplatt\b|\bm(?:ü|ue)de|limit|\bz(?:ä|ae)h|\bbrutal|\bheftig|\bschwer|ersch(?:ö|oe)pf|ausgepowert|am ende\b|\bfertig\b|\bgeschafft\b/i;

/**
 * Steht ein hohes RPE nur als Note neben Stimmungswoertern ("super gefühlt,
 * 10/10")? Dann ist es die Stimmung, nicht die Anstrengung. Gibt den Text
 * zurueck, in dem es so steht — oder null. Nennt IRGENDEIN Text die
 * Anstrengung ("RPE 9/10, mega Spiel" vom Athleten, das Modell schreibt ins
 * feeling nur "mega Spiel, 9/10"), ist es ein RPE.
 */
export function empfindenStattAnstrengung(rpe: number | null | undefined, texte: readonly (string | null | undefined)[]): string | null {
  if (rpe == null || rpe < 8) return null;
  if (texte.some((t) => t && ANSTRENGUNG.test(t))) return null;
  const note = new RegExp(String.raw`(?<![\d.])${rpe}\s*(?:\/|von|:)\s*10\b`, "i");
  return texte.find((t): t is string => !!t && note.test(t) && STIMMUNG.test(t)) ?? null;
}

export async function executeTrainingLogTool(userId: string, input: TrainingLogToolInput, athletenText?: string): Promise<string> {
  const date = input.date ?? todayIsoZurich();
  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
  }
  const stimmung = !input.clearFeedback ? empfindenStattAnstrengung(input.rpe, [input.feeling, athletenText]) : null;
  if (stimmung) {
    return (
      `RPE ${input.rpe} NICHT gespeichert — «${stimmung.replace(/\s+/g, " ").slice(0, 120)}» klingt nach seiner Stimmung, nicht nach der Anstrengung. ` +
      `RPE ${input.rpe} heisst: am Limit, mehr ging nicht. Frag ihn kurz, wie hart es war (1-10), und trag dann ein. ` +
      "Sein Empfinden kannst du gleich ohne rpe festhalten (rate bzw. add mit feeling)."
    );
  }

  if (input.action === "delete") {
    if (!input.activityId) return "Zum Löschen brauche ich die id der Aktivität aus dem Kontext.";
    const ok = await deleteActivity(userId, input.activityId);
    revalidateAll();
    // Bei einer synchronisierten Einheit ist das jetzt endgueltig: ein
    // Grabstein verhindert, dass der naechste Sync sie wieder anlegt (siehe
    // deletedActivities in db/schema.ts). Vorher war das Loeschen faktisch
    // wirkungslos — die Einheit war Minuten spaeter zurueck.
    return ok
      ? "Aktivität gelöscht — sie kommt auch beim nächsten Sync nicht zurück."
      : "Keine Aktivität mit dieser id gefunden — nichts gelöscht.";
  }

  // ── EINEN FALSCH AUFGEZEICHNETEN MESSWERT KORRIGIEREN ────────────────────
  //
  // "Strava sagt 12 km, es waren aber 14" oder "die Uhr hat mitten im Lauf
  // gestoppt" liess sich vorher nur durch Loeschen und Neuanlegen beantworten —
  // und dabei gingen Garmin-Detail, Zonen und Segmente verloren.
  if (input.action === "update") {
    const id = input.activityId ?? (await getActivityByDateAndTitle(userId, date, input.title))?.id;
    if (!id) {
      return `Keine aufgezeichnete Einheit für ${date}${input.title ? ` mit "${input.title}"` : ""} gefunden. Nenne die id aus der Aktivitätsliste.`;
    }
    // Plausibilitaet, bevor etwas geschrieben wird: eine vertippte Null
    // verzerrt Trainingslast und Wochensumme fuer Wochen.
    if (input.distanceKm != null && (input.distanceKm < 0 || input.distanceKm > 1000)) {
      return `${input.distanceKm} km ist nicht plausibel — nichts geändert.`;
    }
    if (input.durationMin != null && (input.durationMin < 1 || input.durationMin > 2880)) {
      return `${input.durationMin} Minuten ist nicht plausibel — nichts geändert.`;
    }
    if (input.avgHr != null && (input.avgHr < 30 || input.avgHr > 230)) {
      return `${input.avgHr} bpm ist nicht plausibel — nichts geändert.`;
    }
    // Die Startzeit nachtragen — die haeufigste Korrektur an einer von Hand
    // erfassten Einheit: beim Anlegen oft nicht genannt, und ohne sie steht
    // die Einheit nicht auf dem Zeitstrahl.
    const startedAt = input.startTime != null ? startedAtAusUhrzeit(date, input.startTime) : null;
    if (input.startTime != null && !startedAt) return `"${input.startTime}" ist keine Uhrzeit — erwartet wird HH:MM.`;
    const nurStart = startedAt != null && input.distanceKm == null && input.durationMin == null && input.avgHr == null;
    if (nurStart) {
      const ok = await setActivityStartedAt(userId, id, startedAt);
      if (!ok) return "Keine Aktivität mit dieser id gefunden — nichts geändert.";
      revalidateAll();
      return `Startzeit ${input.startTime} gesetzt — die Einheit steht jetzt auf dem Zeitstrahl.`;
    }
    const r = await korrigiereAktivitaet(userId, id, {
      distanceKm: input.distanceKm,
      durationMin: input.durationMin,
      avgHr: input.avgHr,
    });
    if (!r.ok) {
      return r.felder.length === 0
        ? "Kein Wert zum Korrigieren angegeben — nenne Distanz, Dauer, Puls oder Startzeit."
        : "Keine Aktivität mit dieser id gefunden — nichts geändert.";
    }
    if (startedAt) await setActivityStartedAt(userId, id, startedAt);
    revalidateAll();
    const label: Record<string, string> = { distanceKm: "Distanz", durationMin: "Dauer", avgHr: "Ø Puls" };
    return `Korrigiert: ${[...r.felder.map((f) => label[f] ?? f), ...(startedAt ? ["Startzeit"] : [])].join(", ")}. Der Wert bleibt so — der nächste Sync überschreibt ihn nicht mehr.`;
  }

  if (input.action === "rate") {
    if (input.rpe != null && (input.rpe < 1 || input.rpe > 10)) {
      return `RPE ${input.rpe} liegt ausserhalb der Skala 1-10.`;
    }
    // Ohne id über Datum + Titel suchen: im Gespräch nennt der Athlet "der
    // Longrun gestern", nicht eine UUID.
    const id = input.activityId ?? (await getActivityByDateAndTitle(userId, date, input.title))?.id;
    if (!id) {
      // ── DER HAEUFIGSTE FALL, NICHT DER AUSNAHMEFALL ────────────────────────
      //
      // Belegt am 11.08.2026: der Athlet gab nach dem Fussballtraining sein RPE
      // an, 'rate' fand nichts und der Coach meldete ihm zweimal "es gab einen
      // technischen Fehler beim Speichern". Es war kein Fehler — fuer den Tag
      // existierten nur die beiden Radfahrt-Zeilen. Das Fussballtraining wird
      // von keiner Uhr aufgezeichnet ("Keine Uhr" steht so im Plan), es gibt
      // also gar keine Zeile zum Bewerten.
      //
      // Seit der Coach nach JEDEM Training nach dem RPE fragt (ausdruecklicher
      // Wunsch des Athleten), trifft das jede Einheit ohne Aufzeichnung:
      // Fussball, Kraft ohne Uhr, Yoga. Die Meldung nennt deshalb den Ausweg,
      // statt nur "nicht gefunden" zu sagen.
      return (
        `Für ${date} gibt es keine aufgezeichnete Aktivität${input.title ? ` mit dem Titel "${input.title}"` : ""}. ` +
        `Das ist bei Einheiten ohne Uhr normal (Fussball, Kraft, Yoga). Leg sie mit action 'add' an und gib rpe und feeling gleich mit — ` +
        `dann ist sie erfasst UND bewertet. Bei einer aufgezeichneten Einheit nimm stattdessen die id aus der Aktivitätsliste im Kontext.`
      );
    }

    // undefined heisst "nicht anfassen", null heisst "löschen" — deshalb hier
    // NICHT `?? null` schreiben: sonst würde ein nachgereichtes Empfinden ein
    // vorhandenes RPE mitlöschen.
    // MX-Messwerte (R-55/R-56) — geprueft, bevor irgendetwas geschrieben wird.
    // Eine Absage zu einem Wert darf die uebrigen nicht still mitspeichern.
    let mxMessung = null;
    if (input.mx) {
      const pruefung = pruefeMxMessung(input.mx);
      if (!pruefung.ok) return pruefung.fehler;
      mxMessung = pruefung.messung;
    }

    // Woher die Zahl stammt (R-146) und ob sie zum Puls passt (R-130). Ohne Nachricht des Athleten
    // kommt der Aufruf aus einer KI-App (lib/mcp/werkzeuge.ts).
    const rpe = !input.clearFeedback && input.rpe != null ? await pruefeNeuesRpe(userId, id, input.rpe, athletenText === undefined ? "app" : "chat") : null;
    const patch = input.clearFeedback ? { rpe: null, feeling: null } : { rpe: input.rpe, rpeSource: rpe?.quelle ?? null, feeling: input.feeling };
    if (!input.clearFeedback && input.rpe == null && input.feeling == null && !mxMessung) {
      return "Ohne RPE, Empfinden oder MX-Messwerte gibt es nichts festzuhalten.";
    }
    const ok =
      input.clearFeedback || input.rpe != null || input.feeling != null
        ? await updateActivityFeedback(userId, id, patch)
        : true;
    if (!ok) return "Keine Aktivität mit dieser id gefunden — nichts geändert.";
    if (mxMessung) {
      const okMx = await setActivityMxMessung(userId, id, mxMessung);
      if (!okMx) return "Keine Aktivität mit dieser id gefunden — nichts geändert.";
    }
    revalidateAll();
    if (input.clearFeedback) return "Belastungsempfinden wieder entfernt.";
    const teile = [];
    if (input.rpe != null) teile.push(`RPE ${input.rpe}/10`);
    if (hatGrip(mxMessung)) teile.push("Griffkraft");
    if (mxMessung?.baustein) teile.push(`Baustein ${mxMessung.baustein}`);
    const fertig = teile.length > 0 ? `Festgehalten: ${teile.join(", ")}.` : "Belastungsempfinden festgehalten.";
    return rpe?.unpassend && rpe.quelle === "chat" ? `${fertig} ${rpeNachfragen(rpe.unpassend)}` : fertig;
  }

  // add
  if (!input.title) return "Zum Erfassen brauche ich mindestens einen Titel.";

  // ── WAS IM PLAN STEHT, MUSS NIEMAND ZWEIMAL SAGEN ────────────────────────
  //
  // DER GEMELDETE FEHLER (08.09.2026): der Athlet nannte seine 90 Minuten,
  // der Coach versuchte dreimal zu erfassen und antwortete jedes Mal "mir hat
  // die Dauer in Minuten gefehlt" — bis der Athlet schrieb "Ja habe ich
  // vorhin schon geschrieveb". Dabei stand die Einheit mit 90 Minuten und
  // Startzeit 19:30 im Plan desselben Tages.
  //
  // Ist die Dauer nicht genannt, wird sie hier aus dem Plan uebernommen statt
  // erfragt — und die Herkunft steht in der Antwort, damit der Coach eine
  // falsche Uebernahme korrigieren kann. Eine GENANNTE Dauer gewinnt immer:
  // sagt der Athlet "ich war nur 40 Minuten dort", zaehlen die 40, nicht die
  // 90 aus dem Plan.
  let ausPlan: string | null = null;
  let dauer = input.durationMin;
  let startzeit = input.startTime;
  if (!dauer || dauer <= 0) {
    const geplant = (await getPlannedWorkoutsByDate(userId, date)).filter(
      (p) => (p.durationMin ?? 0) > 0 && p.sessionTyp !== "ruhe",
    );
    // Nur bei GENAU EINER Einheit: bei einem Doppeltag waere die Zuordnung
    // geraten, und eine falsche Dauer verfaelscht die Trainingslast.
    if (geplant.length === 1) {
      dauer = geplant[0].durationMin ?? undefined;
      if (!startzeit && geplant[0].startTime) startzeit = geplant[0].startTime;
      ausPlan = `${dauer} Min aus dem Plan ("${geplant[0].title}") übernommen`;
    }
  }
  if (!dauer || dauer <= 0) {
    return "Zum Erfassen brauche ich die Dauer in Minuten — ohne sie kann ich die Belastung nicht berechnen.";
  }
  // Ganze Minuten, wie gespeichert (activities.duration_min ist eine Ganzzahl) — die Rueckmeldung nennt dieselbe Zahl.
  dauer = Math.round(dauer);
  if (dauer < 1 || dauer > 2880) return `${dauer} Minuten ist nicht plausibel — nichts erfasst.`;
  if (input.rpe != null && (input.rpe < 1 || input.rpe > 10)) {
    return `RPE ${input.rpe} liegt ausserhalb der Skala 1-10.`;
  }

  const existing = await getActivityByDateAndTitle(userId, date, input.title);
  if (existing) return `"${input.title}" ist für ${date} bereits erfasst (id ${existing.id}).`;
  const startedAt = startzeit != null ? startedAtAusUhrzeit(date, startzeit) : null;
  if (startzeit != null && !startedAt) return `"${startzeit}" ist keine Uhrzeit — erwartet wird HH:MM.`;

  const type = input.type ?? "Sonstiges";
  await addManualActivity(userId, {
    date,
    title: input.title,
    type,
    durationMin: dauer,
    distanceKm: input.distanceKm ?? 0,
    avgHr: input.avgHr ?? null,
    rpe: input.rpe ?? null,
    rpeSource: input.rpe == null ? null : athletenText === undefined ? "app" : "chat",
    feeling: input.feeling ?? null,
    startedAt,
  });
  revalidateAll();
  return (
    `"${input.title}" am ${date} erfasst (${dauer} Min` +
    `${startzeit ? `, ab ${startzeit}` : ""}${input.distanceKm ? `, ${input.distanceKm} km` : ""}${input.rpe != null ? `, RPE ${input.rpe}/10` : ""}). ` +
    (istGolf({ type, title: input.title })
      ? "Steht in der Liste und zählt im Ernährungsbedarf mit, sonst wie ein Spaziergang: weder zur Trainingslast noch zum Wochenumfang. Am Plan ändert sich dadurch nichts."
      : istLastfrei(type, input.title)
        ? "Zählt ab jetzt im Ernährungsbedarf mit, aber nicht zur Trainingslast."
        : "Zählt ab jetzt in Trainingslast und Ernährungsbedarf mit.") +
    (ausPlan ? ` ${ausPlan} — sag Bescheid, wenn es anders war.` : "") +
    (startedAt ? "" : " Ohne Startzeit steht sie nicht auf dem Zeitstrahl — nenne sie mit startTime, wenn der Athlet eine Uhrzeit sagt.")
  );
}
