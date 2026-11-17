// Die Sichtgrenze einer Seite: was die App ohne Coach zeigt (16.11.2026).
//
// Fynn: „mit dem mcp soll lediglich die verbindung gehen, sonst nichts, also
// kein analyse etc. pp“. Die Regel steht in lib/probezeit.ts (sichtBis): ruht
// der Sync, zeigt die App den Stand bis zu seinem letzten Tag. Hier wird sie
// fuer eine Seite geladen, zusammen mit der Frage, ob die neueren Daten an
// eine KI-App gehen (fuer den Satz in components/SichtHinweis.tsx).
//
// Jede Seite und Route, die synchronisierte Daten zeigt (Aktivitaeten,
// Gesundheitswerte, Gewicht, Garmin-Werte), ruft ladeSicht und gibt `bis` an
// die Lader in lib/repo.ts weiter (SichtOpts). Der Waechter in
// tests/sichtgrenze.test.mjs findet jede, die es nicht tut. Sync, Coach,
// Planung und der MCP lesen immer den ganzen Bestand: die Grenze betrifft nur,
// was die App anzeigt, nie, was gespeichert wird.

import { datumText } from "./abo";
import { mcpHaeltSyncWach } from "./mcp/zugang";
import { probezeitFuer, sichtBis } from "./probezeit";

export type Sicht = {
  /** Letzter Tag, dessen synchronisierte Daten die App zeigt; null = alles. */
  bis: string | null;
  /** Gehen die neueren Daten an eine KI-App (Abo oder Probezeit dafuer)? */
  kiApp: boolean;
};

export const OHNE_GRENZE: Sicht = { bis: null, kiApp: false };

/**
 * Die Sicht eines Kontos. Mit Schalter aus (COACH_PROBEZEIT_AKTIV) und bei
 * einem unlesbaren Anker gibt es keine Grenze: im Zweifel zeigt die App alles,
 * wie die Sperren des Coachs im Zweifel nicht sperren.
 */
export async function ladeSicht(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<Sicht> {
  const bis = sichtBis(await probezeitFuer(userId, env), env);
  if (!bis) return OHNE_GRENZE;
  return { bis, kiApp: await mcpHaeltSyncWach(userId, env) };
}

/**
 * Der Satz ueber einer Seite mit Grenze (components/SichtHinweis.tsx) — auf
 * jeder Seite derselbe. Ohne Grenze null.
 */
export function sichtSatz(sicht: Sicht): string | null {
  if (!sicht.bis) return null;
  const stand = `Hier siehst du den Stand bis ${datumText(sicht.bis)}.`;
  return sicht.kiApp
    ? `Neue Daten gehen nur an deine KI-App. ${stand} Mit dem Coach siehst du wieder alles.`
    : `Der Sync ruht. ${stand} Mit einem Abo siehst du wieder alles.`;
}

/** Liegt ein Tag (ISO, auch mit Uhrzeit) innerhalb der Sicht? Fuer einzelne Zeilen, etwa in den Detail-Routen. */
export function imSichtfenster(datum: string | null | undefined, sicht: Pick<Sicht, "bis">): boolean {
  if (!sicht.bis) return true;
  return !!datum && datum.slice(0, 10) <= sicht.bis;
}
