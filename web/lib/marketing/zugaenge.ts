// Die Zugaenge der Marketing-Zentrale zu Google, Meta und GitHub —
// verschluesselt im Tresor (lib/vault.ts), nie im Klartext, nie im Prompt.
//
// ── WARUM NICHT IN connections ─────────────────────────────────────────────
//
// connections gehoert dem Athleten: eine Zeile je Konto und Anbieter, mit
// Sync-Spur und Trennen-Knopf auf /verbindungen. Die Werbekonten gehoeren
// der Firma, nicht einer Person — und eine Verwechslung (das Strava-Token
// eines Athleten als Marketing-Zugang) waere genau der Fehler, den eine
// eigene Zeile ausschliesst. Eine Zeile in engine_settings, Felder
// verschluesselt.
//
// ── WAS DAS MODELL SIEHT ───────────────────────────────────────────────────
//
// Nichts davon. Die Werkzeuge der Rollen rufen die Adapter auf, die Adapter
// holen den Zugang hier. Kein Token steht je in einem Prompt, einem
// Werkzeug-Ergebnis oder einem Protokoll (Improvado, AUFTRAG Abschnitt 3:
// der Schluessel lag erreichbar im Arbeitsbereich des Agenten).

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { decrypt, encrypt } from "../vault";

export const ZUGAENGE_SETTINGS_ID = "marketing-zugaenge";

export type Plattform = "google" | "meta" | "github";

type Gespeichert = Partial<Record<Plattform, { geheimEnc: string; verbundenAm: string; hinweis?: string }>>;

async function lese(): Promise<Gespeichert> {
  const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, ZUGAENGE_SETTINGS_ID)).limit(1);
  return (row?.settings as Gespeichert | undefined) ?? {};
}

async function schreibe(g: Gespeichert, von: string | null): Promise<void> {
  await db
    .insert(engineSettings)
    .values({ id: ZUGAENGE_SETTINGS_ID, settings: g as never, updatedBy: von, updatedAt: new Date() })
    .onConflictDoUpdate({ target: engineSettings.id, set: { settings: g as never, updatedBy: von, updatedAt: new Date() } });
}

/** Das Geheimnis einer Plattform im Klartext — NUR fuer die Adapter. null = nicht verbunden. */
export async function geheimnis(p: Plattform): Promise<string | null> {
  try {
    const g = (await lese())[p];
    return g ? decrypt(g.geheimEnc) : null;
  } catch (err) {
    console.error(`[Marketing] Zugang ${p} nicht lesbar:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export async function speichereGeheimnis(p: Plattform, klartext: string, von: string | null, hinweis?: string): Promise<void> {
  const g = await lese();
  g[p] = { geheimEnc: encrypt(klartext.trim()), verbundenAm: new Date().toISOString(), ...(hinweis ? { hinweis } : {}) };
  await schreibe(g, von);
}

export async function trenne(p: Plattform, von: string | null): Promise<void> {
  const g = await lese();
  delete g[p];
  await schreibe(g, von);
}

/** Was verbunden ist — ohne Geheimnisse, fuer die Seite und die Lage der Rollen. */
export async function verbindungen(): Promise<Record<Plattform, { verbunden: boolean; seit: string | null; hinweis: string | null }>> {
  const g = await lese().catch(() => ({}) as Gespeichert);
  const eins = (p: Plattform) => ({ verbunden: Boolean(g[p]), seit: g[p]?.verbundenAm ?? null, hinweis: g[p]?.hinweis ?? null });
  return { google: eins("google"), meta: eins("meta"), github: eins("github") };
}

/** Der Fehler, den ein Adapter wirft, wenn ein Zugang fehlt — die Ausfuehrung zeigt ihn dir als Klartext. */
export class NichtVerbunden extends Error {
  plattform: string;
  constructor(plattform: string) {
    super(`${plattform} ist nicht verbunden — verbinden unter /admin/marketing/einstellungen`);
    this.name = "NichtVerbunden";
    this.plattform = plattform;
  }
}
