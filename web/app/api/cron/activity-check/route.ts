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
// Bewusst NICHT in web/vercel.json mit einem 10-Minuten-Takt: Vercels
// Hobby-Tier lehnt beim Deploy JEDEN Cron-Eintrag ab, der öfter als 1×/Tag
// laufen soll ("Hobby accounts are limited to daily cron jobs"), und das brach
// einmal das GESAMTE Deployment, nicht nur diesen Cron. Der tägliche
// Anstoss liegt deshalb in einer eigenen Route (activity-check-daily).
// syncAllProviders respektiert selbst
// die 5-Minuten-Drosselung pro Verbindung (lib/sync.ts
// MIN_AUTO_SYNC_INTERVAL_MS), ein häufigerer Tick verursacht also keine
// zusätzlichen externen API-Calls, sondern verkürzt nur die Wartezeit bis
// zum nächsten fälligen Sync.

import { runDueProactiveWork } from "@/lib/proactive";
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { getUserIdsForBackgroundWork, raeumeVerarbeiteteUpdates, updateAthleteProfile } from "@/lib/repo";
import { syncAllProviders } from "@/lib/sync";
import { starteZeitbudget, BEDARF_SYNC_MS } from "@/lib/cronBudget";
import { alterMinuten, lesePuls, merkePuls, WATCHDOG_GRENZE_MIN, merkeLauf } from "@/lib/heartbeat";
import { meldeLaufLage, sendeOpsAlarm } from "@/lib/opsAlarm";
import { sofortAnnehmen } from "@/lib/cronAntwort";

export const runtime = "nodejs";
export const maxDuration = 60;

// Sicherheitsabstand zum Vercel-Limit (analog morning-briefing): lieber ein
// Nutzer beim nächsten Tick als eine hart abgeschnittene Function.
const TIME_BUDGET_MS = 50_000;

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
  // ── PULS ZUERST, VOR ALLER ARBEIT ────────────────────────────────────────
  //
  // Gemessen werden soll "der Tick kam an und war autorisiert" — nicht "der
  // Lauf ist durchgekommen". Am Ende geschrieben waere der Puls genau dann weg,
  // wenn Vercel die Function bei maxDuration hart abschneidet, also im
  // interessantesten Fall.
  //
  // Die beiden Ausloeser werden getrennt gezaehlt: der Pfad "-daily" ist
  // Vercels eigener Tages-Cron, alles andere der externe Dienst mit dem
  // 10-Minuten-Takt. Nur letzterer ist der Takt, um den es hier geht.
  const vercelTick = new URL(anfrageUrl).pathname.endsWith("-daily");
  await merkePuls(vercelTick ? "tick-vercel" : "tick-extern");

  // Alte Update-Reservierungen wegraeumen (Entdopplung der Messenger-Updates).
  // Hier statt bei jedem eingehenden Update: das waere ein Schreibvorgang pro
  // Nachricht fuer eine Aufgabe, die einmal am Tag genuegt.
  await raeumeVerarbeiteteUpdates();

  const budget = starteZeitbudget(TIME_BUDGET_MS, BEDARF_SYNC_MS, maxDuration * 1000);
  const userIds = await getUserIdsForBackgroundWork();
  let checked = 0;
  let deferred = 0;
  let alerted = 0;
  const errors: string[] = [];
  // Zaehlt Athleten, bei denen in DIESEM Durchgang etwas schiefging — Grundlage
  // fuer die Totalausfall-Meldung unten.
  let gescheitert = 0;

  for (const userId of userIds) {
    // Fragt "reicht die Zeit fuer einen KOMPLETTEN Durchgang?", nicht "ist noch
    // Zeit uebrig?" — sonst startet jemand bei 49.9 s und wird von Vercel mitten
    // in der Arbeit abgeschnitten (siehe lib/cronBudget.ts).
    if (!budget.reichtNoch()) {
      deferred++;
      continue;
    }
    checked++;
    await budget.miss(async () => {
      const fehlerVorher = errors.length;
      try {
        const result = await syncAllProviders(userId, { force: false });
        for (const e of result.errors) errors.push(`${userId}: ${e}`);
      } catch (err) {
        errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
      }

      // SOFORT nach dem Sync, nicht erst am Schleifenende.
      //
      // Warum das ein echter Fehler war: runDueProactiveWork() unten prueft, ob
      // der letzte Hintergrund-Lauf laenger als 25 Minuten her ist, und synct
      // dann selbst nach. Wurde der Zeitstempel erst DANACH gesetzt, war die
      // Bedingung beim ersten Tick nach jeder Cron-Luecke immer erfuellt — jeder
      // Athlet wurde also ZWEIMAL synchronisiert, direkt vor dem Modellaufruf,
      // in derselben 60-Sekunden-Invocation. Ausgerechnet nach einem Ausfall,
      // wenn man aufholen will, war der Lauf damit am teuersten und brach am
      // ehesten ab.
      try {
        await updateAthleteProfile(userId, { lastBackgroundCheckAt: new Date() });
      } catch {
        // Reine Anzeige-Information — darf den Sync nie scheitern lassen.
      }

      // Alarmprüfung NICHT mehr direkt hier — sie läuft über
      // runDueProactiveWork (lib/proactive.ts), damit sie derselben
      // Aufwach-Schranke unterliegt wie der Morgengruss. Genau das fehlte:
      // der Alarm hatte gar keine Zeitprüfung und ging um 05:04 Uhr raus,
      // während der Athlet noch schlief und Garmin erst einen Teil der Nacht
      // geschrieben hatte ("nur 3 Stunden Schlaf" — endgültig waren es 4.6).
      try {
        const r = await runDueProactiveWork(userId, budget.endetUm());
        if (r.alarm === "gesendet") alerted++;
      } catch (err) {
        errors.push(`${userId}: Proaktiv-Lauf: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (errors.length > fehlerVorher) gescheitert++;
    });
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
      // Statt zu alarmieren wird die 36-Stunden-Uhr gestartet: bleibt der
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

  await meldeLaufLage("activity-check", checked, checked - gescheitert, errors);

  // Die Zahlen persistieren, BEVOR sie zurueckgegeben werden: der externe
  // Cron-Dienst wirft den Antwortkoerper weg. Ohne das bleibt "werden
  // Athleten vertagt?" eine Meinung. Siehe lib/heartbeat.ts merkeLauf.
  await merkeLauf("activity-check", { checked, deferred, errors: errors.length, dauerMs: budget.verbrauchtMs(), reserveMs: budget.reserveMs() });

  return {
    // Ehrlich statt dekorativ: Dienste mit Schluesselwort-Ueberwachung koennen
    // darauf anschlagen. Der Statuscode bleibt bewusst 200 — Begruendung in
    // lib/opsAlarm.ts (meldeLaufLage).
    ok: errors.length === 0,
    checked,
    deferred,
    alerted,
    // Fuer die Diagnose: reissen wir das Budget regelmaessig, steht hier eine
    // hohe Reserve neben einem hohen deferred — dann ist ein Durchgang zu
    // langsam, nicht der Cron zu selten.
    dauerMs: budget.verbrauchtMs(),
    reserveMs: budget.reserveMs(),
    errors,
  };
}
