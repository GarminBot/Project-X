// Was ein Profil heute sperrt: die gemeldeten Beschwerden (lib/beschwerden.ts) und, bei einem neuen
// Konto, Spruenge, solange er nicht gesagt hat, ob in den letzten Monaten etwas war (lib/aufnahme.ts).
// Eine eigene Datei, damit lib/beschwerden.ts nichts von der Aufnahme wissen muss. Rein.

import type { AufnahmeEintrag } from "@/db/schema";
import { ohneSpruenge } from "./aufnahme";
import { normalisiereBeschwerden, sperreAus, type Sperre } from "./beschwerden";

export function sperreFuer(profil: { beschwerden?: unknown; aufnahme?: AufnahmeEintrag | null } | null | undefined, heute: string): Sperre {
  return sperreAus(normalisiereBeschwerden(profil?.beschwerden), heute, { ohneSpruenge: profil ? ohneSpruenge(profil) : false });
}
