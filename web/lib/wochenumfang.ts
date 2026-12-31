// Der Wochenumfang aus dem Ist: nie mehr als der echte Schnitt plus eine Rampe,
// und eine Entlastungswoche liegt darunter.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Die Planung bekam als Volumen das Wochenziel des Profils und einen Satz
// "hoechstens +10 % pro Woche" an einem Schnitt ueber acht Wochen. Geprueft hat
// das nur eine grosszuegige Warnung (+25 %, +40 %). In den Plaenen standen
// "Regenerationswochen" mit mehr als dem Doppelten dessen, was der Athlet in den
// Wochen davor wirklich trainiert hatte, und Entlastungswochen, die ueber der
// Vorwoche lagen oder um mehr als die Haelfte einbrachen.
//
// Die Regel aus den Trainingsgrundlagen (Planvolumen aus dem Ist):
//
//   - Der Bezug ist der reale Schnitt seiner letzten normalen Wochen (naechster Absatz).
//   - Geplant wird hoechstens dieser Schnitt plus 10 % je Woche (unter vier
//     Stunden plus 30 Minuten je Woche), Schritt fuer Schritt bis zum
//     Wochenziel — und nicht darueber. Das Wochenziel ist die Zielgroesse, nicht
//     die Planmenge.
//   - Eine Entlastungswoche liegt 30 bis 35 % unter dem Schnitt — auch eine, die
//     nur so HEISST.
//   - Im Wiedereinstieg nach einer Pause (Abschnitt 11) beginnt der Umfang bei
//     rund 60 % dessen, was vor der Pause trainiert wurde, und steigt um 10 % je
//     Woche. Das ist die strengere Grenze, und sie gilt.
//
// ── NORMALE WOCHEN (Fynn, 28.12.2026, aus der Praxis) ───────────────────────
// «Referenz für die 10% ist der Schnitt der letzten 3–5 normalen Wochen. Krankheitswochen werden
// ausgeklammert.» Bis dahin zaehlten genau die vier Kalenderwochen davor: eine Krankheitswoche mit
// einem einzigen Spaziergang im Laufschritt drueckte den Schnitt um einen Viertel, und der Athlet
// musste danach vom tiefsten Punkt aus wieder steigern. Jetzt zaehlen die normalen der letzten vier,
// und sind es keine drei, die davor (hoechstens acht Wochen weit). Nicht normal ist:
//   - krank: ein Krankheitszeichen in der Woche UND weniger als ueblich trainiert;
//   - Ausfall: weniger als 60 % des Ueblichen, ohne krank zu sein. Auf dem Weg zu vier normalen
//     Wochen hoechstens zwei davon. Sind es mehr, ist der tiefere Umfang sein neuer, und alles zaehlt.
// «Ueblich» ist der Median seiner gesunden Wochen. Findet er keine drei normalen, kommen die staerksten
// der uebrigen dazu: an zwei Wochen allein haengt kein Schnitt, wenn es mehr gibt. Hat er gesagt, dass er
// trainierte und nur nicht alles aufzeichnete (`ohnePauseBis`), ist eine tiefe Woche bis dahin eine Luecke
// in den Daten: sie zaehlt nicht, und sie bremst auch nichts.
//
// Direkt nach einer Ausfallwoche beginnt er beim Schnitt selbst, die Steigerung kommt eine Woche
// spaeter («einen Schritt im Mesozyklus zurück»). Waren es mehr als zwei Wochen am Stueck, krank oder
// ausgefallen, kommt der Umfang schrittweise zurueck («Längere Ausfälle brauchen einen längeren
// Aufbau», `schrittweise`). Nach einer Krankheit sind es zwei Stufen, auf den Tag gerechnet
// (`minutenImAufbau`): waehrend des Wiedereinstiegs 60 % (oberhalb des Halses 70 %), noch einmal so
// lange 90 % (100 %), dann wieder die Steigerung. Diese Grenze gilt auch gegen eine Vorgabe und im
// Lager: die Gesundheit steht ueber jeder Abmachung.
//
// ── NACH EINER VERLETZUNG (R-162, Fynn, 31.12.2026) ─────────────────────────
// Dauert eine Verletzung laenger, besteht der Schnitt nur noch aus verletzten Wochen: wer vorher mehr
// als das Doppelte trainierte, haette erst nach vier Monaten wieder dorthin gedurft. Fuer die Rueckkehr
// gilt R-07 auch hier (`stufeNachVerletzung`): 60 % dessen, was er DAVOR trainierte, und nach jeder Woche,
// in der er seine Stufe schafft, die normale Steigerung, bis er wieder dort ist. Schafft er sie nicht,
// bleibt sie stehen. Der Weg beginnt in der ersten ganzen Woche ohne offene Beschwerde. Er hebt die Grenze
// nur an: nach einer kurzen Verletzung traegt der Schnitt noch, und dann gilt er. Laufen und Fussball haben
// ihren eigenen Weg, und der begrenzt sie (lib/lastJeSportart.ts).
//
// ── DIE BEZUGSWOCHE ─────────────────────────────────────────────────────────
// Der Schnitt gehoert zur Woche, die geprueft wird, nicht zum Tag der Pruefung.
// Am Sonntag ist die laufende Woche gelaufen: die naechste Woche ist dann Schritt 1
// auf einen Schnitt, der die laufende enthaelt — genau wie ab Montag. Bis zum
// 16.11.2026 bekam die Wochenplanung am Sonntagabend zwei Schritte auf den alten
// Schnitt, und derselbe Plan war am Montag "zu viel" (Pruefer-Befund).
//
// ── WIE GEZAEHLT WIRD ───────────────────────────────────────────────────────
// Minuten der echten Einheiten (zusammengefuehrt, jede reale Einheit einmal),
// ohne Stretching, Mobilitaet, Spaziergaenge und Golf (lib/lastfrei.ts, R-161) und
// ohne Tage auf der Piste (lib/pistentag.ts, R-156). Ein fester
// Termin oder eine Krafteinheit, die im Plan stand und nicht als ausgefallen
// gemeldet ist, zaehlt mit dem Teil ihrer geplanten Dauer, den keine Aufzeichnung
// derselben Sportart deckt: ein Vereinstraining ohne Uhr ist trotzdem Training,
// und die Motos der Uhr (Fahrzeit) sind nicht der ganze Fahrtag.
//
// Eine Woche zaehlt nur mit einer Aufzeichnung zum Schnitt (Ferien, Uhr
// vergessen, ausgefallener Sync): sie sagt sonst nichts darueber, was der Athlet
// verkraftet. Ebenso wenig zaehlen Entlastungswochen des Zyklus und Trainingslager.
// Mit weniger als zwei Wochen mit Daten gibt es keinen Schnitt.
//
// Geplant zaehlt jede Zeile ausser Ruhetag, Ausgefallenem und Lastfreiem, in der
// laufenden Woche vor heute das, was aufgezeichnet wurde. Was feststeht
// (vereinbart, fester Termin), kann kein zweiter Versuch kuerzen: liegt eine Woche
// allein dadurch ueber der Grenze, ist das ein Befund fuer den Coach, kein Verstoss.
//
// Reine Rechnung, ohne Datenbank. Alle Zahlen sind Startwerte (kalibrierbar).

import type { Rueckkehr } from "./krankheit";
import type { LastJeSportart } from "./lastJeSportart";
import { istLastfreiTitel, istLastfrei } from "./lastfrei";
import { trainierteMinuten, type Aufzeichnung } from "./messfehler";
import { zaehltZumUmfang } from "./pistentag";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";

const U = STARTWERTE.umfang;

/** So viele ganze Kalenderwochen vor der Bezugswoche bilden den Schnitt, wenn sie normal waren. */
export const SCHNITT_WOCHEN = 4;
/** So weit zurueck sucht er nach normalen Wochen: so viele Wochen muss laden, wer den Schnitt rechnet. */
export const SCHNITT_FENSTER_WOCHEN = U.fensterWochen;
/** Mit weniger Wochen, in denen ueberhaupt trainiert wurde, gibt es keinen Schnitt. */
export const MIN_WOCHEN_MIT_DATEN = 2;
/** Die Rampe je Woche ab vier Stunden Schnitt (kalibrierbar). */
export const RAMPE_ANTEIL = 0.1;
/** Unter diesem Schnitt (Minuten je Woche) steigt die Rampe in festen Schritten … */
export const KLEINER_SCHNITT_MIN = 240;
/** … von so vielen Minuten je Woche (kalibrierbar). */
export const RAMPE_KLEIN_MIN = 30;
/** So viele Minuten ueber der Grenze sind noch kein Verstoss: ein zweiter Versuch fuer fuenf Minuten lohnt nicht. */
export const UMFANG_SPIEL_MIN = 10;
/** Eine Entlastungswoche liegt 30 bis 35 % unter dem Schnitt … */
export const ENTLASTUNG_ZIEL = { von: 0.65, bis: 0.7 } as const;
/** … hoechstens bei 75 % (darueber ist es keine Entlastung) … */
export const ENTLASTUNG_HOECHSTENS = 0.75;
/** … und nicht unter 55 % (darunter wurde mehr weggenommen als vorgesehen — ein Hinweis, kein Verstoss). */
export const ENTLASTUNG_MINDESTENS = 0.55;
/** Im Wiedereinstieg beginnt der Umfang bei rund 60 % dessen vor der Pause (Abschnitt 11) … */
export const WIEDEREINSTIEG_START_ANTEIL = 0.6;
/** … und steigt sechs Wochen lang um 10 % je Woche (0.6 x 1.1^5 = 0.97). */
export const WIEDEREINSTIEG_UMFANG_WOCHEN = 6;

/**
 * Woran ein Name eine Entlastungswoche behauptet: er BEGINNT damit ("Entlastungswoche",
 * "Woche 4: Deload", "Regeneration nach dem Rennen"). Ein Name, der sie nur erwaehnt
 * ("Aufbauwoche (nach der Entlastung)", "Block 2, danach Deload"), meint eine andere
 * Woche — bis zum 16.11.2026 galt auch er als Entlastung, und der Zweitversuch kuerzte
 * eine Aufbauwoche auf 70 % (Pruefer-Befund).
 */
export const ENTLASTUNG_WORT = /^\s*(?:(?:woche|kw)\s*\d+\s*[:–—-]?\s*)?(?:entlastung|deload|regeneration|erholung|ruhewoche|recovery)/i;

export type UmfangEinheit = {
  date: string;
  type: string;
  title?: string | null;
  durationMin: number;
  /** Gesamtzeit samt Stopps, wo die Quelle sie liefert (activities.gesamt_min). */
  gesamtMin?: number | null;
  /** Fuer den vergessenen Stopp (lib/messfehler.ts). Pflicht, damit keine Rechnung sie still weglaesst. */
  distanceKm: number | null | undefined;
  avgHr: number | null | undefined;
  garminDetail: unknown;
};

/**
 * Wie viel der Stopps zaehlt: hoechstens ein Viertel der Bewegungszeit (kalibrierbar). Manche
 * Quellen liefern als Dauer die Bewegungszeit, die Planzeile meint die ganze Dauer — eine
 * Stadtfahrt von 90 Minuten steht dort mit rund 78. Ohne Ausgleich sank die Grenze (Schnitt +10 %)
 * Woche fuer Woche, obwohl der Athlet genau den Plan fuhr (Pruefer-Befund zu Etappe 2). Der
 * Deckel haelt eine Kaffeepause von einer Stunde draussen.
 */
export const STOPP_ANTEIL_MAX = 0.25;

/**
 * Die Minuten einer Aufzeichnung fuer den Wochenumfang: die Gesamtzeit, wenn die Quelle sie
 * kennt, aber hoechstens die Bewegungszeit plus STOPP_ANTEIL_MAX. Ohne Gesamtzeit
 * (heute alle Quellen, siehe activities.gesamt_min) die Dauer wie bisher.
 */
export function umfangsMinuten(e: Aufzeichnung & { gesamtMin?: number | null }): number {
  // Ohne die Zeit, in der die Uhr nach dem Training weiterlief.
  const bewegt = Math.max(0, trainierteMinuten(e) || 0);
  if (typeof e.gesamtMin !== "number" || !(e.gesamtMin > bewegt)) return bewegt;
  return Math.min(e.gesamtMin, Math.round(bewegt * (1 + STOPP_ANTEIL_MAX)));
}
export type UmfangPlanZeile = {
  date: string;
  title: string;
  sessionTyp?: string | null;
  durationMin?: number | null;
  outcome?: string | null;
  /** Vereinbart (Pin): ein zweiter Versuch kann die Zeile nicht kuerzen. */
  pinned?: boolean | null;
  /** Steht aus anderem Grund fest (die Einheit einer Verabredung). */
  fest?: boolean | null;
  /** planned_workouts.herkunft — ein Platzhalter des Standardplans ist kein Training. */
  herkunft?: string | null;
};

/** Warum eine Woche nicht zum Schnitt zaehlt. */
export type WochenGrund = "ohne" | "ausserhalb" | "krank" | "ausfall" | "luecke";

export type WochenSchnitt = {
  /** Der Schnitt in Minuten je Woche — null, wenn er sich nicht rechnen laesst. */
  minuten: number | null;
  /** Die letzten vier Wochen (Montag) mit ihren Minuten, auch die, die nicht zaehlen — und weiter zurueck bis zur aeltesten, die zaehlt. */
  wochen: { montag: string; minuten: number; zaehlt: boolean; grund?: WochenGrund }[];
  /** Wie viele davon zaehlen. */
  mitDaten: number;
  /** So viele Wochen direkt davor fielen aus (krank, Ausfall, gar kein Training): die erste Woche danach steigert noch nicht. */
  ausfall?: number;
  /** Mehr als zwei Wochen am Stueck krank oder ausgefallen: so viel trainierte er in der letzten davon. Von dort geht es schrittweise zurueck. */
  zuletzt?: number;
  /** Nur neue Konten ohne genug Aufzeichnungen (lib/aufnahme.ts): seine Angabe, oder das untere Ende seiner Stufe. */
  quelle?: "angabe" | "start";
};

const minutenVonEinheit = (e: UmfangEinheit) => (istLastfrei(e.type, e.title ?? "") || !zaehltZumUmfang(e) ? 0 : umfangsMinuten(e));
/** Die Minuten einer Planzeile. Ruhetag, ausgefallen, Lastfreies und ein Tag auf der Piste zaehlen null. */
export const minutenVonZeile = (z: UmfangPlanZeile) =>
  z.sessionTyp === "ruhe" || z.outcome === "ausgefallen" || istLastfreiTitel(z.title) || !zaehltZumUmfang({ title: z.title }) ? 0 : Math.max(0, z.durationMin ?? 0);
/** Laesst sich in der Planung nicht kuerzen. Ein Rennen ist so lang, wie es ist. */
const istFest = (z: UmfangPlanZeile) => z.fest === true || z.pinned === true || z.sessionTyp === "fix" || z.sessionTyp === "wettkampf";

/** Die Tage mit einer echten Aufzeichnung (ohne Lastfreies): nur Wochen mit einer davon zaehlen zum Schnitt. */
export function aufzeichnungsTage(einheiten: readonly UmfangEinheit[]): Set<string> {
  return new Set(einheiten.filter((e) => minutenVonEinheit(e) > 0).map((e) => e.date));
}

/**
 * Die Minuten je Tag bis und mit heute: die Aufzeichnung, dazu der Teil eines festen
 * Termins oder einer Krafteinheit, die im Plan standen und nicht als ausgefallen gemeldet
 * sind, den keine Aufzeichnung derselben Sportart deckt. Dieselbe Regel wie im
 * Wochenvertrag fuer die Kraft: die Aufzeichnung allein beweist nie, dass keine war —
 * Kraft und Vereinstraining laufen oft ohne Uhr. Eine Ausdauereinheit ohne Aufzeichnung
 * zaehlt nicht: die steht fast immer auf der Uhr, und fehlt sie, ist sie meist ausgefallen.
 *
 * Ein Termin ohne erkennbare Sportart ("Vereinstraining") gilt nur von einer Aufzeichnung
 * als gedeckt, die mindestens halb so lang ist — der Spaziergang zum Training deckt ihn
 * nicht, und ein Spaziergang ist ohnehin lastfrei. Platzhalter des Standardplans zaehlen nie.
 */
export function vergangeneMinutenJeTag(einheiten: readonly UmfangEinheit[], vergangen: readonly UmfangPlanZeile[], heute: string): Map<string, number> {
  const tage = new Map<string, number>();
  for (const e of einheiten) {
    if (e.date > heute) continue;
    tage.set(e.date, (tage.get(e.date) ?? 0) + minutenVonEinheit(e));
  }
  for (const z of vergangen) {
    if (z.date >= heute || (z.sessionTyp !== "fix" && z.sessionTyp !== "kraft") || z.herkunft === "standard") continue;
    const geplant = minutenVonZeile(z);
    if (geplant === 0) continue;
    const familie = z.sessionTyp === "kraft" ? "kraft" : sportFamilie(z.title);
    const amTag = einheiten.filter((e) => e.date === z.date && minutenVonEinheit(e) > 0);
    const gedeckt =
      familie == null
        ? Math.max(0, ...amTag.filter((e) => minutenVonEinheit(e) >= geplant / 2).map(minutenVonEinheit))
        : amTag.filter((e) => sportFamilie(e.type, e.title ?? undefined) === familie).reduce((s, e) => s + minutenVonEinheit(e), 0);
    if (gedeckt < geplant) tage.set(z.date, (tage.get(z.date) ?? 0) + (geplant - gedeckt));
  }
  return tage;
}

/** Die Woche, auf die sich die Rampe bezieht: am Sonntag die naechste (die laufende ist gelaufen), sonst die laufende. */
export function bezugsMontag(heute: string): string {
  const laufend = wochenMontag(heute);
  return weekdayShortZurich(heute) === "So" ? shiftIsoDate(laufend, 7) : laufend;
}

const wochenZwischen = (von: string, bis: string) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / (7 * 86_400_000));

const TAGE: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const minutenAb = (proTag: ReadonlyMap<string, number>, montag: string) => TAGE.reduce((s, t) => s + (proTag.get(shiftIsoDate(montag, t)) ?? 0), 0);
const mittel = (wochen: readonly { minuten: number }[]) => (wochen.length >= MIN_WOCHEN_MIT_DATEN ? Math.round(wochen.reduce((s, w) => s + w.minuten, 0) / wochen.length) : null);
const median = (werte: readonly number[]): number => {
  const s = [...werte].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};

/**
 * Der reale Schnitt seiner letzten normalen Wochen vor der Woche von `bezug` (Dateikopf, NORMALE WOCHEN).
 * `ausserhalb`: Wochen, die nicht zaehlen, obwohl trainiert wurde (Trainingslager,
 * Entlastungswoche). `aufgezeichnet`: die Tage mit einer Aufzeichnung — fehlt sie, zaehlt
 * jede Woche mit Minuten. `krank`: war er an diesem Tag krank oder erst im Wiedereinstieg?
 * `ohnePauseBis` (profile.fundament): bis dahin hat er nach eigenen Worten trainiert, nur nicht alles aufgezeichnet.
 */
export function wochenSchnitt(
  proTag: ReadonlyMap<string, number>,
  bezug: string,
  opts: { ausserhalb?: (montag: string) => boolean; aufgezeichnet?: ReadonlySet<string>; krank?: (tag: string) => boolean; ohnePauseBis?: string | null } = {},
): WochenSchnitt {
  const vor = wochenMontag(bezug);
  // Die neuste Woche zuerst.
  const alle = Array.from({ length: SCHNITT_FENSTER_WOCHEN }, (_, i) => {
    const montag = shiftIsoDate(vor, -7 * (i + 1));
    const tage = TAGE.map((t) => shiftIsoDate(montag, t));
    const minuten = Math.round(minutenAb(proTag, montag));
    const belegt = minuten > 0 && (opts.aufgezeichnet == null || tage.some((d) => opts.aufgezeichnet!.has(d)));
    const grund = !belegt ? "ohne" : opts.ausserhalb?.(montag) === true ? "ausserhalb" : null;
    return { montag, minuten, grund: grund as WochenGrund | null, krank: tage.some((d) => opts.krank?.(d) === true) };
  });
  const letzte = alle.slice(0, SCHNITT_WOCHEN);
  // Ohne eine einzige belegte Woche in den letzten vier sagt auch eine aeltere nichts mehr ueber heute.
  const frisch = letzte.some((w) => w.grund !== "ohne");
  // Eine Luecke in den Daten misst sich an seinen staerksten Wochen: bei vier lueckenhaften ist ihr Median selbst zu tief.
  const starke = alle.filter((w) => w.grund == null && !w.krank).map((w) => w.minuten).sort((a, b) => b - a).slice(0, U.normaleWochen);
  const luecke = (w: { montag: string; minuten: number; krank: boolean }) =>
    opts.ohnePauseBis != null && w.montag <= opts.ohnePauseBis && !w.krank && starke.length >= MIN_WOCHEN_MIT_DATEN && w.minuten < median(starke) * U.ausfallAnteil;
  for (const w of alle) if (w.grund == null && luecke(w)) w.grund = "luecke";
  const moeglich = alle.filter((w) => w.grund == null);
  const gesund = moeglich.filter((w) => !w.krank);
  const ueblich = gesund.length >= MIN_WOCHEN_MIT_DATEN ? median(gesund.map((w) => w.minuten)) : null;
  const tief = (w: { minuten: number }) => ueblich != null && w.minuten < ueblich * U.ausfallAnteil;
  if (ueblich != null) {
    let gefunden = 0;
    let uebersprungen = 0;
    for (const w of gesund) {
      if (gefunden === SCHNITT_WOCHEN) break;
      if (tief(w)) uebersprungen++;
      else gefunden++;
    }
    for (const w of moeglich) {
      if (w.krank ? w.minuten < ueblich : tief(w) && uebersprungen <= U.ausfallWochenMax) w.grund = w.krank ? "krank" : "ausfall";
    }
  }
  const normal = alle.filter((w) => w.grund == null);
  const nah = normal.filter((w) => letzte.includes(w));
  const uebrige = alle.filter((w) => w.grund === "krank" || w.grund === "ausfall").sort((a, b) => b.minuten - a.minuten);
  const zaehlen = !frisch ? [] : nah.length >= U.normaleWochen ? nah : [...normal, ...uebrige].slice(0, U.normaleWochen);
  const bis = Math.max(SCHNITT_WOCHEN, ...zaehlen.map((w) => alle.indexOf(w) + 1));

  let ausfall = 0;
  while (alle[ausfall]?.grund != null && alle[ausfall].grund !== "ausserhalb" && tief(alle[ausfall]) && !luecke(alle[ausfall]) && !zaehlen.includes(alle[ausfall])) ausfall++;
  // Entlastung, Lager und eine Woche ohne Aufzeichnung sagen nicht, ob er schwaecher war: die zaehlen hier nicht mit.
  const aussagend = alle.filter((w) => w.grund !== "ausserhalb" && w.grund !== "luecke" && (w.grund !== "ohne" || w.krank));
  const amStueck = aussagend.findIndex((w) => w.grund == null);
  return {
    minuten: mittel(zaehlen),
    wochen: alle
      .slice(0, bis)
      .reverse()
      .map((w) => ({ montag: w.montag, minuten: w.minuten, zaehlt: zaehlen.includes(w), ...(w.grund && !zaehlen.includes(w) ? { grund: w.grund } : {}) })),
    mitDaten: zaehlen.length,
    ...(ausfall > 0 ? { ausfall } : {}),
    ...(amStueck > U.ausfallWochenMax ? { zuletzt: aussagend[0].minuten } : {}),
  };
}

/**
 * Der Schnitt EINER Sportart ueber dieselben Wochen, die fuer den ganzen Umfang zaehlen (lib/lastJeSportart.ts).
 * Wer in einer davon nur Rad fuhr, lief in ihr null Minuten.
 */
export function schnittUeber(proTag: ReadonlyMap<string, number>, gesamt: WochenSchnitt): WochenSchnitt {
  const wochen = gesamt.wochen.map((w) => ({ ...w, minuten: Math.round(minutenAb(proTag, w.montag)) }));
  return { minuten: mittel(wochen.filter((w) => w.zaehlt)), wochen, mitDaten: gesamt.mitDaten, ...(gesamt.ausfall ? { ausfall: gesamt.ausfall } : {}) };
}

/** Was die Steigerung aufhaelt: ausgefallene Wochen direkt davor, oder der Aufbau nach einer Krankheit. */
export type AufbauLage = { ausfall?: number; rueckkehr?: readonly Rueckkehr[] };

/**
 * Wie viele Rampen-Schritte eine Woche vom Schnitt entfernt ist: die Bezugswoche 1, die naechste 2 …
 * Direkt nach einer Ausfallwoche beginnt es bei 0 (hoechstens der Schnitt selbst), und nach einer
 * Krankheit kommt der erste Schritt in der ersten ganzen Woche nach dem Aufbau.
 */
export function schritteBis(montag: string, heute: string, lage: AufbauLage = {}): number {
  const woche = wochenMontag(montag);
  const bezug = bezugsMontag(heute);
  const erste = woche < bezug ? woche : bezug;
  const nachAufbau = (lage.rueckkehr ?? []).map((r) => wochenMontag(shiftIsoDate(r.ende, 6))).reduce((a, b) => (a > b ? a : b), "");
  if (nachAufbau > erste) return woche < nachAufbau ? 0 : wochenZwischen(nachAufbau, woche) + 1;
  return wochenZwischen(erste, woche) + (lage.ausfall ? 0 : 1);
}

/** Kommt der Umfang in dieser Woche nach einer Krankheit in Stufen zurueck? Das geht jeder anderen Regel vor. */
export function imAufbau(montag: string, rueckkehr: readonly Rueckkehr[] | undefined): Rueckkehr[] {
  return (rueckkehr ?? []).filter((r) => r.von <= shiftIsoDate(montag, 6) && r.ende > montag);
}

/** Der Anteil am ueblichen Tag, den eine Stufe traegt. */
const anteilAm = (tag: string, r: Rueckkehr): number => (tag < r.von || tag >= r.ende ? 1 : tag < r.ab ? r.davor : tag < r.stufe2 ? r.anteile[0] : r.anteile[1]);

/**
 * Die Minuten, die eine Woche im Aufbau nach einer Krankheit traegt, auf den Tag gerechnet: jeder Tag
 * seinen Anteil an einem Siebtel des Schnitts. Vor der Freigabe zaehlt, was wirklich war (oft nichts).
 * Eine kurze lockere Einheit geht ab der Freigabe immer. Null, wenn die Woche nicht dazugehoert.
 */
export function minutenImAufbau(montag: string, k: Pick<UmfangKontext, "heute" | "vergangenProTag" | "rueckkehr">, schnitt: number): number | null {
  const stufen = imAufbau(montag, k.rueckkehr);
  if (stufen.length === 0) return null;
  const ab = stufen.map((r) => r.ab).reduce((a, b) => (a > b ? a : b));
  let gemacht = 0;
  let erlaubt = 0;
  for (const t of TAGE) {
    const d = shiftIsoDate(montag, t);
    if (d < ab && d < k.heute) gemacht += k.vergangenProTag.get(d) ?? 0;
    else erlaubt += (Math.min(...stufen.map((r) => anteilAm(d, r))) * schnitt) / 7;
  }
  const mindestens = shiftIsoDate(montag, 6) >= ab ? STARTWERTE.lastJeSportart.kuerzesteLockereMin : 0;
  return Math.round(gemacht + Math.max(erlaubt, mindestens));
}

/** Das Hoechste, was eine Woche `schritte` Wochen nach dem Schnitt tragen darf. */
export function erlaubteMinuten(schnitt: number, schritte: number): number {
  if (schnitt < KLEINER_SCHNITT_MIN) return Math.round(schnitt + RAMPE_KLEIN_MIN * schritte);
  return Math.round(schnitt * (1 + RAMPE_ANTEIL) ** schritte);
}

/** Der Weg zurueck nach einer Verletzung: ab dieser Woche (Montag), gemessen an den Minuten je Woche davor. */
export type WegZurueck = {
  abMontag: string;
  vorher: number;
  /** Eine Entlastungswoche, die erst kommt: in ihr trainiert er mit Absicht weniger, die Stufe bleibt danach stehen. */
  entlastungAm?: (montag: string) => boolean;
};
export type WegStufe = {
  /** So viel traegt die Woche. */
  grenze: number;
  /** So viel trug er zuletzt, zu Beginn die erste Stufe: daran misst sich eine Entlastungswoche. */
  zuletzt: number;
  /** Er hat den Umfang von davor in einer ganzen Woche wieder geschafft. */
  zurueck: boolean;
};

/**
 * Die Stufe einer Woche auf dem Weg zurueck, null davor und danach. Fuer vergangene Wochen zaehlt, was er
 * wirklich trainierte; die laufende und die kommenden gelten als geschafft, wie geplant. `naechste` ist die
 * Steigerung (fuer den ganzen Umfang eine andere als fuer eine einzelne Sportart).
 */
export function stufeNachVerletzung(
  montag: string,
  weg: WegZurueck | null | undefined,
  k: Pick<UmfangKontext, "heute" | "vergangenProTag">,
  naechste: (minuten: number) => number = (minuten) => erlaubteMinuten(minuten, 1),
): WegStufe | null {
  if (!weg || weg.vorher <= 0 || montag < weg.abMontag || wochenZwischen(weg.abMontag, montag) >= U.wegZurueckWochen) return null;
  const bezug = bezugsMontag(k.heute);
  let stufe = weg.vorher * WIEDEREINSTIEG_START_ANTEIL;
  let zuletzt = stufe;
  for (let w = weg.abMontag; w < montag; w = shiftIsoDate(w, 7)) {
    const geschafft = w < bezug ? minutenAb(k.vergangenProTag, w) >= stufe * U.stufeErreichtAnteil : weg.entlastungAm?.(w) !== true;
    if (!geschafft) continue;
    zuletzt = stufe;
    stufe = Math.min(weg.vorher, naechste(stufe));
  }
  return { grenze: Math.round(stufe), zuletzt: Math.round(zuletzt), zurueck: zuletzt >= weg.vorher };
}

export type UmfangKontext = {
  heute: string;
  /** Der reale Schnitt vor der Bezugswoche (am Sonntag: vor der naechsten Woche). */
  schnitt: WochenSchnitt;
  /**
   * Der Schnitt vor einer beliebigen Woche — fuer die laufende Woche am Sonntag, deren
   * Grenze noch am Schnitt davor haengt. Fehlt er, gilt `schnitt`.
   */
  schnittVor?: (montag: string) => WochenSchnitt;
  /** Die Minuten der vergangenen Tage (Aufzeichnung samt festem Termin). */
  vergangenProTag: ReadonlyMap<string, number>;
  /** Ist die Woche ab diesem Montag eine Entlastungswoche des Zyklus? */
  entlastungAm?: (montag: string) => boolean;
  /**
   * Lager, Rennserie, Krankheit: eine eigene Besetzung, keine Pruefung. Der Aufbau nach einer
   * Krankheit (`rueckkehr`) geht dem vor: dort wird die Grenze seiner Stufe geprueft.
   */
  ausgenommenAm?: (montag: string) => boolean;
  /** Die Stufen, in denen der Umfang nach einer Krankheit zurueckkommt (lib/krankheit.ts). */
  rueckkehr?: readonly Rueckkehr[];
  /** Das Wochenziel des Profils in Minuten: bis dorthin steigt die Rampe, darueber nicht. */
  wochenzielMin?: number | null;
  /**
   * Ein Wiedereinstieg nach einer Pause: ab dieser Woche (Montag) hoechstens 60 % des
   * Umfangs vor der Pause, +10 % je Woche, sechs Wochen lang.
   */
  wiedereinstieg?: { abMontag: string; vorher: number; /** Die Pause begann, als er verletzt war: sie bremst nie unter den Weg zurueck. */ verletzt?: boolean } | null;
  /** Der Weg zurueck nach einer Verletzung (Dateikopf). Null ohne Verletzung, solange sie offen ist und wenn unbekannt ist, was er davor trainierte. */
  nachVerletzung?: WegZurueck | null;
  /**
   * Der Montag der Woche, die der gespeicherte Plan selbst Entlastung, Regeneration oder
   * Erholung nennt (das Label des letzten Neuaufbaus, athlete_profiles.plan_phase_woche).
   * /plan, das Edit-Werkzeug und das Netz pruefen sie wie der Neuaufbau, der sein eigenes
   * Label ausdruecklich mitgibt (umfangsVerstoesse, dritter Parameter).
   */
  benanntEntlastung?: string | null;
  /** Dieselbe Frage fuer jede Sportart mit Stossbelastung einzeln (lib/lastJeSportart.ts, R-128). */
  jeSportart?: LastJeSportart | null;
  /**
   * Die Minuten einer Woche, die sein Trainer oder er selbst vorgegeben hat (lib/makroplan.ts, R-127):
   * eine ausdrueckliche Vorgabe geht der Lastbegrenzung vor. Ob die Woche sie einhaelt, prueft der
   * Makroplan; hier ist sie die Grenze, und nichts wird gekuerzt.
   */
  vorgabeMin?: (montag: string) => number | null;
  /**
   * Eine Woche, die er nach der Rueckfrage mit mehr Minuten wollte, als die Rechnung hergibt
   * (lib/bestaetigteWoche.ts): ihr Stand ist die Grenze. Niemand kuerzt sie von sich aus, und fuer noch
   * mehr braucht es ein neues Ja. Null ohne sein Ja und im Aufbau nach einer Krankheit.
   */
  bestaetigt?: (montag: string) => number | null;
};

/**
 * Nach mehreren schwachen Wochen am Stueck (`WochenSchnitt.zuletzt`): in der ersten Woche 60 % des
 * Schnitts, oder 30 % mehr als zuletzt, wenn das weiter ist; dann je Woche 30 % dazu, und vom Schnitt
 * an die normale Steigerung. Dieselben Schritte wie nach einer Krankheit, nur an dem gemessen, was er
 * in dieser Zeit noch trainiert hat.
 */
export function schrittweise(schnitt: number, zuletzt: number, woche: number): number {
  const schritt = U.zurueckSchritt * schnitt;
  const erste = Math.max(U.zurueckAb * schnitt, zuletzt + schritt);
  const bisSchnitt = Math.max(0, Math.ceil((schnitt - erste) / schritt));
  return woche < bisSchnitt ? Math.round(erste + woche * schritt) : erlaubteMinuten(schnitt, woche - bisSchnitt + 1);
}

export type WochenGrenze = {
  grenze: number;
  /** Der Schnitt, an dem die Rampe haengt (null im Wiedereinstieg ohne eigenen Schnitt). */
  schnitt: number | null;
  /** Woher die Grenze kommt: die Rampe, das erreichte Wochenziel, der Weg zurueck nach mehreren schwachen Wochen, der Wiedereinstieg nach einer Pause, der Weg zurueck nach einer Verletzung, der Aufbau nach einer Krankheit — oder seine Vorgabe oder sein Ja nach der Rueckfrage. */
  grund: "rampe" | "ziel" | "schrittweise" | "wiedereinstieg" | "verletzung" | "krankheit" | "vorgabe" | "bestaetigt";
  /** Hoechstens der Schnitt selbst: direkt davor fielen Wochen aus, die Steigerung kommt erst danach. */
  ohneSteigerung?: boolean;
  /** Nur bei einer Vorgabe und nach seinem Ja: was ohne sie gaelte. Der Coach nennt ihm beide Zahlen, wenn sie weit auseinanderliegen. */
  ohneVorgabe?: number | null;
  /** Nur nach seinem Ja: woher die gerechnete Zahl kommt. Sonst erklaerte der Coach die bestaetigte Zahl mit dem Schnitt. */
  gerechnetAus?: WochenGrenze["grund"];
};

/** Der Schnitt, an dem die Woche ab `montag` haengt. */
export const schnittFuer = (montag: string, k: UmfangKontext): WochenSchnitt => (montag >= bezugsMontag(k.heute) ? k.schnitt : (k.schnittVor?.(montag) ?? k.schnitt));

/** Die Grenze fuer die Woche ab `montag` — null, wenn sich keine rechnen laesst. */
export function grenzeFuer(montag: string, k: UmfangKontext): WochenGrenze | null {
  const s = schnittFuer(montag, k);
  let out: WochenGrenze | null = null;
  if (s.minuten != null && s.minuten > 0) {
    const schritte = schritteBis(montag, k.heute, { ausfall: s.ausfall, rueckkehr: k.rueckkehr });
    out = { grenze: erlaubteMinuten(s.minuten, schritte), schnitt: s.minuten, grund: "rampe", ...(schritte === 0 ? { ohneSteigerung: true } : {}) };
    const ziel = k.wochenzielMin;
    if (ziel != null && ziel > 0) {
      // Bis zum Wochenziel, nicht darueber. Liegt der Schnitt schon darueber, bleibt er.
      const deckel = Math.round(Math.max(ziel, s.minuten));
      if (out.grenze > deckel) out = { ...out, grenze: deckel, grund: "ziel" };
    }
    if (s.zuletzt != null) {
      const stufe = schrittweise(s.minuten, s.zuletzt, Math.max(0, wochenZwischen(bezugsMontag(k.heute), montag)));
      if (stufe < out.grenze) out = { grenze: stufe, schnitt: s.minuten, grund: "schrittweise" };
    }
  }
  // Zurueck zu dem, was er vor der Verletzung trainierte, aber nicht ueber sein Wochenziel hinaus.
  const hoechstes = k.wochenzielMin != null && k.wochenzielMin > 0 ? Math.round(Math.max(k.wochenzielMin, s.minuten ?? 0)) : Infinity;
  const weg = Math.min(stufeNachVerletzung(montag, k.nachVerletzung, k)?.grenze ?? 0, hoechstes);
  if (weg > (out?.grenze ?? 0)) out = { grenze: weg, schnitt: s.minuten, grund: "verletzung" };
  const w = k.wiedereinstieg;
  if (w && w.vorher > 0 && montag >= w.abMontag) {
    const i = wochenZwischen(w.abMontag, montag);
    if (i < WIEDEREINSTIEG_UMFANG_WOCHEN) {
      const ausPause = Math.round(w.vorher * WIEDEREINSTIEG_START_ANTEIL * (1 + RAMPE_ANTEIL) ** i);
      // Trainierte er schon vor der Pause weniger, weil er verletzt war, zaehlt der Umfang vor der Verletzung.
      const ausVerletzung = w.verletzt === true && weg > ausPause;
      const deckel = ausVerletzung ? weg : ausPause;
      if (out == null || deckel < out.grenze) out = { grenze: deckel, schnitt: s.minuten, grund: ausVerletzung ? "verletzung" : "wiedereinstieg" };
    }
  }
  const stufe = s.minuten ? minutenImAufbau(montag, k, s.minuten) : null;
  if (stufe != null && (out == null || stufe <= out.grenze)) out = { grenze: stufe, schnitt: s.minuten, grund: "krankheit" };
  const vorgabe = k.vorgabeMin?.(montag);
  if (vorgabe == null || vorgabe <= 0) {
    const seine = k.bestaetigt?.(montag);
    return out && seine != null && seine > out.grenze ? { grenze: seine, schnitt: s.minuten, grund: "bestaetigt", ohneVorgabe: out.grenze, gerechnetAus: out.grund } : out;
  }
  // Im Aufbau nach einer Krankheit hebt keine Vorgabe die Stufe auf.
  if (out && stufe != null && out.grenze < vorgabe) return out;
  return { grenze: vorgabe, schnitt: s.minuten, grund: "vorgabe", ohneVorgabe: out?.grenze ?? null };
}

/**
 * Woran sich eine Entlastungswoche misst: am Schnitt. Auf dem Weg zurueck nach einer Verletzung an dem, was
 * er schon wieder traegt, wenn das mehr ist: sonst fiele sie nach zwei guten Wochen auf die verletzten zurueck.
 */
export function entlastungBezug(montag: string, k: UmfangKontext): { minuten: number; nachVerletzung: boolean } | null {
  const schnitt = schnittFuer(montag, k).minuten ?? 0;
  const weg = stufeNachVerletzung(montag, k.nachVerletzung, k)?.zuletzt ?? 0;
  return schnitt <= 0 && weg <= 0 ? null : { minuten: Math.max(schnitt, weg), nachVerletzung: weg > schnitt };
}

/** Das Hoechste einer Entlastungswoche, oder was er nach der Rueckfrage mehr wollte. `bezug`: aus entlastungBezug. */
export const entlastungBis = (montag: string, bezug: number, k: UmfangKontext): number => Math.max(Math.round(bezug * ENTLASTUNG_HOECHSTENS), k.bestaetigt?.(montag) ?? 0);

export type UmfangsVerstoss = {
  montag: string;
  art: "zuViel" | "keineEntlastung" | "zuWenigEntlastung";
  /** Die ganze Woche: vor heute trainiert plus ab heute geplant. */
  geplant: number;
  /** Die Grenze, gegen die gezaehlt wurde (bei Entlastung: das Hoechste). */
  grenze: number;
  /**
   * Zaehlt fuer den zweiten Versuch: zu viel (oder keine Entlastung), und der Teil,
   * den die Planung aendern darf, laesst sich kuerzen. Steht die Woche allein durch
   * Trainiertes, Termine und Vereinbartes darueber, ist es ein Befund ohne zweiten
   * Versuch. Zu wenig ist eine Abwaegung.
   */
  hart: boolean;
  text: string;
};

const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const prozent = (anteil: number) => `${Math.round(anteil * 100)} %`;

/** Die Stufen nach einer Krankheit als Halbsatz: «bis und mit 19.01. rund 60 % davon, bis und mit 26.01. rund 90 %, dann wieder die normale Steigerung». */
export function aufbauText(r: Rueckkehr, heute: string): string {
  const bis = (tag: string, anteil: number, wovon = "") => (heute < tag ? `bis und mit ${kurzDatum(shiftIsoDate(tag, -1))} rund ${prozent(anteil)}${wovon}, ` : "");
  return `${bis(r.stufe2, r.anteile[0], " seines Schnitts")}${bis(r.ende, r.anteile[1], heute < r.stufe2 ? "" : " seines Schnitts")}dann wieder die normale Steigerung`;
}

/** So viel darf je Woche hoechstens dazukommen. */
const mehrJeWoche = (schnitt: number): string => (schnitt < KLEINER_SCHNITT_MIN ? `+${RAMPE_KLEIN_MIN} Min` : `+${prozent(RAMPE_ANTEIL)}`);

/** Die Steigerung auf dem Weg zurueck: hoeher als der Schnitt, darum gehoert sie zu jeder Erklaerung dieser Grenze. */
const wegSteigerung = (vorher: number): string =>
  `nach jeder Woche, die er schafft, +${prozent(RAMPE_ANTEIL)}${vorher * WIEDEREINSTIEG_START_ANTEIL < KLEINER_SCHNITT_MIN ? ` (unter ${KLEINER_SCHNITT_MIN} Min +${RAMPE_KLEIN_MIN} Min)` : ""}, bis er wieder dort ist`;

/** Jede Woche hinter dem Schnitt, und warum eine nicht zaehlt. */
const wochenDahinter = (s: WochenSchnitt): string =>
  s.wochen.map((w) => `${kurzDatum(w.montag)} ${w.minuten}${w.zaehlt ? "" : ` zaehlt nicht${w.grund ? `, ${GRUND_WORT[w.grund]}` : ""}`}`).join("; ");

/** Woher eine Grenze kommt, als Halbsatz im Befund. */
function woher(g: WochenGrenze, montag: string, k: UmfangKontext): string {
  const schnitt = `realer Schnitt seiner letzten normalen Wochen ${g.schnitt} Min`;
  if (g.grund === "wiedereinstieg") return `Wiedereinstieg: rund 60 % des Umfangs vor der Pause, +10 % je Woche`;
  if (g.grund === "verletzung") return `Weg zurueck nach der Verletzung: davor waren es ${k.nachVerletzung?.vorher} Min je Woche, begonnen bei rund ${prozent(WIEDEREINSTIEG_START_ANTEIL)}, ${wegSteigerung(k.nachVerletzung?.vorher ?? 0)}`;
  if (g.grund === "krankheit") return `Aufbau nach der Krankheit, ${schnitt}: ${imAufbau(montag, k.rueckkehr).map((r) => aufbauText(r, k.heute)).join("; ")}`;
  if (g.grund === "schrittweise") return `schrittweise zurueck nach mehreren Wochen mit wenig Training, ${schnitt}`;
  if (g.grund === "vorgabe") return `so vorgegeben`;
  if (g.grund === "bestaetigt") return `so viel hat er nach der Rueckfrage bestaetigt, gerechnet waeren es hoechstens ${g.ohneVorgabe} Min`;
  if (g.grund === "ziel") return `${schnitt}, bis zum Wochenziel von ${k.wochenzielMin} Min und nicht darueber`;
  if (g.ohneSteigerung) return `${schnitt}, noch ohne Steigerung, weil die Woche davor deutlich unter dem Schnitt lag`;
  return `${schnitt}, ${mehrJeWoche(g.schnitt ?? 0)} je Woche`;
}

/** Der Umfang, von dem aus gerechnet wird, mit den Wochen dahinter, und wie es von dort weitergeht. */
export type Grundlage = { basis: string; weiter: string };
/** Woher eine Grenze kommt: aus `grenzeFuer`, oder aus der Entlastungswoche. */
export type GrundDerGrenze = Pick<WochenGrenze, "ohneVorgabe"> & { grund: WochenGrenze["grund"] | "entlastung"; gerechnetAus?: WochenGrenze["grund"] | "entlastung" };

/**
 * Worauf die Grenze einer Woche beruht: die Antwort auf «von welcher Woche aus rechnest du das?»
 * (lib/wochenStand.ts grundlageText). Null bei einer Vorgabe und ohne Schnitt.
 *
 * Hat er mehr bestaetigt, ist das der Grund. Bis zum 31.12.2026 stand hinter seiner Zahl der Schnitt samt
 * Steigerung, und daraus liess sie sich nicht rechnen.
 */
export function grundlageDerGrenze(g: GrundDerGrenze, montag: string, k: UmfangKontext): Grundlage | null {
  const { grund } = g;
  if (grund === "vorgabe") return null;
  if (grund === "bestaetigt") {
    const gerechnet = grundlageDerGrenze({ grund: g.gerechnetAus ?? "rampe" }, montag, k);
    return gerechnet && { basis: gerechnet.basis, weiter: `mehr als gerechnet, weil er es nach der Rückfrage selbst so bestätigt hat (gerechnet wären es höchstens ${g.ohneVorgabe})` };
  }
  if (grund === "wiedereinstieg" && k.wiedereinstieg)
    return { basis: `sein Umfang vor der Pause, ${k.wiedereinstieg.vorher}`, weiter: `davon zu Beginn rund ${prozent(WIEDEREINSTIEG_START_ANTEIL)}, dann je Woche +${prozent(RAMPE_ANTEIL)}` };
  const bezug = grund === "entlastung" ? entlastungBezug(montag, k) : null;
  if (k.nachVerletzung && (grund === "verletzung" || bezug?.nachVerletzung))
    return {
      basis: `sein Umfang vor der Verletzung, ${k.nachVerletzung.vorher}`,
      weiter: bezug
        ? `davon trägt er zuletzt wieder ${bezug.minuten}, in der Entlastungswoche höchstens ${prozent(ENTLASTUNG_HOECHSTENS)} davon`
        : `davon zu Beginn rund ${prozent(WIEDEREINSTIEG_START_ANTEIL)}, dann ${wegSteigerung(k.nachVerletzung.vorher)}`,
    };
  const s = schnittFuer(montag, k);
  if (!s.minuten) return null;
  const basis =
    s.quelle === "angabe"
      ? `seine eigene Angabe, zuletzt rund ${s.minuten} (für einen Schnitt fehlen noch Aufzeichnungen)`
      : s.quelle
        ? `das untere Ende seiner Stufe, ${s.minuten} (wie viel er bisher trainierte, ist unbekannt)`
        : `der Schnitt seiner letzten normalen Wochen, ${s.minuten} (${wochenDahinter(s)})`;
  const weiter =
    grund === "entlastung"
      ? `davon in der Entlastungswoche höchstens ${prozent(ENTLASTUNG_HOECHSTENS)}`
      : grund === "krankheit"
        ? `nach der Krankheit ${imAufbau(montag, k.rueckkehr).map((r) => aufbauText(r, k.heute)).join("; ")}`
        : `${grund === "schrittweise" ? `zurück dorthin in Schritten von rund ${prozent(U.zurueckSchritt)} davon je Woche, danach` : "dazu"} je Woche höchstens ${mehrJeWoche(s.minuten)}`;
  return { basis, weiter };
}

type WochenTeile = { vorbei: number; geplant: number; fest: number };

/**
 * Die Minuten einer Woche: vor heute die vergangenen Tage, ab heute die Planzeilen.
 * `null`, wenn ab heute nicht jeder Tag der Woche eine Zeile hat (dann ist die Woche
 * nicht ausgeplant, und die naechste Planung plant sie mit ihrem Auftrag).
 */
export function wochenMinuten(zeilen: readonly UmfangPlanZeile[], k: Pick<UmfangKontext, "heute" | "vergangenProTag">, montag: string): number | null {
  const teile = wochenTeile(zeilen, k, montag);
  return teile ? teile.vorbei + teile.geplant : null;
}

/** Die Woche in ihre Teile: was vor heute trainiert wurde, was ab heute geplant ist, und was davon feststeht. */
function wochenTeile(zeilen: readonly UmfangPlanZeile[], k: Pick<UmfangKontext, "heute" | "vergangenProTag">, montag: string): WochenTeile | null {
  let vorbei = 0;
  let geplant = 0;
  let fest = 0;
  for (let t = 0; t < 7; t++) {
    const d = shiftIsoDate(montag, t);
    if (d < k.heute) {
      vorbei += k.vergangenProTag.get(d) ?? 0;
      continue;
    }
    const amTag = zeilen.filter((z) => z.date === d);
    if (amTag.length === 0) return null;
    for (const z of amTag) {
      const min = minutenVonZeile(z);
      geplant += min;
      if (istFest(z)) fest += min;
    }
  }
  return { vorbei: Math.round(vorbei), geplant: Math.round(geplant), fest: Math.round(fest) };
}

/** Darf ein zweiter Versuch die Woche unter `grenze` bringen — oder steht sie schon ohne das Aenderbare darueber? */
function kuerzbar(t: WochenTeile, grenze: number): boolean {
  const spielraum = Math.max(0, grenze - t.vorbei - t.fest);
  return t.geplant - t.fest > spielraum + UMFANG_SPIEL_MIN;
}

/** Was eine Woche schon traegt und nicht mehr aendert — fuer den Text. */
function festText(t: WochenTeile): string {
  const teile = [t.vorbei > 0 ? `${t.vorbei} Min schon trainiert` : "", t.fest > 0 ? `${t.fest} Min Termine und Vereinbartes` : ""].filter(Boolean);
  return teile.join(", ");
}

/**
 * Was gegen die Regel steht, je ausgeplanter Kalenderwoche ab der laufenden.
 *
 * `benanntEntlastung`: der Montag der Woche, die der Plan selbst Entlastung,
 * Regeneration oder Deload nennt (das Phasen-Label) — sie wird geprueft wie eine
 * Entlastungswoche des Zyklus, gleich, was der Zyklus sagt.
 */
export function umfangsVerstoesse(zeilen: readonly UmfangPlanZeile[], k: UmfangKontext, benanntEntlastung?: string | null): UmfangsVerstoss[] {
  if (zeilen.length === 0) return [];
  // Gibt der Aufrufer ein Label mit (der Neuaufbau seinen eigenen Vorschlag), gilt nur dieses;
  // sonst das gespeicherte des letzten Neuaufbaus (/plan, Edit-Werkzeug, Netz).
  const benannt = benanntEntlastung !== undefined ? benanntEntlastung : (k.benanntEntlastung ?? null);
  const montage = [...new Set(zeilen.filter((z) => z.date >= k.heute).map((z) => wochenMontag(z.date)))].sort();
  const out: UmfangsVerstoss[] = [];
  for (const montag of montage) {
    const aufbau = imAufbau(montag, k.rueckkehr).length > 0;
    if (!aufbau && k.ausgenommenAm?.(montag) === true) continue;
    // Die Stunden sind vorgegeben: an ihnen misst der Makroplan die Woche (lib/makroplan.ts makroBefunde).
    if (!aufbau && k.vorgabeMin?.(montag) != null) continue;
    const teile = wochenTeile(zeilen, k, montag);
    if (teile == null) continue;
    const woche = teile.vorbei + teile.geplant;
    const ab = `Woche ab ${kurzDatum(montag)}`;
    // Im Aufbau nach einer Krankheit ruht der Zyklus (Trainingsgrundlagen, Abschnitt 11.3).
    const entlastung = !aufbau && (k.entlastungAm?.(montag) === true || benannt === montag);
    if (entlastung) {
      const bezug = entlastungBezug(montag, k);
      if (bezug == null) continue;
      const b = bezug.minuten;
      const wovon = bezug.nachVerletzung ? `dem, was er nach der Verletzung zuletzt wieder trug (${b} Min)` : `dem realen Schnitt von ${b} Min`;
      const hoechstens = entlastungBis(montag, b, k);
      const ziel = `${Math.round(b * ENTLASTUNG_ZIEL.von)}–${Math.round(b * ENTLASTUNG_ZIEL.bis)} Min`;
      const warum = k.entlastungAm?.(montag) === true ? "Entlastungswoche des Zyklus" : "der Plan nennt sie Entlastung";
      if (woche > hoechstens + UMFANG_SPIEL_MIN) {
        const hart = kuerzbar(teile, hoechstens);
        out.push({
          montag,
          art: "keineEntlastung",
          geplant: woche,
          grenze: hoechstens,
          hart,
          text: hart
            ? `${ab} (${warum}): ${woche} Min geplant — eine Entlastungswoche liegt 30–35 % unter ${wovon}, also bei ${ziel}` +
              (teile.vorbei > 0 ? `; davon sind ${teile.vorbei} Min schon trainiert` : "") +
              `. Kuerze die Grundlage und lass die Intensitaet nur kurz anklingen, oder nenne die Woche nicht Entlastung.`
            : `${ab} (${warum}): ${woche} Min — ueber den ${ziel} einer Entlastungswoche, allein durch das, was feststeht (${festText(teile)}). Kein zweiter Versuch; sag es dem Athleten.`,
        });
      } else if (woche < Math.round(b * ENTLASTUNG_MINDESTENS)) {
        out.push({
          montag,
          art: "zuWenigEntlastung",
          geplant: woche,
          grenze: Math.round(b * ENTLASTUNG_MINDESTENS),
          hart: false,
          text: `${ab} (${warum}): nur ${woche} Min geplant — mehr als 45 % unter ${wovon}. Vorgesehen sind ${ziel}; mehr wegzunehmen kostet Form, ohne mehr Erholung zu bringen.`,
        });
      }
      continue;
    }
    const g = grenzeFuer(montag, k);
    if (g == null || woche <= g.grenze + UMFANG_SPIEL_MIN) continue;
    const hart = kuerzbar(teile, g.grenze);
    out.push({
      montag,
      art: "zuViel",
      geplant: woche,
      grenze: g.grenze,
      hart,
      text: hart
        ? `${ab}: ${woche} Min geplant — hoechstens ${g.grenze} Min (${woher(g, montag, k)}).` +
          (teile.vorbei > 0 ? ` Davon sind ${teile.vorbei} Min schon trainiert, es bleiben hoechstens ${Math.max(0, g.grenze - teile.vorbei)} Min.` : "") +
          ` Kuerze lockere Einheiten oder die lange Einheit; Ankereinheiten, Termine und harte Einheiten bleiben.`
        : `${ab}: ${woche} Min — ueber der Grenze von ${g.grenze} Min (${woher(g, montag, k)}), allein durch das, was feststeht (${festText(teile)}). Kein zweiter Versuch; sag dem Athleten, dass die Woche so voll ist.`,
    });
  }
  return out;
}

/**
 * Der Auftrag fuer den Neuaufbau, ans Ende des Kontexts: der Schnitt und die
 * Grenze je Woche des Fensters, die Entlastungswoche mit ihrem Ziel, und in der
 * laufenden Woche, was davon schon trainiert ist.
 */
export function umfangAuftrag(k: UmfangKontext, von: string, bis: string, wochenzielStunden?: number | null): string {
  const zeilen: string[] = [];
  for (let montag = wochenMontag(von); montag <= bis; montag = shiftIsoDate(montag, 7)) {
    const aufbau = imAufbau(montag, k.rueckkehr).length > 0;
    if (!aufbau && k.ausgenommenAm?.(montag) === true) continue;
    if (!aufbau && k.entlastungAm?.(montag) === true && k.vorgabeMin?.(montag) == null) {
      const b = entlastungBezug(montag, k)?.minuten;
      const seine = k.bestaetigt?.(montag);
      if (b != null)
        zeilen.push(
          `- Woche ab ${kurzDatum(montag)}: Entlastungswoche — ` +
            (seine != null && seine > Math.round(b * ENTLASTUNG_HOECHSTENS) ? `hoechstens ${seine} Min${ZUSATZ.bestaetigt}` : `${Math.round(b * ENTLASTUNG_ZIEL.von)}–${Math.round(b * ENTLASTUNG_ZIEL.bis)} Min`),
        );
      continue;
    }
    const g = grenzeFuer(montag, k);
    if (!g) continue;
    // Die laufende Woche: was schon trainiert ist, zaehlt mit (der Zweitversuch zaehlt beides).
    let vorbei = 0;
    for (let d = montag; d < k.heute && d <= shiftIsoDate(montag, 6); d = shiftIsoDate(d, 1)) vorbei += k.vergangenProTag.get(d) ?? 0;
    vorbei = Math.round(vorbei);
    const grund = g.ohneSteigerung && g.grund === "rampe" ? " (noch ohne Steigerung)" : ZUSATZ[g.grund];
    zeilen.push(
      `- Woche ab ${kurzDatum(montag)}: ${g.grund === "vorgabe" ? "" : "hoechstens "}${g.grenze} Min${grund}` +
        (vorbei > 0 ? `, davon schon trainiert ${vorbei} Min — fuer den Rest der Woche bleiben hoechstens ${Math.max(0, g.grenze - vorbei)} Min` : ""),
    );
  }
  if (zeilen.length === 0) return "";
  const b = k.schnitt.minuten;
  const schnitt =
    b != null && b > 0 && k.schnitt.quelle
      ? k.schnitt.quelle === "angabe"
        ? `Nach seiner Angabe trainierte er zuletzt rund ${b} Min je Woche; Aufzeichnungen fuer einen Schnitt gibt es noch nicht.`
        : `Sein Umfang ist unbekannt: gerechnet wird ab ${b} Min je Woche, dem unteren Ende seiner Stufe. Behaupte nicht, das sei sein bisheriger Umfang.`
      : b != null && b > 0
      ? `Realer Schnitt seiner letzten normalen Wochen: ${b} Min je Woche (${wochenDahinter(k.schnitt)}).`
      : `Ein realer Schnitt laesst sich noch nicht rechnen.`;
  const ausgefallen = k.schnitt.ausfall ? ` Direkt davor ${k.schnitt.ausfall === 1 ? "lag eine Woche" : `lagen ${k.schnitt.ausfall} Wochen`} deutlich darunter: die erste Woche bleibt beim Schnitt, gesteigert wird danach.` : "";
  const nachKrankheit = (k.rueckkehr ?? [])
    .filter((r) => r.ende > k.heute)
    .map((r) => ` Nach der Krankheit kommt der Umfang in Stufen zurueck${r.ab > k.heute ? ` (gerechnet, als waere er ab ${kurzDatum(r.ab)} beschwerdefrei)` : ""}: ${aufbauText(r, k.heute)}.`)
    .join("");
  const ziel =
    wochenzielStunden && wochenzielStunden > 0
      ? ` Das Wochenziel von ${wochenzielStunden} h ist die Zielgroesse: bis dorthin steigt der Umfang Schritt fuer Schritt, darueber nicht — es ist nicht die Planmenge.`
      : "";
  const steht = (grund: WochenGrenze["grund"]) => zeilen.some((z) => z.includes(ZUSATZ[grund]));
  // Sonst wirkt eine Grenze weit ueber dem Schnitt wie ein Fehler, und das Modell plant nach dem Schnitt.
  const verletzt =
    k.nachVerletzung && steht("verletzung")
      ? ` Nach der Verletzung misst sich der Umfang nicht am Schnitt, sondern an der Zeit davor: ${k.nachVerletzung.vorher} Min je Woche. Der Weg zurueck beginnt bei rund ${prozent(WIEDEREINSTIEG_START_ANTEIL)} davon, dann ${wegSteigerung(k.nachVerletzung.vorher)}.`
      : "";
  // Begann die Pause in der Verletzung, sagt der Satz darueber schon alles, und zwei verschiedene «davor» verwirren.
  const wieder =
    k.wiedereinstieg && (!verletzt || steht("wiedereinstieg")) ? ` Im Wiedereinstieg beginnt der Umfang bei rund 60 % der ${k.wiedereinstieg.vorher} Min vor der Pause und steigt um 10 % je Woche.` : "";
  return (
    `\n\n## Wochenumfang (gerechnet) — aus dem, was der Athlet wirklich trainiert\n` +
    `${schnitt}${ausgefallen}${verletzt}${nachKrankheit}${ziel}${wieder}\n` +
    `${zeilen.join("\n")}\n` +
    `Gezaehlt wird die Dauer jeder Einheit ausser Ruhetag, Stretching, Mobilitaet, Spaziergang und Golf; in der laufenden Woche zaehlt vor heute, was trainiert wurde. ` +
    `Eine Woche, die du Entlastung oder Regeneration nennst, liegt 30–35 % unter dem Schnitt — sonst heisst sie nicht so.`
  );
}

/** Der Grund einer Grenze hinter ihrer Zahl, im Auftrag an die Planung. */
const ZUSATZ: Record<WochenGrenze["grund"], string> = {
  rampe: "",
  ziel: " (Wochenziel)",
  schrittweise: " (schrittweise zurueck nach mehreren Wochen mit wenig Training)",
  wiedereinstieg: " (Wiedereinstieg)",
  verletzung: " (Weg zurueck nach der Verletzung)",
  krankheit: " (Aufbau nach der Krankheit, geht jeder Vorgabe vor)",
  vorgabe: " (so vorgegeben, siehe Makroplan)",
  bestaetigt: " (so viel hat er nach der Rueckfrage bestaetigt: deswegen wird nichts kuerzer, und es kommt nichts dazu)",
};

const GRUND_WORT: Record<WochenGrund, string> = {
  ohne: "nichts aufgezeichnet",
  ausserhalb: "Entlastung oder Trainingslager",
  krank: "krank",
  ausfall: "deutlich unter dem Ueblichen",
  luecke: "er trainierte, zeichnete aber nicht alles auf",
};

/** Behauptet dieser Name eine Entlastungswoche? */
export function nenntEntlastung(name: string | null | undefined): boolean {
  return ENTLASTUNG_WORT.test(name ?? "");
}
