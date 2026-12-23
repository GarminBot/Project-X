// Strecken auf die Uhr ueber Garmins offizielle Courses API: die Strecke eines
// Wettkampfs oder die Spur einer Einheit anlegen, ersetzen, wieder wegnehmen.
//
// Die Nutzlast baut lib/uhr/garminStrecke.ts. Token, Geduld und Freigabe sind
// dieselben wie bei den Trainings (lib/garminTraining.ts).
//
// ── WARUM WIR UNS GARMINS KENNUNG MERKEN ───────────────────────────────────
// Ein zweites Senden soll die Strecke ersetzen. Ohne die Kennung laege nach
// jedem Senden eine weitere mit demselben Namen in Garmin Connect. Sie steht an
// der Strecke selbst: course.garminCourseId und route.garminCourseId (dort auch,
// warum nicht in connections.meta).
//
// Aus demselben Grund wiederholen wir das ANLEGEN nicht, wenn die Antwort
// ausblieb: die Strecke kann trotzdem dort liegen, ein zweiter Versuch waere ein
// Doppel. Dann bittet der Text den Athleten, in Garmin Connect nachzusehen.
//
// Beim Trennen und wenn der Wettkampf geloescht wird, bleibt die Strecke in
// Garmin Connect: dort gehoert sie dem Athleten.
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { AnbieterTimeoutError } from "./anbieterFetch";
import { frischesToken, NichtVerbundenError, ZugangBeendetError } from "./anbieterZugang";
import { alsText, darfAbrufen, holeFremd, pruefeAdresse, type Anfrage } from "./fremdAbruf";
import { GarminApiFehler } from "./garmin";
import { alsZahl, aufrufer, freigabeFehlt, istObj, kennung, lies, mitGeduld, type Aufruf } from "./garminTraining";
import { istOffiziell } from "./garminWeg";
import { baueStreckenprofil, MAX_ZEICHEN, parseGpxPunkte, type Streckenprofil, type Streckenspur } from "./gpx";
import { GARMIN_STRECKE_REGEL, pruefeUndZaehle } from "./rateLimit";
import {
  getActivityById,
  getAktivitaetenAmTag,
  getConnectionOhneToken,
  getRennstrecke,
  getRoutenFuerAktivitaeten,
  setEinheitGarminCourseId,
  setRaceCourse,
  setRennGarminCourseId,
  setRennSpur,
} from "./repo";
import { darfAufUhr, type Route } from "./route";
import { imSichtfenster, ladeSicht } from "./sichtgrenze";
import { StreckenFehler, streckeAusEinheit, streckeAusRennen, type GarminStrecke } from "./uhr/garminStrecke";

const STRECKE = "/training-api/courses/v1/course";

export type StreckenAntwort = { ok: boolean; text: string };
const nein = (text: string): StreckenAntwort => ({ ok: false, text });

const AUF_DEM_WEG: StreckenAntwort = { ok: true, text: "Liegt in Garmin Connect. Sie kommt beim nächsten Abgleich auf die Uhr." };
const NICHT_VERBUNDEN = "Garmin ist nicht verbunden. Verbinde es unter «Verbindungen», dann geht die Strecke auf die Uhr.";
const ALTER_WEG = "Mit deiner bisherigen Garmin-Verbindung gehen keine Strecken auf die Uhr. Verbinde Garmin unter «Verbindungen» neu.";
const KEINE_FREIGABE = "Garmin nimmt von uns noch keine Strecken an. Verbinde Garmin unter «Verbindungen» neu und lass dabei alles eingeschaltet.";
const NUR_PROFIL = "Zu dieser Strecke ist nur das Profil da, nicht der Verlauf. Entferne sie und lade die GPX-Datei einmal neu hoch.";
const UNBESTAETIGT = "Garmin hat nicht geantwortet. Schau in Garmin Connect bei den Strecken nach, ob sie schon da ist, bevor du sie nochmals schickst.";

function fehlerText(err: unknown): string {
  if (err instanceof StreckenFehler || err instanceof NichtVerbundenError || err instanceof ZugangBeendetError) return err.message;
  if (err instanceof GarminApiFehler) {
    if (err.status === 412) return KEINE_FREIGABE;
    if (err.status === 429) return "Garmin nimmt gerade nichts mehr an. Versuch es in ein paar Minuten nochmals.";
    if (err.status === 401 || err.status === 403) return "Garmin lehnt den Zugang ab. Verbinde Garmin unter «Verbindungen» neu.";
    if (err.status < 500) return `Garmin hat die Strecke abgelehnt (Fehler ${err.status}).`;
  }
  if (err instanceof GarminApiFehler || err instanceof AnbieterTimeoutError) return "Garmin antwortet gerade nicht. Versuch es später nochmals.";
  return "Das hat nicht geklappt. Versuch es später nochmals.";
}

/** Verbunden, freigegeben, nicht zu oft — und jeder Fehler wird zu einem Satz fuer den Athleten. */
async function mitZugang(userId: string, tu: (ruf: Aufruf) => Promise<StreckenAntwort>): Promise<StreckenAntwort> {
  const conn = await getConnectionOhneToken(userId, "garmin");
  if (!conn) return nein(NICHT_VERBUNDEN);
  if (!istOffiziell(conn)) return nein(ALTER_WEG);
  const drossel = await pruefeUndZaehle("garmin-strecke", userId, GARMIN_STRECKE_REGEL);
  if (!drossel.erlaubt) return nein(`Zu viele Strecken hintereinander, in ${Math.ceil(drossel.sperreSekunden / 60)} Min geht es weiter.`);
  try {
    await frischesToken(userId, "garmin");
    if (await freigabeFehlt(userId, "COURSE_IMPORT")) return nein(KEINE_FREIGABE);
    return await tu(aufrufer(userId));
  } catch (err) {
    console.error(`Strecke auf die Garmin-Uhr fuer ${userId}:`, err);
    return nein(fehlerText(err));
  }
}

/** Nach diesen Absagen klaeren wir, ob es unsere Strecke noch gibt, bevor wir eine neue anlegen. */
const VIELLEICHT_WEG = [400, 403, 404, 410];

/** Unsere frueher angelegte Strecke ersetzen. false: es gibt sie bei Garmin nicht mehr. */
async function ersetze(ruf: Aufruf, id: string, strecke: GarminStrecke): Promise<boolean> {
  const pfad = `${STRECKE}/${id}`;
  try {
    await mitGeduld(() => ruf("PUT", pfad, { courseId: alsZahl(id), ...strecke }));
    return true;
  } catch (err) {
    if (!(err instanceof GarminApiFehler) || !VIELLEICHT_WEG.includes(err.status)) throw err;
    if (err.status === 404 || err.status === 410) return false;
    // Laesst sie sich noch lesen, lag es an der Nutzlast: dann waere eine neue
    // Strecke nur ein Doppel.
    const weg = await mitGeduld(() => ruf("GET", pfad)).then(
      () => false,
      (probe) => probe instanceof GarminApiFehler && VIELLEICHT_WEG.includes(probe.status),
    );
    if (!weg) throw err;
    return false;
  }
}

/** Ersetzen, sonst anlegen. Gibt Garmins Kennung zurueck. */
async function schreibe(ruf: Aufruf, strecke: GarminStrecke, bisher: string | undefined): Promise<string> {
  if (bisher && (await ersetze(ruf, bisher, strecke))) return bisher;
  let antwort: unknown;
  try {
    antwort = await lies(await mitGeduld(() => ruf("POST", STRECKE, strecke), true));
  } catch (err) {
    if (err instanceof GarminApiFehler && err.status < 500) throw err;
    if (err instanceof NichtVerbundenError || err instanceof ZugangBeendetError) throw err;
    // Alles andere kann trotzdem angekommen sein.
    throw new StreckenFehler(UNBESTAETIGT, { cause: err });
  }
  const id = kennung(istObj(antwort) ? antwort.courseId : antwort);
  if (!id) throw new StreckenFehler(UNBESTAETIGT, { cause: "Antwort ohne courseId" });
  return id;
}

// ── DIE STRECKE EINES WETTKAMPFS ────────────────────────────────────────────

/**
 * Die Linie zu einem Profil von vor dem 23.12.2026: damals blieb sie weg. Hat
 * der Coach die Datei selbst gefunden, holt er sie nochmals.
 */
async function holeSpurNach(userId: string, raceId: string, course: Streckenprofil, anfrage?: Anfrage): Promise<Streckenspur | null> {
  if (!course.fundort) return null;
  const adresse = pruefeAdresse(course.fundort.url);
  if (!adresse.ok || !(await darfAbrufen(adresse.url, new Map(), { anfrage }))) return null;
  const datei = await holeFremd(course.fundort.url, { maxBytes: MAX_ZEICHEN, anfrage });
  const gpx = datei.ok ? parseGpxPunkte(alsText(datei)) : null;
  const neu = gpx?.ok ? baueStreckenprofil(gpx.punkte, { dateiname: course.dateiname, quelle: gpx.quelle }) : null;
  // Unter derselben Adresse kann inzwischen eine andere Strecke liegen.
  if (!neu?.spur || Math.abs(neu.distanzM - course.distanzM) > course.distanzM * 0.01) return null;
  await setRennSpur(userId, raceId, course.erstelltAm, neu.spur);
  return neu.spur;
}

export function sendeRennstrecke(userId: string, raceId: string, d: { anfrage?: Anfrage } = {}): Promise<StreckenAntwort> {
  return mitZugang(userId, async (ruf) => {
    const rennen = await getRennstrecke(userId, raceId);
    const course = rennen?.course;
    if (!rennen || !course) return nein("Zu diesem Wettkampf gibt es keine Strecke.");
    const spur = course.spur ?? (await holeSpurNach(userId, raceId, course, d.anfrage));
    if (!spur) return nein(NUR_PROFIL);
    const id = await schreibe(ruf, streckeAusRennen({ ...rennen, course }, spur), course.garminCourseId);
    if (id !== course.garminCourseId) await setRennGarminCourseId(userId, raceId, id);
    return AUF_DEM_WEG;
  });
}

/**
 * Die Strecke vom Wettkampf nehmen — und aus Garmin Connect, wenn sie von uns
 * dort liegt: nach dem Entfernen kennt niemand mehr ihre Kennung, und die
 * naechste Datei laege daneben. Klappt das nicht, sagt es `hinweis`.
 */
export async function entferneRennstrecke(userId: string, raceId: string): Promise<{ ok: boolean; hinweis: string }> {
  const id = (await getRennstrecke(userId, raceId))?.course?.garminCourseId;
  const ok = await setRaceCourse(userId, raceId, null);
  if (!ok || !id) return { ok, hinweis: "" };
  try {
    // Ein Versuch: der Athlet wartet, und mehr als ein Hinweis haengt nicht daran.
    await aufrufer(userId)("DELETE", `${STRECKE}/${id}`);
  } catch (err) {
    if (!(err instanceof GarminApiFehler) || (err.status !== 404 && err.status !== 410)) {
      console.warn(`Garmin-Strecke ${id} von ${userId} nicht geloescht:`, err instanceof Error ? err.message : err);
      return { ok, hinweis: "In Garmin Connect liegt sie noch; dort kannst du sie bei den Strecken löschen." };
    }
  }
  return { ok, hinweis: "" };
}

// ── DIE SPUR EINER EINHEIT ──────────────────────────────────────────────────

/**
 * Die Spur zu einer Einheit. Die App zeigt je Einheit EINE Zeile und leiht sich
 * die Spur, wenn eine andere Quelle sie hat (mergeDuplicateActivities) — hier
 * mit derselben Gruppierung, samt der Zeile, an der sie wirklich haengt.
 */
async function spurDerEinheit(userId: string, einheit: { id: string; date: string; route: unknown }): Promise<{ id: string; route: Route } | null> {
  if (darfAufUhr(einheit.route)) return { id: einheit.id, route: einheit.route };
  const amTag = await getAktivitaetenAmTag(userId, einheit.date);
  const gruppe = groupLikelyDuplicateActivities(amTag).find((g) => g.activities.some((a) => a.id === einheit.id));
  const routen = await getRoutenFuerAktivitaeten(userId, gruppe?.activities.map((a) => a.id) ?? []);
  const spuren = [...routen].map(([id, route]) => ({ id, route })).filter((s) => darfAufUhr(s.route));
  // Haben zwei Quellen eine, gilt die schon geschickte: sonst laege die Einheit zweimal bei Garmin.
  return spuren.find((s) => s.route.garminCourseId) ?? spuren[0] ?? null;
}

export function sendeEinheitStrecke(userId: string, activityId: string): Promise<StreckenAntwort> {
  return mitZugang(userId, async (ruf) => {
    const einheit = await getActivityById(userId, activityId);
    const sichtbar = einheit && imSichtfenster(einheit.date, await ladeSicht(userId));
    const spur = sichtbar ? await spurDerEinheit(userId, einheit) : null;
    if (!einheit || !spur) return nein("Zu dieser Einheit gibt es keine Strecke, die wir schicken können.");
    const id = await schreibe(ruf, streckeAusEinheit(einheit, spur.route), spur.route.garminCourseId);
    if (id !== spur.route.garminCourseId) await setEinheitGarminCourseId(userId, spur.id, id);
    return AUF_DEM_WEG;
  });
}
