// Waechter ueber den Hintergrund-Takt.
//
// ── WARUM ES DEN BRAUCHT ───────────────────────────────────────────────────
// Der 10-Minuten-Takt kommt von einem EXTERNEN Cron-Dienst, der nirgends im
// Repo steht (Vercel Hobby erlaubt nur einen Lauf pro Tag und Job). Faellt er
// aus, laeuft die App weiter — nur ohne Rueckmeldung nach dem Training, ohne
// geplante Erinnerungen, ohne Alarme, ohne Uhr-Push und ohne das Abholen
// fertiger Plan-Batches. Von aussen sieht das aus wie ein ruhiger Tag.
//
// Besonders tueckisch ist der TEILausfall: Vercels Tages-Crons feuern weiter
// und liefern Morgengruss und einen Sync pro Tag. Es sieht also alles zu
// funktionieren, waehrend genau das fehlt, was den Takt ausmacht. Und der
// wahrscheinlichste Ausfall ist ein dauerhafter — Gratis-Cron-Dienste
// deaktivieren einen Job nach wiederholten Fehlschlaegen von selbst.
//
// ── VIER LAGEN, UND EINE EHRLICHE UNTERGRENZE ──────────────────────────────
// 1. GEGENSEITIG: dieser Lauf prueft den externen Tick (60 Min), der externe
//    Tick prueft diesen Lauf (36 h). Jeder EINZELausfall wird gemeldet.
// 2. Das Banner auf /admin — braucht gar kein Cron-System, nur einen Aufruf.
// 3. Der externe Cron-Dienst meldet Fehlschlaege und Deaktivierungen selbst
//    per E-Mail (muss der Betreiber dort einmalig einschalten, siehe
//    DEPLOYMENT.md). Das ueberlebt sogar einen Vercel-Totalausfall.
// 4. Die Untergrenze, die sich nicht wegdesignen laesst: sterben BEIDE
//    Cron-Systeme gleichzeitig, meldet in der App niemand mehr etwas. Dann
//    bleibt die Morgennachricht aus — und der Betreiber ist selbst einer der
//    vier Athleten, merkt es also binnen eines Tages. Das ist keine Garantie,
//    sondern die ehrliche Grenze.
import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { TAKT_GRENZE_MIN, alterMinuten, lesePuls, merkePuls } from "@/lib/heartbeat";
import { sendeOpsAlarm, taktAlarmText } from "@/lib/opsAlarm";
import { getAeltesterHintergrundCheck } from "@/lib/repo";
import { publicAppUrl } from "@/lib/appUrl";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Das VORIGE Urteil lesen, BEVOR der eigene Puls es ueberschreibt — daran
  // haengt die Entwarnung.
  const vorher = await lesePuls("watchdog");
  const warAlarm = vorher?.note === "alarm";

  await merkePuls("watchdog");

  const extern = await lesePuls("tick-extern");
  const alterMin = alterMinuten(extern);
  const taktTot = alterMin === null || alterMin > TAKT_GRENZE_MIN;

  // ── ZWEITER, UNABHAENGIGER BELEG ─────────────────────────────────────────
  //
  // Fehlalarm-Bremse fuer den allerersten Lauf nach dem Deploy: die Puls-Zeile
  // existiert dann noch gar nicht, und "nie gesehen" saehe aus wie "tot". Der
  // zweite Beleg kommt aus einer Spalte, die es laengst gibt und die NUR der
  // Cron schreibt. Erst wenn BEIDE alt sind, ist es ein echter Ausfall.
  const aeltester = await getAeltesterHintergrundCheck();
  const athletAlterMin = aeltester ? Math.round((Date.now() - aeltester.getTime()) / 60_000) : null;
  const zweiterBeleg = athletAlterMin === null || athletAlterMin > TAKT_GRENZE_MIN;

  let gemeldet = false;
  if (taktTot && zweiterBeleg) {
    gemeldet = await sendeOpsAlarm(
      "takt-tot",
      taktAlarmText(alterMin, extern?.at.toISOString() ?? null, `${publicAppUrl()}/api/cron/watchdog?secret=…`),
    );
  } else if (warAlarm) {
    gemeldet = await sendeOpsAlarm("takt-wieder-da", "✅ Der Hintergrund-Takt läuft wieder.");
  }

  await merkePuls("watchdog", taktTot && zweiterBeleg ? "alarm" : "ok");

  // Bewusst vollstaendig: so laesst sich der Waechter selbst von Hand pruefen,
  // indem man /api/cron/watchdog?secret=… im Browser oeffnet.
  return Response.json({
    ok: true,
    verdikt: taktTot && zweiterBeleg ? "alarm" : "ok",
    externLetzterTick: extern?.at.toISOString() ?? null,
    externAlterMin: alterMin,
    aeltesterAthletCheck: aeltester?.toISOString() ?? null,
    athletAlterMin,
    grenzeMin: TAKT_GRENZE_MIN,
    alarmGemeldet: gemeldet,
    vorigesUrteil: vorher?.note ?? null,
  });
}
