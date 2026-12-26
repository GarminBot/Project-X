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
//   - Der Bezug ist der reale Schnitt der letzten vier ganzen Kalenderwochen.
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
// ── DIE BEZUGSWOCHE ─────────────────────────────────────────────────────────
// Der Schnitt gehoert zur Woche, die geprueft wird, nicht zum Tag der Pruefung.
// Am Sonntag ist die laufende Woche gelaufen: die naechste Woche ist dann Schritt 1
// auf einen Schnitt, der die laufende enthaelt — genau wie ab Montag. Bis zum
// 16.11.2026 bekam die Wochenplanung am Sonntagabend zwei Schritte auf den alten
// Schnitt, und derselbe Plan war am Montag "zu viel" (Pruefer-Befund).
//
// ── WIE GEZAEHLT WIRD ───────────────────────────────────────────────────────
// Minuten der echten Einheiten (zusammengefuehrt, jede reale Einheit einmal),
// ohne Stretching, Mobilitaet und Spaziergaenge (lib/lastfrei.ts) und ohne Tage
// auf der Piste (lib/pistentag.ts, R-156). Ein fester
// Termin oder eine Krafteinheit, die im Plan stand und nicht als ausgefallen
// gemeldet ist, zaehlt mit dem Teil ihrer geplanten Dauer, den keine Aufzeichnung
// derselben Sportart deckt: ein Vereinstraining ohne Uhr ist trotzdem Training,
// und die Motos der Uhr (Fahrzeit) sind nicht der ganze Fahrtag.
//
// Eine Woche zaehlt nur mit einer Aufzeichnung zum Schnitt (Ferien, Krankheit, Uhr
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

import type { LastJeSportart } from "./lastJeSportart";
import { istLastfreiTitel, istLastfrei } from "./lastfrei";
import { trainierteMinuten, type Aufzeichnung } from "./messfehler";
import { zaehltZumUmfang } from "./pistentag";
import { sportFamilie } from "./sportFamilie";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";

/** So viele ganze Kalenderwochen vor der Bezugswoche bilden den Schnitt. */
export const SCHNITT_WOCHEN = 4;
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

export type WochenSchnitt = {
  /** Der Schnitt in Minuten je Woche — null, wenn er sich nicht rechnen laesst. */
  minuten: number | null;
  /** Die vier Wochen (Montag) mit ihren Minuten, auch die, die nicht zaehlen. */
  wochen: { montag: string; minuten: number; zaehlt: boolean }[];
  /** Wie viele davon zaehlen (mit Daten). */
  mitDaten: number;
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

/**
 * Der reale Schnitt der vier ganzen Kalenderwochen vor der Woche von `bezug`.
 * `ausserhalb`: Wochen, die nicht zaehlen, obwohl trainiert wurde (Trainingslager,
 * Entlastungswoche). `aufgezeichnet`: die Tage mit einer Aufzeichnung — fehlt sie, zaehlt
 * jede Woche mit Minuten. `auchOhneMinuten`: fuer die Minuten EINER Sportart
 * (lib/lastJeSportart.ts) — wer in einer Woche nur Rad fuhr, lief in ihr null Minuten.
 */
export function wochenSchnitt(
  proTag: ReadonlyMap<string, number>,
  bezug: string,
  opts: { ausserhalb?: (montag: string) => boolean; aufgezeichnet?: ReadonlySet<string>; auchOhneMinuten?: boolean } = {},
): WochenSchnitt {
  const vor = wochenMontag(bezug);
  const wochen: WochenSchnitt["wochen"] = [];
  for (let i = SCHNITT_WOCHEN; i >= 1; i--) {
    const montag = shiftIsoDate(vor, -7 * i);
    let minuten = 0;
    let mitAufzeichnung = opts.aufgezeichnet == null;
    for (let t = 0; t < 7; t++) {
      const d = shiftIsoDate(montag, t);
      minuten += proTag.get(d) ?? 0;
      if (opts.aufgezeichnet?.has(d)) mitAufzeichnung = true;
    }
    wochen.push({ montag, minuten: Math.round(minuten), zaehlt: (minuten > 0 || opts.auchOhneMinuten === true) && mitAufzeichnung && opts.ausserhalb?.(montag) !== true });
  }
  const mit = wochen.filter((w) => w.zaehlt);
  return {
    minuten: mit.length >= MIN_WOCHEN_MIT_DATEN ? Math.round(mit.reduce((s, w) => s + w.minuten, 0) / mit.length) : null,
    wochen,
    mitDaten: mit.length,
  };
}

/** Wie viele Rampen-Schritte eine Woche von der Bezugswoche entfernt ist: die Bezugswoche 1, die naechste 2 … */
export function schritteBis(montag: string, heute: string): number {
  return Math.max(1, wochenZwischen(bezugsMontag(heute), wochenMontag(montag)) + 1);
}

/** Das Hoechste, was eine Woche `schritte` Wochen nach dem Schnitt tragen darf. */
export function erlaubteMinuten(schnitt: number, schritte: number): number {
  if (schnitt < KLEINER_SCHNITT_MIN) return Math.round(schnitt + RAMPE_KLEIN_MIN * schritte);
  return Math.round(schnitt * (1 + RAMPE_ANTEIL) ** schritte);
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
  /** Lager, Rennserie, Krankheit: eine eigene Besetzung, keine Pruefung. */
  ausgenommenAm?: (montag: string) => boolean;
  /** Das Wochenziel des Profils in Minuten: bis dorthin steigt die Rampe, darueber nicht. */
  wochenzielMin?: number | null;
  /**
   * Ein Wiedereinstieg nach einer Pause: ab dieser Woche (Montag) hoechstens 60 % des
   * Umfangs vor der Pause, +10 % je Woche, sechs Wochen lang.
   */
  wiedereinstieg?: { abMontag: string; vorher: number } | null;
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
};

export type WochenGrenze = {
  grenze: number;
  /** Der Schnitt, an dem die Rampe haengt (null im Wiedereinstieg ohne eigenen Schnitt). */
  schnitt: number | null;
  /** Woher die Grenze kommt: die Rampe, das erreichte Wochenziel, der Wiedereinstieg — oder seine Vorgabe. */
  grund: "rampe" | "ziel" | "wiedereinstieg" | "vorgabe";
  /** Nur bei einer Vorgabe: was ohne sie gaelte. Der Coach nennt ihm beide Zahlen, wenn sie weit auseinanderliegen. */
  ohneVorgabe?: number | null;
};

/** Die Grenze fuer die Woche ab `montag` — null, wenn sich keine rechnen laesst. */
export function grenzeFuer(montag: string, k: UmfangKontext): WochenGrenze | null {
  const bezug = bezugsMontag(k.heute);
  const abBezug = montag >= bezug;
  const s = abBezug ? k.schnitt : (k.schnittVor?.(montag) ?? k.schnitt);
  let out: WochenGrenze | null = null;
  if (s.minuten != null && s.minuten > 0) {
    out = { grenze: erlaubteMinuten(s.minuten, abBezug ? wochenZwischen(bezug, montag) + 1 : 1), schnitt: s.minuten, grund: "rampe" };
    const ziel = k.wochenzielMin;
    if (ziel != null && ziel > 0) {
      // Bis zum Wochenziel, nicht darueber. Liegt der Schnitt schon darueber, bleibt er.
      const deckel = Math.round(Math.max(ziel, s.minuten));
      if (out.grenze > deckel) out = { ...out, grenze: deckel, grund: "ziel" };
    }
  }
  const w = k.wiedereinstieg;
  if (w && w.vorher > 0 && montag >= w.abMontag) {
    const i = wochenZwischen(w.abMontag, montag);
    if (i < WIEDEREINSTIEG_UMFANG_WOCHEN) {
      const deckel = Math.round(w.vorher * WIEDEREINSTIEG_START_ANTEIL * (1 + RAMPE_ANTEIL) ** i);
      if (out == null || deckel < out.grenze) out = { grenze: deckel, schnitt: s.minuten, grund: "wiedereinstieg" };
    }
  }
  const vorgabe = k.vorgabeMin?.(montag);
  return vorgabe != null && vorgabe > 0 ? { grenze: vorgabe, schnitt: s.minuten, grund: "vorgabe", ohneVorgabe: out?.grenze ?? null } : out;
}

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
    if (k.ausgenommenAm?.(montag) === true) continue;
    // Die Stunden sind vorgegeben: an ihnen misst der Makroplan die Woche (lib/makroplan.ts makroBefunde).
    if (k.vorgabeMin?.(montag) != null) continue;
    const teile = wochenTeile(zeilen, k, montag);
    if (teile == null) continue;
    const woche = teile.vorbei + teile.geplant;
    const ab = `Woche ab ${kurzDatum(montag)}`;
    const entlastung = k.entlastungAm?.(montag) === true || benannt === montag;
    if (entlastung) {
      const s = montag >= bezugsMontag(k.heute) ? k.schnitt : (k.schnittVor?.(montag) ?? k.schnitt);
      const b = s.minuten;
      if (b == null || b <= 0) continue;
      const hoechstens = Math.round(b * ENTLASTUNG_HOECHSTENS);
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
            ? `${ab} (${warum}): ${woche} Min geplant — eine Entlastungswoche liegt 30–35 % unter dem realen Schnitt von ${b} Min, also bei ${ziel}` +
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
          text: `${ab} (${warum}): nur ${woche} Min geplant — mehr als 45 % unter dem realen Schnitt von ${b} Min. Vorgesehen sind ${ziel}; mehr wegzunehmen kostet Form, ohne mehr Erholung zu bringen.`,
        });
      }
      continue;
    }
    const g = grenzeFuer(montag, k);
    if (g == null || woche <= g.grenze + UMFANG_SPIEL_MIN) continue;
    const hart = kuerzbar(teile, g.grenze);
    const herkunft =
      g.grund === "wiedereinstieg"
        ? `Wiedereinstieg: rund 60 % des Umfangs vor der Pause, +10 % je Woche`
        : g.grund === "ziel"
          ? `realer Schnitt der letzten vier Wochen ${g.schnitt} Min, bis zum Wochenziel von ${k.wochenzielMin} Min und nicht darueber`
          : `realer Schnitt der letzten vier Wochen ${g.schnitt} Min, ${(g.schnitt ?? 0) < KLEINER_SCHNITT_MIN ? `+${RAMPE_KLEIN_MIN} Min je Woche` : `+${Math.round(RAMPE_ANTEIL * 100)} % je Woche`}`;
    out.push({
      montag,
      art: "zuViel",
      geplant: woche,
      grenze: g.grenze,
      hart,
      text: hart
        ? `${ab}: ${woche} Min geplant — hoechstens ${g.grenze} Min (${herkunft}).` +
          (teile.vorbei > 0 ? ` Davon sind ${teile.vorbei} Min schon trainiert, es bleiben hoechstens ${Math.max(0, g.grenze - teile.vorbei)} Min.` : "") +
          ` Kuerze lockere Einheiten oder die lange Einheit; Ankereinheiten, Termine und harte Einheiten bleiben.`
        : `${ab}: ${woche} Min — ueber der Grenze von ${g.grenze} Min (${herkunft}), allein durch das, was feststeht (${festText(teile)}). Kein zweiter Versuch; sag dem Athleten, dass die Woche so voll ist.`,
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
    if (k.ausgenommenAm?.(montag) === true) continue;
    if (k.entlastungAm?.(montag) === true && k.vorgabeMin?.(montag) == null) {
      const b = (montag >= bezugsMontag(k.heute) ? k.schnitt : (k.schnittVor?.(montag) ?? k.schnitt)).minuten;
      if (b != null && b > 0) zeilen.push(`- Woche ab ${kurzDatum(montag)}: Entlastungswoche — ${Math.round(b * ENTLASTUNG_ZIEL.von)}–${Math.round(b * ENTLASTUNG_ZIEL.bis)} Min`);
      continue;
    }
    const g = grenzeFuer(montag, k);
    if (!g) continue;
    // Die laufende Woche: was schon trainiert ist, zaehlt mit (der Zweitversuch zaehlt beides).
    let vorbei = 0;
    for (let d = montag; d < k.heute && d <= shiftIsoDate(montag, 6); d = shiftIsoDate(d, 1)) vorbei += k.vergangenProTag.get(d) ?? 0;
    vorbei = Math.round(vorbei);
    const grund = g.grund === "wiedereinstieg" ? " (Wiedereinstieg)" : g.grund === "ziel" ? " (Wochenziel)" : g.grund === "vorgabe" ? " (so vorgegeben, siehe Makroplan)" : "";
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
      ? `Realer Schnitt der letzten vier ganzen Wochen: ${b} Min je Woche (${k.schnitt.wochen.map((w) => `${kurzDatum(w.montag)} ${w.minuten}${w.zaehlt ? "" : " zaehlt nicht"}`).join(", ")}; Wochen ohne Aufzeichnung, Entlastungswochen und Trainingslager zaehlen nicht).`
      : `Ein realer Schnitt laesst sich noch nicht rechnen.`;
  const ziel =
    wochenzielStunden && wochenzielStunden > 0
      ? ` Das Wochenziel von ${wochenzielStunden} h ist die Zielgroesse: bis dorthin steigt der Umfang Schritt fuer Schritt, darueber nicht — es ist nicht die Planmenge.`
      : "";
  const wieder = k.wiedereinstieg ? ` Im Wiedereinstieg beginnt der Umfang bei rund 60 % der ${k.wiedereinstieg.vorher} Min vor der Pause und steigt um 10 % je Woche.` : "";
  return (
    `\n\n## Wochenumfang (gerechnet) — aus dem, was der Athlet wirklich trainiert\n` +
    `${schnitt}${ziel}${wieder}\n` +
    `${zeilen.join("\n")}\n` +
    `Gezaehlt wird die Dauer jeder Einheit ausser Ruhetag, Stretching, Mobilitaet und Spaziergang; in der laufenden Woche zaehlt vor heute, was trainiert wurde. ` +
    `Eine Woche, die du Entlastung oder Regeneration nennst, liegt 30–35 % unter dem Schnitt — sonst heisst sie nicht so.`
  );
}

/** Behauptet dieser Name eine Entlastungswoche? */
export function nenntEntlastung(name: string | null | undefined): boolean {
  return ENTLASTUNG_WORT.test(name ?? "");
}
