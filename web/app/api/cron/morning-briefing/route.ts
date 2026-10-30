// Periodischer Anstoss für die proaktiven Nachrichten.
//
// DIESE ROUTE ENTSCHEIDET NICHTS MEHR SELBST. Sie ruft für jeden fälligen
// Athleten runDueProactiveWork() auf (lib/proactive.ts) — genau dieselbe
// Funktion, die auch beim Öffnen der App läuft.
//
// WARUM: Vorher gab es die Fälligkeitsregeln zweimal, hier und in
// lib/proactive.ts. Zwei Kopien, die unabhängig voneinander laufen konnten.
// Live-Folge: zwei Nachrichten über denselben Schlafwert in DERSELBEN Sekunde
// (05:04:15). Eine Entscheidungsstelle plus die atomare Reservierung in der
// Datenbank (repo.claimNotification) schliessen das aus.
//
// Sicherheit: Bearer-Token gegen CRON_SECRET; Route ist in proxy.ts über den
// "/api/cron/"-Präfix öffentlich, da externe Cron-Aufrufer kein Session-
// Cookie haben.

import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { runDueProactiveWork } from "@/lib/proactive";
import { KEIN_KANAL } from "@/lib/deliver";
import { getProfilesDueForMorningBriefing } from "@/lib/repo";
import { todayIsoZurich } from "@/lib/time";
import { starteZeitbudget, BEDARF_MODELLNACHRICHT_MS } from "@/lib/cronBudget";
import { meldeLaufLage } from "@/lib/opsAlarm";
import { sofortAnnehmen } from "@/lib/cronAntwort";
import { merkeLauf } from "@/lib/heartbeat";

export const runtime = "nodejs";
// 120 statt 60, aus demselben Grund wie im Athleten-Takt
// (app/api/internal/athlete-tick): der Morgengruss mit DeepSeek V4.1 und
// Denken "high" braucht oft ueber 24 s, und mit 60 s bekam der erste Aufruf
// nur rund 25 s — 19 von 65 Aufrufen brachen vom 25. bis 30.10. ab.
export const maxDuration = 120;

// Sicherheitsabstand zum Vercel-Limit: lieber ein Athlet beim nächsten Tick
// als eine hart abgeschnittene Function, die nichts protokolliert.
const TIME_BUDGET_MS = 45_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Antwort SOFORT — der externe Cron-Dienst bricht nach 30 s ab und
  // deaktiviert den Job nach 25 Fehlschlaegen in Folge. Die Arbeit selbst
  // lief schon vorher durch (Vercel fuehrt nach dem Abbruch weiter aus),
  // es fehlte nur die rechtzeitige Antwort. Siehe lib/cronAntwort.ts.
  return sofortAnnehmen(req, { name: "morning-briefing" }, lauf);
}

async function lauf() {
  // Reserviert die Zeit fuer einen KOMPLETTEN Durchgang, statt nur zu fragen,
  // ob noch Zeit uebrig ist — ein Briefing mit Modellaufruf wurde mit bis zu
  // 28 Sekunden beobachtet und wurde vorher mitten drin abgeschnitten (siehe
  // lib/cronBudget.ts). Der Startwert gilt nur fuer den ersten Athleten,
  // danach zaehlt die gemessene Dauer.
  const budget = starteZeitbudget(TIME_BUDGET_MS, BEDARF_MODELLNACHRICHT_MS, maxDuration * 1000);
  const todayIso = todayIsoZurich();
  const due = await getProfilesDueForMorningBriefing(todayIso);

  let checked = 0;
  let sent = 0;
  let waiting = 0;
  let missed = 0;
  let deferred = 0;
  const details: string[] = [];
  const errors: string[] = [];
  // Zaehlt Athleten, bei denen dieser Durchgang scheiterte — Grundlage fuer
  // die Totalausfall-Meldung (lib/opsAlarm.ts).
  let gescheitert = 0;

  for (const profile of due) {
    if (!budget.reichtNoch()) {
      deferred++;
      continue;
    }
    // ECHTER Zaehler statt due.length: meldeLaufLage bricht bei
    // `gescheitert < checked` ab. Mit due.length als Nenner konnte der
    // Alarm nie feuern, sobald ein einziger Athlet vertagt wurde — und
    // vertagt wird im Morgenfenster regelmaessig, weil ein Modellaufruf
    // rund 28 Sekunden braucht und nur einer pro Tick durchkommt.
    checked++;
    await budget.miss(async () => {
      try {
        const r = await runDueProactiveWork(profile.userId, budget.endetUm());
        if (r.briefing === "gesendet") sent++;
        if (r.briefing === "wartet") waiting++;
        if (r.briefing === "verpasst") missed++;
        // ── WEICHE FEHLER ZAEHLEN AUCH ──────────────────────────────────
        //
        // runDueProactiveWork ist ausdruecklich als "Wirft nie" gebaut und
        // faengt praktisch alles ab. Der catch darunter hatte damit kaum eine
        // Quelle — `ok` war nahezu konstant true, und ein Totalausfall (Modell
        // oder Messenger fuer ALLE weg) meldete gruen. Genau der Fall, fuer den
        // meldeLaufLage gebaut ist.
        //
        // KEIN_KANAL ist ausgenommen: ein Konto ohne Messenger und ohne
        // Web-Aktivitaet ist ein Ruhezustand, kein Fehler. lib/proactive.ts
        // macht diese Unterscheidung fuers Log bereits.
        if (r.briefing === "fehler" && !(r.briefingGrund ?? "").startsWith(KEIN_KANAL)) {
          errors.push(`${profile.userId}: Morgengruss — ${r.briefingGrund ?? "ohne Grund"}`);
          gescheitert++;
        }
        details.push(`${profile.userId.slice(0, 8)}: ${r.briefing} (${r.briefingGrund})`);
      } catch (err) {
        errors.push(`${profile.userId}: ${err instanceof Error ? err.message : String(err)}`);
        gescheitert++;
      }
    });
  }

  // erfolgreich = durchgelaufen ohne Fehler. Sequenziell ist jeder Athlet
  // genau eines von beiden; die Fan-out-Welt kennt zusaetzlich "unbeantwortet".
  await meldeLaufLage("morning-briefing", checked, checked - gescheitert, errors);

  // Die Zahlen persistieren, BEVOR sie zurueckgegeben werden: der externe
  // Cron-Dienst wirft den Antwortkoerper weg. Ohne das bleibt "werden
  // Athleten vertagt?" eine Meinung. Siehe lib/heartbeat.ts merkeLauf.
  await merkeLauf("morning-briefing", { checked, deferred, errors: errors.length, dauerMs: budget.verbrauchtMs(), reserveMs: budget.reserveMs() });

  return {
    // Ehrlich statt dekorativ. Statuscode bleibt bewusst 200 — Begruendung in
    // lib/opsAlarm.ts (meldeLaufLage).
    ok: errors.length === 0,
    checked, faellig: due.length, sent, waiting, missed, deferred, dauerMs: budget.verbrauchtMs(), reserveMs: budget.reserveMs(), details, errors };
}
