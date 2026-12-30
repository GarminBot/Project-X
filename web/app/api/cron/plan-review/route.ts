// Automatische Planpflege — der Grund, warum der Plan überhaupt "lebt".
//
// Bis hierher wurde ein Trainingsplan AUSSCHLIESSLICH dann neu erstellt, wenn
// der Athlet selbst etwas auslöste: Profil speichern, den Button auf /plan
// drücken, oder der Coach rief im Gespräch update_training_plan. Passierte
// nichts davon, blieb derselbe Plan unverändert stehen, lief still aus
// und fiel unbemerkt auf den generierten Formelplan zurück — während /plan
// weiterhin "Eigener Phasenplan" behauptete. Diese Route schliesst genau diese
// Lücke: sie prüft periodisch, ob eine Neuplanung fällig ist (planRefreshNeed
// in lib/plan.ts) und führt sie durch.
//
// ── SEIT DEM 12.11.2026 IN KALENDERWOCHEN ───────────────────────────────────
//
// Bis dahin rollte dieser Lauf jede Nacht jeden Plan um einen Tag weiter
// (lib/planRoll.ts): einen Tag anhaengen, einen ausbauen. Fuer die Woche als
// Ganzes war dabei niemand zustaendig, und das Rollen kostete gut ein Viertel
// aller Modellkosten. Seither plant die Wochenplanung in der Nacht auf Montag die
// kommende Woche genau und die Woche danach als Vorschau (lib/planFenster.ts,
// lib/wochenplanung.ts, eigener Takt /api/cron/wochenplanung). Dieser Lauf macht
// je Athlet genau eines (planLaufAktion):
//   - die Wochenplanung anstossen, wenn sie faellig ist und ihr Takt noch nicht
//     dran war (zweiter Weg, falls der Takt ausfaellt);
//   - sonst einen Neuaufbau aus einem Ereignis (planRefreshNeed), hoechstens
//     MAX_REGENERATIONS_PER_RUN je Lauf;
//   - sonst das Kraft-Netz (lib/wochenvertragNetz.ts), ohne Modell, einmal am Tag.
// Vorher pflegt er die Fundamentphase (lib/fundamentPflege.ts).
//
// WICHTIG — warum der Neuaufbau hier direkt laeuft und nicht über
// deferPlanRegeneration: eine Neuplanung braucht gut und gerne 30 Sekunden. Über
// den Hintergrund-Umweg (Next.js after()) teilte sie sich das Zeitbudget mit der
// auslösenden Anfrage und wurde regelmässig mitten drin von Vercel abgeschnitten,
// ohne Fehler zu hinterlassen (siehe CLAUDE.md, zwanzigste Session). Als eigene
// Cron-Invocation hat sie das volle Budget für sich allein.
//
// Sicherheit: identisch zu den anderen Cron-Routen (Bearer-Token oder
// ?secret=, siehe lib/cronAuth.ts); der Pfad ist über "/api/cron/" in
// proxy.ts öffentlich, weil ein externer Aufrufer kein Session-Cookie hat.

import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { darfProaktiv } from "@/lib/budget";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { meldeLaufLage } from "@/lib/opsAlarm";
import { loadOverloadVerdict } from "@/lib/overload";
import { laufLastpruefung } from "@/lib/lastpruefungAblauf";
import { PLANPFLEGE, ladePlanSicht, getPlanAdherence, planRefreshNeed, regeneratePlanFromFullContext, reichtUmplanung } from "@/lib/plan";
import { mitSpur } from "@/lib/llm/kontext";
import { pflegeFundament } from "@/lib/fundamentPflege";
import { pflegeBeschwerden } from "@/lib/beschwerdenAblauf";
import { setzeKrankheitDurch } from "@/lib/krankheitAblauf";
import { ladeKrankheitsLage } from "@/lib/krankheitLaden";
import { pflegeQualitaetsWaechter } from "@/lib/qualitaetsWaechterPflege";
import { pflegeLevelFrage } from "@/lib/levelRueckfragePflege";
import { pflegeFahrtagFrage } from "@/lib/fahrtagFragePflege";
import { gingHinaus } from "@/lib/gingHinaus";
import { pflegeRadFrage } from "@/lib/radFragePflege";
import { pflegeStartzeitFrage } from "@/lib/startzeitFragePflege";
import { pflegeAufnahme } from "@/lib/aufnahmePflege";
import { pflegeKalibrierEnde, setzeKalibrierTests } from "@/lib/kalibrierungPflege";
import { pflegeErholung } from "@/lib/erholungsPflege";
import { pflegeLangzeit } from "@/lib/langzeitPflege";
import { pflegeLeistungskurven } from "@/lib/leistungskurvePflege";
import { pflegeGedaechtnis } from "@/lib/merkLauf";
import { beschwerdenGeaendertAm } from "@/lib/beschwerden";
import { planLaufAktion, wochenplanungFaellig } from "@/lib/planFenster";
import { wochenplanungAnstossen } from "@/lib/wochenplanung";
import { setzeRegelnImPlanDurch } from "@/lib/festeRegelnNetz";
import { grundMitRegel, mitAusloeser } from "@/lib/planAusloeser";
import { pflegePlanMeldung } from "@/lib/planMeldungPflege";
import { ergaenzeKraftNetz, erzwingeAbstandImPlan, erzwingeKraftAbstandImPlan, erzwingeTestOhneZielImPlan, streicheKraftAmFahrtagImPlan } from "@/lib/wochenvertragNetz";
import {
  claimNotification,
  confirmNotification,
  getActivities,
  getAthleteProfile,
  getRaces,
  getRennserien,
  getUserIdsForPlanReview,
  leseAbo,
  releaseNotification,
} from "@/lib/repo";
import { wirksameRennserien } from "@/lib/rennserie";
import { todayIsoZurich } from "@/lib/time";
import { sofortAnnehmen } from "@/lib/cronAntwort";
import { merkeLauf } from "@/lib/heartbeat";

export const runtime = "nodejs";
// 800 statt 300 (07.09.2026, Pro-Tarif): dieselbe Obergrenze wie in
// app/api/internal/plan-regenerate — der vollstaendige Neuaufbau laeuft hier
// im selben Prozess, also gilt derselbe Deckel. Auf Hobby bricht ein Build mit
// diesem Wert ab (siehe dort), das ist beabsichtigt.
export const maxDuration = 800;

// ZWEI Neuaufbauten je Aufruf (seit dem 31.10.2026; davor einer, aus der Zeit von
// maxDuration 60). Gemessen p50 31 s, p90 61 s je Neuaufbau — zwei passen mit
// Reserve in 800 s. Die Wochenplanung zaehlt hier nicht mit: sie laeuft in einer
// eigenen Invocation je Athlet. Der Rest kommt beim naechsten Tick dran (aelteste
// zuerst, siehe getUserIdsForPlanReview).
const MAX_REGENERATIONS_PER_RUN = 2;
// Zeitschranke fuer den GANZEN Lauf. Gemessen ~2 s Vorpruefung je Athlet; 480 s
// tragen bei drei Laeufen am Tag rund hundert Konten, die Reserve bis 800 s deckt
// den letzten Athleten samt einem Neuaufbau. Wer nicht mehr drankommt, ist beim
// naechsten Tick vorn.
const LAUF_BUDGET_MS = 480_000;
// Der Merk-Lauf wartet je Athlet 5 bis 20 s auf ein Modell. Danach gehoert die Zeit den Plaenen.
const MERK_BIS_MS = 300_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Antwort SOFORT — der externe Cron-Dienst bricht nach 30 s ab und
  // deaktiviert den Job nach 25 Fehlschlaegen in Folge. Die Arbeit selbst
  // lief schon vorher durch (Vercel fuehrt nach dem Abbruch weiter aus),
  // es fehlte nur die rechtzeitige Antwort. Siehe lib/cronAntwort.ts.
  return sofortAnnehmen(req, { name: "plan-review" }, lauf);
}

async function lauf() {
  const startedAt = Date.now();
  const userIds = await getUserIdsForPlanReview();
  const regenerated: string[] = [];
  // ── VERSUCHE, NICHT ERFOLGE ──────────────────────────────────────────────
  //
  // MAX_REGENERATIONS_PER_RUN begrenzt, wie viele vollstaendige Neuaufbauten
  // in EINE Invocation passen. Gezaehlt wurde frueher regenerated.length, und
  // dort landet nur, was GELUNGEN ist: ein gescheiterter Neuaufbau liess damit
  // einen weiteren zu — der erste ist bezahlt, der naechste laeuft in den harten
  // Vercel-Abbruch, und der umgeht jedes catch und finally.
  let neuaufbauVersuche = 0;
  // Angestossen: die Wochenplanung (eigene Invocation) und Batch-Neuaufbauten
  // (der Plan entsteht im Hintergrund). Kein Fehler und kein Erfolg.
  const angestossen: string[] = [];
  const netz: string[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];
  // Zaehlt Athleten, bei denen dieser Durchgang scheiterte — Grundlage fuer
  // die Totalausfall-Meldung (lib/opsAlarm.ts).
  let gescheitert = 0;
  let checked = 0;

  for (const userId of userIds) {
    if (Date.now() - startedAt > LAUF_BUDGET_MS) break;

    // ── ZEITBUDGET UND SPUR PRO ATHLET ───────────────────────────────────
    //
    // Die Frist eines Modellaufrufs kommt aus fristMs(), und fristMs liest sie
    // aus der Spur — ohne Spur galt die feste Frist von 35 s.
    //
    // budget: 3 — nachgezaehlt: der Neuaufbau macht hoechstens zwei Modellaufrufe
    // (Vorschlag und, bei einem Verstoss gegen Vereinbarung oder Wochenvertrag,
    // ein Zweitversuch), dazu einmal am Tag der Merk-Lauf (lib/merkLauf.ts). Die Wochenplanung laeuft in einer eigenen Invocation,
    // die Fundamentpflege und das Kraft-Netz rufen kein Modell.
    //
    // Der Schleifenkoerper steht in einem Callback — dort gibt es kein
    // "continue", deshalb sind die Abbrueche unten Rueckgaben.
    await mitSpur(
      { quelle: "cron", userId, budget: 3, budgetMs: startedAt + maxDuration * 1000 - Date.now() },
      async () => {
    try {
      // ZUERST zaehlen, nicht erst nach den teuren Abfragen: checked ist der
      // Nenner der Totalausfall-Meldung (meldeLaufLage unterdrueckt sie bei
      // checked < 2). Stand die Zaehlung hinter den Abfragen, senkte jeder
      // billig uebersprungene Athlet den Nenner mit.
      checked++;

      const heute = todayIsoZurich();
      const profile = await getAthleteProfile(userId);
      const sicht = await ladePlanSicht(userId, profile);
      const { customCoverageUntil } = sicht;
      // R-61: die Einheitendichte der laufenden Woche entscheidet, ob ein
      // Ausfall umverteilt (R-06) oder uebersprungen wird.
      const einheitenProWoche = sicht.plan.filter((p) => p.sessionTyp !== "ruhe" && !/ruhetag/i.test(p.title)).length;
      // Überlastung wartet nicht auf den nächsten Plan: schlägt die Prüfung nach
      // Abschnitt 5 an, nimmt die Lastprüfung unten Umfang aus dem, der schon steht.
      const acts = await getActivities(userId, LAST_ZEILEN);
      // Wettkaempfe mit: ein neuer A-Termin oder ein Trainingslager entwertet
      // den ganzen Block, und ohne die Liste bliebe der Ausloeser stumm.
      const races = await getRaces(userId);
      const overload = await loadOverloadVerdict(
        userId,
        profile.performanceSettings,
        heute,
        profile.sourcePriority,
        profile.sex,
        { aktivitaeten: acts, races },
      );
      // 5.5 Punkt 6: ein Ausfall in der laufenden Woche ist ein eigener
      // Ausloeser — der Rest der Woche wird neu verteilt, statt die Einheit
      // ersatzlos verfallen zu lassen.
      const adherence = await getPlanAdherence(userId, acts, heute);
      // R-85: eine neue oder geaenderte MX-Rennserie ist ein Ausloeser wie ein Lager.
      const rennserien = wirksameRennserien(profile.sport, await getRennserien(userId));
      // Das Ende der letzten Abo-Pause: danach plant der Coach neu (lib/aboPause.ts).
      const pauseBis = (await leseAbo(userId))?.pauseBis ?? null;
      // ── DIE FUNDAMENTPHASE ZUERST (lib/fundamentPflege.ts, R-86) ──────────
      //
      // Beginn, Ende und faelliger Entscheid der Phase entstehen NUR hier — und vor
      // der Planung, damit Neuaufbau und Wochenplanung schon den neuen Stand sehen.
      // Eine Aenderung ist planungsrelevant (settingsChangedAt): planRefreshNeed liest
      // das neu geladene Profil und plant neu. Wirft nie; ausgesetzt ist kein Fehler.
      const pflege = await pflegeFundament(userId, {
        profile,
        heute,
        belastungsWarnung: overload.level === "reduzieren",
        aktivitaeten: acts,
      });
      if (pflege.text) console.log(`[plan-review] ${userId}: ${pflege.text}`);
      const planProfil = pflege.geaendert ? await getAthleteProfile(userId) : profile;
      // ── GEMELDETE BESCHWERDEN (lib/beschwerdenAblauf.ts) ──────────────────
      //
      // Ebenfalls VOR der Planung und ohne Modell: steht noch eine Einheit im Plan,
      // die eine gemeldete Beschwerde sperrt, wird sie hier ersetzt (das Netz hinter
      // dem Werkzeug), und nach zwei Wochen ohne Rueckkehr geht die Empfehlung zur
      // Abklaerung hinaus. Die Sperre gilt auch ohne Abo: sie kostet nichts und
      // schuetzt. Wirft nie.
      for (const zeile of await pflegeBeschwerden(userId, {
        profil: planProfil,
        heute,
        darfMelden: async () => (await darfProaktiv(userId, "beschwerde")).erlaubt,
      })) {
        console.log(`[plan-review] ${userId}: ${zeile}`);
      }
      // Dasselbe Netz fuer eine offene Krankheit und den Wiedereinstieg danach (lib/krankheitAblauf.ts):
      // der Stopp wandert mit jedem Tag ohne Freigabe weiter, ohne dass jemand etwas eintraegt.
      const krankheit = await ladeKrankheitsLage(userId, heute).catch(() => null);
      if (krankheit) {
        for (const zeile of await setzeKrankheitDurch(userId, { heute, lage: krankheit })) console.log(`[plan-review] ${userId}: Krankheit — ${zeile}`);
      }
      // ── DER QUALITAETS-WAECHTER (lib/qualitaetsWaechter.ts, Fynns Delta vom 14.11.2026) ──
      //
      // Mehr als zehn Tage ohne Reiz ab der Schwelle bei unauffaelligen Signalen: einmal ein
      // fester Hinweis an den Athleten (tagsueber); der Coach liest dieselbe Rechnung im
      // Kontext. Ohne Modell, wirft nie.
      const qualitaet = await pflegeQualitaetsWaechter(userId, {
        profile: planProfil,
        heute,
        belastungsWarnung: overload.level === "reduzieren",
        aktivitaeten: acts,
        races,
        rennserien,
        plan: sicht.plan,
      });
      if (qualitaet) console.log(`[plan-review] ${userId}: ${qualitaet}`);
      // ── DAS LEVEL NUR MIT SEINER ANTWORT (lib/levelRueckfrage.ts, Entscheid 17.11.2026) ──
      // Ein Einsteiger mit mehreren Trainingsjahren bekommt einmal eine feste Rueckfrage; das
      // Werkzeug stellt nur mit seiner Antwort um. Ohne Modell, wirft nie.
      const levelFrage = await pflegeLevelFrage(userId, planProfil);
      if (levelFrage) console.log(`[plan-review] ${userId}: ${levelFrage}`);
      // ── ZWEI TAGE VOR EINEM FAHRTAG (lib/fahrtagPlanB.ts) ──
      // Nur MX: klappt der Fahrtag? Bei einer Absage wandert der Reiz frueh genug ins Rad. Fester
      // Text, ohne Modell, einmal je Block von Fahrtagen, wirft nie.
      const fahrtagFrage = await pflegeFahrtagFrage(userId, planProfil);
      if (fahrtagFrage) console.log(`[plan-review] ${userId}: ${fahrtagFrage}`);
      // ── AM LETZTEN TAG OHNE RAD: IST WIEDER EINES DA? (lib/radFrage.ts) ──
      // Sonst endet die Sperre, und ab morgen steht wieder Rad im Plan, ob eines da ist oder nicht. Einmal je
      // Sperre, fester Text, ohne Modell, wirft nie. Warten kann sie nicht, darum steht sie vor denen, die warten.
      const radFrage = await pflegeRadFrage(userId, { profil: planProfil, heute, krankheit });
      if (radFrage) console.log(`[plan-review] ${userId}: ${radFrage}`);
      // ── VOR EINEM RENNEN: UM WIE VIEL UHR STARTEST DU? (lib/startzeitFrage.ts, R-155) ──
      // Einmal je Rennen, in den letzten vier Tagen davor: ohne die Startzeit weiss niemand, wann das
      // Einlaufen beginnt. Fester Text, ohne Modell, wirft nie.
      const startzeitFrage = await pflegeStartzeitFrage(userId, {
        profil: planProfil,
        heute,
        races,
        krankheit,
        andereMeldung: gingHinaus(qualitaet, levelFrage, fahrtagFrage, radFrage),
      });
      if (startzeitFrage) console.log(`[plan-review] ${userId}: ${startzeitFrage}`);
      // ── DIE GELERNTE ERHOLUNGSFAEHIGKEIT (lib/erholungsfaehigkeit.ts) ──
      // Einmal am Tag aus HRV, Ruhepuls und den harten Tagen; langsam heisst die Grenzen ab 45.
      // Ohne Modell, wirft nie. Wirkt ab dem naechsten Aufbau dieses Kontexts.
      const erholung = await pflegeErholung(userId, planProfil);
      if (erholung) console.log(`[plan-review] ${userId}: ${erholung}`);
      // ── DIE RAD-BESTWERTE (lib/leistungskurve.ts) ──
      // Hoechstens zwei Fahrten je Lauf, nur mit Luft im Zeitbudget: ein Abruf je Fahrt beim
      // Anbieter, kein Modell. Fuer das Limiter-Gespraech (FTP gegen die besten 5 Minuten).
      const kurven = await pflegeLeistungskurven(userId, { bisMs: startedAt + LAUF_BUDGET_MS - 120_000 });
      if (kurven) console.log(`[plan-review] ${userId}: ${kurven}`);
      // ── DER LANGZEITWERT FUER RUHEPULS UND HRV (lib/langzeitBasis.ts, R-129) ──
      // Am Mittag: der Schnitt der letzten vier Wochen gegen den besten des letzten halben Jahres. Liegt
      // er weit daneben, geht einmal eine Nachricht mit der Frage nach Krankheit, Schlaf und Essen
      // hinaus. Hat er heute schon eine andere feste Meldung bekommen, wartet diese bis morgen.
      const langzeit = await pflegeLangzeit(userId, {
        profil: planProfil,
        heute,
        krankheit,
        andereMeldung: gingHinaus(qualitaet, levelFrage, fahrtagFrage, radFrage, startzeitFrage),
      });
      if (langzeit) console.log(`[plan-review] ${userId}: ${langzeit}`);
      // ── NEUE KONTEN: DIE ZUSAMMENFASSUNG UND DIE NACHFRAGEN (lib/kalibrierung.ts, lib/aufnahme.ts) ──
      // Nach vierzehn Tagen einmal, wo er steht; davor und danach hoechstens eine Frage am Tag nach
      // dem, was noch fehlt. Beides fester Text, ohne Modell. Bestandskonten bekommen nichts davon.
      const einheitenEinmal = mergeDuplicateActivities(acts, planProfil.sourcePriority);
      const kalibrierEnde = await pflegeKalibrierEnde(userId, {
        profil: planProfil,
        heute,
        einheiten: einheitenEinmal,
        ausblick: sicht.macroOutlook,
        andereMeldung: gingHinaus(qualitaet, levelFrage, fahrtagFrage, radFrage, startzeitFrage, langzeit),
      });
      if (kalibrierEnde) console.log(`[plan-review] ${userId}: ${kalibrierEnde}`);
      const nachfrage = await pflegeAufnahme(userId, {
        profil: planProfil,
        heute,
        einheiten: einheitenEinmal,
        races,
        andereMeldung: gingHinaus(qualitaet, levelFrage, fahrtagFrage, radFrage, startzeitFrage, langzeit, kalibrierEnde),
      });
      if (nachfrage) console.log(`[plan-review] ${userId}: ${nachfrage}`);
      // ── DER MERK-LAUF (lib/merkLauf.ts) ──
      // Einmal am Tag liest ein guenstiges Modell die neuen Nachrichten des Athleten nach und
      // merkt sich, was der Coach im Gespraech nicht eingetragen hat. VOR der Planung, damit ein
      // Neuaufbau dieses Laufs es schon kennt. Nur solange der Lauf jung ist: sonst der naechste
      // Tick, die Nachrichten bleiben neu. Schreibt dem Athleten nichts, wirft nie.
      if (Date.now() - startedAt < MERK_BIS_MS) {
        const merk = await pflegeGedaechtnis(userId, { profil: planProfil, heute });
        if (merk) console.log(`[plan-review] ${userId}: ${merk}`);
      }
      // ── DIE LASTPRUEFUNG (lib/lastpruefungAblauf.ts, R-128) ───────────────
      // Einmal am Tag, ohne Modell: haelt die Grenze je Sportart und nimmt bei Ueberlastung einmal
      // fuer sieben Tage Last heraus. VOR der Planung: wird in diesem Lauf neu gebaut, haelt sich
      // der neue Plan schon an die Massnahme. Wirft nie.
      const lastHinweise = await laufLastpruefung(userId, {
        heute,
        profil: planProfil,
        urteil: overload,
        urteilAm: (tag) => loadOverloadVerdict(userId, profile.performanceSettings, tag, profile.sourcePriority, profile.sex, { aktivitaeten: acts, races }),
        darf: async () => (await darfProaktiv(userId, "plan")).erlaubt,
      });
      for (const h of lastHinweise) netz.push(`${userId}: ${h}`);
      const need = planRefreshNeed(
        planProfil,
        customCoverageUntil,
        heute,
        adherence,
        races,
        overload.nfor,
        acts,
        einheitenProWoche,
        // Verabredungen, die ein Freund angelegt oder geaendert hat, seit
        // dieser Plan entstand — die eigene Einheit muss darauf eingeplant
        // werden (und ein gescheiterter Sofort-Anstoss wird hier nachgeholt).
        sicht.gemeinsameTermine,
        pauseBis == null ? null : new Date(pauseBis),
        rennserien,
        // Eine neue oder geaenderte Beschwerde (lib/beschwerden.ts): der Plan folgt ihr.
        beschwerdenGeaendertAm(planProfil.beschwerden),
        // Die Freigabe nach einer Krankheit (lib/krankheit.ts).
        krankheit?.freigegebenAm ? new Date(krankheit.freigegebenAm) : null,
      );
      // Betrifft der Anlass nur eine Woche, reicht deren Umplanung (lib/umplanung.ts) — ausser es steht
      // zugleich etwas an, das den ganzen Plan betrifft: dieselbe Pruefung ohne Ausfall, Termine und Beschwerden.
      const nurWoche =
        need.klein === true &&
        reichtUmplanung(
          need,
          planRefreshNeed(
            { ...planProfil, verfuegbarkeit: null },
            customCoverageUntil,
            heute,
            undefined,
            races,
            overload.nfor,
            acts,
            einheitenProWoche,
            undefined,
            pauseBis == null ? null : new Date(pauseBis),
            rennserien,
            null,
            krankheit?.freigegebenAm ? new Date(krankheit.freigegebenAm) : null,
          ),
          planProfil,
        );

      // ── DARF DER NEUAUFBAU UEBERHAUPT LAUFEN? ──────────────────────────
      //
      // VOR der Platzvergabe gefragt, nicht erst im Neuaufbau (27.10.2026). Dort
      // kam die Absage zu spaet: der Platz war vergeben, der Versuch wurde nicht
      // gestempelt, und das Konto stand beim naechsten Lauf wieder vorn. Ein Konto
      // mit abgelaufener Probezeit belegte so den Platz in jedem Lauf. Gefragt
      // wird nur, wenn der Platz noch frei ist — sonst entscheidet die Absage nichts.
      const wochenplanung = Boolean(planProfil.planPhaseLabel) && wochenplanungFaellig(new Date(), planProfil.planLastRegeneratedAt).faellig;
      const darfNeu =
        !wochenplanung && need.needed && neuaufbauVersuche < MAX_REGENERATIONS_PER_RUN ? await darfProaktiv(userId, "plan") : null;
      const aktion = planLaufAktion({
        wochenplanungFaellig: wochenplanung,
        neuaufbauFaellig: need.needed,
        neuaufbauErlaubt: darfNeu?.erlaubt ?? true,
        bereitsNeuAufgebaut: neuaufbauVersuche,
        maxProLauf: MAX_REGENERATIONS_PER_RUN,
      });

      if (aktion === "wochenplanung") {
        // Die Wochenplanung ist ein voller Neuaufbau aus demselben Kontext — ein
        // Ereignis (need) plant sie gleich mit. Laeuft sie schon (der Takt war
        // schneller), ist das kein Fehler.
        const a = await wochenplanungAnstossen(userId);
        if (a.anstoss === "angestossen") angestossen.push(`${userId}: Wochenplanung`);
        else if (a.anstoss === "ausgesetzt") skipped.push(`${userId}: Wochenplanung ausgesetzt — ${a.nachricht ?? ""}`);
        else skipped.push(`${userId}: Wochenplanung laeuft schon oder kommt mit dem naechsten Takt`);
        return;
      }

      if (aktion === "neuaufbau") {
        neuaufbauVersuche++;
        // forcePush bewusst FALSE: hier steht kein Athlet davor, der gerade um
        // etwas gebeten hat. Ob die neuen Einheiten automatisch auf die Uhr
        // wandern, entscheidet allein die Einstellung auf /verbindungen.
        const grund = grundMitRegel(need.athlet, {
          regeln: planProfil.trainingSkeleton?.festeRegeln,
          plan: sicht.plan,
          geplantAm: planProfil.planLastRegeneratedAt,
          heute,
        });
        const result = await mitAusloeser(grund, () =>
          regeneratePlanFromFullContext(userId, PLANPFLEGE, false, startedAt + maxDuration * 1000, false, "neuaufbau", nurWoche),
        );
        // Angesehen und stehen gelassen, ohne das Modell zu fragen: der Platz bleibt fuer den Naechsten.
        if (result.ok && result.ohneModell) neuaufbauVersuche--;
        if (result.ok) {
          regenerated.push(`${userId}: ${need.reason}${nurWoche ? " [nur die Woche]" : ""}`);
        } else if ("batchLaeuft" in result && result.batchLaeuft) {
          // KEIN Fehler: der Plan entsteht gerade im Hintergrund, das ist
          // der Normalfall dieses Wegs. Landete er in `errors`, meldete die
          // Route ok:false — und damit bedeutet ok:false nichts mehr, genau
          // wenn eine Ueberwachung daraufschaut.
          angestossen.push(`${userId}: ${need.reason}`);
        } else if ("ausgesetzt" in result && result.ausgesetzt) {
          // Ebenfalls KEIN Fehler: die Absage kam zwischen der Frage oben und
          // dem Aufruf (z.B. die Notbremse griff in der Zwischenzeit).
          skipped.push(`${userId}: Neuaufbau ausgesetzt — ${result.error}`);
        } else if ("laeuftBereits" in result && result.laeuftBereits) {
          // Kein Fehler: eine andere Invocation plant gerade (etwa die
          // Wochenplanung). Was danach geaendert wurde, holt der naechste Lauf nach.
          skipped.push(`${userId}: ${need.reason} — eine Neuplanung laeuft bereits`);
        } else {
          errors.push(`${userId}: ${result.error}`);
          gescheitert++;
        }
        // Der Neuaufbau hat sein eigenes Kraft-Netz (lib/plan.ts wendePlanAn).
        return;
      }

      if (darfNeu && !darfNeu.erlaubt) {
        skipped.push(`${userId}: ${need.reason} — Neuaufbau ausgesetzt: ${darfNeu.nachricht}`);
      } else if (need.needed) {
        skipped.push(`${userId}: ${need.reason} — Neuaufbau kommt beim naechsten Lauf dran`);
      }

      // ── DAS KRAFT-NETZ, EINMAL AM TAG, OHNE MODELL ────────────────────────
      //
      // Steht in einer ausgeplanten Woche keine Krafteinheit (etwa weil sie im
      // Chat gestrichen wurde), traegt der Code eine Erhaltungseinheit ein
      // (lib/wochenvertragNetz.ts) — das letzte Netz, das bis zum 12.11. am Ende
      // des naechtlichen Rollens hing. Nur mit einem Plan des Coachs (der
      // Standardplan traegt seine Kraft selbst), nur wenn die Planung laufen darf
      // (Probezeit, Abo-Pause), und hoechstens einmal am Tag: die Reservierung
      // ist dieselbe wie bei den ungefragten Nachrichten.
      if (!planProfil.planPhaseLabel) return;
      if (!(await darfProaktiv(userId, "plan")).erlaubt) return;
      // Kraft am Fahrtag (lib/kraftAbstand.ts), in JEDEM Lauf und nicht nur einmal am Tag: faehrt
      // jemand am Nachmittag ungeplant, stuende die Kraft vom Abend sonst bis morgen im Plan. Vor
      // dem Kraft-Netz, damit die Woche ihre Kraft an einem Tag ohne Motorrad zurueckbekommt.
      if (planProfil.sport === "mx") {
        const fahrtagHinweise = await streicheKraftAmFahrtagImPlan(userId, heute).catch((err) => {
          console.error(`[plan-review] Kraft am Fahrtag fuer ${userId} gescheitert:`, err);
          return [] as string[];
        });
        for (const h of fahrtagHinweise) netz.push(`${userId}: ${h}`);
      }
      // Die festen Regeln des Athleten (lib/festeRegeln.ts), ebenfalls in jedem Lauf und vor dem Netz.
      if (planProfil.trainingSkeleton?.festeRegeln?.length) {
        const regelHinweise = await setzeRegelnImPlanDurch(userId, heute).catch((err) => {
          console.error(`[plan-review] feste Regeln fuer ${userId} gescheitert:`, err);
          return [] as string[];
        });
        for (const h of regelHinweise) netz.push(`${userId}: ${h}`);
      }
      // Der Test der zweiten Woche fuer ein neues Konto (lib/kalibrierungPflege.ts). In jedem Lauf: nach
      // einem Neuaufbau kann er fehlen. Steht er schon, geschieht nichts.
      if (planProfil.aufnahme?.ab) {
        const testHinweise = await setzeKalibrierTests(userId, { heute, races, krankheit }).catch((err) => {
          console.error(`[plan-review] Kalibrier-Test fuer ${userId} gescheitert:`, err);
          return [] as string[];
        });
        for (const h of testHinweise) netz.push(`${userId}: ${h}`);
      }
      if (!(await claimNotification(userId, "plan-netz", heute))) return;
      try {
        // ZUERST der Abstand harter Tage, dann das Kraft-Netz, dann die schwere Kraft —
        // dieselbe Reihenfolge wie im Neuaufbau (lib/wochenvertragNetz.ts netzFuerNeuaufbau).
        // Scheitert der Abstand, laeuft die Kraft trotzdem; alles ohne Modell.
        const abstandHinweise = await erzwingeAbstandImPlan(userId, heute).catch((err) => {
          console.error(`[plan-review] Abstand harter Tage fuer ${userId} gescheitert:`, err);
          return [] as string[];
        });
        const hinweise = await ergaenzeKraftNetz(userId, heute);
        // Danach die schwere Beinkraft (lib/kraftAbstand.ts): sie rechnet mit dem, was nach
        // dem Abstand noch hart ist, und sieht auch die Kraft, die das Netz eben eingetragen
        // hat (dieselbe Reihenfolge wie im Neuaufbau). Sie bleibt eine Krafteinheit.
        const kraftAbstandHinweise = await erzwingeKraftAbstandImPlan(userId, heute).catch((err) => {
          console.error(`[plan-review] Kraft-Abstand fuer ${userId} gescheitert:`, err);
          return [] as string[];
        });
        // Ein Leistungstest ohne Zielwert (lib/testOhneZiel.ts): aendert nur Text, keine
        // Belastung — deshalb zuletzt, und ein Fehler kostet die Kraft nichts.
        const testHinweise = await erzwingeTestOhneZielImPlan(userId, heute).catch((err) => {
          console.error(`[plan-review] Test ohne Zielwert fuer ${userId} gescheitert:`, err);
          return [] as string[];
        });
        await confirmNotification(userId, "plan-netz", heute);
        for (const h of [...abstandHinweise, ...kraftAbstandHinweise, ...hinweise, ...testHinweise]) netz.push(`${userId}: ${h}`);
      } catch (err) {
        // Ein Fehler im Netz kostet den Plan nichts; der naechste Lauf versucht es
        // wieder. Kein Fehlerzaehler: es ist kein Ausfall der Planung.
        await releaseNotification(userId, "plan-netz", heute).catch(() => {});
        console.error(`[plan-review] Kraft-Netz fuer ${userId} gescheitert:`, err);
        skipped.push(`${userId}: Kraft-Netz gescheitert — der naechste Lauf versucht es wieder`);
      }
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
      gescheitert++;
    } finally {
      // ── EINE NACHRICHT ZU ALLEM, WAS OHNE IHN GESCHAH (lib/planMeldung.ts) ──
      // Am Schluss, auf jedem Weg durch diesen Lauf: was hier und seit dem letzten Lauf am Plan
      // geaendert wurde. Fester Text aus dem Protokoll, tagsueber, ohne Modell, wirft nie.
      const meldung = await pflegePlanMeldung(userId, todayIsoZurich());
      if (meldung) console.log(`[plan-review] ${userId}: ${meldung}`);
    }
      },
    );
  }

  // erfolgreich = durchgelaufen ohne Fehler. Sequenziell ist jeder Athlet
  // genau eines von beiden; die Fan-out-Welt kennt zusaetzlich "unbeantwortet".
  await meldeLaufLage("plan-review", checked, checked - gescheitert, errors);

  // Die Zahlen persistieren, BEVOR sie zurueckgegeben werden: der externe
  // Cron-Dienst wirft den Antwortkoerper weg. Ohne das bleibt "werden
  // Athleten vertagt?" eine Meinung. Siehe lib/heartbeat.ts merkeLauf.
  await merkeLauf("plan-review", { checked, errors: errors.length, dauerMs: Date.now() - startedAt });

  return {
    // Ehrlich statt dekorativ. Statuscode bleibt bewusst 200 — Begruendung in
    // lib/opsAlarm.ts (meldeLaufLage).
    ok: errors.length === 0,
    candidates: userIds.length,
    checked, regenerated, angestossen, netz, skipped, errors };
}
