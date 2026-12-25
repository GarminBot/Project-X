// Garmins Kalender fuer einen bestimmten TAG — mit den IDs, die zum Loeschen
// noetig sind, und mit der Zuordnung "gehoert zu unserem Plan" vs. "Altlast".
//
// WARUM ES DIESE DATEI BRAUCHT (der gemeldete Fehlschlag):
// Der Athlet schrieb "Diesen Freitag stehen 4 Trainings in meinem Garmin
// Kalender. Loesche die falschen drei." Der Coach konnte es nicht — nicht aus
// Unwillen, sondern weil die einzige Kalender-Quelle, die er hatte
// (Kategorie garmin_plan -> /workout-service/workouts), die Workout-
// BIBLIOTHEK ist: eine Liste von Vorlagen OHNE Datum. Aus ihr laesst sich
// prinzipiell nicht ablesen, was am Freitag liegt. Er hat dreimal
// zurueckgefragt und am Ende ehrlich gesagt, dass er es nicht sehen kann.
//
// Garmins Kalender liefert alles Noetige und hat es immer getan — belegt im
// SDK-Schema (node_modules/garmin-connect-sdk/dist/index.d.ts,
// calendarItemSchema): date, title, itemType, workoutId, workoutScheduleId.
//
// Bewusst ueber den ROH-Pfad statt ueber sdk.calendar.getWeek(): dessen
// Zod-Schema validiert clientseitig und hat in diesem Projekt schon einmal
// dazu gefuehrt, dass Schlaf und HRV an ALLEN Tagen scheiterten, weil Garmin
// fuer einzelne Felder null statt undefined liefert. Beim Aufraeumen waere ein
// Validierungsfehler besonders bitter: dann sieht der Athlet wieder nichts.
//
// Beim offiziellen Weg kommt derselbe Tag aus der Training API
// (lib/garminTraining.ts leseUhrTag), in derselben Form.
import { falte } from "./falte";
import { garminRawGetAny } from "./garminConnect";
import { leseUhrTag } from "./garminTraining";
import { istOffiziell } from "./garminWeg";
import { getConnectionOhneToken, getPlannedWorkouts } from "./repo";
import { markerRef, WORKOUT_MARKER } from "./uhr/garminGemeinsam";

export type KalenderEintrag = {
  datum: string;
  titel: string;
  /** Das Workout selbst — was workouts.delete() braucht. */
  workoutId: string | null;
  /** Der Termin, an dem es haengt — was workouts.unschedule() braucht. */
  scheduleId: string | null;
  sportart: string | null;
  /**
   * Steht diese workoutId in unseren planned_workouts?
   *   "unser"   – wir haben es gepusht und fuehren es noch: NICHT loeschen.
   *   "altlast" – ein Workout, das niemand mehr fuehrt: Loeschkandidat.
   *   "fremd"   – kein Workout-Eintrag (Aktivitaet, Garmin-Trainingsplan):
   *               anfassen wir gar nicht.
   */
  herkunft: "unser" | "altlast" | "fremd";
};

const istObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Garmin liefert IDs mal als Zahl, mal als Zeichenkette (SDK: numberOrString). */
function kennung(quelle: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return String(v);
    if (typeof v === "string" && v.trim() && v.trim() !== "0") return v.trim();
  }
  return null;
}

/**
 * Titel vergleichbar machen: Garmin kuerzt auf 80 Zeichen (buildCreateWorkoutInput). Gefaltet, weil auf
 * der Uhr noch "Huefte" stehen kann, wenn der Plan schon "Hüfte" sagt (lib/umlaute.ts).
 */
function normTitel(titel: string): string {
  return falte(titel.trim().slice(0, 80));
}

function textFeld(quelle: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

/** Aus der Antwort die Liste der Kalender-Eintraege ziehen, egal wie sie verpackt ist. */
function eintraege(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter(istObj);
  if (!istObj(payload)) return [];
  for (const key of ["calendarItems", "items"]) {
    const wert = payload[key];
    if (Array.isArray(wert)) return wert.filter(istObj);
  }
  return [];
}

/**
 * Alle Kalender-Eintraege eines Tages, mit Herkunft.
 *
 * EIN Request: getWeek deckt den Tag ab (der Monats-Endpunkt wuerde 30x so
 * viel liefern, und Garmins Schnittstelle ist inoffiziell — jede vermeidbare
 * Anfrage ist eine, die die Anti-Bot-Erkennung nicht sieht).
 */
export async function holeKalenderTag(userId: string, datum: string): Promise<KalenderEintrag[]> {
  const tag = new Date(`${datum}T12:00:00.000Z`);
  if (Number.isNaN(tag.getTime())) return [];
  // Monat NULLBASIERT (Januar = 0) — dieselbe Falle wie im Wochenblock.
  const pfad = `/calendar-service/year/${tag.getUTCFullYear()}/month/${tag.getUTCMonth()}/day/${tag.getUTCDate()}/start/1`;
  const payload = istOffiziell(await getConnectionOhneToken(userId, "garmin")) ? await leseUhrTag(userId, datum) : await garminRawGetAny(userId, pfad);

  // Unsere eigenen IDs EINMAL laden statt pro Eintrag — und ueber ALLE Tage,
  // nicht nur den gefragten: ein Workout, das wir fuer Montag fuehren, aber
  // das versehentlich auch am Freitag im Kalender steht, ist kein Loesch-
  // kandidat. Es zu loeschen wuerde den Montag mit abraeumen.
  const geplant = await getPlannedWorkouts(userId);
  const unsere = new Set(geplant.map((w) => w.garminWorkoutId).filter((id): id is string => Boolean(id)));

  // LAEUFT GERADE EIN PUSH FUER DIESEN TAG? Dann Finger weg.
  //
  // Der Push legt das Workout bei Garmin an und schreibt die ID erst danach in
  // die Zeile. In diesem Fenster steht der Eintrag bereits im Kalender, aber
  // in keiner Zeile — nach der ID-Regel waere er eine Altlast, und ein
  // Aufraeumen wuerde genau das Training loeschen, das gerade entsteht.
  // Schlimmer noch: die Zeile bekaeme danach "pushed" mit einer toten ID und
  // waere dauerhaft weder auf der Uhr noch erneut pushbar.
  const pushLaeuft = geplant.some(
    (w) => w.date === datum && w.watchPushClaimedAt != null &&
      Date.now() - new Date(w.watchPushClaimedAt).getTime() < 10 * 60 * 1000,
  );
  // Zweiter Weg fuer den Altbestand: Workouts, deren ID wir verloren haben,
  // tragen weiterhin den Titel, unter dem wir sie angelegt haben. Garmin
  // kuerzt auf 80 Zeichen (buildCreateWorkoutInput) — deshalb wird beim
  // Vergleich auch auf 80 gekuerzt, sonst faende ein langer Titel nie sein
  // Gegenstueck.
  const unsereTitel = new Set(geplant.map((w) => normTitel(w.title)));
  const zeilenIds = new Set(geplant.map((w) => w.id));

  const gefunden: KalenderEintrag[] = [];
  for (const e of eintraege(payload)) {
    const eintragsDatum = textFeld(e, ["date", "calendarDate", "scheduledDate"])?.slice(0, 10) ?? null;
    if (eintragsDatum !== datum) continue;

    const art = textFeld(e, ["itemType"]);
    const titel = textFeld(e, ["title", "workoutName", "trainingPlanName"]) ?? "Ohne Titel";
    // Nur ein geplantes Workout ist ueberhaupt anfassbar. Bei itemType
    // "activity" waere `id` die Aktivitaets-ID einer bereits ABSOLVIERTEN
    // Einheit; ein Loeschversuch darauf ginge an die Aufzeichnung, nicht an
    // den Plan. Bei einem Garmin-eigenen Trainingsplan wuerde das Loeschen
    // eines Termins den Plan zerreissen.
    if (art !== "workout") {
      gefunden.push({ datum: eintragsDatum, titel, workoutId: null, scheduleId: null, sportart: textFeld(e, ["sportTypeKey", "activityTypeKey"]), herkunft: "fremd" });
      continue;
    }

    const workoutId = kennung(e, ["workoutId"]) ?? (istObj(e.workout) ? kennung(e.workout, ["workoutId"]) : null);
    // Der Marker aus buildCreateWorkoutInput. Traegt ihn ein Eintrag, stammt
    // er sicher von uns — auch wenn seine ID bei uns verlorengegangen ist.
    // Das ist der Fall, in dem der ID-Abgleich allein zu vorsichtig waere.
    const beschreibung = istObj(e.workout) ? textFeld(e.workout, ["description"]) : textFeld(e, ["description"]);
    const vonUnsErzeugt = beschreibung?.includes(WORKOUT_MARKER) ?? false;
    // Rueckbezug auf die Planzeile: zeigt er auf eine EXISTIERENDE Zeile,
    // gehoert das Workout dorthin — auch wenn die Zeile seine ID nicht kennt
    // (Function-Kill zwischen create und dem Zurueckschreiben). Ohne diese
    // Pruefung waere ausgerechnet das gerade entstandene Training ein
    // Loeschkandidat.
    const ref = markerRef(beschreibung);
    const gehoertZuZeile = ref != null && zeilenIds.has(ref);

    gefunden.push({
      datum: eintragsDatum,
      titel,
      workoutId,
      // NUR workoutScheduleId, kein Rueckfall auf `id`.
      //
      // `id` ist die Kennung des Kalender-EINTRAGS und muss nicht dieselbe
      // Groesse sein wie die Termin-ID. Ein unschedule auf die falsche Zahl
      // nimmt einen fremden Termin aus dem Kalender — der teuerste denkbare
      // Irrtum an dieser Stelle. Fehlt das Feld, bleibt der Eintrag sichtbar,
      // aber unantastbar; das ist der sichere Ausgang.
      scheduleId: kennung(e, ["workoutScheduleId"]),
      sportart: textFeld(e, ["sportTypeKey", "activityTypeKey"]),
      herkunft: !workoutId
        ? // Ohne ID laesst sich nichts loeschen — dann lieber "fremd"
          // (nicht anfassen) als eine Loeschung auf Verdacht.
          "fremd"
        : gehoertZuZeile || unsere.has(workoutId)
          ? "unser"
          : pushLaeuft
            ? // Solange ein Push fuer diesen Tag laeuft, gilt alles Fremde als
              // unantastbar — es kann das gerade entstehende Training sein.
              "fremd"
            : // Fremde ID: nur dann eine Altlast, wenn es POSITIV unseres ist.
            //
            // Zwei Wege, und beide muessen belegen statt vermuten. Der Marker
            // ist ein Beweis. Der Titel ist keiner — aber unsere Titel sind
            // ganze Saetze aus der Planung ("Longrun Zone 1-2 (reduziert)"),
            // und dass ein Athlet exakt denselben Wortlaut tippt, ist
            // unwahrscheinlich genug fuer einen VORSCHLAG (geloescht wird
            // ohnehin erst nach seinem Ja).
            //
            // Was hier bewusst NICHT steht: "keine Beschreibung also unseres".
            // Ein selbst angelegtes Workout hat meist auch keine — die Regel
            // wuerde genau die Eintraege treffen, die wir schuetzen wollen.
            vonUnsErzeugt || unsereTitel.has(normTitel(titel))
            ? "altlast"
            : "fremd",
    });
  }
  // MEHRFACH-TERMINE EINES WORKOUTS.
  //
  // Die Herkunft entsteht pro Eintrag ueber die workoutId — steht dasselbe
  // Workout mehrmals am selben Tag im Kalender, waeren nach dieser Regel ALLE
  // "unser" und keiner ein Doppel. Genau der Fall, den der Athlet sieht.
  // Deshalb bleibt je workoutId genau EIN Eintrag "unser" (bevorzugt der,
  // dessen Termin-ID wir fuehren), die weiteren sind Doppel.
  const gefuehrteTermine = new Set(
    geplant.map((w) => w.garminScheduleId).filter((id): id is string => Boolean(id)),
  );
  const proWorkout = new Map<string, KalenderEintrag[]>();
  for (const e of gefunden) {
    if (e.herkunft !== "unser" || !e.workoutId) continue;
    proWorkout.set(e.workoutId, [...(proWorkout.get(e.workoutId) ?? []), e]);
  }
  for (const gruppe of proWorkout.values()) {
    if (gruppe.length < 2) continue;
    const behalten =
      gruppe.find((e) => e.scheduleId && gefuehrteTermine.has(e.scheduleId)) ?? gruppe[0];
    for (const e of gruppe) if (e !== behalten) e.herkunft = "altlast";
  }

  return gefunden;
}

/** Fuer die Anzeige im Chat: eine Zeile je Eintrag, mit Herkunft im Klartext. */
export function beschreibeKalenderTag(datum: string, liste: KalenderEintrag[]): string {
  if (liste.length === 0) return `Am ${datum} steht auf deiner Uhr nichts.`;
  const zeilen = liste.map((e) => {
    const marke =
      e.herkunft === "unser" ? "gehört zu deinem Plan" : e.herkunft === "altlast" ? "ALTLAST, gehört zu keinem Plan" : "kein Plan-Eintrag (Aktivität oder Garmin-Plan)";
    return `- "${e.titel}"${e.sportart ? ` (${e.sportart})` : ""} — ${marke}${e.workoutId ? ` [id ${e.workoutId}]` : ""}`;
  });
  const altlasten = liste.filter((e) => e.herkunft === "altlast").length;
  const hinweis =
    altlasten > 0
      ? `\n${altlasten} davon ${altlasten === 1 ? "ist eine Altlast" : "sind Altlasten"} — mit push_workout_to_watch, action "cleanup_date", date "${datum}" auf einmal löschbar.`
      : "";
  return `Auf deiner Uhr am ${datum}:\n${zeilen.join("\n")}${hinweis}`;
}
