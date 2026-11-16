// mcp_konten lesen und schreiben — Probezeit und MCP-Abo je Konto.
//
// Den Abo-Zustand schreibt nur der Stripe-Webhook (lib/stripeWebhook.ts),
// wie beim Coach-Abo; die Probezeit beginnt bei der ersten Zustimmung.

import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { mcpKonten } from "@/db/schema";
import type { AboZustand } from "../abo";
import { mcpTabellenFehlen } from "./oauthRepo";
import type { McpKonto } from "./zugang";

export async function leseMcpKonto(userId: string): Promise<McpKonto | null> {
  try {
    const [k] = await db.select().from(mcpKonten).where(eq(mcpKonten.userId, userId)).limit(1);
    if (!k) return null;
    return { probeAb: k.probeAb, aboStatus: k.aboStatus, aboBis: k.aboBis, aboPlan: k.aboPlan, aboKuendigt: k.aboKuendigt };
  } catch (err) {
    if (mcpTabellenFehlen(err)) return null;
    throw err;
  }
}

/**
 * Die Probezeit beginnt — einmal je Konto. Ein zweiter Aufruf aendert nichts:
 * wer sich trennt und neu verbindet, bekommt keine neue Probezeit.
 */
export async function starteMcpProbe(userId: string, jetzt = new Date()): Promise<void> {
  await db
    .insert(mcpKonten)
    .values({ userId, probeAb: jetzt, createdAt: jetzt })
    .onConflictDoUpdate({ target: mcpKonten.userId, set: { probeAb: sql`coalesce(${mcpKonten.probeAb}, excluded.probe_ab)` } });
}

/**
 * Den MCP-Abo-Zustand aus Stripe schreiben — nur wenn das Ereignis neuer ist
 * als der gespeicherte Stand (Stripe garantiert keine Reihenfolge). Dieselbe
 * Regel wie setzeAboZustand fuer den Coach (lib/repo.ts).
 */
export async function setzeMcpAboZustand(userId: string, z: AboZustand, stand: Date): Promise<"geschrieben" | "veraltet"> {
  const plan = z.plan === "monat" || z.plan === "jahr" ? z.plan : null;
  const werte = {
    aboStatus: z.status,
    aboBis: z.bis ? new Date(z.bis) : null,
    aboPlan: plan,
    aboKuendigt: z.kuendigt,
    aboSubscriptionId: z.subscriptionId,
    aboAktualisiertAm: stand,
  };
  const [geschrieben] = await db
    .insert(mcpKonten)
    .values({ userId, ...werte })
    .onConflictDoUpdate({
      target: mcpKonten.userId,
      set: werte,
      setWhere: or(isNull(mcpKonten.aboAktualisiertAm), lt(mcpKonten.aboAktualisiertAm, stand)),
    })
    .returning({ userId: mcpKonten.userId });
  return geschrieben ? "geschrieben" : "veraltet";
}

/** Das Konto zu einer MCP-Subscription — der Rueckweg, wenn das Metadatum fehlt. */
export async function userIdZuMcpSubscription(subscriptionId: string): Promise<string | null> {
  const [k] = await db
    .select({ userId: mcpKonten.userId })
    .from(mcpKonten)
    .where(and(eq(mcpKonten.aboSubscriptionId, subscriptionId)))
    .limit(1);
  return k?.userId ?? null;
}
