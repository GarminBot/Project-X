// Was aus der Aufzeichnung EINER Einheit gelesen wird: ihre Kennung, die
// Selbsteinschaetzung auf der Uhr und die Zeilen fuer den Coach (Zonen, Runden,
// das Urteil der Uhr).
//
// Das Detail selbst (activities.garminDetail) schreiben andere: lib/garminFit.ts
// aus Garmins Aufzeichnung, lib/corosFit.ts und die Sync-App. Es aendert sich nach
// dem Training nie wieder, deshalb steht es an der Einheit und wird nie neu geholt.
//
// NICHT dabei: eine 80/20-Kontrolle. Die Zonenminuten tragen sie nicht: sie
// liegen nur je Zonennummer vor, und eine Aufteilung INNERHALB der Zone, die die
// Schwelle ueberspannt, ist daraus nicht rekonstruierbar.

import type { GarminActivityDetail } from "@/db/schema";
import { formatTempo } from "./analyticsShaping";
import { temperaturDerEinheit } from "./wetterPlausibel";

const zahl = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * Garmins Aktivitaets-ID aus unserer externalId. Abgelegt wird sie als
 * `garmin-<id>` (lib/garminPushDaten.ts) — ohne das Praefix waere sie nicht
 * von einer Strava-ID unterscheidbar.
 */
export function garminAktivitaetsId(externalId: string | null | undefined): string | null {
  if (!externalId) return null;
  const roh = externalId.startsWith("garmin-") ? externalId.slice("garmin-".length) : externalId;
  return /^\d+$/.test(roh) ? roh : null;
}

/** Krafteinheit? */
export function istKraftEinheit(typ: string | null | undefined): boolean {
  const t = (typ ?? "").toLowerCase();
  return t.includes("strength") || t.includes("kraft") || t.includes("gym") || t.includes("weight");
}

/**
 * Selbsteinschaetzung von der Uhr.
 *
 * Nach einer Einheit fragt die Uhr optional "Wie war die Anstrengung?"
 * (Skala 1-10) und "Wie fuehltest du dich?" (fuenf Smileys). Bis zum 30.08. las
 * das niemand: RPE und Empfinden kamen ausschliesslich aus dem Chat
 * (log_training 'rate'). Dabei ist genau dieser Wert das dritte
 * Injury-Risk-Kriterium (Abschnitt 5.3) und speist den RPE-Trend in
 * lib/overload.ts.
 *
 * SKALEN: die Anstrengung kommt als 10-100 (angezeigte Skala x 10), das Gefuehl
 * als 0/25/50/75/100 fuer die fuenf Smileys. Ein Wert im Band 1-9 wird
 * unveraendert uebernommen. Fehlt die Eingabe, bleiben beide null — der
 * Normalfall.
 */
const GEFUEHL_LABELS: [number, string][] = [
  [88, "sehr stark"],
  [63, "stark"],
  [38, "normal"],
  [13, "schwach"],
  [0, "sehr schwach"],
];

export function leseSelbstEinschaetzung(roh: { rpe?: unknown; gefuehl?: unknown }): { rpe: number | null; gefuehl: string | null } {
  const rpeRoh = zahl(roh.rpe);
  let rpe: number | null = null;
  if (rpeRoh != null) {
    // 0 heisst "keine Angabe"; ab 10 ist es Garmins x10-Skala (10–100). Was danach
    // nicht in 1-10 liegt, ist ein fremdes Feld — lieber kein Wert als ein falscher.
    //
    // AB 10, NICHT UEBER 10: Garmins Rohwert 10 heisst RPE 1. Bis zum 15.11.2026
    // teilte die Zeile erst ueber 10, und ein "1" auf der Uhr wurde RPE 10 — bei acht
    // lockeren Einheiten in der Produktion (Puls 95–142). Der Coach hielt es den
    // Athleten als Fehleingabe vor ("10/10 passt nicht zu einem lockeren Tritt").
    // Eine 1–9 kommt von Garmin nie; als schon unskalierter Wert bleibt sie stehen.
    const skaliert = rpeRoh >= 10 ? rpeRoh / 10 : rpeRoh;
    if (skaliert >= 1 && skaliert <= 10) rpe = Math.round(skaliert);
  }
  const feelRoh = zahl(roh.gefuehl);
  let gefuehl: string | null = null;
  if (feelRoh != null && feelRoh >= 0 && feelRoh <= 100) {
    gefuehl = GEFUEHL_LABELS.find(([min]) => feelRoh >= min)?.[1] ?? null;
  }
  return { rpe, gefuehl };
}

/**
 * Eine Zeile fuer den Coach-Kontext: die Zonen-Aufteilung der letzten Einheit.
 *
 * ── WAS SIE SAGT, UND WAS NICHT ─────────────────────────────────────────
 * Hier stand frueher, die Zeile mache die 80/20-Regel pruefbar, und sie gab
 * dafuer einen Prozentwert aus (Z1+Z2 = locker). Beides ist gestrichen.
 *
 * Garmins Zonennummern kommen aus der Einteilung auf dem GERAET des Athleten.
 * Wir speichern davon nur die Nummer und die Minuten — die Grenzen standen
 * nirgends. Ob Garmins Z2/Z3-Grenze mit der ersten Schwelle zusammenfaellt,
 * auf die sich die 80/20-Regel bezieht, ist damit unbekannt. Unser eigenes
 * Zonenmodell rechnet in Prozent der LTHR und kommt fast sicher woanders raus.
 *
 * Ein zu niedrig gemeldeter Locker-Anteil haette einen korrekt polarisiert
 * trainierenden Athleten aufgefordert, noch lockerer zu laufen. Deshalb
 * stehen jetzt die MINUTEN und die GRENZEN da — Fakten, aus denen der Coach
 * bei Bedarf selbst schliessen kann — und kein Urteil.
 *
 * Bewusst NUR diese eine Zeile aus dem ganzen Detail. Alles Uebrige gehoert
 * in die Datenbank, auf /analytics und ins Live-Werkzeug, nicht in einen
 * Prompt, der bei JEDER Nachricht bezahlt wird.
 */
export function renderZonenZeile(
  detail: GarminActivityDetail | null | undefined,
  titel?: string | null,
  datum?: string | null,
): string {
  const zonen = detail?.zonenMinuten;
  if (!zonen?.length) return "";
  const gesamt = zonen.reduce((s, z) => s + z.minuten, 0);
  if (gesamt < 5) return "";
  // Mit Grenzen, wo sie vorliegen: eine bpm-Angabe kann nicht als
  // physiologische Schwelle missverstanden werden, eine Zonennummer schon.
  // Altbestand ohne Grenzen rendert weiterhin nur die Minuten.
  const teile = zonen.map((z) => {
    const bereich =
      z.von != null && z.bis != null
        ? ` ${z.von}-${z.bis}`
        : z.von != null
          ? ` ab ${z.von}`
          : "";
    return `Z${z.zone}${bereich} ${z.minuten}`;
  });
  const einheit = zonen.find((z) => z.einheit)?.einheit;
  // Das DATUM gehoert dazu, nicht nur der Titel: gerendert wird die neueste
  // Einheit MIT Detail, und das muss nicht die neueste Einheit sein. Schlaegt
  // der Detailabruf der tatsaechlich letzten Einheit fehl, beschriebe die
  // Zeile sonst eine aeltere als "letzte" — acht Zeichen gegen eine falsche
  // Zuordnung sind ein guter Tausch.
  const kennung = [datum, titel].filter(Boolean).join(", ");
  // KEIN abgeleiteter Locker-Anteil mehr — siehe der Kommentar oben.
  const zusatz = einheit ? ` ${einheit} (Garmins Geraeteeinteilung)` : " Min (Garmins Geraeteeinteilung, nicht LIT/HIT nach Abschnitt 2)";
  return `- Garmin-Zonen letzte Einheit${kennung ? ` (${kennung})` : ""}: ${teile.join(", ")}${zusatz}`;
}

/**
 * Garmins EIGENE Beurteilung der letzten Einheit, plus die zwei Zahlen, die
 * ein scheinbar schlechtes Tempo erklaeren.
 *
 * WARUM DAS DAZUGEHOERT: Der Trainingseffekt ist Garmins Urteil ueber genau
 * diese Einheit, gerechnet aus der Rohaufzeichnung der Uhr — dieselbe Klasse
 * wie der Trainingsstatus, den der System-Prompt bereits ueber unsere eigene
 * Schaetzung stellt. Er trennt ausserdem einen Intervall- von einem Dauerlauf
 * (anaerober Anteil), was aus Distanz und Dauer allein nicht hervorgeht.
 * Hoehenmeter und Hitze sind die haeufigsten Gruende, warum eine Einheit
 * langsamer war als geplant — ohne sie liest der Coach ein Formtief in etwas
 * hinein, das schlicht ein Berg bei 31 Grad war.
 *
 * Bewusst EINE Zeile und nur fuer die neueste Einheit: jede Zeile hier wird
 * bei jeder Nachricht bezahlt. Runden, Kalorien und Kraftsaetze bleiben
 * draussen — die holt das Live-Werkzeug auf Nachfrage.
 */
export function renderEinheitUrteil(
  detail: GarminActivityDetail | null | undefined,
  /** Datum, Typ und Titel, wo sie da sind: das Wetter gilt nicht unter Dach (lib/wetterPlausibel.ts). */
  einheit: { date?: string | null; type?: string | null; title?: string | null } = {},
): string {
  if (!detail) return "";
  const teile: string[] = [];
  const te = detail.trainingseffektAerob;
  const teAn = detail.trainingseffektAnaerob;
  // Garmins Skala ist 1.0-5.0; 0 heisst "nicht bewertet", nicht "keine Wirkung".
  if (te != null && te > 0) {
    teile.push(`Trainingseffekt aerob ${te.toFixed(1)}/5`);
    if (teAn != null && teAn > 0) teile.push(`anaerob ${teAn.toFixed(1)}/5`);
  }
  if (detail.maxHr != null) teile.push(`Max-Puls ${detail.maxHr} bpm`);
  if (detail.hoehenmeter != null && detail.hoehenmeter >= 50) teile.push(`${detail.hoehenmeter} Hm`);
  // Wetter nur, wenn es die Einheit wirklich beeinflusst hat.
  const t = temperaturDerEinheit({ ...einheit, garminDetail: detail });
  if (t != null && (t >= 25 || t <= 2)) teile.push(`${t}°C`);
  return teile.length ? `- Urteil der Uhr zur letzten Einheit: ${teile.join(", ")}` : "";
}

/**
 * Die Runden einer Einheit als EINE Prompt-Zeile — fuer die Bewertung nach
 * dem Training.
 *
 * Der Soll-Ist-Abgleich einer Intervall-Einheit. Bis zum 30.08. erreichten die
 * Runden keinen einzigen Prompt: der Coach bewertete ein
 * Intervalltraining, ohne die Intervalle je zu sehen — ob die 6x800 getroffen
 * wurden, stand nur in der Datenbank.
 *
 * Tempo ueber formatTempo, weil die Einheit an der Sportart haengt (die
 * 55-km/h-Lehre: eine Rad-Pace in min/km liest niemand richtig). Eine
 * einzelne Runde traegt nichts (das ist die Gesamtzeit), und ueber dem Deckel
 * wird gekappt statt geflutet — ein Marathon mit Autolap hat 42 Runden.
 */
const RUNDEN_MAX_IM_PROMPT = 16;

export function renderRunden(detail: GarminActivityDetail | null | undefined, typ?: string | null): string {
  const runden = detail?.runden ?? [];
  if (runden.length < 2) return "";
  const mmss = (s: number) => {
    const r = Math.round(s);
    const h = Math.floor(r / 3600);
    const m = Math.floor((r % 3600) / 60);
    const rest = String(r % 60).padStart(2, "0");
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
  };
  const teile = runden.slice(0, RUNDEN_MAX_IM_PROMPT).map((r, i) => {
    const stueck: string[] = [];
    // Ab ~950 m als Kilometer: "1.00 km" liest sich besser als "1003 m",
    // waehrend ein 400er-Intervall als "400 m" stehen bleibt.
    if (r.distanzM != null && r.distanzM > 0)
      stueck.push(r.distanzM >= 950 ? `${(r.distanzM / 1000).toFixed(2)} km` : `${Math.round(r.distanzM)} m`);
    if (r.sekunden != null && r.sekunden > 0) stueck.push(mmss(r.sekunden));
    if (r.paceMinProKm != null && r.paceMinProKm > 0) {
      const tempo = formatTempo(r.paceMinProKm, typ ?? "");
      if (tempo) stueck.push(tempo);
    }
    if (r.puls != null && r.puls > 0) stueck.push(`${Math.round(r.puls)} bpm`);
    return `${i + 1}. ${stueck.join(", ")}`;
  });
  const rest = runden.length > RUNDEN_MAX_IM_PROMPT ? ` (+${runden.length - RUNDEN_MAX_IM_PROMPT} weitere)` : "";
  return `- Runden: ${teile.join(" | ")}${rest}`;
}
