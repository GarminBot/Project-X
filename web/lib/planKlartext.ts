/**
 * Die Trainingsplan-Seite in der Klartext-Sprache: reine Funktionen, die aus
 * der EINEN Plansicht (ladePlanSicht) das machen, was die Seite zeigt —
 * das Wochenband, die Schlagzeile, die Bilanz des Rueckblicks und den
 * Saisonstrahl. Hier wird nichts geladen und nichts erfunden: was der Plan
 * nicht hergibt (eine Dauer, ein Tag nach dem Planende), heisst so.
 *
 * Alles hier ist ohne Datenbank testbar (tests/planKlartext.test.mjs).
 */

import type { PlanAdherenceDay, PlanSichtTag, PlantagWettkampf } from "@/lib/plan";
import { decktTerminAb, type GemeinsamerTermin } from "@/lib/partnerTermine";
import type { ZielAnzeige } from "./uhr/zielZustand";
import type { Aufbau } from "./uhr/aufbau";
import { kalenderwoche, tageZwischen, wochenstart } from "@/lib/trainingsbogen";
import { shiftIsoDate } from "@/lib/time";
import { SESSION_TYP_LABEL } from "@/lib/planRender";
import { dauerText } from "@/lib/zeitformat";
import { zaehltZumUmfang } from "@/lib/pistentag";
import { sportFamilie, watchSportHinweis } from "@/lib/sportFamilie";
import { profilOhneStruktur, type ProfilAbschnitt } from "@/lib/intensitaetsProfil";
import { ausGarminDaten, quellenDerEinheiten, type EinheitMitQuelle } from "@/lib/garminNennung";

export const WOCHENTAG_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export const WOCHENTAG_LANG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] as const;

/** 0 = Montag … 6 = Sonntag, aus reiner Datums-Arithmetik. */
export function wochentagIndex(iso: string): number {
  const [j, m, t] = iso.split("-").map(Number);
  return (new Date(Date.UTC(j, m - 1, t)).getUTCDay() + 6) % 7;
}

export function kurzDatum(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

/** "Fr., 04.09." */
export function tagMitDatum(iso: string): string {
  return `${WOCHENTAG_KURZ[wochentagIndex(iso)]}., ${kurzDatum(iso)}`;
}

/**
 * Eine Dauer so, wie man sie sich vorstellen kann: "45 Min", "1 Std 18 Min".
 *
 * NIE als Dezimalstunde. "1,3 h" stand vorher an jedem Block des Bandes und
 * ist genau die Angabe, die niemand im Kopf umrechnet — 78 Minuten oder 90?
 *
 * Und bewusst KEINE eigene Fassung: dieselbe Funktion formatiert schon die
 * Tagesachse des Dashboards (lib/zeitformat.ts). Zwei Schreibweisen fuer
 * dieselbe Groesse waeren genau die Drift, die dieses Projekt an anderer
 * Stelle schon dreimal eingeholt hat.
 */
export { dauerText as dauerKurz };

import { zielHinweise } from "./uhr/abbildung";
import { koppelSportarten } from "./uhr/koppel";
import { FIT, GARMIN } from "./uhr/faehigkeiten";

// ── DAS WOCHENBAND ─────────────────────────────────────────────────────────

export type BandEinheit = {
  id?: string;
  titel: string;
  detail: string;
  /** Minuten. null = nicht angegeben (Block wird gestrichelt, "Dauer offen"). */
  dauerMin: number | null;
  typ: string | null;
  typLabel: string | null;
  slot: string;
  startTime: string | null;
  watchEligible: boolean;
  watchStatus: string | null;
  watchPushError: string | null;
  /**
   * Was am jeweiligen Ziel STRUKTURELL verloren geht (lib/uhr/abbildung.ts
   * zielHinweise) — steht unter der Uhr-Zeile, BEVOR der Athlet drueckt.
   * Garmin: die Startzeit, die Garmin nicht kennt. Datei: Wiederholungen,
   * Blockname, Termin. Null, wenn nichts verloren geht.
   */
  uhrHinweisGarmin?: string | null;
  uhrHinweisDatei?: string | null;
  /**
   * Die gespeicherte Uhr-Struktur bildet die im Text genannten Wiederholungen
   * NICHT ab (lib/uhrStrukturTreue.ts). Zur Lesezeit gerechnet statt
   * gespeichert — so gilt es sofort auch fuer die 45 Strukturen, die vor
   * dieser Pruefung entstanden sind, und kann nicht veralten.
   */
  uhrStrukturHinweis?: string | null;
  /**
   * Der Aufbau zum Lesen (lib/uhr/aufbau.ts) — null, solange noch keine
   * Schrittfolge erzeugt ist; dann holt die Karte sie beim Oeffnen.
   */
  aufbau?: Aufbau | null;
  /**
   * Weitere Ziele ausser Garmin (Intervals.icu, spaeter Wahoo/Apple).
   * Leer, solange keins verbunden ist — dann aendert sich an der Anzeige nichts.
   */
  ziele?: ZielAnzeige[];
  /** Vom Athleten vereinbart (edit_planned_workouts mit `vereinbart`). */
  vereinbart: boolean;
  /** Rueckmeldung des Athleten: "erledigt" | "ausgefallen" | "teilweise". */
  outcome: string | null;
  /**
   * HEUTE bereits erledigt — abgeleitet aus einer aufgezeichneten Aktivitaet,
   * nicht aus einer Rueckmeldung. Steht nur an Einheiten des laufenden Tages:
   * fuer vergangene Tage sagt es die Rueckblick-Zeile, fuer kuenftige gibt es
   * nichts zu sagen.
   */
  erledigt?: { wort: string; aufzeichnung: string | null } | null;
  outcomeNote: string | null;
  /**
   * Der Wettkampf, den DIESE Einheit abbildet.
   *
   * Ein Match steht in zwei Tabellen: als Termin in `races` und als feste
   * Einheit in `planned_workouts`. Nebeneinander gezeigt liest es sich wie
   * zwei Verpflichtungen am selben Tag — genau so gemeldet ("irgendwie doppelt
   * oder komisch"). Deshalb traegt der Block den Wettkampf, statt dass eine
   * zweite Zeile daneben steht. Dieselbe Regel wie auf der Tagesachse des
   * Dashboards (lib/tagesachse.ts).
   */
  wettkampf: PlantagWettkampf | null;
  /** Nur an der Rennzeile: Start und Beginn des Aufwaermens (lib/plan.ts, PlanSichtTag). */
  rennzeiten: PlanSichtTag["rennzeiten"] | null;
  /**
   * Gemeinsame Termine, die DIESE Einheit traegt (Verabredung, Clublauf) —
   * dieselbe Regel wie beim Wettkampf: die erzwungene oder vom Coach geplante
   * Zeile IST der Termin, also ein Etikett an ihr statt einer zweiten Zeile.
   * Erkannt ueber decktTerminAb (Name, Clubname, Startzeit).
   */
  gemeinsam: GemeinsamerTermin[];
  /** "coach" oder "standard" (gesaete Zeile des Standardrhythmus). */
  herkunft: string;
  /** Gehoert zur groben Vorschau-Woche (lib/planFenster.ts genauBisAm). */
  grob: boolean;
  /** Das Symbol der Tageskarte (symbolFuer). */
  symbol: SportSymbol;
  /**
   * Das Intervall-Profil rechts in der Karte: aus der Uhr-Struktur, sonst ein
   * Balken in der Farbe der Haerte (lib/intensitaetsProfil.ts). null: keins.
   */
  profil: ProfilAbschnitt[] | null;
};

/**
 * Was aus einer vergangenen Einheit der laufenden Woche wurde — eine Karte je
 * geplanter Einheit, wie davor im Plan. Aus derselben Zuordnung wie der
 * Rueckblick (comparePlanToActual).
 */
export type RueckblickEinheit = {
  titel: string;
  outcome: PlanAdherenceDay["outcome"];
  /** Die Aufzeichnung ("Morning Run 8.2 km, 45 Min") oder der Grund des Athleten. */
  text: string | null;
  /** "ausgefallen" nur abgeleitet: es kam keine Aufzeichnung (lib/plan.ts). */
  ohneAufzeichnung: boolean;
  symbol: SportSymbol;
};

export type BandTag = {
  date: string;
  /** "Mo" … "So" */
  wochentag: string;
  /** Tag im Monat, "04" */
  tagNr: string;
  heute: boolean;
  vergangen: boolean;
  /** Gibt es fuer diesen Tag ueberhaupt eine Planzeile? Sonst: noch nicht geplant. */
  geplant: boolean;
  einheiten: BandEinheit[];
  /** Nur die Wettkaempfe, die KEINE Einheit des Tages abbildet. */
  wettkaempfe: PlantagWettkampf[];
  /**
   * Gemeinsame Termine des Tages (Verabredung, Clublauf) — aus der Aufloesung
   * (ladePlanSicht), als eigene Zeile neben der Einheit. Die Einheit selbst
   * ist die eigene; DASS sie zu zweit stattfindet, steht hier.
   */
  gemeinsam: GemeinsamerTermin[];
  /** Fuer vergangene Tage der laufenden Woche: was daraus wurde. */
  rueckblick: PlanAdherenceDay["outcome"] | null;
  rueckblickText: string | null;
  /** Dasselbe je Einheit, fuer die Tageskarten (leer an Tagen ohne Planzeile). */
  rueckblickEinheiten: RueckblickEinheit[];
};

export type BandWoche = {
  montag: string;
  sonntag: string;
  kw: number;
  /** "Diese Woche", "Nächste Woche", sonst "KW 38". */
  label: string;
  tage: BandTag[];
  /** Geplante Minuten (ohne Ruhetage), nur Tage ab heute. */
  minuten: number;
  einheiten: number;
  ohneDauer: number;
  /** Anzahl geplanter Tage (auch Ruhetage) in dieser Woche. */
  geplanteTage: number;
  /** Alle Einheiten dieser Woche stammen aus der groben Vorschau. */
  grob: boolean;
  /** Alle Einheiten dieser Woche sind gesaete Standard-Zeilen, keine Coach-Entscheidung. */
  standard: boolean;
  /**
   * Der Stand der LAUFENDEN Woche (Kopf der Woche, 23.11.2026): was schon
   * trainiert ist gegen das, was die ganze Woche geplant hat (vergangene
   * Planzeilen plus der Rest ab heute). null fuer jede andere Woche und ohne
   * die Eingaben dafuer.
   */
  stand: { trainiertMin: number; geplantMin: number } | null;
  /**
   * Garmin als Quelle der Aufzeichnungen dieser Woche (lib/garminNennung.ts) —
   * im Kopf der Woche, weil der Stand und die Karten der vergangenen Tage
   * daraus kommen. Nur in der laufenden Woche.
   */
  nennung: string | null;
  /** Was die Woche zum Ziel beitraegt (lib/wochenbeitrag.ts), in einer Zeile. null = nichts zu sagen. */
  beitrag: string | null;
};

export type Wochenband = {
  wochen: BandWoche[];
  /** Laengste Einheit im Band, fuer den Massstab der Bloecke (mind. 60). */
  maxMin: number;
  /** Letzter geplanter Tag. */
  planEnde: string | null;
  /** Wochenbudget in Minuten, wenn der Athlet eines gesetzt hat. */
  budgetMin: number | null;
  /**
   * Gibt es die Videosuche in der App (YOUTUBE_API_KEY gesetzt)? Sonst bietet
   * die Karte nur "Link einfuegen" und die YouTube-Suche im neuen Fenster.
   * Gesetzt von lib/uebungVideoWahl.ts mitVideoWahl.
   */
  videoSucheIntern?: boolean;
};

const RUHE = /ruhetag|ruhe|pause|regeneration ohne|frei\b/i;

export function istRuhe(e: { typ?: string | null; sessionTyp?: string | null; dauerMin?: number | null; durationMin?: number | null; titel?: string; title?: string }): boolean {
  const typ = e.typ ?? e.sessionTyp ?? null;
  if (typ === "ruhe") return true;
  const dauer = e.dauerMin ?? e.durationMin;
  const titel = e.titel ?? e.title ?? "";
  return dauer === 0 || (dauer == null && RUHE.test(titel));
}

function bandEinheit(
  p: PlanSichtTag,
  wettkampf: PlantagWettkampf | null,
  ziele: ZielAnzeige[] = [],
  gemeinsam: GemeinsamerTermin[] = [],
): BandEinheit {
  const typ = p.sessionTyp ?? null;
  return {
    outcome: p.outcome ?? null,
    outcomeNote: p.outcomeNote ?? null,
    wettkampf,
    rennzeiten: p.rennzeiten ?? null,
    gemeinsam,
    id: p.id,
    titel: p.title,
    detail: p.detail ?? "",
    dauerMin: typeof p.durationMin === "number" ? p.durationMin : null,
    typ,
    typLabel: typ && typ in SESSION_TYP_LABEL ? SESSION_TYP_LABEL[typ as keyof typeof SESSION_TYP_LABEL] : typ,
    slot: p.slot ?? "ganztags",
    startTime: p.startTime ?? null,
    watchEligible: Boolean(p.watchEligible),
    watchStatus: p.watchStatus ?? null,
    watchPushError: p.watchPushError ?? null,
    uhrHinweisGarmin: p.watchEligible ? zielHinweise(GARMIN, p.startTime ?? null).join(" ") || null : null,
    uhrHinweisDatei: p.watchEligible ? zielHinweise(FIT, p.startTime ?? null, koppelSportarten(p.title, p.detail) != null).join(" ") || null : null,
    uhrStrukturHinweis: p.uhrStrukturHinweis ?? null,
    aufbau: p.aufbau ?? null,
    ziele,
    vereinbart: Boolean(p.pinned),
    herkunft: p.herkunft ?? "coach",
    grob: p.grob,
    symbol: symbolFuer({ titel: p.title, typ, watchSport: p.watchSport ?? null }),
    profil: p.profil ?? profilOhneStruktur(typ, typeof p.durationMin === "number" ? p.durationMin : null),
  };
}

// ── DAS SYMBOL DER TAGESKARTE ────────────────────────────────────────────────

export type SportSymbol = "lauf" | "rad" | "schwimmen" | "kraft" | "ski" | "mx" | "fussball" | "ruhe" | "wettkampf" | "termin" | "allgemein";

/**
 * Welches Symbol eine Einheit in der Tageskarte traegt. Der Typ geht vor
 * (Ruhetag, Wettkampf, Kraft), dann die Sportart aus Titel und Uhr-Sportart
 * (lib/sportFamilie.ts, dieselbe Erkennung wie der Soll-Ist-Abgleich). Eine
 * gemischte oder unbekannte Einheit bekommt das allgemeine Zeichen, ein fester
 * Termin ohne Sportart den Kalender.
 */
export function symbolFuer(e: { titel: string; typ?: string | null; watchSport?: string | null }): SportSymbol {
  if (e.typ === "ruhe" || (e.typ == null && RUHE.test(e.titel))) return "ruhe";
  if (e.typ === "wettkampf") return "wettkampf";
  if (e.typ === "kraft") return "kraft";
  const f = sportFamilie(e.titel, watchSportHinweis(e.watchSport));
  if (f && f !== "sonst") return f;
  return e.typ === "fix" ? "termin" : "allgemein";
}

/**
 * Die Wochen vom Montag dieser Woche bis zum Sonntag der Woche, in der der
 * Plan endet. Tage vor heute tragen den Rueckblick, Tage nach dem Planende
 * sind "noch nicht geplant" — nichts sieht aus wie null, was unbekannt ist.
 */
export function baueWochenband(input: {
  tage: PlanSichtTag[];
  heute: string;
  budgetStunden: number | null;
  rueckblick: PlanAdherenceDay[];
  /**
   * Was von HEUTE schon erledigt ist (lib/plan.ts getHeuteErledigt) — pro
   * Einheit, nicht pro Tag: morgens gefahren und abends Fussball geplant ist
   * der Normalfall, und der Tag ist dann weder fertig noch offen.
   */
  heuteErledigt?: PlanAdherenceDay[];
  /** Ziel-Zustaende je Einheit (lib/uhr/zielZustand.ts). Fehlt, solange nichts verbunden ist. */
  zielStand?: Map<string, ZielAnzeige[]>;
  /**
   * Fuer den Stand der laufenden Woche: die zusammengefuehrten Aufzeichnungen
   * (je reale Einheit eine Zeile, lib/analyticsShaping.ts) und die vergangenen
   * Planzeilen. Fehlt eines, steht kein Stand da.
   */
  aufzeichnungen?: ({ date: string; type: string; title: string | null | undefined; durationMin: number } & EinheitMitQuelle)[];
  vergangen?: { date: string; title: string; durationMin: number | null; sessionTyp?: string | null; watchSport?: string | null }[];
  /** Die Zeile zum Beitrag je Woche; der Aufrufer rechnet sie mit den Ausnahmen der Woche. */
  beitrag?: (montag: string) => string | null;
}): Wochenband {
  const proTag = new Map<string, PlanSichtTag[]>();
  for (const t of input.tage) {
    const liste = proTag.get(t.date) ?? [];
    liste.push(t);
    proTag.set(t.date, liste);
  }
  const rueck = new Map(input.rueckblick.map((r) => [r.date, r]));
  // Alle Rueckmeldungen eines Tages, in der Reihenfolge des Plans (AM vor PM).
  const rueckJeTag = new Map<string, PlanAdherenceDay[]>();
  for (const r of input.rueckblick) rueckJeTag.set(r.date, [...(rueckJeTag.get(r.date) ?? []), r]);
  // Mehrere Eintraege je Tag sind moeglich (AM/PM), deshalb eine Liste.
  const heuteFertig = [...(input.heuteErledigt ?? [])];
  const daten = [...proTag.keys()].sort();
  const planEnde = daten.length ? daten[daten.length - 1] : null;
  const start = wochenstart(input.heute);
  const ende = wochenstart(planEnde && planEnde > input.heute ? planEnde : input.heute);
  const budgetMin = input.budgetStunden != null && input.budgetStunden > 0 ? Math.round(input.budgetStunden * 60) : null;

  const wochen: BandWoche[] = [];
  let maxMin = 60;
  for (let mo = start, i = 0; mo <= ende && i < 6; mo = shiftIsoDate(mo, 7), i++) {
    const tage: BandTag[] = [];
    let minuten = 0;
    let einheiten = 0;
    let ohneDauer = 0;
    let geplanteTage = 0;
    let alleGrob = true;
    let alleStandard = true;
    let irgendeine = false;
    for (let d = 0; d < 7; d++) {
      const date = shiftIsoDate(mo, d);
      const zeilen = proTag.get(date) ?? [];
      const heute = date === input.heute;
      const vergangen = date < input.heute;
      const r = rueck.get(date) ?? null;
      // Ein Wettkampf gehoert zu der Einheit, die ihn austraegt (Fixtermin
      // oder Wettkampf-Einheit) — der Rest bleibt als eigene Zeile am Tag.
      //
      // EIN ABGESAGTER NIE: die Zuordnung gilt, weil Wettkampf und Einheit
      // dieselbe Verabredung sind. Faellt der Wettkampf aus und der Athlet
      // macht stattdessen etwas anderes, sind es zwei verschiedene Dinge —
      // der abgesagte Termin steht dann als eigene, durchgestrichene Zeile
      // daneben, statt die Ersatz-Einheit zu vereinnahmen.
      const alleAmTag = [...(zeilen[0]?.wettkaempfe ?? [])];
      const offeneWettkaempfe = alleAmTag.filter((w) => !w.abgesagt);
      const abgesagteAmTag = alleAmTag.filter((w) => w.abgesagt);
      // Gemeinsame Termine: traegt eine Einheit des Tages den Termin (Name,
      // Clubname oder Startzeit, decktTerminAb), haengt er als Etikett an ihr —
      // sonst steht er als eigene Zeile. Ein Clublauf, der nur Information ist
      // und den niemand geplant hat, bleibt eine eigene, blasse Zeile.
      const getragen = new Map<PlanSichtTag, GemeinsamerTermin[]>();
      const freieTermine: GemeinsamerTermin[] = [];
      for (const g of zeilen[0]?.gemeinsam ?? []) {
        const z = zeilen.find((x) => decktTerminAb({ title: x.title, detail: x.detail, startTime: x.startTime ?? null }, g));
        if (z) getragen.set(z, [...(getragen.get(z) ?? []), g]);
        else freieTermine.push(g);
      }
      const e = zeilen.map((z) => {
        const traegt = z.sessionTyp === "wettkampf" || z.sessionTyp === "fix";
        const b = bandEinheit(z, traegt ? (offeneWettkaempfe.shift() ?? null) : null, (z.id && input.zielStand?.get(z.id)) || [], getragen.get(z) ?? []);
        // Zuordnung in derselben Reihenfolge wie die Zeilen des Tages —
        // comparePlanToActual liefert sie so zurueck.
        if (heute && !istRuhe(b)) {
          const i = heuteFertig.findIndex((r) => r.planned === b.titel);
          if (i >= 0) {
            const [r] = heuteFertig.splice(i, 1);
            b.erledigt = { wort: r.outcome, aufzeichnung: r.actual };
          }
        }
        return b;
      });
      if (zeilen.length > 0) geplanteTage++;
      if (!vergangen) {
        for (const x of e) {
          if (istRuhe(x)) continue;
          irgendeine = true;
          if (!x.grob) alleGrob = false;
          if (x.herkunft !== "standard") alleStandard = false;
          // Ein Skitag steht an seinem Tag, aber nicht in den Stunden der Woche (R-156).
          const zaehlt = zaehltZumUmfang({ title: x.titel });
          if (zaehlt) einheiten++;
          if (x.dauerMin != null && x.dauerMin > 0) {
            if (zaehlt) minuten += x.dauerMin;
            if (x.dauerMin > maxMin) maxMin = x.dauerMin;
          } else if (zaehlt) ohneDauer++;
        }
      }
      tage.push({
        date,
        wochentag: WOCHENTAG_KURZ[d],
        tagNr: date.slice(8),
        heute,
        vergangen,
        geplant: zeilen.length > 0,
        einheiten: e,
        wettkaempfe: [...abgesagteAmTag, ...offeneWettkaempfe],
        gemeinsam: freieTermine,
        rueckblick: vergangen ? (r?.outcome ?? null) : null,
        rueckblickText: vergangen && r ? (r.actual ?? r.planned) : null,
        rueckblickEinheiten: vergangen
          ? (rueckJeTag.get(date) ?? []).map((x) => ({
              titel: x.planned,
              outcome: x.outcome,
              text: x.actual ?? x.note ?? null,
              ohneAufzeichnung: Boolean(x.ohneAufzeichnung),
              // Typ und Uhr-Sportart aus der vergangenen Planzeile, sonst nur aus dem Titel.
              symbol: (() => {
                const zeile = input.vergangen?.find((v) => v.date === date && v.title === x.planned);
                return symbolFuer({ titel: x.planned, typ: x.outcome === "ruhetag" ? "ruhe" : (zeile?.sessionTyp ?? null), watchSport: zeile?.watchSport ?? null });
              })(),
            }))
          : [],
      });
    }
    const { kw } = kalenderwoche(mo);
    const laufend = mo <= input.heute && input.heute <= shiftIsoDate(mo, 6);
    wochen.push({
      montag: mo,
      sonntag: shiftIsoDate(mo, 6),
      kw,
      label: i === 0 ? "Diese Woche" : i === 1 ? "Nächste Woche" : `KW ${kw}`,
      tage,
      minuten,
      einheiten,
      ohneDauer,
      geplanteTage,
      grob: irgendeine && alleGrob,
      standard: irgendeine && alleStandard,
      stand: laufend ? wochenStand(mo, input, minuten) : null,
      nennung: laufend ? ausGarminDaten(quellenDerEinheiten((input.aufzeichnungen ?? []).filter((a) => a.date >= mo && a.date <= input.heute))) : null,
      // Gesaete Standard-Zeilen sind keine Planung: sie tragen nichts zu seinem Ziel bei.
      beitrag: irgendeine && !alleStandard ? (input.beitrag?.(mo) ?? null) : null,
    });
  }
  return { wochen, maxMin, planEnde, budgetMin };
}

/**
 * Trainiert gegen geplant fuer die laufende Woche: die Aufzeichnungen von
 * Montag bis heute, und als Plan die vergangenen Planzeilen der Woche (ohne
 * Ruhetage) plus die geplanten Minuten ab heute. Ohne die Eingaben null.
 */
function wochenStand(
  montag: string,
  input: { heute: string; aufzeichnungen?: { date: string; type: string; title: string | null | undefined; durationMin: number }[]; vergangen?: { date: string; title: string; durationMin: number | null; sessionTyp?: string | null }[] },
  abHeute: number,
): { trainiertMin: number; geplantMin: number } | null {
  if (!input.aufzeichnungen || !input.vergangen) return null;
  const trainiertMin = Math.round(
    input.aufzeichnungen.filter((a) => a.date >= montag && a.date <= input.heute && zaehltZumUmfang(a)).reduce((s, a) => s + (a.durationMin > 0 ? a.durationMin : 0), 0),
  );
  const vorher = input.vergangen
    .filter((v) => v.date >= montag && v.date < input.heute && zaehltZumUmfang({ title: v.title }) && !istRuhe({ sessionTyp: v.sessionTyp ?? null, durationMin: v.durationMin, title: v.title }))
    .reduce((s, v) => s + (v.durationMin != null && v.durationMin > 0 ? v.durationMin : 0), 0);
  return { trainiertMin, geplantMin: vorher + abHeute };
}

// ── DIE SCHLAGZEILE ────────────────────────────────────────────────────────

export type Schlagzeile = { kopf: string; rest: string };

/**
 * Was diese Woche traegt — als Satz. "Diese Woche 6,4 h: Intervalle am
 * Dienstag, Longrun am Sonntag." Bewusst hoechstens zwei Einheiten: die
 * Schlagzeile ist der Ueberblick, die Liste darunter das Detail. Bleiben
 * weniger als zwei Tage der Woche, spricht sie ueber die naechste.
 */
export function planSchlagzeile(band: Wochenband, heute: string, phase: string | null): Schlagzeile {
  const dieseWoche = band.wochen[0];
  const restTage = dieseWoche ? dieseWoche.tage.filter((t) => !t.vergangen) : [];
  const nimmNaechste = restTage.length < 2 && band.wochen.length > 1;
  const woche = nimmNaechste ? band.wochen[1] : dieseWoche;
  const wort = nimmNaechste ? "Nächste Woche" : "Diese Woche";
  if (!woche) return { kopf: "Noch kein Plan", rest: "— der Coach legt ihn an, sobald er dich kennt." };

  const tage = woche.tage.filter((t) => !t.vergangen);
  type Kandidat = { rang: number; dauer: number; datum: string; text: string };
  const kandidaten: Kandidat[] = [];
  for (const t of tage) {
    const tagWort = t.heute ? "heute" : `am ${WOCHENTAG_LANG[wochentagIndex(t.date)]}`;
    for (const w of t.wettkaempfe) {
      kandidaten.push({ rang: 0, dauer: 999, datum: t.date, text: `${w.kind === "trainingslager" ? "Trainingslager" : w.name} ${tagWort}` });
    }
    for (const e of t.einheiten) {
      if (istRuhe(e)) continue;
      // Traegt die Einheit einen Wettkampf, IST sie der Wettkampf — sonst
      // stuende das Fussballspiel als Fixtermin ganz hinten in der Rangfolge
      // und faende in der Schlagzeile keinen Platz mehr.
      if (e.wettkampf) {
        const w = e.wettkampf;
        kandidaten.push({
          rang: 0,
          dauer: 999,
          datum: t.date,
          text: `${w.kind === "trainingslager" ? "Trainingslager" : w.name} ${tagWort}`,
        });
        continue;
      }
      const rang = e.typ === "wettkampf" ? 0 : e.typ === "hit" ? 1 : e.typ === "schwelle" ? 2 : e.typ === "fix" ? 5 : 3;
      kandidaten.push({ rang, dauer: e.dauerMin ?? 0, datum: t.date, text: `${kurzTitel(e.titel)} ${tagWort}` });
    }
  }
  kandidaten.sort((a, b) => a.rang - b.rang || b.dauer - a.dauer || a.datum.localeCompare(b.datum));
  const gewaehlt: string[] = [];
  for (const k of kandidaten) {
    if (gewaehlt.length >= 2) break;
    if (!gewaehlt.includes(k.text)) gewaehlt.push(k.text);
  }

  const kopfPhase = phase && phase.trim() ? phase.trim().replace(/[.:]+$/, "") : null;
  if (woche.einheiten === 0 && woche.geplanteTage === 0) {
    return { kopf: kopfPhase ?? wort, rest: kopfPhase ? `— ${kleinAnfang(wort)} ist noch nichts geplant.` : "ist noch nichts geplant." };
  }
  const umfang = woche.minuten > 0 ? `${dauerText(woche.minuten)}${woche.ohneDauer > 0 ? " und mehr" : ""}` : woche.einheiten > 0 ? `${woche.einheiten} Einheiten` : "Erholung";
  const kopf = kopfPhase ?? `${wort} ${umfang}`;
  const rest = kopfPhase
    ? `— ${kleinAnfang(wort)} ${umfang}${gewaehlt.length ? `: ${gewaehlt.join(", ")}.` : "."}`
    : gewaehlt.length
      ? `: ${gewaehlt.join(", ")}.`
      : ".";
  return { kopf, rest };
}

/** "Longrun Zone 1-2 (locker)" -> "Longrun Zone 1-2" — die Klammer traegt in der Schlagzeile nichts. */
export function kurzTitel(titel: string): string {
  return titel.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

// ── DER RUECKBLICK ─────────────────────────────────────────────────────────

export type RueckblickBilanz = {
  /** Geplante Trainingstage (ohne Ruhetage). */
  geplant: number;
  gemacht: number;
  ausgefallen: number;
  teilweise: number;
  trotzdem: number;
  ruhetage: number;
  /** gemacht / geplant in Prozent, null ohne geplante Einheit. */
  quote: number | null;
};

export function rueckblickBilanz(tage: PlanAdherenceDay[]): RueckblickBilanz {
  const b: RueckblickBilanz = { geplant: 0, gemacht: 0, ausgefallen: 0, teilweise: 0, trotzdem: 0, ruhetage: 0, quote: null };
  for (const t of tage) {
    switch (t.outcome) {
      case "gemacht":
        b.geplant++;
        b.gemacht++;
        break;
      case "ausgefallen":
        b.geplant++;
        b.ausgefallen++;
        break;
      case "teilweise":
        b.geplant++;
        b.teilweise++;
        break;
      case "ruhetag":
        b.ruhetage++;
        break;
      case "trotzdem trainiert":
        b.ruhetage++;
        b.trotzdem++;
        break;
    }
  }
  b.quote = b.geplant > 0 ? Math.round(((b.gemacht + b.teilweise * 0.5) / b.geplant) * 100) : null;
  return b;
}

// ── DER SAISONSTRAHL ───────────────────────────────────────────────────────

/**
 * Was die Seite ueber einen Termin weiss — Taper und Vorbereitung sind
 * BEREITS GERECHNET (lib/framework.ts, lib/mx.ts). Der Strahl rechnet nichts
 * nach, er ordnet nur auf der Achse an.
 */
export type StrahlEingabe = {
  id: string;
  name: string;
  date: string;
  endDate?: string | null;
  priority: string;
  kind?: string | null;
  sport?: string | null;
  notiz?: string | null;
  taperPhase?: string | null;
  taperNote?: string | null;
  vorbereitungText?: string | null;
  hatStrecke?: boolean;
  /**
   * Abgesagt — der Termin bleibt im Strahl sichtbar, aber gekennzeichnet und
   * ohne Taper-Band: es gibt nichts, worauf hingefuehrt wuerde.
   */
  abgesagt?: boolean;
  /** Grund der Absage, wie der Athlet ihn genannt hat. */
  absageGrund?: string | null;
};

export type StrahlMarker = StrahlEingabe & {
  kind: string;
  /** Tage ab heute (negativ = vorbei). */
  tage: number;
  /** Anteil auf der Achse 0..1 */
  x: number;
  /** Anfang des Taper-Fensters als Anteil, nur A/B-Wettkaempfe. */
  taperVon: number | null;
  /** Ende eines Trainingslagers als Anteil. */
  bisX: number | null;
  /** Kurzform fuer die Achse — der volle Name steht in der Karte. */
  kurz: string;
  /**
   * Passt der Name auf die Achse, ohne den Nachbarn zu ueberschreiben?
   *
   * Bei zwoelf Vereinsterminen lagen sonst sechs Namen uebereinander und
   * keiner war lesbar. A-Wettkaempfe und Lager bekommen ihn immer, der Rest
   * nur mit genug Abstand — die anderen sind Punkte, und ein Klick sagt, wer
   * dahintersteckt.
   */
  zeigeName: boolean;
  /** Beschriftung ueber (true) oder unter der Achse. */
  oben: boolean;
};

export type Saisonstrahl = {
  von: string;
  bis: string;
  tageGesamt: number;
  heuteX: number;
  marker: StrahlMarker[];
  /** Monatsgrenzen als Anteile mit Beschriftung. */
  monate: { x: number; label: string }[];
};

const MONAT = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

/** "FC Tägerig 1a (4.) - FC Meisterschwanden 1b (4.)" -> "FC Tägerig – Meiste…" */
export function strahlKurz(name: string, max = 20): string {
  const ohneKlammern = name.replace(/\s*\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim();
  if (ohneKlammern.length <= max) return ohneKlammern;
  // Bei "A - B" die Vereinsnamen kuerzen statt hinten abzuschneiden: der
  // Gegner ist die Information, "FC Tägerig 1a - FC Meisterschw…" nicht.
  const paar = ohneKlammern.split(/\s+[-–]\s+/);
  if (paar.length === 2) {
    const je = Math.max(6, Math.floor((max - 3) / 2));
    const links = paar[0].length > je ? `${paar[0].slice(0, je - 1).trimEnd()}…` : paar[0];
    const rechts = paar[1].length > je ? `${paar[1].slice(0, je - 1).trimEnd()}…` : paar[1];
    return `${links} – ${rechts}`;
  }
  return `${ohneKlammern.slice(0, max - 1).trimEnd()}…`;
}

/** Mindestabstand zweier Namen auf der Achse, als Anteil der Gesamtbreite. */
const NAME_ABSTAND = 0.115;

/**
 * Die Saison von vier Wochen zurueck bis eine Woche nach dem letzten Termin,
 * mindestens acht Wochen weit.
 */
export function baueSaisonstrahl(races: StrahlEingabe[], heute: string, taperTage: number): Saisonstrahl {
  // Zwei Wochen Rueckblick reichen als Anlauf. Vier liessen bei einem vollen
  // Kalender ein Viertel der Achse leer, waehrend sich vorne zehn Termine
  // draengten — der Platz gehoert dem, was noch kommt.
  const von = shiftIsoDate(heute, -14);
  const kuenftig = races.map((r) => (r.endDate && r.endDate > r.date ? r.endDate : r.date)).filter((d) => d >= heute).sort();
  const spaetester = kuenftig.length ? kuenftig[kuenftig.length - 1] : null;
  const mindestens = shiftIsoDate(heute, 56);
  const bis = spaetester && spaetester > mindestens ? shiftIsoDate(spaetester, 7) : mindestens;
  const tageGesamt = Math.max(1, tageZwischen(von, bis));
  const x = (iso: string) => Math.min(1, Math.max(0, tageZwischen(von, iso) / tageGesamt));

  const marker: StrahlMarker[] = [];
  let letzterName = -Infinity;
  let obenDran = true;
  for (const r of races.filter((r) => r.date >= von && r.date <= bis).sort((a, b) => a.date.localeCompare(b.date))) {
    const kind = r.kind ?? "wettkampf";
    const lager = kind === "trainingslager";
    // Ein abgesagter Termin bekommt KEIN Taper-Band: das Band zeigt eine
    // Hinfuehrung, und es gibt nichts mehr, worauf hingefuehrt wuerde.
    const istTaper = !lager && !r.abgesagt && (r.priority === "A" || r.priority === "B");
    const px = x(r.date);
    // Immer benannt: was den Jahresaufbau steuert. Sonst nur mit Abstand.
    // Ein abgesagter A-Termin verliert diesen Vorrang — er steuert nichts mehr
    // und soll einem stattfindenden Termin nicht den Platz nehmen.
    const pflicht = !r.abgesagt && (lager || r.priority === "A");
    const zeigeName = pflicht || px - letzterName >= NAME_ABSTAND;
    if (zeigeName) {
      obenDran = px - letzterName >= NAME_ABSTAND ? true : !obenDran;
      letzterName = px;
    }
    marker.push({
      ...r,
      kind,
      tage: tageZwischen(heute, r.date),
      x: px,
      taperVon: istTaper ? x(shiftIsoDate(r.date, -taperTage)) : null,
      bisX: lager && r.endDate ? x(r.endDate) : null,
      kurz: strahlKurz(r.name, pflicht ? 26 : 20),
      zeigeName,
      oben: obenDran,
    });
  }

  const monate: { x: number; label: string }[] = [];
  let cursor = von.slice(0, 7) + "-01";
  if (cursor < von) {
    const [j, m] = cursor.split("-").map(Number);
    cursor = `${m === 12 ? j + 1 : j}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
  }
  while (cursor <= bis) {
    const [j, m] = cursor.split("-").map(Number);
    monate.push({ x: x(cursor), label: MONAT[m - 1] });
    cursor = `${m === 12 ? j + 1 : j}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`;
  }
  return { von, bis, tageGesamt, heuteX: x(heute), marker, monate };
}

export type LeistenMarke = "A" | "B" | "C" | "lager";

/**
 * Die Saison in einer Zeile, ueber dem Plan (/plan, Vorschlag B vom
 * 25.11.2026). Sie ersetzt den grossen Seitenkopf und klappt die ganze Saison
 * auf — der Plan beginnt so ohne Scrollen. Alles stammt aus saisonLage und dem
 * Strahl; die Leiste rechnet nichts Eigenes.
 */
export type SaisonLeiste = {
  marke: LeistenMarke;
  /** "Gippingen Stauseelauf in 5 Wochen" */
  titel: string;
  /**
   * ["Spezifische Vorbereitung", "Entlastung ab 07.12."] — als Teile, damit
   * die Zeile zwischen ihnen umbricht und nicht mitten im Datum.
   */
  unter: string[];
  heuteX: number;
  /** "heute" unter der Achse — nur, wenn kein beschrifteter Termin daneben steht. */
  heuteName: boolean;
  /**
   * Die kommenden Termine auf der kleinen Achse; `ziel` ist der aus dem Titel.
   * `kurz` steht ab md unter dem Punkt, wenn `zeigeName`.
   */
  punkte: { id: string; x: number; marke: LeistenMarke; ziel: boolean; kurz: string; zeigeName: boolean }[];
};

/**
 * Namen unter der Achse der Leiste: jeder belegt so viel Achse, wie er Zeichen
 * hat, und steht nur, wenn er keinen anderen beruehrt. Die Achse mit Namen ist
 * mindestens rund 650 px breit (ab md unter dem Titel, ab xl daneben); ein
 * Zeichen der 11-px-Schrift ist hoechstens rund 6.5 px, also 0.01 der Achse.
 */
const LEISTEN_ZEICHEN = 0.01;
const LEISTEN_LUECKE = 0.02;
// Ein Saisonhoehepunkt vor dem Lager: das Lager ist Weg, das A-Rennen Ziel.
const LEISTEN_RANG: Record<LeistenMarke, number> = { A: 1, lager: 2, B: 3, C: 4 };

/** Am Rand buendig, sonst mittig unter dem Punkt — dieselbe Regel fuer Rechnung und Anzeige. */
export function namensAusrichtung(x: number): "links" | "mitte" | "rechts" {
  return x < 0.08 ? "links" : x > 0.92 ? "rechts" : "mitte";
}

function namensSpanne(x: number, text: string): [number, number] {
  const b = text.length * LEISTEN_ZEICHEN;
  const a = namensAusrichtung(x);
  return a === "links" ? [x, x + b] : a === "rechts" ? [x - b, x] : [x - b / 2, x + b / 2];
}

export function baueSaisonLeiste(p: {
  saison: {
    label: string;
    anker: { id?: string; name: string; date: string };
    entlastungAb: string | null;
    naechstePhaseAb: string | null;
  } | null;
  strahl: Saisonstrahl;
  heute: string;
}): SaisonLeiste | null {
  const marke = (m: StrahlMarker): LeistenMarke =>
    m.kind === "trainingslager" ? "lager" : m.priority === "A" || m.priority === "B" ? m.priority : "C";
  // Ein mehrtaegiger Termin, der laeuft, kommt noch: er endet nicht vor heute.
  // Die Marker kommen nach Datum sortiert aus baueSaisonstrahl.
  const kommend = p.strahl.marker.filter(
    (m) => !m.abgesagt && (m.endDate && m.endDate > m.date ? m.endDate : m.date) >= p.heute,
  );
  // Der Anker der Saison vor dem naechsten Termin: nach ihm richtet sich die
  // Phase in der zweiten Zeile. Ein B-Rennen in zwei Wochen steht als Punkt
  // auf der Achse, der Titel bleibt beim Ziel.
  const anker = p.saison
    ? kommend.find((m) => (p.saison!.anker.id ? m.id === p.saison!.anker.id : m.name === p.saison!.anker.name && m.date === p.saison!.anker.date))
    : undefined;
  const ziel = anker ?? kommend[0];
  if (!ziel) return null;

  const wann = ziel.tage < 0 ? "läuft" : tageText(ziel.tage);
  const unter = p.saison
    ? [
        p.saison.label,
        anker && p.saison.entlastungAb
          ? `Entlastung ab ${kurzDatum(p.saison.entlastungAb)}`
          : p.saison.naechstePhaseAb
            ? `nächste Phase ab ${kurzDatum(p.saison.naechstePhaseAb)}`
            : null,
      ]
        .filter((t): t is string => Boolean(t))
    : [`${kommend.length} ${kommend.length === 1 ? "Termin" : "Termine"} vor dir`];

  // Namen: das Ziel immer, dann "heute", dann A, Lager, B, C — jeweils nur,
  // wenn sie keinen schon gesetzten Namen beruehren. Bei gleichem Rang der fruehere.
  const kurz = (m: StrahlMarker) => strahlKurz(m.name, 18);
  const belegt: [number, number][] = [namensSpanne(ziel.x, kurz(ziel))];
  const frei = ([a, b]: [number, number]) => belegt.every(([c, d]) => b + LEISTEN_LUECKE <= c || d + LEISTEN_LUECKE <= a);
  const heuteSpanne = namensSpanne(p.strahl.heuteX, "heute");
  const heuteName = frei(heuteSpanne);
  if (heuteName) belegt.push(heuteSpanne);
  const mitName = new Set([ziel.id]);
  const reihe = kommend
    .filter((m) => m.id !== ziel.id)
    .map((m, i) => ({ m, i }))
    .sort((a, b) => LEISTEN_RANG[marke(a.m)] - LEISTEN_RANG[marke(b.m)] || a.i - b.i);
  for (const { m } of reihe) {
    const spanne = namensSpanne(m.x, kurz(m));
    if (frei(spanne)) {
      belegt.push(spanne);
      mitName.add(m.id);
    }
  }

  return {
    marke: marke(ziel),
    titel: `${ziel.name} ${wann}`,
    unter,
    heuteX: p.strahl.heuteX,
    heuteName,
    punkte: kommend.map((m) => ({
      id: m.id,
      x: m.x,
      marke: marke(m),
      ziel: m.id === ziel.id,
      kurz: kurz(m),
      zeigeName: mitName.has(m.id),
    })),
  };
}

/** "in 12 Tagen", "heute", "morgen", "vor 3 Tagen" */
export function tageText(tage: number): string {
  if (tage === 0) return "heute";
  if (tage === 1) return "morgen";
  if (tage === -1) return "gestern";
  if (tage > 1) return tage >= 14 ? `in ${Math.round(tage / 7)} Wochen` : `in ${tage} Tagen`;
  return `vor ${Math.abs(tage)} Tagen`;
}

/** "Diese Woche" -> "diese Woche": nur der Anfang, das Nomen bleibt gross. */
export function kleinAnfang(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
