// Proaktive Trainings-Rückmeldung im HINTERGRUND — bisher lief syncAllProviders
// (und damit sendPostWorkoutFeedback, siehe lib/sync.ts) NUR beim Öffnen des
// Dashboards oder einem manuellen "Jetzt synchronisieren"-Klick. Nutzer
// wollten aber KEINE Dashboard-Öffnung brauchen, um eine Nachricht nach dem
// Training zu bekommen. Diese Route holt dieselbe Sync-Logik periodisch für
// ALLE Nutzer mit mindestens einer pull-synchronisierbaren Quelle (Strava/
// Whoop/Oura/Garmin) — läuft unabhängig von jedem Seitenaufruf.
//
// Sicherheit: gleiches Muster wie app/api/cron/morning-briefing — Bearer-
// Token gegen CRON_SECRET, Route ist in proxy.ts als öffentlich markiert
// (PUBLIC_PREFIXES "/api/cron/"), da externe Cron-Aufrufer kein Session-
// Cookie haben.
//
// ── DIESE ROUTE IST DER HINTERGRUND-TAKT ────────────────────────────────────
// Ausgelöst von einem EXTERNEN Cron-Dienst alle 10 Minuten (DEPLOYMENT.md
// Abschnitt 13). Sie ist der einzige Zeitplan, den es braucht: hier läuft
// zuerst der Sync und danach runDueProactiveWork() — und darin stecken
// Morgengruss, Gesundheitsalarm, Nährstoff-Hinweis, geplante Erinnerungen,
// das Abholen fertiger Plan-Batches und das Aufhol-Netz für den Uhr-Push.
//
// Die früheren GitHub-Actions-Workflows sind entfernt (Freikontingent
// erschöpft, und ihr Zeitplan ist ohnehin nur "best effort" — in diesem
// Projekt mit bis zu vier Stunden Lücke beobachtet).
//
// Vercels eigener Scheduler ruft NICHT diesen Pfad, sondern die Schwester-
// Route activity-check-vercel (web/vercel.json, alle 30 Minuten seit dem
// Pro-Tarif; davor einmal taeglich als "-daily", weil Hobby jeden haeufigeren
// Cron-Eintrag beim Deploy ablehnte und das einmal das GESAMTE Deployment
// brach). Der eigene Pfad ist kein Zierrat: der Puls unten unterscheidet am
// Pfad, ob der externe 10-Minuten-Takt oder Vercel angeklopft hat — nur der
// externe ist der Takt, den der Waechter (watchdog) ueberwacht.
// syncAllProviders respektiert selbst
// die 5-Minuten-Drosselung pro Verbindung (lib/sync.ts
// MIN_AUTO_SYNC_INTERVAL_MS), ein häufigerer Tick verursacht also keine
// zusätzlichen externen API-Calls, sondern verkürzt nur die Wartezeit bis
// zum nächsten fälligen Sync.

import { runDueProactiveWork } from "@/lib/proactive";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { internerAuthHeader } from "@/lib/internalAuth";
import { getUserIdsForBackgroundWork, loescheAlteStravaEinheiten, raeumeVerarbeiteteUpdates, type ConnectionProvider } from "@/lib/repo";
import { raeumeRechercheCache } from "@/lib/rechercheCache";
import { raeumeGarminEingang } from "@/lib/garminEingang";
import { todayIsoZurich } from "@/lib/time";
import { schuetteFaelligeAus } from "@/lib/empfehlungen";
import { pruefeRegistrierungen } from "@/lib/registrierungen";
import { pruefeProbezeitMails } from "@/lib/probezeitMail";
import { pruefePauseErinnerungen } from "@/lib/aboPauseErinnerung";
import { pruefeEssplaene } from "@/lib/essplanRunde";
import { pflegeBotProfil, pflegeChatBefehle } from "@/lib/telegramProfil";
import { starteZeitbudget, BEDARF_SYNC_MS } from "@/lib/cronBudget";
import { alterMinuten, lesePuls, merkePuls, WATCHDOG_GRENZE_MIN, merkeLauf } from "@/lib/heartbeat";
import { meldeLaufLage, sendeOpsAlarm } from "@/lib/opsAlarm";
import { sofortAnnehmen } from "@/lib/cronAntwort";
import { athletenTick, fehlerAus, type TickErgebnis } from "@/lib/athletenTick";
import { gleichzeitigkeit, kontingentProzent, stravaDeckel, verteile, WORKER_FRIST_MS } from "@/lib/fanout";
import { ladeEngineSettings } from "@/lib/engines/settings";
import { publicAppUrl } from "@/lib/appUrl";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Wie lange eine anwendungsweite Strava-Pause nach einem 429 gilt. */
const STRAVA_SPERRE_MIN = 20;

type Ausgang =
  | { art: "fertig"; ergebnis: TickErgebnis }
  /** 401/404/400 — der Handler lief NIE. Nur hier ist ein Rueckfall sicher. */
  | { art: "abgelehnt"; grund: string }
  /** Angestossen, keine Antwort. Der Arbeiter laeuft sehr wahrscheinlich weiter. */
  | { art: "offen"; grund: string };

/**
 * Einen Athleten an eine eigene Invocation geben.
 *
 * Die drei Ausgaenge sind der Kern: sie zu vermischen war der schwerste Fehler
 * des ersten Entwurfs. "abgelehnt" und "offen" sehen fuer den Aufrufer gleich
 * aus (kein Ergebnis), verlangen aber das Gegenteil — beim einen ist ein
 * Rueckfall richtig, beim anderen waere er ein doppelter Sync.
 */
async function ruftArbeiter(
  userId: string,
  ueberspringe: ConnectionProvider[],
  endetUm: number,
): Promise<Ausgang> {
  const frist = Math.max(5_000, Math.min(WORKER_FRIST_MS, endetUm - Date.now() - 2_000));
  try {
    const res = await fetch(`${publicAppUrl()}/api/internal/athlete-tick`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...internerAuthHeader(),
      },
      body: JSON.stringify({ userId, ueberspringe }),
      signal: AbortSignal.timeout(frist),
    });
    if (res.status === 401 || res.status === 404 || res.status === 400) {
      return { art: "abgelehnt", grund: `HTTP ${res.status}` };
    }
    if (!res.ok) return { art: "offen", grund: `HTTP ${res.status}` };
    return { art: "fertig", ergebnis: (await res.json()) as TickErgebnis };
  } catch (err) {
    return { art: "offen", grund: err instanceof Error ? err.message : String(err) };
  }
}

// Sicherheitsabstand zum Vercel-Limit (analog morning-briefing): lieber ein
// Nutzer beim nächsten Tick als eine hart abgeschnittene Function.
const TIME_BUDGET_MS = 50_000;

/** So lange darf die Essplan-Runde neue Anstoesse beginnen (jeder bis 8 s). */
const ESSPLAN_ZEIT_MS = 12_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Antwort SOFORT — der externe Cron-Dienst bricht nach 30 s ab und
  // deaktiviert den Job nach 25 Fehlschlaegen in Folge. Die Arbeit selbst
  // lief schon vorher durch (Vercel fuehrt nach dem Abbruch weiter aus),
  // es fehlte nur die rechtzeitige Antwort. Siehe lib/cronAntwort.ts.
  return sofortAnnehmen(req, { name: "activity-check" }, () => lauf(req.url));
}

async function lauf(anfrageUrl: string) {
  // Der Anfang der Invocation: das Zeitbudget des Athleten-Laufs rechnet ab
  // hier, nicht ab seiner eigenen Erstellung — die Vorschritte zaehlen mit.
  const laufStart = Date.now();
  // ── PULS ZUERST, VOR ALLER ARBEIT ────────────────────────────────────────
  //
  // Gemessen werden soll "der Tick kam an und war autorisiert" — nicht "der
  // Lauf ist durchgekommen". Am Ende geschrieben waere der Puls genau dann weg,
  // wenn Vercel die Function bei maxDuration hart abschneidet, also im
  // interessantesten Fall.
  //
  // Die beiden Ausloeser werden getrennt gezaehlt: der Pfad "-vercel" (bis
  // zum Pro-Tarif "-daily") ist Vercels eigener Scheduler, alles andere der
  // externe Dienst mit dem 10-Minuten-Takt. Nur letzterer ist der Takt, um
  // den es hier geht. Beide Endungen bleiben erkannt, damit ein noch
  // laufender alter Cron-Eintrag nicht als externer Tick zaehlt.
  const vercelTick = /-(daily|vercel)$/.test(new URL(anfrageUrl).pathname);
  await merkePuls(vercelTick ? "tick-vercel" : "tick-extern");

  // Alte Update-Reservierungen wegraeumen (Entdopplung der Messenger-Updates).
  // Hier statt bei jedem eingehenden Update: das waere ein Schreibvorgang pro
  // Nachricht fuer eine Aufgabe, die einmal am Tag genuegt.
  await raeumeVerarbeiteteUpdates();
  // Recherche-Ergebnisse, die laenger nicht mehr gebraucht wurden. Dieselbe
  // Ueberlegung: einmal am Tag genuegt, und der Speicher soll nicht endlos
  // wachsen.
  await raeumeRechercheCache();
  // Garmin-Pushes, die sich in zwei Wochen nicht verarbeiten liessen: es sind
  // Gesundheitsdaten, sie bleiben nicht laenger liegen als noetig.
  await raeumeGarminEingang();
  // Strava-Einheiten höchstens sieben Tage behalten (Policy 6.2, lib/stravaGrenze.ts). Hier und
  // nicht im Strava-Sync: der ruht bei abgelaufenen Konten, und dort blieben sie sonst liegen.
  try {
    const weg = await loescheAlteStravaEinheiten(todayIsoZurich());
    if (weg > 0) console.info(`Strava-Frist: ${weg} Einheit(en) älter als sieben Tage gelöscht.`);
  } catch (err) {
    console.error("Strava-Frist: alte Einheiten nicht gelöscht:", err);
  }
  // Zeigen die beim Anbieter registrierten Adressen (Telegram-Webhook,
  // Strava-Subscription) noch auf uns? Muss HIER stehen und nicht am
  // jeweiligen Webhook: alle anderen Selbstheilungs-Pfade starten bei einem
  // eingehenden Aufruf, und genau der kommt nicht mehr an, wenn die Adresse
  // ins Leere zeigt. Der Normalfall ist je Registrierung ein
  // Zeichenketten-Vergleich ohne Netzaufruf (lib/registrierungen.ts). Die
  // Funktion wirft nie — eine Diagnose darf den Hintergrund-Takt nicht
  // aufhalten.
  await pruefeRegistrierungen();
  // Befehlsliste und Beschreibung des Telegram-Bots (lib/telegramProfil.ts):
  // im Normalfall ein Vergleich ohne Netzaufruf, nur nach einer Textaenderung
  // drei Aufrufe an Telegram. Wirft nie.
  const botProfil = await pflegeBotProfil();
  if (botProfil.art === "gesetzt" || botProfil.art === "fehlgeschlagen") {
    console.warn("Telegram-Bot-Profil:", JSON.stringify(botProfil));
  }
  // Das Menue je verknuepftem Chat (/heute, /woche, /essplan …): gesetzt beim
  // Verknuepfen, hier nachgezogen — fuer Chats, die schon vorher verknuepft
  // waren, und nach jeder Aenderung der Liste. Normalfall: kein Netzaufruf.
  const chatMenues = await pflegeChatBefehle();
  if (chatMenues.gesetzt > 0 || chatMenues.fehlgeschlagen > 0 || chatMenues.grund) {
    console.warn("Telegram-Menues je Chat:", JSON.stringify(chatMenues));
  }

  // Die zwei Mails zum Ende des freien Zugangs (lib/probezeitMail.ts) und,
  // seit dem 27.11.2026, dieselben zwei Anlaesse im Messenger
  // (lib/probezeitNachricht.ts) — im selben Durchgang, aus derselben Abfrage.
  //
  // HIER und nicht im Athleten-Lauf darunter: dessen Kandidatenliste verlangt
  // eine Geraeteverbindung, und ausgerechnet ein Athlet ohne Uhr muss per Mail
  // erreicht werden. Ausserdem haengt dort alles an `darfProaktiv`, und die
  // Probezeit-Sperre steht darin an erster Stelle — die Mail "dein Zugang ist
  // zu Ende" waere von der Bedingung blockiert, die sie ausloest.
  //
  // Der Normalfall ist EINE Abfrage und danach reine Rechnung: an den
  // allermeisten Tagen ist bei niemandem etwas faellig.
  // Hoechstens TAKT_HOECHSTENS Meldungen und TAKT_FRIST_MS je Runde (lib/taktGrenze.ts):
  // 14 bzw. 30 Tage nach dem Chlauslauf werden sie fuer alle Neuen am selben Tag faellig.
  const probezeitMails = await pruefeProbezeitMails();

  // Die Erinnerung drei Tage vor dem Ende einer Abo-Pause (lib/aboPauseErinnerung.ts)
  // — aus denselben Gruenden wie die Mails hier und nicht im Athleten-Lauf, und
  // aus derselben einen Abfrage.
  const pauseErinnerungen = await pruefePauseErinnerungen();

  // Der Wochen-Ernaehrungsplan (lib/essplanRunde.ts): wer heute seinen Plan
  // bekommt, und das einmalige Angebot an alle, die vor dem Start
  // eingerichtet waren. Aus demselben Grund wie die Mails darueber NICHT im
  // Athleten-Lauf — ein Essplan braucht keine Uhr. Der Plan selbst entsteht in
  // einer eigenen Invocation; hier bleibt es bei einer Abfrage und, am
  // Versandtag, einem kurzen Anstoss je Athlet.
  // Hoechstens ESSPLAN_ANSTOESSE_JE_TAKT Anstoesse und hoechstens 12 s fuer
  // neue (Chlauslauf-Audit, 01.12.2026): die Runde laeuft VOR dem Zeitbudget
  // des Athleten-Laufs und durfte am Versandtag den ganzen Takt fressen.
  const essplaene = await pruefeEssplaene({ bisMs: Date.now() + ESSPLAN_ZEIT_MS });

  // Faellige Empfehlungspraemien ausschuetten (lib/empfehlungen.ts).
  //
  // Auch hier ausserhalb des Athleten-Laufs: der WERBER braucht keine
  // Geraeteverbindung, um eine Praemie zu verdienen — sein Freund hat bezahlt.
  // An den allermeisten Tagen ist die Liste leer und es bleibt bei einer
  // Abfrage. Wirft nie; Fehler stehen im Bericht.
  const empfehlungen = await schuetteFaelligeAus();

  const budget = starteZeitbudget(TIME_BUDGET_MS, BEDARF_SYNC_MS, maxDuration * 1000, laufStart);
  const userIds = await getUserIdsForBackgroundWork();
  let checked = 0;
  let deferred = 0;
  let alerted = 0;
  const errors: string[] = [];
  // Zaehlt Athleten, bei denen in DIESEM Durchgang etwas schiefging.
  let gescheitert = 0;
  // Athleten, die nachweislich durchgelaufen sind — Grundlage fuer die
  // Totalausfall-Meldung unten. Bewusst eigen gezaehlt statt aus checked minus
  // gescheitert gerechnet: dazwischen liegen die Unbeantworteten.
  let erfolgreich = 0;

  // ── WIE VIELE BAHNEN ─────────────────────────────────────────────────────
  //
  // Vercels eigener Cron (Pfad "-vercel", frueher "-daily") laeuft bewusst
  // SEQUENZIELL. Er ist nur das Netz unter dem externen Dienst — zwei
  // Verteiler gleichzeitig waeren doppelt so viele Invocations fuer nichts.
  // Damit entfaellt der Ueberlappungsfall vollstaendig, ohne dass es dafuer
  // neuen Zustand braucht.
  const einstellungen = await ladeEngineSettings();
  const { k, grund: kGrund } = vercelTick
    ? { k: 1, grund: "Vercel-Tagescron: sequenziell" }
    : gleichzeitigkeit(einstellungen.fanoutMax);

  // ── WER BEKOMMT IN DIESEM TICK STRAVA ────────────────────────────────────
  //
  // Stravas Kontingent gehoert der GANZEN Anwendung. Fan-out verdoppelt den
  // Verbrauch sofort, weil aus halbem Durchsatz voller wird — gemessen am
  // 25.08.: 164/2000 im Tag bei vier Athleten und halbem Durchsatz.
  //
  // Begrenzt wird deshalb, wie viele Athleten pro Tick ueberhaupt einen
  // Strava-Sync bekommen. Weil die Athletenliste nach lastBackgroundCheckAt
  // rotiert, verteilt sich das von selbst gleichmaessig. Bei den heutigen vier
  // Athleten greift die Grenze gar nicht (4 <= 20).
  const stand = await lesePuls("kontingent-strava");
  const sperre = await lesePuls("sperre-strava");
  const stravaGesperrt = sperre != null && (alterMinuten(sperre) ?? 999) < STRAVA_SPERRE_MIN;
  const stravaBudget = stravaDeckel(kontingentProzent(stand?.note), stravaGesperrt);
  let stravaVergeben = 0;

  /** Was dieser Athlet auslaesst. Nur Strava, und nur wenn das Budget aus ist. */
  const auslassen = (): ConnectionProvider[] =>
    stravaVergeben++ < stravaBudget ? [] : ["strava"];

  const ergebnisse: TickErgebnis[] = [];
  let offen = 0;
  let abgelehnt = 0;
  // Warum eine EIGENE Liste und nicht errors: ein offener Athlet ist kein
  // Fehlschlag (siehe unten), er darf also weder `ok` kippen noch den
  // Fehlerzaehler hochtreiben. Fuer die Alarmnachricht ist der Grund aber das
  // Einzige, was zaehlt — dort wird beides zusammengefuehrt.
  const offeneGruende: string[] = [];

  if (k === 1) {
    // Der Rueckweg: exakt das bisherige Verhalten, inklusive der
    // pessimistischen Maximum-Regel von cronBudget. Hier laeuft die Arbeit im
    // Verteiler selbst, ein zu optimistischer Start kostet also den Rest des
    // Laufs — genau der Fall, fuer den die Regel gebaut ist.
    for (const userId of userIds) {
      if (!budget.reichtNoch()) {
        deferred++;
        continue;
      }
      await budget.miss(async () => {
        ergebnisse.push(await athletenTick(userId, budget.endetUm(), { ueberspringe: auslassen() }));
      });
    }
  } else {
    const { ergebnisse: r, lage } = await verteile(userIds, k, budget.endetUm(), async (userId) => {
      const ueberspringe = auslassen();
      const ausgang = await ruftArbeiter(userId, ueberspringe, budget.endetUm());
      if (ausgang.art === "fertig") return ausgang.ergebnis;
      if (ausgang.art === "abgelehnt") {
        // 401/404/400 beweisen, dass der Handler NIE lief — hier ist der
        // Rueckfall sicher und richtig. Ein Transportfehler beweist das nicht
        // (ein nie zustande gekommener und ein mitten in der Antwort
        // abgerissener Aufruf sind fuer fetch dieselbe Fehlerklasse), und ein
        // Rueckfall waere dort ein doppelter Sync.
        abgelehnt++;
        errors.push(`${userId}: Arbeiter abgewiesen (${ausgang.grund}) — im Verteiler nachgeholt`);
        return await athletenTick(userId, budget.endetUm(), { ueberspringe });
      }
      // "offen": angestossen, keine Antwort. Der Arbeiter laeuft sehr
      // wahrscheinlich weiter — das ist keine Fehlermeldung, sondern fehlende
      // Buchhaltung. NICHT als Fehler zaehlen, sonst alarmiert ein langsamer
      // Athlet den Betreiber.
      //
      // Den GRUND behalten wir trotzdem. Er unterscheidet zwei Lagen, die
      // sonst identisch aussehen: "ein Athlet war langsam" (Frist abgelaufen)
      // und "der Transport funktioniert gar nicht" — falsche APP_URL, Route
      // nicht deployt, Vercel weist ab. Der zweite Fall macht ALLE Bahnen
      // offen, und dann steht in der Alarmnachricht sonst "Erste Meldung:
      // (keine)".
      //
      // Das ist genau der Fehler, der an diesem Tag dreimal aufgetreten ist:
      // die Diagnose liegt vor und wird weggeworfen.
      offen++;
      offeneGruende.push(`${userId}: keine Antwort (${ausgang.grund})`);
      return null;
    });
    ergebnisse.push(...(r.filter(Boolean) as TickErgebnis[]));
    deferred += lage.vertagt;
  }

  // Unbeantwortete zaehlen als ANGESEHEN (sie wurden angestossen), aber weder
  // als erfolgreich noch als gescheitert — genau der dritte Zustand, fuer den
  // meldeLaufLage umgebaut wurde. Deshalb wird "erfolgreich" hier gezaehlt und
  // nicht aus checked minus gescheitert gerechnet.
  checked = ergebnisse.length + offen;
  for (const e of ergebnisse) {
    const eigene = fehlerAus(e);
    if (eigene.length > 0) gescheitert++;
    else erfolgreich++;
    errors.push(...eigene);
    if (e.proaktiv?.alarm === "gesendet") alerted++;
  }

  // ── GEGENSEITIGE UEBERWACHUNG ────────────────────────────────────────────
  //
  // Der Watchdog prueft den externen Tick, und hier prueft der externe Tick den
  // Watchdog. Stirbt einer von beiden, meldet die andere Seite es — ein
  // EINZELausfall bleibt damit nicht unbemerkt, auch der von Vercels eigenem
  // Cron, den heute niemand mitbekaeme.
  //
  // Am ENDE ist hier richtig: wird die Function vorher abgeschnitten, ist das
  // folgenlos, weil in 10 Minuten der naechste Tick kommt.
  if (!vercelTick) {
    try {
      const wd = await lesePuls("watchdog");

      // "Noch nie gelaufen" ist KEIN Beleg fuer einen Ausfall.
      //
      // Genau daran ist der erste ops-Alarm dieses Projekts entstanden: die
      // Puls-Tabelle wurde am 18.08. angelegt, der Watchdog laeuft ueber
      // Vercel Cron einmal taeglich um 12:00 — und der erste externe Tick am
      // 19.08. um 09:21 fand keine Zeile und meldete ihn als tot. Der
      // Watchdog hat fuer genau diese Lage eine Fehlalarm-Bremse (zweiter,
      // unabhaengiger Beleg), diese Gegenrichtung hatte keine.
      //
      // Statt zu alarmieren wird die Verfallsuhr gestartet
      // (WATCHDOG_GRENZE_MIN): bleibt der
      // Watchdog danach wirklich aus, feuert der Alarm ab dem Startpunkt
      // gemessen — nur eben mit einem Beleg statt mit einer Leerstelle. Die
      // Marke wird NIE aufgefrischt, sonst liefe die Uhr nie ab.
      let bezug = wd;
      if (!wd) {
        const seit = await lesePuls("watchdog-erwartet-seit");
        if (!seit) {
          await merkePuls("watchdog-erwartet-seit", "erster Tick nach dem Deploy — Watchdog noch nicht gelaufen");
          bezug = null;
        } else {
          bezug = seit;
        }
      }

      const alter = alterMinuten(bezug);
      if (alter !== null && alter > WATCHDOG_GRENZE_MIN) {
        await sendeOpsAlarm(
          "watchdog-tot",
          "⚠️ Der tägliche Watchdog-Lauf (Vercel Cron) liefert nicht mehr.\n\n" +
            (wd
              ? `Zuletzt: ${wd.at.toISOString()} (vor ${alter} Min).`
              : `Er ist noch nie gelaufen — seit dem Deploy sind ${alter} Min vergangen.`) +
            "\n\nDer 10-Minuten-Takt läuft — sonst käme diese Nachricht nicht. Es fehlt die Gegenprobe.",
        );
      }
    } catch (err) {
      // Diagnose darf den Lauf nie mitreissen.
      console.error("Watchdog-Gegenprobe fehlgeschlagen:", err);
    }
  }

  // Als EINZIGE der vier Routen mit dem eigenen Zaehler statt checked minus
  // gescheitert: nur hier gibt es den dritten Zustand (angestossen, keine
  // Antwort), und der ist weder das eine noch das andere.
  //
  // Die offenen Gruende gehen MIT in die Meldung. Der Alarm feuert ohnehin nur
  // bei erfolgreich === 0 — und genau dann ist "keine Antwort von
  // http://localhost:3000/api/internal/athlete-tick" die Information, die den
  // Betreiber in einer Sekunde zur Ursache fuehrt, statt ihn bei den
  // Zugangsdaten eines Athleten suchen zu lassen.
  await meldeLaufLage("activity-check", checked, erfolgreich, [...errors, ...offeneGruende]);

  // Die Zahlen persistieren, BEVOR sie zurueckgegeben werden: der externe
  // Cron-Dienst wirft den Antwortkoerper weg. Ohne das bleibt "werden
  // Athleten vertagt?" eine Meinung. Siehe lib/heartbeat.ts merkeLauf.
  await merkeLauf("activity-check", {
    checked,
    deferred,
    errors: errors.length,
    dauerMs: budget.verbrauchtMs(),
    // Die Reserve stammt aus budget.miss() und ist nur im sequenziellen Weg
    // gemessen — bei k > 1 misst der Verteiler Wartezeit, nicht Arbeit.
    reserveMs: k === 1 ? budget.reserveMs() : undefined,
    offen,
    abgelehnt,
    bahnen: k,
    // Zwei Faelle, in denen die Zahlen allein in die Irre fuehren.
    //
    // (1) Nur offene Bahnen: "offen=4" sagt nicht, WARUM. /admin soll den
    //     Grund zeigen, ohne dass jemand auf einen Alarm wartet.
    //
    // (2) Vercels eigener Cron schreibt in DIESELBE Zeile (er re-exportiert
    //     denselben Handler, activity-check-vercel/route.ts). Er laeuft
    //     bewusst sequenziell — wer die Zeile kurz danach liest, saehe
    //     "bahnen=1" und hielte den Fan-out fuer abgeschaltet. Der naechste
    //     10-Minuten-Tick ueberschreibt das zwar binnen Minuten, aber in
    //     genau diesen Minuten wuerde man das Falsche schliessen.
    //
    // Bewusst KEINE eigene Puls-Zeile fuer die Vercel-Variante: dort ist
    // "der letzte Lauf gewinnt" die richtige Anzeige, nicht ein Problem.
    hinweis: vercelTick
      ? "Vercel-Cron (sequenziell), nicht der 10-Minuten-Takt"
      : offen > 0 && erfolgreich === 0
        ? offeneGruende[0]
        : undefined,
  });

  return {
    // Ehrlich statt dekorativ: Dienste mit Schluesselwort-Ueberwachung koennen
    // darauf anschlagen. Der Statuscode bleibt bewusst 200 — Begruendung in
    // lib/opsAlarm.ts (meldeLaufLage).
    ok: errors.length === 0,
    checked,
    erfolgreich,
    deferred,
    // Angestossen, keine Antwort. Kein Fehler, aber auch kein Erfolg — und der
    // Grund, warum die Alarm-Bedingung auf "erfolgreich" umgestellt wurde.
    offen,
    offeneGruende,
    abgelehnt,
    bahnen: k,
    bahnenGrund: kGrund,
    stravaBudget,
    // Die Mails zum Ende des freien Zugangs. Steht hier, weil ein stiller
    // Ausfall genau die Athleten traefe, die man nicht mehr erreicht — an den
    // meisten Tagen ist gesendet=0 und das ist der Normalfall.
    probezeitMails,
    pauseErinnerungen,
    essplaene,
    empfehlungen,
    alerted,
    // Fuer die Diagnose: reissen wir das Budget regelmaessig, steht hier eine
    // hohe Reserve neben einem hohen deferred — dann ist ein Durchgang zu
    // langsam, nicht der Cron zu selten.
    dauerMs: budget.verbrauchtMs(),
    reserveMs: budget.reserveMs(),
    errors,
  };
}
