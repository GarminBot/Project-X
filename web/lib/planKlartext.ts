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
import { kalenderwoche, tageZwischen, wochenstart } from "@/lib/trainingsbogen";
import { shiftIsoDate } from "@/lib/time";
import { SESSION_TYP_LABEL } from "@/lib/planRender";
import { taperFensterTage, type Level, type RacePriority } from "@/lib/framework";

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

export function dauerKurz(min: number): string {
  if (min < 60) return `${Math.round(min)} Min`;
  const h = min / 60;
  return `${(Math.round(h * 10) / 10).toString().replace(".", ",")} h`;
}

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
  /** Vom Athleten vereinbart (edit_planned_workouts mit `vereinbart`). */
  vereinbart: boolean;
  /** "coach" oder "standard" (gesaete Zeile des Standardrhythmus). */
  herkunft: string;
  /** Gehoert zur groben Vorschau (Tage 8-14). */
  grob: boolean;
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
  wettkaempfe: PlantagWettkampf[];
  /** Fuer vergangene Tage der laufenden Woche: was daraus wurde. */
  rueckblick: PlanAdherenceDay["outcome"] | null;
  rueckblickText: string | null;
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
};

export type Wochenband = {
  wochen: BandWoche[];
  /** Laengste Einheit im Band, fuer den Massstab der Bloecke (mind. 60). */
  maxMin: number;
  /** Letzter geplanter Tag. */
  planEnde: string | null;
  /** Wochenbudget in Minuten, wenn der Athlet eines gesetzt hat. */
  budgetMin: number | null;
};

const RUHE = /ruhetag|ruhe|pause|regeneration ohne|frei\b/i;

export function istRuhe(e: { typ?: string | null; sessionTyp?: string | null; dauerMin?: number | null; durationMin?: number | null; titel?: string; title?: string }): boolean {
  const typ = e.typ ?? e.sessionTyp ?? null;
  if (typ === "ruhe") return true;
  const dauer = e.dauerMin ?? e.durationMin;
  const titel = e.titel ?? e.title ?? "";
  return dauer === 0 || (dauer == null && RUHE.test(titel));
}

function bandEinheit(p: PlanSichtTag): BandEinheit {
  const typ = p.sessionTyp ?? null;
  return {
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
    vereinbart: Boolean(p.pinned),
    herkunft: p.herkunft ?? "coach",
    grob: p.grob,
  };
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
}): Wochenband {
  const proTag = new Map<string, PlanSichtTag[]>();
  for (const t of input.tage) {
    const liste = proTag.get(t.date) ?? [];
    liste.push(t);
    proTag.set(t.date, liste);
  }
  const rueck = new Map(input.rueckblick.map((r) => [r.date, r]));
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
      const e = zeilen.map(bandEinheit);
      if (zeilen.length > 0) geplanteTage++;
      if (!vergangen) {
        for (const x of e) {
          if (istRuhe(x)) continue;
          irgendeine = true;
          if (!x.grob) alleGrob = false;
          if (x.herkunft !== "standard") alleStandard = false;
          einheiten++;
          if (x.dauerMin != null && x.dauerMin > 0) {
            minuten += x.dauerMin;
            if (x.dauerMin > maxMin) maxMin = x.dauerMin;
          } else ohneDauer++;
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
        wettkaempfe: zeilen[0]?.wettkaempfe ?? [],
        rueckblick: vergangen ? (r?.outcome ?? null) : null,
        rueckblickText: vergangen && r ? (r.actual ?? r.planned) : null,
      });
    }
    const { kw } = kalenderwoche(mo);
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
    });
  }
  return { wochen, maxMin, planEnde, budgetMin };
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
  const umfang = woche.minuten > 0 ? `${dauerKurz(woche.minuten)}${woche.ohneDauer > 0 ? " und mehr" : ""}` : woche.einheiten > 0 ? `${woche.einheiten} Einheiten` : "Erholung";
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

export type StrahlMarker = {
  id: string;
  name: string;
  date: string;
  endDate: string | null;
  prio: RacePriority | string;
  kind: string;
  /** Tage ab heute (negativ = vorbei). */
  tage: number;
  /** Anteil auf der Achse 0..1 */
  x: number;
  /** Anfang des Taper-Fensters als Anteil, nur A/B-Wettkaempfe. */
  taperVon: number | null;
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

/**
 * Die Saison von heute bis zum letzten Termin, mindestens acht Wochen weit.
 * Vergangene Termine der letzten vier Wochen bleiben links als Erinnerung.
 */
export function baueSaisonstrahl(
  races: { id: string; name: string; date: string; endDate?: string | null; priority: string; kind?: string | null }[],
  heute: string,
  level: Level,
): Saisonstrahl {
  const von = shiftIsoDate(heute, -28);
  const kuenftig = races.map((r) => r.endDate && r.endDate > r.date ? r.endDate : r.date).filter((d) => d >= heute).sort();
  const spaetester = kuenftig.length ? kuenftig[kuenftig.length - 1] : null;
  const mindestens = shiftIsoDate(heute, 56);
  const bis = spaetester && spaetester > mindestens ? shiftIsoDate(spaetester, 7) : mindestens;
  const tageGesamt = Math.max(1, tageZwischen(von, bis));
  const x = (iso: string) => Math.min(1, Math.max(0, tageZwischen(von, iso) / tageGesamt));
  const taper = taperFensterTage(level);

  const marker: StrahlMarker[] = races
    .filter((r) => r.date >= von && r.date <= bis)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => {
      const kind = r.kind ?? "wettkampf";
      const istTaper = kind !== "trainingslager" && (r.priority === "A" || r.priority === "B");
      return {
        id: r.id,
        name: r.name,
        date: r.date,
        endDate: r.endDate ?? null,
        prio: r.priority,
        kind,
        tage: tageZwischen(heute, r.date),
        x: x(r.date),
        taperVon: istTaper ? x(shiftIsoDate(r.date, -taper)) : null,
      };
    });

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
