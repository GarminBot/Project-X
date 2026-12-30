// Der Ablauf der kleinen Umplanung (lib/umplanung.ts): entscheiden, fragen, pruefen, schreiben.
//
// Gerufen wird er nur aus lib/plan.ts (neuplanungAusfuehren), nach dem Laden und hinter derselben Sperre
// wie jeder Neuaufbau. `null` heisst: das ist Sache des Neuaufbaus, und der laeuft danach weiter.

import { darfProaktiv } from "./budget";
import { frameworkDocFuerPlanung } from "./frameworkDoc";
import { schluesselVorhanden } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { strukturierterAufruf } from "./llm/strukturiert";
import { ladeGemeinsameTermine } from "./partnerRepo";
import { planAuswahlAus } from "./planAuswahl";
import { PLAN_SCHEMA, planSystemRahmen, type ExtractedWorkout } from "./phasePlan";
import {
  baueLage,
  getHeuteErledigt,
  getPlanAdherence,
  HOHE_DICHTE_EINHEITEN,
  recordRegenerationOutcome,
  SCHREIBRESERVE_MS,
  vermerkeUmplanung,
  wendePlanAn,
  type PlanEingaben,
  type PlanRegenerationResult,
} from "./plan";
import { mitStimmigerDauer } from "./planDauer";
import { zuletztGeplantAm } from "./planFenster";
import { leseVerbrauch } from "./pricing";
import { currentTimeZurich, shiftIsoDate, wochenMontag } from "./time";
import {
  aenderbareZeilen,
  alsVorschlag,
  festeZeilen,
  fuehreZusammen,
  harteFielAus,
  KAPITEL_BESCHWERDE,
  KAPITEL_IMMER,
  KAPITEL_MX,
  kapitelAuszug,
  besser,
  type Gezaehlt,
  nochEinVersuch,
  offeneTage,
  schlankerKontext,
  umplanungsAnlaesse,
  umplanungsFrage,
  umplanungsKorrektur,
  umplanungSystem,
  umplanungsWeg,
  wirklichGeaendert,
} from "./umplanung";

/** Das Etikett in api_usage: ein eigenes Budget und eine eigene Zeile auf /admin/technik (lib/kontextBudget.ts). */
const ETIKETT = "umplanung";

/** Nur die Zeilen: Phase und Ausblick gehoeren der Wochenplanung. */
const UMPLANUNG_SCHEMA = {
  type: "object",
  properties: { workouts: PLAN_SCHEMA.properties.workouts },
  required: ["workouts"],
  additionalProperties: false,
} as const;

/** Frist eines Aufrufs. Die Antwort ist kurz; was laenger dauert, haengt beim Anbieter. */
const FRIST_MS = 150_000;
/** Darunter beginnt kein Aufruf mehr: er endete im Beil der Function. */
const MIN_FRIST_MS = 30_000;

type Antwort = { ok: true; tage: ExtractedWorkout[] } | { ok: false; error: string };

/** Ein Aufruf. Wiederholt wird einmal, und nur, wenn nichts Lesbares ankam (Aussetzer des Anbieters). */
async function frage(e: {
  userId: string;
  system: string;
  text: string;
  model: string;
  maxTokens: number;
  reasoning?: "low" | "medium" | "high";
  /** Wann spaetestens Schluss ist (ms seit Epoche), damit das Schreiben noch Platz hat. */
  bis: number;
}): Promise<Antwort> {
  let letzter = "Zu wenig Zeit fuer die Umplanung in dieser Runde.";
  for (let nr = 1; nr <= 2; nr++) {
    const frist = Math.min(FRIST_MS, e.bis - Date.now());
    if (frist < MIN_FRIST_MS) break;
    const uhr = new AbortController();
    const t0 = Date.now();
    const timer = setTimeout(() => uhr.abort(), frist);
    try {
      const antwort = await strukturierterAufruf({
        userId: e.userId,
        label: ETIKETT,
        model: e.model,
        maxTokens: e.maxTokens,
        ...(e.reasoning ? { reasoningEffort: e.reasoning, denkenAn: true } : {}),
        system: e.system,
        schema: UMPLANUNG_SCHEMA,
        inhalt: [{ art: "text", text: e.text }],
        signal: uhr.signal,
      });
      const v = leseVerbrauch(antwort.usage);
      console.log(`Umplanung ${e.userId}: ${Date.now() - t0} ms, stop=${antwort.stopReason}, in=${v.ein} aus Zwischenspeicher=${v.cacheGelesen} out=${v.aus} denken=${v.denken ?? 0}`);
      if (antwort.stopReason === "refusal") return { ok: false, error: "Die Verarbeitung wurde abgelehnt." };
      const roh = antwort.text.trim();
      if (!roh) {
        // Am Deckel abgeschnitten, bevor Text entstand: ein zweiter Anlauf bezahlte dieselbe Ursache noch einmal.
        if (antwort.stopReason === "max_tokens") return { ok: false, error: "Die Antwort wurde am Token-Limit abgeschnitten, bevor die Woche geschrieben war." };
        letzter = "Es kam keine Antwort an.";
        continue;
      }
      try {
        const tage = (JSON.parse(roh) as { workouts?: ExtractedWorkout[] }).workouts;
        // Eine leere Liste ist eine Antwort: die Woche bleibt.
        return Array.isArray(tage) ? { ok: true, tage: tage.map(mitStimmigerDauer) } : { ok: false, error: "Die Antwort nennt keine Tage." };
      } catch (err) {
        console.error(`Umplanung ${e.userId}: Antwort nicht als JSON lesbar (stop=${antwort.stopReason}, ${roh.length} Zeichen):`, err);
        return { ok: false, error: `Antwort konnte nicht gelesen werden (stop_reason=${antwort.stopReason}).` };
      }
    } catch (err) {
      console.error(`Umplanung ${e.userId}: Aufruf nach ${Date.now() - t0} ms gescheitert:`, err);
      letzter = uhr.signal.aborted ? `Die Umplanung hat laenger als ${Math.round(frist / 1000)} Sekunden gebraucht und wurde abgebrochen.` : err instanceof Error ? err.message : "Unbekannter Fehler bei der Umplanung.";
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: letzter };
}

export async function kleineUmplanung(e: {
  userId: string;
  eingaben: PlanEingaben;
  today: string;
  forcePush: boolean;
  source: string;
  budgetEndetUm?: number;
}): Promise<PlanRegenerationResult | null> {
  const { userId, eingaben, today } = e;
  const { profile, activities, oldWorkouts, stand } = eingaben;
  // Nur ein Plan, den der Coach gebaut hat, laesst sich anpassen: der Standardplan ist keiner.
  const anker = profile.planLastRegeneratedAt;
  if (!anker || !profile.planPhaseLabel) return null;
  const letzterPlantag = oldWorkouts.reduce((m, w) => (w.date > m ? w.date : m), "");
  if (letzterPlantag < today) return null;

  const [einhaltung, heuteErledigt, termine] = await Promise.all([
    getPlanAdherence(userId, activities, today),
    getHeuteErledigt(userId, activities, today),
    ladeGemeinsameTermine(userId, today, letzterPlantag),
  ]);
  const montag = wochenMontag(today);
  const einheiten = oldWorkouts.filter((w) => w.date >= montag && w.date <= shiftIsoDate(montag, 6) && w.sessionTyp !== "ruhe" && !/ruhetag/i.test(w.title)).length;
  const weg = umplanungsWeg({
    anlaesse: umplanungsAnlaesse({
      heute: today,
      zuletzt: zuletztGeplantAm(profile),
      einhaltung,
      hoheDichte: einheiten >= HOHE_DICHTE_EINHEITEN,
      termine,
      verfuegbarkeit: profile.verfuegbarkeit,
      beschwerden: profile.beschwerden,
    }),
    jetzt: stand,
    heute: today,
    stunde: currentTimeZurich().hour,
    anker,
    heuteErledigt: heuteErledigt.length > 0,
  });
  if (weg.weg === "voll") {
    console.log(`Umplanung ${userId}: Neuaufbau statt kleiner Umplanung — ${weg.grund}.`);
    return null;
  }
  // Vermerkt wird auch ohne Aenderung: der Anlass ist angesehen und stoesst nicht noch einmal an.
  const bleibt = async (grund: string, gefragt = false): Promise<PlanRegenerationResult> => {
    console.log(`Umplanung ${userId}: der Plan bleibt — ${grund}.`);
    await vermerkeUmplanung(userId, stand);
    return gefragt ? { ok: true } : { ok: true, ohneModell: true };
  };
  if (weg.weg === "keiner") return bleibt(weg.grund);

  const { fenster, anlaesse } = weg;
  const stehend = aenderbareZeilen(oldWorkouts, fenster);
  // Kein Plan in dieser Woche: das ist keine Anpassung, sondern eine Planung.
  if (!oldWorkouts.some((w) => w.date >= fenster.von && w.date <= fenster.bis)) return null;
  const offen = offeneTage(oldWorkouts, fenster);
  if (offen.size === 0) return bleibt("jeder Tag dieser Woche ist vereinbart");

  // Dieselbe Notbremse und dasselbe Modell wie der Neuaufbau: es ist dieselbe Aufgabe, nur kleiner.
  const budget = await darfProaktiv(userId, "plan");
  if (!budget.erlaubt) {
    console.warn(`Umplanung fuer ${userId} ausgesetzt: ${budget.nachricht}`);
    return { ok: false, ausgesetzt: true, error: budget.nachricht ?? "Budget aufgebraucht." };
  }
  const { context, zaehlend } = await baueLage(userId, eingaben, fenster, today, festeZeilen(oldWorkouts, fenster));
  const bisher = stehend.map(alsVorschlag);
  const mitUntergrenze = harteFielAus(anlaesse, oldWorkouts);
  const zaehle = (tage: ExtractedWorkout[]): Gezaehlt => {
    const fest = zaehlend({ workouts: tage }, { ohneKatalog: true });
    return { fest, alle: mitUntergrenze ? zaehlend({ workouts: tage }) : fest };
  };
  const vorher = zaehle(bisher);

  const wahl = await routeFuerAthlet(userId, "plan", budget.budget, { fremdErlaubt: true });
  if (!schluesselVorhanden(wahl.model)) return { ok: false, error: `Kein API-Schluessel fuer ${wahl.model} konfiguriert.` };
  const system = umplanungSystem(
    planSystemRahmen(planAuswahlAus(context)),
    kapitelAuszug(frameworkDocFuerPlanung(), [
      ...KAPITEL_IMMER,
      ...(anlaesse.some((a) => a.art === "beschwerde") ? KAPITEL_BESCHWERDE : []),
      ...(profile.sport === "mx" ? KAPITEL_MX : []),
    ]),
  );
  const text = umplanungsFrage({ kontext: schlankerKontext(context, today), heute: today, fenster, zeilen: oldWorkouts, einhaltung, anlaesse, verstoesse: vorher.alle });
  const bis = (e.budgetEndetUm ?? Date.now() + 2 * FRIST_MS + SCHREIBRESERVE_MS) - SCHREIBRESERVE_MS;
  const aufruf = (inhalt: string) =>
    frage({ userId, system, text: inhalt, model: wahl.model, maxTokens: wahl.maxTokens, reasoning: wahl.reasoning || undefined, bis });

  const erste = await aufruf(text);
  if (!erste.ok) {
    await recordRegenerationOutcome(userId, erste.error);
    return erste;
  }
  const werte = (antwort: ExtractedWorkout[]) => {
    const tage = wirklichGeaendert(bisher, antwort, offen);
    return { tage, gezaehlt: zaehle(fuehreZusammen(bisher, tage)) };
  };
  let bester = werte(erste.tage);
  if (nochEinVersuch(vorher, bester.gezaehlt)) {
    const { alle } = bester.gezaehlt;
    console.warn(`Umplanung ${userId}: Vorschlag verletzt ${alle.length} Vorgabe(n) (vorher ${vorher.alle.length}), zweiter Versuch. ${alle.join(" | ")}`);
    const zweite = await aufruf(text + umplanungsKorrektur(bester.tage, alle));
    if (zweite.ok) {
      const danach = werte(zweite.tage);
      const nehmen = besser(danach.gezaehlt, bester.gezaehlt);
      console.log(`Umplanung ${userId}: zweiter Versuch ${danach.gezaehlt.alle.length} statt ${alle.length} Verstoesse — ${nehmen ? "genommen" : "verworfen"}.`);
      if (nehmen) bester = danach;
    }
  }
  // Schlechter als der Plan, der steht: dann steht er weiter.
  if (bester.gezaehlt.fest.length > vorher.fest.length) return bleibt(`der Vorschlag haette ${bester.gezaehlt.fest.length} statt ${vorher.fest.length} Verstoesse`, true);
  if (bester.tage.length === 0) return bleibt("es braucht keine Aenderung", true);
  console.log(`Umplanung ${userId}: Woche ${fenster.von} bis ${fenster.bis}, geaendert ${[...new Set(bester.tage.map((w) => w.date))].join(", ")}.`);
  return wendePlanAn(userId, { workouts: bester.tage }, e.forcePush, oldWorkouts, fenster, e.source, stand, [...bester.gezaehlt.alle], true);
}
