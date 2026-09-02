/**
 * Eigene Zeitangaben des Athleten: Regeln, Einzeltage, Ausnahmen — und die
 * Aufloesung auf einen konkreten Kalendertag.
 *
 * Was hier steht, ist REIN: keine Datenbank, kein Netz, keine Zeitzone. Die
 * Zeilen kommen aus db/schema.ts (tagesbloecke), die Aufloesung liefert fuer
 * ein Datum die Bloecke, die an diesem Tag gelten. Genau diese Liste sehen
 * die Tagesachse, der Coach-Kontext und die Planung — EINE Aufloesung, nicht
 * drei (das Projektprinzip aus lib/plan.ts, hier fuer die eigene Zeit).
 *
 * DREI ZEILENARTEN (siehe Schema):
 *   einmalig   date gesetzt, keine Regel
 *   Regel      weekdays gesetzt (ISO 1 = Mo … 7 = So), kein Datum
 *   Ausnahme   date UND regelId gesetzt — entfaellt oder mit anderen Zeiten
 *
 * KEIN Import aus lib/time.ts: das Modul soll auch dort laufen, wo keine
 * Zeitzone bekannt ist (Tests, reine Rechnung). Datums-Arithmetik ueber
 * Date.UTC auf dem Datums-Label, wie bei lastDaysZurich — die Zeitumstellung
 * kann so keinen Tag verschieben.
 */

/** Kuerzel in ISO-Reihenfolge: Index 0 = Montag = ISO-Wochentag 1. */
export const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;

const WOCHENTAG_NAMEN: Record<string, number> = {
  mo: 1, montag: 1, monday: 1,
  di: 2, dienstag: 2, tuesday: 2,
  mi: 3, mittwoch: 3, wednesday: 3,
  do: 4, donnerstag: 4, thursday: 4,
  fr: 5, freitag: 5, friday: 5,
  sa: 6, samstag: 6, saturday: 6,
  so: 7, sonntag: 7, sunday: 7,
};

/** ISO-Wochentag (1 = Montag … 7 = Sonntag) eines Datums "YYYY-MM-DD". */
export function wochentagIso(datum: string): number {
  const d = new Date(`${datum}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function verschiebe(iso: string, tage: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, t + tage)).toISOString().slice(0, 10);
}

/**
 * Wochentage aus einer Eingabe des Modells oder eines Formulars.
 *
 * Tolerant, aber ohne Raten: "werktags", "Mo", "montag", 1..7 gehen, alles
 * Unbekannte ergibt null — ein Werkzeug soll dann ablehnen, nicht eine Regel
 * fuer "irgendwelche" Tage anlegen. Die Zahl 0 ist NICHT Sonntag: die
 * JavaScript-Zaehlung (0 = So) waere hier genau die Verwechslung, die eine
 * Regel um einen Tag verschiebt.
 */
export function parseWochentage(eingabe: unknown): number[] | null {
  const liste = Array.isArray(eingabe) ? eingabe : typeof eingabe === "string" ? eingabe.split(/[,\s]+/) : null;
  if (!liste) return null;
  const tage = new Set<number>();
  for (const roh of liste) {
    if (typeof roh === "number") {
      if (!Number.isInteger(roh) || roh < 1 || roh > 7) return null;
      tage.add(roh);
      continue;
    }
    if (typeof roh !== "string") return null;
    const w = roh.trim().toLowerCase().replace(/\.$/, "");
    if (!w) continue;
    if (w === "werktags" || w === "werktag" || w === "wochentags" || w === "weekdays") {
      for (const t of [1, 2, 3, 4, 5]) tage.add(t);
      continue;
    }
    if (w === "wochenende" || w === "weekend") {
      tage.add(6);
      tage.add(7);
      continue;
    }
    if (w === "taeglich" || w === "täglich" || w === "jeden tag" || w === "daily") {
      for (const t of [1, 2, 3, 4, 5, 6, 7]) tage.add(t);
      continue;
    }
    if (/^[1-7]$/.test(w)) {
      tage.add(Number(w));
      continue;
    }
    const n = WOCHENTAG_NAMEN[w];
    if (!n) return null;
    tage.add(n);
  }
  if (tage.size === 0) return null;
  return [...tage].sort((a, b) => a - b);
}

/** "HH:MM", 00:00 bis 24:00 — 24:00 nur als Ende ("bis Mitternacht"). */
export function istUhrzeit(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return (h >= 0 && h <= 23 && min <= 59) || (h === 24 && min === 0);
}

/** "HH:MM" in Dezimalstunden. */
export function stundeAusUhr(v: string): number {
  const [h, m] = v.trim().split(":").map(Number);
  return h + m / 60;
}

/** "8:5" -> "08:05", damit Sortierung und Vergleich ueber Text funktionieren. */
export function normalisiereUhrzeit(v: string): string {
  const [h, m] = v.trim().split(":").map(Number);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export type TagesblockZeile = {
  id: string;
  date: string | null;
  weekdays: number[] | null;
  regelId: string | null;
  entfaellt: boolean;
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
  title: string;
  note?: string | null;
};

export type TagesblockAufgeloest = {
  /** Die Zeile, die diesen Block traegt: die Ausnahme, sonst die Regel bzw. der Einzeltag. */
  id: string;
  /** Bei wiederkehrenden Bloecken die Regel — fuer "heute entfaellt das". */
  regelId: string | null;
  datum: string;
  title: string;
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
  wiederkehrend: boolean;
  /** Dieser Tag weicht von der Regel ab (andere Zeiten). */
  ausnahme: boolean;
  note: string | null;
};

/**
 * Was an EINEM Tag gilt.
 *
 * Regel + Ausnahme: gibt es fuer die Regel an diesem Tag eine Ausnahme,
 * entscheidet die Ausnahme — entfaellt sie, ist der Block weg; sonst ersetzt
 * sie Zeiten und Titel (fehlende Felder erbt sie von der Regel).
 */
export function loeseTagesbloecke(zeilen: TagesblockZeile[], datum: string): TagesblockAufgeloest[] {
  const wd = wochentagIso(datum);
  const ausnahmen = new Map<string, TagesblockZeile>();
  for (const z of zeilen) if (z.regelId && z.date === datum) ausnahmen.set(z.regelId, z);

  const heraus: TagesblockAufgeloest[] = [];
  for (const z of zeilen) {
    if (z.regelId) continue; // Ausnahmen werden ueber ihre Regel aufgeloest
    if (z.date) {
      if (z.date !== datum) continue;
      heraus.push({
        id: z.id,
        regelId: null,
        datum,
        title: z.title,
        startTime: z.allDay ? null : z.startTime,
        endTime: z.allDay ? null : z.endTime,
        allDay: z.allDay,
        wiederkehrend: false,
        ausnahme: false,
        note: z.note ?? null,
      });
      continue;
    }
    if (!z.weekdays || !z.weekdays.includes(wd)) continue;
    const a = ausnahmen.get(z.id);
    if (a?.entfaellt) continue;
    const allDay = a ? a.allDay : z.allDay;
    heraus.push({
      id: a?.id ?? z.id,
      regelId: z.id,
      datum,
      title: a?.title || z.title,
      startTime: allDay ? null : (a?.startTime ?? z.startTime),
      endTime: allDay ? null : (a?.endTime ?? z.endTime),
      allDay,
      wiederkehrend: true,
      ausnahme: !!a,
      note: a?.note ?? z.note ?? null,
    });
  }
  return heraus.sort(sortiereBloecke);
}

function sortiereBloecke(a: TagesblockAufgeloest, b: TagesblockAufgeloest): number {
  if (a.datum !== b.datum) return a.datum < b.datum ? -1 : 1;
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  return (a.startTime ?? "").localeCompare(b.startTime ?? "");
}

/** Alle Bloecke in einem Zeitraum (beide Grenzen inklusive), nach Tag und Zeit. */
export function loeseZeitraum(zeilen: TagesblockZeile[], vonIso: string, bisIso: string): TagesblockAufgeloest[] {
  const heraus: TagesblockAufgeloest[] = [];
  // Deckel gegen einen versehentlich riesigen Zeitraum — 60 Tage reichen fuer
  // jede Planung, und darueber waere die Liste fuer niemanden lesbar.
  for (let d = vonIso, i = 0; d <= bisIso && i < 60; d = verschiebe(d, 1), i++) {
    heraus.push(...loeseTagesbloecke(zeilen, d));
  }
  return heraus;
}

/** "jeden Werktag", "am Wochenende", "täglich", "jeden Mo, Mi". */
export function wochentageText(weekdays: number[]): string {
  const s = [...new Set(weekdays)].sort((a, b) => a - b);
  const gleich = (soll: number[]) => s.length === soll.length && s.every((t, i) => t === soll[i]);
  if (gleich([1, 2, 3, 4, 5, 6, 7])) return "täglich";
  if (gleich([1, 2, 3, 4, 5])) return "jeden Werktag";
  if (gleich([6, 7])) return "am Wochenende";
  return `jeden ${s.map((t) => WOCHENTAGE[t - 1]).join(", ")}`;
}

function tagLabel(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${WOCHENTAGE[wochentagIso(iso) - 1]} ${t}.${m}.`;
}

function zeitSpanne(b: { startTime: string | null; endTime: string | null; allDay: boolean }): string {
  if (b.allDay) return "ganztägig";
  return `${b.startTime ?? "?"}-${b.endTime ?? "?"}`;
}

/**
 * Der Block fuer den Coach-Kontext.
 *
 * ANDERS ALS DER KALENDER: das hier hat der Athlet SELBST gesagt, ueber den
 * Coach. Es traegt deshalb Titel — und die Regeln stehen mit id, damit der
 * Coach sie im selben Zug aendern oder loeschen kann ("heute arbeite ich nur
 * bis 15"), ohne erst eine Liste zu holen.
 *
 * Gehoert in den FLUECHTIGEN Kontext-Teil (jetztBlock), wie der Kalender: der
 * Athlet aendert ihn im Gespraech, und ein gecachter Prefix wuerde bei jeder
 * Aenderung neu geschrieben.
 */
export function renderTagesbloecke(
  bloecke: TagesblockAufgeloest[],
  regeln: TagesblockZeile[],
  opts: { heute: string; tage: number },
): string {
  const bis = verschiebe(opts.heute, opts.tage);
  const imFenster = bloecke.filter((b) => b.datum >= opts.heute && b.datum <= bis);
  const regelZeilen = regeln.filter((r) => !r.date && r.weekdays && r.weekdays.length > 0 && !r.regelId);
  if (imFenster.length === 0 && regelZeilen.length === 0) return "";

  const zeilen: string[] = [];
  const proTag = new Map<string, string[]>();
  for (const b of imFenster) {
    const l = proTag.get(b.datum) ?? [];
    l.push(`${zeitSpanne(b)} ${b.title}${b.wiederkehrend ? (b.ausnahme ? " (Ausnahme von der Regel)" : " (Regel)") : ""}`);
    proTag.set(b.datum, l);
  }
  for (const [tag, l] of [...proTag.entries()].sort()) zeilen.push(`${tagLabel(tag)}: ${l.join(", ")}`);
  if (regelZeilen.length > 0) {
    zeilen.push(
      `Regeln: ${regelZeilen
        .map((r) => `${r.title} ${wochentageText(r.weekdays ?? [])} ${zeitSpanne(r)} [id ${r.id}]`)
        .join("; ")}`,
    );
  }
  return `## Eigene Zeitangaben (vom Athleten, ueber manage_day_blocks eingetragen — gelten als belegt)\n${zeilen.join("\n")}`;
}
