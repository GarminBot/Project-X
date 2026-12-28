// Die Einstellungen von /admin/einstellungen — eine Zeile in engine_settings.
//
// Die Umrechnungskurse fuer /admin/finanzen und die Kennungen der verbundenen
// Konten (Werbekosten, Rueckmeldungen, Instagram-Markierungen, der Commit auf
// die Website).
//
// Bis zum 28.12.2026 stand in derselben Zeile auch alles, was das Marketing-
// Team durfte (Budget, Autonomie, Motor, Modell). Das Team laeuft seither
// ausserhalb der App. Seine Felder liest hier niemand mehr — Speichern laesst
// sie aber stehen: die Zeile gehoert nicht nur dieser Seite, und wer das Team
// anderswo aufbaut, findet seine Werte noch.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";

export const MARKETING_SETTINGS_ID = "marketing";

export type MarketingEinstellungen = {
  /** Fuer Modellkosten und eigene Buchungen in Dollar (lib/finanzen.ts). */
  usdChf: number;
  /** Fuer eigene Buchungen in Euro (lib/finanzen.ts). */
  eurChf: number;
  /** Kennungen der verbundenen Konten (keine Geheimnisse — die liegen verschluesselt in lib/marketing/zugaenge.ts). */
  konten: {
    googleAdsKunde?: string;
    googleAdsManager?: string;
    googleAdsConversionRegistrierung?: string;
    googleAdsConversionEinrichtung?: string;
    googleAdsConversionAbo?: string;
    metaWerbekonto?: string;
    metaPixel?: string;
    instagramKonto?: string;
    githubRepo?: string;
    githubZweig?: string;
  };
};

export const KONTEN_FELDER = [
  "googleAdsKunde",
  "googleAdsManager",
  "googleAdsConversionRegistrierung",
  "googleAdsConversionEinrichtung",
  "googleAdsConversionAbo",
  "metaWerbekonto",
  "metaPixel",
  "instagramKonto",
  "githubRepo",
  "githubZweig",
] as const satisfies readonly (keyof MarketingEinstellungen["konten"])[];

export const VORGABEN: MarketingEinstellungen = {
  usdChf: 0.85,
  eurChf: 0.94,
  konten: { githubZweig: "main" },
};

const zahl = (v: unknown, vorgabe: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : vorgabe;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : undefined);
const objekt = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

/** Aus der gespeicherten Zeile — misstrauisch: jedes Feld begrenzt, fehlende auf die Vorgabe. */
export function saeubere(roh: unknown): MarketingEinstellungen {
  const r = objekt(roh);
  const k = objekt(r.konten);
  const konten: MarketingEinstellungen["konten"] = { ...VORGABEN.konten };
  for (const feld of KONTEN_FELDER) {
    const w = text(k[feld]);
    if (w) konten[feld] = w;
  }
  return {
    usdChf: zahl(r.usdChf, VORGABEN.usdChf, 0.3, 3),
    eurChf: zahl(r.eurChf, VORGABEN.eurChf, 0.3, 3),
    konten,
  };
}

/**
 * Was gespeichert wird: die geprueften Werte ueber der Zeile, wie sie war.
 * Felder, die diese Datei nicht kennt, bleiben; ein geleertes Konto-Feld ist weg.
 */
export function zusammengefuehrt(alt: unknown, neu: MarketingEinstellungen): Record<string, unknown> {
  const zeile = objekt(alt);
  const konten = { ...objekt(zeile.konten) };
  for (const feld of KONTEN_FELDER) delete konten[feld];
  return { ...zeile, usdChf: neu.usdChf, eurChf: neu.eurChf, konten: { ...konten, ...neu.konten } };
}

async function leseZeile(): Promise<unknown> {
  const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, MARKETING_SETTINGS_ID)).limit(1);
  return row?.settings;
}

export async function ladeEinstellungen(): Promise<MarketingEinstellungen> {
  try {
    return saeubere(await leseZeile());
  } catch (err) {
    console.error("[Einstellungen] nicht lesbar — es gelten die Vorgaben:", err);
    return { ...VORGABEN };
  }
}

/** Wirft, wenn die alte Zeile nicht lesbar ist: sonst ueberschriebe ein kurzer Datenbankfehler, was darin steht. */
export async function speichereEinstellungen(neu: MarketingEinstellungen, von: string | null): Promise<MarketingEinstellungen> {
  const sauber = saeubere(neu);
  const zeile = zusammengefuehrt(await leseZeile(), sauber);
  await db
    .insert(engineSettings)
    .values({ id: MARKETING_SETTINGS_ID, settings: zeile as never, updatedBy: von, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: zeile as never, updatedBy: von, updatedAt: new Date() } });
  return sauber;
}
