// Das Widget (widgets/SniixxWidget.tsx) rechnet nichts: es laeuft in einer
// eigenen, abgeschotteten JS-Umgebung ohne Imports, ohne Netz und ohne
// Zustand (expo-widgets, "widget"-Direktive). Alles, was es zeigt, steht
// fertig in den Props eines Eintrags der Zeitleiste — gebaut hier.
//
// ── EIN EINTRAG JE TAG ─────────────────────────────────────────────────────
//
// Der Server schickt die naechsten Tage (web/lib/widgetDaten.ts, Format
// "w1"). Daraus wird je Kalendertag ein Eintrag ab Mitternacht: so steht um
// 00:00 der neue Tag oben, auch wenn die App tagelang nicht laeuft. Nach dem
// letzten Tag folgt ein Eintrag "nicht aktuell" — besser als eine Einheit von
// gestern, die wie heute aussieht.
//
// Die Seite (Heute / Tage / Wettkampf) gehoert zum Eintrag: ein Tippen im
// Widget aendert nur den laufenden Eintrag (expo-widgets, WidgetUserInteraction).
// Um Mitternacht beginnt jeder Tag wieder mit "Heute" — gewollt.
//
// Importiert nichts aus React Native — pruefbar mit node:test.

import type { SFSymbol } from "sf-symbols-typescript";

// ── Vom Server (Spiegel von web/lib/widgetDaten.ts, ohne Import ueber die Ordnergrenze) ──

export type ServerEinheit = {
  zeit: string;
  titel: string;
  kennzahlen: string;
  ausgang: string | null;
  termine: string[];
  typ: string | null;
  sport: string | null;
};

export type ServerTag = { datum: string; tag: string; einheiten: ServerEinheit[] };

export type ServerRennen = { name: string; datum: string; prio: string; sport: string | null };

export type WidgetAntwort = {
  ok: true;
  format: "w1";
  heute: string;
  erzeugtAm: string;
  tage: ServerTag[];
  rennen: ServerRennen | null;
};

// ── An das Widget ───────────────────────────────────────────────────────────

/** 0 = Heute, 1 = naechste Tage, 2 = Wettkampf. */
export type Seite = 0 | 1 | 2;

export type WidgetEinheit = {
  titel: string;
  /** "morgens um 06:30 · 60 Min, Intervalle" — leer, wenn nichts davon bekannt ist. */
  zeile: string;
  symbol: SFSymbol;
  /** Schon zurueckgemeldet, fertig mit Zeichen ("✓ erledigt", "✕ ausgefallen", "◐ teilweise") — sonst null. */
  ausgang: string | null;
  /** Wettkampf oder gemeinsamer Termin am Tag — der erste, ein Satz. */
  termin: string | null;
};

export type WidgetTag = {
  /** "Do 17.12." */
  kopf: string;
  einheiten: WidgetEinheit[];
};

export type WidgetRennen = {
  name: string;
  /** "in 15 Tagen", "morgen", "heute" */
  wann: string;
  /** Die Zahl allein fuer die grosse Anzeige; 0 am Renntag. */
  tageBis: number;
  /** "Do 31.12." */
  datum: string;
  prio: string;
};

export type WidgetProps = {
  seite: Seite;
  /** Was das Widget zeigt, wenn nichts anderes geht: nicht gekoppelt, nicht aktuell. */
  hinweis: string | null;
  heute: WidgetTag | null;
  /** Die Tage NACH heute, hoechstens TAGE_VORAUS. */
  tage: WidgetTag[];
  rennen: WidgetRennen | null;
  /** "Stand 07:14" — wann der Server den Plan gelesen hat. */
  stand: string;
};

export type ZeitleistenEintrag = { date: Date; props: WidgetProps };

/** So viele Tage nach heute zeigt die Seite "Tage" (das grosse Widget alle, das mittlere weniger). */
export const TAGE_VORAUS = 5;

export const HINWEIS_NICHT_GEKOPPELT = "Koppel Sniixx Sync mit deinem Konto, dann steht hier dein Plan.";
export const HINWEIS_NICHT_AKTUELL = "Plan nicht aktuell. Öffne Sniixx Sync, dann lädt er neu.";

/** Wie das Widget aussieht, solange es nichts weiss. */
export function hinweisProps(hinweis: string): WidgetProps {
  return { seite: 0, hinweis, heute: null, tage: [], rennen: null, stand: "" };
}

// ── Pruefen, was kam ────────────────────────────────────────────────────────

function istText(x: unknown): x is string {
  return typeof x === "string";
}

function einheitAus(x: unknown): ServerEinheit | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Record<string, unknown>;
  if (!istText(e.titel)) return null;
  return {
    zeit: istText(e.zeit) ? e.zeit : "",
    titel: e.titel,
    kennzahlen: istText(e.kennzahlen) ? e.kennzahlen : "",
    ausgang: istText(e.ausgang) && e.ausgang ? e.ausgang : null,
    termine: Array.isArray(e.termine) ? e.termine.filter(istText) : [],
    typ: istText(e.typ) ? e.typ : null,
    sport: istText(e.sport) ? e.sport : null,
  };
}

const DATUM = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Die Antwort des Servers, geprueft. Ein unbekanntes Format oder kaputte
 * Felder heissen null — dann bleibt das Widget beim letzten Stand, statt
 * etwas Halbes zu zeigen. Unbekannte zusaetzliche Felder stoeren nicht.
 */
export function widgetAntwortAus(json: unknown): WidgetAntwort | null {
  if (!json || typeof json !== "object") return null;
  const a = json as Record<string, unknown>;
  if (a.ok !== true || a.format !== "w1" || !istText(a.heute) || !DATUM.test(a.heute) || !Array.isArray(a.tage)) return null;
  const tage: ServerTag[] = [];
  for (const t of a.tage) {
    if (!t || typeof t !== "object") return null;
    const r = t as Record<string, unknown>;
    if (!istText(r.datum) || !DATUM.test(r.datum) || !istText(r.tag) || !Array.isArray(r.einheiten)) return null;
    tage.push({ datum: r.datum, tag: r.tag, einheiten: r.einheiten.map(einheitAus).filter((e): e is ServerEinheit => e !== null) });
  }
  let rennen: ServerRennen | null = null;
  if (a.rennen && typeof a.rennen === "object") {
    const r = a.rennen as Record<string, unknown>;
    if (istText(r.name) && istText(r.datum) && DATUM.test(r.datum)) {
      rennen = { name: r.name, datum: r.datum, prio: istText(r.prio) ? r.prio : "", sport: istText(r.sport) ? r.sport : null };
    }
  }
  return { ok: true, format: "w1", heute: a.heute, erzeugtAm: istText(a.erzeugtAm) ? a.erzeugtAm : "", tage, rennen };
}

// ── Darstellung ─────────────────────────────────────────────────────────────

/**
 * Das Symbol einer Einheit. Zuerst der Session-Typ (Ruhetag, Kraft, Wettkampf
 * sagen mehr als die Sportart), dann die Sportart der Uhr-Struktur, dann ein
 * Blick in den Titel. Alle Symbole gibt es ab iOS 16 (SF Symbols 4).
 */
export function symbolFuer(e: Pick<ServerEinheit, "typ" | "sport" | "titel">): SFSymbol {
  if (e.typ === "ruhe") return "bed.double.fill";
  if (e.typ === "wettkampf") return "flag.checkered";
  if (e.typ === "kraft") return "dumbbell.fill";
  switch (e.sport) {
    case "running":
      return "figure.run";
    case "cycling":
      return "figure.outdoor.cycle";
    case "swimming":
      return "figure.pool.swim";
    case "walking":
      return "figure.walk";
    case "hiking":
      return "figure.hiking";
    case "strength":
      return "dumbbell.fill";
    case "hiit":
      return "figure.highintensity.intervaltraining";
    case "yoga":
    case "pilates":
      return "figure.mind.and.body";
    case "rowing":
      return "figure.rower";
    case "elliptical":
      return "figure.elliptical";
  }
  const t = e.titel.toLowerCase();
  if (/ruhetag|\bpause\b|\bfrei\b/.test(t)) return "bed.double.fill";
  if (/lauf|run|jog/.test(t)) return "figure.run";
  if (/rad|velo|bike|mtb|rolle/.test(t)) return "figure.outdoor.cycle";
  if (/schwimm|swim/.test(t)) return "figure.pool.swim";
  if (/kraft|gym|hyrox/.test(t)) return "dumbbell.fill";
  if (/fussball|match/.test(t)) return "soccerball";
  if (/ski|langlauf/.test(t)) return "figure.skiing.crosscountry";
  if (/mobil|dehn|yoga/.test(t)) return "figure.mind.and.body";
  return "figure.mixed.cardio";
}

/** "2026-12-17" und "Do" → "Do 17.12." */
export function tagKopf(datum: string, tag: string): string {
  const [, m, d] = datum.split("-");
  return `${tag} ${d}.${m}.`;
}

/** Ganze Kalendertage zwischen zwei ISO-Daten (ohne Zeitzone, ohne Sommerzeit-Fehler). */
export function tageZwischen(von: string, bis: string): number {
  const ms = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(bis) - ms(von)) / 86_400_000);
}

/**
 * Die Rueckmeldung mit ihrem Zeichen. Ein Haken nur bei "erledigt":
 * "✓ ausgefallen" stand im ersten Entwurf und sagte das Gegenteil.
 * Ein unbekannter Wert kommt ohne Zeichen, statt geraten zu werden.
 */
export function ausgangText(ausgang: string | null): string | null {
  if (!ausgang) return null;
  if (ausgang === "erledigt") return "✓ erledigt";
  if (ausgang === "ausgefallen") return "✕ ausgefallen";
  if (ausgang === "teilweise") return "◐ teilweise";
  return ausgang;
}

export function wannText(tage: number): string {
  if (tage <= 0) return "heute";
  if (tage === 1) return "morgen";
  return `in ${tage} Tagen`;
}

function einheit(e: ServerEinheit): WidgetEinheit {
  return {
    titel: e.titel,
    zeile: [e.zeit, e.kennzahlen].filter(Boolean).join(" · "),
    symbol: symbolFuer(e),
    ausgang: ausgangText(e.ausgang),
    termin: e.termine[0] ?? null,
  };
}

function widgetTag(t: ServerTag): WidgetTag {
  return { kopf: tagKopf(t.datum, t.tag), einheiten: t.einheiten.map(einheit) };
}

/** Lokale Mitternacht eines ISO-Datums — das Widget wechselt den Tag nach der Uhr des iPhones. */
export function mitternacht(datum: string): Date {
  const [y, m, d] = datum.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function zwei(n: number): string {
  return String(n).padStart(2, "0");
}

/** "Stand 07:14", an einem anderen Tag "Stand 15.12. 22:40" — in der Ortszeit des iPhones. */
export function standText(erzeugtAm: string, jetzt: Date): string {
  const d = new Date(erzeugtAm);
  if (Number.isNaN(d.getTime())) return "";
  const uhr = `${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  const gleicherTag = d.getFullYear() === jetzt.getFullYear() && d.getMonth() === jetzt.getMonth() && d.getDate() === jetzt.getDate();
  return gleicherTag ? `Stand ${uhr}` : `Stand ${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}. ${uhr}`;
}

/**
 * Die Zeitleiste fuer das Widget: ein Eintrag je Tag ab heute, dann "nicht
 * aktuell". Der erste Eintrag beginnt JETZT (nicht um Mitternacht), damit
 * WidgetKit ihn sofort zeigt; Tage vor dem heutigen der App fallen weg.
 */
export function zeitleiste(a: WidgetAntwort, jetzt: Date): ZeitleistenEintrag[] {
  const heuteLokal = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
  // Ab dem Tag, der auf dem iPhone heute ist. Liegt der Server einen Tag
  // zurueck (Zeitzone, Antwort von kurz vor Mitternacht), faellt sein
  // "heute" weg; liegt er voraus, beginnt die Leiste eben mit seinem Tag.
  const ab = a.tage.findIndex((t) => t.datum >= heuteLokal);
  const tage = ab < 0 ? [] : a.tage.slice(ab);
  const stand = standText(a.erzeugtAm, jetzt);
  const eintraege: ZeitleistenEintrag[] = tage.map((t, i) => {
    const rennenTage = a.rennen ? tageZwischen(t.datum, a.rennen.datum) : null;
    const rennen: WidgetRennen | null =
      a.rennen && rennenTage !== null && rennenTage >= 0
        ? {
            name: a.rennen.name,
            wann: wannText(rennenTage),
            tageBis: rennenTage,
            datum: tagKopf(a.rennen.datum, wochentag(a.rennen.datum)),
            prio: a.rennen.prio,
          }
        : null;
    return {
      date: i === 0 ? jetzt : mitternacht(t.datum),
      props: {
        seite: 0,
        hinweis: null,
        heute: widgetTag(t),
        tage: tage.slice(i + 1, i + 1 + TAGE_VORAUS).map(widgetTag),
        rennen,
        stand,
      },
    };
  });
  const letzter = tage.length ? tage[tage.length - 1].datum : heuteLokal;
  const danach = mitternacht(letzter);
  danach.setDate(danach.getDate() + 1);
  eintraege.push({ date: eintraege.length ? danach : jetzt, props: { ...hinweisProps(HINWEIS_NICHT_AKTUELL), stand } });
  return eintraege;
}

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Wochentag-Kuerzel eines ISO-Datums — fuer den Wettkampf, der ausserhalb der Tage liegen kann. */
export function wochentag(datum: string): string {
  const [y, m, d] = datum.split("-").map(Number);
  return WOCHENTAG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
