// Automatische Planpflege — der Grund, warum der Plan überhaupt "lebt".
//
// Bis hierher wurde ein Trainingsplan AUSSCHLIESSLICH dann neu erstellt, wenn
// der Athlet selbst etwas auslöste: Profil speichern, den Button auf /plan
// drücken, oder der Coach rief im Gespräch update_training_plan. Passierte
// nichts davon, blieb derselbe 14-Tage-Plan unverändert stehen, lief still aus
// und fiel unbemerkt auf den generierten Formelplan zurück — während /plan
// weiterhin "Eigener Phasenplan" behauptete. Diese Route schliesst genau diese
// Lücke: sie prüft periodisch, ob eine Neuplanung fällig ist (planRefreshNeed
// in lib/plan.ts) und führt sie durch.
//
// WICHTIG — warum hier direkt und nicht über deferPlanRegeneration: eine
// Neuplanung ist EIN Sonnet-Aufruf mit bis zu 16000 Output-Tokens und braucht
// gut und gerne 30 Sekunden. Über den Hintergrund-Umweg (Next.js after())
// teilte sie sich das Zeitbudget mit der auslösenden Anfrage und wurde
// regelmässig mitten drin von Vercel abgeschnitten, ohne Fehler zu
// hinterlassen (siehe CLAUDE.md, zwanzigste Session). Als eigene Cron-
// Invocation hat sie die vollen 60 Sekunden für sich allein.
//
// Sicherheit: identisch zu den anderen Cron-Routen (Bearer-Token oder
// ?secret=, siehe lib/cronAuth.ts); der Pfad ist über "/api/cron/" in
// proxy.ts öffentlich, weil ein externer Aufrufer kein Session-Cookie hat.

import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { darfProaktiv } from "@/lib/budget";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { meldeLaufLage } from "@/lib/opsAlarm";
import { loadOverloadVerdict } from "@/lib/overload";
import { ladePlanSicht, getPlanAdherence, planRefreshNeed, regeneratePlanFromFullContext } from "@/lib/plan";
import { mitSpur } from "@/lib/llm/kontext";
import { rollePlanWeiter } from "@/lib/planRoll";
import { pflegeFundament } from "@/lib/fundamentPflege";
import { entscheideLaufAktion, nachNeuaufbauRollen } from "@/lib/planRollTage";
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
// 300 statt 60 (30.08.2026) — dieselbe Fluid-compute-Entdeckung wie in
// app/api/coach/route.ts und jetzt auch app/api/internal/plan-regenerate:
// bei 60 blieben dem vollstaendigen Neuaufbau nach Vorlauf und Reserve nur
// ~47 s Frist, und GLMs Latenz-Schwanz riss durch — in Produktion scheiterte
// der Neuaufbau tagelang bei allen vier Athleten, waehrend nur der rollende
// Tag die Plaene trug. Die Frist des Neuaufbaus leitet sich aus maxDuration
// ab (Zeile ~215) und waechst automatisch mit; das Roll-Budget bleibt eigene
// Schranke (ROLL_BUDGET_MS).

// GENAU EINE Neuplanung pro Aufruf.
//
// Vorher standen hier zwei — eine Fehlrechnung: eine einzelne Neuplanung
// belegt fast das gesamte 60-Sekunden-Budget (der Modellaufruf allein hat live
// 58,3 Sekunden gebraucht, bevor Vercel die Function abgeschossen hat). Zwei
// nacheinander konnten nie passen; die zweite wäre garantiert mitten im
// Modellaufruf abgeschnitten worden — ohne Fehlermeldung, weil ein harter
// Vercel-Timeout kein try/catch auslöst. Der Rest kommt beim nächsten Tick
// dran (älteste zuerst, siehe getUserIdsForPlanReview).
//
// WIE OFT DER NAECHSTE TICK KOMMT: dreimal taeglich, ueber die Pfade
// plan-review, -2 und -3 in vercel.json (03:30 / 11:30 / 19:30 UTC). Hier
// stand frueher "alle 4 Stunden" — das bezog sich auf einen GitHub-Actions-
// Zeitplan, den es in diesem Repo nachweislich nie gab (kein .github/
// Verzeichnis, weder auf der Platte noch in der Historie). Tatsaechlich lief
// dieser Cron bis zum 19.08.2026 EINMAL taeglich, und damit wurde ein
// Rueckstand an Neuaufbauten mit einem Athleten pro TAG abgetragen.
//
// ZWEI SEIT DEM 31.10.2026. Die Rechnung oben stammt aus der Zeit von
// maxDuration 60; seit 800 s (Pro) passen zwei Neuaufbauten (gemessen p50
// 31 s, p90 61 s) mit Reserve hinein. Vor dem Flyer am Chlauslauf heisst das:
// ein Rueckstand neuer Konten wird doppelt so schnell abgetragen.
const MAX_REGENERATIONS_PER_RUN = 2;
// Zeitschranke fuer den GANZEN Lauf. Ein Rollvorgang ist ein kleiner Aufruf
// (~650 Output-Tokens im Regelbetrieb; beim Aufholen bis zu drei Tage mehr,
// lib/planRollTage.ts), mehrere passen also in eine Invocation — aber nicht
// beliebig viele. Wer nicht mehr drankommt, ist beim naechsten Tick vorn
// (aelteste zuerst, siehe getUserIdsForPlanReview).
//
// 480 s seit dem 31.10.2026 (vorher 45 s, aus der Zeit von maxDuration 60).
// Gemessen: ~2 s Vorpruefung je Athlet ohne Rollen, Rollen im Mittel 12.8 s,
// p90 24 s. Mit 45 s kam ab etwa 20 Konten kein Lauf mehr ans Ende der Liste
// — und dort stehen neue Konten, weil ihr Erstplan den Versuchs-Stempel auf
// "jetzt" setzt: ihr 14-Tage-Plan waere nie verlaengert worden. 480 s tragen
// bei drei Laeufen am Tag rund hundert Konten; die Reserve bis 800 s deckt
// den letzten Athleten samt einem Neuaufbau.
const ROLL_BUDGET_MS = 480_000;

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
  // in EINE Invocation passen — zwei passen nicht in 60 Sekunden, das steht
  // oben ausdruecklich. Gezaehlt wurde aber regenerated.length, und dort landet
  // nur, was GELUNGEN ist. Ein gescheiterter Neuaufbau liess damit einen
  // zweiten zu: der erste ist bezahlt, der zweite laeuft in den harten
  // Vercel-Abbruch, und der umgeht jedes catch und finally.
  //
  // Der Fehlschlag ist genau der Fall, in dem der erste Aufruf lange gelaufen
  // ist — die Schranke muss also gerade dann greifen.
  let neuaufbauVersuche = 0;
  const gerollt: string[] = [];
  // Angestossene Batch-Neuaufbaeue: KEIN Fehler und kein Erfolg, sondern der
  // Normalfall dieses Wegs — der Plan entsteht im Hintergrund und wird beim
  // naechsten proaktiven Lauf abgeholt.
  const angestossen: string[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];
  // Zaehlt Athleten, bei denen dieser Durchgang scheiterte — Grundlage fuer
  // die Totalausfall-Meldung (lib/opsAlarm.ts).
  let gescheitert = 0;
  let checked = 0;

  for (const userId of userIds) {
    // Die Zeitschranke gilt fuer den ganzen Lauf, die Rebuild-Schranke nur
    // fuer den vollstaendigen Neuaufbau: das Rollen soll ausdruecklich fuer
    // ALLE Athleten in DIESEM Durchgang laufen, denn daran haengt der Cache.
    // Der erste schreibt das Referenzdokument (77 % des Inputs), alle
    // weiteren lesen es. Einen Athleten auf den naechsten Tick zu vertagen
    // wuerde ihn den vollen Preis zahlen lassen.
    if (Date.now() - startedAt > ROLL_BUDGET_MS) break;

    // ── ZEITBUDGET UND SPUR PRO ATHLET ───────────────────────────────────
    //
    // Ohne das war diese Route der einzige Modell-Aufrufer ohne Spur. Die
    // Frist eines Aufrufs kommt aus fristMs(), und fristMs liest sie aus der
    // Spur — ohne Spur galt die feste Frist von 35 s. Zwei Aufrufe zu je 35 s
    // passen aber nicht in eine Invocation mit maxDuration 60: der zweite
    // waere von Vercel HART abgeschnitten worden. Ein harter Abbruch umgeht
    // jedes catch und jedes finally — es gaebe keine Antwort, keinen
    // errors-Eintrag und keine Logzeile, waehrend die Tagesreservierung des
    // Rollens reserviert bliebe, obwohl nichts geschrieben wurde. Genau die
    // Fehlerklasse, an der die Plan-Erstellung dreimal gestorben ist.
    //
    // budget: 4 — nachgezaehlt, nicht geschaetzt: der Roll-Lauf macht hoechstens zwei
    // Modellaufrufe (Erstversuch und Nachbesserung), der vollstaendige Neuaufbau
    // ebenfalls (Vorschlag und, bei einem Verstoss gegen Vereinbarung oder
    // Wochenvertrag, ein Zweitversuch). Seit dem 11.11.2026 rollt derselbe Durchgang
    // nach einem GESCHEITERTEN Neuaufbau weiter (nachNeuaufbauRollen): im
    // ungünstigsten Fall also zwei plus zwei. Mit 2 waere dieser Weg in jeder Nacht
    // als ueberzogen gezaehlt worden. ergaenzeFixenTermin, pruefePlan und das
    // Kraft-Netz rufen kein Modell.
    //
    // Der Schleifenkoerper steht in einem Callback — dort gibt es kein
    // "continue", deshalb sind die Abbrueche unten Rueckgaben.
    await mitSpur(
      { quelle: "cron", userId, budget: 4, budgetMs: startedAt + maxDuration * 1000 - Date.now() },
      async () => {
    let frueheRollReservierung = false;
    try {
      // ZUERST zaehlen, nicht erst nach den teuren Abfragen.
      //
      // checked ist der Nenner der Totalausfall-Meldung: meldeLaufLage
      // unterdrueckt sie bei checked < 2 (lib/opsAlarm.ts). Stand die Zaehlung
      // hinter den sechs Abfragen, senkte JEDER billig uebersprungene Athlet
      // den Nenner mit. Bei vier Konten reichte es dann, dass drei
      // uebersprungen werden und der vierte scheitert: 1 von 1 gescheitert ist
      // ein Totalausfall, wird aber nicht gemeldet.
      //
      // "Angesehen" ist die richtige Bedeutung fuer diesen Zaehler — ob dabei
      // etwas zu tun war, sagt schon skipped.
      checked++;

      // ── ERST DIE BILLIGE ABSAGE, DANN DER TEURE VORLAUF ──────────────────
      //
      // Darunter folgen sechs Datenbankabfragen (Profil, aktiver Plan,
      // Ueberlastung, 60 Aktivitaeten, Soll-Ist, Wettkaempfe), nur damit
      // planRefreshNeed entscheiden kann. Sie sind noetig, solange ein
      // Neuaufbau noch moeglich ist.
      //
      // Ist der EINE Neuaufbau-Platz dieses Laufs aber schon vergeben, kann
      // dieser Athlet nur noch gerollt werden — und ob das heute schon
      // passiert ist, steht in einer einzigen Zeile. Bisher wurde sie erst
      // NACH dem ganzen Vorlauf gelesen: die beiden zusaetzlichen Tagesticks
      // (-2, -3) zahlten den Vorlauf fuer jeden bereits gerollten Athleten
      // vollstaendig, um ihn danach zu verwerfen. Bei drei Ticks und vier
      // Konten sind das rund 48 verworfene Abfragen taeglich.
      const nurRollen = neuaufbauVersuche >= MAX_REGENERATIONS_PER_RUN;
      // Die Reservierung wird hier schon geholt, nicht nur gelesen: ein
      // getrenntes Lesen waere ein zweites Rennen zwischen Pruefung und
      // Reservierung. Sie wird weiter unten verwendet.
      frueheRollReservierung = nurRollen ? await claimNotification(userId, "plan-roll", todayIsoZurich()) : false;
      if (nurRollen && !frueheRollReservierung) {
        skipped.push(`${userId}: heute bereits gerollt`);
        return;
      }

      const profile = await getAthleteProfile(userId);
      const sicht = await ladePlanSicht(userId, profile);
      const { customCoverageUntil } = sicht;
      // R-61: die Einheitendichte der laufenden Woche entscheidet, ob ein
      // Ausfall umverteilt (R-06) oder uebersprungen wird.
      const einheitenProWoche = sicht.plan.filter((p) => p.sessionTyp !== "ruhe" && !/ruhetag/i.test(p.title)).length;
      // Überlastung ist ein eigenständiger Auslöser, unabhängig vom Alter des
      // Plans: erkennt die Prüfung nach Abschnitt 5, dass zurückgeschraubt
      // werden muss, hilft es nichts, wenn der Plan erst in vier Tagen
      // turnusmässig erneuert würde.
      const overload = await loadOverloadVerdict(
        userId,
        profile.performanceSettings,
        todayIsoZurich(),
        profile.sourcePriority,
        profile.sex,
      );
      // 5.5 Punkt 6: ein Ausfall in der laufenden Woche ist ein eigener
      // Ausloeser — der Rest der Woche wird neu verteilt, statt die Einheit
      // ersatzlos verfallen zu lassen.
      const acts = await getActivities(userId, LAST_ZEILEN);
      const adherence = await getPlanAdherence(userId, acts, todayIsoZurich());
      // Wettkaempfe mit: ein neuer A-Termin oder ein Trainingslager entwertet
      // den ganzen Block, und ohne die Liste bliebe der Ausloeser stumm.
      const races = await getRaces(userId);
      // R-85: eine neue oder geaenderte MX-Rennserie ist ein Ausloeser wie ein Lager.
      const rennserien = wirksameRennserien(profile.sport, await getRennserien(userId));
      // Das Ende der letzten Abo-Pause: danach plant der Coach neu (lib/aboPause.ts).
      const pauseBis = (await leseAbo(userId))?.pauseBis ?? null;
      // ── DIE FUNDAMENTPHASE ZUERST (lib/fundamentPflege.ts, R-86) ──────────
      //
      // Beginn, Ende und faelliger Entscheid der Phase entstehen NUR hier — und vor
      // der Planung, damit Neuaufbau und Nachtlauf schon den neuen Stand sehen. Eine
      // Aenderung ist planungsrelevant (settingsChangedAt): planRefreshNeed liest das
      // neu geladene Profil und plant neu. Wirft nie; ausgesetzt ist kein Fehler.
      const pflege = await pflegeFundament(userId, {
        profile,
        heute: todayIsoZurich(),
        belastungsWarnung: overload.level === "reduzieren",
        aktivitaeten: acts,
      });
      if (pflege.text) console.log(`[plan-review] ${userId}: ${pflege.text}`);
      const planProfil = pflege.geaendert ? await getAthleteProfile(userId) : profile;
      const need = planRefreshNeed(
        planProfil,
        customCoverageUntil,
        todayIsoZurich(),
        overload.level,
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
      );

      // ── NEUAUFBAU ODER ROLLEN — genau eines von beidem ──────────────────
      //
      // Bis hierher war das eine Kette aus zwei Frueh-Rueckkehren, und dazwischen
      // fiel ein Fall durch: "Neuaufbau faellig, aber der Platz ist schon
      // vergeben". Der Athlet bekam dann WEDER einen Neuaufbau NOCH einen
      // Rollvorgang — sein Horizont schrumpfte an diesem Tag um einen Tag,
      // obwohl das Rollen billig und vom Neuaufbau voellig unabhaengig ist.
      // Bei MAX_REGENERATIONS_PER_RUN = 1 trifft das ab dem zweiten faelligen
      // Athleten JEDEN Lauf, und die Tagesreservierung des Rollens ist danach
      // weg: verpasst er den Tag, ist er weg.
      //
      // Jetzt entscheidet EINE Funktion, und der Rollvorgang ist der Rest.
      // ── DARF DER NEUAUFBAU UEBERHAUPT LAUFEN? ──────────────────────────
      //
      // VOR der Platzvergabe gefragt, nicht erst im Neuaufbau (27.10.2026).
      // Dort kam die Absage zu spaet: der Platz war vergeben, der Versuch
      // wurde nicht gestempelt, und das Konto stand beim naechsten Lauf
      // wieder vorn. Ein Konto mit abgelaufener Probezeit belegte so den
      // Platz in jedem Lauf, alle faelligen dahinter warteten, und jeder
      // Lauf meldete einen Fehler. Gefragt wird nur, wenn der Platz noch frei
      // ist — sonst entscheidet die Absage nichts.
      const darfNeu =
        need.needed && neuaufbauVersuche < MAX_REGENERATIONS_PER_RUN ? await darfProaktiv(userId, "plan") : null;
      const aktion = entscheideLaufAktion({
        neuaufbauFaellig: need.needed,
        neuaufbauErlaubt: darfNeu?.erlaubt ?? true,
        bereitsNeuAufgebaut: neuaufbauVersuche,
        maxProLauf: MAX_REGENERATIONS_PER_RUN,
      });

      // Ein GESCHEITERTER Neuaufbau hat das Fenster nicht ersetzt — dann wird unten
      // trotzdem gerollt (lib/planRollTage.ts nachNeuaufbauRollen).
      let trotzdemRollen = false;
      if (aktion === "neuaufbau") {
        neuaufbauVersuche++;
        // forcePush bewusst FALSE: hier steht kein Athlet davor, der gerade um
        // etwas gebeten hat. Ob die neuen Einheiten automatisch auf die Uhr
        // wandern, entscheidet allein die Einstellung auf /verbindungen.
        const result = await regeneratePlanFromFullContext(userId, "automatische Planpflege", false, startedAt + maxDuration * 1000);
        if (result.ok) {
          regenerated.push(`${userId}: ${need.reason}`);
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
        } else {
          errors.push(`${userId}: ${result.error}`);
        }
        // Kein Rollvorgang nach einem GELUNGENEN oder angestossenen Neuaufbau: er
        // ersetzt den GESAMTEN Zeitraum ab heute, das Fenster ist voll. Ein
        // Rollversuch faende nichts zu tun und wuerde nur die Tagesreservierung
        // verbrennen. GESCHEITERT heisst dagegen nicht ersetzt: dann rollt derselbe
        // Durchgang weiter — ein Tag mehr auf einem nicht ganz frischen Plan ist
        // besser als ein Plan, der jede Nacht um einen Tag schrumpft (R-2).
        trotzdemRollen = nachNeuaufbauRollen({
          ok: result.ok,
          batchLaeuft: "batchLaeuft" in result && result.batchLaeuft === true,
          ausgesetzt: "ausgesetzt" in result && result.ausgesetzt === true,
          zeitImBudget: Date.now() - startedAt <= ROLL_BUDGET_MS,
        });
        if (!trotzdemRollen) return;
      }

      if (trotzdemRollen) {
        // Der Fehler steht schon in `errors`; gerollt wird unten.
      } else if (darfNeu && !darfNeu.erlaubt) {
        // Gerollt wird trotzdem — das Rollen fragt selbst und setzt bei
        // derselben Absage ebenso still aus.
        skipped.push(`${userId}: ${need.reason} — Neuaufbau ausgesetzt: ${darfNeu.nachricht}`);
      } else if (need.needed) {
        skipped.push(`${userId}: ${need.reason} — Neuaufbau kommt beim naechsten Lauf dran`);
        // ABSICHTLICH KEIN continue: gerollt wird trotzdem, siehe oben.
      }

      // ── EINEN TAG WEITERROLLEN ─────────────────────────────────────────
      //
      // Bis hierher hiess "kein vollstaendiger Neuaufbau faellig" schlicht
      // "nichts tun", und der Plan schrumpfte jeden Tag um einen Tag, bis
      // die turnusmaessige Neuplanung ihn in einem teuren Zug wieder auf 14
      // Tage brachte. Jetzt waechst er taeglich mit.
      //
      // Hoechstens EINMAL pro Tag, und die Schranke ist dieselbe atomare
      // Reservierung wie bei den ungefragten Nachrichten: der Cron laeuft
      // dreimal taeglich, und zwei Rollvorgaenge am selben Tag wuerden zwei
      // Tage anhaengen statt einen. Genau deshalb sind die zwei zusaetzlichen
      // Laeufe unbedenklich — sie sind Nachholchancen, keine Verdreifachung:
      // wer schon gerollt ist, faellt hier heraus.
      // Wurde die Reservierung oben schon geholt (Neuaufbau-Platz vergeben),
      // gilt sie hier weiter — ein zweiter Aufruf wuerde sie sich selbst
      // wegnehmen und den Athleten faelschlich als "heute bereits gerollt"
      // ueberspringen.
      if (!frueheRollReservierung && !(await claimNotification(userId, "plan-roll", todayIsoZurich()))) {
        skipped.push(`${userId}: heute bereits gerollt`);
        return;
      }
      const roll = await rollePlanWeiter(userId);
      if (roll.ok) {
        await confirmNotification(userId, "plan-roll", todayIsoZurich());
        gerollt.push(`${userId}: +${roll.angehaengt.join(",") || "–"} / ausgebaut ${roll.ausgebaut.join(",") || "–"}`);
        // Fixtermine, die der Roll-Lauf nachtragen musste, gehoeren in die
        // Antwort — sonst faellt erst dem Athleten auf, dass sein
        // Vereinstraining gefehlt hat.
        for (const h of roll.hinweise) skipped.push(`${userId}: ${h}`);
      } else {
        // Reservierung zurueckgeben, damit der naechste Tick es erneut
        // versuchen kann — ein gescheitertes Rollen darf den Tag nicht
        // verbrennen. "uebersprungen" heisst dagegen: es gab nichts zu tun,
        // und das aendert sich heute nicht mehr.
        if (!roll.uebersprungen) await releaseNotification(userId, "plan-roll", todayIsoZurich());
        // EIN GESCHEITERTER ROLLVORGANG IST EIN FEHLER (24.10.2026). Bis hierher
        // stand er unter `skipped` und zaehlte als Erfolg — harmlos, solange die
        // Saat das leere Ende beim naechsten Lesen zudeckte. Seit sie nicht mehr
        // in einen Plan des Coachs laeuft (lib/plan.ts, Grenze 4), kostet jede
        // Ausfallnacht einen Tag Horizont. Fallen alle Konten aus (Anbieter weg),
        // meldet meldeLaufLage das jetzt; ein einzelnes landet in merkeLauf.
        // Das Kraft-Netz laeuft auch ohne gelungenes Rollen (lib/planRoll.ts) — was es
        // eingetragen hat, gehoert in die Antwort.
        for (const h of roll.hinweise ?? []) skipped.push(`${userId}: ${h}`);
        if (roll.uebersprungen) {
          skipped.push(`${userId}: ${roll.error}`);
        } else {
          errors.push(`${userId}: Rollen gescheitert — ${roll.error}`);
          gescheitert++;
        }
      }
    } catch (err) {
      errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
      gescheitert++;
      // Eine frueh geholte, nie bestaetigte Reservierung zurueckgeben. Sie
      // verfaellt zwar nach 10 Minuten von selbst, aber die Ticks liegen acht
      // Stunden auseinander — ohne Freigabe waere der Rollvorgang dieses Tages
      // an einem Fehler verloren, der mit dem Rollen nichts zu tun hatte.
      if (frueheRollReservierung) {
        await releaseNotification(userId, "plan-roll", todayIsoZurich()).catch(() => {});
      }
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
    checked, regenerated, angestossen, gerollt, skipped, errors };
}
