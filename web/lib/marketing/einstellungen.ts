// Die Einstellungen der Marketing-Zentrale — eine Zeile in engine_settings.
//
// Was hier steht, stellst DU ein (/admin/marketing/einstellungen): Budget,
// Leitplanken, Autonomie je Rolle, welche Konten verbunden sind. Keine Rolle
// kann es aendern — die Werkzeuge der Rollen schreiben nie in diese Zeile.
//
// Die Vorgaben sind die Entscheidungen vom 09.10.2026 (AUFTRAG-MARKETING-
// AGENTUR.md, Abschnitt 12, plus deine Antworten): Startbudget 100 CHF ab
// Phase 4, Reinvestition 70 %, Rueckzahlung 90 Tage, alle Rollen auf
// Stufe 1 (Vorschlagen). Bezahlte Werbung ist AUS, bis du sie einschaltest.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { ROLLEN_IDS, type RolleId } from "./rollen";

export const MARKETING_SETTINGS_ID = "marketing";

/** 0 Beobachten · 1 Vorschlagen · 2 Pflegen · 3 Autonom im Rahmen. */
export type Stufe = 0 | 1 | 2 | 3;

export const STUFEN_TEXT: Record<Stufe, { name: string; text: string }> = {
  0: { name: "Beobachten", text: "nur Berichte, keine Vorschläge" },
  1: { name: "Vorschlagen", text: "alles nur mit deinem Ja" },
  2: { name: "Pflegen", text: "Kleines und Umkehrbares selbst, Neues mit deinem Ja" },
  3: { name: "Autonom im Rahmen", text: "auch Neues selbst — nie über Deckel, neue Kanäle, Angebote oder Nachrichten an Menschen" },
};

/**
 * Wer die Arbeit einer Rolle rechnet. "app": der Takt ruft das Modell ueber
 * OpenRouter (Kosten auf /admin/marketing). "abo": eine Claude-Code-Routine
 * unter dem Abo des Inhabers holt sich den Auftrag ueber
 * /api/marketing/arbeiter und reicht Vorschlaege ein (lib/marketing/arbeiter.ts)
 * — die App ruft Claude dabei NIE mit dem Abo auf.
 *
 * Marke & Recht kann seit dem 11.10.2026 ebenfalls eine Routine sein (Wunsch
 * des Inhabers: keine Rolle mehr ueber OpenRouter). Dann wartet jeder
 * Vorschlag, den der Code durchlaesst, im Status "pruefung", bis die Routine
 * stuendlich urteilt (lib/marketing/aktionenRepo.ts beurteileAusRoutine).
 * Wer schreibt, prueft weiterhin nicht — aber alle Routinen teilen EINEN
 * Schluessel, deshalb gibt ein Urteil ueber diesen Weg nie selbst frei.
 */
export type Motor = "app" | "abo";
export const MOTOR_TEXT: Record<Motor, string> = { app: "App (OpenRouter)", abo: "Claude Code (dein Abo)" };
/**
 * Rollen, die ueber das Abo laufen KOENNEN — genau die, fuer die der
 * Werkzeugkasten der Routinen ein Handwerk hat (marketing-arbeiter/rollen/).
 * Jede andere bliebe sonst still stehen: der Takt liesse sie aus, und keine
 * Routine kaeme (Pruefung vom 10.10.2026). Seit dem 11.10.2026 alle zehn;
 * tests/marketingArbeiterPaket.test.mjs scheitert, sobald einer Rolle hier
 * die Anleitung marketing-arbeiter/rollen/<id>.md fehlt.
 */
export const ABO_ROLLEN: readonly RolleId[] = ROLLEN_IDS;
/** Rollen, die nie ueber das Abo laufen — seit dem 11.10.2026 keine mehr; bleibt als Schalter, falls eine Rolle wieder zurueck muss. */
export const NUR_APP: readonly RolleId[] = ROLLEN_IDS.filter((r) => !ABO_ROLLEN.includes(r));

export type MarketingEinstellungen = {
  /** Der Gesamt-Aus-Schalter. false = keine Rolle laeuft, nichts wird ausgefuehrt. */
  aktiv: boolean;
  /**
   * Darf bezahlte Werbung Geld ausgeben? Aus, bis du es einschaltest — erst
   * wenn die Messung steht und die Probezeit sperrt (sonst kommt per
   * Definition nichts zurueck).
   */
  werbungFreigegeben: boolean;
  /** Startbudget pro Monat, bevor sich die Werbung selbst finanziert. */
  startbudgetChf: number;
  /** Anteil des Rohertrags aus geworbenen Abos, der wieder in Werbung darf. */
  reinvestQuote: number;
  /** Harte Obergrenze pro Monat — gilt, egal was die Rechnung erlaubt. */
  deckelMonatChf: number;
  /** In wie vielen Tagen eine Kohorte ihre Werbekosten zurueckzahlen muss. */
  rueckzahlTage: number;
  /** Was ein zahlender Kunde hoechstens kosten soll — die Notbremse rechnet damit. */
  zielCacChf: number;
  /** Hoechste Budgetaenderung pro Tag und Kampagne (0.2 = ±20 %). */
  tagesAenderungMax: number;
  /** Notbremse: Kosten je Einrichtung ueber Faktor × Ziel an 3 Tagen in Folge → Kampagne pausieren. */
  notbremseFaktor: number;
  /** Modellkosten des Teams pro Monat. Darueber laeuft keine Rolle mehr. */
  agentenBudgetUsd: number;
  /** Fuer Agentenkosten in Franken und den Rohertrag (Modellkosten je Athlet sind in Dollar). */
  usdChf: number;
  /** Fuer eigene Buchungen in Euro auf /admin/marketing/finanzen (lib/finanzen.ts). */
  eurChf: number;
  /** Modellkosten des Coachs je Athlet und Monat in Dollar (gemessen ~1.20 $, CLAUDE.md). */
  modellUsdJeAthletMonat: number;
  /** Stunden, bis ein unbeantworteter Vorschlag verfaellt — Schweigen heisst Nein. */
  freigabeStunden: number;
  autonomie: Record<RolleId, Stufe>;
  rollenAktiv: Record<RolleId, boolean>;
  motor: Record<RolleId, Motor>;
  /** Modell fuer die "starken" Rollen — null = Vorgabe aus lib/modelRouting.ts (routeMarketing). */
  modellStark: string | null;
  /** Kennungen der verbundenen Konten (keine Geheimnisse — die liegen verschluesselt in lib/marketing/zugaenge.ts). */
  konten: {
    googleAdsKunde?: string;
    googleAdsManager?: string;
    googleAdsConversionRegistrierung?: string;
    googleAdsConversionEinrichtung?: string;
    googleAdsConversionAbo?: string;
    metaWerbekonto?: string;
    metaPixel?: string;
    metaSeite?: string;
    instagramKonto?: string;
    searchConsoleSeite?: string;
    githubRepo?: string;
    githubZweig?: string;
  };
};

export const VORGABEN: MarketingEinstellungen = {
  aktiv: true,
  werbungFreigegeben: false,
  startbudgetChf: 100,
  reinvestQuote: 0.7,
  deckelMonatChf: 500,
  rueckzahlTage: 90,
  zielCacChf: 100,
  tagesAenderungMax: 0.2,
  notbremseFaktor: 3,
  agentenBudgetUsd: 30,
  usdChf: 0.85,
  eurChf: 0.94,
  modellUsdJeAthletMonat: 1.2,
  freigabeStunden: 48,
  autonomie: Object.fromEntries(ROLLEN_IDS.map((r) => [r, 1])) as Record<RolleId, Stufe>,
  rollenAktiv: Object.fromEntries(ROLLEN_IDS.map((r) => [r, true])) as Record<RolleId, boolean>,
  motor: Object.fromEntries(ROLLEN_IDS.map((r) => [r, "app"])) as Record<RolleId, Motor>,
  modellStark: null,
  konten: { githubZweig: "main", searchConsoleSeite: "sc-domain:sniixx.com" },
};

const zahl = (v: unknown, vorgabe: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : vorgabe;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : undefined);

/** Aus der gespeicherten Zeile — misstrauisch: jedes Feld begrenzt, fehlende auf die Vorgabe. */
export function saeubere(roh: unknown): MarketingEinstellungen {
  const r = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  const a = (r.autonomie && typeof r.autonomie === "object" ? r.autonomie : {}) as Record<string, unknown>;
  const ak = (r.rollenAktiv && typeof r.rollenAktiv === "object" ? r.rollenAktiv : {}) as Record<string, unknown>;
  const mo = (r.motor && typeof r.motor === "object" ? r.motor : {}) as Record<string, unknown>;
  const k = (r.konten && typeof r.konten === "object" ? r.konten : {}) as Record<string, unknown>;
  const konten: MarketingEinstellungen["konten"] = { ...VORGABEN.konten };
  for (const feld of Object.keys({
    googleAdsKunde: 1,
    googleAdsManager: 1,
    googleAdsConversionRegistrierung: 1,
    googleAdsConversionEinrichtung: 1,
    googleAdsConversionAbo: 1,
    metaWerbekonto: 1,
    metaPixel: 1,
    metaSeite: 1,
    instagramKonto: 1,
    searchConsoleSeite: 1,
    githubRepo: 1,
    githubZweig: 1,
  }) as (keyof MarketingEinstellungen["konten"])[]) {
    const w = text(k[feld]);
    if (w) konten[feld] = w;
  }
  return {
    aktiv: typeof r.aktiv === "boolean" ? r.aktiv : VORGABEN.aktiv,
    werbungFreigegeben: r.werbungFreigegeben === true,
    startbudgetChf: zahl(r.startbudgetChf, VORGABEN.startbudgetChf, 0, 100_000),
    reinvestQuote: zahl(r.reinvestQuote, VORGABEN.reinvestQuote, 0, 1),
    deckelMonatChf: zahl(r.deckelMonatChf, VORGABEN.deckelMonatChf, 0, 1_000_000),
    rueckzahlTage: zahl(r.rueckzahlTage, VORGABEN.rueckzahlTage, 7, 730),
    zielCacChf: zahl(r.zielCacChf, VORGABEN.zielCacChf, 1, 10_000),
    tagesAenderungMax: zahl(r.tagesAenderungMax, VORGABEN.tagesAenderungMax, 0.01, 1),
    notbremseFaktor: zahl(r.notbremseFaktor, VORGABEN.notbremseFaktor, 1, 20),
    agentenBudgetUsd: zahl(r.agentenBudgetUsd, VORGABEN.agentenBudgetUsd, 0, 1000),
    usdChf: zahl(r.usdChf, VORGABEN.usdChf, 0.3, 3),
    eurChf: zahl(r.eurChf, VORGABEN.eurChf, 0.3, 3),
    modellUsdJeAthletMonat: zahl(r.modellUsdJeAthletMonat, VORGABEN.modellUsdJeAthletMonat, 0, 100),
    freigabeStunden: zahl(r.freigabeStunden, VORGABEN.freigabeStunden, 1, 24 * 14),
    autonomie: Object.fromEntries(
      ROLLEN_IDS.map((id) => {
        const w = a[id];
        return [id, w === 0 || w === 1 || w === 2 || w === 3 ? w : VORGABEN.autonomie[id]];
      }),
    ) as Record<RolleId, Stufe>,
    rollenAktiv: Object.fromEntries(ROLLEN_IDS.map((id) => [id, typeof ak[id] === "boolean" ? ak[id] : true])) as Record<RolleId, boolean>,
    motor: Object.fromEntries(ROLLEN_IDS.map((id) => [id, mo[id] === "abo" && !NUR_APP.includes(id) ? "abo" : "app"])) as Record<RolleId, Motor>,
    modellStark: text(r.modellStark) ?? null,
    konten,
  };
}

export async function ladeEinstellungen(): Promise<MarketingEinstellungen> {
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, MARKETING_SETTINGS_ID)).limit(1);
    return saeubere(row?.settings);
  } catch (err) {
    // Ohne lesbare Einstellungen laeuft NICHTS: lieber ein stiller Tag als
    // ein Lauf mit Vorgaben, die du vielleicht bewusst geaendert hattest.
    console.error("[Marketing] Einstellungen nicht lesbar:", err);
    return { ...VORGABEN, aktiv: false };
  }
}

export async function speichereEinstellungen(neu: MarketingEinstellungen, von: string | null): Promise<MarketingEinstellungen> {
  const sauber = saeubere(neu);
  await db
    .insert(engineSettings)
    .values({ id: MARKETING_SETTINGS_ID, settings: sauber as never, updatedBy: von, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: sauber as never, updatedBy: von, updatedAt: new Date() } });
  return sauber;
}

/** Modellkosten des Coachs je bezahltem Monat in Rappen — fuer den Rohertrag. */
export function modellRappenJeMonat(e: Pick<MarketingEinstellungen, "modellUsdJeAthletMonat" | "usdChf">): number {
  return Math.round(e.modellUsdJeAthletMonat * e.usdChf * 100);
}
