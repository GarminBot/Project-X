// Was die Einrichtung fuer die Pflichtfelder (lib/aufnahme.ts) fragt und wie eine Antwort gespeichert
// wird. Rein und ohne schwere Importe: Seite, Browser und Server-Aktion teilen sich diese Datei.
//
// Nichts steht hier doppelt: Tageszeit und Uebungen werden feste Regeln im Skelett (lib/festeRegeln.ts),
// Geraete stehen in den Leistungsschwellen, Laenge, Essen und Trinkmengen in ihren Spalten.

import type { RegelFenster, SkelettRegel, Wochentag } from "@/db/schema";
import { TAG_NAMEN, type RasterTag } from "./einrichten";
import { STARTWERTE } from "./startwerte";

// ── DIE TAGESZEIT ───────────────────────────────────────────────────────────

export const TAGESZEITEN = ["morgens", "mittags", "abends"] as const;
export type Tageszeit = (typeof TAGESZEITEN)[number] | "egal";
/** Eine Wahl fuer alle Tage, dazu nur die Tage, die abweichen: sonst waeren es 21 Felder. */
export type ZeitWahl = { meist: Tageszeit; anders: Partial<Record<Wochentag, Tageszeit>> };

export const ZEIT_REGEL = "fenster-training";
const TAGE: readonly Wochentag[] = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const istZeit = (v: unknown): v is Tageszeit => v === "egal" || TAGESZEITEN.includes(v as never);

const fenster = (z: Tageszeit): Pick<RegelFenster, "abUhr" | "bisUhr"> => {
  if (z === "egal") return {};
  const { ab, bis } = STARTWERTE.aufnahme.zeiten[z];
  return { ...(ab ? { abUhr: ab } : {}), ...(bis ? { bisUhr: bis } : {}) };
};

/** Aus roher Eingabe des Browsers die Wahl, sonst null. */
export function leseZeitWahl(roh: unknown): ZeitWahl | null {
  if (!roh || typeof roh !== "object") return null;
  const { meist, anders } = roh as { meist?: unknown; anders?: unknown };
  if (!istZeit(meist)) return null;
  const out: ZeitWahl["anders"] = {};
  for (const tag of TAGE) {
    const z = (anders as Record<string, unknown> | undefined)?.[tag];
    if (istZeit(z) && z !== meist) out[tag] = z;
  }
  return { meist, anders: out };
}

/**
 * Die feste Regel zur Wahl, oder null, wenn ihm jede Zeit recht ist. Alle sieben Tage stehen darin: ein
 * Tag, der in einem Fenster fehlt, ist gesperrt. Ruhetage und feste Termine haben keine Uhrzeit.
 */
export function zeitRegel(wahl: ZeitWahl, raster: readonly RasterTag[]): { art: "fenster"; einheit: "training"; wann: RegelFenster[] } | null {
  const je = new Map<Tageszeit, Wochentag[]>();
  for (const tag of TAGE) {
    const frei = (raster.find((r) => r.tag === tag)?.art ?? "frei") === "frei";
    const z = frei ? (wahl.anders[tag] ?? wahl.meist) : "egal";
    je.set(z, [...(je.get(z) ?? []), tag]);
  }
  if (je.size === 1 && je.has("egal")) return null;
  return { art: "fenster", einheit: "training", wann: [...je].map(([z, tage]) => ({ ...(tage.length < 7 ? { tage } : {}), ...fenster(z) })) };
}

/** Die Wahl aus der gespeicherten Regel, fuers Zurueckkommen. */
export function zeitWahlAus(regeln: readonly SkelettRegel[] | null | undefined, raster: readonly RasterTag[]): ZeitWahl {
  const r = (regeln ?? []).find((x) => x.id === ZEIT_REGEL);
  if (r?.art !== "fenster") return { meist: "egal", anders: {} };
  const zeitVon = (tag: Wochentag): Tageszeit => {
    const w = r.wann.find((x) => x.tage == null || x.tage.includes(tag));
    return TAGESZEITEN.find((z) => w != null && fenster(z).abUhr === w.abUhr && fenster(z).bisUhr === w.bisUhr) ?? "egal";
  };
  const frei = TAGE.filter((tag) => (raster.find((x) => x.tag === tag)?.art ?? "frei") === "frei");
  const zahl = (z: Tageszeit) => frei.filter((t) => zeitVon(t) === z).length;
  const meist = [...TAGESZEITEN, "egal" as const].reduce<Tageszeit>((a, b) => (zahl(b) > zahl(a) ? b : a), "egal");
  return { meist, anders: Object.fromEntries(frei.filter((t) => zeitVon(t) !== meist).map((t) => [t, zeitVon(t)])) };
}

/** «meist abends, Samstag morgens» fuer die Zusammenfassung; "" wenn ihm alles recht ist. */
export const zeitWahlText = (w: ZeitWahl): string =>
  [...(w.meist === "egal" ? [] : [`meist ${w.meist}`]), ...TAGE.flatMap((t) => (w.anders[t] ? [`${TAG_NAMEN[t]} ${w.anders[t] === "egal" ? "jederzeit" : w.anders[t]}`] : []))].join(", ");

// ── UEBUNGEN, DIE ER NICHT MACHT ────────────────────────────────────────────

const UEBUNG_REGEL = /^ohne-.*-in-kraft$/;
export const UEBUNGEN_MAX = 8;

/** «Kniebeugen, Ausfallschritte» als Liste. */
export const uebungenAusText = (text: unknown): string[] =>
  typeof text !== "string"
    ? []
    : [...new Set(text.split(/[,;\n]| und /).map((u) => u.trim().toLowerCase()).filter((u) => u.length >= 4 && u.length <= 40))].slice(0, UEBUNGEN_MAX);

export const uebungsRegeln = (uebungen: readonly string[]) => uebungen.map((u) => ({ art: "ohne" as const, begriffe: [u], in: "kraft" as const }));

const istUebungsRegel = (r: SkelettRegel): r is SkelettRegel & { art: "ohne" } => r.art === "ohne" && r.von !== "trainer" && UEBUNG_REGEL.test(r.id);
export const uebungenAus = (regeln: readonly SkelettRegel[] | null | undefined): string[] => (regeln ?? []).filter(istUebungsRegel).map((r) => r.begriffe[0]);
/** Welche gespeicherten Uebungen er wieder gestrichen hat. */
export const uebungenWeg = (regeln: readonly SkelettRegel[] | null | undefined, neu: readonly string[]): string[] =>
  (regeln ?? []).filter((r) => istUebungsRegel(r) && !neu.includes(r.begriffe[0])).map((r) => r.id);

// ── WAS DAS GERAET ZEIGT ────────────────────────────────────────────────────

export type FormularGroesse = "watt" | "tempo" | "puls_brustgurt" | "puls_handgelenk" | "nichts";

export const GROESSEN: Record<"rad" | "lauf", { id: FormularGroesse; name: string }[]> = {
  rad: [
    { id: "watt", name: "Watt" },
    { id: "puls_brustgurt", name: "Puls mit Brustgurt" },
    { id: "puls_handgelenk", name: "Puls an der Uhr" },
    { id: "nichts", name: "Nichts davon" },
  ],
  lauf: [
    { id: "tempo", name: "Tempo" },
    { id: "puls_brustgurt", name: "Puls mit Brustgurt" },
    { id: "puls_handgelenk", name: "Puls an der Uhr" },
    { id: "nichts", name: "Nichts davon" },
  ],
};

/** Ein Tipp auf eine Pille: «nichts» schliesst alles andere aus und umgekehrt. */
export function umgeschaltet(werte: readonly string[], id: string): string[] {
  if (werte.includes(id)) return werte.filter((w) => w !== id);
  return id === "nichts" ? ["nichts"] : [...werte.filter((w) => w !== "nichts"), id];
}

export const leseGroessen = (sport: "rad" | "lauf", roh: unknown): FormularGroesse[] => {
  const erlaubt = GROESSEN[sport].map((g) => g.id).filter((id) => Array.isArray(roh) && roh.includes(id));
  return erlaubt.includes("nichts") && erlaubt.length > 1 ? [] : erlaubt;
};

/** «4,5» Stunden als Minuten; leer oder unlesbar ist keine Angabe. */
export function minutenAusStunden(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const h = Number(t);
  return Number.isFinite(h) && h >= 0 && h <= 40 ? Math.round(h * 60) : null;
}
