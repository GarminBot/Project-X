// Die Planpflege des Qualitaets-Waechters (lib/qualitaetsWaechter.ts): aus dem Planlauf
// (app/api/cron/plan-review), nach der Fundamentphase. Meldet dem Athleten einmal je
// Anlass, nur tagsueber (8–20 Uhr), nur wenn proaktiv gemeldet werden darf (Probezeit,
// Abo-Pause: "ausgesetzt", nie ein Fehler) — und nimmt die Meldung zurueck, sobald wieder
// ein Reiz kommt, damit ein spaeterer Anlass neu melden darf. Dasselbe Muster wie der
// Fundament-Waechter (lib/fundamentPflege.ts). Wirft nie.

import type { AthleteProfile } from "./repo";
import { getActivities, releaseNotification, wurdeGesendet } from "./repo";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { darfProaktiv } from "./budget";
import { datumLang } from "./freischaltung";
import { fundamentSteuerungAus } from "./fundament";
import { waechterGemeldet } from "./fundamentWaechterStand";
import { normalisiereBeschwerden, sperrtEinheiten } from "./beschwerden";
import type { Level, Race } from "./framework";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { getFundamentEinhaltung } from "./plan";
import {
  ausnahmenFuerWaechter,
  keineHarteVereinbart,
  letzterLeistungstest,
  naechsterQualitaetstag,
  QUALITAETS_MELDUNG,
  QUALITAETS_WAECHTER_FENSTER,
  QUALITAETS_WAECHTER_TAGE,
  qualitaetsMeldungText,
  qualitaetsWaechterAus,
} from "./qualitaetsWaechter";
import { reizVerlauf } from "./reiz";
import { ladeReizDaten } from "./reizDatenLaden";
import type { RennserieMarker } from "./rennserie";
import { normalisiereSkelett } from "./skeleton";
import { zonenTeile, zurichDayKey } from "./time";
import { LAST_ZEILEN } from "./trainingLoad";
import { wiedereinstiegAus } from "./wiedereinstieg";

export async function pflegeQualitaetsWaechter(
  userId: string,
  a: {
    profile: AthleteProfile;
    heute: string;
    belastungsWarnung: boolean;
    aktivitaeten?: Awaited<ReturnType<typeof getActivities>>;
    races: readonly Race[];
    rennserien: readonly RennserieMarker[];
    /** Die Planzeilen ab heute — fuer den Satz "im Plan steht die naechste am …". */
    plan: readonly { date: string; title: string; sessionTyp?: string | null }[];
  },
): Promise<string | null> {
  try {
    const { profile, heute } = a;
    if (!profile.setupCompletedAt) return null;
    const aktivitaeten = a.aktivitaeten ?? (await getActivities(userId, LAST_ZEILEN));
    const einheiten = mergeDuplicateActivities(aktivitaeten, profile.sourcePriority ?? undefined);
    const [einhaltung, reizDaten, krankheit] = await Promise.all([
      getFundamentEinhaltung(userId, aktivitaeten, heute),
      ladeReizDaten(userId, profile.performanceSettings, heute, profile.sourcePriority),
      ladeKrankheitsLage(userId, heute).catch(() => null),
    ]);
    const fundament = fundamentSteuerungAus({
      eintrag: profile.fundament ?? null,
      level: profile.level as Level,
      setupAm: zurichDayKey(profile.setupCompletedAt),
      heute,
    });
    const w = qualitaetsWaechterAus({
      verlauf: reizDaten
        ? reizVerlauf({
            daten: reizDaten.zeilen,
            plan: einhaltung ?? undefined,
            schwellen: reizDaten.schwellen,
            heute,
            fensterTage: QUALITAETS_WAECHTER_FENSTER,
            hauptSport: profile.sport,
            ersteEinheit: reizDaten.ersteEinheit,
            ohnePauseBis: profile.fundament?.ohnePauseBis ?? null,
          })
        : null,
      heute,
      letzterTest: letzterLeistungstest(einhaltung, heute),
      ausnahmen: ausnahmenFuerWaechter({
        memberSince: profile.memberSince,
        level: fundament.zyklusLevel,
        races: a.races,
        rennserien: a.rennserien,
        heute,
        beschwerden: normalisiereBeschwerden(profile.beschwerden),
      }),
      krank: krankheit != null && krankheit.zustand !== "frei",
      pause: wiedereinstiegAus(einheiten.map((e) => e.date), heute, profile.fundament?.ohnePauseBis ?? null).lage !== "keiner",
      beschwerde: sperrtEinheiten(profile.beschwerden, heute),
      belastungsWarnung: a.belastungsWarnung,
      fundament: fundament.laeuft,
      level: profile.level,
      sport: profile.sport,
      keineHarte: keineHarteVereinbart(normalisiereSkelett(profile.trainingSkeleton), heute),
    });

    if (!w.aktiv) {
      // Wieder ein Reiz (oder die Tage davor waren eine Luecke in der Aufzeichnung): der Anlass ist vorbei,
      // ein spaeterer darf neu melden. Bei Krankheit,
      // Pause oder Belastung bleibt die Meldung stehen — sonst kaeme sie nach ein paar Tagen doppelt.
      const wiederReiz = w.schweigtWeil == null && w.tageOhne != null && w.tageOhne <= QUALITAETS_WAECHTER_TAGE;
      if (wiederReiz && (await wurdeGesendet(userId, QUALITAETS_MELDUNG.kind, QUALITAETS_MELDUNG.dedupKey))) {
        await releaseNotification(userId, QUALITAETS_MELDUNG.kind, QUALITAETS_MELDUNG.dedupKey);
        return `Qualitaets-Waechter zurueckgesetzt (${w.letzterReiz ? "wieder ein Reiz" : "kein Anlass mehr"})`;
      }
      return null;
    }
    if (await wurdeGesendet(userId, QUALITAETS_MELDUNG.kind, QUALITAETS_MELDUNG.dedupKey)) return null;
    // «Seit ueber zwoelf Wochen kein Reiz» (R-86) sagt dasselbe schon. Der Planlauf prueft beide nacheinander,
    // und am 28.12.2026 gingen sie in derselben Sekunde an dieselbe Person.
    if (await waechterGemeldet(userId)) return null;
    // Ein fester Text von sich aus: nur tagsueber. Der Planlauf kommt um 04:30, 12:30 und
    // 20:30 (Winterzeit) — die Meldung kommt damit am Mittag, wie die Abklaerung bei Beschwerden.
    const minute = zonenTeile(Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return `Qualitaets-Waechter: seit ${w.tageOhne} Tagen kein Reiz, Meldung wartet aufs Tagesfenster (8–20 Uhr)`;
    const darf = await darfProaktiv(userId, "qualitaet-waechter");
    if (!darf.erlaubt) return `Qualitaets-Waechter ausgesetzt (${darf.nachricht ?? "nicht erlaubt"})`;
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    const r = await meldeAthleten(userId, {
      ...QUALITAETS_MELDUNG,
      text: qualitaetsMeldungText(w, naechsterQualitaetstag(a.plan, heute), datumLang),
    });
    return `Qualitaets-Waechter gemeldet: seit ${w.tageOhne} Tagen kein Reiz (${r.status})`;
  } catch (err) {
    console.error(`Qualitaets-Waechter ${userId}:`, err);
    return null;
  }
}
