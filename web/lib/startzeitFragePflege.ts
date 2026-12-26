// Die Frage nach der Startzeit aus dem Planlauf (app/api/cron/plan-review): einmal je Rennen, in den letzten vier
// Tagen davor (R-155). Fester Text (lib/startzeitFrage.ts), ohne Modell, wirft nie.
//
// Nur tagsueber (8-20 Uhr Zuerich) und nur, wenn er ungefragt schreiben darf. Hat der Coach heute schon etwas gefragt
// oder ging schon eine andere feste Meldung hinaus, wartet sie bis morgen; am Tag vor dem Rennen nicht mehr.
//
// Der Rueckgabewert heisst «es ging etwas hinaus»: danach richten sich die Meldungen, die in diesem Lauf folgen.

import { heuteGefragt } from "./aufnahmePflege";
import { sperreFuer } from "./aufnahmeSperre";
import { darfProaktiv } from "./budget";
import type { KrankheitsLage } from "./krankheit";
import { rennArt, renntagAthlet, startzeitOffen, STARTZEIT_TAGE_VORHER, uhrVerbunden, type RenntagRennen } from "./renntag";
import { RENN_FAMILIE } from "./renntagAufzeichnung";
import type { AthleteProfile } from "./repo";
import { getCoachMessages, getVerbundeneApps, wurdeGesendet } from "./repo";
import { STARTZEIT_FRAGE, startzeitBesprochen, startzeitFrageText } from "./startzeitFrage";
import { shiftIsoDate, zonenTeile } from "./time";

type Angaben = {
  profil: AthleteProfile;
  heute: string;
  races: readonly (RenntagRennen & { id: string })[];
  /** Aus ladeKrankheitsLage; null = nicht geladen. */
  krankheit: Pick<KrankheitsLage, "zustand"> | null;
  andereMeldung?: boolean;
  jetztMs?: number;
};

/** Steht das Rennen selbst in Frage, waere die Frage nach der Startzeit taub: krank, oder die Sportart pausiert. */
function inFrage(r: RenntagRennen, a: Angaben): boolean {
  if (a.krankheit && a.krankheit.zustand !== "frei") return true;
  const sperre = sperreFuer(a.profil, a.heute);
  const familie = RENN_FAMILIE[rennArt(r, a.profil.sport)];
  return [sperre.alle, familie && sperre.familien.get(familie)].some((g) => g && g.stufe === "pause");
}

export async function pflegeStartzeitFrage(userId: string, a: Angaben): Promise<string | null> {
  try {
    const minute = zonenTeile(a.jetztMs ?? Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return null;
    const athlet = renntagAthlet(a.profil);
    // Am Renntag selbst fragt niemand mehr: der Lauf am Mittag kaeme meistens nach dem Start.
    const offen = a.races.filter((r) => r.date > a.heute && startzeitOffen(r, a.heute, athlet) && !inFrage(r, a)).sort((x, y) => x.date.localeCompare(y.date));
    for (const r of offen) {
      if (await wurdeGesendet(userId, STARTZEIT_FRAGE, r.id)) continue;
      const verlauf = await getCoachMessages(userId, STARTZEIT_TAGE_VORHER + 3, 120);
      if (startzeitBesprochen(verlauf, r, a.races)) continue;
      const morgen = r.date === shiftIsoDate(a.heute, 1);
      if (!morgen && (a.andereMeldung || heuteGefragt(verlauf, a.heute))) return null;
      if (!(await darfProaktiv(userId, STARTZEIT_FRAGE)).erlaubt) return null;
      const text = startzeitFrageText(r, athlet, uhrVerbunden(await getVerbundeneApps(userId)));
      // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
      const { meldeAthleten } = await import("./athletenMeldung");
      const { status } = await meldeAthleten(userId, { kind: STARTZEIT_FRAGE, dedupKey: r.id, text });
      return status === "gesendet" || status === "nur-chat" ? `Startzeit: nach «${r.name}» gefragt (${status})` : null;
    }
    return null;
  } catch (err) {
    console.error(`Startzeit-Frage ${userId}:`, err);
    return null;
  }
}
