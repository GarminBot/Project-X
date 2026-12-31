// Waechter ueber den Hintergrund-Takt.
//
// ── WARUM ES DEN BRAUCHT ───────────────────────────────────────────────────
// Der 10-Minuten-Takt kommt von einem EXTERNEN Cron-Dienst, der nirgends im
// Repo steht (bis zum Pro-Tarif erlaubte Vercel Hobby nur einen Lauf pro Tag
// und Job; der externe Dienst bleibt auch jetzt, als zweites Bein). Faellt er
// aus, laeuft die App weiter — nur ohne Rueckmeldung nach dem Training, ohne
// geplante Erinnerungen, ohne Alarme, ohne Uhr-Push und ohne das Abholen
// fertiger Plan-Batches. Von aussen sieht das aus wie ein ruhiger Tag.
//
// Besonders tueckisch ist der TEILausfall: Vercels eigene Crons feuern weiter
// und liefern Morgengruss und einen Sync alle 30 Minuten. Es sieht also alles
// zu funktionieren, waehrend genau das fehlt, was den Takt ausmacht. Und der
// wahrscheinlichste Ausfall ist ein dauerhafter — Gratis-Cron-Dienste
// deaktivieren einen Job nach wiederholten Fehlschlaegen von selbst.
//
// ── VIER LAGEN, UND EINE EHRLICHE UNTERGRENZE ──────────────────────────────
// 1. GEGENSEITIG: dieser Lauf (stuendlich, vercel.json) prueft den externen
//    Tick (60 Min), der externe Tick prueft diesen Lauf (WATCHDOG_GRENZE_MIN,
//    lib/heartbeat.ts). Jeder EINZELausfall wird gemeldet.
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
import { getAeltesterHintergrundCheck, loescheAlteGarminZugaenge, raeumeScheduledMessages } from "@/lib/repo";
import { raeumeRateLimits } from "@/lib/rateLimit";
import { raeumeMcpAuf } from "@/lib/mcp/oauthRepo";

/**
 * MCP (lib/mcp/oauthRepo.ts): abgelaufene Codes und Tokens, und KI-Apps, die
 * sich registriert, aber nie verbunden haben — Claude registriert sich bei
 * jeder neuen Verbindung neu. Wirft nie: fehlt die Migration, faellt nur das
 * Aufraeumen weg, nicht der Waechter.
 */
async function raeumeMcpLeise(): Promise<{ codes: number; tokens: number; clients: number } | null> {
  try {
    return await raeumeMcpAuf();
  } catch (err) {
    console.warn("raeumeMcpAuf fehlgeschlagen:", err instanceof Error ? err.message : err);
    return null;
  }
}
import { publicAppUrl } from "@/lib/appUrl";
import { BUDGET_WARNSCHWELLE, NOTBREMSE_USD, budgetAlarmStufe, gesamtlage } from "@/lib/budget";
import { leseKontenUeberGrenze } from "@/lib/usage";
import { meldeSportOhneProfil } from "@/lib/sportOhneProfil";

/**
 * Die Kostenlage an den Betreiber — im selben Stundenlauf wie der Takt.
 *
 * Drei Meldungen, jede hoechstens einmal am Tag (sendeOpsAlarm reserviert
 * je Art und Tag): 80 % der Gesamtgrenze, die Gesamtgrenze selbst (dann ist
 * der Coach fuer ALLE aus), und jedes Konto, dessen eigene Notbremse greift
 * (fast immer ein Skript, ein gestohlenes Cookie oder eine Schleife im
 * eigenen Code). Bis zum 15.09.2026 stand all das nur auf /admin und im
 * Vercel-Log — der Betreiber erfuhr vom Stopp, wenn sich jemand beschwerte.
 *
 * Bewusst hier und nicht im Modellaufruf selbst: dort laeuft es hundertmal am
 * Tag und darf keine Zustellung abwarten; hier laeuft es stuendlich, und eine
 * Stunde Verzug ist bei einer Monatsgrenze nichts.
 */
async function meldeKostenlage(): Promise<{ gesamtAnteil: number | null; stufe: string | null; notbremseKonten: number; grenzeUsd: number | null }> {
  try {
    const g = await gesamtlage();
    const stufe = budgetAlarmStufe(g.anteil);
    const prozent = Math.round(g.anteil * 100);
    const admin = `${publicAppUrl()}/admin → Kosten pro Athlet`;
    if (stufe === "stopp") {
      await sendeOpsAlarm(
        "budget-stopp",
        `🛑 Modellkosten: die Gesamtgrenze ist erreicht — ${g.ausgegebenUsd.toFixed(2)} von ${g.grenzeUsd} $ in diesem Monat.\n\n` +
          `Der Coach ist damit für ALLE Athleten pausiert (kein Modellaufruf auf keinem Weg), bis der Monat wechselt oder die Gesamtgrenze auf /admin/technik höher gesetzt wird.\n\n` +
          `Nachsehen: ${admin}`,
      );
    } else if (stufe === "warnung") {
      await sendeOpsAlarm(
        "budget-warnung",
        `⚠️ Modellkosten: ${g.ausgegebenUsd.toFixed(2)} von ${g.grenzeUsd} $ (${prozent} %) in diesem Monat verbraucht.\n\n` +
          `Ab ${g.grenzeUsd} $ stoppt JEDER Modellaufruf für alle Athleten. Wenn das erwartete Nutzung ist: die Gesamtgrenze auf /admin/technik anheben (ohne Deploy); wenn nicht: auf /admin nachsehen, welches Konto es treibt.\n\n` +
          `Nachsehen: ${admin}`,
      );
    }
    const konten = await leseKontenUeberGrenze(NOTBREMSE_USD);
    if (konten.length > 0) {
      const liste = konten.map((k) => `• Konto ${k.userId.slice(0, 8)}…: ${k.monatUsd.toFixed(2)} $`).join("\n");
      await sendeOpsAlarm(
        "notbremse-athlet",
        `⚠️ Die Notbremse je Athlet (${NOTBREMSE_USD} $ im Monat) greift bei ${konten.length} Konto${konten.length === 1 ? "" : "s"}:\n${liste}\n\n` +
          `Das Konto bekommt nur noch eine Antwort am Tag und keine ungefragten Nachrichten. Im Normalbetrieb ist die Grenze unerreichbar — ` +
          `meist steckt ein Skript, ein gestohlenes Cookie oder eine Schleife im eigenen Code dahinter.\n\n` +
          `Nachsehen: ${admin}`,
      );
    }
    return { gesamtAnteil: g.anteil, stufe, notbremseKonten: konten.length, grenzeUsd: g.grenzeUsd };
  } catch (err) {
    // Diagnose darf den Waechter nie mitreissen.
    console.error("meldeKostenlage fehlgeschlagen:", err);
    return { gesamtAnteil: null, stufe: null, notbremseKonten: 0, grenzeUsd: null };
  }
}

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

  // ── DER TICK KOMMT AN, ABER NIEMAND WIRD BEARBEITET ──────────────────────
  //
  // Das UND oben ist heute sicher, weil "Tick kam an" praktisch "Athleten
  // wurden bearbeitet" bedeutet: die Schleife laeuft im selben Prozess wie der
  // Tick. Genau diese beiden Aussagen entkoppelt der Fan-out — der Verteiler
  // schreibt seinen Puls (activity-check/route.ts, merkePuls "tick-extern")
  // VOR aller Arbeit, mit der ausdruecklichen Begruendung, dass er den
  // Eingang messen soll und nicht den Erfolg.
  //
  // Antworten die Arbeiter danach nicht mehr (falsches INTERNAL_SECRET, Route
  // nicht deployt, Verbindungspool erschoepft), ist taktTot=false und der
  // Alarm bleibt stumm, waehrend seit Stunden kein Athlet mehr bearbeitet
  // wird. Das ist der einzige Punkt, an dem der Umbau das System schlechter
  // machen wuerde als heute — deshalb ein eigener Zweig.
  //
  // Die Fehlalarm-Bremse bleibt: athletAlterMin === null heisst "noch nie
  // bearbeitet" (frische Tabelle, erster Deploy) und darf weiterhin NICHT
  // allein alarmieren. Der neue Zweig verlangt deshalb einen echten Wert.
  const athletenTot = !taktTot && athletAlterMin !== null && athletAlterMin > TAKT_GRENZE_MIN;

  let gemeldet = false;
  if (taktTot && zweiterBeleg) {
    gemeldet = await sendeOpsAlarm(
      "takt-tot",
      taktAlarmText(alterMin, extern?.at.toISOString() ?? null, `${publicAppUrl()}/api/cron/watchdog?secret=…`),
    );
  } else if (athletenTot) {
    gemeldet = await sendeOpsAlarm(
      "athleten-nicht-bearbeitet",
      `⚠️ Der Hintergrund-Takt kommt an, aber es wird kein Athlet mehr bearbeitet.\n\n` +
        `Letzter Tick vor ${alterMin} Min — der externe Cron-Dienst arbeitet also.\n` +
        `Zuletzt bearbeiteter Athlet aber vor ${athletAlterMin} Min (erwartet: höchstens ${TAKT_GRENZE_MIN}).\n\n` +
        `Das trennt zwei Ursachen, die sonst gleich aussehen: der Takt ist NICHT das Problem. ` +
        `Zu prüfen sind die Arbeiter — INTERNAL_SECRET (bzw. CRON_SECRET, solange INTERNAL_SECRET fehlt), ob /api/internal/athlete-tick deployt ist, ` +
        `und die Datenbankverbindung.\n\n` +
        `Nachsehen: ${publicAppUrl()}/admin/technik → Hintergrund-Läufe.`,
    );
  } else if (warAlarm) {
    gemeldet = await sendeOpsAlarm("takt-wieder-da", "✅ Der Hintergrund-Takt läuft wieder.");
  }

  await merkePuls("watchdog", taktTot && zweiterBeleg ? "alarm" : athletenTot ? "alarm" : "ok");

  const kosten = await meldeKostenlage();
  const sportOhneProfil = await meldeSportOhneProfil();

  // Aufraeumen im selben Stundenlauf: rate_limits waechst mit jedem gezaehlten
  // Aufruf, scheduled_messages mit jeder Erinnerung — beide hatten bis zum
  // 15.09.2026 keinen Loescher. Beide Funktionen fangen ihre Fehler selbst.
  const aufgeraeumt = {
    rateLimits: await raeumeRateLimits(),
    erinnerungen: await raeumeScheduledMessages(),
    mcp: await raeumeMcpLeise(),
    garminZugaenge: await loescheAlteGarminZugaenge(),
  };

  // Bewusst vollstaendig: so laesst sich der Waechter selbst von Hand pruefen,
  // indem man /api/cron/watchdog?secret=… im Browser oeffnet.
  return Response.json({
    ok: true,
    verdikt: taktTot && zweiterBeleg ? "alarm" : athletenTot ? "athleten-nicht-bearbeitet" : "ok",
    kosten: { ...kosten, warnschwelle: BUDGET_WARNSCHWELLE, notbremseUsd: NOTBREMSE_USD },
    sportOhneProfil,
    aufgeraeumt,
    externLetzterTick: extern?.at.toISOString() ?? null,
    externAlterMin: alterMin,
    aeltesterAthletCheck: aeltester?.toISOString() ?? null,
    athletAlterMin,
    grenzeMin: TAKT_GRENZE_MIN,
    alarmGemeldet: gemeldet,
    vorigesUrteil: vorher?.note ?? null,
  });
}
