// Die Rueckfrage zwei Tage vor einem Fahrtag (lib/fahrtagPlanB.ts) aus dem Planlauf
// (app/api/cron/plan-review): nur MX, einmal je Fahrtag, nur tagsueber (8–20 Uhr Zuerich, wie
// die Level-Rueckfrage und der Qualitaets-Waechter), nur wenn proaktiv gemeldet werden darf
// (Probezeit, Abo-Pause: "ausgesetzt", nie ein Fehler). Ohne Modell, wirft nie.
//
// Die Nachricht nennt den Tag aus dem Plan, also liest sie ihn ueber die Aufloesung
// (ladePlanSicht), nicht aus den Rohzeilen.

import type { AthleteProfile } from "./repo";
import { getCoachMessages, wurdeGesendet } from "./repo";
import { darfProaktiv } from "./budget";
import { fahrtagBesprochen } from "./engines/fahrtagBesprochen";
import { ladePlanSicht } from "./plan";
import { FAHRTAG_FRAGE_KIND, FAHRTAG_FRAGE_TAGE_VORHER, fahrtagFrageText, fahrtagFuerFrage } from "./fahrtagPlanB";
import { shiftIsoDate, zonenTeile, zurichDayKey } from "./time";
import { verfuegbarkeitAm } from "./verfuegbarkeit";

export async function pflegeFahrtagFrage(userId: string, profile: AthleteProfile, opt: { jetztMs?: number } = {}): Promise<string | null> {
  try {
    if (profile.sport !== "mx") return null;
    const jetzt = opt.jetztMs ?? Date.now();
    const heute = zurichDayKey(new Date(jetzt));
    const ziel = shiftIsoDate(heute, FAHRTAG_FRAGE_TAGE_VORHER);
    const sicht = await ladePlanSicht(userId, profile);
    const fahrtag = fahrtagFuerFrage(
      sicht.tage.filter((t) => t.date === ziel).map((t) => ({ date: t.date, title: t.title, detail: t.detail, outcome: t.outcome ?? null })),
      heute,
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
