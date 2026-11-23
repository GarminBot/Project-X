// Generiert einen 7-Tage-Trainingsplan aus dem Trainings-Wissenschafts-Framework
// (lib/framework.ts) — löst die frühere Fynn-spezifische Mock-Plan-Liste ab.
// Bewusst nicht persistiert: wird bei jedem Aufruf frisch aus Sport/Level/
// Mesozyklus-Woche berechnet, damit eine Sport-/Level-Änderung sofort den
// richtigen Plan zeigt statt einen veralteten DB-Eintrag.

import type { ProfilAbschnitt } from "./intensitaetsProfil";
import { getCocktail, hasStrengthSlot, mesocyclePhase, type Level, type MesocycleWeek, type Sport } from "./framework";
import type { SessionTyp } from "./gating";
import type { Aufbau } from "./uhr/aufbau";
import { slotReihenfolge, type SkelettEintrag, type TrainingSkeleton } from "@/db/schema";
import { rolleZuSessionTyp, skelettFuerTag } from "./skeleton";
import { istMxEinheit } from "./mx";
import { grundmodell, mitAusdauerkern } from "./grundmodell";
import { ABSTAND_TAGE, HARTE_NEBENSPORT } from "./harteTage";
import { sportFamilie } from "./sportFamilie";

// Watch-Felder nur gesetzt, wenn der Tag aus einer individuellen, vom Coach
// erstellten Zeile stammt (siehe lib/plan.ts getActivePlan) — der generierte
// Standardplan hat keine DB-Zeile und kann daher nie auf die Uhr gepusht
// werden.
export type WatchDayStatus = "none" | "pending_approval" | "pushed" | "push_failed";

export type PlanDay = {
  date: string; // ISO
  day: string; // Mo, Di, ...
  title: string;
  detail: string;
  status: "heute" | "geplant";
  id?: string;
  watchEligible?: boolean;
  watchStatus?: WatchDayStatus;
  watchPushError?: string | null;
  /** Session-Typ nach 16.1 — steuert, wie stark diese Einheit gegatet wird. */
  sessionTyp?: SessionTyp;
  /**
   * Woher die Zeile stammt: "coach" (Entscheidung) oder "standard" (Saat).
   *
   * Fehlt bei Tagen aus dem Formel-Rueckfall — die haben gar keine Zeile.
   * Siehe planned_workouts.herkunft.
   */
  herkunft?: string;
  /** Geplante Dauer in Minuten. 0 = Ruhetag, null = nicht angegeben. */
  durationMin?: number | null;
  /** Echte Arbeitszeit einer harten Einheit im Zielband (lib/reiz.ts). null = nicht angegeben. */
  arbeitMin?: number | null;
  /**
   * Trainingsart, wie sie im watchPlan steht (running, cycling, strength …).
   *
   * Gebraucht vom Sanity-Check (lib/planSanity.ts): "Intervalle 6x1000m"
   * klassifiziert ueber den Titel als "other" und liesse sich dann gegen gar
   * keine reale Vergleichsgruppe pruefen — die Sportart steht aber laengst in
   * der Zeile. Der Formel-Fallback setzt sie nicht, dort greift die
   * Titel-Klassifikation.
   */
  watchSport?: string | null;
  /**
   * Die gespeicherte Uhr-Struktur bildet die im detail-Text genannten
   * Wiederholungen nicht ab (lib/uhrStrukturTreue.ts) — null, wenn alles
   * stimmt oder noch keine Struktur da ist. Zur Lesezeit gerechnet.
   */
  uhrStrukturHinweis?: string | null;
  /**
   * Der Aufbau zum Lesen — Bloecke, Uebungen, Pausen (lib/uhr/aufbau.ts), aus
   * der gespeicherten Uhr-Struktur. null, solange noch keine erzeugt ist.
   * Zur Lesezeit gerechnet wie uhrStrukturHinweis.
   */
  aufbau?: Aufbau | null;
  /**
   * Das Intervall-Profil fuer die Tageskarte auf /plan (lib/intensitaetsProfil.ts),
   * aus derselben Uhr-Struktur wie der Aufbau. null ohne Struktur.
   */
  profil?: ProfilAbschnitt[] | null;
  /** Vom Athleten vereinbart (edit_planned_workouts mit `vereinbart`). */
  pinned?: boolean | null;
  /**
   * Rueckmeldung des Athleten zu dieser Einheit ("erledigt", "ausgefallen",
   * "teilweise") — gesetzt ueber edit_planned_workouts 'mark'.
   *
   * Gehoert in den Plan, nicht nur in den Rueckblick: eine am Morgen abgesagte
   * Einheit steht sonst den ganzen Tag unveraendert im Band, als waere nichts.
   */
  outcome?: string | null;
  outcomeNote?: string | null;
  /**
   * Tagesabschnitt (8.4): "ganztags" (Normalfall), "am" oder "pm".
   * Der Formel-Fallback plant bewusst nie zwei Einheiten pro Tag — er kennt
   * weder Wochenvolumen noch Alltag des Athleten gut genug dafuer.
   */
  slot?: string;
  /**
   * Startzeit in Ortszeit, "HH:MM" — oder null, wenn nur der Tagesabschnitt
   * feststeht.
   *
   * BEWUSST PFLICHT, nicht optional. Genau an den zwei Mapping-Stellen in
   * lib/plan.ts sind schon zweimal Felder stillschweigend verlorengegangen,
   * weil optionale Felder beim Typecheck nicht auffallen (siehe die
   * Kommentare dort). Ein Pflichtfeld bricht den Compiler, sobald ein
   * Erzeuger es vergisst.
   */
  startTime: string | null;
};

/**
 * ALLE geplanten Einheiten eines Tages (Abschnitt 8.4).
 *
 * Ersetzt das frühere `plan.find(p => p.date === X)` an fünf Stellen. Das nahm
 * stillschweigend die erste Zeile — bei einem AM/PM-Tag also die Morgeneinheit,
 * und die Abendeinheit existierte für Dashboard, Morgengruss, Ernährungsbedarf
 * und Post-Workout-Nachricht schlicht nicht.
 *
 * Bewusst EINE gemeinsame Funktion statt fünf Einzellösungen: die fünf Stellen
 * beantworten dieselbe Frage, und sie sollen dieselbe Antwort geben.
 */
export function einheitenAmTag(plan: PlanDay[], datum: string): PlanDay[] {
  return plan.filter((p) => p.date === datum);
}

/**
 * Ein Satz, der ALLE Einheiten des Tages nennt — für Kontext und Nachrichten.
 *
 * Bei einer Einheit exakt der bisherige Text (keine Regression), bei zweien
 * mit Tagesabschnitt davor.
 */
export function einheitenText(plan: PlanDay[], datum: string): string | null {
  const tag = einheitenAmTag(plan, datum);
  if (tag.length === 0) return null;
  if (tag.length === 1) return `${tag[0].title} — ${tag[0].detail}`;
  return tag
    .map((p) => `${p.slot === "am" ? "morgens" : p.slot === "pm" ? "abends" : "zusätzlich"}: ${p.title} — ${p.detail}`)
    .join(" | ");
}

const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Die harte Einheit in der Blockwoche einer Blockphase von Rad/MTB (Text im Plan des Athleten). */
export const BLOCKWOCHE_HARTE_EINHEIT =
  "Harte Einheit der Blockwoche: Schwelle oder VO2max. Diese Woche trägt mehrere davon dicht hintereinander, danach folgen drei Wochen Grundlage.";
/** Die eine harte Einheit in einer Grundlagenwoche der Blockphase. */
export const BLOCKPHASE_GRUNDLAGE_HART = "Schwelle oder VO2max: die eine harte Einheit dieser Grundlagenwoche der Blockphase.";

export function generateWeekPlan(
  sport: Sport,
  level: Level,
  week: MesocycleWeek,
  startIso?: string,
  /** R-35: dauerhaftes Wochenskelett. Fehlt es, ist das Ergebnis byte-identisch zu vorher. */
  skelett?: TrainingSkeleton | null,
  /**
   * Ist diese Woche eine Entlastungswoche?
   *
   * Ohne diesen Wert baute der Formel-Fallback in der Deloadwoche das
   * 3-HIT-Muster der Blockwoche — direkt neben dem Kontext-Satz "Volumen um
   * 30-35 % senken". Ursache ist ein Versatz von einer Woche zwischen der
   * 1-4-Rotation und dem Deload-Zaehler: weil die Deload-Periode ein
   * Vielfaches von 4 ist, faellt sie IMMER auf Rotationswoche 1.
   *
   * Optional, damit kein bestehender Aufrufer bricht; fehlt er, gilt "kein
   * Deload" — also exakt das bisherige Verhalten.
   */
  deload?: boolean,
  /**
   * Die Leistungsklasse fuer die Tagesstruktur des Skeletts (Doppeltage, 8.4).
   * Waehrend der Fundamentphase rechnet das Muster wie fuer Einsteiger (`level`:
   * kein Blockzyklus), die Doppeltage bleiben die des Profils — wie im Neuaufbau
   * und in der Pruefung (lib/planSanity.ts, `leistungsLevel`).
   * Fehlt = `level`, also das bisherige Verhalten.
   */
  skelettLevel?: Level,
  /**
   * Rad oder MTB in einer Woche der vereinbarten Blockphase (lib/grundmodell.ts blockmodellAm):
   * dann das Muster des Blockmodells, wie bei Hyrox. `week` ist dann die Woche im Zyklus der
   * Phase (lib/zyklus.ts blockZyklusWoche). Fehlt = das Grundmodell der Sportart.
   */
  blockmodell?: boolean,
): PlanDay[] {
  const strength = hasStrengthSlot(sport);
  // Laufen, Triathlon, Langlauf, Rad und MTB haben keine Blockwoche (lib/grundmodell.ts) — ausser
  // Rad und MTB in einer vereinbarten Blockphase.
  const imBlockmodell = grundmodell(sport) !== "kontinuierlich" || blockmodell === true;
  const isBlockWeek = level !== "einsteiger" && week === 1 && !deload && imBlockmodell;
  // In der Blockphase von Rad/MTB passt der Text der Sportart ("Qualitätsreize nach Wochenstunden")
  // nicht: der Katalog ruht dort. Die Zeile steht im Plan des Athleten, also in seinen Worten.
  const blockphase = blockmodell === true && grundmodell(sport) === "kontinuierlich" && level !== "einsteiger";
  const cocktail = blockphase
    ? { ...getCocktail(sport, level), hit: isBlockWeek ? BLOCKWOCHE_HARTE_EINHEIT : BLOCKPHASE_GRUNDLAGE_HART }
    : getCocktail(sport, level);
  // Eine Sportart mit Ausdauerkern traegt jede Woche mindestens zwei Qualitaetsreize (der
  // Mindestkatalog nach Wochenstunden, lib/intensitaet.ts): Schwelle und, drei Tage spaeter,
  // VO2max oder Wettkampftempo. Die anderen Sportarten behalten ihre eine Einheit, ebenso Rad
  // und MTB in den Grundlagenwochen einer Blockphase.
  const zweiReize = level !== "einsteiger" && !deload && mitAusdauerkern(sport) && !imBlockmodell;

  // Wochenmuster: 0 = heute, ... 6 = in 6 Tagen.
  // "H" = HIT/Schwelle (cocktail.hit), "L" = LIT (cocktail.lit), "K" = Kraft, "R" = Ruhetag.
  let pattern: ("H" | "V" | "L" | "K" | "R")[];
  if (level === "einsteiger") {
    // Kein Block-Zyklus (Framework §1) — konstante, lineare Struktur. Mit Kraft-Slot
    // (R-68, 8.2: 1-2x/Woche GPP auch fuer Einsteiger) steht EINE Krafteinheit am Tag NACH
    // der Schwelle: der Wochenvertrag (lib/wochenvertrag.ts) verlangt sie in jeder Woche,
    // und das Muster hatte keine (Audit 10.11.2026, K-9). Ohne Kraft-Slot bleibt es das alte Muster.
    pattern = ["L", "R", "H", strength ? "K" : "R", "L", "R", "L"];
  } else if (isBlockWeek) {
    pattern = ["H", strength ? "K" : "R", "H", strength ? "K" : "R", "H", "L", "R"];
  } else if (zweiReize) {
    // Schwelle am dritten, VO2max oder Wettkampftempo am sechsten Tag: drei Tage Abstand.
    pattern = ["L", strength ? "K" : "R", "H", strength ? "K" : "R", "L", "V", "R"];
  } else {
    // LIT-Woche mit genau 1 HIT-/Schwelleneinheit (Framework §1).
    pattern = ["L", strength ? "K" : "R", "H", strength ? "K" : "R", "L", "L", "R"];
  }

  const start = startIso ? new Date(startIso + "T12:00:00") : new Date();
  start.setHours(12, 0, 0, 0);

  const tage: PlanDay[] = pattern.map((kind, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const date = d.toISOString().slice(0, 10);
    const day = WEEKDAYS[d.getDay()];

    let title: string;
    let detail: string;
    // Der Fallback-Planer kennt den Typ seines eigenen Musters exakt — hier
    // muss nichts aus dem Titel geraten werden (16.1).
    let sessionTyp: SessionTyp;
    switch (kind) {
      case "H":
        title = isBlockWeek ? "HIT-Einheit (Blockwoche)" : "Schwelleneinheit";
        detail = cocktail.hit;
        sessionTyp = isBlockWeek ? "hit" : "schwelle";
        break;
      case "V":
        title = "VO2max oder Wettkampftempo";
        detail = "Intervalle über der Schwelle oder im Wettkampftempo, im Wechsel mit der Woche davor.";
        sessionTyp = "hit";
        break;
      case "L":
        title = "Lockere Einheit (LIT)";
        detail = cocktail.lit;
        sessionTyp = "z1z2";
        break;
      case "K":
        title = "Krafttraining";
        sessionTyp = "kraft";
        detail =
          level === "einsteiger"
            ? "Eigengewicht/GPP, Bewegungsqualität vor Last"
            : "Maximalkraft, 3–6 Wdh., Grundübungen (Kniebeuge, Kreuzheben, Ausfallschritt, Rumpf)";
        break;
      default:
        title = "Ruhetag";
        detail = "";
        sessionTyp = "ruhe";
    }

    // Der Formel-Rueckfall kennt keine Uhrzeiten — er hat nur den Rhythmus.
    return { date, day, title, detail, sessionTyp, startTime: null, status: i === 0 ? "heute" : "geplant" };
  });

  const fertig = skelett ? wendeSkelettAn(tage, skelett, { sport, level, skelettLevel: skelettLevel ?? level, isBlockWeek, cocktail, strength }) : tage;
  return kraftVorHartLeicht(fertig);
}

/**
 * Schwere Beinkraft liegt nie in den 24 Stunden vor einer harten Einheit (lib/kraftAbstand.ts). Das
 * Muster legt die Kraft aber oft auf den Tag davor (in der Blockwoche immer): dort steht
 * die leichte Fassung, und der Titel sagt es. Bis zum 16.11.2026 stand dort Maximalkraft,
 * und /plan warnte jede Woche vor dem eigenen Standardplan (Pruefer-Befund).
 * Gerechnet nach dem Skelett, das die Tage umsortiert, am Datum.
 */
function kraftVorHartLeicht(tage: PlanDay[]): PlanDay[] {
  const hartAm = new Set(tage.filter((t) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle").map((t) => t.date));
  const naechster = (iso: string) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  return tage.map((t) =>
    t.sessionTyp === "kraft" && t.title === "Krafttraining" && hartAm.has(naechster(t.date))
      ? { ...t, title: "Krafttraining (leicht)", detail: "Leichte Kraft ohne schwere Lasten: Rumpf, Stabilität und Mobilität." }
      : t,
  );
}

/**
 * R-35 im deterministischen Fallback.
 *
 * WARUM DAS UEBERHAUPT NOETIG IST: das Muster oben ist ueber den VERSATZ zu
 * heute indiziert (0 = heute), nicht ueber Wochentage. Wer den Fallback an
 * einem Mittwoch startet, bekommt das "Dienstags"-Muster am Mittwoch. Ein
 * Skelett ist aber wochentagsgebunden — es laesst sich also nicht einfach
 * daraufsetzen, die Zuordnung muss neu gemacht werden.
 *
 * WAS ERHALTEN BLEIBT: die ZUSAMMENSETZUNG der Woche. Wieviele harte, lockere,
 * Kraft- und Ruhetage die Woche traegt, gibt Abschnitt 1 vor — das Skelett
 * bestimmt nur, WELCHER Wochentag welche Rolle traegt. Ein Skelett kann die
 * Woche also umsortieren, aber nicht aus einer LIT-Woche eine Blockwoche
 * machen.
 *
 * AUSNAHME MX (16.4.4 Punkt 2): beim MX-Athleten SIND die Schluessel-Tage die
 * Motos. Sie belegen das Kontingent planmaessig — 2-3 pro Woche sind sein
 * Normalzustand, kein Ueberlastungssignal. Bis zum 07.09.2026 stufte der
 * Deckel hier den ZWEITEN MX-Tag auf z1z2 herunter: dieselbe Fehlanwendung,
 * die 16.4.4 beschreibt ("Kontingent durch MX belegt" wurde als "uebrige
 * Tage streichen" gelesen), nur eine Ebene tiefer. Der Deckel wirkt beim
 * MX-Athleten auf die FREIEN Tage — keine zusaetzliche harte Einheit — nicht
 * auf die Motos selbst. Ein Skelett-Eintrag, der eine Support-Sportart
 * nennt ("Rad-Schwelle"), bleibt dem Deckel unterworfen: genau das ist die
 * zusaetzliche Schwelleneinheit, die 16.4.4 ausschliesst.
 */
function wendeSkelettAn(
  tage: PlanDay[],
  skelett: TrainingSkeleton,
  ctx: { sport: Sport; level: Level; skelettLevel: Level; isBlockWeek: boolean; cocktail: ReturnType<typeof getCocktail>; strength: boolean },
): PlanDay[] {
  // Die harten Reize der Woche in ihrer Reihenfolge: zuerst die Schwelle, dann VO2max oder
  // Wettkampftempo (lib/grundmodell.ts), in der Blockwoche die HIT-Einheiten. Ein Schluessel-Tag
  // des Skeletts nimmt den ersten; die freien Tage bekommen die uebrigen SAMT Titel und Text.
  // Vorher zaehlte hier nur eine Zahl, und beide Reize hiessen "Schwelleneinheit": der
  // VO2max-Reiz ging verloren (Pruefer-Befund 16.11.2026).
  const reize: PlanDay[] = tage.filter((t) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle");
  const vorrat = { L: 0, K: 0, R: 0 };
  for (const t of tage) {
    if (t.sessionTyp === "hit" || t.sessionTyp === "schwelle") continue;
    if (t.sessionTyp === "z1z2") vorrat.L++;
    else if (t.sessionTyp === "kraft") vorrat.K++;
    else vorrat.R++;
  }
  // Feste Termine einer intensiven Nebensportart (Match, Fahrtag) sind harte Tage fuer den
  // Abstand (lib/harteTage.ts), ohne einen Reiz zu verbrauchen.
  const festHart: string[] = [];

  const belegt = new Map<string, PlanDay[]>();
  const frei: PlanDay[] = [];

  // 1. Skelett-Tage zuerst — das ist das "zuerst pruefen" aus R-35.
  for (const t of tage) {
    const eintraege = skelettFuerTag(skelett, t.day, ctx.skelettLevel);
    if (eintraege.length === 0) {
      frei.push(t);
      continue;
    }
    const erzeugt: PlanDay[] = [];
    for (const e of eintraege) {
      const typ = rolleZuSessionTyp(e.rolle, {
        blockwoche: ctx.isBlockWeek,
        taper: false,
      });
      // Das Wochenbudget schlaegt das Skelett: sind die harten Einheiten
      // aufgebraucht, wird der Tag locker — MIT Begruendung, nicht still.
      // Ausser beim MX-Tag (siehe Kopfkommentar): der belegt das Kontingent
      // planmaessig und wird nie heruntergestuft.
      const mxTag = ctx.sport === "mx" && e.rolle === "schluessel" && !nenntSupportSport(e);
      const hartVerfuegbar = reize.length > 0 || mxTag;
      const effektiv: SessionTyp =
        (typ === "hit" || typ === "schwelle") && !hartVerfuegbar ? "z1z2" : typ;
      if (effektiv === "fix" && HARTE_NEBENSPORT.has(sportFamilie(e.sport, e.hinweis) ?? "")) festHart.push(t.date);
      if (effektiv === "hit" || effektiv === "schwelle") {
        if (reize.length > 0) reize.shift();
        // Nur der MX-Tag ueber dem Deckel landet hier: er tritt an die Stelle
        // einer lockeren Einheit, damit Ruhetag und Athletik der Woche bleiben
        // (16.4.4-Tabelle: 1 echter Ruhetag, Athletik nach Skelett).
        else vorrat.L = Math.max(0, vorrat.L - 1);
      } else if (effektiv === "z1z2") vorrat.L = Math.max(0, vorrat.L - 1);
      else if (effektiv === "kraft") vorrat.K = Math.max(0, vorrat.K - 1);
      else if (effektiv === "ruhe") vorrat.R = Math.max(0, vorrat.R - 1);

      erzeugt.push({
        ...t,
        // Ein harter Tag, der diese Woche locker bleibt, bekommt die Beschreibung der
        // lockeren Einheit — ohne "die harte Einheit liegt woanders" (lib/nurAusfuehrung.ts).
        ...beschreibung(effektiv, ctx),
        sessionTyp: effektiv,
        slot: eintraege.length > 1 ? e.slot : undefined,
        ...(e.hinweis ? { detail: e.hinweis } : {}),
      });
    }
    belegt.set(t.date, erzeugt);
  }

  // 2. Freie Tage: jeder uebrige harte Reiz einzeln auf den freien Tag mit dem groessten
  //    Abstand zu allen harten Tagen (auch zu den festen Terminen einer intensiven
  //    Nebensportart), mindestens 48 h (lib/harteTage.ts). Bei Gleichstand der Tag, den das
  //    Muster vorsah. Passt keiner mehr, faellt der Reiz weg und der Tag bleibt locker: Abstand
  //    geht vor Anzahl. Vorher wurden die freien Tage einmal sortiert und der zweite Reiz nicht
  //    neu gelegt — mit zwei Reizen je Woche landeten sie auf Folgetagen (Pruefer-Befund 16.11.2026).
  //    In der Blockwoche stehen harte Tage absichtlich dicht: dort gilt nur der groesste Abstand.
  const harteDaten = [
    ...[...belegt.values()].flat().filter((p) => p.sessionTyp === "hit" || p.sessionTyp === "schwelle").map((p) => p.date),
    ...festHart,
  ];
  const gefuellt = new Map<string, PlanDay>();
  let offen = [...frei];
  for (const reiz of reize) {
    const ziel = offen
      .map((t) => ({ t, a: abstand(t.date, harteDaten), n: abstand(t.date, [reiz.date]) }))
      .filter((x) => ctx.isBlockWeek || x.a >= ABSTAND_TAGE)
      .sort((x, y) => y.a - x.a || x.n - y.n)[0]?.t;
    if (!ziel) {
      vorrat.L++;
      continue;
    }
    gefuellt.set(ziel.date, { ...ziel, title: reiz.title, detail: reiz.detail, sessionTyp: reiz.sessionTyp });
    harteDaten.push(ziel.date);
    offen = offen.filter((t) => t.date !== ziel.date);
  }
  const nachAbstand = [...offen].sort((a, b) => abstand(b.date, harteDaten) - abstand(a.date, harteDaten));
  for (const t of nachAbstand) {
    let typ: SessionTyp;
    if (vorrat.K > 0 && ctx.strength) { typ = "kraft"; vorrat.K--; }
    else if (vorrat.L > 0) { typ = "z1z2"; vorrat.L--; }
    else { typ = "ruhe"; }
    gefuellt.set(t.date, { ...t, ...beschreibung(typ, ctx), sessionTyp: typ });
  }

  return tage
    .flatMap((t) => belegt.get(t.date) ?? [gefuellt.get(t.date) ?? t])
    .sort((a, b) => a.date.localeCompare(b.date) || slotReihenfolge(a.slot) - slotReihenfolge(b.slot));
}

/**
 * Der Abstand harter Tage ueber die Wochengrenze hinweg (lib/harteTage.ts: mindestens 48 h).
 *
 * generateWeekPlan rechnet je Woche; die Saat legt mehrere Wochen nebeneinander, und ein
 * harter Tag am Sonntag des Skeletts traf so auf einen am Montag der naechsten Woche. Dieser
 * Nachlauf geht die Tage in Reihenfolge durch und macht einen harten Tag locker, der weniger als
 * 48 h nach dem letzten liegt — auch nach einem schon gespeicherten (`vorherHart`). Nur fuer
 * Sportarten mit Ausdauerkern: bei MX sind die Fahrtage die Struktur, bei Hyrox und den anderen
 * gilt ihr eigener Zyklus (die Blockwoche steht dort absichtlich dicht). Dasselbe gilt fuer die
 * Blockwoche einer vereinbarten Blockphase von Rad/MTB (`blockwocheAm`): zwei harte Tage in ihr
 * stehen dicht, zu einem harten Tag davor oder danach gilt der Abstand.
 */
export function standardplanMitAbstand(
  tage: PlanDay[],
  sport: Sport | null | undefined,
  vorherHart: readonly string[] = [],
  blockwocheAm: (datum: string) => boolean = () => false,
): PlanDay[] {
  if (!mitAusdauerkern(sport)) return tage;
  const hart = (t: PlanDay) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle";
  const akzeptiert = [...vorherHart];
  // Wie lib/harteTage.ts: nur zwei harte Tage, die BEIDE in der Blockwoche liegen, duerfen dicht stehen.
  const zuDicht = (datum: string) =>
    akzeptiert.some((d) => d !== datum && abstand(datum, [d]) < ABSTAND_TAGE && !(blockwocheAm(d) && blockwocheAm(datum)));
  return [...tage]
    .sort((a, b) => a.date.localeCompare(b.date) || slotReihenfolge(a.slot) - slotReihenfolge(b.slot))
    .map((t) => {
      if (!hart(t)) return t;
      if (zuDicht(t.date)) {
        return {
          ...t,
          title: "Lockere Einheit (LIT)",
          detail: "Locker im Grundlagenbereich.",
          sessionTyp: "z1z2" as SessionTyp,
        };
      }
      akzeptiert.push(t.date);
      return t;
    });
}

/**
 * Nennt der Skelett-Eintrag ausdruecklich eine ANDERE Sportart als MX?
 *
 * Dann ist der Schluessel-Tag beim MX-Athleten keine Moto, sondern die
 * zusaetzliche Qualitaetseinheit der Support-Sportart — und die bleibt dem
 * Kontingent-Deckel unterworfen (16.4.4 Punkt 2, R-47). Ein Hinweis, den
 * istMxEinheit als Moto erkennt ("Motos Rennstrecke"), zaehlt nicht als
 * Support, auch wenn er ein Trainingswort enthaelt.
 */
function nenntSupportSport(e: SkelettEintrag): boolean {
  if (e.sport && e.sport !== "mx") return true;
  const h = (e.hinweis ?? "").toLowerCase();
  if (!h || istMxEinheit(h)) return false;
  return /rad|bike|velo|cycl|lauf|run|jog|schwimm|swim|kraft|gym/.test(h);
}

/** Abstand in Tagen zum naechstgelegenen bereits harten Tag. Leer = maximal. */
function abstand(datum: string, harte: string[]): number {
  if (harte.length === 0) return 99;
  return Math.min(
    ...harte.map((h) =>
      Math.abs((Date.parse(`${datum}T12:00:00Z`) - Date.parse(`${h}T12:00:00Z`)) / 86_400_000),
    ),
  );
}

/** Titel und Beschreibung zu einem Session-Typ — dieselben Texte wie oben. */
function beschreibung(
  typ: SessionTyp,
  ctx: { level: Level; isBlockWeek: boolean; cocktail: ReturnType<typeof getCocktail> },
): { title: string; detail: string } {
  switch (typ) {
    case "hit":
      return { title: "HIT-Einheit (Blockwoche)", detail: ctx.cocktail.hit };
    case "schwelle":
      return { title: "Schwelleneinheit", detail: ctx.cocktail.hit };
    case "z1z2":
      return { title: "Lockere Einheit (LIT)", detail: ctx.cocktail.lit };
    case "kraft":
      return {
        title: "Krafttraining",
        detail:
          ctx.level === "einsteiger"
            ? "Eigengewicht/GPP, Bewegungsqualität vor Last"
            : "Maximalkraft, 3–6 Wdh., Grundübungen (Kniebeuge, Kreuzheben, Ausfallschritt, Rumpf)",
      };
    case "fix":
      return { title: "Fester Termin", detail: "" };
    default:
      return { title: "Ruhetag", detail: "" };
  }
}

export function currentPhaseLabel(week: MesocycleWeek, level: Level, sport: Sport) {
  return mesocyclePhase(week, level, null, sport);
}
