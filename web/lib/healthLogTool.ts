// Coach-Werkzeug: Gesundheitswerte von Hand nachtragen.
//
// Die zweite Hälfte von "Trainings und Gesundheitsdaten nicht nachtragbar".
// Für Aktivitäten gab es log_training, für Schlaf/Ruhepuls/HRV bisher gar
// nichts: upsertHealthMetrics hatte ausschliesslich automatische Aufrufer
// (Apple Health, Garmin, Whoop, Oura). Sagt der Athlet "hab miserabel
// geschlafen, vielleicht fünf Stunden", war das nirgends festhaltbar —
// obwohl computeReadiness und die Überlastungs-Prüfung (lib/overload.ts)
// zwingend Schlaf und HRV brauchen und ohne sie schlicht "keine Daten"
// melden. Ironischerweise stand der Default "Manuell" seit jeher in
// db/schema.ts, gesetzt hat ihn nur nie jemand.
//
// Ein von Hand eingetragener Wert ERSETZT die Gerätequelle nicht, er ergänzt
// sie pro Feld (siehe lib/repo.ts getHealthMetrics): der getippte Schlafwert
// gilt, gemessene HRV und Ruhepuls desselben Tages bleiben erhalten.

import type Anthropic from "@anthropic-ai/sdk";
import { hatZyklusEinwilligung } from "./repo";
import { revalidatePath } from "next/cache";
import { grenzeText, istPlausibel } from "./healthLimits";
import { pruefeMorgenCheck, type MorgenCheckEingabe } from "./morgenCheck";
import { addManualHealthMetric, deleteManualHealthMetric, leseGemesseneSchlafdauer } from "./repo";
import { todayIsoZurich } from "./time";

export type HealthLogToolInput = {
  action: "add" | "delete";
  date?: string;
  sleepHours?: number;
  restingHr?: number;
  hrv?: number;
  weightKg?: number;
  stressScore?: number;
  /** Kategorial: keine | leicht | mittel | stark. Nur mit Einwilligung. */
  menstrualFlow?: string;
  /** Die vier Kurz-Items des Morgenberichts, je 1-5 (R-59). */
  morgenCheck?: MorgenCheckEingabe;
};

export const HEALTH_LOG_TOOL: Anthropic.Tool = {
  name: "log_health_metric",
  description:
    "Schlaf, Ruhepuls, HRV, Gewicht, subjektiven Stress oder die vier Morgen-Items (Muedigkeit, Muskelkater, Stress, Motivation) von Hand nachtragen.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "delete"] },
      date: { type: "string", description: "Datum YYYY-MM-DD. Ohne Angabe heute. Schlaf gehört auf den Tag des Aufwachens." },
      sleepHours: { type: "number", description: "Schlafdauer in Stunden, z.B. 6.5." },
      restingHr: { type: "integer", description: "Ruhepuls in Schlägen pro Minute." },
      hrv: { type: "integer", description: "Herzratenvariabilität in Millisekunden." },
      weightKg: { type: "number", description: "Körpergewicht in kg, z.B. 72.4. Auch beiläufig erwähnt eintragen — daran haengen Ernaehrungsbedarf und RED-S-Screening." },
      menstrualFlow: {
        type: "string",
        enum: ["keine", "leicht", "mittel", "stark"],
        description:
          "Menstruationsfluss des Tages. NUR eintragen, wenn der Athlet es von sich aus erzaehlt — niemals danach fragen. Das ist eine besondere Kategorie personenbezogener Daten; ohne erteilte Einwilligung auf /profil wird der Eintrag abgelehnt, und du sagst das dann so. Gebraucht wird er fuer EIN Ding: eine ausbleibende Periode ist das bekannteste Zeichen zu geringer Energieverfuegbarkeit (RED-S, Abschnitt 6). NICHT fuer Trainingssteuerung nach Zyklusphase — dazu steht im Referenzdokument nichts.",
      },
      morgenCheck: {
        type: "object",
        description:
          "Die vier subjektiven Kurz-Items aus dem Morgenbericht, je eine ganze Zahl von 1 bis 5. Trag sie ein, sobald der Athlet sie nennt — auch wenn er nur zwei davon beantwortet. ACHTUNG bei der Leserichtung: bei Muedigkeit und Muskelkater ist 5 der SCHLECHTE Wert, bei Motivation ist 5 der GUTE. Den Stress rechne ich selbst auf die 1-10-Skala um, du gibst ihn hier als 1-5.",
        properties: {
          muedigkeit: { type: "integer", description: "1 = ausgeruht, 5 = erschoepft." },
          muskelkater: { type: "integer", description: "1 = keiner, 5 = stark." },
          stress: { type: "integer", description: "1 = entspannt, 5 = extrem. Wird auf die 1-10-Skala des Stress-Scores abgebildet." },
          motivation: { type: "integer", description: "1 = keine Lust, 5 = brennt." },
          cmjCm: { type: "number", description: "Optional: Sprunghoehe in cm, MITTELWERT aus drei Countermovement Jumps. Nur eintragen, wenn der Athlet selbst misst." },
        },
        additionalProperties: false,
      },
      stressScore: {
        type: "integer",
        description:
          "Subjektiver Stress heute, 1-10 (1 = entspannt, 10 = extrem). Trage ihn ein, sobald der Athlet von Druck, schlechtem Schlaf durch Sorgen, Pruefungen oder einer harten Arbeitswoche erzaehlt — schaetze dabei selbst und nenne die Zahl, die du eintraegst. Er ist ein EIGENES Steuersignal neben HRV und Ruhepuls: mentaler Stress schlaegt nicht immer sofort auf die Messwerte durch, senkt aber die Vertraeglichkeit harter Einheiten.",
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

// Die Grenzen standen hier — und NUR hier, also ausgerechnet auf dem Weg mit
// der geringsten Fehlerquote (im Chat liest ein Mensch mit). Seit sie in
// lib/healthLimits.ts liegen, gelten sie auch fuer jeden Sync und beide
// Apple-Health-Ingest-Pfade. Der Unterschied hier: das Werkzeug LEHNT AB und
// fragt zurueck, statt das Feld still zu verwerfen — im Gespraech ist die
// Rueckfrage moeglich, bei einem Ingest ist sie es nicht.

export async function executeHealthLogTool(userId: string, input: HealthLogToolInput): Promise<string> {
  const date = input.date ?? todayIsoZurich();
  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
  }

  if (input.action === "delete") {
    const ok = await deleteManualHealthMetric(userId, date);
    revalidatePath("/");
    revalidatePath("/analytics");
    return ok
      ? `Selbst eingetragene Gesundheitswerte für ${date} entfernt. Gemessene Gerätewerte bleiben unberührt.`
      : `Für ${date} gibt es keinen selbst eingetragenen Wert — nichts entfernt. (Gemessene Gerätewerte kann ich nicht löschen.)`;
  }

  // Art.-9-Riegel, wie im Ingest: ohne Einwilligung wird NICHT gespeichert.
  // Und der Coach bekommt einen Satz, den er weitergeben kann — ein still
  // verschluckter Wert waere fuer den Athleten von einem Fehler nicht zu
  // unterscheiden.
  if (input.menstrualFlow && !(await hatZyklusEinwilligung(userId))) {
    return "Zyklusdaten darf ich ohne ausdrückliche Einwilligung nicht speichern. Sag ihm, dass er sie auf /profil im Abschnitt „Zyklusdaten“ erteilen kann — bis dahin trage ich nichts ein.";
  }

  // Die vier Morgen-Items (R-59). Geprueft wird VOR dem Schreiben und in
  // einem Stueck: eine Absage zu einem Item darf die anderen drei nicht
  // stillschweigend mitspeichern, sonst steht am Ende ein halber Check da,
  // den niemand angegeben hat.
  let morgenCheck = null;
  let stressAusCheck = null;
  if (input.morgenCheck) {
    const pruefung = pruefeMorgenCheck(input.morgenCheck);
    if (!pruefung.ok) return pruefung.fehler;
    if (Object.keys(pruefung.check).length > 0) morgenCheck = pruefung.check;
    stressAusCheck = pruefung.stressScore;
  }

  // ── Keine gerundete Kopie der eigenen Messung ──────────────────────────
  //
  // Der Coach liest die gemessene Schlafdauer in seinem Kontext. Die Regel im
  // System-Prompt ("erwaehnte Schlaf-/Puls-/HRV-Werte gehoeren in die Daten")
  // liess ihn den Wert daraufhin als SELBSTAUSKUNFT nachtragen — auch dann,
  // wenn der Athlet gar nichts gesagt hatte. Beobachtet an sechs Tagen in
  // Folge: gemessen 5.42 h, eingetragen 5.4 h.
  //
  // Die Folge war nicht die kleine Ungenauigkeit, sondern der Verlust der
  // ganzen Nacht: "Manuell" steht in der Prioritaetskette vorn, und bis zum
  // 16.09.2026 fielen mit dem Wert auch Phasen und Status weg (healthMerge).
  // Das ist inzwischen behoben — die Kopie bleibt trotzdem falsch: sie
  // ueberschreibt eine genaue Messung mit einer gerundeten Zahl und behauptet
  // dabei, der Athlet habe sie genannt.
  //
  // WARUM IN CODE UND NICHT IM PROMPT: der Prompt sagte schon das Richtige.
  // Eine Regel, die das Modell bei jeder Morgennachricht neu befolgen muss,
  // ist keine Zusicherung — diese hier ist eine.
  //
  // 15 Minuten Toleranz: sie deckt Rundung ("5.42" -> "5.4") und eine lockere
  // muendliche Angabe ab. Sagt der Athlet etwas wirklich Abweichendes ("ich
  // lag zwar 7 h im Bett, geschlafen habe ich vielleicht 5"), kommt es durch —
  // und soll es auch, denn dann weiss er es besser als die Uhr.
  const SCHLAF_TOLERANZ_H = 0.25;
  let schlafAbgelehnt: string | null = null;
  let sleepHours = input.sleepHours;
  if (sleepHours != null) {
    const gemessen = await leseGemesseneSchlafdauer(userId, date);
    if (gemessen != null && Math.abs(gemessen - sleepHours) <= SCHLAF_TOLERANZ_H) {
      schlafAbgelehnt =
        `Den Schlafwert habe ich NICHT eingetragen: fuer ${date} liegt bereits eine Messung von ${gemessen} h vor, ` +
        `und ${sleepHours} h ist davon nur eine gerundete Kopie. Die Messung bleibt stehen — sie ist genauer und ` +
        `bringt die Phasen mit. Sag dem Athleten die gemessene Zahl. Nur wenn er ausdruecklich widerspricht und eine ` +
        `deutlich andere Dauer nennt, trag sie erneut ein.`;
      sleepHours = undefined;
    }
  }

  const fields = {
    sleepHours,
    restingHr: input.restingHr,
    hrv: input.hrv,
    weightKg: input.weightKg,
    // Ein ausdruecklich genannter stressScore gewinnt gegen das Morgen-Item:
    // er traegt die feinere Skala (1-10 statt 1-5), und wer ihn nennt, meint
    // ihn. Beides zugleich ist ein Widerspruch, den die Antwort benennt.
    stressScore: input.stressScore ?? stressAusCheck ?? undefined,
  };
  const gesetzt = Object.entries(fields).filter(([, v]) => v != null) as [keyof typeof fields, number][];
  // Der Fluss ist KATEGORIAL und laeuft deshalb an der Zahlen-Pruefung vorbei —
  // sonst fiele er durch istPlausibel, das Grenzen fuer Zahlen kennt.
  const fluss = input.menstrualFlow?.trim() || null;
  if (gesetzt.length === 0 && !fluss && !morgenCheck) {
    // Der Schlaf war das Einzige und wurde als Kopie abgelehnt: dann ist DAS
    // die Antwort. "Ohne mindestens einen Wert" waere hier irrefuehrend — es
    // kam ja einer, er war nur schon da.
    if (schlafAbgelehnt) return schlafAbgelehnt;
    return "Ohne mindestens einen Wert (Schlaf, Ruhepuls, HRV, Gewicht, Stress, Morgen-Items oder Zyklus) gibt es nichts einzutragen.";
  }
  for (const [key, value] of gesetzt) {
    if (!istPlausibel(key, value)) {
      return `${value} für ${key} ist unplausibel (erwartet ${grenzeText(key)}). Frag nochmal nach, bevor ich das eintrage.`;
    }
  }

  await addManualHealthMetric(userId, {
    date,
    ...fields,
    ...(fluss ? { menstrualFlow: fluss } : {}),
    ...(morgenCheck ? { morgenCheck } : {}),
  });
  revalidatePath("/");
  revalidatePath("/analytics");

  const LABELS: Record<keyof typeof fields, (v: number) => string> = {
    sleepHours: (v) => `${v} h Schlaf`,
    restingHr: (v) => `Ruhepuls ${v}`,
    weightKg: (v) => `${v} kg`,
    hrv: (v) => `HRV ${v} ms`,
    stressScore: (v) => `Stress ${v}/10`,
  };
  const teile = gesetzt.map(([key, value]) => LABELS[key](value));
  if (fluss) teile.push(`Zyklus: ${fluss}`);
  if (morgenCheck) {
    const mc = [];
    if (morgenCheck.muedigkeit != null) mc.push(`Muedigkeit ${morgenCheck.muedigkeit}/5`);
    if (morgenCheck.muskelkater != null) mc.push(`Muskelkater ${morgenCheck.muskelkater}/5`);
    if (morgenCheck.motivation != null) mc.push(`Motivation ${morgenCheck.motivation}/5`);
    if (morgenCheck.cmjCm != null) mc.push(`Sprunghoehe ${morgenCheck.cmjCm} cm`);
    if (mc.length > 0) teile.push(mc.join(", "));
  }
  // Der Widerspruch wird benannt statt still aufgeloest — sonst wundert sich
  // der Athlet spaeter ueber einen Stresswert, den er so nicht gemeint hat.
  const hinweis =
    input.stressScore != null && stressAusCheck != null && input.stressScore !== stressAusCheck
      ? ` (Stress habe ich mit ${input.stressScore}/10 genommen, nicht mit ${stressAusCheck}/10 aus den Morgen-Items — sag Bescheid, wenn es andersrum stimmt.)`
      : "";
  // Der abgelehnte Schlafwert wird angehaengt, nicht verschwiegen: sonst
  // meldet das Werkzeug Erfolg, und der Coach haelt einen Wert fuer
  // eingetragen, den es nicht gibt.
  const schlafHinweis = schlafAbgelehnt ? ` ${schlafAbgelehnt}` : "";
  return `Für ${date} eingetragen: ${teile.join(", ")}. Zählt ab jetzt in Readiness und Überlastungs-Prüfung mit.${hinweis}${schlafHinweis}`;
}
