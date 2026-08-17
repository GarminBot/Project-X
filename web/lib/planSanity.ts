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
import { weekdayShortZurich } from "./time";
import type { TrainingSkeleton } from "@/db/schema";
import type { Band, TrainingsRealitaet } from "./trainingsRealitaet";

export type Befund = {
  /** Womit der Athlet den Befund verknuepfen kann. */
  datum?: string;
  art: "tempo" | "puls" | "volumen" | "dauer" | "struktur" | "kontinuitaet";
  /** Eine Zeile im Klartext, ohne Fachjargon. */
  text: string;
  /**
   * "hinweis" ist eine Auffaelligkeit, "warnung" ein klarer Widerspruch.
   *
   * "fehler" gibt es nur fuer EINEN Fall, und das Anforderungsdokument sagt
   * ihn woertlich: fehlt ein bestaetigter Fixtermin in der neu generierten
   * Woche komplett, "ist das ein harter Fehler, kein Grenzfall — Generierung
   * darf in diesem Fall nicht als abgeschlossen gelten". Genau dafuer gibt es
   * planUnvollstaendig() weiter unten.
   */
  stufe: "hinweis" | "warnung" | "fehler";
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
export type PruefKontext = {
  /** Fuer Check 3: die bestaetigte Struktur (R-35). */
  skelett?: TrainingSkeleton | null;
  /** Fuer Check 4: die Woche VOR dem Planungsfenster, aus planned_workouts. */
  vorwoche?: { date: string; durationMin?: number | null; sessionTyp?: string | null }[];
  /**
   * Fuer Check 4: ein nachvollziehbarer Auslöser fuer einen Sprung
   * (Testwoche, Deload, Taper, Lager, Ueberlastung). Ist einer gesetzt, ist
   * eine Abweichung zur Vorwoche BEABSICHTIGT und wird nicht gemeldet.
   */
  wechselGrund?: string | null;
};

export function pruefePlan(
  plan: PruefbarerTag[],
  realitaet: TrainingsRealitaet,
  ctx: PruefKontext = {},
): Befund[] {
  const befunde: Befund[] = [];

  // Die Struktur-Pruefungen brauchen KEINE Trainingshistorie — sie vergleichen
  // den Plan mit einer Vereinbarung, nicht mit gemessenen Werten. Sie laufen
  // deshalb VOR dem Ausstieg unten, sonst faenden sie bei einem neuen Athleten
  // nie statt.
  befunde.push(...pruefeStruktur(plan, ctx));
  befunde.push(...pruefeKontinuitaet(plan, ctx));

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
 * Check 3: Session-Typ-Verteilung gegen das Trainingsskelett (R-35).
 *
 * Das Anforderungsdokument ist hier ungewoehnlich deutlich: fehlt ein
 * bestaetigter Fixtermin in der neu generierten Woche komplett, "ist das ein
 * harter Fehler, kein Grenzfall". Deshalb `stufe: "fehler"` statt "warnung" —
 * und deshalb prueft es PRO WOCHE, nicht pro Fenster: ein Termin, der in Woche
 * eins steht und in Woche zwei fehlt, ist genau der gemeldete Praxisfall.
 *
 * Eine Ausschlussregel ("freitags nie Schwelle") ist dagegen eine Warnung: der
 * Tag hat stattgefunden, nur mit der falschen Intensitaet.
 */
function pruefeStruktur(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const s = ctx.skelett;
  if (!s) return [];
  const befunde: Befund[] = [];

  // Nach Kalenderwoche gruppieren; eine angeschnittene Woche zaehlt nicht mit,
  // sonst meldet jeder Planungsstart am Mittwoch alle Mo/Di als "fehlend".
  const wochen = new Map<string, PruefbarerTag[]>();
  for (const tag of plan) {
    const key = kalenderwoche(tag.date);
    if (!key) continue;
    (wochen.get(key) ?? wochen.set(key, []).get(key)!).push(tag);
  }

  // Die Raender des Planungsfensters. Sie entscheiden, ob ein fehlender Tag
  // eine AUSLASSUNG ist oder einfach ausserhalb des geplanten Zeitraums liegt.
  const daten = plan.map((t) => t.date).sort();
  const erster = daten[0];
  const letzter = daten[daten.length - 1];

  for (const [woche, tage] of wochen) {
    for (const e of s.eintraege) {
      if (e.rolle !== "fix") continue;

      // WICHTIG — hier stand vorher `if (!tageImPlan.has(e.tag)) continue`,
      // also genau die Umkehrung dessen, was die Regel leisten soll: fehlte
      // der fixe Dienstag KOMPLETT, wurde nichts gemeldet; gemeldet wurde nur,
      // wenn der Tag existierte und falsch belegt war. Der schwerere Fall —
      // der Termin ist ersatzlos verschwunden — fiel damit durch, und das ist
      // genau der vom Athleten gemeldete Fall ("Social Ride fiel nach einer
      // Woche weg"). Im Browser-Testat aufgefallen, nicht im Unit-Test: dort
      // lag der Tag immer im Plan.
      //
      // Der urspruengliche Zweck des Guards bleibt erhalten, nur praeziser:
      // eine angeschnittene Woche soll nicht ihre Tage VOR dem Planungsstart
      // als fehlend melden. Entscheidend ist also das DATUM im Fenster, nicht
      // ob eine Planzeile existiert.
      const tagesDatum = datumImWochentag(woche, e.tag);
      if (!tagesDatum || tagesDatum < erster || tagesDatum > letzter) continue;

      const anDemTag = tage.filter((t) => weekdayShortZurich(t.date) === e.tag);
      const abgedeckt = anDemTag.some(
        (t) => t.sessionTyp === "fix" || t.sessionTyp === "wettkampf" || passtZumHinweis(t, e.hinweis),
      );
      if (!abgedeckt) {
        befunde.push({
          datum: tagesDatum,
          art: "struktur",
          stufe: "fehler",
          text:
            anDemTag.length === 0
              ? `${e.hinweis ?? "Fester Termin"} (${e.tag}, ${tagesDatum}) fehlt im Plan — der Termin ist fest vereinbart und darf nicht wegfallen.`
              : `${e.hinweis ?? "Fester Termin"} (${e.tag}) fehlt in der Woche ab ${woche} — der Termin ist fest vereinbart und darf nicht wegfallen.`,
        });
      }
    }

    for (const a of s.ausschluesse ?? []) {
      const verletzt = tage.filter((t) => weekdayShortZurich(t.date) === a.tag && HARTE_TYPEN.has(t.sessionTyp ?? ""));
      for (const t of verletzt) {
        befunde.push({
          datum: t.date,
          art: "struktur",
          stufe: "warnung",
          text: `${t.title} am ${a.tag} (${t.date}): an diesem Tag war "keine harte Einheit" vereinbart.`,
        });
      }
    }
  }
  return befunde;
}

const HARTE_TYPEN: ReadonlySet<string> = new Set(["hit", "schwelle"]);

/** Deckt der Titel den vereinbarten Termin ab? Nur der Titel, nicht die Prosa. */
function passtZumHinweis(tag: PruefbarerTag, hinweis: string | undefined): boolean {
  if (!hinweis) return false;
  const wort = hinweis.toLowerCase().split(/[\s,(]/)[0];
  return wort.length >= 4 && tag.title.toLowerCase().includes(wort);
}

/**
 * Check 4: die neue Zyklus-Woche gegen die vorherige.
 *
 * "Sprunghafte, unbegruendete Aenderungen zur Vorwoche erkennen — nur bei
 * nachvollziehbarem Auslöser abweichen, sonst Kontinuitaet wahren."
 *
 * Bewusst nur ZWEI grobe Groessen (Umfang und Anzahl Einheiten): eine feinere
 * Pruefung wuerde jede normale Umverteilung anschlagen lassen, und der Plan
 * SOLL sich von Woche zu Woche unterscheiden — nur nicht sprunghaft.
 */
function pruefeKontinuitaet(plan: PruefbarerTag[], ctx: PruefKontext): Befund[] {
  const vor = ctx.vorwoche ?? [];
  if (vor.length === 0) return [];
  // Ein bekannter Auslöser macht den Sprung zur Absicht — dann ist die
  // Abweichung das gewuenschte Verhalten, nicht ein Befund.
  if (ctx.wechselGrund) return [];

  // Die erste VOLLSTAENDIGE Woche des Fensters. Eine angeschnittene taugt nicht
  // zum Vergleich — sie ist per Konstruktion kleiner.
  const wochen = new Map<string, PruefbarerTag[]>();
  for (const t of plan) {
    const key = kalenderwoche(t.date);
    if (!key) continue;
    (wochen.get(key) ?? wochen.set(key, []).get(key)!).push(t);
  }
  const ersteVolle = [...wochen.entries()].sort(([a], [b]) => a.localeCompare(b)).find(([, t]) => t.length >= 5);
  if (!ersteVolle) return [];
  const [woche, tage] = ersteVolle;

  const minutenNeu = tage.reduce((s, t) => s + (t.durationMin ?? 0), 0);
  const minutenAlt = vor.reduce((s, t) => s + (t.durationMin ?? 0), 0);
  const einheitenNeu = tage.filter((t) => (t.durationMin ?? 0) > 0).length;
  const einheitenAlt = vor.filter((t) => (t.durationMin ?? 0) > 0).length;

  const befunde: Befund[] = [];
  if (minutenAlt > 0) {
    const faktor = minutenNeu / minutenAlt;
    // +/- 40 %: die Progressionsregel erlaubt +10 %, eine Deload-Woche nimmt
    // 30-35 % weg (R-02). Erst darueber ist es ein Sprung ohne Erklaerung.
    if (faktor > 1.4 || faktor < 0.6) {
      befunde.push({
        art: "kontinuitaet",
        stufe: "warnung",
        text: `Woche ab ${woche}: ${Math.round(minutenNeu)} Min gegenüber ${Math.round(minutenAlt)} Min in der Vorwoche — ${Math.round((faktor - 1) * 100)} %, ohne erkennbaren Auslöser (kein Test, kein Deload, kein Taper).`,
      });
    }
  }
  if (Math.abs(einheitenNeu - einheitenAlt) >= 3) {
    befunde.push({
      art: "kontinuitaet",
      stufe: "hinweis",
      text: `Woche ab ${woche}: ${einheitenNeu} Einheiten gegenüber ${einheitenAlt} in der Vorwoche.`,
    });
  }
  return befunde;
}

/**
 * Gilt die Generierung als abgeschlossen?
 *
 * Woertlich aus dem Anforderungsdokument (§6, Check 3): bei einem fehlenden
 * bestaetigten Fixtermin "darf die Generierung nicht als abgeschlossen gelten".
 */
export function planUnvollstaendig(befunde: Befund[]): boolean {
  return befunde.some((b) => b.stufe === "fehler");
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

/**
 * Das Datum eines Wochentags innerhalb der Woche, die am `montag` beginnt.
 *
 * Reine Datums-Arithmetik ueber Date.UTC — die Zeitumstellungen duerfen hier
 * nicht durchschlagen (dieselbe Regel wie in lib/time.ts).
 */
function datumImWochentag(montagIso: string, tag: string): string | null {
  const i = WOCHENTAGE_KURZ.indexOf(tag);
  if (i < 0) return null;
  const [j, m, t] = montagIso.split("-").map(Number);
  if (!j || !m || !t) return null;
  return new Date(Date.UTC(j, m - 1, t + i)).toISOString().slice(0, 10);
}

/** Montag zuerst — passend zu `kalenderwoche`, das auf den Montag normiert. */
const WOCHENTAGE_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Eine Zeile fuers Log — genug, um einen Fehlschlag spaeter zuzuordnen. */
export function befundeZeile(befunde: Befund[]): string {
  if (befunde.length === 0) return "Sanity-Check: keine Auffaelligkeiten.";
  const warnungen = befunde.filter((b) => b.stufe === "warnung").length;
  return `Sanity-Check: ${befunde.length} Befunde (${warnungen} Warnungen) — ${befunde.map((b) => b.text).join(" | ")}`;
}
