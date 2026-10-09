// Das Konto des Betreibers — auf das die Modellkosten des Teams gebucht werden
// und an das die Freigaben per Telegram gehen.
//
// WARUM UEBERHAUPT: api_usage.user_id ist NOT NULL, und ein Insert-Fehler wird
// dort geschluckt (Erinnerung „Modellaufruf ohne userId“). Ein Aufruf ohne
// Konto kostete also Geld und erschiene in keiner Kostenzeile — genau das,
// was ein Team, das sich selbst tragen soll, nicht darf.

import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles, users } from "@/db/schema";

// Zwischenspeicher im Modulscope, bewusst: eine Invocation (ein Takt mit bis
// zu fuenf Rollen) fragt das Betreiber-Konto dutzendfach ab, und es aendert
// sich praktisch nie. Auf Vercel lebt er nur in der warmen Instanz und
// verfaellt nach zehn Minuten — schlimmstenfalls wird ein neuer Admin zehn
// Minuten spaeter bemerkt. Die Wahrheit bleibt die Datenbank.
let gemerkt: { at: number; id: string | null } | null = null;

/** Das aelteste Admin-Konto. null, wenn es keins gibt — dann laeuft keine Rolle. */
export async function betreiberId(): Promise<string | null> {
  if (gemerkt && Date.now() - gemerkt.at < 10 * 60_000) return gemerkt.id;
  const [r] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .where(eq(athleteProfiles.role, "admin"))
    .orderBy(asc(users.createdAt))
    .limit(1);
  gemerkt = { at: Date.now(), id: r?.id ?? null };
  return gemerkt.id;
}

export function vergissBetreiber(): void {
  gemerkt = null;
}
