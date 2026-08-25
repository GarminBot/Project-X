// Abend-Anstoss für den Nährstoff-Hinweis.
//
// Wie die beiden anderen Cron-Routen entscheidet auch diese nichts mehr
// selbst — sie ruft runDueProactiveWork() auf (lib/proactive.ts). Dort steckt
// die Uhrzeit-Regel (ab 18 Uhr) und die atomare Reservierung, die verhindert,
// dass zwei gleichzeitig laufende Anstösse zwei Nachrichten erzeugen.
//
// Dass alle drei Routen dieselbe Funktion aufrufen, ist Absicht: sie sind nur
// unterschiedliche Weckrufe zu unterschiedlichen Tageszeiten. Was tatsächlich
// fällig ist, entscheidet eine einzige Stelle.

import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { runDueProactiveWork } from "@/lib/proactive";
import { KEIN_KANAL } from "@/lib/deliver";
import { getUserIdsForBackgroundWork } from "@/lib/repo";
import { starteZeitbudget, BEDARF_MODELLNACHRICHT_MS } from "@/lib/cronBudget";
import { meldeLaufLage } from "@/lib/opsAlarm";
import { sofortAnnehmen } from "@/lib/cronAntwort";
import { merkeLauf } from "@/lib/heartbeat";

export const runtime = "nodejs";
export const maxDuration = 60;

const TIME_BUDGET_MS = 45_000;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Antwort SOFORT — der externe Cron-Dienst bricht nach 30 s ab und
  // deaktiviert den Job nach 25 Fehlschlaegen in Folge. Die Arbeit selbst
  // lief schon vorher durch (Vercel fuehrt nach dem Abbruch weiter aus),
  // es fehlte nur die rechtzeitige Antwort. Siehe lib/cronAntwort.ts.
  return sofortAnnehmen(req, { name: "nutrition-check" }, lauf);
}

async function lauf() {
  // Reserviert die Zeit fuer einen KOMPLETTEN Durchgang (siehe lib/cronBudget.ts).
  const budget = starteZeitbudget(TIME_BUDGET_MS, BEDARF_MODELLNACHRICHT_MS, maxDuration * 1000);
  const userIds = await getUserIdsForBackgroundWork();
  let checked = 0;
  let sent = 0;
  let deferred = 0;
  const errors: string[] = [];
  // Zaehlt Athleten, bei denen dieser Durchgang scheiterte — Grundlage fuer
  // die Totalausfall-Meldung (lib/opsAlarm.ts).
  let gescheitert = 0;

  for (const userId of userIds) {
    // continue statt break: so stimmt der deferred-Zaehler und man sieht in der
    // Antwort, wie viele in diesem Tick nicht mehr drankamen.
    if (!budget.reichtNoch()) {
      deferred++;
      continue;
    }
    checked++;
    await budget.miss(async () => {
      try {
        const r = await runDueProactiveWork(userId, budget.endetUm());
        if (r.ernaehrung === "gesendet") sent++;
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
        if (r.ernaehrung === "fehler" && !(r.ernaehrungGrund ?? "").startsWith(KEIN_KANAL)) {
          errors.push(`${userId}: Naehrstoff-Hinweis — ${r.ernaehrungGrund ?? "ohne Grund"}`);
          gescheitert++;
        }
      } catch (err) {
        errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
        gescheitert++;
      }
    });
  }

  // erfolgreich = durchgelaufen ohne Fehler. Sequenziell ist jeder Athlet
  // genau eines von beiden; die Fan-out-Welt kennt zusaetzlich "unbeantwortet".
  await meldeLaufLage("nutrition-check", checked, checked - gescheitert, errors);

  // Die Zahlen persistieren, BEVOR sie zurueckgegeben werden: der externe
  // Cron-Dienst wirft den Antwortkoerper weg. Ohne das bleibt "werden
  // Athleten vertagt?" eine Meinung. Siehe lib/heartbeat.ts merkeLauf.
  await merkeLauf("nutrition-check", { checked, deferred, errors: errors.length, dauerMs: budget.verbrauchtMs(), reserveMs: budget.reserveMs() });

  return {
    // Ehrlich statt dekorativ. Statuscode bleibt bewusst 200 — Begruendung in
    // lib/opsAlarm.ts (meldeLaufLage).
    ok: errors.length === 0,
    checked, sent, deferred, dauerMs: budget.verbrauchtMs(), reserveMs: budget.reserveMs(), errors };
}
