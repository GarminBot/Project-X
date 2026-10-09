// Kleine Leser fuer die Marketing-Seiten — damit jede Seite dieselbe Zahl im Reiter zeigt.

import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen } from "@/db/schema";

export async function offeneFreigaben(): Promise<number> {
  const [r] = await db.select({ n: count() }).from(marketingAktionen).where(eq(marketingAktionen.status, "wartet"));
  return Number(r?.n ?? 0);
}

export function zeit(d: Date | string | null | undefined): string {
  if (!d) return "–";
  return new Date(d).toLocaleString("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
