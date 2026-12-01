// Die Gesamtgrenze der Modellkosten im Monat — umstellbar auf /admin/technik,
// ohne Deploy (Chlauslauf-Audit, 01.12.2026).
//
// Erreichen alle Konten zusammen die Grenze, ruht der Coach fuer ALLE bis zum
// Monatswechsel (lib/budget.ts). Bis dahin liess sie sich nur ueber die
// Umgebungsvariable COACH_GESAMT_BUDGET_USD und ein neues Deployment aendern
// — an einem Anlass mit vielen neuen Konten zu langsam.
//
// Der Wert steht in engine_settings (Zeile "gesamtgrenze", Feld `usd`). Ohne
// Zeile gilt wie bisher die Umgebung, sonst 100 $. Gelesen wird nur ueber
// `leseGesamtgrenze`; jeder Modellweg kommt ueber gesamtbudgetUeberschritten
// (lib/budget.ts) daran vorbei.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";

export const GESAMTGRENZE_SETTINGS_ID = "gesamtgrenze";
/** Unter 50 $ stoppte schon der normale Betrieb weniger Konten, ueber 2000 $ ist es keine Grenze mehr. */
export const GESAMTGRENZE_MIN_USD = 50;
export const GESAMTGRENZE_MAX_USD = 2000;
export const GESAMTGRENZE_VORGABE_USD = 100;

export type GesamtgrenzeQuelle = "einstellung" | "umgebung" | "vorgabe";
export type Gesamtgrenze = {
  usd: number;
  quelle: GesamtgrenzeQuelle;
  /** Die Einstellung war nicht lesbar — `usd` ist dann der Rueckfall, kein gelesener Wert. */
  lesefehler?: boolean;
};

/** Rein: was gilt, aus dem gespeicherten Wert und der Umgebung. */
export function wirksameGesamtgrenze(gespeichert: unknown, umgebung: string | undefined): Gesamtgrenze {
  const g = typeof gespeichert === "number" ? gespeichert : Number.NaN;
  if (Number.isFinite(g) && g >= GESAMTGRENZE_MIN_USD && g <= GESAMTGRENZE_MAX_USD) return { usd: g, quelle: "einstellung" };
  const u = Number(umgebung);
  if (umgebung && umgebung.trim() !== "" && Number.isFinite(u)) return { usd: u, quelle: "umgebung" };
  return { usd: GESAMTGRENZE_VORGABE_USD, quelle: "vorgabe" };
}

/**
 * Die festen Fehlertexte der Karte auf /admin/technik. In die Adresse geht nur
 * die Kennung: ein Text aus der Adresse liesse sich per Link faelschen.
 */
export const GESAMTGRENZE_FEHLER = {
  spanne: `Die Gesamtgrenze muss zwischen ${GESAMTGRENZE_MIN_USD} und ${GESAMTGRENZE_MAX_USD} $ liegen.`,
} as const;
export type GesamtgrenzeFehler = keyof typeof GESAMTGRENZE_FEHLER;

/** Der Text zu einer Kennung aus der Adresse — eine unbekannte zeigt nichts. */
export function gesamtgrenzeFehlerText(kennung: string | null | undefined): string | null {
  return kennung && Object.hasOwn(GESAMTGRENZE_FEHLER, kennung) ? GESAMTGRENZE_FEHLER[kennung as GesamtgrenzeFehler] : null;
}

/** Rein: eine Eingabe von /admin/technik pruefen. Leer heisst: zurueck zur Umgebung. */
export function pruefeGesamtgrenze(roh: string): { ok: true; usd: number | null } | { ok: false; text: string; kennung: GesamtgrenzeFehler } {
  const t = roh.trim().replace(/[’']/g, "").replace(",", ".");
  if (t === "") return { ok: true, usd: null };
  const usd = Number(t);
  if (!Number.isFinite(usd) || usd < GESAMTGRENZE_MIN_USD || usd > GESAMTGRENZE_MAX_USD) {
    return { ok: false, kennung: "spanne", text: `${GESAMTGRENZE_FEHLER.spanne} (eingegeben: ${roh.trim()})` };
  }
  return { ok: true, usd: Math.round(usd) };
}

export function gesamtgrenzeQuelleText(q: GesamtgrenzeQuelle): string {
  return q === "einstellung" ? "hier eingestellt" : q === "umgebung" ? "aus COACH_GESAMT_BUDGET_USD (Vercel)" : "Vorgabe im Code";
}

/**
 * Was gerade gilt. Scheitert die Abfrage, gilt die Umgebung — eine
 * unlesbare Einstellung darf den Coach weder abschalten noch entgrenzen.
 */
export async function leseGesamtgrenze(): Promise<Gesamtgrenze> {
  let gespeichert: unknown = null;
  let lesefehler = false;
  try {
    const [z] = await db
      .select({ settings: engineSettings.settings })
      .from(engineSettings)
      .where(eq(engineSettings.id, GESAMTGRENZE_SETTINGS_ID))
      .limit(1);
    gespeichert = (z?.settings as { usd?: unknown } | undefined)?.usd ?? null;
  } catch (err) {
    console.error("leseGesamtgrenze fehlgeschlagen:", err);
    lesefehler = true;
  }
  const g = wirksameGesamtgrenze(gespeichert, process.env.COACH_GESAMT_BUDGET_USD);
  return lesefehler ? { ...g, lesefehler: true } : g;
}

/** null loescht die Einstellung: dann gilt wieder die Umgebung. */
export async function setzeGesamtgrenze(usd: number | null, updatedBy: string, jetzt = new Date()): Promise<void> {
  if (usd == null) {
    await db.delete(engineSettings).where(eq(engineSettings.id, GESAMTGRENZE_SETTINGS_ID));
    return;
  }
  const settings = { usd } as unknown as typeof engineSettings.$inferInsert.settings;
  await db
    .insert(engineSettings)
    .values({ id: GESAMTGRENZE_SETTINGS_ID, settings, updatedAt: jetzt, updatedBy })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings, updatedAt: jetzt, updatedBy } });
}
