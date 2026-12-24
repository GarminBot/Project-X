// Schickt EINE Nachricht, wenn lib/alerts.ts einen echten Ausreisser findet.
//
// Die Reihenfolge ist bewusst: erst rechnen (kostenlos), dann entscheiden,
// dann erst das Modell fragen. Ohne Auffälligkeit passiert hier gar nichts —
// keine Tokens, kein Netzwerk. Genau so vom Nutzer gefordert: "einen manuellen
// Check einbauen, welcher stark abweichende Werte erkennt und erst dann eine
// AI-Bot-Nachricht auslöst, damit wir Token sparen können".

import { routeFuerAthlet } from "./llm/modellWahl";
import { schluesselVorhanden } from "./llm/aufruf";
import { darfProaktiv } from "./budget";
import { hatAlarm, type HealthAlert } from "./alerts";
import { loadAthleteState, type AthleteState } from "./engines/state";
import { COACH_PROACTIVE_MAX_TOKENS, kappeAmSatzende, buildAthleteContext, coachSystemBlocks, merkeTokens } from "./coach";
import { namensSatz, stilFuer } from "./coachStil";
import { proaktiveWerkzeugRunde, PROAKTIV_WERKZEUG_HINWEIS } from "./proaktivRunde";
import { jungerVerlauf, renderProaktivVerlauf, PROAKTIV_VERLAUF_HINWEIS } from "./proaktivVerlauf";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { getWeather, weatherToText } from "./weather";
import { addCoachMessage, claimNotification, confirmNotification, releaseNotification } from "./repo";
import { zeitzoneOderZurich } from "./time";
import { zustellen, zustellwege } from "./deliver";
import { coachQuelle, mitQuelle } from "./coachQuelle";
import { vonHeute, wertGenannt, type NachtArt } from "./engines/besprochen";
import { fadenFuerSchreiber } from "./gespraechFuerSchreiber";
import { FORMAT_KURZ } from "./textFormat";
import { antwortZuerst } from "./antwortZuerst";

export type AlertResult =
  | { sent: false; grund: "kein-alarm" | "kein-messenger" | "schon-gesendet" | "kein-key" | "ausgesetzt" | "besprochen" }
  | { sent: true; alerts: HealthAlert[] }
  | { sent: false; grund: "fehler"; error: string };

/**
 * Hat er diesen Wert in den letzten sechs Stunden schon gehoert (R-141)? Zwei der drei Alarme seit
 * Oktober 2026 kamen im selben Lauf wie der Morgengruss, der dieselben Zahlen nannte. Ein Alarm ohne
 * erkennbaren Messwert gilt nie als besprochen: im Zweifel wird gewarnt.
 */
export function alarmBesprochen(a: Pick<HealthAlert, "key">, s: Pick<AthleteState, "healthDays" | "verlauf">, jetzt: Date, zone: string): boolean {
  const m = /^(rhr|hrv)\b.*?(\d{4}-\d{2}-\d{2})/.exec(a.key);
  const tag = m && s.healthDays.find((h) => h.date === m[2]);
  if (!m || !tag) return false;
  const [art, wert]: [NachtArt, number | null] = m[1] === "rhr" ? ["ruhepuls", tag.restingHr] : ["hrv", tag.hrv];
  return wert != null && wertGenannt(vonHeute(s.verlauf, jetzt, zone), art, wert, jetzt);
}

/**
 * `state` durchreichen, wenn der Aufrufer den Tresor-Zustand ohnehin schon
 * geladen hat (lib/proactive.ts tut das). Spart nicht nur Abfragen: die
 * Alarmliste kommt dann garantiert aus DERSELBEN Rechnung wie die, die auf
 * /admin und in der Decision Engine steht. Vorher wurde sie hier ein zweites
 * Mal erzeugt — mit dem Risiko, dass beide Seiten unterschiedlich urteilen.
 */
export async function checkHealthAlerts(userId: string, state?: AthleteState): Promise<AlertResult> {
  // Ohne mitgegebenen Zustand wird er hier geladen, statt die Alarme ein zweites Mal zu rechnen: er kennt
  // den Tag des Athleten in seiner Zone und die Regel zur unvollstaendigen Nacht (R-143).
  const s = state ?? (await loadAthleteState(userId));
  const { alerts } = s;

  // DER Punkt der ganzen Datei: ohne Alarm endet es hier — kein Modellaufruf.
  if (!hatAlarm(alerts)) return { sent: false, grund: "kein-alarm" };

  const alarme = alerts.filter((a) => a.level === "alarm");
  if (alarme.every((a) => alarmBesprochen(a, s, new Date(), zeitzoneOderZurich(s.profile.timezone)))) return { sent: false, grund: "besprochen" };
  // ── EIN Alarm pro Tag, nicht einer pro Alarm-KOMBINATION ─────────────────
  //
  // Der Schluessel war vorher die Verkettung aller ausgeloesten Alarme
  // (`alarme.map(a => a.key).join("|")`). Der aendert sich aber im Lauf des
  // Tages: morgens greift nur die HRV-Regel, mittags kommt der Ruhepuls dazu.
  // Jede neue Kombination ist ein neuer Schluessel, gewinnt eine neue
  // Reservierung und erzeugt eine weitere Nachricht — bei zwei Alarmarten also
  // bis zu vier am selben Tag, alle im Kern ueber dasselbe Thema
  // ("dein Ruhepuls ist erhoeht"), jeweils mit einem Detail mehr.
  //
  // Der Tag ist die richtige Einheit: einmal gewarnt ist gewarnt. Alles
  // Weitere steht ohnehin im Morgengruss und im Chat-Kontext.
  const tag = alarme[0]?.key.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? new Date().toISOString().slice(0, 10);
  const schluessel = `tag-${tag}`;

  // Vor dem Modellaufruf: kann die Nachricht ueberhaupt jemanden erreichen?
  // Ein verknuepfter Messenger ohne serverseitigen Token kann es nicht — und
  // ohne diese Pruefung wuerde bei jedem Tick ein Aufruf bezahlt, den niemand
  // je zu sehen bekommt.
  const wege = await zustellwege(userId);
  if (!wege.moeglich) return { sent: false, grund: "kein-messenger" };

  // Reservierung in der DATENBANK, nicht im Prozessspeicher.
  //
  // Vorher stand hier ein Set — das sieht nur die eigene Invocation. Live
  // belegt: zwei gleichzeitig laufende Hintergrund-Läufe schickten dieselbe
  // Alarm-Nachricht in DERSELBEN Sekunde (05:04:15), weil keiner der beiden
  // Prozesse vom anderen wusste.
  // Budget-Lage VOR der Reservierung holen: eine Absage darf den Tag nicht
  // verbrennen. "alert" steht in budget.ts auf der GESCHUETZT-Liste — ein
  // Gesundheitsalarm wird nie wegen Budget unterdrueckt, er wird hoechstens
  // auf Haiku heruntergestuft. Das regelt darfProaktiv selbst: fuer "alert" sagt
  // es nur noch nein, wenn die Probezeit abgelaufen oder das Abo pausiert ist
  // (Entscheid 07.09.2026, die Sperre steht VOR der Ausnahme). Bis zum 16.11.2026
  // wurde `erlaubt` hier trotzdem nicht geprueft: ein Athlet bekam sechs Tage nach
  // dem Ende seiner Probezeit einen Alarm mit Rueckfrage, die der gesperrte Chat
  // nicht mehr beantwortet, und der Alarm baute seinen Plan um.
  const entscheid = await darfProaktiv(userId, "alert");
  if (!entscheid.erlaubt) return { sent: false, grund: "ausgesetzt" };
  // fremdErlaubt: laeuft ueber frageModell.
  const routing = await routeFuerAthlet(userId, "proaktiv-kurz", entscheid.budget, { fremdErlaubt: true });
  // Erst NACH der Modellwahl pruefbar, welcher Schluessel gebraucht wird —
  // aber noch VOR der Reservierung, sonst verbrennt eine Absage den Tag.
  if (!schluesselVorhanden(routing.model)) return { sent: false, grund: "kein-key" };

  if (!(await claimNotification(userId, "alert", schluessel))) {
    return { sent: false, grund: "schon-gesendet" };
  }

  try {
    const { profile, activities, races, memory, healthDays, zyklusTage } = s;
    const zyklusMarker = s.zyklusMarker;
    const ext = {
      plan: s.plan,
      roughPlan: s.roughPlan,
      macroOutlook: s.macroOutlook,
      isCustom: s.planIsCustom,
      source: s.planSource,
      roughIsCustom: s.planRoughIsCustom,
      customCoverageUntil: s.planCoverageUntil,
      currentPhase: s.currentPhase,
    };
    const adherence = s.adherence;
    // Die vier Gedaechtnis-Regler von /admin. Weiter oben wird cfg nur INNERHALB
    // der Alarm-Ermittlung geladen; hier steht es ausserhalb, und ohne
    // Durchreichen griffen die Funktionsvorgaben aus lib/engines/memory.ts
    // statt der Einstellung.
    const cfg = s.settings;

    // Kontext-Paritaet mit Morgengruss und Post-Workout: Garmin-Kennzahlen,
    // heutige Mahlzeiten (aus dem bereits geladenen Zustand), Wetter und
    // Kalender fehlten hier — der Alarm urteilte ueber die Nacht, ohne die
    // Kennzahlen der Uhr zu sehen. Wetter und Kalender sind entbehrlich und
    // duerfen einzeln scheitern.
    // Aus dem Zustand — er ist die eine Ladung je Phase, siehe loadAthleteState.
    const garmin = s.garmin;
    let weather: string | undefined;
    try {
      weather = weatherToText(await getWeather(profile.city));
    } catch {
      /* entbehrlich */
    }
    let kalender: Awaited<ReturnType<typeof ladeKalenderFuerKontext>> = null;
    try {
      kalender = await ladeKalenderFuerKontext(userId, profile.timezone);
    } catch {
      /* entbehrlich */
    }

    // Was zuletzt besprochen wurde. Ohne das meldete der Alarm einen
    // auffaelligen Wert als raetselhaft, obwohl der Athlet die Ursache
    // Minuten vorher selbst genannt hatte (lib/proaktivVerlauf.ts).
    const verlaufBlock = renderProaktivVerlauf(jungerVerlauf(s.verlauf), profile.timezone);
    const fadenBlock = fadenFuerSchreiber({ verlauf: s.verlauf, einheiten: activities, tage: healthDays, profil: profile, geplant: s.geplant, plan: s.plan }, { hinweise: false });

    // Seit dem 30.08. mit der EINEN Werkzeug-Runde (lib/proaktivRunde.ts):
    // ausgerechnet der Kanal, der wegen auffaelliger Erholungswerte feuert,
    // konnte bisher nur schreiben — die Massnahme aus der Ueberlastungs-
    // Pruefung musste er dem Athleten zum Selbermachen ueberlassen.
    const ergebnis = await proaktiveWerkzeugRunde({
      userId,
      label: "alarm",
      alleHinweise: true,
      model: routing.model,
      // Geroutetes Budget mit erprobter Untergrenze (Muster lib/meal.ts) —
      // GLMs Pflicht-Reasoning zaehlt gegen dieselbe Grenze.
      maxTokens: Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS) + 1500,
      thinking: routing.thinking,
      ...(routing.reasoning !== undefined ? { reasoning: routing.reasoning } : {}),
      // Bloecke, nicht String: der Breakpoint auf dem gemeinsamen Teil ist
      // der Grund, warum sich alle proaktiven Pfade einen Cache-Eintrag teilen.
      system: coachSystemBlocks(
        `\n- ${namensSatz(stilFuer(profile))}\n- Dies ist eine kurze Warnmeldung im Messenger. ${FORMAT_KURZ}`,
      ),
      // Kein eigener Breakpoint auf dem Athletenkontext — siehe lib/briefing.ts:
      // ein Aufruf pro Lauf, der naechste fruehestens am naechsten Tag, also
      // lange nach Ablauf jeder Cache-Frist. Der Block wuerde mit Aufschlag
      // geschrieben und nie gelesen.
      messages: [
        {
          role: "user",
          content:
            `<athlete_context>\n${buildAthleteContext({
              profile,
              memory,
              garmin,
              eigenePrognose: null /* bewusst weggelassen: Gesundheitsalarm, es geht um Krankheit und nicht um Wettkampfzeiten */,
              activities,
              healthDays,
              krankheitsVorher: s.krankheitsVorher,
              zyklusTage,
              zyklusMarker,
              races,
              rennserien: s.rennserien,
              plan: ext.plan,
              roughPlan: ext.roughPlan,
              macroOutlook: ext.macroOutlook,
              planIsCustom: ext.isCustom,
              planSource: ext.source,
              planRoughIsCustom: ext.roughIsCustom,
              planCoverageUntil: ext.customCoverageUntil,
              currentPhase: ext.currentPhase,
              adherence,
              weather,
              kalender,
              mealsToday: s.mealsToday,
              geplant: s.geplant,
              mahlzeitenFenster: s.mahlzeitenFenster,
              compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", engineSettings: cfg,
            })}\n</athlete_context>\n\n` +
            (verlaufBlock ? `${verlaufBlock}\n\n` : "") +
            (fadenBlock ? `${fadenBlock}\n\n` : "") +
            `Beim automatischen Abgleich seiner Messwerte ist Folgendes aufgefallen:\n${alarme
              .map((a) => `- ${a.titel}: ${a.detail}`)
              .join("\n")}\n\n` +
            "Melde dich kurz von dir aus. Zwei bis vier Sätze: was auffällt, was das für das heute geplante Training bedeutet (Plan-Block im Kontext), und was er jetzt konkret tun soll. " +
            "Keine Diagnose und keine Panik — ein erhöhter Ruhepuls kann von Krankheit, Alkohol, Hitze, Stress oder schlechtem Schlaf kommen. Frag, wie er sich fühlt, ausser er hat es oben schon gesagt. " +
            `${PROAKTIV_VERLAUF_HINWEIS} ` +
            `${PROAKTIV_WERKZEUG_HINWEIS} ` +
            "Zahlen als Ziffern (45 bpm), korrekte Gross- und Kleinschreibung, Hochdeutsch ohne Dialekt, Schweizer Rechtschreibung heisst nur ss statt ß. " +
            "Kommen mehrere Anzeichen zusammen oder hält es an, empfiehl ärztliche Abklärung.",
        },
      ],
    });

    // Anders als frageModell schreibt die Werkzeug-Runde keine Kostenzeile
    // selbst (chatAufruf bucht nur den Fehlversuch) — merkeTokens uebernimmt
    // DB-Zeile UND /admin-Momentaufnahme, je tatsaechlichem Aufruf.
    for (const a of ergebnis.aufrufe) merkeTokens(userId, "alarm", a.usage, a.model, a.rueckfall);
    const antwort = { text: ergebnis.text, stopReason: ergebnis.stopReason };

    let text = antwort.text;
    // Nie einen halben Satz verschicken (stop_reason max_tokens).
    if (antwort.stopReason === "max_tokens" && text) {
      console.warn(`Alarm-Nachricht ${userId}: abgeschnitten trotz ${COACH_PROACTIVE_MAX_TOKENS} Tokens — am Satzende gekappt.`);
      text = kappeAmSatzende(text);
    }
    if (!text) {
      // Reservierung BEWUSST NICHT freigeben: der Aufruf ist bereits bezahlt,
      // und eine leere Antwort ist so gut wie nie ein Zufall (in Session 37
      // war es systematisch ein zu knappes max_tokens). Freigeben hiesse, dass
      // jeder Hintergrund-Tick denselben teuren Aufruf mit demselben Ergebnis
      // wiederholt — genau der Kostenlauf, der in Session 19 bei drei anderen
      // Jobs behoben wurde. Hier wurde er beim Aufraeumen uebersehen und ist
      // ausserdem der einzige Aufruf, der bei Misserfolg GAR KEINE Spur in der
      // Datenbank hinterlaesst: kein Alarm-Eintrag, keine Coach-Nachricht,
      // nichts — nur eine Zeile in der Anthropic-Abrechnung.
      console.error(`Alarm-Nachricht ${userId}: leere Antwort (stop_reason ${antwort.stopReason}) — Reservierung bleibt, kein zweiter Versuch heute.`);
      return { sent: false, grund: "fehler", error: "Leere Antwort vom Modell." };
    }

    text = mitQuelle(text, coachQuelle({ tage: healthDays.slice(0, 7) }));

    await antwortZuerst(userId);
    try {
      await addCoachMessage(userId, "assistant", text);
    } catch (err) {
      console.error(`Alarm-Nachricht: Speichern fehlgeschlagen für ${userId}:`, err);
    }
    // Wirft nie und wiederholt bis zu dreimal — der Modellaufruf ist bezahlt
    // und die Reservierung steht, ein einzelner Netz-Aussetzer duerfte die
    // Nachricht sonst endgueltig verlieren.
    // Das Ergebnis MUSS ausgewertet werden. Vorher wurde es verworfen und die
    // Funktion meldete bedingungslos `sent: true` — bei blockiertem Bot stand
    // im Versandprotokoll und auf /admin dauerhaft "gesendet", obwohl nie
    // etwas ankam. Und weil Reservierung und Versandbeleg bis eben DIESELBE
    // Zeile waren, war "reserviert" von "zugestellt" gar nicht zu trennen.
    const zustellung = await zustellen(wege, text, `Alarm-Nachricht ${userId}`);
    if (!zustellung.ok) {
      // Reservierung BEWUSST behalten: der Modellaufruf ist bezahlt, ein
      // zweiter Versuch würde ihn erneut kosten. Aber KEINE Bestätigung —
      // damit bleibt die Zeile als das erkennbar, was sie ist.
      console.error(`Alarm-Nachricht für ${userId}: Zustellung fehlgeschlagen — ${zustellung.fehler}`);
      return { sent: false, grund: "fehler", error: `Text erstellt, aber Zustellung fehlgeschlagen: ${zustellung.fehler}` };
    }
    await confirmNotification(userId, "alert", schluessel);
    return { sent: true, alerts: alarme };
  } catch (err) {
    // Als EINZIGER proaktiver Pfad hatte dieser kein console.error — ein
    // wiederholt scheiternder Alarm war weder im Log noch in der Datenbank
    // noch auf /admin erkennbar.
    console.error(`Alarm-Nachricht für ${userId} fehlgeschlagen:`, err);
    await releaseNotification(userId, "alert", schluessel);
    return { sent: false, grund: "fehler", error: err instanceof Error ? err.message : String(err) };
  }
}
