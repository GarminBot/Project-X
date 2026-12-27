// Welche Tage der Plan genau traegt und welche als Vorschau — EINE Regel fuer
// Neuaufbau, Wochenplanung, Anzeige, Coach und Uhr (12.11.2026, Fynn: "alle 7 tage
// die übernächsten 7 tage am stück planen", mit der Anpassung "die kommende Woche
// genau und die Woche danach als Vorschau").
//
// Bis dahin war die Grenze gleitend: die naechsten sieben Tage genau, Tag 8-14 grob,
// und ein naechtlicher Lauf rollte jeden Tag einen Tag weiter (lib/planRoll.ts, am
// 12.11. entfernt). Fuer die Woche als Ganzes war dabei niemand zustaendig — wer nur
// einen Tag plant, sieht die Woche nicht. Seither plant EIN Aufruf eine ganze
// Kalenderwoche (Mo-So): in der Nacht auf Montag die kommende Woche genau und die
// Woche danach als Vorschau. Die Grenze zwischen genau und Vorschau ist der Sonntag
// der laufenden Woche, bis am Sonntagabend die naechste geplant ist.
//
// Rein: kein Datenbankzugriff, keine Uhr ausser der uebergebenen. Datumswerte sind
// Zuercher Kalendertage, wie ueberall in der Planung (todayIsoZurich).

import { ortszeitZuDate, shiftIsoDate, wochenMontag, zonenTeile, zurichDayKey } from "./time";

const ZONE = "Europe/Zurich";

/** Ab dieser Stunde am Sonntag (Zuerich) ist die kommende Woche dran. */
export const WOCHENPLANUNG_AB_STUNDE = 18;

/**
 * So lange nach Sonntag 18 Uhr wird eine verpasste Wochenplanung nachgeholt — bis
 * Dienstag 18 Uhr. Danach faengt die Abdeckung des Plans den Fall auf
 * (planRefreshNeed, PLAN_MIN_COVERAGE_DAYS). Und: wer mitten in der Woche
 * ausgeliefert wird, plant nicht alle Konten sofort um, sondern am Sonntagabend.
 */
export const WOCHENPLANUNG_NACHHOLEN_STUNDEN = 48;

/** Die Vorschau ist eine ganze Kalenderwoche. */
export const VORSCHAU_TAGE = 7;

/** "neuaufbau": aus einem Ereignis (ab heute). "wochenplanung": die Planung der Woche. */
export type PlanArt = "neuaufbau" | "wochenplanung";

export type PlanFenster = {
  /** Der erste Tag, den die Planung schreibt. */
  von: string;
  /** Der letzte genau geplante Tag — immer ein Sonntag. */
  genauBis: string;
  /** Der letzte Tag der Vorschau — der Sonntag eine Woche spaeter. */
  bis: string;
};

/** Der Sonntag der Kalenderwoche (Mo-So), in die `iso` faellt. */
export function sonntagDerWoche(iso: string): string {
  return shiftIsoDate(wochenMontag(iso), 6);
}

/** Ab wann die Woche ab `montag` geplant wird: am Sonntag davor um 18 Uhr Zuercher Zeit. */
export function wochenplanungAb(montag: string): Date {
  const stunde = String(WOCHENPLANUNG_AB_STUNDE).padStart(2, "0");
  const ab = ortszeitZuDate(`${shiftIsoDate(montag, -1)} ${stunde}:00`, ZONE);
  // ortszeitZuDate gibt nur bei unlesbarer Eingabe null zurueck, und ein Datum aus
  // shiftIsoDate ist immer lesbar. Wer hier ein kaputtes Datum hineinreicht, soll es
  // sofort merken statt einer still falschen Woche.
  if (!ab) throw new Error(`wochenplanungAb: "${montag}" ist kein Datum`);
  return ab;
}

/** Der Montag der Woche, deren genaue Planung zum Zeitpunkt `jetzt` dran ist. */
export function planungsWoche(jetzt: Date): string {
  const heute = zonenTeile(jetzt, ZONE).iso;
  const naechster = shiftIsoDate(wochenMontag(heute), 7);
  return jetzt.getTime() >= wochenplanungAb(naechster).getTime() ? naechster : wochenMontag(heute);
}

/**
 * Das Fenster einer Planung zum Zeitpunkt `jetzt`: genau bis zum Sonntag der Woche,
 * die dran ist, danach eine Woche Vorschau.
 *
 * Ein Neuaufbau aus einem Ereignis (neuer Wettkampf, ausgefallene Einheit, Chat)
 * schreibt ab heute. Die Wochenplanung am Sonntagabend schreibt erst ab Montag: der
 * Sonntag bleibt, wie der Athlet ihn gesehen und vielleicht schon trainiert hat — er
 * ist das Soll, gegen das der Abgleich am Montag zaehlt.
 */
export function planFenster(jetzt: Date, art: PlanArt = "neuaufbau"): PlanFenster {
  const heute = zonenTeile(jetzt, ZONE).iso;
  const woche = planungsWoche(jetzt);
  const genauBis = shiftIsoDate(woche, 6);
  const von = art === "wochenplanung" && woche > heute ? woche : heute;
  return { von, genauBis, bis: shiftIsoDate(genauBis, VORSCHAU_TAGE) };
}

/** Wie viele Tage das Fenster hat, beide Enden eingeschlossen. */
export function fensterLaenge(f: PlanFenster): number {
  return Math.round((Date.parse(`${f.bis}T00:00:00Z`) - Date.parse(`${f.von}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Alle Tage des Fensters, aufsteigend. */
export function fensterTage(f: PlanFenster): string[] {
  return Array.from({ length: fensterLaenge(f) }, (_, i) => shiftIsoDate(f.von, i));
}

/**
 * Wann zuletzt geplant wurde: der ganze Plan (planLastRegeneratedAt) oder nur eine Woche
 * (planUmgeplantAm, lib/umplanungAblauf.ts), was spaeter war.
 *
 * Fuer die Anlaesse, die eine Umplanung bearbeitet, und fuer «zuletzt aktualisiert». Alles andere haengt
 * am Neuaufbau allein: bis wohin genau geplant ist, der Makro-Ausblick, ob ein neues Rennen im Plan steht.
 */
export function zuletztGeplantAm(p: { planLastRegeneratedAt?: Date | null; planUmgeplantAm?: Date | null }): Date | null {
  const ganz = p.planLastRegeneratedAt ?? null;
  const woche = p.planUmgeplantAm ?? null;
  return ganz && woche ? (woche.getTime() > ganz.getTime() ? woche : ganz) : (ganz ?? woche);
}

/**
 * Ist an diesem Tag oder danach geplant worden? In Zuercher Kalendertagen: der Planlauf um 00:01 Uhr
 * liegt nach der Weltzeit noch am Vortag. Gegen deren Mitternacht gehalten galt sein Plan als der von
 * gestern, und derselbe Ausfall und dieselbe Trainingspause loesten noch einmal aus (27.12.2026).
 */
export function geplantAbTag(geplantAm: Date | null | undefined, tag: string): boolean {
  return geplantAm != null && zurichDayKey(geplantAm) >= tag;
}

/**
 * Bis wohin der Plan GENAU ist — fuer Anzeige, Coach und Uhr.
 *
 * Der Sonntag der laufenden Woche. Am Sonntag der naechste, sobald dessen Woche
 * geplant ist: der Anker des letzten gelungenen Neuaufbaus (planLastRegeneratedAt,
 * der Stand, den er gelesen hat) liegt dann nach Sonntag 18 Uhr — und jeder
 * Neuaufbau ab dann plant die naechste Woche genau (planFenster). So zeigt die
 * Anzeige, was geschrieben wurde, nicht, was geplant sein sollte: scheitert die
 * Wochenplanung, bleibt die naechste Woche eine Vorschau.
 *
 * Ohne Anker (Standardplan, noch nie geplant) bleibt es beim Sonntag dieser Woche.
 */
export function genauBisAm(heute: string, planLastRegeneratedAt: Date | null | undefined): string {
  const sonntag = sonntagDerWoche(heute);
  const naechsteGeplant =
    planLastRegeneratedAt != null && planLastRegeneratedAt.getTime() >= wochenplanungAb(shiftIsoDate(sonntag, 1)).getTime();
  return naechsteGeplant ? shiftIsoDate(sonntag, 7) : sonntag;
}

/**
 * Was der Planlauf (app/api/cron/plan-review) mit EINEM Athleten macht — als eine
 * Bedingung mit drei Ergebnissen, damit kein Fall durchfaellt (wie frueher
 * entscheideLaufAktion, als noch gerollt wurde).
 *
 *   Wochenplanung faellig            -> "wochenplanung": anstossen (eigene Invocation),
 *                                       kein zweiter Neuaufbau daneben — sie plant
 *                                       aus demselben vollen Kontext.
 *   Neuaufbau faellig, erlaubt, Platz -> "neuaufbau" im Lauf (hoechstens maxProLauf,
 *                                       gezaehlt werden VERSUCHE, nicht Erfolge).
 *   sonst                            -> "netz": nur das Kraft-Netz, ohne Modell.
 */
export type PlanLaufAktion = "wochenplanung" | "neuaufbau" | "netz";

export function planLaufAktion(e: {
  wochenplanungFaellig: boolean;
  neuaufbauFaellig: boolean;
  neuaufbauErlaubt: boolean;
  bereitsNeuAufgebaut: number;
  maxProLauf: number;
}): PlanLaufAktion {
  if (e.wochenplanungFaellig) return "wochenplanung";
  if (e.neuaufbauFaellig && e.neuaufbauErlaubt && e.bereitsNeuAufgebaut < e.maxProLauf) return "neuaufbau";
  return "netz";
}

/**
 * Ist die Wochenplanung faellig?
 *
 * Faellig ab Sonntag 18 Uhr, solange seither kein Neuaufbau gelungen ist (jeder
 * Neuaufbau ab dann plant die Woche genau), und hoechstens bis Dienstag 18 Uhr.
 */
export function wochenplanungFaellig(
  jetzt: Date,
  planLastRegeneratedAt: Date | null | undefined,
): { faellig: boolean; woche: string; ab: Date } {
  const woche = planungsWoche(jetzt);
  const ab = wochenplanungAb(woche);
  const geplant = planLastRegeneratedAt != null && planLastRegeneratedAt.getTime() >= ab.getTime();
  const nachholbar = jetzt.getTime() - ab.getTime() <= WOCHENPLANUNG_NACHHOLEN_STUNDEN * 3_600_000;
  return { faellig: !geplant && nachholbar, woche, ab };
}
