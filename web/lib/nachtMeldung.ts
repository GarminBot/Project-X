// «Uhr nicht getragen», «das ist noch nicht die ganze Nacht» — der Code hoert es, nicht das Modell.
//
// Belegt in der Chat-Analyse (Auftrag «Gespraech und Glaubwuerdigkeit», R-143, Faelle F-07 und
// F-10): der Athlet sagte am Morgen, dass die Uhr in der Nacht daneben lag, und der naechste
// Schreiber urteilte trotzdem ueber Schlaf und HRV dieser Nacht. Eine Bitte im Prompt erreicht nur
// das Gespraech, in dem sie faellt; die Meldung steht deshalb am Tag (health_metrics, Zeile
// «Manuell», tages_detail.nachtMeldung). Jeder Leser bekommt die Nacht dann als fehlend, bis neue
// Daten da sind (lib/healthMerge.ts, nachtMeldungGilt in lib/nachtLage.ts).
//
// Bewusst eng: ein Satz ueber die Uhr beim Training ist keiner ueber die Nacht. Was hier
// durchfaellt, bleibt wie bisher beim Modell.

import type { NachtMeldung } from "@/db/schema";

const UHR = "(?:uhr|watch|smartwatch|armband|whoop|ring|tracker)";
const NICHT = "(?:nicht|ned|noed|nid|net)";
const LUECKE = "(?: [a-z0-9]+)";
const FERTIG = "(?:da|drin|komplett|vollstaendig|fertig|uebertragen|synchronisiert|gesynct|hochgeladen|angekommen)";

const OHNE_UHR = [
  new RegExp(`\\b${UHR}\\b${LUECKE}{0,5} ${NICHT}${LUECKE}{0,3} (?:getragen|angehabt|angezogen|aagha|agha|treit)\\b`),
  new RegExp(`\\b${NICHT} (?:die|meine|mini|d) ${UHR}${LUECKE}{0,3} (?:getragen|angehabt|angezogen)\\b`),
  new RegExp(`\\b${UHR}\\b${LUECKE}{0,5} vergessen${LUECKE}{0,2}(?: (?:anzuziehen|anzulegen|zum schlafen))?`),
  new RegExp(`\\bvergessen${LUECKE}{0,2} ${UHR}\\b${LUECKE}{0,2} (?:anzuziehen|anzulegen)\\b`),
  new RegExp(`\\bohn[ei] (?:die |meine |mini |d )?${UHR}\\b${LUECKE}{0,3}`),
  new RegExp(`\\b(?:hatte|hab|habe|ha)\\b${LUECKE}{0,3} ${UHR}\\b${LUECKE}{0,4} ${NICHT} (?:an|dran|am arm|am handgelenk)\\b`),
  new RegExp(`\\b${UHR}\\b (?:war|lag|isch|ist)${LUECKE}{0,4} (?:am laden|leer|am ladegeraet|auf dem nachttisch|nicht geladen|nicht am arm|nicht dran)\\b`),
];
const UNVOLLSTAENDIG = [
  new RegExp(`\\b${NICHT} (?:die |meine )?(?:ganze|gesamte|komplette|volle|vollstaendige) nacht\\b`),
  new RegExp(`\\b(?:nacht|schlaf(?:daten|werte|aufzeichnung|zeit)?)\\b${LUECKE}{0,5} ${NICHT} (?:ganz |komplett |vollstaendig )?${FERTIG}\\b`),
  new RegExp(`\\b(?:nacht|schlaf(?:daten|werte|aufzeichnung|zeit)?)\\b${LUECKE}{0,4} unvollstaendig\\b`),
];

const NACHT = /\b(?:nacht|nachts|schlaf\w*|schlief|geschlafen|gschlafe|bett|gepennt)\b/;
/** Der Satz handelt vom Training: «beim Lauf hatte ich die Uhr nicht an». */
const TRAINING = /\b(?:training\w*|trainieren|lauf|laufen|laeufe|gelaufen|joggen|einheit\w*|fahrt|ausfahrt|gefahren|velo|rad|rennen|wettkampf|spiel|match|gym|kraft\w*|schwimmen|intervall\w*|wanderung)\b/;
/** Eine Absicht oder Frage, keine Meldung ueber die letzte Nacht. */
const ABSICHT = /\b(?:soll|sollte|darf|kann|koennte|werde|will|moechte|wuerde|wenn|falls|morgen nacht|kommende nacht|naechste nacht)\b/;
/** Bis zu dieser Ortszeit meint «Uhr nicht getragen» ohne weiteres Wort die letzte Nacht. */
const MORGEN_BIS_STUNDE = 12;

const normal = (text: string) =>
  text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9.!?\n]+/g, " ")
    .trim();

/** Sagt er, dass die letzte Nacht nicht oder nicht ganz aufgezeichnet ist? Rein. */
export function leseNachtMeldung(text: string, stunde: number): NachtMeldung["art"] | null {
  for (const roh of normal(text).split(/(?<=[.!?\n])/)) {
    const satz = roh.trim();
    const frage = satz.endsWith("?");
    const kern = satz.replace(/[.!?]+$/, "").trim();
    if (!kern) continue;
    if (UNVOLLSTAENDIG.some((m) => m.test(kern))) return "unvollstaendig";
    if (frage || ABSICHT.test(kern)) continue;
    if (!OHNE_UHR.some((m) => m.test(kern))) continue;
    if (NACHT.test(kern) || (!TRAINING.test(kern) && stunde < MORGEN_BIS_STUNDE)) return "ohne_uhr";
  }
  return null;
}

/**
 * VOR dem Laden der Gesundheitstage in beiden Chat-Wegen (lib/chatbot.ts, app/api/coach/route.ts):
 * schon diese Antwort kennt die Nacht dann als fehlend. Ein Fehler haelt den Zug nicht auf.
 */
export async function merkeNachtMeldung(userId: string, text: string, jetzt = new Date()): Promise<NachtMeldung["art"] | null> {
  // Guenstig vorsortieren: die allermeisten Nachrichten nennen weder Uhr noch Nacht.
  if (!/uhr|watch|armband|whoop|ring|tracker|nacht|schlaf/i.test(text)) return null;
  try {
    const { addManualHealthMetric, getAthleteProfile, getHealthMetricForDate, leseManuellesTagesDetail } = await import("./repo");
    const { zonenTeile } = await import("./time");
    // Erst mit irgendeiner Stunde lesen (Mittag schliesst nur den Fall ohne Nacht-Wort aus), dann
    // in seiner Zone: das Profil kostet eine Abfrage, die eine gewoehnliche Nachricht nicht braucht.
    if (!leseNachtMeldung(text, 0)) return null;
    const { timezone } = await getAthleteProfile(userId);
    const { iso: heute, hour } = zonenTeile(jetzt, timezone);
    const art = leseNachtMeldung(text, hour);
    if (!art) return null;
    const [stand, detail] = await Promise.all([getHealthMetricForDate(userId, heute, { roh: true }), leseManuellesTagesDetail(userId, heute)]);
    const nachtMeldung: NachtMeldung = {
      art,
      am: jetzt.toISOString(),
      schlafH: stand?.sleepHours ?? null,
      endeAm: stand?.sleepEndAt ? new Date(stand.sleepEndAt).toISOString() : null,
    };
    await addManualHealthMetric(userId, { date: heute, tagesDetail: { ...(detail ?? {}), nachtMeldung } });
    return art;
  } catch (err) {
    console.error(`Meldung zur Nacht fuer ${userId} nicht gespeichert:`, err);
    return null;
  }
}
