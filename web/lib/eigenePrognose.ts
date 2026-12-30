// Eigene Wettkampfprognose — gerechnet aus den Laeufen des Athleten, fuer
// alle, deren Uhr keine liefert (und zum Vergleich neben Garmins Zahl).
//
// ── WARUM ES SIE GIBT ──────────────────────────────────────────────────────
// Am 15.09.2026 war entschieden: nur Garmins Zahl, keine eigene Schaetzung
// daneben (lib/prognoseVerlauf.ts). Am 23.09.2026 hat der Betreiber das
// ueberstimmt: wer keine Garmin-Prognose hat (aeltere Uhr, nur Strava),
// sah eine leere Ansicht, und Strava gibt seine Zahl nicht heraus. Der
// Einwand von damals ("zwei Kurven verschiedener Herkunft unter derselben
// Ueberschrift") ist geloest, indem die beiden NIE gemeinsam gezeigt werden:
// die Seite schaltet zwischen "Unsere Rechnung" und "Garmin" um, und der
// Coach bekommt beide ausdruecklich getrennt benannt.
//
// ── WARUM GERECHNET UND NICHT VOM MODELL GESCHAETZT ─────────────────────────
// Eine Prognose ist eine Kennzahl: sie muss auf der Seite und im Chat
// dieselbe sein, reproduzierbar, und ein Verlauf ueber 182 Tage muss sich
// ohne 182 Modellaufrufe zeichnen lassen. Entschieden wird trotzdem beim
// Coach — er bekommt die Zahl MIT ihrer Grundlage und kann einordnen
// ("fuer den Marathon fehlt dir der lange Lauf, nicht das Tempo").
//
// ── DAS MODELL, IN VIER SCHRITTEN ──────────────────────────────────────────
// 1. TEMPO-ANKER. Die beste Leistung der letzten 12 Wochen, umgerechnet in
//    einen Leistungswert (VDOT) nach Daniels/Gilbert (1979): Sauerstoff-
//    kosten der Geschwindigkeit geteilt durch den Anteil der VO2max, den man
//    so lange halten kann. Kandidaten sind ganze Laeufe UND zusammen-
//    haengende Rundenfolgen ab 1.5 km — ein 20-Minuten-Test mitten in
//    einem Lauf mit Ein- und Auslaufen steckt nur in den Runden. Verbunden
//    werden Runden nur, wenn sie den Lauf lueckenlos abdecken (sonst fehlen
//    Pausen dazwischen, und ein Intervalltraining saehe aus wie ein Dauerlauf).
//    Ist keine dieser Leistungen hart gelaufen (Puls unter 85 % des
//    Maximalpulses), sagt die Zeit nur "mindestens so schnell". Dann
//    schaetzt der Puls: das Verhaeltnis von Tempo zu Puls in den Laeufen der
//    letzten 30 Tage, nach dem Verfahren von Runalyze ("effektive VO2max").
//    Das ist ungenauer und wird so benannt.
// 2. AUSDAUER-ABSCHLAG. Der Leistungswert unterstellt, dass die Ausdauer
//    fuer die Strecke reicht. Fuer Halbmarathon und Marathon tut sie das bei
//    wenig Umfang nicht. Wie stark gebremst wird, folgt der "Marathonform"
//    von Runalyze (offener Quelltext, BasicEndurance.php und
//    Prognosis/VO2max.php): Wochenkilometer des letzten halben Jahres (2/3)
//    und lange Laeufe der letzten 10 Wochen (1/3), gemessen an Zielen, die
//    mit dem Leistungswert wachsen. Die geforderte Form waechst mit der
//    Distanz (Distanz^1.23 in Prozent): 5 km 7 %, 10 km 17 %, Halbmarathon
//    43 %, Marathon 100 %. Fehlt Form, sinkt der Leistungswert fuer diese
//    Distanz, hoechstens auf 60 %.
// 3. UNTERGRENZE. Wer eine Strecke in den letzten 12 Wochen tatsaechlich
//    gelaufen ist (mindestens 80 % der Distanz), bekommt keine Prognose, die
//    langsamer ist als das, was er gezeigt hat — mit demselben Altersabzug
//    wie der Anker (eine 11 Wochen alte Zeit zaehlt 2.5 % weniger, und der
//    Satz dazu sagt das). Das ist unsere Ergaenzung zu
//    Runalyze: dort drueckt die Marathonform auch einen gerade gelaufenen
//    Halbmarathon unter die eigene Zeit (an Produktionsdaten gesehen: 1:39
//    prognostiziert nach 1:35 gelaufen).
// 4. DECKEL. Runalyzes Faktor darf den Marathon bis auf 60 % des
//    Leistungswerts druecken. Bei wenig Umfang heisst das an echten Daten:
//    Halbmarathon 1:35 gelaufen, Marathon 4:19 prognostiziert — der Faktor
//    2.7 zwischen den beiden entspricht einem Riegel-Exponenten von 1.45,
//    also Gehen ab Kilometer 25. Deshalb wird jede Distanz hoechstens mit
//    dem Exponenten FADE_MAX (1.2) aus der naechstkuerzeren fortgeschrieben.
//    Das ist UNSERE Setzung, und sie hat einen Beleg: 1.2 ist genau der
//    Abfall, den Stravas Prognose fuer einen Laeufer mit 17 km pro Woche und
//    11.6 km als laengstem Lauf zeigt (Fynn, 23.09.2026: HM 1:53:10 ->
//    M 4:21:33). Ausgebildete Laeufer liegen bei 1.06 (Riegel).
//
// ── EIN TEST ZAEHLT WIE EINE LEISTUNG (R-133, 26.12.2026) ──────────────────
// Der letzte Lauftest mit Protokoll (performance_settings.testVerlauf) ist ein eigener
// Kandidat fuer den Tempo-Anker: auf dem Laufband, im Labor oder nur im Chat gemeldet
// steht er in keiner Aufzeichnung. Es gilt der hoehere Wert aus Test und bester Leistung.
// Eine schwache Einheit senkt die Prognose damit nie, und ein Rennen nach dem Test hebt sie.
//
// ── JEDE ZEIT HAT EINE SPANNE ──────────────────────────────────────────────
// (lib/prognoseSpanne.ts). Der Coach nennt die Spanne, und ein Ziel wird an ihr gemessen.
//
// ── GEEICHT, NICHT ANGEPASST ───────────────────────────────────────────────
// Gegen echte Zahlen gehalten (23.09.2026, nur lesend): Fynns Strava-
// Prognose (20:22 / 45:37 / 1:53:10 / 4:21:33) und Garmins Prognose dreier
// Athleten. 5 und 10 km liegen innerhalb weniger Prozent, Halbmarathon
// innerhalb von 6 %. Beim Marathon ist Garmin bei wenig Umfang optimistischer
// (6-8 % nach dem Deckel, ohne ihn waeren es 20 %). Bis auf den Deckel sind
// alle Parameter die veroeffentlichten von Daniels und Runalyze.
//
// Reine Funktionen, keine Datenbank: laden tut lib/eigenePrognoseLaden.ts.

import type { GarminRunde } from "@/db/schema";
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { MANUAL_SOURCE } from "./sourcePriority";
import { spanneUm, tempoText, vollGelaufen, zeitspanneText, type Zeitspanne } from "./prognoseSpanne";
import { PROGNOSE_DISTANZEN, type PrognoseKey, type PrognoseTag } from "./prognoseVerlauf";
import { STARTWERTE } from "./startwerte";
import { formatWert } from "./svgChart";
import { shiftIsoDate } from "./time";
import { classifySport } from "./trainingLoad";

// ── Stellschrauben ─────────────────────────────────────────────────────────

/** Wie weit der Tempo-Anker zurueckschaut: 12 Wochen. */
export const ANKER_TAGE = 84;
/** Bis zu diesem Alter zaehlt eine Leistung voll; danach verliert sie 0.5 % je Woche. */
export const ANKER_VOLL_TAGE = 42;
export const ANKER_ABZUG_JE_WOCHE = 0.005;
/** Runden gelten als lueckenlos, wenn sie Distanz UND Zeit des Laufs bis auf diesen Anteil abdecken. */
export const RUNDEN_TOLERANZ = 0.05;
/**
 * Kuerzeste Leistung, die als Anker taugt: 1.5 km, die kuerzeste Strecke in
 * Daniels' VDOT-Tabellen.
 *
 * Bewusst eine DISTANZ und keine Dauer. Die erste Fassung verlangte 10
 * Minuten — und dann konnte ein SCHNELLERER Lauf die Prognose verschlechtern:
 * 2.4 km in 10:05 war der Anker, in 9:55 verschwand der Test samt seinem
 * Puls, und die Prognose fiel um zwei Minuten (Pruefer, 23.09.2026). Ueber die
 * Distanz bleibt eine Leistung sichtbar, egal wie schnell sie gelaufen ist.
 */
export const MIN_LEISTUNG_KM = 1.5;
/** Die Puls-Schaetzung liest ganze Laeufe erst ab 10 Minuten — darunter hinkt der Puls dem Tempo hinterher. */
export const PULS_MIN_SEK = 600;
/** Ab diesem Anteil am Maximalpuls gilt eine Leistung als hart gelaufen. */
export const HART_AB = 0.85;
/** So viele Laeufe (ab 1 km) braucht es im Anker-Fenster, sonst keine Prognose. */
export const MIN_LAEUFE = 3;
/** Mehr Hoehenmeter je km: Tempo sagt nichts ueber die flache Strecke. */
export const MAX_HOEHENMETER_JE_KM = 20;
/** Tempo-Band einer Laufleistung in min/km — ausserhalb ist es Gehen, Futsal oder ein GPS-Fehler. */
export const TEMPO_BAND: [number, number] = [2.5, 12];
/** Puls-Schaetzung: Fenster (Runalyze: 30 Tage) und Mindestzahl Laeufe. */
export const PULS_TAGE = 30;
export const PULS_MIN_LAEUFE = 2;
/** Marathonform (Runalyze): Fenster fuer Wochenkilometer und lange Laeufe. */
export const WOCHEN_KM_TAGE = 182;
export const WOCHEN_KM_TAGE_MIN = 70;
export const LANG_TAGE = 70;
export const LANG_AB_KM = 13;
export const ANTEIL_WOCHEN_KM = 0.67;
/** Untergrenze: eine gelaufene Strecke ab diesem Anteil der Distanz zaehlt. */
export const BODEN_ANTEIL = 0.8;
/** Groesster Riegel-Exponent zwischen zwei benachbarten Distanzen (Schritt 4 oben). */
export const FADE_MAX = 1.2;
/** Wie weit der gemessene Maximalpuls zurueckschaut. */
export const HFMAX_TAGE = 365;
/** Maximalpuls: ein gemessener Wert darf hoechstens so weit unter der Altersformel liegen. */
export const HFMAX_UNTER_ALTER_MAX = 10;

const DISTANZ_KM: Record<PrognoseKey, number> = {
  race5kSec: 5,
  race10kSec: 10,
  raceHalfSec: 21.0975,
  raceMarathonSec: 42.195,
};

// ── Daniels/Gilbert ────────────────────────────────────────────────────────

/** Sauerstoffkosten (ml/kg/min) bei v Metern pro Minute. */
export function sauerstoffKosten(mProMin: number): number {
  return -4.6 + 0.182258 * mProMin + 0.000104 * mProMin * mProMin;
}

/** Anteil der VO2max, den man `minuten` lang halten kann. */
export function haltbarerAnteil(minuten: number): number {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * minuten) + 0.2989558 * Math.exp(-0.1932605 * minuten);
}

/** Leistungswert (VDOT) einer Leistung — 0, wenn sie ausserhalb jeder Plausibilitaet liegt. */
export function vdotAusLeistung(km: number, sekunden: number): number {
  const min = sekunden / 60;
  if (!(km > 0) || !(min > 0)) return 0;
  const v = (km * 1000) / min;
  if (v < 50 || v > 1000) return 0;
  return sauerstoffKosten(v) / haltbarerAnteil(min);
}

/**
 * Die Zeit (Sekunden), in der `km` bei diesem Leistungswert zu laufen sind — per Halbierung, wie Runalyze.
 * Gesucht wird bis 20 min/km, der Grenze von vdotAusLeistung: mit 12 min/km
 * endete jeder sehr langsame Marathon bei genau 8:26:20, egal wie schnell die
 * 5 km waren (Pruefer, 23.09.2026).
 */
export function zeitFuerVdot(vdot: number, km: number): number {
  let lo = 2 * 60 * km;
  let hi = 20 * 60 * km;
  for (let i = 0; i < 60; i++) {
    const mitte = (lo + hi) / 2;
    if (vdotAusLeistung(km, mitte) > vdot) lo = mitte;
    else hi = mitte;
  }
  return (lo + hi) / 2;
}

/**
 * Leistungswert aus Tempo und Puls (Runalyze, LegacyEffectiveVO2max): der
 * Pulsanteil sagt, welchen Anteil der Geschwindigkeit bei VO2max man gerade
 * laeuft; hochgerechnet auf 100 % ergibt das die VO2max.
 */
export function vdotAusPuls(km: number, sekunden: number, pulsAnteil: number): number {
  const v = (km * 1000) / (sekunden / 60);
  const tempoAnteil = Math.exp((pulsAnteil - 1.00466) / 0.68725);
  return sauerstoffKosten(v / tempoAnteil);
}

/**
 * Faktor auf den Leistungswert je Distanz (Runalyze, Prognosis/VO2max.php):
 * geforderte Form = Distanz^1.23 Prozent; fehlende Form senkt linear, der
 * Faktor bleibt zwischen 0.6 und 1.
 */
export function ausdauerFaktor(km: number, formProzent: number): number {
  const gefordert = Math.pow(km, 1.23);
  return Math.min(1, 0.6 + 0.4 * Math.max(0, 1 - (gefordert - formProzent) / 100));
}

// ── Eingabe ────────────────────────────────────────────────────────────────

/** Eine Einheit, so schlank wie die Rechnung sie braucht (repo.getLaeufeFuerPrognose). */
export type PrognoseLauf = {
  id: string;
  date: string;
  title: string;
  type: string;
  source: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  /** Maximalpuls der Einheit laut Geraet (garmin_detail.maxHr — Garmin, Apple Health, COROS). */
  maxHr: number | null;
  hoehenmeter: number | null;
  runden: GarminRunde[] | null;
};

type Leistung = {
  km: number;
  sek: number;
  puls: number | null;
  /** "ganzer Lauf", "Runde 2", "Runden 3–5". */
  wo: string;
  vdot: number;
};

/** Ein Lauf nach dem Zusammenlegen der Quellen, mit allem Vorgerechneten, das nicht vom Tag abhaengt. */
export type VorbereiteterLauf = {
  date: string;
  title: string;
  km: number;
  sek: number;
  puls: number | null;
  maxHr: number | null;
  /** Hoehenmeter je km klein genug (oder unbekannt): taugt fuer Tempo. */
  flach: boolean;
  /** Die beste Leistung darin (hoechster VDOT) — null, wenn keine taugt. */
  beste: Leistung | null;
  /** Hoechster Puls unter den tauglichen Leistungen — entscheidet "hart gelaufen". */
  hoechsterLeistungsPuls: number | null;
  /** Je Distanz der beste VDOT einer Leistung ab BODEN_ANTEIL der Distanz. */
  boden: Record<PrognoseKey, Leistung | null>;
};

/** Ein Lauftest mit Protokoll als Leistung (lib/fortschrittspfad.ts lauftestsAus). */
export type Lauftest = {
  datum: string;
  /** «20-Minuten-Test», «Laktattest» … */
  label: string;
  km: number;
  sek: number;
  /** Die Schwelle, die der Test ergab, mit der heutigen Umrechnung (min/km). */
  schwellePace: number;
  /** Ist er diese Leistung am Stueck gelaufen? Ein Laktattest misst nur das Tempo. */
  gelaufen: boolean;
};

export type VorbereiteteLaeufe = {
  laeufe: VorbereiteterLauf[];
  /** Geburtsjahr fuer die Altersformel des Maximalpulses. */
  geburtsjahr: number | null;
  /** Die Lauftests mit Protokoll, aelteste zuerst. */
  tests?: readonly Lauftest[];
};

// ── Aufbereiten ────────────────────────────────────────────────────────────

function tempoPlausibel(km: number, sek: number): boolean {
  const minProKm = sek / 60 / km;
  return minProKm >= TEMPO_BAND[0] && minProKm <= TEMPO_BAND[1];
}

/** Dauer eines ganzen Laufs: aus der Pace (Sekundengenau) statt aus den ganzen Minuten, wenn es sie gibt. */
function laufSekunden(l: PrognoseLauf): number {
  if (l.avgPaceMinPerKm != null && l.avgPaceMinPerKm > 0 && l.distanceKm > 0) return l.avgPaceMinPerKm * 60 * l.distanceKm;
  return l.durationMin * 60;
}

function rundenText(von: number, bis: number): string {
  return von === bis ? `Runde ${von}` : `Runden ${von}–${bis}`;
}

/**
 * Alle tauglichen Leistungen eines Laufs: der ganze Lauf und jede
 * zusammenhaengende Rundenfolge ab MIN_LEISTUNG_KM. Eine Folge mit einer
 * Runde ohne Puls hat keinen Puls — ein Mittel ueber die Haelfte waere eine
 * Behauptung ueber die andere.
 */
function leistungenAus(l: PrognoseLauf): Leistung[] {
  const raus: Leistung[] = [];
  const nimm = (km: number, sek: number, puls: number | null, wo: string) => {
    if (!(km >= MIN_LEISTUNG_KM) || !(sek > 0) || !tempoPlausibel(km, sek)) return;
    const vdot = vdotAusLeistung(km, sek);
    if (vdot < 15 || vdot > 85) return;
    raus.push({ km, sek, puls, wo, vdot });
  };
  nimm(l.distanceKm, laufSekunden(l), l.avgHr, "ganzer Lauf");
  const runden = (l.runden ?? []).filter((r) => (r.distanzM ?? 0) > 0 && (r.sekunden ?? 0) > 0);
  // Runden duerfen nur dann zu EINER Leistung verbunden werden, wenn sie den
  // Lauf lueckenlos abdecken. Fehlen die Pausen (manche Geraete und Exporte
  // fuehren nur die Belastungsrunden), sehen 6 x 800 m mit Trabpause aus wie
  // 4.8 km am Stueck in Intervalltempo — am Testkonto machte das aus einer
  // 22:42-Prognose 18:40. Dann zaehlt jede Runde nur fuer sich.
  const summeM = runden.reduce((s, r) => s + (r.distanzM as number), 0);
  const summeSek = runden.reduce((s, r) => s + (r.sekunden as number), 0);
  const lueckenlos =
    Math.abs(summeM / 1000 - l.distanceKm) <= RUNDEN_TOLERANZ * l.distanceKm && Math.abs(summeSek - laufSekunden(l)) <= RUNDEN_TOLERANZ * laufSekunden(l);
  for (let i = 0; i < runden.length; i++) {
    let m = 0;
    let sek = 0;
    let pulsSumme = 0;
    let pulsVollstaendig = true;
    for (let j = i; j < (lueckenlos ? runden.length : i + 1); j++) {
      m += runden[j].distanzM as number;
      sek += runden[j].sekunden as number;
      const p = runden[j].puls;
      if (p != null && p > 0) pulsSumme += p * (runden[j].sekunden as number);
      else pulsVollstaendig = false;
      // Alle Runden zusammen sind der ganze Lauf — der steht schon drin.
      // Nur bei LUECKENLOSEN Runden: sonst ist die einzige gespeicherte Runde
      // (etwa die 20 Minuten eines Tests ohne Ein- und Auslaufen) eben nicht
      // der ganze Lauf, und sie fiel weg.
      if (lueckenlos && i === 0 && j === runden.length - 1) continue;
      nimm(m / 1000, sek, pulsVollstaendig ? pulsSumme / sek : null, rundenText(i + 1, j + 1));
    }
  }
  return raus;
}

/**
 * Zusammenlegen, was dieselbe Einheit aus zwei Quellen ist (Garmin laedt zu
 * Strava hoch) — mit derselben Regel wie das Aktivitaeten-Protokoll
 * (analyticsShaping.groupLikelyDuplicateActivities), keine zweite Heuristik.
 * Vertreter ist die Zeile mit den meisten Runden; Puls, Maximalpuls und
 * Hoehenmeter kommen aus der Zwillingszeile, wenn sie dort fehlen (Strava
 * liefert oft keinen Puls, Garmin schon).
 */
export function bereiteLaeufeVor(laeufe: PrognoseLauf[], geburtsjahr: number | null, tests: readonly Lauftest[] = []): VorbereiteteLaeufe {
  const nurLauf = laeufe.filter((l) => classifySport(l.type) === "run" && l.distanceKm > 0);
  const gruppen = groupLikelyDuplicateActivities(nurLauf);
  const vorbereitet: VorbereiteterLauf[] = gruppen.map((g) => {
    // Eine Geraetezeile schlaegt die im Chat nachgetragene (Quelle "Manuell"):
    // "10 km in 45 min" ist eine gerundete Aussage, die Uhr hat gemessen —
    // dieselbe Regel wie mergeDuplicateActivities ("MESSWERTE KOMMEN VOM
    // GERAET"). Ohne sie gewann die manuelle Zeile, sobald sie einen Puls trug,
    // und die Prognose wurde aus 45:00 statt aus 49:30 gerechnet.
    const manuell = (a: PrognoseLauf) => Number(a.source === MANUAL_SOURCE);
    const sortiert = [...g.activities].sort(
      (a, b) =>
        manuell(a) - manuell(b) ||
        (b.runden?.length ?? 0) - (a.runden?.length ?? 0) ||
        Number(b.avgHr != null) - Number(a.avgHr != null) ||
        a.id.localeCompare(b.id),
    );
    const v = sortiert[0];
    const erster = <K extends keyof PrognoseLauf>(k: K) => (v[k] ?? g.activities.find((a) => a[k] != null)?.[k] ?? null) as PrognoseLauf[K];
    const lauf: PrognoseLauf = { ...v, avgHr: erster("avgHr"), maxHr: erster("maxHr"), hoehenmeter: erster("hoehenmeter") };
    const flach = lauf.hoehenmeter == null || lauf.hoehenmeter / lauf.distanceKm <= MAX_HOEHENMETER_JE_KM;
    const leistungen = flach ? leistungenAus(lauf) : [];
    const beste = leistungen.reduce<Leistung | null>((b, x) => (!b || x.vdot > b.vdot ? x : b), null);
    const pulse = leistungen.map((x) => x.puls).filter((p): p is number => p != null);
    const boden = Object.fromEntries(
      PROGNOSE_DISTANZEN.map((d) => [
        d.key,
        leistungen.filter((x) => x.km >= BODEN_ANTEIL * DISTANZ_KM[d.key]).reduce<Leistung | null>((b, x) => (!b || x.vdot > b.vdot ? x : b), null),
      ]),
    ) as Record<PrognoseKey, Leistung | null>;
    return {
      date: lauf.date,
      title: lauf.title,
      km: lauf.distanceKm,
      sek: laufSekunden(lauf),
      puls: lauf.avgHr,
      maxHr: lauf.maxHr,
      flach,
      beste,
      hoechsterLeistungsPuls: pulse.length ? Math.max(...pulse) : null,
      boden,
    };
  });
  vorbereitet.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { laeufe: vorbereitet, geburtsjahr, tests };
}

// ── Rechnen fuer einen Tag ─────────────────────────────────────────────────

export type Maximalpuls = { wert: number; herkunft: "gemessen" | "alter" };

export type Anker = {
  /**
   * hart: die beste Leistung, und mindestens eine im Fenster war hart gelaufen.
   * puls: keine harte Leistung — der Puls schaetzt hoeher als die Zeit.
   * schnellster: keine harte Leistung und keine Puls-Schaetzung, die hoeher
   *   laege — die Zeit ist dann eine Untergrenze.
   * test: der letzte Lauftest mit Protokoll, besser als jede Aufzeichnung im Fenster.
   */
  art: "hart" | "puls" | "schnellster" | "test";
  datum: string;
  titel: string;
  wo: string;
  km: number;
  sek: number;
  puls: number | null;
  /** Puls in Prozent des Maximalpulses (0-1), wenn beides bekannt ist. */
  pulsAnteil: number | null;
  /** VDOT der Leistung selbst, vor dem Altersabzug. */
  vdotLeistung: number;
  /** Abzug fuer das Alter der Leistung, 0-1. */
  abzug: number;
  /** Nur bei art "puls": die Schaetzung und wie viele Laeufe sie traegt. */
  pulsSchaetzung: { vdot: number; laeufe: number } | null;
  /** Nur bei art "test": die Schwelle daraus, und ob er die Leistung am Stueck gelaufen ist. */
  test?: { schwellePace: number; gelaufen: boolean };
};

export type DistanzPrognose = {
  key: PrognoseKey;
  label: string;
  km: number;
  sekunden: number;
  /** Die Spanne darum (lib/prognoseSpanne.ts), schnell <= sekunden <= langsam. */
  schnell: number;
  langsam: number;
  /** Die Zeit ohne Ausdauerabschlag — was das Tempo allein hergaebe. */
  ohneAbschlagSek: number;
  /** Faktor auf den Leistungswert (1 = kein Abschlag). */
  faktor: number;
  /** Gesetzt, wenn eine gelaufene Strecke die Prognose angehoben hat — mit dem Altersabzug, der dabei galt (0-1). */
  boden: { datum: string; titel: string; km: number; sek: number; abzug: number } | null;
  /** Gesetzt, wenn der Deckel (FADE_MAX) die Zeit aus der naechstkuerzeren Distanz begrenzt hat. */
  gedeckeltVon: PrognoseKey | null;
};

export type Ausdauer = {
  wochenKm: number;
  zielWochenKm: number;
  /** Ueber wie viele Tage die Wochenkilometer gemittelt sind (70-182). */
  tageWochenKm: number;
  /** Der erste Lauf im Fenster, wenn er weniger als WOCHEN_KM_TAGE_MIN Tage her ist: dann stehen im Schnitt Tage, ueber die niemand etwas weiss. */
  erstSeit: string | null;
  laengsterKm: number;
  zielLangKm: number;
  langeLaeufe: number;
  formProzent: number;
};

export type EigenePrognose = {
  datum: string;
  vdot: number;
  anker: Anker;
  hfMax: Maximalpuls | null;
  ausdauer: Ausdauer;
  distanzen: DistanzPrognose[];
  laeufeImFenster: number;
};

export type EigenePrognoseLage = { ok: true; prognose: EigenePrognose } | { ok: false; grund: string; laeufeImFenster: number };

/** Was der Athletenkontext braucht (buildAthleteContext, Parameter `eigenePrognose`) — geladen in lib/eigenePrognoseLaden.ts. */
export type EigenePrognoseKontextDaten = { lage: EigenePrognoseLage; vorVierWochen: EigenePrognoseLage | null };

const tageZwischen = (spaeter: string, frueher: string) =>
  Math.round((Date.parse(`${spaeter}T00:00:00Z`) - Date.parse(`${frueher}T00:00:00Z`)) / 86_400_000);

/** Ab diesem Verhaeltnis Leistungs-Puls zu Spitzenpuls gilt ein Spitzenwert als im selben Lauf bestaetigt. */
export const SPITZE_BESTAETIGT_AB = 0.88;

/**
 * Maximalpuls aus den Geraetewerten des letzten Jahres — gegen Messfehler
 * (Kadenz statt Puls) abgesichert, ohne den einen echten Wert zu verwerfen.
 *
 *  - Der ZWEITHOECHSTE Wert zaehlt immer: ein einzelner Ausreisser setzt ihn nicht.
 *  - Der hoechste zaehlt, wenn derselbe Lauf auch HART war (eine Leistung
 *    ab 1.5 km mit mindestens 88 % davon im Schnitt). Ohne diese Regel
 *    verwarf die Rechnung genau den Feldtest, in dem der Athlet als einziger
 *    Lauf ausbelastet war — und meldete danach "184 bpm, 101 % deines
 *    Maximalpulses" (im eigenen Test aufgefallen, 23.09.2026). Ein
 *    Messfehler in einem lockeren Lauf (Schnitt 145, Spitze 220) bleibt
 *    draussen.
 *  - Kein Maximalpuls liegt unter dem Schnitt einer gelaufenen Leistung.
 *  - Wer nie ausbelastet laeuft, hat einen zu niedrigen gemessenen Wert; der
 *    wuerde lockere Laeufe zu harten machen. Deshalb hoechstens
 *    HFMAX_UNTER_ALTER_MAX unter der Altersformel (Tanaka: 208 - 0.7 x Alter).
 *
 * Ohne Messung gilt die Formel, ohne Geburtsjahr gibt es keinen.
 */
export function maximalpuls(v: VorbereiteteLaeufe, heute: string): Maximalpuls | null {
  const imJahr = v.laeufe.filter((l) => l.date <= heute && tageZwischen(heute, l.date) < HFMAX_TAGE);
  const mitSpitze = imJahr.filter((l) => l.maxHr != null && l.maxHr >= 120 && l.maxHr <= 225).sort((a, b) => (b.maxHr as number) - (a.maxHr as number));
  const zweiter = mitSpitze.length >= 2 ? (mitSpitze[1].maxHr as number) : null;
  const bestaetigt = mitSpitze.find((l) => l.hoechsterLeistungsPuls != null && l.hoechsterLeistungsPuls >= SPITZE_BESTAETIGT_AB * (l.maxHr as number));
  const leistungsPulse = imJahr.map((l) => l.hoechsterLeistungsPuls).filter((p): p is number => p != null);
  const gemessenKandidaten = [zweiter, bestaetigt?.maxHr ?? null].filter((x): x is number => x != null);
  const gemessen = gemessenKandidaten.length ? Math.max(...gemessenKandidaten, ...leistungsPulse.map(Math.round)) : null;
  const jahr = Number(heute.slice(0, 4));
  const alter = v.geburtsjahr != null && v.geburtsjahr > 1900 && v.geburtsjahr < jahr ? Math.round(208 - 0.7 * (jahr - v.geburtsjahr)) : null;
  if (gemessen != null) return { wert: alter != null ? Math.max(gemessen, alter - HFMAX_UNTER_ALTER_MAX) : gemessen, herkunft: "gemessen" };
  if (alter != null) return { wert: Math.max(alter, ...leistungsPulse.map(Math.round)), herkunft: "alter" };
  return null;
}

/**
 * Die Prognose fuer einen Tag — nur aus Laeufen bis einschliesslich `heute`.
 * Dieselbe Funktion rechnet den heutigen Stand und jeden Tag des Verlaufs.
 */
export function berechneEigenePrognose(v: VorbereiteteLaeufe, heute: string): EigenePrognoseLage {
  const bisHeute = v.laeufe.filter((l) => l.date <= heute);
  const imFenster = bisHeute.filter((l) => tageZwischen(heute, l.date) < ANKER_TAGE);
  const zaehlend = imFenster.filter((l) => l.km >= 1).length;
  // Der juengste Test, nicht der beste: ein neuer Test loest den alten ab. Was er damals im Test
  // gelaufen ist, zaehlt als Leistung weiter, sofern es aufgezeichnet ist.
  const test = [...(v.tests ?? [])].reverse().find((t) => t.datum <= heute && tageZwischen(heute, t.datum) < ANKER_TAGE) ?? null;
  if (zaehlend < MIN_LAEUFE && !test) {
    return {
      ok: false,
      laeufeImFenster: zaehlend,
      grund:
        zaehlend === 0
          ? "In den letzten 12 Wochen ist kein Lauf aufgezeichnet — ohne Läufe gibt es keine eigene Prognose."
          : `Für eine eigene Prognose braucht es mindestens ${MIN_LAEUFE} Läufe in den letzten 12 Wochen, bisher ${zaehlend === 1 ? "einer" : zaehlend}.`,
    };
  }

  const hfMax = maximalpuls(v, heute);
  const abzugFuer = (datum: string) => {
    const alter = tageZwischen(heute, datum);
    return alter > ANKER_VOLL_TAGE ? Math.max(0, 1 - (ANKER_ABZUG_JE_WOCHE * (alter - ANKER_VOLL_TAGE)) / 7) : 1;
  };

  // 1. Tempo-Anker: die beste Leistung, mit Altersabzug.
  let beste: { lauf: VorbereiteterLauf; wert: number } | null = null;
  for (const l of imFenster) {
    if (!l.beste) continue;
    const wert = l.beste.vdot * abzugFuer(l.date);
    if (!beste || wert > beste.wert) beste = { lauf: l, wert };
  }
  const testVdot = test ? vdotAusLeistung(test.km, test.sek) : 0;
  const testWert = test && testVdot >= 15 && testVdot <= 85 ? testVdot * abzugFuer(test.datum) : null;
  if (!beste && testWert == null) {
    return {
      ok: false,
      laeufeImFenster: zaehlend,
      grund: "Keiner deiner Läufe der letzten 12 Wochen taugt als Grundlage: es braucht mindestens 1.5 km am Stück auf flacher Strecke (Trail und viele Höhenmeter verfälschen das Tempo).",
    };
  }

  const hartGelaufen = hfMax != null && imFenster.some((l) => l.hoechsterLeistungsPuls != null && l.hoechsterLeistungsPuls / hfMax.wert >= HART_AB);
  const pulsBekannt = imFenster.some((l) => l.hoechsterLeistungsPuls != null);
  // Meist steht der Test selbst in den Aufzeichnungen (die 20 Minuten als Runde). Dann bleibt die
  // Aufzeichnung der Anker: der Test verdraengt sie erst, wenn er klar besser ist. Ohne eine harte
  // Aufzeichnung (kein Puls) reicht Gleichstand, denn beim Test ist bekannt, dass er voll war.
  const vorsprung = STARTWERTE.prognose.testVorsprung;
  const nimmTest = testWert != null && (!beste || testWert > beste.wert * (1 + vorsprung) || (!hartGelaufen && testWert >= beste.wert * (1 - vorsprung)));

  // Puls-Schaetzung nur, wenn nichts hart gelaufen ist — sonst ist die Zeit
  // die bessere Wahrheit (an Produktionsdaten: die Puls-Schaetzung lag bei Fynn 8 %
  // unter seinem gelaufenen Test, bei einem Trail-Laeufer sogar bei der Haelfte).
  let pulsSchaetzung: { vdot: number; laeufe: number } | null = null;
  if (!nimmTest && !hartGelaufen && hfMax != null) {
    let summe = 0;
    let gewicht = 0;
    let n = 0;
    for (const l of bisHeute) {
      if (tageZwischen(heute, l.date) >= PULS_TAGE || !l.flach || l.puls == null || l.sek < PULS_MIN_SEK) continue;
      const minProKm = l.sek / 60 / l.km;
      if (minProKm < TEMPO_BAND[0] || minProKm > 10) continue;
      const wert = vdotAusPuls(l.km, l.sek, l.puls / hfMax.wert);
      if (!(wert >= 15 && wert <= 85)) continue;
      summe += wert * l.sek;
      gewicht += l.sek;
      n++;
    }
    if (n >= PULS_MIN_LAEUFE) pulsSchaetzung = { vdot: summe / gewicht, laeufe: n };
  }

  // Alle Leistungen waren nachweislich locker und der Puls kann nicht
  // schaetzen: die Zeit waere eine Untergrenze, von der wir WISSEN, dass sie
  // zu langsam ist. Dann lieber keine Zahl.
  if (!nimmTest && !hartGelaufen && pulsBekannt && hfMax != null && !pulsSchaetzung) {
    return {
      ok: false,
      laeufeImFenster: zaehlend,
      grund: `Deine Läufe der letzten 12 Wochen waren alle locker (Puls unter ${Math.round(HART_AB * 100)} % deines Maximalpulses) — daraus lässt sich kein Wettkampftempo ablesen. Ein zügiger Lauf oder ein Test von 10 bis 20 Minuten reicht.`,
    };
  }

  let vdot: number;
  let anker: Anker;
  if (nimmTest || !beste) {
    // Ohne `beste` ist der Test da (die Pruefung oben), mit nimmTest ohnehin.
    const t = test as Lauftest;
    vdot = testWert as number;
    anker = {
      art: "test",
      datum: t.datum,
      titel: t.label,
      wo: "Test",
      km: t.km,
      sek: t.sek,
      puls: null,
      pulsAnteil: null,
      vdotLeistung: testVdot,
      abzug: 1 - abzugFuer(t.datum),
      pulsSchaetzung: null,
      test: { schwellePace: t.schwellePace, gelaufen: t.gelaufen },
    };
  } else {
    const nimmPuls = pulsSchaetzung != null && pulsSchaetzung.vdot > beste.wert;
    vdot = nimmPuls ? (pulsSchaetzung as { vdot: number }).vdot : beste.wert;
    const b = beste.lauf.beste as Leistung;
    anker = {
      art: hartGelaufen ? "hart" : nimmPuls ? "puls" : "schnellster",
      datum: beste.lauf.date,
      titel: beste.lauf.title,
      wo: b.wo,
      km: b.km,
      sek: b.sek,
      puls: b.puls,
      pulsAnteil: b.puls != null && hfMax ? b.puls / hfMax.wert : null,
      vdotLeistung: b.vdot,
      abzug: 1 - abzugFuer(beste.lauf.date),
      pulsSchaetzung: nimmPuls ? pulsSchaetzung : null,
    };
  }

  // 2. Marathonform (Runalyze BasicEndurance).
  // Der erste Lauf INNERHALB des Fensters, nicht der erste geladene: sonst
  // haengt die Zahl davon ab, wie weit der Aufrufer zurueck geladen hat — die
  // Seite (Verlauf, 547 Tage) und der Coach (393 Tage) saehen nach einer
  // langen Pause verschiedene Wochenkilometer (Pruefer, 23.09.2026). Wer nach
  // einer Pause wieder anfaengt, wird ueber die Zeit seit dem Wiedereinstieg
  // gemittelt, mindestens ueber WOCHEN_KM_TAGE_MIN.
  const erster = bisHeute.find((l) => tageZwischen(heute, l.date) < WOCHEN_KM_TAGE)?.date ?? heute;
  const tageWochenKm = Math.min(WOCHEN_KM_TAGE, Math.max(WOCHEN_KM_TAGE_MIN, tageZwischen(heute, erster) + 1));
  const km = bisHeute.filter((l) => tageZwischen(heute, l.date) < tageWochenKm).reduce((s, l) => s + l.km, 0);
  const wochenKm = (km * 7) / tageWochenKm;
  const erstSeit = tageZwischen(heute, erster) + 1 < WOCHEN_KM_TAGE_MIN ? erster : null;
  const vFuerZiel = Math.max(vdot, 25);
  const zielWochenKm = Math.pow(vFuerZiel, 1.135);
  const zielLangKm = Math.log(vFuerZiel / 4) * 12;
  const zielUeber = zielLangKm - LANG_AB_KM;
  let punkte = 0;
  let laengsterKm = 0;
  let langeLaeufe = 0;
  for (const l of bisHeute) {
    const alter = tageZwischen(heute, l.date);
    if (alter >= LANG_TAGE) continue;
    laengsterKm = Math.max(laengsterKm, l.km);
    if (l.km > LANG_AB_KM) {
      langeLaeufe++;
      punkte += ((2 - (2 / LANG_TAGE) * alter) * (l.km - LANG_AB_KM) ** 2) / zielUeber ** 2;
    }
  }
  const formProzent = 100 * (ANTEIL_WOCHEN_KM * (wochenKm / zielWochenKm) + (1 - ANTEIL_WOCHEN_KM) * ((punkte * 7) / LANG_TAGE));

  // 3. Je Distanz: Abschlag, dann die Untergrenze aus Gelaufenem.
  // 4. Danach der Deckel, von kurz nach lang — in DIESER Reihenfolge, damit
  //    ein angehobener Halbmarathon auch den Marathon mitzieht.
  const distanzen: DistanzPrognose[] = [];
  // Was er gelaufen ist, je Lauf; ein am Stueck gelaufener Test zaehlt mit.
  type Gelaufen = { datum: string; titel: string; km: number; sek: number; vdot: number };
  const testLauf: Gelaufen | null = test?.gelaufen && testWert != null ? { datum: test.datum, titel: test.label, km: test.km, sek: test.sek, vdot: testVdot } : null;
  for (const d of PROGNOSE_DISTANZEN) {
    const dkm = DISTANZ_KM[d.key];
    const faktor = ausdauerFaktor(dkm, formProzent);
    let wert = vdot * faktor;
    let boden: DistanzPrognose["boden"] = null;
    const gelaufen: Gelaufen[] = imFenster.flatMap((l) => {
      const x = l.boden[d.key];
      return x ? [{ datum: l.date, titel: l.title, km: x.km, sek: x.sek, vdot: x.vdot }] : [];
    });
    if (testLauf && testLauf.km >= BODEN_ANTEIL * dkm) gelaufen.push(testLauf);
    for (const x of gelaufen) {
      const w = Math.min(vdot, x.vdot * abzugFuer(x.datum));
      if (w > wert) {
        wert = w;
        boden = { datum: x.datum, titel: x.titel, km: x.km, sek: x.sek, abzug: 1 - abzugFuer(x.datum) };
      }
    }
    let sekunden = zeitFuerVdot(wert, dkm);
    let gedeckeltVon: PrognoseKey | null = null;
    const davor = distanzen[distanzen.length - 1];
    if (davor) {
      const deckel = davor.sekunden * Math.pow(dkm / davor.km, FADE_MAX);
      if (sekunden > deckel) {
        sekunden = deckel;
        gedeckeltVon = davor.key;
      }
    }
    const ohneAbschlagSek = Math.round(zeitFuerVdot(vdot, dkm));
    // Die Spanne wird enger, wenn er die Strecke selbst so schnell gelaufen ist, und nach der
    // schnellen Seite weiter, solange ueber seine Ausdauer zu wenig bekannt ist.
    const belegt = gelaufen.some((x) => x.vdot * abzugFuer(x.datum) >= STARTWERTE.prognose.belegtAb * vdotAusLeistung(dkm, sekunden));
    const voll = anker.art === "test" || vollGelaufen(anker.sek, anker.pulsAnteil);
    const spanne = spanneUm({ km: dkm, sekunden: Math.round(sekunden), art: anker.art, voll, belegt, abzug: anker.abzug, ohneAbschlagSek: erstSeit ? ohneAbschlagSek : null });
    distanzen.push({
      key: d.key,
      label: d.label,
      km: dkm,
      sekunden: Math.round(sekunden),
      schnell: spanne.schnell,
      langsam: spanne.langsam,
      ohneAbschlagSek,
      faktor,
      boden,
      gedeckeltVon,
    });
  }

  return {
    ok: true,
    prognose: {
      datum: heute,
      vdot,
      anker,
      hfMax,
      ausdauer: { wochenKm, zielWochenKm, tageWochenKm, erstSeit, laengsterKm, zielLangKm, langeLaeufe, formProzent },
      distanzen,
      laeufeImFenster: zaehlend,
    },
  };
}

/**
 * Dieselbe Prognose fuer eine beliebige Strecke: 7.5 km liegen zwischen 5 und 10. Zwischen zwei
 * gerechneten Distanzen wird ueber die Logarithmen interpoliert (Riegels Form), an den vier
 * Distanzen kommt genau die angezeigte Zahl heraus. Unter 5 km gilt derselbe Leistungswert. Ueber
 * den Marathon hinaus gibt es keine Zahl: dort traegt die Rechnung nicht (gemessen an einem
 * Ultralauf: ein Viertel daneben).
 */
export function prognoseFuerKm(p: EigenePrognose, km: number): Zeitspanne | null {
  const d = p.distanzen;
  const letzte = d[d.length - 1];
  if (!letzte || !(km >= MIN_LEISTUNG_KM) || km > letzte.km * 1.02) return null;
  const alsSpanne = (x: DistanzPrognose, faktor = 1): Zeitspanne => ({
    km,
    mitte: Math.round(x.sekunden * faktor),
    schnell: Math.round(x.schnell * faktor),
    langsam: Math.round(x.langsam * faktor),
  });
  const genau = d.find((x) => Math.abs(x.km - km) <= 0.005 * x.km);
  if (genau) return alsSpanne(genau);
  if (km < d[0].km) return alsSpanne(d[0], zeitFuerVdot(p.vdot, km) / zeitFuerVdot(p.vdot, d[0].km));
  const i = d.findIndex((x) => x.km > km);
  if (i < 0) return alsSpanne(letzte, Math.pow(km / letzte.km, FADE_MAX));
  const [a, b] = [d[i - 1], d[i]];
  const anteil = Math.log(km / a.km) / Math.log(b.km / a.km);
  const zwischen = (x: number, y: number) => Math.round(Math.exp(Math.log(x) + anteil * (Math.log(y) - Math.log(x))));
  return { km, mitte: zwischen(a.sekunden, b.sekunden), schnell: zwischen(a.schnell, b.schnell), langsam: zwischen(a.langsam, b.langsam) };
}

/** Die vier Zeiten in der Form, die Verlauf und Kennzahlen (lib/prognoseVerlauf.ts) lesen. */
export function alsPrognoseTag(p: EigenePrognose): PrognoseTag {
  const zeit = (k: PrognoseKey) => p.distanzen.find((d) => d.key === k)?.sekunden ?? null;
  return { date: p.datum, race5kSec: zeit("race5kSec"), race10kSec: zeit("race10kSec"), raceHalfSec: zeit("raceHalfSec"), raceMarathonSec: zeit("raceMarathonSec") };
}

/**
 * Der Verlauf: fuer jeden der letzten `tage` Tage dieselbe Rechnung, nur mit
 * den Laeufen bis zu diesem Tag. Ein Tag ohne Prognose fehlt (Luecke im Bild).
 */
export function eigenePrognoseVerlauf(v: VorbereiteteLaeufe, heute: string, tage: number): PrognoseTag[] {
  const raus: PrognoseTag[] = [];
  for (let i = tage - 1; i >= 0; i--) {
    const tag = shiftIsoDate(heute, -i);
    const lage = berechneEigenePrognose(v, tag);
    if (lage.ok) raus.push(alsPrognoseTag(lage.prognose));
  }
  return raus;
}

// ── Texte ──────────────────────────────────────────────────────────────────

const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const zeit = (sek: number) => formatWert(sek, "dauer");
const kmText = (km: number) => `${km.toFixed(km < 10 ? 2 : 1)} km`;
const ganz = (x: number) => String(Math.round(x));

/** Woher der Anker stammt, als ein Satz ("Runde 2 von «FTP-Test» am 17.08.: 4.79 km in 20:00, Ø Puls 184 (92 %)"). */
export function ankerSatz(a: Anker): string {
  if (a.art === "test" && a.test) {
    return a.test.gelaufen
      ? `dein ${a.titel} am ${kurzDatum(a.datum)}: ${kmText(a.km)} in ${zeit(a.sek)}`
      : `dein ${a.titel} am ${kurzDatum(a.datum)}: Schwelle ${tempoText(a.test.schwellePace * 60)}/km`;
  }
  const wo = a.wo === "ganzer Lauf" ? `«${a.titel}» am ${kurzDatum(a.datum)}` : `${a.wo} von «${a.titel}» am ${kurzDatum(a.datum)}`;
  const puls = a.puls != null ? `, Ø Puls ${ganz(a.puls)}${a.pulsAnteil != null ? ` (${ganz(a.pulsAnteil * 100)} % deines Maximalpulses)` : ""}` : "";
  return `${wo}: ${kmText(a.km)} in ${zeit(a.sek)}${puls}`;
}

/**
 * Die Grundlage in Saetzen — fuer die Seite und fuer den Coach dieselben.
 * Reihenfolge: Anker, Ausdauer, was der Abschlag kostet, Untergrenzen.
 */
export function eigenePrognoseGrundlage(p: EigenePrognose): string[] {
  const s: string[] = [];
  const a = p.anker;
  const alt = a.abzug > 0.0005 ? ` Die Leistung ist ${Math.round(tageZwischen(p.datum, a.datum) / 7)} Wochen alt und zählt deshalb ${(a.abzug * 100).toFixed(1).replace(/\.0$/, "")} % weniger.` : "";
  if (a.art === "hart" || a.art === "test") {
    s.push(`Tempo: ${ankerSatz(a)}. Das entspricht einem Leistungswert (VDOT nach Daniels) von ${p.vdot.toFixed(1)}.${alt}`);
  } else if (a.art === "puls") {
    s.push(
      `Tempo: aus dem Verhältnis von Tempo zu Puls in ${a.pulsSchaetzung?.laeufe ?? 0} Läufen der letzten ${PULS_TAGE} Tage geschätzt (Leistungswert ${p.vdot.toFixed(1)}) — keiner deiner Läufe der letzten 12 Wochen war hart gelaufen. Ungenauer als eine gelaufene Zeit; ein Test von 10 bis 20 Minuten macht die Prognose belastbarer.`,
    );
  } else {
    s.push(
      `Tempo: ${ankerSatz(a)} (Leistungswert ${p.vdot.toFixed(1)}).${alt} ${
        a.puls == null
          ? "Ohne Puls ist nicht zu sehen, ob du dich dabei ausbelastet hast"
          : p.hfMax == null
            ? "Ohne Maximalpuls (weder von der Uhr noch aus dem Geburtsjahr) ist nicht zu sehen, ob du dich dabei ausbelastet hast"
            : "Der Puls zeigt keinen hart gelaufenen Abschnitt"
      } — die Prognose ist eher zu vorsichtig.`,
    );
  }
  const au = p.ausdauer;
  // Der Zeitraum steht VOR der Zahl (20.12.2026): als "25.3 km pro Woche
  // (letzte 180 Tage; …)" uebernahmen vier von zwoelf Modellen die Zahl als
  // aktuellen Wochenumfang und liessen die Klammer weg. Den aktuellen Umfang
  // nennen die Wochensummen unter den Trainings.
  // Wer erst seit kurzem aufzeichnet, bekommt keinen Schnitt (24.12.2026): drei Wochen zu 32 km standen
  // als "10 Laufkilometer pro Woche" da, und der Coach gab es so weiter.
  const form = ganz(Math.max(0, au.formProzent));
  s.push(
    au.erstSeit
      ? `Ausdauer: Läufe sind erst seit dem ${kurzDatum(au.erstSeit)} aufgezeichnet, längster ${au.laengsterKm.toFixed(1)} km (Ziel rund ${ganz(au.zielLangKm)}). Die Rechnung braucht ${WOCHEN_KM_TAGE_MIN} Tage und zählt die Zeit davor als Tage ohne Lauf: bist du vorher schon gelaufen, ist deine Marathonform höher als die gerechneten ${form} %.`
      : `Ausdauer: im Schnitt der letzten ${au.tageWochenKm} Tage ${au.wochenKm.toFixed(1)} Laufkilometer pro Woche (für einen Marathon auf deinem Niveau wären es rund ${ganz(au.zielWochenKm)}), längster Lauf der letzten 10 Wochen ${au.laengsterKm.toFixed(1)} km (Ziel rund ${ganz(au.zielLangKm)}). Das ergibt eine Marathonform von ${form} %.`,
  );
  const gebremst = p.distanzen.filter((d) => d.sekunden - d.ohneAbschlagSek >= 30);
  if (gebremst.length) {
    s.push(
      `Was die Ausdauer kostet: ${gebremst.map((d) => `${d.label} ${zeit(d.sekunden)} statt ${zeit(d.ohneAbschlagSek)}`).join(", ")} — mit dem Tempo allein wäre mehr drin, ${au.erstSeit ? `ob der Umfang wirklich fehlt, zeigt sich nach ${WOCHEN_KM_TAGE_MIN} Tagen Aufzeichnung` : "der Umfang fehlt"}.`,
    );
  }
  for (const d of p.distanzen) {
    const davor = d.gedeckeltVon ? p.distanzen.find((x) => x.key === d.gedeckeltVon) : null;
    if (davor) {
      s.push(
        `${d.label}: gedeckelt — die reine Formel wäre bei deinem Umfang noch langsamer. Wir rechnen vom ${davor.label} aus höchstens mit dem Faktor ${Math.pow(d.km / davor.km, FADE_MAX).toFixed(2)} (Riegel-Exponent ${FADE_MAX.toFixed(1)}; gut trainierte Läufer liegen bei 1.06).`,
      );
    }
    if (d.boden) {
      const alt = d.boden.abzug > 0.0005 ? ` Die Zeit ist ${Math.round(tageZwischen(p.datum, d.boden.datum) / 7)} Wochen alt und zählt deshalb ${(d.boden.abzug * 100).toFixed(1).replace(/\.0$/, "")} % weniger.` : "";
      s.push(`${d.label}: angehoben auf das, was du gelaufen bist — «${d.boden.titel}» am ${kurzDatum(d.boden.datum)}, ${kmText(d.boden.km)} in ${zeit(d.boden.sek)}.${alt}`);
    }
  }
  return s;
}

/** Die vier Spannen als eine Zeile ("5 km 20:20 bis 21:30 · 10 km 42:20 bis 45:10 · …"). */
export function prognoseSpannenZeile(p: EigenePrognose): string {
  return p.distanzen.map((d) => `${d.label} ${zeitspanneText(d)}`).join(" · ");
}

/** Die vier Zeiten als eine Zeile ("5 km 20:56 · 10 km 43:45 · …"). */
export function prognoseZeile(zeiten: PrognoseTag): string {
  return PROGNOSE_DISTANZEN.filter((d) => zeiten[d.key] != null)
    .map((d) => `${d.label} ${zeit(zeiten[d.key] as number)}`)
    .join(" · ");
}

/**
 * Der Block fuer den Athletenkontext. `vorVierWochen` ist die Rechnung von
 * vor 28 Tagen (dieselbe Funktion), damit der Coach die Richtung kennt.
 */
export function eigenePrognoseKontext(lage: EigenePrognoseLage | null, vorVierWochen: EigenePrognoseLage | null): string {
  if (!lage) return "";
  // Ohne einen einzigen Lauf im Fenster ist das kein Befund, sondern ein
  // Radfahrer, Schwimmer oder Kraftsportler — der Absatz kostete bei jeder
  // Nachricht Kontext und sagte nichts.
  if (!lage.ok && lage.laeufeImFenster === 0) return "";
  const kopf = "## Wettkampfprognose (unsere Rechnung aus den Läufen)";
  if (!lage.ok) return `${kopf}\n- Keine eigene Prognose: ${lage.grund}`;
  const p = lage.prognose;
  const zeilen = [
    kopf,
    `- ${prognoseZeile(alsPrognoseTag(p))} (flache Strecke, Stand ${kurzDatum(p.datum)})`,
    `- Spanne: ${prognoseSpannenZeile(p)}. Nenn die Spanne, nicht nur die eine Zeit.`,
  ];
  if (vorVierWochen?.ok) zeilen.push(`- Vor 4 Wochen: ${prognoseZeile(alsPrognoseTag(vorVierWochen.prognose))}`);
  for (const satz of eigenePrognoseGrundlage(p)) zeilen.push(`- ${satz}`);
  return zeilen.join("\n");
}
