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
import type { TagesDetail } from "@/db/schema";
import { hatZyklusEinwilligung } from "./repo";
import { revalidatePath } from "next/cache";
import { grenzeText, istPlausibel } from "./healthLimits";
import { STUFE_TEXT } from "./healthkit/typen";
import { ARZT_SYMPTOME, KRANKHEITS_SYMPTOME, SYMPTOMFREI_TAGE, type KrankheitsLage } from "./krankheit";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { koerperkompositionAusgeblendet } from "./koerperkomposition";
import { alsListe, eingetragenText, messreihen, nochNichtEingetragen, tageswerteText, werteAusEingabe, werteZumLoeschen, zahlenIn, type Messwert } from "./messreihen";
import { pruefeMorgenCheck, type MorgenCheckEingabe, type MorgenKartenSchluessel } from "./morgenCheck";
import { offeneAngaben, pruefeAngabenDesTages } from "./morgenKarteSpeichern";
import { morgenNachfragen } from "./morgenPruefung";
import {
  addManualHealthMetric,
  deleteManualHealthMetric,
  getAthleteProfile,
  getHealthMetrics,
  getMesswerte,
  leseGemesseneSchlafdauer,
  leseManuellesTagesDetail,
  loescheMesswerte,
  speichereMesswerte,
} from "./repo";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, tageZwischenIso, todayIsoZurich } from "./time";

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
  /** Krankheitszeichen aus dem Chat — Liste von {name, stufe}, so wie das Modell sie schickt (symptomeAusEingabe). */
  symptome?: unknown;
  /** Entwarnung: er sagt, dass er wieder gesund ist. Schliesst die offene Krankheit (lib/krankheit.ts). */
  symptomfrei?: unknown;
  /** Er sagt, dass Brust-, Atem- oder Herzbeschwerden aerztlich abgeklaert sind. */
  arztAbgeklaert?: unknown;
  /** Eine Messreihe: je Tag {date, …Werte}, so wie das Modell sie schickt (reiheAusEingabe). */
  reihe?: unknown;
  /** Messwerte ohne eigenes Feld: je Wert {groesse, wert, einheit, date} (lib/messreihen.ts). */
  werte?: unknown;
};

// ── MESSREIHE (31.10.2026) ──────────────────────────────────────────────────
//
// Christof schickte am 18.08. eine Liste alter Ruhepuls-Messungen mit Datum
// und schrieb "Nimm all diese Werte des Ruhepuls auf". Das Werkzeug nahm einen
// Tag je Aufruf; gespeichert wurde ein Gedaechtnis-Eintrag mit der
// Zusammenfassung ("Kern 42-47"), die Einzelwerte nie (Befund L4-06 der
// Analyse aller Chats). Jetzt geht die ganze Liste in einem Aufruf.

/** Wie viele Tage eine Messreihe hoechstens hat — ein Jahr taeglich, mit Luft. */
export const REIHE_MAX = 400;
const REIHE_FELDER = ["sleepHours", "restingHr", "hrv", "weightKg"] as const;
type ReiheFeld = (typeof REIHE_FELDER)[number];
const REIHE_NAME: Record<ReiheFeld, string> = { sleepHours: "Schlaf", restingHr: "Ruhepuls", hrv: "HRV", weightKg: "Gewicht" };

function gueltigesDatum(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === iso;
}

/**
 * Die Messreihe, wie das Modell sie schickt (Liste oder JSON-Text): je Tag die
 * genannten Werte. Was nicht passt — kein oder ein zukuenftiges Datum,
 * unplausibel, kein Wert —, kommt EINZELN zurueck, statt die ganze Reihe zu
 * kippen: bei vierzig Werten aus einem alten Notizbuch ist einer fast immer
 * verschrieben, und die anderen neununddreissig stimmen.
 */
export function reiheAusEingabe(
  roh: unknown,
  heute: string,
): { tage: Map<string, Partial<Record<ReiheFeld, number>>>; abgelehnt: string[] } | { fehler: string } {
  let wert = roh;
  if (typeof wert === "string") {
    try {
      wert = JSON.parse(wert);
    } catch {
      // bleibt Text — und ist dann keine Liste
    }
  }
  if (!Array.isArray(wert)) return { fehler: "reihe muss eine Liste sein: je Tag ein Eintrag mit date und den Werten dieses Tages." };
  if (wert.length > REIHE_MAX) return { fehler: `Eine Messreihe hat hoechstens ${REIHE_MAX} Tage — teile sie auf mehrere Aufrufe auf.` };
  const tage = new Map<string, Partial<Record<ReiheFeld, number>>>();
  const abgelehnt: string[] = [];
  for (const x of wert) {
    const e = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const date = typeof e.date === "string" ? e.date.trim() : "";
    if (!date) {
      abgelehnt.push(`ein Eintrag ohne Datum (${JSON.stringify(x).slice(0, 60)})`);
      continue;
    }
    if (!gueltigesDatum(date)) {
      abgelehnt.push(`${date}: kein gültiges Datum`);
      continue;
    }
    if (date > heute) {
      abgelehnt.push(`${date}: liegt in der Zukunft`);
      continue;
    }
    const tag = tage.get(date) ?? {};
    let einer = false;
    let genannt = false;
    for (const feld of REIHE_FELDER) {
      if (e[feld] == null || e[feld] === "") continue;
      genannt = true;
      const zahl = Number(e[feld]);
      // Der Ruhepuls ist in der Tabelle eine ganze Zahl.
      const v = feld === "restingHr" ? Math.round(zahl) : zahl;
      if (!Number.isFinite(zahl) || !istPlausibel(feld, v)) {
        abgelehnt.push(`${date} ${REIHE_NAME[feld]} ${String(e[feld])}: unplausibel (erwartet ${grenzeText(feld)})`);
        continue;
      }
      if (tag[feld] != null && tag[feld] !== v) abgelehnt.push(`${date} ${REIHE_NAME[feld]} zweimal (${tag[feld]} und ${v}) — ${v} genommen`);
      tag[feld] = v;
      einer = true;
    }
    if (einer) tage.set(date, tag);
    else if (!genannt) abgelehnt.push(`${date}: kein Wert`);
  }
  return { tage, abgelehnt };
}

/** Die Namen der Tabelle schreiben "ue" statt "ü" (lib/healthkit/typen.ts); klein geschrieben als Schluessel. */
function tabellenSchluessel(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}
const SYMPTOM_KANONISCH: ReadonlyMap<string, string> = new Map(KRANKHEITS_SYMPTOME.map((n) => [tabellenSchluessel(n), n]));

/**
 * Die gemeldeten Symptome, wie das Modell sie schickt: als Liste von
 * {name, stufe}, als Liste von Namen, als einzelnes Objekt oder als JSON-Text
 * (dieselbe Nachsicht wie lib/werkzeugListe.ts). Namen werden auf die Tabelle
 * abgebildet ("Schüttelfrost" -> "Schuettelfrost"); was sie nicht kennt, kommt
 * zurueck statt still zu verschwinden. Stufe 1-4, ohne Angabe 1 ("vorhanden").
 */
export function symptomeAusEingabe(roh: unknown): { gueltig: Record<string, number>; unbekannt: string[] } {
  let wert = roh;
  if (typeof wert === "string") {
    try {
      wert = JSON.parse(wert);
    } catch {
      // ein einzelner Name als Text
    }
  }
  const liste = Array.isArray(wert) ? wert : wert != null ? [wert] : [];
  const gueltig: Record<string, number> = {};
  const unbekannt: string[] = [];
  for (const x of liste) {
    const name = typeof x === "string" ? x : x && typeof x === "object" ? (x as { name?: unknown }).name : null;
    if (typeof name !== "string" || !name.trim()) continue;
    const kanonisch = SYMPTOM_KANONISCH.get(tabellenSchluessel(name));
    if (!kanonisch) {
      unbekannt.push(name.trim());
      continue;
    }
    const s = x && typeof x === "object" ? Number((x as { stufe?: unknown }).stufe) : NaN;
    const stufe = Number.isInteger(s) && s >= 1 && s <= 4 ? s : 1;
    gueltig[kanonisch] = Math.max(gueltig[kanonisch] ?? 0, stufe);
  }
  return { gueltig, unbekannt };
}

export const HEALTH_LOG_TOOL: Anthropic.Tool = {
  name: "log_health_metric",
  description:
    "Schlaf, Ruhepuls, HRV, Gewicht, subjektiven Stress, die vier Morgen-Items (Muedigkeit, Muskelkater, Stress, Motivation) oder Krankheitszeichen (symptome) und die Entwarnung danach (symptomfrei) von Hand nachtragen — einzeln oder als ganze Messreihe ueber viele Tage (reihe). Andere Messwerte (Koerperanalyse, Koerperfett, Umfaenge, Laktat) mit werte.",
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
          "Subjektiver Stress heute, 1-10 (1 = entspannt, 10 = extrem). Nur die Zahl, die der Athlet nennt: erzaehlt er von Druck, schlechtem Schlaf durch Sorgen, Pruefungen oder einer harten Arbeitswoche, frag ihn einmal nach der Zahl, statt selbst zu schaetzen. Er ist ein EIGENES Steuersignal neben HRV und Ruhepuls: mentaler Stress schlaegt nicht immer sofort auf die Messwerte durch, senkt aber die Vertraeglichkeit harter Einheiten.",
      },
      symptome: {
        type: "array",
        description:
          "Krankheitszeichen, die der Athlet nennt — auch beilaeufig ('hab Husten', 'Druck auf der Brust', 'hab erbrochen', 'Fieber 38.5'). Trag sie fuer den Tag ein, an dem er sie hat (seit gestern: auch gestern). Nur Namen aus der Liste; Fieber als Symptom, die Temperatur nennst du im Text. stufe: 1 = vorhanden, 2 = leicht, 3 = mittel, 4 = stark. Der Plan folgt sofort und von selbst: unterhalb des Halses Trainingspause, oberhalb nur locker, beides bis er sich gesund meldet und 48 Stunden spaeter bestaetigt, dass er beschwerdefrei ist; danach ein gestufter Wiedereinstieg. Fuer heute nur, was er HEUTE selbst sagt: schreib nie einen frueheren Eintrag fort, auch nicht, wenn die Krankheit noch offen ist — frag zuerst. Bestaetigt er dann, dass es noch da ist, trag dieselben Symptome fuer heute ein. Erzaehlt er von einer Krankheit, die schon vorbei ist: zuerst symptomfrei mit dem ersten gesunden Tag, dann die Symptome fuer den Tag damals.",
        items: {
          type: "object",
          properties: {
            name: { type: "string", enum: [...KRANKHEITS_SYMPTOME] },
            stufe: { type: "integer", minimum: 1, maximum: 4 },
          },
          required: ["name"],
          additionalProperties: false,
        },
      },
      symptomfrei: {
        type: "boolean",
        description:
          "true, wenn er SAGT, dass er wieder gesund oder symptomfrei ist ('bin wieder gesund', 'der Husten ist weg') — nur dann, nie weil laenger nichts mehr kam oder er trainiert hat. date ist der erste Tag ohne Symptome, ohne Angabe heute; ab dann laufen die 48 h. Damit ist er noch nicht freigegeben: nach zwei Tagen fragst du, ob er 48 Stunden beschwerdefrei war, und traegst sein Ja nochmals mit symptomfrei ein (date heute). Gute Nachtwerte ersetzen dieses Ja nicht. Ist erst ein Teil weg ('nur noch etwas Schnupfen'), ist er nicht symptomfrei: trag unter symptome ein, was noch da ist.",
      },
      arztAbgeklaert: {
        type: "boolean",
        description:
          "true, wenn er SAGT, dass Atemnot, Brust- oder Herzbeschwerden aerztlich abgeklaert sind, oder dass eine Fachperson eine lange oder zurueckgekehrte Krankheit abgeklaert hat und Intensitaet wieder erlaubt. Ein Termin, der erst kommt, zaehlt nicht. Der Rat zur Abklaerung faellt damit weg; die Symptome bleiben, bis er symptomfrei ist.",
      },
      reihe: {
        type: "array",
        description:
          "Mehrere Tage auf einmal — eine Liste von Messungen, die der Athlet schickt ('nimm all diese Werte auf', alte Ruhepuls- oder Gewichtswerte). " +
          "Je Tag ein Eintrag mit date und den Werten, die er fuer diesen Tag nennt; ALLE in einem Aufruf, nicht nur eine Zusammenfassung ins Gedaechtnis. " +
          "Nur Werte MIT Datum — was ohne Tag kommt, ist kein Messwert. Mit reihe bleiben die Einzelfelder oben leer. Hoechstens 400 Tage je Aufruf.",
        items: {
          type: "object",
          properties: {
            date: { type: "string", description: "YYYY-MM-DD" },
            sleepHours: { type: "number" },
            restingHr: { type: "integer" },
            hrv: { type: "number" },
            weightKg: { type: "number" },
          },
          required: ["date"],
          additionalProperties: false,
        },
      },
      werte: {
        type: "array",
        description:
          "Messwerte ohne eigenes Feld: Koerperfett, Magermasse, Muskelmasse, Umfaenge, Laktat. Eine Koerperanalyse gehoert GANZ hierher, jede Zahl ein Eintrag, nie als Text ins Gedaechtnis. " +
          "Nenn eine groesse gleich wie unter '## Messreihen'. Ohne date gilt date von oben, sonst heute. Bei 'delete': welche Werte weg sollen, mit groesse, wert und date.",
        items: {
          type: "object",
          properties: {
            groesse: { type: "string", description: "z.B. Magermasse, Bauchumfang, Muskelmasse Beine" },
            wert: { type: "number" },
            einheit: { type: "string", description: "kg, %, cm, l, mmol/l; leer bei einem Index" },
            date: { type: "string", description: "YYYY-MM-DD" },
          },
          required: ["groesse", "wert"],
          additionalProperties: false,
        },
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const istJa = (v: unknown): boolean => v === true || v === "true";

/** Wie weit ein getippter Schlafwert von der Messung abweichen darf, um als ihre Kopie zu gelten (siehe unten). */
const SCHLAF_TOLERANZ_H = 0.25;

/**
 * Die Messreihe eintragen: je Tag eine Zeile mit Quelle "Manuell"
 * (addManualHealthMetric fuehrt sie feldweise mit dem Tag zusammen). Was nicht
 * passt, steht einzeln in der Antwort, damit der Coach genau dort nachfragt.
 */
async function trageReiheEin(userId: string, input: HealthLogToolInput): Promise<string> {
  const r = reiheAusEingabe(input.reihe, todayIsoZurich());
  if ("fehler" in r) return r.fehler;
  const abgelehnt = [...r.abgelehnt];
  // Dieselbe Regel wie beim Einzelwert: keine gerundete Kopie einer Messung.
  for (const [date, tag] of r.tage) {
    if (tag.sleepHours == null) continue;
    const gemessen = await leseGemesseneSchlafdauer(userId, date);
    if (gemessen == null || Math.abs(gemessen - tag.sleepHours) > SCHLAF_TOLERANZ_H) continue;
    abgelehnt.push(`${date} Schlaf ${tag.sleepHours} h: dafuer liegt eine Messung von ${gemessen} h vor, die bleibt`);
    delete tag.sleepHours;
    if (Object.keys(tag).length === 0) r.tage.delete(date);
  }
  // Einzelwerte neben der Reihe fallen nicht still weg — sie werden genannt.
  const einzeln = (["sleepHours", "restingHr", "hrv", "weightKg", "stressScore", "menstrualFlow", "morgenCheck", "symptome", "symptomfrei", "arztAbgeklaert"] as const).filter(
    (k) => input[k] != null,
  );
  const einzelHinweis =
    einzeln.length > 0 ? ` Die Einzelwerte (${einzeln.join(", ")}) habe ich nicht eingetragen — mit reihe gehoert jeder Wert in einen Eintrag der Liste.` : "";
  if (r.tage.size === 0) {
    return `Nichts eingetragen. ${abgelehnt.length > 0 ? `${abgelehnt.join("; ")}.` : "Die Liste war leer."} Frag nach den Werten mit ihrem Datum.${einzelHinweis}`;
  }
  const tage = [...r.tage.keys()].sort();
  for (const date of tage) await addManualHealthMetric(userId, { date, ...r.tage.get(date) });
  revalidatePath("/");
  revalidatePath("/analytics");

  const werte = [...r.tage.values()];
  const zaehler = REIHE_FELDER.map((f) => [f, werte.filter((t) => t[f] != null).length] as const)
    .filter(([, n]) => n > 0)
    .map(([f, n]) => `${REIHE_NAME[f]} ${n} ${n === 1 ? "Wert" : "Werte"}`);
  const spanne = tage.length === 1 ? `1 Tag (${tage[0]})` : `${tage.length} Tage (${tage[0]} bis ${tage[tage.length - 1]})`;
  const nicht = abgelehnt.length > 0 ? ` Nicht eingetragen: ${abgelehnt.join("; ")}. Frag bei diesen nach.` : "";
  return `Messreihe eingetragen: ${spanne} — ${zaehler.join(", ")}. Je Tag eine Zeile mit Quelle "Manuell".${nicht}${einzelHinweis}`;
}

/**
 * Messwerte ohne eigenes Feld (lib/messreihen.ts). Was davon doch eines hat (Gewicht, Koerperfett in
 * Prozent, Ruhepuls, HRV), geht in den Tag, damit Bedarf, Bereitschaft und /analytics es sehen.
 */
async function trageWerteEin(userId: string, input: HealthLogToolInput, tag: string, nachricht: string): Promise<string> {
  const heute = todayIsoZurich();
  const roh = input.werte;
  const [bestand, profil] = await Promise.all([getMesswerte(userId), getAthleteProfile(userId)]);
  const r = werteAusEingabe(roh, { heute, tag, bestand });
  if ("fehler" in r) return `Nichts eingetragen: ${r.fehler}`;
  await speichereMesswerte(userId, r.werte);
  for (const [date, werte] of r.tage) await addManualHealthMetric(userId, { date, ...werte });
  for (const pfad of ["/", "/analytics", "/profil"]) revalidatePath(pfad);
  const nicht = r.abgelehnt.length > 0 ? ` Nicht eingetragen: ${r.abgelehnt.join("; ")}. Frag bei diesen nach.` : "";
  const teile = [eingetragenText(r.werte, bestand, { heute, koerperAus: koerperkompositionAusgeblendet(profil) }), tageswerteText(r.tage, heute)].filter(Boolean);
  if (teile.length === 0) return `Nichts eingetragen.${nicht || " Die Liste war leer."}`;
  const tage = new Set([...r.werte.map((w) => w.datum), ...r.tage.keys()]);
  return `${tage.size === 1 ? `Für ${[...tage][0]}` : `Für ${tage.size} Tage`} eingetragen: ${teile.join(", ")}.${nicht}${await restDerNachricht(userId, input, nachricht, bestand)}`;
}

/** Zahlen aus seiner Nachricht, die weder in diesem Aufruf noch in den Daten stehen: meist eine zweite Messung. */
async function restDerNachricht(userId: string, input: HealthLogToolInput, nachricht: string, bestand: readonly Messwert[]): Promise<string> {
  const da = [...zahlenIn([input, alsListe(input.werte)]), ...bestand.map((b) => b.wert)];
  if (nochNichtEingetragen(nachricht, da).length === 0) return "";
  const tage = await getHealthMetrics(userId, 400);
  const offen = nochNichtEingetragen(nachricht, [...da, ...tage.flatMap((t) => [t.weightKg ?? NaN, t.bodyFatPct ?? NaN])]);
  if (offen.length === 0) return "";
  return ` In seiner Nachricht stehen dazu noch: ${offen.join(", ")}. Gehört das zu einer weiteren Messung, trag es jetzt mit deren date ein; ist es etwas anderes (ein Ziel, eine Hantel), lass es.`;
}

async function loescheWerte(userId: string, roh: unknown, tag: string | null): Promise<string> {
  const [bestand, profil] = await Promise.all([getMesswerte(userId), getAthleteProfile(userId)]);
  const { weg, offen } = werteZumLoeschen(roh, { heute: todayIsoZurich(), tag, bestand, koerperAus: koerperkompositionAusgeblendet(profil) });
  for (const w of weg) await loescheMesswerte(userId, w.groesse, w.datum);
  revalidatePath("/profil");
  return [weg.length > 0 ? `Gelöscht: ${weg.map((w) => `${w.groesse} vom ${w.datum}`).join(", ")}` : "Nichts gelöscht", ...offen].map((s) => `${s}.`).join(" ");
}

/** Steht neben `werte` noch etwas? Leere Listen und false sind nichts: manche Modelle fuellen jedes Feld. */
const hatSonstEtwas = (input: HealthLogToolInput): boolean =>
  Object.entries(input).some(
    ([k, v]) => !["action", "date", "werte"].includes(k) && v != null && v !== "" && v !== false && !(typeof v === "object" && Object.keys(v).length === 0),
  );

// Die Grenzen standen hier — und NUR hier, also ausgerechnet auf dem Weg mit
// der geringsten Fehlerquote (im Chat liest ein Mensch mit). Seit sie in
// lib/healthLimits.ts liegen, gelten sie auch fuer jeden Sync und beide
// Apple-Health-Ingest-Pfade. Der Unterschied hier: das Werkzeug LEHNT AB und
// fragt zurueck, statt das Feld still zu verwerfen — im Gespraech ist die
// Rueckfrage moeglich, bei einem Ingest ist sie es nicht.

export async function executeHealthLogTool(userId: string, input: HealthLogToolInput, athletenText = ""): Promise<string> {
  const date = input.date ?? todayIsoZurich();
  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
  }

  if (input.action === "delete") {
    if (input.werte != null) return loescheWerte(userId, input.werte, input.date ?? null);
    const ok = await deleteManualHealthMetric(userId, date);
    revalidatePath("/");
    revalidatePath("/analytics");
    // Seine Messreihen loescht «lösch den Schlaf von heute» nicht mit, aber der Coach weiss, dass sie noch dastehen.
    const daneben = messreihen((await getMesswerte(userId)).filter((w) => w.datum === date)).map((r) => r.groesse);
    const noch = daneben.length > 0 ? ` Vom selben Tag stehen noch da: ${daneben.join(", ")}. Sollen sie auch weg, nenn sie in werte.` : "";
    return (
      (ok
        ? `Selbst eingetragene Gesundheitswerte für ${date} entfernt. Gemessene Gerätewerte bleiben unberührt.`
        : `Für ${date} gibt es keinen selbst eingetragenen Wert — nichts entfernt. (Gemessene Gerätewerte kann ich nicht löschen.)`) + noch
    );
  }

  if (input.werte != null) {
    const antwort = await trageWerteEin(userId, input, date, athletenText);
    const { werte: _eingetragen, ...rest } = input;
    void _eingetragen;
    return hatSonstEtwas(rest) ? `${antwort}\n${await executeHealthLogTool(userId, rest)}` : antwort;
  }

  if (input.reihe != null) return trageReiheEin(userId, input);

  // Art.-9-Riegel, wie im Ingest: ohne Einwilligung wird NICHT gespeichert.
  // Und der Coach bekommt einen Satz, den er weitergeben kann — ein still
  // verschluckter Wert waere fuer den Athleten von einem Fehler nicht zu
  // unterscheiden.
  if (input.menstrualFlow && !(await hatZyklusEinwilligung(userId))) {
    return "Zyklusdaten darf ich ohne ausdrückliche Einwilligung nicht speichern. Sag ihm, dass er sie unter «Mehr» → «Profil» im Abschnitt «Zyklusdaten» erteilen kann — bis dahin trage ich nichts ein.";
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
  // muendliche Angabe ab (SCHLAF_TOLERANZ_H). Sagt der Athlet etwas wirklich
  // Abweichendes ("ich lag zwar 7 h im Bett, geschlafen habe ich vielleicht 5"),
  // kommt es durch — und soll es auch, denn dann weiss er es besser als die Uhr.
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
  // Krankheitszeichen aus dem Chat (seit 31.10.2026): sie landen im selben
  // Tagesdetail wie Apples Symptom-Protokoll, damit die Sperre (R-07) sie sieht.
  const { gueltig: symptomeNeu, unbekannt: symptomeUnbekannt } = symptomeAusEingabe(input.symptome);
  const hatSymptome = Object.keys(symptomeNeu).length > 0;
  const unbekanntHinweis =
    symptomeUnbekannt.length > 0
      ? `Diese Symptome kenne ich nicht und habe sie NICHT eingetragen: ${symptomeUnbekannt.join(", ")}. Eintragen kann ich: ${KRANKHEITS_SYMPTOME.join(", ")}.`
      : "";
  const symptomfrei = istJa(input.symptomfrei);
  const arztAbgeklaert = istJa(input.arztAbgeklaert);
  // Beides zugleich widerspricht sich, und raten waere hier teuer: die Entwarnung
  // hebt eine Trainingspause auf.
  if (symptomfrei && hatSymptome) {
    return "NICHTS eingetragen: symptomfrei und Symptome am selben Tag widersprechen sich. Ist noch etwas da, trag nur die Symptome ein. Ist er ganz gesund, nur symptomfrei.";
  }
  if (symptomfrei && date > todayIsoZurich()) {
    return `NICHTS eingetragen: symptomfrei gilt nicht im Voraus (${date}). Frag am Tag selbst nach.`;
  }
  if (gesetzt.length === 0 && !fluss && !morgenCheck && !hatSymptome && !symptomfrei && !arztAbgeklaert) {
    // Der Schlaf war das Einzige und wurde als Kopie abgelehnt: dann ist DAS
    // die Antwort. "Ohne mindestens einen Wert" waere hier irrefuehrend — es
    // kam ja einer, er war nur schon da.
    if (schlafAbgelehnt) return schlafAbgelehnt;
    if (unbekanntHinweis) return `${unbekanntHinweis} Nimm den passenden Namen oder frag nach.`;
    return "Ohne mindestens einen Wert (Schlaf, Ruhepuls, HRV, Gewicht, Stress, Morgen-Items, Symptome, Entwarnung oder Zyklus) gibt es nichts einzutragen.";
  }
  for (const [key, value] of gesetzt) {
    if (!istPlausibel(key, value)) {
      return `${value} für ${key} ist unplausibel (erwartet ${grenzeText(key)}). Frag nochmal nach, bevor ich das eintrage.`;
    }
  }

  // ── EINE KRANKHEIT, DIE VORBEI IST (25.12.2026) ──
  // Seit R-129 fragt der Coach selbst «warst du zuletzt krank?». «Vor drei Wochen, ja» waere als Symptom
  // ohne Ende eine offene Krankheit, und der Plan von heute stuende still. Darum zuerst das Ende. Bis drei
  // Tage zurueck kann es noch dasselbe sein wie heute, da gilt die Sperre sofort.
  const heute = todayIsoZurich();
  const tageHer = tageZwischenIso(date, heute);
  if (hatSymptome && tageHer > SYMPTOMFREI_TAGE + 1) {
    const [bisher, damit] = await Promise.all([
      ladeKrankheitsLage(userId, heute),
      ladeKrankheitsLage(userId, heute, { dazu: [{ date, tagesDetail: { symptome: symptomeNeu } }] }),
    ]);
    if (!bisher.offenSeit && damit.offenSeit) {
      return (
        `NICHTS eingetragen: der ${date} liegt ${tageHer} Tage zurueck, und wie es weiterging, steht nirgends. ` +
        "Ist es vorbei, trag ZUERST symptomfrei mit dem ersten Tag ohne Beschwerden ein und danach diese Symptome nochmals; hat er den Tag nicht genannt, frag ihn, seit wann er wieder gesund ist. " +
        "Ist es noch da, trag sie zuerst fuer heute ein und danach fuer diesen Tag."
      );
    }
  }

  // Ein zweites Symptom am selben Tag ergaenzt das erste: der Upsert nimmt das
  // Tagesdetail als Ganzes, also erst das schon Eingetragene dazunehmen.
  let tagesDetail: TagesDetail | null = null;
  if (hatSymptome || symptomfrei || arztAbgeklaert) {
    tagesDetail = { ...((await leseManuellesTagesDetail(userId, date)) ?? {}) };
    if (hatSymptome) {
      const symptome: Record<string, number> = { ...(tagesDetail.symptome ?? {}) };
      for (const [name, stufe] of Object.entries(symptomeNeu)) symptome[name] = Math.max(symptome[name] ?? 0, stufe);
      tagesDetail.symptome = symptome;
      // Morgens gesund gemeldet, abends doch wieder Husten: das Spaetere gilt.
      delete tagesDetail.symptomfrei;
      delete tagesDetail.gesundGemeldetAm;
    }
    if (symptomfrei) tagesDetail.symptomfrei = true;
    // Wann er es GESAGT hat, steht beim heutigen Tag, auch wenn er seit drei Tagen gesund ist:
    // daran haengt die Freigabe nach 48 Stunden (lib/krankheit.ts).
    if (symptomfrei && date === heute) tagesDetail.gesundGemeldetAm = new Date().toISOString();
    if (arztAbgeklaert) tagesDetail.arztAbgeklaert = true;
  }

  const vorher = symptomfrei || arztAbgeklaert ? await ladeKrankheitsLage(userId, heute) : null;
  // Seine Angaben auf einer Skala: passt eine nicht zum Rest, zaehlt sie erst nach seiner Bestaetigung (R-130).
  // Nennt er sie nochmals, waehrend sie offen ist, ist das die Bestaetigung. Nachtraege von frueher wirken
  // auf nichts mehr und werden nicht hinterfragt.
  const angaben: MorgenKartenSchluessel[] =
    date >= shiftIsoDate(heute, -STARTWERTE.morgenPruefung.signalGiltTage)
      ? [...(fields.stressScore != null ? (["stress"] as const) : []), ...(["muedigkeit", "muskelkater", "motivation"] as const).filter((f) => morgenCheck?.[f] != null)]
      : [];
  const offenVorher = angaben.length > 0 ? await offeneAngaben(userId, date) : [];
  await addManualHealthMetric(userId, {
    date,
    ...fields,
    ...(fluss ? { menstrualFlow: fluss } : {}),
    ...(morgenCheck ? { morgenCheck } : {}),
    ...(tagesDetail ? { tagesDetail } : {}),
  });
  const offen = angaben.length > 0 ? ((await pruefeAngabenDesTages(userId, date, angaben.filter((f) => offenVorher.includes(f)))).nachfrage ?? []).filter((f) => angaben.includes(f)) : [];
  if (symptomfrei && date < heute) {
    // Wusste niemand von der Krankheit, war auch nichts gesperrt: dann bestaetigt er die 48 Stunden von
    // damals. An heute gehaengt, finge der Wiedereinstieg einer laengst vergangenen Krankheit heute an.
    const damals = shiftIsoDate(date, SYMPTOMFREI_TAGE);
    const am = vorher?.zustand === "frei" && damals < heute ? damals : heute;
    const jenes = (await leseManuellesTagesDetail(userId, am)) ?? {};
    // Steht fuer diesen Tag noch ein Symptom da, hat er sich nicht gesund gemeldet.
    if (Object.keys(jenes.symptome ?? {}).length === 0) {
      await addManualHealthMetric(userId, { date: am, tagesDetail: { ...jenes, gesundGemeldetAm: new Date().toISOString() } });
    }
  }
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
  if (hatSymptome) {
    teile.push(Object.entries(symptomeNeu).map(([name, stufe]) => `${name} (${STUFE_TEXT[stufe] ?? stufe})`).join(", "));
  }
  // Gesund und abgeklaert sind keine Werte: ohne einen solchen faellt der Satz zu Readiness weg.
  // Was auf seine Bestaetigung wartet, zaehlt noch nicht: dann steht nur die Rueckfrage da.
  const zaehltMit = offen.length > 0 ? ` ${morgenNachfragen(offen)}` : teile.length > 0 ? " Zählt ab jetzt in Readiness und Überlastungs-Prüfung mit." : "";
  if (symptomfrei) teile.push("wieder gesund (symptomfrei)");
  if (arztAbgeklaert) teile.push("Beschwerden ärztlich abgeklärt");
  const krankheitsHinweis =
    hatSymptome || symptomfrei || arztAbgeklaert ? ` ${await krankheitsFolge(userId, { namen: Object.keys(symptomeNeu), symptomfrei, arztAbgeklaert, vorher })}` : "";
  const unbekannt = unbekanntHinweis ? ` ${unbekanntHinweis}` : "";
  return `Für ${date} eingetragen: ${teile.join(", ")}.${zaehltMit}${krankheitsHinweis}${hinweis}${schlafHinweis}${unbekannt}`;
}

/**
 * Was der Eintrag fuer das Training heisst — aus derselben Rechnung wie Kontext
 * und Sperre (lib/krankheit.ts), nicht aus einer zweiten Fassung hier.
 */
async function krankheitsFolge(
  userId: string,
  e: { namen: string[]; symptomfrei: boolean; arztAbgeklaert: boolean; vorher: KrankheitsLage | null },
): Promise<string> {
  const heute = todayIsoZurich();
  const lage = await ladeKrankheitsLage(userId, heute);
  const saetze: string[] = [];
  if (e.arztAbgeklaert) {
    saetze.push('Der Rat zur Abklaerung faellt weg. Steht dazu ein Warnzeichen unter "## Beschwerden", schliess es mit manage_injury.');
  }
  if (e.symptomfrei && lage.offenSeit) {
    saetze.push(
      `ACHTUNG, die Krankheit bleibt offen: nach diesem Tag steht noch ${lage.symptome.join(", ")}. ` +
        `Frag, seit wann er wirklich keine Symptome mehr hat, und trag symptomfrei mit diesem Datum ein.`,
    );
  } else if (e.symptomfrei && lage.zustand === "freigabeOffen") {
    saetze.push(
      `Gesund gemeldet, aber noch NICHT freigegeben: der Plan bleibt gesperrt, bis er nach 48 beschwerdefreien Stunden Ja sagt. Frag ihn am ${lage.einstieg?.ab ?? "uebernaechsten Tag"} danach und trag sein Ja nochmals mit symptomfrei ein. ` +
        "Sag ihm das in einem Satz mit dem Tag; danach steigt er gestuft wieder ein.",
    );
  } else if (e.symptomfrei) {
    saetze.push(lage.text ? `Freigegeben. ${lage.text}` : "Damit ist nichts mehr offen, die Sperre ist weg.");
  } else if (lage.lage === "unterhalb") {
    saetze.push(
      `Krankheitszeichen unterhalb des Halses: kein Training, bis er 48 Stunden beschwerdefrei ist und das bestaetigt — ` +
        `fruehestens am ${lage.freiAb} wieder locker einsteigen, wenn er bis dahin keine Symptome mehr hat. Sag ihm das.`,
    );
  } else if (lage.lage === "oberhalb") {
    saetze.push(
      `Erkaeltungszeichen oberhalb des Halses: leichtes Training ja, nichts Hartes${lage.offenSeit ? ", bis er 48 Stunden beschwerdefrei ist und das bestaetigt" : ", heute und morgen"}.`,
    );
  }
  // Von frueher erzaehlt und mit Ende: die Tage stehen in den Daten, gesperrt ist nichts mehr.
  if (lage.lage === "keine" && e.namen.length > 0) {
    if (lage.text) saetze.push(lage.text);
    else if (!e.namen.some((n) => ARZT_SYMPTOME.has(n))) saetze.push("Das ist vorbei: am Plan aendert es nichts.");
  }
  if (lage.offenSeit && !e.symptomfrei) {
    saetze.push("Das bleibt offen, bis er sagt, dass er wieder gesund ist — dann traegst du symptomfrei ein. Frag morgen kurz nach, wenn er sich nicht meldet.");
  }
  // Aus der Lage; ein nachgetragenes Zeichen ohne offene Krankheit behaelt den Rat trotzdem.
  if (lage.arztOffen.length > 0 || (!lage.offenSeit && e.namen.some((n) => ARZT_SYMPTOME.has(n)))) {
    saetze.push("Brust-, Atem- oder Herzbeschwerden: rate ihm ausdruecklich zur aerztlichen Abklaerung, bevor er wieder trainiert.");
  }
  // Der Plan folgt sofort (lib/krankheitAblauf.ts): nicht das Modell stellt ihn um. Dynamisch,
  // weil das Plan-Netz ueber den Neuaufbau an der Werkzeug-Kette haengt.
  try {
    const { setzeKrankheitDurch, freigegeben } = await import("./krankheitAblauf");
    const ersetzt = await setzeKrankheitDurch(userId, { heute, lage });
    if (ersetzt.length > 0) saetze.push(`Im Plan schon umgestellt: ${ersetzt.join("; ")}. Sag ihm das in einem Satz; mit edit_planned_workouts ist dafuer nichts mehr zu tun.`);
    if (e.vorher && freigegeben(e.vorher, lage)) {
      const { deferPlanRegeneration } = await import("./plan");
      deferPlanRegeneration(userId, "Krankheit: freigegeben");
      saetze.push("Der Plan wird jetzt mit dem Wiedereinstieg neu aufgebaut; das dauert ein paar Minuten.");
    }
  } catch (err) {
    // Die Planpflege holt beides nach (setzeKrankheitDurch, planRefreshNeed).
    console.error(`log_health_metric ${userId}: Plan folgt der Krankheit nicht sofort:`, err);
  }
  return saetze.join(" ");
}
