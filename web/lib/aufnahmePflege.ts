// Die Nachfragen nach der Aufnahme aus dem Planlauf (app/api/cron/plan-review): hoechstens eine Frage am
// Tag, die wichtigste zuerst (lib/aufnahme.ts naechsteFrage). Fester Text, ohne Modell, wirft nie.
//
// EINE FRAGE AM TAG HEISST: AUCH KEINE NEBEN DENEN DES COACHS. Hat er heute schon etwas gefragt, im
// Gespraech oder von sich aus, wartet diese bis morgen. Nur tagsueber (8-20 Uhr Zuerich, wie die
// Rueckfrage zum Level) und nur, wenn er ungefragt schreiben darf (Probezeit, Abo-Pause).

import { FELD_REGELN, istNeuesKonto, mitFrage, naechsteFrage } from "./aufnahme";
import { aufnahmeDaten, aufnahmeLage, type AufnahmeQuellen } from "./aufnahmeLage";
import { darfProaktiv } from "./budget";
import { stelltFrage } from "./engines/fragen";
import type { AthleteProfile } from "./repo";
import { aendereAufnahme, getCoachMessages } from "./repo";
import { zonenTeile, zurichDayKey } from "./time";

export const AUFNAHME_FRAGE = "aufnahme-frage";

/** Hat der Coach heute schon etwas gefragt? */
export const heuteGefragt = (nachrichten: readonly { role: string; content: string; createdAt: Date | string }[], heute: string): boolean =>
  nachrichten.some((m) => m.role === "assistant" && zurichDayKey(new Date(m.createdAt)) === heute && stelltFrage(m.content));

export async function pflegeAufnahme(userId: string, a: AufnahmeQuellen & { profil: AthleteProfile; andereMeldung?: boolean; jetztMs?: number }): Promise<string | null> {
  try {
    if (!istNeuesKonto(a.profil)) return null;
    const feld = naechsteFrage(a.profil, aufnahmeLage(a.profil, a), a.heute);
    const frage = feld && FELD_REGELN[feld].frage;
    if (!feld || !frage) return null;
    const minute = zonenTeile(a.jetztMs ?? Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return null;
    if (a.andereMeldung || heuteGefragt(await getCoachMessages(userId, 2), a.heute)) return "Aufnahme: heute wurde schon gefragt, die Nachfrage wartet";
    const darf = await darfProaktiv(userId, AUFNAHME_FRAGE);
    if (!darf.erlaubt) return `Aufnahme: Nachfrage ausgesetzt (${darf.nachricht ?? "nicht erlaubt"})`;
    const mal = (a.profil.aufnahme?.fragen?.find((f) => f.feld === feld)?.mal ?? 0) + 1;
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    const r = await meldeAthleten(userId, { kind: AUFNAHME_FRAGE, dedupKey: `${feld}-${mal}`, text: frage(a.profil, aufnahmeDaten(a.profil.performanceSettings, a)) });
    // «schon-gesendet» heisst: sie ging hinaus, und nur der Vermerk danach misslang.
    if (r.status !== "fehler") await aendereAufnahme(userId, (alt) => mitFrage(alt, feld, a.heute));
    return `Aufnahme: nach «${feld}» gefragt (${r.status})`;
  } catch (err) {
    console.error(`Aufnahme-Nachfrage ${userId}:`, err);
    return null;
  }
}
