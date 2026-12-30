// Trainings auf die Uhr ueber Garmins offizielle Training API: anlegen, auf
// einen Tag legen, wieder wegnehmen, nachsehen was an einem Tag liegt.
//
// Die Nutzlast baut lib/uhr/garminTraining.ts, den Ablauf fuehrt
// lib/garminWorkouts.ts. Hier steht nur das Netz — und was es braucht, damit
// ein Aussetzer bei Garmin nicht als gescheitertes Training beim Athleten
// ankommt. Token, Geduld und Freigabe teilt sich lib/garminStrecke.ts.
//
// ── WANN WIEDERHOLT WIRD, UND WARUM ES KEIN DOPPEL GIBT ────────────────────
//  - Loeschen und Ausplanen: beliebig oft, das Ergebnis ist dasselbe.
//  - Anlegen: ein Training ohne Termin erscheint nicht auf der Uhr. Kam ein
//    Versuch trotz Zeitueberschreitung an, liegt schlimmstenfalls eine
//    ungenutzte Vorlage in der Bibliothek.
//  - Auf den Tag legen: HIER entstuende ein Doppel. Vor jedem weiteren Versuch
//    wird deshalb nachgesehen, ob der Termin schon steht.
import { AnbieterTimeoutError } from "./anbieterFetch";
import { frischesToken, NichtVerbundenError, ZugangBeendetError } from "./anbieterZugang";
import { garminApi, GarminApiFehler, holeGarminRechte } from "./garmin";
import { setzeGarminRechte } from "./garminOffiziell";
import { garminRechtFehlt, type GarminRecht } from "./garminWeg";
import { getConnectionOhneToken, getGarminGeraeteSeit } from "./repo";
import { shiftIsoDate, todayIsoZurich } from "./time";
import { nimmtMehrsport } from "./uhr/garminGeraete";
import { baueTraining, einfacherVerlust, trainingVerluste } from "./uhr/garminTraining";
import type { UhrZugang } from "./uhr/garminGemeinsam";

const ANLEGEN = "/workoutportal/workout/v2";
const TRAINING = "/training-api/workout/v2";
const TERMIN = "/training-api/schedule";

/** Pausen zwischen den Versuchen. */
const WARTEN_MS = [1_000, 4_000];
/** Laenger wartet niemand vor einem Knopf; danach meldet sich der naechste Lauf. */
const LIMIT_WARTEN_MS = 20_000;

export const KEINE_FREIGABE =
  "Bei Garmin ist der Empfang von Trainings ausgeschaltet. Schalte ihn in Garmin Connect bei den verbundenen Apps unter Sniixx Coach ein, dann kommt die Einheit auf die Uhr.";

/** Garmins Absage im Klartext — steht an der Einheit auf /plan. */
export function garminFehlerText(err: GarminApiFehler): string {
  if (err.status === 429) return "Garmin hat zu viele Anfragen kurz hintereinander blockiert — bitte später erneut versuchen.";
  if (err.status === 412) return KEINE_FREIGABE;
  if (err.status === 401 || err.status === 403) return "Garmin lehnt den Zugang ab — bitte unter Verbindungen neu mit Garmin verbinden.";
  if (err.status >= 500) return "Garmin antwortet gerade nicht. Der nächste automatische Lauf versucht es erneut.";
  const grund = err.message.split(" — ").slice(1).join(" — ");
  return `Garmin hat das Training abgelehnt${grund ? `: ${grund}` : ` (Fehler ${err.status})`}.`;
}

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lohnt sich ein weiterer Versuch? Gibt die Pause davor zurueck, sonst null. */
function pauseVor(err: unknown, versuch: number): number | null {
  if (versuch >= WARTEN_MS.length) return null;
  if (err instanceof GarminApiFehler) {
    if (err.status === 429) {
      // Garmins Grenze gilt je Minute fuer die ganze App. Einmal kurz warten
      // genuegt oft; eine lange Pause gehoert dem naechsten Lauf.
      const ms = err.pauseMs ?? 10_000;
      return versuch === 0 && ms <= LIMIT_WARTEN_MS ? ms : null;
    }
    return err.status >= 500 ? WARTEN_MS[versuch] : null;
  }
  // fetch wirft bei einem Netzfehler einen TypeError.
  return err instanceof AnbieterTimeoutError || err instanceof TypeError ? WARTEN_MS[versuch] : null;
}

/** Ein Aufruf mit dem jeweils gueltigen Token. */
export function aufrufer(userId: string) {
  return async (methode: string, pfad: string, rumpf?: unknown): Promise<Response> => {
    const token = await frischesToken(userId, "garmin");
    try {
      return await garminApi(token, methode, pfad, rumpf);
    } catch (err) {
      if (!(err instanceof GarminApiFehler) || err.status !== 401) throw err;
      // Hat ein anderer Lauf das Token inzwischen erneuert, gilt das alte
      // nicht mehr. Mit demselben Token waere ein zweiter Versuch sinnlos.
      const neu = await frischesToken(userId, "garmin");
      if (neu === token) throw err;
      return garminApi(neu, methode, pfad, rumpf);
    }
  };
}
export type Aufruf = ReturnType<typeof aufrufer>;

/** `nurNachLimit`: wiederholt wird nur, was Garmin sicher nicht angenommen hat (429). */
export async function mitGeduld<T>(tu: (versuch: number) => Promise<T>, nurNachLimit = false): Promise<T> {
  for (let versuch = 0; ; versuch++) {
    try {
      return await tu(versuch);
    } catch (err) {
      const limit = err instanceof GarminApiFehler && err.status === 429;
      const pause = nurNachLimit && !limit ? null : pauseVor(err, versuch);
      if (pause == null) throw err;
      console.warn(`Garmin Training API: Versuch ${versuch + 1} gescheitert (${err instanceof Error ? err.message : err}), weiter in ${pause} ms.`);
      await warte(pause);
    }
  }
}

export const istObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
export const kennung = (v: unknown): string | null =>
  (typeof v === "number" && Number.isFinite(v) && v > 0) || (typeof v === "string" && /^[1-9]\d*$/.test(v.trim())) ? String(v).trim() : null;

/** Kennungen gehen als Zahl an Garmin, solange JavaScript sie genau darstellt. */
export const alsZahl = (id: string): number | string => (Number.isSafeInteger(Number(id)) ? Number(id) : id);

export async function lies(res: Response): Promise<unknown> {
  const t = await res.text();
  try {
    return t ? JSON.parse(t) : null;
  } catch {
    return t;
  }
}

type Termin = { scheduleId: string; workoutId: string; datum: string };

async function termineAm(ruf: Aufruf, datum: string, bis = datum): Promise<Termin[]> {
  const j = await lies(await ruf("GET", `${TERMIN}?startDate=${datum}&endDate=${bis}`));
  const liste = Array.isArray(j) ? j : istObj(j) ? (Object.values(j).find(Array.isArray) ?? [j]) : [];
  return (liste as unknown[]).filter(istObj).flatMap((t) => {
    const scheduleId = kennung(t.scheduleId ?? t.workoutScheduleId);
    const workoutId = kennung(t.workoutId);
    const am = String(t.date ?? "").slice(0, 10);
    return scheduleId && workoutId && am >= datum && am <= bis ? [{ scheduleId, workoutId, datum: am }] : [];
  });
}

/**
 * Loeschen, wobei "gibt es nicht mehr" ein Erfolg ist.
 *
 * Hat der Athlet das Training in Garmin Connect selbst geloescht, lehnt Garmin
 * unser Loeschen ab, und mit welchem Code ist nicht zugesagt. Den falschen fuer
 * einen echten Fehler zu halten hiesse: fuer diesen Tag kaeme nie wieder etwas
 * auf die Uhr. Deshalb die Gegenprobe — was sich auch nicht mehr lesen laesst,
 * ist weg.
 *
 * Es sei denn, Garmin lehnt uns gerade bei ALLEM ab: dann hiesse "nicht lesbar"
 * nichts, und wir vergaessen Trainings, die noch auf der Uhr liegen. Deshalb
 * muss danach ein Abruf gelingen, der mit diesem Training nichts zu tun hat.
 */
async function entferne(ruf: Aufruf, pfad: string): Promise<void> {
  try {
    await mitGeduld(() => ruf("DELETE", pfad));
  } catch (err) {
    if (!(err instanceof GarminApiFehler) || ![400, 403, 404, 410].includes(err.status)) throw err;
    if (err.status === 404 || err.status === 410) return;
    try {
      await mitGeduld(() => ruf("GET", pfad));
    } catch (probe) {
      if (!(probe instanceof GarminApiFehler) || ![400, 403, 404, 410].includes(probe.status)) throw err;
      if (probe.status === 404 || probe.status === 410) return;
      const heute = new Date().toISOString().slice(0, 10);
      const zugangGeht = await mitGeduld(() => termineAm(ruf, heute)).then(() => true, () => false);
      if (zugangGeht) return;
    }
    throw err;
  }
}

/** So weit zurueck zaehlt ein Geraet als "das trägt er": lang genug fuer eine Ferienpause, kurz genug nach einem Uhrenwechsel. */
const GERAETE_TAGE = 60;

function zugang(userId: string): UhrZugang {
  const ruf = aufrufer(userId);
  return {
    baue: async (title, plan, id, opts) => baueTraining(title, plan, id, { einfach: opts?.katalog === false || opts?.ziele === false, text: opts?.text }),
    verluste: trainingVerluste,
    einfacher: einfacherVerlust,
    mehrsport: async (plan) => nimmtMehrsport(await getGarminGeraeteSeit(userId, shiftIsoDate(todayIsoZurich(), -GERAETE_TAGE)), plan),
    anlegen: async (nutzlast) => {
      const j = await lies(await mitGeduld(() => ruf("POST", ANLEGEN, nutzlast)));
      const id = kennung(istObj(j) ? j.workoutId : j);
      if (!id) throw new Error("Garmin hat das Training angenommen, aber keine Kennung genannt.");
      return id;
    },
    einplanen: async (workoutId, datum) => {
      const steht = async () => (await termineAm(ruf, datum)).find((t) => t.workoutId === workoutId)?.scheduleId ?? null;
      const id = await mitGeduld(async (versuch) => {
        // Der Versuch davor kann angekommen sein, ohne dass wir es erfuhren.
        if (versuch > 0) {
          const schon = await steht();
          if (schon) return schon;
        }
        const j = await lies(await ruf("POST", `${TERMIN}/`, { workoutId: alsZahl(workoutId), date: datum }));
        return kennung(istObj(j) ? (j.scheduleId ?? j.workoutScheduleId) : j) ?? "";
      });
      // Eingeplant ist es. Nennt Garmin die Termin-Kennung nicht, wird
      // nachgesehen; ohne sie loescht das naechste Raeumen eben das Training.
      return id || (await steht().catch(() => null));
    },
    terminVon: async (workoutId) => {
      const heute = todayIsoZurich();
      const termine = await mitGeduld(() => termineAm(ruf, shiftIsoDate(heute, -1), shiftIsoDate(heute, 14)));
      return termine.find((t) => t.workoutId === workoutId)?.scheduleId ?? null;
    },
    ausplanen: (id) => entferne(ruf, `${TERMIN}/${encodeURIComponent(id)}`),
    loeschen: (id) => entferne(ruf, `${TRAINING}/${encodeURIComponent(id)}`),
    // Ein Versuch: das Training liegt schon dort, warten lohnt sich dafuer nicht.
    lesen: async (id) => lies(await ruf("GET", `${TRAINING}/${encodeURIComponent(id)}`)),
    amTag: async (datum) =>
      (await leseUhrTag(userId, datum)).map((t) => ({
        workoutId: String(t.workoutId),
        scheduleId: String(t.workoutScheduleId),
        beschreibung: typeof t.description === "string" ? t.description : null,
      })),
  };
}

/** Fehlt die Freigabe wirklich? Gemerkt ist der Stand von heute frueh, deshalb nachfragen. */
export async function freigabeFehlt(userId: string, recht: GarminRecht): Promise<boolean> {
  if (!garminRechtFehlt(await getConnectionOhneToken(userId, "garmin"), recht)) return false;
  try {
    const rechte = await holeGarminRechte(await frischesToken(userId, "garmin"));
    await setzeGarminRechte(userId, rechte);
    return !rechte.includes(recht);
  } catch {
    // Garmin sagt es gerade nicht: versuchen und Garmins Antwort nehmen.
    return false;
  }
}

/** Den Zugang oeffnen. Gibt den Grund im Klartext zurueck, wenn es nicht geht. */
export async function oeffneTrainingApi(userId: string): Promise<{ uhr: UhrZugang } | { error: string }> {
  try {
    await frischesToken(userId, "garmin");
    if (await freigabeFehlt(userId, "WORKOUT_IMPORT")) return { error: KEINE_FREIGABE };
    return { uhr: zugang(userId) };
  } catch (err) {
    if (err instanceof GarminApiFehler) return { error: garminFehlerText(err) };
    if (err instanceof ZugangBeendetError || err instanceof NichtVerbundenError || err instanceof AnbieterTimeoutError) return { error: err.message };
    return { error: err instanceof Error ? err.message : "Garmin ist gerade nicht erreichbar." };
  }
}

/**
 * Was an einem Tag auf der Uhr liegt, fuer lib/garminKalender.ts. Titel und
 * Beschreibung stehen nicht am Termin, deshalb wird jedes Training einzeln
 * gelesen — hoechstens `MAX_TITEL`.
 */
const MAX_TITEL = 10;
export async function leseUhrTag(userId: string, datum: string): Promise<Record<string, unknown>[]> {
  const ruf = aufrufer(userId);
  const termine = await mitGeduld(() => termineAm(ruf, datum));
  const zeilen: Record<string, unknown>[] = [];
  for (const [i, t] of termine.entries()) {
    let w: unknown = null;
    if (i < MAX_TITEL) {
      try {
        w = await lies(await ruf("GET", `${TRAINING}/${t.workoutId}`));
      } catch (err) {
        // Der Termin steht trotzdem in der Liste, nur ohne Namen.
        console.warn(`leseUhrTag: Training ${t.workoutId} nicht lesbar:`, err instanceof Error ? err.message : err);
      }
    }
    const o = istObj(w) ? w : {};
    zeilen.push({
      itemType: "workout",
      date: t.datum,
      workoutId: t.workoutId,
      workoutScheduleId: t.scheduleId,
      title: o.workoutName,
      description: o.description,
      sportTypeKey: typeof o.sport === "string" ? o.sport.toLowerCase() : undefined,
    });
  }
  return zeilen;
}
