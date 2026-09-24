"use server";

// Die Knoepfe am Uebungsvideo auf /plan: "passt nicht", zuruecknehmen,
// ein neues suchen oder einen Link einfuegen — und im Hintergrund "gesehen".
//
// Hier steht nur, WER es tut (requireUser), was danach neu geladen wird, und
// dass ein Fehler der Datenbank als Satz auf der Karte ankommt statt als
// Fehlerseite. Was geprueft und gespeichert wird, steht in
// lib/uebungVideoKern.ts; welches Video danach gilt, in lib/uebungVideoWahl.ts.

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import {
  lehneVideoAb,
  merkeVideoGesehen,
  nimmAblehnungZurueck,
  sucheVideos,
  waehleVideoFuerAlle,
  type Ergebnis,
} from "./uebungVideoKern";
import type { YoutubeTreffer } from "./youtube";

const GING_NICHT = "Das ging gerade nicht — versuch es gleich nochmals.";

async function sicher<T extends object>(was: string, f: () => Promise<Ergebnis<T>>): Promise<Ergebnis<T>> {
  try {
    return await f();
  } catch (err) {
    console.error(`uebungVideo ${was}:`, err instanceof Error ? err.message : err);
    return { ok: false, error: GING_NICHT };
  }
}

/** "Passt nicht": bei dieser Uebung zeigt das Video danach niemandem mehr. */
export async function videoAblehnenAction(schluessel: string, videoId: string, grund: string): Promise<Ergebnis> {
  const user = await requireUser();
  const r = await sicher("ablehnen", () => lehneVideoAb(user.sub, schluessel, videoId, grund));
  if (r.ok) revalidatePath("/plan");
  return r;
}

/** Das eigene "passt nicht" zuruecknehmen. */
export async function ablehnungZuruecknehmenAction(schluessel: string, videoId: string): Promise<Ergebnis> {
  const user = await requireUser();
  const r = await sicher("zuruecknehmen", () => nimmAblehnungZurueck(user.sub, schluessel, videoId));
  if (r.ok) revalidatePath("/plan");
  return r;
}

/** Abgespielt — ohne Neuladen, die Karte muss dafuer nichts neu zeigen. */
export async function videoGesehenAction(schluessel: string, videoId: string): Promise<Ergebnis> {
  const user = await requireUser();
  return sicher("gesehen", () => merkeVideoGesehen(user.sub, schluessel, videoId));
}

/** Suchen in der App — nur mit YOUTUBE_API_KEY (DEPLOYMENT.md 10i). */
export async function videoSuchenAction(schluessel: string, begriff: string): Promise<Ergebnis<{ treffer: YoutubeTreffer[] }>> {
  await requireUser();
  return sicher("suchen", () => sucheVideos(schluessel, begriff, { apiSchluessel: process.env.YOUTUBE_API_KEY }));
}

/** Ein Video waehlen — es gilt danach fuer ALLE bei dieser Uebung. */
export async function videoWaehlenAction(
  schluessel: string,
  eingabe: string,
  ersetzt: string | null,
): Promise<Ergebnis<{ video: { id: string; titel: string; kanal: string } }>> {
  const user = await requireUser();
  const r = await sicher("waehlen", () => waehleVideoFuerAlle(user.sub, schluessel, eingabe, ersetzt));
  if (r.ok) revalidatePath("/plan");
  return r;
}
