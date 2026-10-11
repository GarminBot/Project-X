// „Frag den CMO“ (/admin/marketing/cmo) — EIN Weg fuer beide Motoren.
//
//   Motor „app“   der CMO antwortet sofort (fuehreRolleAus, OpenRouter) —
//                 wie bisher.
//   Motor „abo“   KEIN Modellaufruf in der App (Wunsch des Inhabers vom
//                 11.10.2026: keine Rolle mehr ueber OpenRouter; bis dahin war
//                 dies der letzte OpenRouter-Weg, Pruefung vom 11.10.2026).
//                 Die Frage wartet auf den naechsten Lauf der CMO-Routine: sie
//                 steht in deren System-Prompt (prompt.ts), und die
//                 Zusammenfassung des Laufs (/ende) erscheint hier als Antwort
//                 (antworteAusRoutine, aus arbeiter.ts beendeLauf).
//
// OFFEN ist eine Frage, solange sie keinen Lauf hat (lauf_id leer) und nach
// der juengsten Antwort des CMO aus der App kam. Die Routine markiert, was sie
// beantwortet hat, mit ihrem Lauf — eine Frage, die WAEHREND ihres Laufs kam,
// hat sie nicht gesehen und bleibt offen fuer den naechsten.

import { and, asc, desc, eq, gt, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { marketingLaeufe, marketingNachrichten } from "@/db/schema";
import { ladeEinstellungen } from "./einstellungen";
import type { fuehreRolleAus } from "./lauf";

/** Hoechstens so viele offene Fragen bekommt die Routine auf einmal. */
export const OFFENE_FRAGEN_HOECHSTENS = 10;

/** Wann der CMO zuletzt in der App geantwortet hat — davor gilt alles als beantwortet. */
async function letzteAppAntwort(): Promise<Date | null> {
  const [r] = await db
    .select({ am: marketingNachrichten.createdAt })
    .from(marketingNachrichten)
    .leftJoin(marketingLaeufe, eq(marketingLaeufe.id, marketingNachrichten.laufId))
    // Eine Antwort ohne Lauf (geloescht) zaehlt wie eine aus der App.
    .where(and(eq(marketingNachrichten.von, "cmo"), sql`${marketingLaeufe.anlass} is distinct from 'abo'`))
    .orderBy(desc(marketingNachrichten.createdAt))
    .limit(1);
  return r?.am ?? null;
}

/** Die offenen Fragen des Inhabers, die aeltesten zuerst. `bis`: nur, was bis dahin kam (was die Routine beim Start sah). */
export async function offeneFragenAnCmo(bis?: Date): Promise<{ id: string; text: string; createdAt: Date }[]> {
  const ab = await letzteAppAntwort();
  const wo: SQL[] = [eq(marketingNachrichten.von, "du"), isNull(marketingNachrichten.laufId)];
  if (ab) wo.push(gt(marketingNachrichten.createdAt, ab));
  if (bis) wo.push(lte(marketingNachrichten.createdAt, bis));
  return db
    .select({ id: marketingNachrichten.id, text: marketingNachrichten.text, createdAt: marketingNachrichten.createdAt })
    .from(marketingNachrichten)
    .where(and(...wo))
    .orderBy(asc(marketingNachrichten.createdAt))
    .limit(OFFENE_FRAGEN_HOECHSTENS);
}

type Chat = Parameters<typeof fuehreRolleAus>[0]["chat"];

/** Deine Frage an den CMO. Mit Motor „abo“ nur abgelegt — die Routine antwortet bei ihrem naechsten Lauf. */
export async function frageDenCmo(text: string, deps: { chat?: Chat } = {}): Promise<{ ueberAbo: true } | { ueberAbo: false; status: string }> {
  await db.insert(marketingNachrichten).values({ von: "du", text });
  const einst = await ladeEinstellungen();
  if (einst.motor.cmo === "abo") return { ueberAbo: true };
  const { fuehreRolleAus } = await import("./lauf");
  const r = await fuehreRolleAus({ rolle: "cmo", anlass: "chat", nachricht: text, chat: deps.chat });
  await db.insert(marketingNachrichten).values({
    von: "cmo",
    text: r.status === "fertig" ? r.text || "(keine Antwort)" : `Ich konnte gerade nicht antworten: ${r.text}`,
    laufId: r.laufId,
  });
  const { meldeWartende } = await import("./freigabeTelegram");
  await meldeWartende().catch(() => null);
  return { ueberAbo: false, status: r.status };
}

/**
 * Am Ende eines Laufs der CMO-Routine: standen offene Fragen in ihrem
 * System-Prompt (alle bis zu ihrem Start), ist ihre Zusammenfassung die
 * Antwort — als Nachricht des CMO auf der Seite, und die Fragen tragen danach
 * ihren Lauf (beantwortet).
 */
export async function antworteAusRoutine(a: { laufId: string; startAm: Date; zusammenfassung: string }): Promise<number> {
  const text = a.zusammenfassung.trim();
  if (!text) return 0;
  const offen = await offeneFragenAnCmo(a.startAm);
  if (!offen.length) return 0;
  await db.insert(marketingNachrichten).values({ von: "cmo", text, laufId: a.laufId });
  for (const f of offen) {
    await db.update(marketingNachrichten).set({ laufId: a.laufId }).where(and(eq(marketingNachrichten.id, f.id), isNull(marketingNachrichten.laufId)));
  }
  return offen.length;
}
