// Die Rueckfrage zwei Tage vor einem Fahrtag (lib/fahrtagPlanB.ts) aus dem Planlauf
// (app/api/cron/plan-review): nur MX, einmal je Block von Fahrtagen, nur tagsueber (8–20 Uhr Zuerich, wie
// die Level-Rueckfrage und der Qualitaets-Waechter), nur wenn proaktiv gemeldet werden darf
// (Probezeit, Abo-Pause: "ausgesetzt", nie ein Fehler). Ohne Modell, wirft nie.
//
// Die Nachricht nennt die Tage aus dem Plan, also liest sie sie ueber die Aufloesung
// (ladePlanSicht), nicht aus den Rohzeilen. Die Zeilen vor heute zeigt sie nicht: aus ihnen
// rechnet sie nur, ob der Block schon laeuft (getPastPlannedWorkouts).

import type { AthleteProfile } from "./repo";
import { getCoachMessages, getPastPlannedWorkouts, wurdeGesendet } from "./repo";
import { darfProaktiv } from "./budget";
import { fahrtagBesprochen } from "./engines/fahrtagBesprochen";
import { ladePlanSicht } from "./plan";
import { FAHRTAG_FRAGE_KIND, FAHRTAG_FRAGE_RUECKBLICK, FAHRTAG_FRAGE_TAGE_VORHER, fahrtagFrageText, fahrtagFuerFrage } from "./fahrtagPlanB";
import { shiftIsoDate, zonenTeile, zurichDayKey } from "./time";
import { abgesagteFahrtage, verfuegbarkeitAm } from "./verfuegbarkeit";

export async function pflegeFahrtagFrage(userId: string, profile: AthleteProfile, opt: { jetztMs?: number } = {}): Promise<string | null> {
  try {
    if (profile.sport !== "mx") return null;
    const jetzt = opt.jetztMs ?? Date.now();
    const heute = zurichDayKey(new Date(jetzt));
    const [sicht, vergangen] = await Promise.all([
      ladePlanSicht(userId, profile),
      getPastPlannedWorkouts(userId, shiftIsoDate(heute, -FAHRTAG_FRAGE_RUECKBLICK), shiftIsoDate(heute, -1)),
    ]);
    const fahrtag = fahrtagFuerFrage(
      [...vergangen, ...sicht.tage].map((t) => ({ date: t.date, title: t.title, detail: t.detail, outcome: t.outcome ?? null })),
      heute,
      abgesagteFahrtage(profile.verfuegbarkeit, heute).map((e) => e.datum),
    );
    if (!fahrtag) return null;
    // Hat er den Tag schon zu- oder abgesagt (lib/verfuegbarkeit.ts), fragt niemand mehr.
    if (verfuegbarkeitAm(profile.verfuegbarkeit, fahrtag.date)) return null;
    if (await wurdeGesendet(userId, FAHRTAG_FRAGE_KIND, fahrtag.date)) return null;
    const minute = zonenTeile(jetzt, "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return "Fahrtag-Rueckfrage wartet aufs Tagesfenster (8–20 Uhr)";
    const darf = await darfProaktiv(userId, FAHRTAG_FRAGE_KIND);
    if (!darf.erlaubt) return `Fahrtag-Rueckfrage ausgesetzt (${darf.nachricht ?? "nicht erlaubt"})`;
    // Er hat selbst schon davon erzaehlt: dann fragt niemand mehr (R-141).
    if (fahrtagBesprochen(await getCoachMessages(userId, FAHRTAG_FRAGE_TAGE_VORHER + 1, 80), fahrtag.date)) {
      return `Fahrtag-Rueckfrage fuer ${fahrtag.date} entfaellt: schon besprochen`;
    }
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    const r = await meldeAthleten(userId, { kind: FAHRTAG_FRAGE_KIND, dedupKey: fahrtag.date, text: fahrtagFrageText(fahrtag) });
    return `Fahrtag-Rueckfrage fuer ${fahrtag.date} gestellt (${r.status})`;
  } catch (err) {
    console.error(`Fahrtag-Rueckfrage ${userId}:`, err);
    return null;
  }
}
