"use server";

// Server-Aktionen des Wochen-Ernaehrungsplans — EIN Weg fuer die Einrichtung
// (Schritt "Ueber dich") und /ernaehrung. Jede Angabe speichert fuer sich,
// wie ueberall in der Einrichtung und auf /profil.

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { getAthleteProfile } from "./repo";
import { pruefeUndZaehle, sperrText, ESSPLAN_REGEL } from "./rateLimit";
import { todayIsoIn } from "./time";
import { mitSpur, spurAbschluss } from "./llm/kontext";
import { bereinigeVorlieben, leseVersandtag, MAX_ANWEISUNG, mergeVorlieben } from "./essplan";
import { merkeEssplanSpur, speichereEssplanEinstellung } from "./essplanRepo";
import { erstelleEssplan } from "./essplanErstellen";
import { stosseEssplanAn } from "./essplanRunde";

export type EssplanAngabe = {
  versandtag?: string;
  form?: string;
  allergien?: string[];
  allergienText?: string;
  abneigungen?: string;
  budget?: string;
  kochzeit?: string;
  /** "vorkochen" | "frisch" (09.12.2026, KOCHWEISEN in lib/essplan.ts). */
  kochweise?: string;
  /** 1-6 — fuer wie viele eingekauft wird (28.09.2026). */
  personen?: number;
};

/** Speichert, was mitkommt — nichts sonst. */
export async function speichereEssplanAngaben(teil: EssplanAngabe): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  const { versandtag, ...rest } = teil ?? {};
  let tag: string | undefined;
  if (versandtag !== undefined) {
    const gelesen = leseVersandtag(versandtag);
    if (!gelesen) return { ok: false, text: "Unbekannter Wochentag." };
    tag = gelesen;
  }
  const hatVorliebenTeil = Object.keys(rest).length > 0;
  // Nur die Felder, die kamen — bereinigt. Ein unbekannter Wert (etwa eine
  // Ernaehrungsform, die es nicht gibt) wird gemeldet statt still verworfen.
  const sauber = bereinigeVorlieben(rest);
  for (const k of Object.keys(rest) as (keyof typeof rest)[]) {
    if (sauber[k] === undefined) return { ok: false, text: "Unbekannte Angabe." };
  }
  try {
    const profil = hatVorliebenTeil ? await getAthleteProfile(user.sub) : null;
    await speichereEssplanEinstellung(user.sub, {
      ...(tag !== undefined ? { versandtag: tag } : {}),
      ...(profil ? { vorlieben: mergeVorlieben(profil.ernaehrungVorlieben, sauber) } : {}),
    });
    revalidatePath("/ernaehrung");
    return { ok: true };
  } catch (err) {
    console.error(`speichereEssplanAngaben(${user.sub}):`, err);
    return { ok: false, text: "nicht gespeichert — nochmals versuchen" };
  }
}

/**
 * Erstellt den Plan fuer die sieben Tage ab heute — IM HINTERGRUND.
 *
 * Gemessen dauert ein Plan 1-3 Minuten (lib/essplanErstellen.ts). So lange
 * auf einen Knopf zu starren waere schlechter als eine Seite, die "wird
 * erstellt" sagt und sich selbst nachlaedt — und wer sie verlaesst, bekommt
 * die Nachricht mit Link. Nur ohne Hintergrund-Weg (lokal ohne Geheimnis)
 * laeuft es direkt; dafuer traegt die Seite maxDuration 300.
 */
export async function erstelleEssplanJetzt(anweisung?: string): Promise<{ ok: boolean; text?: string; laeuft?: boolean }> {
  const user = await requireUser();
  const drossel = await pruefeUndZaehle("essplan", user.sub, ESSPLAN_REGEL);
  if (!drossel.erlaubt) return { ok: false, text: sperrText(drossel.sperreSekunden) };
  const profil = await getAthleteProfile(user.sub);
  const start = todayIsoIn(profil.timezone);
  const wunsch = typeof anweisung === "string" ? anweisung.trim().slice(0, MAX_ANWEISUNG) : "";

  // "laeuft" VOR dem Anstoss: der Lauf setzt es zwar selbst, aber erst, wenn
  // seine Invocation startet — dazwischen soll die Seite nicht "kein Plan"
  // zeigen.
  await merkeEssplanSpur(user.sub, { status: "laeuft", at: new Date().toISOString(), start, grund: "" });
  const angestossen = await stosseEssplanAn(user.sub, { start, quelle: "seite", anweisung: wunsch || null });
  if (angestossen.ok) {
    revalidatePath("/ernaehrung");
    return { ok: true, laeuft: true };
  }

  console.warn(`erstelleEssplanJetzt(${user.sub}): Hintergrund nicht erreichbar (${angestossen.grund}) — erstelle direkt.`);
  const r = await mitSpur({ quelle: "intern", userId: user.sub, budgetMs: 270_000 }, async () => {
    try {
      return await erstelleEssplan(user.sub, { start, quelle: "seite", anweisung: wunsch || null });
    } finally {
      spurAbschluss();
    }
  });
  revalidatePath("/ernaehrung");
  return r.ok ? { ok: true } : { ok: false, text: r.grund };
}
