// Der Plan wird gegen die Realitaet gegengelesen, BEVOR der Athlet ihn glaubt.
//
// ── WARUM ────────────────────────────────────────────────────────────────────
// Abschnitt 6 nennt als Abschluss jeder Plan-Erstellung einen Sanity-Check:
// "Beides muss uebereinstimmen, bevor ein Plan als fertig gilt." Der Grund ist
// praktisch, nicht formal — ein Modell kann eine Zone korrekt AUSRECHNEN und
// trotzdem eine Zahl ausgeben, die der Athlet seit Monaten nicht laeuft. Genau
// das war der gemeldete Fehler.
//
// lib/trainingsRealitaet.ts stellt dem Modell die Wirklichkeit VOR der
// Erstellung hin. Diese Datei prueft DANACH, ob es sie benutzt hat. Beides
// zusammen, weil ein Prompt eine Bitte ist und eine Rechnung eine Aussage.
//
// ── LESEZEIT, NICHT SPEICHERZEIT ─────────────────────────────────────────────
// Die Befunde werden NICHT in die Datenbank geschrieben, sondern bei jedem
// Aufruf neu gerechnet — dieselbe Entscheidung wie beim Soll-Ist-Abgleich
// (getPlanAdherence). Ein gespeicherter Befund waere ab der naechsten
// synchronisierten Einheit veraltet, muesste invalidiert werden, und genau
// solche Invalidierungen sind in diesem Projekt schon mehrfach vergessen
// worden. Ausserdem gilt die Pruefung so sofort auch fuer Plaene, die vor
// diesem Code entstanden sind.
//
// ── WAS DIESE DATEI NICHT TUT ────────────────────────────────────────────────
// Sie korrigiert nichts. Ein Befund heisst "das passt nicht zusammen", nicht
// "der Plan ist falsch": eine bewusste Steigerung nach einer Pause, ein
// Trainingslager oder ein Wettkampf-Taper sehen von aussen wie ein Ausreisser
// aus. Automatisch nachzubessern hiesse, die Abwaegung zu ueberschreiben, die
// das Modell aus Wettkampf, Lager, Testwoche und Ueberlastung gerade getroffen
// hat. Deshalb: berichten, nicht mutieren.

import { classifySport, type SportBucket } from "./trainingLoad";
import { formatPace } from "./analyticsShaping";
import type { Band, TrainingsRealitaet } from "./trainingsRealitaet";

export type Befund = {
  /** Womit der Athlet den Befund verknuepfen kann. */
  datum?: string;
  art: "tempo" | "puls" | "volumen" | "dauer" | "struktur";
  /** Eine Zeile im Klartext, ohne Fachjargon. */
  text: string;
  /** Wie deutlich es abweicht: "hinweis" ist eine Auffaelligkeit, "warnung" ein klarer Widerspruch. */
  stufe: "hinweis" | "warnung";
};

export type PruefbarerTag = {
  date: string;
  title: string;
  detail: string;
  durationMin?: number | null;
  sessionTyp?: string | null;
  watchSport?: string | null;
};

/**
 * Ab wann ein Zielband als Widerspruch gilt.
 *
 * Abschnitt 6 nennt "mehr als 10-15 %". Der untere Wert erzeugt einen Hinweis,
 * der obere eine Warnung — eine einzige Schwelle wuerde entweder zu viel
 * Rauschen oder zu wenig Signal liefern.
 */
const TOLERANZ_HINWEIS = 0.1;
const TOLERANZ_WARNUNG = 0.15;

/**
 * Wochenvolumen: die Progressionsregel erlaubt +10 %.
 *
 * Bewusst grosszuegiger geprueft (+25 % Hinweis, +40 % Warnung): die reale
 * Zahl ist ein Durchschnitt ueber acht Wochen und enthaelt Ruhewochen,
 * Krankheit und Ferien. Wer sie als harte Obergrenze naehme, wuerde nach jeder
 * Pause jede normale Wiederaufnahme anschlagen lassen.
 */
const VOLUMEN_HINWEIS = 1.25;
const VOLUMEN_WARNUNG = 1.4;

/**
 * Laengste Einheit gegen die bisher laengste.
 *
 * Die 30 % sind bewusst mehr als die Wochen-Progression: eine einzelne lange
 * Einheit steigert man in groesseren Schritten als das Gesamtvolumen. Ab 60 %
 * ist es keine Progression mehr, sondern ein Sprung ins Unbekannte — und der
 * Longrun ist die Einheit, bei der genau das am haeufigsten schiefgeht.
 */
const DAUER_HINWEIS = 1.3;
const DAUER_WARNUNG = 1.6;

/** Unter dieser Dauer sagt eine Einzeleinheit nichts ueber Progression. */
const MIN_RELEVANTE_DAUER = 30;

/**
 * Pace-Angaben aus dem Freitext.
 *
 * Verlangt ausdruecklich die Einheit (min/km oder /km) — ohne sie waere jedes
 * "6x800" und jede Uhrzeit ein Treffer. Ein Band ("4:30-4:45 min/km") liefert
 * beide Werte, eine Einzelangabe nur einen.
 */
function paceAus(text: string): number[] {
  const werte: number[] = [];
  const re = /(\d{1,2}):(\d{2})(?:\s*(?:-|–|—|bis)\s*(\d{1,2}):(\d{2}))?\s*(?:min\s*\/\s*km|\/\s*km)/gi;
  for (const m of text.matchAll(re)) {
    werte.push(Number(m[1]) + Number(m[2]) / 60);
    if (m[3]) werte.push(Number(m[3]) + Number(m[4]) / 60);
  }
  return werte.filter((v) => v > 2 && v < 15);
}

/**
 * Pulsangaben aus dem Freitext.
 *
 * Nur BAENDER ("130-150 bpm"), keine Einzelwerte: ein einzelner Puls im Text
 * ist haeufiger eine Schwellenangabe oder ein Rueckblick als ein Ziel, und ein
 * falscher Treffer waere hier besonders irrefuehrend.
 */
function pulsAus(text: string): number[] {
  const werte: number[] = [];
  const re = /(\d{2,3})\s*(?:-|–|—|bis)\s*(\d{2,3})\s*(?:bpm|S\/min|Schlaege|Schläge|Puls)/gi;
  for (const m of text.matchAll(re)) {
    werte.push(Number(m[1]), Number(m[2]));
  }
  return werte.filter((v) => v >= 60 && v <= 220);
}

/**
 * Intensitaetsband aus dem Session-Typ.
 *
 * Muss zur Einteilung in lib/trainingsRealitaet.ts passen, sonst vergleicht
 * die Pruefung Aepfel mit Birnen: dort trennt der Ø-Puls gegen die Schwelle,
 * hier der deklarierte Typ. Beide meinen dasselbe — "wie hart war/wird das".
 * Kraft, Ruhe, Fix und Wettkampf haben keine vergleichbare Pace und fallen
 * bewusst ganz heraus.
 */
function bandAusTyp(typ: string | null | undefined): Band | null {
  if (typ === "z1z2") return "locker";
  if (typ === "schwelle") return "moderat";
  if (typ === "hit") return "hart";
  return null;
}

function sportAus(tag: PruefbarerTag): SportBucket {
  if (tag.watchSport === "running") return "run";
  if (tag.watchSport === "cycling") return "ride";
  if (tag.watchSport === "swimming") return "swim";
  return classifySport(tag.title);
}

const abweichung = (soll: number, ist: number) => Math.abs(soll - ist) / ist;

/**
 * Der eigentliche Abgleich.
 *
 * `realitaet` darf leer sein — dann gibt es schlicht nichts zu vergleichen und
 * die Funktion liefert eine leere Liste. Ein Athlet ohne Trainingshistorie
 * bekommt also keine Befunde statt falscher.
 */
export function pruefePlan(plan: PruefbarerTag[], realitaet: TrainingsRealitaet): Befund[] {
  const befunde: Befund[] = [];
  if (realitaet.einheiten === 0) return befunde;

  const gruppe = (sport: SportBucket, band: Band) =>
    realitaet.gruppen.find((g) => g.sport === sport && g.band === band);

  // ── 1. Zielbaender gegen die realen Mediane ───────────────────────────────
  for (const tag of plan) {
    const band = bandAusTyp(tag.sessionTyp);
    if (!band) continue;
    const sport = sportAus(tag);
    const g = gruppe(sport, band);
    if (!g) continue;
    const text = `${tag.title} ${tag.detail}`;

    if (g.medianPace) {
      // Der Wert, der am WEITESTEN daneben liegt, entscheidet: ein Band, dessen
      // eine Haelfte passt und dessen andere um 30 % danebenliegt, ist trotzdem
      // falsch gesetzt.
      const paces = paceAus(text);
      const schlimmster = paces.reduce<number | null>(
        (m, p) => (m === null || abweichung(p, g.medianPace!) > abweichung(m, g.medianPace!) ? p : m),
        null,
      );
      if (schlimmster !== null) {
        const d = abweichung(schlimmster, g.medianPace);
        if (d > TOLERANZ_HINWEIS) {
          befunde.push({
            datum: tag.date,
            art: "tempo",
            stufe: d > TOLERANZ_WARNUNG ? "warnung" : "hinweis",
            text: `${tag.title}: Zieltempo ${formatPace(schlimmster)}, real laeufst du in dieser Intensitaet aber ${formatPace(g.medianPace)} (${g.anzahl} Einheiten).`,
          });
        }
      }
    }

    if (g.medianHf) {
      const pulse = pulsAus(text);
      const schlimmster = pulse.reduce<number | null>(
        (m, p) => (m === null || abweichung(p, g.medianHf!) > abweichung(m, g.medianHf!) ? p : m),
        null,
      );
      if (schlimmster !== null) {
        const d = abweichung(schlimmster, g.medianHf);
        if (d > TOLERANZ_HINWEIS) {
          befunde.push({
            datum: tag.date,
            art: "puls",
            stufe: d > TOLERANZ_WARNUNG ? "warnung" : "hinweis",
            text: `${tag.title}: Zielpuls ${schlimmster} bpm, real liegst du in dieser Intensitaet bei ${g.medianHf} bpm.`,
          });
        }
      }
    }
  }

  // ── 2. Wochenvolumen ──────────────────────────────────────────────────────
  // Kalenderwochen, nicht 7er-Bloecke ab heute: der Athlet denkt und plant in
  // Wochen, und die reale Zahl ist ebenfalls ein Wochenwert.
  const wochen = new Map<string, number>();
  for (const tag of plan) {
    if (!tag.durationMin) continue;
    const key = kalenderwoche(tag.date);
    // Ein unlesbares Datum kommt aus der Datenbank, nicht aus dem Code — und
    // diese Funktion laeuft beim Rendern von /plan. Ein Wurf hier waere eine
    // Fehlerseite statt eines Plans, wegen einer Nebenrechnung. Der Tag faellt
    // aus der Volumen-Summe, alles andere bleibt.
    if (!key) continue;
    wochen.set(key, (wochen.get(key) ?? 0) + tag.durationMin);
  }
  if (realitaet.minutenProWoche > 0) {
    for (const [key, minuten] of wochen) {
      const faktor = minuten / realitaet.minutenProWoche;
      if (faktor > VOLUMEN_HINWEIS) {
        befunde.push({
          art: "volumen",
          stufe: faktor > VOLUMEN_WARNUNG ? "warnung" : "hinweis",
          text: `Woche ab ${key}: ${Math.round(minuten)} Min geplant, real trainierst du ${realitaet.minutenProWoche} Min/Woche — das sind ${Math.round((faktor - 1) * 100)} % mehr.`,
        });
      }
    }
  }

  // ── 3. Laengste Einheit ───────────────────────────────────────────────────
  if (realitaet.laengsteEinheitMin >= MIN_RELEVANTE_DAUER) {
    const laengste = plan.reduce<PruefbarerTag | null>(
      (m, t) => ((t.durationMin ?? 0) > (m?.durationMin ?? 0) ? t : m),
      null,
    );
    const dauer = laengste?.durationMin ?? 0;
    if (dauer >= MIN_RELEVANTE_DAUER) {
      const faktor = dauer / realitaet.laengsteEinheitMin;
      if (faktor > DAUER_HINWEIS) {
        befunde.push({
          datum: laengste!.date,
          art: "dauer",
          stufe: faktor > DAUER_WARNUNG ? "warnung" : "hinweis",
          text: `${laengste!.title}: ${dauer} Min geplant, deine bisher laengste Einheit waren ${realitaet.laengsteEinheitMin} Min.`,
        });
      }
    }
  }

  return befunde;
}

/**
 * Montag der Kalenderwoche, in der das Datum liegt. null bei unlesbarem Datum.
 *
 * Reine Datums-Arithmetik auf 12:00 UTC, damit die beiden Zeitumstellungen im
 * Jahr die Woche nicht verschieben — dieselbe Vorsichtsmassnahme wie in
 * lib/time.ts.
 */
function kalenderwoche(iso: string): string | null {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  // getUTCDay(): 0 = Sonntag. Der Montag liegt also (tag+6)%7 Tage zurueck.
  const zurueck = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - zurueck);
  return d.toISOString().slice(0, 10);
}

/** Eine Zeile fuers Log — genug, um einen Fehlschlag spaeter zuzuordnen. */
export function befundeZeile(befunde: Befund[]): string {
  if (befunde.length === 0) return "Sanity-Check: keine Auffaelligkeiten.";
  const warnungen = befunde.filter((b) => b.stufe === "warnung").length;
  return `Sanity-Check: ${befunde.length} Befunde (${warnungen} Warnungen) — ${befunde.map((b) => b.text).join(" | ")}`;
}
