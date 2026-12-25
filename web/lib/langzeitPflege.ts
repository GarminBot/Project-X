// Der Langzeitwert aus dem Planlauf (app/api/cron/plan-review): laden, einmal melden, speichern (R-129).
// Rechnung und Texte stehen in lib/langzeitBasis.ts. Ohne Modell, wirft nie.
//
// NUR TAGSUEBER (8–20 Uhr Zuerich, wie der Qualitaets-Waechter). Bei drei Laeufen am Tag heisst das
// einmal, am Mittag: da ist die Nacht fertig, und die Nachricht darf gleich hinaus.
//
// KEINE NACHRICHT, WENN DER GRUND BEKANNT IST: war er in diesen vier Wochen krank gemeldet, erklaert das
// den Wert, und «warst du krank?» zeigte nur, dass ihm niemand zugehoert hat. Dasselbe bei einer
// eingetragenen Schwangerschaft oder Stillzeit. Gerechnet und gespeichert wird trotzdem.

import { darfProaktiv } from "./budget";
import { istAthletin } from "./geschlecht";
import type { KrankheitsLage } from "./krankheit";
import { ladeKrankheitsTage } from "./krankheitLaden";
import { anlassVorbei, auffaelligeWerte, langzeitAus, LANGZEIT_MELDUNG, langzeitMeldungText } from "./langzeitBasis";
import { mitFertigerNacht } from "./nachtLage";
import type { AthleteProfile } from "./repo";
import { getErholungsTage, getZyklusMarker, releaseNotification, updateAthleteProfile } from "./repo";
import { STARTWERTE } from "./startwerte";
import { zonenTeile } from "./time";

type Angaben = {
  profil: Pick<AthleteProfile, "langzeitBasis" | "sex">;
  heute: string;
  /** Aus ladeKrankheitsLage; null = nicht geladen. */
  krankheit: Pick<KrankheitsLage, "zustand"> | null;
  /** Ging in diesem Lauf schon eine andere feste Meldung an ihn? Dann wartet diese bis morgen. */
  andereMeldung?: boolean;
  jetztMs?: number;
};

/** Warum er heute nicht gefragt wird, oder null. Der Text geht ins Protokoll und nennt keinen Gesundheitsgrund. */
async function warumNicht(userId: string, a: Angaben): Promise<string | null> {
  const bekannt = "der Grund ist bekannt";
  if (a.krankheit && a.krankheit.zustand !== "frei") return bekannt;
  if (a.andereMeldung) return "heute ging schon eine andere Meldung hinaus";
  if ((await ladeKrankheitsTage(userId, a.heute, STARTWERTE.langzeitBasis.fensterTage)).length > 0) return bekannt;
  if (istAthletin(a.profil.sex)) {
    const m = await getZyklusMarker(userId);
    if (m?.schwanger || m?.stillend) return bekannt;
  }
  const darf = await darfProaktiv(userId, LANGZEIT_MELDUNG.kind);
  return darf.erlaubt ? null : (darf.nachricht ?? "nicht erlaubt");
}

export async function pflegeLangzeit(userId: string, a: Angaben): Promise<string | null> {
  try {
    const minute = zonenTeile(a.jetztMs ?? Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return null;
    const { tage } = mitFertigerNacht(await getErholungsTage(userId, STARTWERTE.langzeitBasis.rueckblickTage, undefined, { bis: a.heute }), a.heute);
    const werte = langzeitAus(tage, a.heute);
    const alt = a.profil.langzeitBasis;
    if (!alt && !werte.ruhepuls && !werte.hrv) return null;

    let gemeldet = alt?.gemeldet ?? null;
    let was: string | null = null;
    if (gemeldet && anlassVorbei(werte, gemeldet, a.heute)) {
      await releaseNotification(userId, LANGZEIT_MELDUNG.kind, LANGZEIT_MELDUNG.dedupKey);
      gemeldet = null;
      was = "Langzeitwert: der Anlass ist vorbei";
    }
    const auffaellig = gemeldet ? null : auffaelligeWerte(werte);
    if (auffaellig) {
      const grund = await warumNicht(userId, a);
      if (grund) was = `Langzeitwert auffaellig, nicht gemeldet: ${grund}`;
      else {
        // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
        const { meldeAthleten } = await import("./athletenMeldung");
        const r = await meldeAthleten(userId, { ...LANGZEIT_MELDUNG, text: langzeitMeldungText(auffaellig) });
        // «schon-gesendet» heisst: sie ging hinaus, und nur das Speichern danach misslang.
        if (r.status !== "fehler") gemeldet = { am: a.heute, ...auffaellig };
        was = `Langzeitwert gemeldet (${r.status})`;
      }
    }
    await updateAthleteProfile(userId, { langzeitBasis: { am: a.heute, ...werte, gemeldet } });
    return was;
  } catch (err) {
    console.error(`Langzeitwert ${userId}:`, err);
    return null;
  }
}
