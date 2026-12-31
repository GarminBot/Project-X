// Führt die eigentliche Plan-Neuerstellung in einer EIGENEN, frisch getakteten
// Function-Invocation aus — dafür angelegt, weil lib/plan.ts deferPlanRegeneration
// (über Next.js' after()) bisher regeneratePlanFromFullContext DIREKT im
// Hintergrund derselben Anfrage aufrief. after() gewährt aber KEIN
// zusätzliches Zeitbudget: die Gesamtlaufzeit (sichtbare Antwort + after()-
// Callback) bleibt weiterhin durch das maxDuration der AUSLÖSENDEN Route
// begrenzt (60s, Vercel-Hobby-Tier-Deckel). Bei einem Chat-Tool-Aufruf war
// davor bereits Zeit für die gestreamte Antwort verbraucht, beim manuellen
// "Jetzt abgleichen"-Button (lib/actions.ts regeneratePlanNowAction) bestand
// dasselbe Risiko latent — der Sonnet-Aufruf in lib/phasePlan.ts
// generatePlanFromKnowledge (bis zu 16000 Output-Tokens) kann je nach
// tatsächlicher Länge durchaus über die verbleibende Zeit hinausgehen. Ein
// harter Vercel-Timeout killt die Function OHNE dass ein try/catch greift —
// weder Erfolg noch Fehler wird dabei je in
// athlete_profiles.plan_last_regeneration(_at|_error) festgehalten, der Athlet
// sieht auf /plan schlicht nichts Neues, ohne jede Fehlermeldung. Live an
// echten Produktionsdaten bestätigt: zwei Chat-Anstösse blieben so
// tagelang spurlos wirkungslos.
//
// Diese Route wird per einfachem, kurz laufenden HTTP-POST aus dem after()
// heraus angestossen (siehe lib/plan.ts deferPlanRegeneration) — sobald der
// Request hier ankommt, läuft er als GANZ EIGENE Vercel-Invocation mit
// eigenem, vollem 60s-Budget, unabhängig davon, wie viel Zeit die auslösende
// Anfrage bereits verbraucht hatte.
//
// Auth: kein Nutzer-Session-Cookie (das ist ein Server-zu-Server-Aufruf ohne
// Browser dahinter), sondern INTERNAL_SECRET als Bearer-Token — seit dem
// 05.09.2026 ein eigenes Geheimnis (lib/internalAuth.ts). Bis dahin war es
// CRON_SECRET, zweckentfremdet — und das steht in Cron-URLs, also in Logs.

import { schreibePlanInKalender } from "@/lib/calendar/write";
import { revalidatePath } from "next/cache";
import { planeNachAnstoss, regeneratePlanFromFullContext, syncPlanToWatch } from "@/lib/plan";
import { mitSpur, spurAbschluss } from "@/lib/llm/kontext";
import { istInternerAufruf } from "@/lib/internalAuth";
import { meldeNachGespraech } from "@/lib/planMeldungPflege";

export const runtime = "nodejs";
// 300 statt 60 (30.08.2026): dieselbe Entdeckung wie in app/api/coach/route.ts
// — mit Fluid compute erlaubt auch der Hobby-Tarif bis zu 300 s. Bei 60 blieb
// der Frist-Arithmetik unten (Budget minus Vorlauf minus Reserve) je nach
// Ausloeser nur 18-49 s fuer den Modellaufruf, und GLMs gemessener
// Latenz-Schwanz (21/33/48 s bei langsamen Anbietern, die schema-gebundene
// Antworten am Stueck liefern) riss da durch: in Produktion scheiterte der
// vollstaendige Neuaufbau bei ALLEN vier Athleten tagelang reihum mit
// "laenger als N Sekunden gebraucht", waehrend nur der damalige rollende Tag die
// Plaene am Leben hielt. Seit dem 12.11.2026 traegt dieser Neuaufbau auch die
// Wochenplanung (lib/wochenplanung.ts) — er muss also durchkommen. Die Frist skaliert automatisch mit (budgetEndetUm
// leitet sich aus maxDuration ab).
//
// 800 statt 300 (07.09.2026, Pro-Tarif): der vollstaendige Neuaufbau ist der
// laengste Modellaufruf im Projekt, und 800 s ist die Obergrenze, die Vercel
// mit Fluid compute auf Pro zulaesst. Ein Deploy mit diesem Wert auf einem
// Hobby-Projekt schlaegt beim Bauen fehl ("maxDuration must be between 1 and
// 300") — das ist gewollt: lieber ein roter Build als ein Wert, der still
// auf 300 gedeckelt wird und die Frist-Arithmetik unten belügt.
export const maxDuration = 800;

export async function POST(req: Request) {
  // Eigene Spur: die Neuplanung laeuft als eigene Invocation, angestossen aus
  // einer Chat-Nachricht oder einem Cron — sie darf weder deren Budget
  // aufbrauchen noch deren Kennung erben.
  return mitSpur({ quelle: "intern" }, async () => {
    try {
      return await planNeuErstellen(req);
    } finally {
      spurAbschluss();
    }
  });
}

async function planNeuErstellen(req: Request) {
  // Ab hier laeuft Vercels Uhr. Das Budget wird bis zum Modellaufruf
  // durchgereicht, damit dessen Frist sich nach der TATSAECHLICH verbleibenden
  // Zeit richtet — vorher stand sie fest auf 38 Sekunden, unabhaengig davon,
  // wieviel der Kontext-Aufbau schon verbraucht hatte.
  const budgetEndetUm = Date.now() + maxDuration * 1000;
  if (!istInternerAufruf(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const body = (await req.json()) as {
    userId?: string;
    source?: string;
    forcePush?: boolean;
    mode?: "plan" | "watch";
    /** Direkt rechnen statt ueber die Batches API — sonst liefe der Rueckfall im Kreis. */
    direktErzwingen?: boolean;
    /** Die Wochenplanung am Sonntagabend (lib/wochenplanung.ts): ab Montag statt ab heute. */
    wochenplanung?: boolean;
    /**
     * Der Zeitpunkt des Anstosses (lib/plan.ts deferPlanRegeneration, seit dem 30.11.2026).
     * Dann plant die Route als Nachlauf (planeNachAnstoss): sie wartet auf einen laufenden
     * Neuaufbau und eine kurze Ruhe auf /profil, statt am laufenden zu scheitern.
     */
    angestossenUm?: number;
    /** Der Anlass betrifft eine Woche: die Umplanung reicht, wenn sie ihn findet (lib/umplanungAblauf.ts). */
    klein?: boolean;
    /** Er hat es im Gespraech gesagt: warum neu geplant wird, in einem Satz. Danach erfaehrt er, was sich geaendert hat. */
    gespraech?: string;
  };
  if (!body.userId) {
    return new Response("userId erforderlich", { status: 400 });
  }

  // ZWEI MODI IN DERSELBEN ROUTE, bewusst ohne eigenen Zustandsautomaten.
  //
  // "watch" ist die Garmin-Phase: alte Uhr-Termine entfernen, neue pushen.
  // Sie lief bisher im Anschluss an die Planung in DERSELBEN Invocation und
  // war damit ein zweiter, unabhängiger Weg ins Timeout — gemessen 10 bis 20
  // sequenzielle Garmin-Requests plus zwei getrennte Sitzungsaufbauten, also
  // 5 bis 19 Sekunden, die zusätzlich zum Modellaufruf ins 60-Sekunden-Budget
  // mussten. Schlimmer noch: der Erfolg der Planung war zu diesem Zeitpunkt
  // bereits protokolliert, ein Abbruch hier hätte also einen protokollierten
  // Erfolg neben einer halb aktualisierten Uhr hinterlassen.
  if (body.mode === "watch") {
    // forcePush heisst hier: der Athlet hat die Neuplanung selbst angestossen
    // und damit Garmin freigegeben. Sonst entscheidet sein Auto-Push.
    await syncPlanToWatch(body.userId, { garminFreigabe: body.forcePush === true });
    // Der Kalender haengt hier mit dran und nicht an einem eigenen Ausloeser:
    // beide spiegeln denselben Plan nach aussen, beide sind langsam genug, um
    // nicht ins Budget des Ausloesers zu gehoeren, und beide muessen nach
    // JEDER Planaenderung laufen. Zwei Mechanismen dafuer waeren zwei Stellen,
    // an denen man einen Ausloeser vergessen kann.
    // Wirft nie — ein Kalender-Problem darf den Uhr-Abgleich nicht mitreissen.
    const kal = await schreibePlanInKalender(body.userId);
    if (kal.fehler) console.warn(`Kalender-Schreiben für ${body.userId}: ${kal.fehler}`);
    revalidatePath("/plan");
    return Response.json({ ok: true, mode: "watch", kalender: kal });
  }

  if (!body.source) {
    return new Response("source erforderlich", { status: 400 });
  }

  // ── EIN ANSTOSS GEHT NIE VERLOREN (30.11.2026, lib/planAnstoss.ts) ─────────
  //
  // Bis hierher scheiterte ein Anstoss am laufenden Neuaufbau ("eine andere laeuft
  // bereits") — auch wenn jener seine Eingaben VOR der Aenderung gelesen hatte. Mit dem
  // Zeitpunkt wartet er und plant danach genau einmal mit dem neusten Stand. Ohne ihn
  // (die Wochenplanung, ein Aufruf aus einem alten Deployment) gilt der bisherige Weg.
  if (typeof body.angestossenUm === "number" && Number.isFinite(body.angestossenUm) && body.wochenplanung !== true) {
    const nachlauf = await planeNachAnstoss(body.userId, {
      source: body.source,
      forcePush: body.forcePush ?? false,
      direktErzwingen: body.direktErzwingen ?? false,
      angestossenUm: body.angestossenUm,
      budgetEndetUm,
      klein: body.klein === true,
      gespraech: body.gespraech,
    });
    revalidatePath("/");
    revalidatePath("/plan");
    if (body.gespraech && nachlauf.ok) {
      const { userId } = body;
      // Eine eigene Spur mit der Zeit, die noch bleibt: nur das Senden wartet damit auf seine offene Antwort
      // (lib/antwortZuerst.ts). Am Neuaufbau davor wuerde sie die Fristen der Modellaufrufe aendern.
      const zeile = await mitSpur({ quelle: "intern", budgetMs: budgetEndetUm - Date.now() }, () => meldeNachGespraech(userId));
      if (zeile) console.log(`Plan-Nachlauf fuer ${userId}: ${zeile}`);
    }
    return Response.json(nachlauf);
  }

  const result = await regeneratePlanFromFullContext(
    body.userId,
    body.source,
    body.forcePush ?? false,
    budgetEndetUm,
    body.direktErzwingen ?? false,
    body.wochenplanung === true ? "wochenplanung" : "neuaufbau",
  );
  // Hier statt im dispatchenden after() (lib/plan.ts deferPlanRegeneration) —
  // erst HIER steht das tatsächliche Ergebnis fest, der Dispatch-Aufruf
  // kehrt ja typischerweise schon nach dem 10s-Verbindungs-Timeout zurück,
  // lange bevor die Neuplanung fertig ist.
  revalidatePath("/");
  revalidatePath("/plan");
  return Response.json(result);
}
