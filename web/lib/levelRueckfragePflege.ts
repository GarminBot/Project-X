// Die Rueckfrage zum Level (lib/levelRueckfrage.ts) aus dem Planlauf (app/api/cron/plan-review):
// einmal je Konto, nur tagsueber (8–20 Uhr Zuerich, wie der Qualitaets-Waechter), nur wenn
// proaktiv gemeldet werden darf (Probezeit, Abo-Pause: "ausgesetzt", nie ein Fehler). Ohne
// Modell, wirft nie.

import type { AthleteProfile } from "./repo";
import { wurdeGesendet } from "./repo";
import { darfProaktiv } from "./budget";
import { LEVEL_FRAGE, levelFrageFaellig, levelFrageText } from "./levelRueckfrage";
import { zonenTeile } from "./time";

export async function pflegeLevelFrage(userId: string, profile: AthleteProfile, opt: { jetztMs?: number } = {}): Promise<string | null> {
  try {
    if (!levelFrageFaellig({ level: profile.level, trainingAgeYears: profile.trainingAgeYears, setupCompletedAt: profile.setupCompletedAt })) return null;
    if (await wurdeGesendet(userId, LEVEL_FRAGE.kind, LEVEL_FRAGE.dedupKey)) return null;
    const minute = zonenTeile(opt.jetztMs ?? Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return "Level-Rueckfrage wartet aufs Tagesfenster (8–20 Uhr)";
    const darf = await darfProaktiv(userId, "level-frage");
    if (!darf.erlaubt) return `Level-Rueckfrage ausgesetzt (${darf.nachricht ?? "nicht erlaubt"})`;
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    const r = await meldeAthleten(userId, { ...LEVEL_FRAGE, text: levelFrageText(null, profile.trainingAgeYears ?? 0) });
    return `Level-Rueckfrage gestellt: Einsteiger mit ${profile.trainingAgeYears} Trainingsjahren (${r.status})`;
  } catch (err) {
    console.error(`Level-Rueckfrage ${userId}:`, err);
    return null;
  }
}
