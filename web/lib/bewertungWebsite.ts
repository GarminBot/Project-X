// Die Bewertungen auf sniixx.com: site/content/bewertungen.json, geschrieben
// ueber die GitHub-Verbindung der Marketing-Zentrale (wie die Wissensartikel).
// Die Website ist ein statischer Export — eine neue Datei ist ein Commit, und
// Vercel baut sniixx.com danach neu.
//
// Was in der Datei steht, entscheidet websiteStand (lib/bewertung.ts): der
// Schnitt ueber ALLE Bewertungen, einzeln nur, was der Athlet erlaubt und der
// Inhaber freigegeben hat. Keine Konto-Kennung, kein Nachname.
//
// Geschrieben wird nur, wenn sich der Inhalt geaendert hat (Pruefsumme in
// engine_settings „bewertungen-website“) — sonst gaebe jeder Takt einen
// Commit und einen Website-Bau. Zwei gleichzeitige Aufrufe (Freigabe-Knopf
// und Takt) beanspruchen die Zeile per bedingtem UPDATE; der zweite wartet
// auf den naechsten Takt.

import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { engineSettings } from "@/db/schema";
import { websiteStand, type WebsiteBewertungen } from "./bewertung";
import { bewertungenFuerWebsite } from "./bewertungRepo";

export const WEBSITE_SETTINGS_ID = "bewertungen-website";
/** Laenger als ein Schreibversuch je dauern darf — danach gilt eine Beanspruchung als verwaist. */
const BEANSPRUCHT_MS = 5 * 60_000;

type Stand = { hash?: string; commit?: string; am?: string; anzahl?: number; schnitt?: number | null; laeuftSeit?: string | null };

/** Die Datei, wie sie ins Repo geht — stabil formatiert, damit gleicher Inhalt dieselbe Pruefsumme gibt. */
export function websiteDatei(stand: WebsiteBewertungen): string {
  return `${JSON.stringify(stand, null, 2)}\n`;
}

async function leseStand(): Promise<Stand> {
  const [r] = await db.select({ s: engineSettings.settings }).from(engineSettings).where(eq(engineSettings.id, WEBSITE_SETTINGS_ID)).limit(1);
  return (r?.s as Stand | undefined) ?? {};
}

/** Beansprucht das Schreiben — null, wenn gerade ein anderer Aufruf schreibt. */
async function beanspruche(jetzt: Date): Promise<boolean> {
  await db
    .insert(engineSettings)
    // `as never` wie bei den anderen Zeilen: die Spalte ist auf EngineSettings typisiert, haelt aber mehrere Zeilen.
    .values({ id: WEBSITE_SETTINGS_ID, settings: {} as never, updatedAt: jetzt })
    .onConflictDoNothing();
  const grenze = new Date(jetzt.getTime() - BEANSPRUCHT_MS).toISOString();
  const r = await db
    .update(engineSettings)
    .set({ settings: sql`${engineSettings.settings} || jsonb_build_object('laeuftSeit', ${jetzt.toISOString()}::text)`, updatedAt: jetzt })
    .where(
      and(
        eq(engineSettings.id, WEBSITE_SETTINGS_ID),
        sql`(${engineSettings.settings}->>'laeuftSeit' is null or (${engineSettings.settings}->>'laeuftSeit')::timestamptz < ${grenze}::timestamptz)`,
      ),
    )
    .returning({ id: engineSettings.id });
  return r.length > 0;
}

async function schreibeStand(s: Stand, jetzt: Date): Promise<void> {
  await db
    .update(engineSettings)
    .set({ settings: { ...s, laeuftSeit: null } as never, updatedAt: jetzt })
    .where(eq(engineSettings.id, WEBSITE_SETTINGS_ID));
}

export type Schreiber = (inhalt: string, nachricht: string) => Promise<{ commit: string }>;

/** Der echte Weg: die GitHub-Verbindung der Marketing-Zentrale. Wirft NichtVerbunden, wenn sie fehlt. */
async function githubSchreiber(inhalt: string, nachricht: string): Promise<{ commit: string }> {
  const { ladeEinstellungen } = await import("./marketing/einstellungen");
  const { bewertungenSchreiben } = await import("./marketing/plattformen/github");
  return bewertungenSchreiben(await ladeEinstellungen(), inhalt, nachricht);
}

/**
 * Schreibt den aktuellen Stand auf die Website, wenn er sich geaendert hat.
 * Gibt einen Satz fuer Protokoll und Knopf-Quittung zurueck. Wirft nur bei
 * einem unerwarteten Fehler; „nicht verbunden“ ist ein Satz, kein Fehler.
 */
export async function veroeffentlicheBewertungen(opts: { jetzt?: Date; schreiber?: Schreiber } = {}): Promise<string> {
  const jetzt = opts.jetzt ?? new Date();
  const stand = websiteStand(await bewertungenFuerWebsite());
  const vorher = await leseStand();
  // Solange es nie eine Datei gab und nichts zu zeigen ist: kein leerer Commit.
  if (stand.anzahl === 0 && !vorher.hash) return "nichts zu veröffentlichen";
  const datei = websiteDatei(stand);
  const hash = createHash("sha256").update(datei).digest("hex");
  if (vorher.hash === hash) return "unverändert";
  if (!(await beanspruche(jetzt))) return "ein anderer Aufruf schreibt gerade";
  try {
    const r = await (opts.schreiber ?? githubSchreiber)(datei, `Bewertungen: ${stand.anzahl}, Schnitt ${stand.schnitt ?? "–"}, ${stand.stimmen.length} einzeln (aus der App)`);
    await schreibeStand({ hash, commit: r.commit, am: jetzt.toISOString(), anzahl: stand.anzahl, schnitt: stand.schnitt }, jetzt);
    return `auf die Website geschrieben (${stand.anzahl} Bewertungen, ${stand.stimmen.length} einzeln) — sniixx.com baut neu`;
  } catch (err) {
    // Freigeben, damit der naechste Takt es wieder versucht.
    await schreibeStand(vorher, jetzt).catch(() => {});
    const name = err instanceof Error ? err.name : "";
    const text = err instanceof Error ? err.message : String(err);
    if (name === "NichtVerbunden" || /nicht verbunden/i.test(text)) return `wartet auf die GitHub-Verbindung (${text})`;
    throw err;
  }
}
