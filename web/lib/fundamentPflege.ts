// Die Planpflege der Fundamentphase — der EINZIGE Weg, auf dem die Phase von selbst
// beginnt, endet oder einen Entscheid vermerkt. Laeuft im naechtlichen Planlauf
// (app/api/cron/plan-review) VOR der Planung, damit Neuaufbau und Wochenplanung schon
// den neuen Stand sehen.
//
// ── WAS SIE TUT ─────────────────────────────────────────────────────────────
// Sie rechnet die Lage (lib/fundament.ts fundamentLage) und fuehrt deren `aktion`
// aus — mehr nicht:
//   beginnen            eine lange Pause nach dem Kontostart (Entscheid 2)
//   beenden             alle Kriterien erfuellt, oder der Entscheid blieb 14 Tage
//                       ohne begruendete Verlaengerung; beim Einsteiger wird das
//                       Level Amateur (Entscheid 1)
//   entscheid-vermerken ab heute laeuft die Frist von 14 Tagen (Entscheid 3, 5)
// Dazu der Waechter (R-86): eine Meldung je Anlass — "aktiv" wird freigegeben,
// sobald wieder ein Reiz kommt, dann kann ein spaeterer Anlass neu melden.
//
// Jede Aenderung geht durch updateAthleteProfile (der einzige Schreibweg; die Phase
// ist dort planungsrelevant, der Planlauf plant danach neu). Meldungen gehen ohne
// Modell ueber meldeAthleten mit festem Kernsatz (lib/zustandstexte.ts), einmal je
// Anlass (sent_notifications).
//
// ── WAS SIE NICHT TUT ───────────────────────────────────────────────────────
// In einer Abo-Pause und nach abgelaufener Probezeit nichts — "ausgesetzt", nie ein
// Fehler (CLAUDE.md, Probezeit): sonst endete eine Phase, waehrend der Athlet gar
// nicht trainieren konnte, und eine Meldung ginge an jemanden, der den Coach
// pausiert hat. Sie wirft nie.

import type { AthleteProfile } from "./repo";
import { addCoachMessage, getActivities, getHealthMetrics, releaseNotification, updateAthleteProfile, wurdeGesendet } from "./repo";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { darfProaktiv } from "./budget";
import { endeBedingung, fundamentLage, naechstePruefung, waechterAus, WAECHTER_WOCHEN, type FundamentLage, type Waechter } from "./fundament";
import { meldeAthleten } from "./athletenMeldung";
import { getFundamentEinhaltung } from "./plan";
import { reizVerlauf } from "./reiz";
import { ladeReizDaten } from "./reizDatenLaden";
import { krankheitsTage } from "./krankheit";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { sichtbareSchwellen } from "./thresholds";
import { LAST_ZEILEN } from "./trainingLoad";
import { shiftIsoDate, zurichDayKey } from "./time";
import { OHNE_INTENSITAET_TAGE, wiedereinstiegAus } from "./wiedereinstieg";
import { fundamentMeldung } from "./zustandstexte";
import { datumLang } from "./freischaltung";
import { WAECHTER_MELDUNG } from "./fundamentWaechterStand";
export { WAECHTER_MELDUNG };
import type { Level } from "./framework";


/** Gesundheitsdaten fuer die Pflege: das Fenster der Kriterien (5 Wochen) und drei Tage danach. */
const GESUNDHEIT_TAGE = 40;

export type PflegeErgebnis = {
  /** Wurde das Profil geaendert (Phase begonnen, beendet, Entscheid vermerkt)? */
  geaendert: boolean;
  /** Ausgesetzt (Abo-Pause, Probezeit) — kein Fehler. */
  ausgesetzt: boolean;
  /** Was geschah, fuer das Protokoll des Laufs. null = nichts. */
  text: string | null;
};

/**
 * Pflegt die Fundamentphase EINES Athleten. `belastungsWarnung`: das Ueberlastungs-
 * Urteil des Laufs (REDUZIEREN) — dann schweigt der Waechter (11.4: "bei
 * unauffaelligen Signalen").
 */
export async function pflegeFundament(
  userId: string,
  a: { profile: AthleteProfile; heute: string; belastungsWarnung: boolean; aktivitaeten?: Awaited<ReturnType<typeof getActivities>> },
): Promise<PflegeErgebnis> {
  const ergebnis: PflegeErgebnis = { geaendert: false, ausgesetzt: false, text: null };
  try {
    const darf = await darfProaktiv(userId, "fundament");
    if (!darf.erlaubt) return { ...ergebnis, ausgesetzt: true, text: darf.nachricht ?? "Fundamentphase ausgesetzt" };

    const { profile, heute } = a;
    // Ohne abgeschlossene Einrichtung gibt es nichts zu pflegen: die Phase eines
    // Einsteigers beginnt mit dem Abschluss.
    if (!profile.setupCompletedAt) return ergebnis;

    const aktivitaeten = a.aktivitaeten ?? (await getActivities(userId, LAST_ZEILEN));
    const einheiten = mergeDuplicateActivities(aktivitaeten, profile.sourcePriority ?? undefined);
    const [einhaltung, reizDaten, gesundheit, krankheit] = await Promise.all([
      getFundamentEinhaltung(userId, aktivitaeten, heute),
      ladeReizDaten(userId, profile.performanceSettings, heute, profile.sourcePriority),
      // Ueber das Fenster der Kriterien und drei Tage danach (Kriterium 3: "ohne
      // Krankheitswarnung danach").
      getHealthMetrics(userId, GESUNDHEIT_TAGE).catch(() => []),
      // Fuer den Waechter: ist heute noch etwas offen?
      ladeKrankheitsLage(userId, heute).catch(() => null),
    ]);
    const lage: FundamentLage = fundamentLage({
      eintrag: profile.fundament ?? null,
      level: profile.level as Level,
      sport: profile.sport,
      setupAm: zurichDayKey(profile.setupCompletedAt),
      heute,
      trainingsTage: einheiten.map((e) => e.date),
      einhaltung,
      einheiten,
      reizDaten: reizDaten?.zeilen ?? null,
      settings: sichtbareSchwellen(profile.performanceSettings),
      krankTage: krankheitsTage(gesundheit),
    });
    const protokoll: string[] = [];
    // Die Meldung ist Teil des Uebergangs (Entscheid 1a: "der Coach kuendigt es an").
    // Scheitert die Zustellung, ist der Zustand schon geschrieben und der naechste Lauf
    // hat keine Aktion mehr — dann steht sie wenigstens im Chat, den auch der Kontext
    // jedes Gespraechs liest (Pruefer-Befund 11.11.2026).
    const melde = async (m: { kind: string; dedupKey: string; text: string }) => {
      const r = await meldeAthleten(userId, m);
      if (r.status === "fehler") {
        await addCoachMessage(userId, "assistant", m.text).catch((err) => console.error(`Fundamentphase ${userId}: Meldung auch im Chat gescheitert:`, err));
        protokoll.push(`${m.kind} nicht zugestellt (${r.grund}) — steht im Chat`);
      }
      return r;
    };

    // ── 1. Die Aktion der Lage ────────────────────────────────────────────
    const aktion = lage.aktion;
    if (aktion?.art === "beginnen") {
      const eintrag = { art: "wiedereinstieg" as const, beginn: aktion.beginn, quelle: "daten" as const, pauseWochen: aktion.pauseWochen };
      await updateAthleteProfile(userId, { fundament: eintrag });
      ergebnis.geaendert = true;
      protokoll.push(`Fundamentphase begonnen (Wiedereinstieg nach ${aktion.pauseWochen} Wochen Pause, ab ${aktion.beginn})`);
      // Die zwei lockeren Wochen zaehlen ab der Rueckkehr — liegen sie schon hinter ihm,
      // sagt die Meldung sie nicht mehr an.
      const lockerBis = shiftIsoDate(aktion.beginn, OHNE_INTENSITAET_TAGE - 1);
      await melde({
        kind: "fundament-beginn",
        dedupKey: aktion.beginn,
        text: fundamentMeldung("fundament-beginn", {
          art: "wiedereinstieg",
          pauseWochen: aktion.pauseWochen,
          lockerBisText: heute <= lockerBis ? datumLang(lockerBis) : undefined,
          ende: { bedingung: endeBedingung("wiedereinstieg", a.profile.sport), pruefungText: datumLang(naechstePruefung(eintrag, heute)) },
        }),
      });
    } else if (aktion?.art === "beenden" && lage.eintrag) {
      const einsteiger = lage.eintrag.art === "einsteiger";
      await updateAthleteProfile(userId, {
        fundament: { ...lage.eintrag, ende: { am: heute, grund: aktion.grund } },
        ...(einsteiger ? { level: "amateur" as Level } : {}),
      });
      ergebnis.geaendert = true;
      protokoll.push(`Fundamentphase beendet (${aktion.grund})${einsteiger ? ", Level jetzt Amateur" : ""}`);
      await melde({
        kind: "fundament-ende",
        dedupKey: lage.eintrag.beginn,
        text: fundamentMeldung("fundament-ende", { art: lage.eintrag.art, grund: aktion.grund }),
      });
    } else if (aktion?.art === "entscheid-vermerken" && lage.eintrag) {
      await updateAthleteProfile(userId, { fundament: { ...lage.eintrag, entscheid: { seit: heute, grund: aktion.grund } } });
      ergebnis.geaendert = true;
      protokoll.push(`Entscheid zur Fundamentphase faellig (${aktion.grund})`);
      await melde({
        kind: "fundament-entscheid",
        dedupKey: `${lage.eintrag.beginn}:${heute}`,
        text: fundamentMeldung("fundament-entscheid", {
          art: lage.eintrag.art,
          grund: aktion.grund,
          woche: lage.woche,
          endetAmText: lage.entscheid ? datumLang(lage.entscheid.endetAm) : undefined,
        }),
      });
    }

    // ── 2. Der Waechter ───────────────────────────────────────────────────
    const waechter: Waechter = waechterAus({
      verlauf: reizDaten
        ? reizVerlauf({
            daten: reizDaten.zeilen,
            plan: einhaltung ?? undefined,
            schwellen: reizDaten.schwellen,
            heute,
            fensterTage: WAECHTER_WOCHEN * 7,
            hauptSport: profile.sport,
            ersteEinheit: reizDaten.ersteEinheit,
            ohnePauseBis: profile.fundament?.ohnePauseBis ?? null,
          })
        : null,
      krank: krankheit != null && krankheit.zustand !== "frei",
      pause: wiedereinstiegAus(einheiten.map((e) => e.date), heute, profile.fundament?.ohnePauseBis ?? null).lage !== "keiner",
      belastungsWarnung: a.belastungsWarnung,
      verlaengert: lage.verlaengertBis != null,
    });
    if (waechter.aktiv) {
      const r = await meldeAthleten(userId, {
        ...WAECHTER_MELDUNG,
        text: fundamentMeldung("fundament-waechter", { art: lage.eintrag?.art ?? "wiedereinstieg", phaseLaeuft: lage.laeuft && lage.eintrag != null }),
      });
      if (r.status !== "schon-gesendet") protokoll.push(`Waechter gemeldet (${r.status})`);
    } else if ((waechter.letzterReiz || lage.verlaengertBis != null || waechter.ausLuecke) && (await wurdeGesendet(userId, WAECHTER_MELDUNG.kind, WAECHTER_MELDUNG.dedupKey))) {
      // Ein Reiz ist wieder da, Coach und Athlet haben die Phase begruendet verlaengert
      // (eine bewusste Abmachung), oder die Zeit ohne Reiz war nur eine Luecke in der
      // Aufzeichnung: dieser Anlass ist vorbei, /plan zeigt ihn
      // nicht weiter, und ein spaeterer darf neu melden. Bei Krankheit, Pause oder
      // Belastung bleibt er stehen: der Satz stimmt weiter, und eine Freigabe schickte
      // ihn nach ein paar Tagen ein zweites Mal.
      await releaseNotification(userId, WAECHTER_MELDUNG.kind, WAECHTER_MELDUNG.dedupKey);
      protokoll.push(`Waechter zurueckgesetzt (${waechter.letzterReiz ? "wieder ein Reiz" : waechter.ausLuecke ? "Luecke in der Aufzeichnung" : "begruendet verlaengert"})`);
    }

    ergebnis.text = protokoll.length > 0 ? protokoll.join("; ") : null;
    return ergebnis;
  } catch (err) {
    console.error(`Fundamentphase fuer ${userId} nicht gepflegt:`, err);
    return { ...ergebnis, text: `Fundamentphase nicht gepflegt: ${err instanceof Error ? err.message : String(err)}` };
  }
}
