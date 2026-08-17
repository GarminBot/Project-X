// Gemeinsame Coach-Logik für alle Messaging-Kanäle (Telegram, WhatsApp).
// Ein Bot/eine Nummer bedient alle Nutzer — welcher Account zu welchem Chat
// gehört, steht in der connections-Tabelle (Verknüpfung über Code-Flow,
// siehe tryLinkCode unten und /verbindungen).

import type { GarminSnapshot } from "./garminMetrics";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { linkCodes } from "@/db/schema";
import { istSchnellKandidat, schnellAntwort } from "./engines/quickReply";
import { ladeEngineSettings } from "./engines/settings";
import { loadAthleteState } from "./engines/state";
import { ONBOARDING_SUFFIX, buildAthleteContext, jetztBlock, coachSystemBlocks, mockCoachReply, HEALTH_CONTEXT_DAYS } from "./coach";
import { routeFuerAthlet } from "./llm/modellWahl";
import { schneideVerlauf, verdichte, renderZusammenfassung } from "./chatSummary";
import { darfChatten, KURZFASSEN_SUFFIX } from "./budget";
import { protokolliereNutzung } from "./usage";
import { chatAufruf } from "./llm/chatAufruf";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { getExtendedPlan, getPlanAdherence } from "./plan";
import { erkennePlanAbsicht, PLAN_NACHFASSEN, PLAN_WERKZEUGE } from "./engines/planAbsicht";
import { appendUserNote, coachTools, dispatchCoachTool, TRUNCATION_HINT, withClosingRequest, merkeVerbrauch, zaehleAufruf } from "./coachTools";
import {
  COACH_USER_TURNS,
  COACH_USER_TURNS_MAX,
  sliceSteppedByUserTurns,
  toAlternatingMessages,
} from "./conversation";
import {
  addCoachMessage,
  getActivities,
  getAthleteProfile,
  updateAthleteProfile,
  getCoachMessages,
  getHealthMetrics,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  recordCoachTurn,
  updateActivityFeedback,
  type ConnectionProvider,
  upsertConnection,
  getLatestGarminSnapshot,
} from "./repo";
import type { CoachTurnLog } from "@/db/schema";
import { todayRangeZurich } from "./time";
import { getWeather, weatherToText } from "./weather";

export async function tryLinkCode(
  channel: Extract<ConnectionProvider, "telegram" | "whatsapp">,
  code: string,
  externalId: string,
  meta?: Record<string, unknown>,
): Promise<boolean> {
  const [row] = await db
    .select()
    .from(linkCodes)
    .where(and(eq(linkCodes.code, code.toUpperCase()), eq(linkCodes.channel, channel), gt(linkCodes.expiresAt, new Date())))
    .limit(1);

  if (!row || row.usedAt) return false;

  await upsertConnection(row.userId, channel, { externalId, meta: meta ?? null });
  await db.update(linkCodes).set({ usedAt: new Date() }).where(eq(linkCodes.id, row.id));
  return true;
}

export type CoachImage = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };

/**
 * Führt eine Schnellantwort aus, falls die Regeln greifen — sonst null.
 *
 * Persistiert beide Seiten wie ein normaler Wortwechsel, damit der Web-Chat
 * denselben Verlauf zeigt und der nächste Modellaufruf weiss, was passiert ist.
 */
async function beantworteOhneModell(userId: string, userText: string): Promise<string | null> {
  try {
    const state = await loadAthleteState(userId);
    // Die letzte Coach-Nachricht entscheidet, ob eine blanke Zahl ein RPE ist.
    const letzte = (await getCoachMessages(userId, 2, 10)).filter((m) => m.role === "assistant").at(-1)?.content ?? "";
    const antwort = schnellAntwort(userText, state, letzte);
    if (!antwort) return null;

    if (antwort.rpe) {
      await updateActivityFeedback(userId, antwort.rpe.activityId, { rpe: antwort.rpe.wert });
    }
    await addCoachMessage(userId, "user", userText);
    await addCoachMessage(userId, "assistant", antwort.text);
    await recordCoachTurn(userId, {
      at: new Date().toISOString(),
      channel: "messenger",
      rounds: 0,
      tools: [`schnellantwort:${antwort.art}`],
      closingUsed: false,
      replyChars: antwort.text.length,
      error: null,
    });
    return antwort.text;
  } catch (err) {
    // Im Zweifel lieber der normale Weg als gar keine Antwort.
    console.error(`Schnellantwort fehlgeschlagen für ${userId}:`, err);
    return null;
  }
}

// images: optionale Bilder zur aktuellen Nachricht (Messenger-Fotos). Der
// Coach SIEHT sie und entscheidet selbst, worum es geht — vorher galt in
// Telegram jedes Foto pauschal als Essensfoto, weshalb ein fotografierter
// Trainingsplan mit "das ist dein erstes Essensfoto" beantwortet wurde.
export async function askCoach(userId: string, userText: string, images: CoachImage[] = []): Promise<string> {
  // ── DECISION ENGINE für eingehende Nachrichten ───────────────────────────
  // „ok", ein Daumen-hoch, /plan, /status — und vor allem die Zahl, mit der
  // der Athlet die Rückfrage nach dem Empfinden beantwortet: dafür braucht es
  // kein Sprachmodell. Die reine Textprüfung läuft zuerst, damit für eine
  // normale Frage nichts zusätzlich geladen wird. Bilder gehen immer ans
  // Modell — ein Foto ist nie trivial.
  if (images.length === 0 && istSchnellKandidat(userText)) {
    const schnell = await beantworteOhneModell(userId, userText);
    if (schnell) return schnell;
  }

  // ── BUDGET-GUARD ─────────────────────────────────────────────────────────
  // VOR dem Laden des Kontexts: waere er schon gebaut, haetten wir die
  // Datenbankarbeit umsonst gemacht — und bei einer gesperrten Nachricht
  // faellt sie komplett weg.
  const entscheid = await darfChatten(userId);
  if (!entscheid.erlaubt) return entscheid.nachricht;
  // Vorgezogen: das Routing braucht die Engine-Einstellung (Werkzeug-Nachladen).
  // ladeEngineSettings cached 60 Sekunden, der fruehere Aufruf kostet nichts.
  const cfgEngines = await ladeEngineSettings();

  const [profile, activities, healthDays, races, rawHistory, memory, garminRow] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, 200),
    // 14 statt Default 7 — mind. 14 Tage Gesundheitsdaten für die Planung.
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    // Nur der aktuelle Gesprächsfaden — der volle 4-Tage-Verlauf war der
    // zweitgrösste Kostenfaktor (siehe repo.ts getCoachMessages). Grosszügig
    // geladen und danach auf die letzten Athleten-Nachrichten geschnitten:
    // proaktive Coach-Nachrichten sollen den Faden nicht verdrängen.
    // 80 statt 40: an einem Tag mit vielen proaktiven Nachrichten (Briefing,
    // zwei Post-Workout-Rückmeldungen, Nährstoff-Check) enthielten die
    // neuesten 40 Zeilen womöglich weniger als sechs Athleten-Nachrichten —
    // dann war das Fenster doch wieder zu klein. Geschnitten wird gleich
    // danach, die Kosten begrenzt also weiterhin sliceByUserTurns.
    getCoachMessages(userId, 4, 80),
    getMemoryEntries(userId),
    getLatestGarminSnapshot(userId),
  ]);

  // fremdErlaubt: beide Chat-Pfade laufen jetzt ueber lib/llm/chatAufruf.ts,
  // das Werkzeuge und Verlauf zwischen Anthropic- und OpenAI-Form uebersetzt.
  // Die Bild-Sperre greift weiterhin: mit Bild wird "chat-bild" geroutet, und
  // dort faellt jedes Modell ohne Bildverstaendnis durch.
  const routing = await routeFuerAthlet(userId, images.length > 0 ? "chat-bild" : "chat", entscheid.budget, {
    fremdErlaubt: true,
    // Siehe app/api/coach/route.ts: im Kennenlernen alle Werkzeuge laden.
    werkzeugeNachladen: profile.coachIntroCompleted ? cfgEngines.werkzeugeNachladen !== 0 : false,
  });
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  // Verlauf in eine Form bringen, die die API sicher akzeptiert (streng
  // abwechselnd, beginnend mit user) — siehe lib/conversation.ts für die
  // ausführliche Begründung. Kern: proaktive Coach-Nachrichten und
  // unbeantwortete Athleten-Nachrichten erzeugen sonst mehrere Einträge
  // derselben Rolle hintereinander.
  // ── HISTORY-MANAGEMENT ───────────────────────────────────────────────────
  // Fenster (gestuft + hart auf ~2'000 Tokens gedeckelt) und die verdichtete
  // Vorgeschichte. Verdichtet wird nur, wenn wirklich etwas aus dem Fenster
  // gefallen ist — nicht bei jeder Nachricht.
  const verlauf = schneideVerlauf(
    rawHistory.map((m) => ({ role: m.role as "user" | "assistant", content: m.content, createdAt: m.createdAt })),
  );
  let zusammenfassung = profile.chatSummary ?? null;
  // Stand der Kurzfassung — sie geht MIT Datum in den Kontext, damit das Modell
  // sie als Rueckblick liest statt als Aussage ueber heute.
  let zusammenfassungStand = profile.chatSummaryAt ?? null;
  // Am GESTUFTEN Schnitt festgemacht, nicht am token-basierten: der wandert
  // bei praktisch jeder Nachricht ein Stueck weiter, und daran haengend lief
  // die Verdichtung am 11.08. dreizehnmal bei vierzehn Athleten-Nachrichten.
  // Der gestufte Schnitt springt nur, wenn wirklich ein Wortwechsel aus dem
  // Fenster faellt — genau der Moment, in dem es etwas zu verdichten gibt.
  // Verdichtet wird dann trotzdem ALLES, was nicht mehr sichtbar ist
  // (verlauf.davor kommt weiterhin vom tatsaechlichen Fensterrand).
  const brauchtNeu =
    verlauf.davor.length > 0 &&
    (!profile.chatSummaryUpto || (verlauf.stufenSchnitt && verlauf.stufenSchnitt > profile.chatSummaryUpto));
  if (brauchtNeu && verlauf.schnittAb) {
    const neu = await verdichte(userId, verlauf.davor, zusammenfassung);
    if (neu) {
      zusammenfassung = neu;
      zusammenfassungStand = new Date();
      await updateAthleteProfile(userId, {
        chatSummary: neu,
        // Denselben Massstab merken, an dem oben geprueft wird — sonst
        // vergleicht die naechste Runde den gestuften Schnitt gegen einen
        // token-basierten Stand und verdichtet doch wieder jedes Mal.
        chatSummaryUpto: verlauf.stufenSchnitt ?? verlauf.schnittAb,
        chatSummaryAt: new Date(),
      });
    }
  }

  const normalized = toAlternatingMessages(
    sliceSteppedByUserTurns(
      rawHistory.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
      COACH_USER_TURNS,
      COACH_USER_TURNS_MAX,
    ),
  );
  // Endet der Verlauf mit einer unbeantworteten Nachricht des Athleten, wird
  // sie der neuen vorangestellt statt verworfen — sonst stünden zwei
  // user-Nachrichten hintereinander UND seine damalige Frage ginge verloren.
  const unanswered = normalized[normalized.length - 1]?.role === "user" ? normalized.pop()!.content : "";
  const history = normalized;
  const newestUserText = unanswered ? `${unanswered}\n\n${userText}` : userText;
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil } = await getExtendedPlan(userId, profile);
  const adherence = await getPlanAdherence(userId, activities);
  const kalenderKontext = await ladeKalenderFuerKontext(userId, profile.timezone);

  await addCoachMessage(userId, "user", userText);

  if (!process.env.ANTHROPIC_API_KEY) {
    await addCoachMessage(userId, "assistant", mockCoachReply);
    return mockCoachReply;
  }

  const weather = weatherToText(await getWeather(profile.city));
  // cfgEngines wird oben schon geladen (das Routing braucht die Einstellung
  // fuers Werkzeug-Nachladen) — dieselben Schwellen steuern hier, wie viel
  // Gedaechtnis mitgeht.
  // Heute erfasste Mahlzeiten: sonst könnte der Coach per Telegram weder
  // sagen, was schon im Speicher steht, noch eine Angabe gezielt korrigieren.
  const todayRange = todayRangeZurich();
  const mealsToday = await getMealsForDay(userId, todayRange.start, todayRange.end);

  // Zweiter Cache-Breakpoint auf der letzten Verlaufsnachricht: ohne ihn
  // wächst der ungecachte Anteil mit jeder Nachricht weiter, siehe
  // app/api/coach/route.ts für die ausführliche Begründung. Explizite
  // Typannotation nötig, sonst verwechselt sich TS bei der Vereinheitlichung
  // des gespreadeten Arrays mit den umgebenden Objektliteralen.
  // Nimmt den fluechtigen Ernaehrungs-Teil entgegen (siehe ernaehrungFluechtig)
  // — er gehoert hinter die Cache-Grenze, nicht in den gecachten Kontext.
  const ernaehrungOut = { text: "" };
  const chatMessages: Anthropic.MessageParam[] = [
    {
      role: "user",
      // ── DIE KURZFASSUNG STEHT HIER BEWUSST NICHT MEHR ────────────────────
      //
      // Sie stand bis jetzt am Ende dieses Blocks — also INNERHALB des
      // gecachten Prefix. Sie aendert sich aber, sobald neu verdichtet wird,
      // und das passierte fast bei jeder Nachricht (Messung 11.08.: 13
      // Verdichtungen bei 14 Athleten-Nachrichten, weil schneideVerlauf nach
      // dem gestuften Fenster NOCHMALS nach Tokens schneidet und diese Grenze
      // mitwandert). Jede Aenderung warf damit den kompletten ~10'000-Token-
      // Block weg.
      //
      // In der Abrechnung desselben Tages: 232'935 geschriebene gegen 244'152
      // gelesene Cache-Tokens, und in 7 von 14 Zuegen wurde der Kontext GAR
      // NICHT gelesen, sondern nur neu geschrieben. Das Schreiben allein war
      // rund vier Fuenftel der Chat-Kosten.
      //
      // Jetzt haengt sie im fluechtigen Teil ganz unten: sie kostet dort ihre
      // paar hundert Tokens frisch, entwertet aber nichts mehr.
      content: `<athlete_context>\n${buildAthleteContext({ profile, memory, garmin, activities, healthDays, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, adherence, weather, compact: true, mealsToday, frage: userText, ohneJetzt: true, engineSettings: cfgEngines, fluechtigOut: ernaehrungOut })}\n</athlete_context>`,
    },
    {
      role: "assistant",
      content: [
        {
          type: "text",
          text: "Verstanden, ich kenne den Athleten und seine Daten.",
          cache_control: { type: "ephemeral", ttl: "1h" },
        },
      ],
    },
    ...history.map((m, i, arr) => ({
      role: m.role as "user" | "assistant",
      content: [
        i === arr.length - 1
          // Standard-TTL statt 1h — siehe Begruendung in app/api/coach/route.ts:
          // bei gesaettigtem Verlaufsfenster wird dieser Breakpoint geschrieben,
          // aber nie gelesen.
          ? { type: "text" as const, text: m.content, cache_control: { type: "ephemeral" as const } }
          : { type: "text" as const, text: m.content },
      ],
    })),
    {
      role: "user",
      content: [
        // Fluechtiger Teil des Kontexts hinter allen Breakpoints — sonst
        // entwertet die minutengenaue Uhrzeit den gesamten Kontext-Cache.
        { type: "text" as const, text: `<jetzt>
${jetztBlock(profile, weather, { memory, frage: userText, engineSettings: cfgEngines }, garmin, kalenderKontext, profile.raceCandidates, races, activities)}
${ernaehrungOut.text}
${renderZusammenfassung(zusammenfassung, zusammenfassungStand)}</jetzt>` },
        ...images.map((img) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: img.mediaType, data: img.data },
        })),
        { type: "text" as const, text: newestUserText || "(ohne Text)" },
      ],
    },
  ];

  // Tool-Use-Schleife wie im Web-Chat (app/api/coach/route.ts) — der Coach
  // kann den Plan auch per Telegram/WhatsApp direkt anpassen, siehe
  // lib/planTool.ts. Begrenzt auf wenige Runden gegen Endlos-Loops.
  // 5 statt 3 — siehe Begründung in app/api/coach/route.ts (mehrere Werkzeuge
  // pro Nachricht sind mit elf verfügbaren Werkzeugen der Normalfall).
  // HOECHSTENS EINE WERKZEUG-RUNDE — zusammen mit dem Abschluss-Aufruf sind
  // das genau ZWEI abgerechnete Inferenzen pro Nachricht.
  //
  // Vorher standen hier 5 Runden. Zusammen mit dem Abschluss konnte eine
  // einzige Nachricht damit sechs Aufrufe erzeugen, jeder mit dem vollen
  // Kontext — und weil Werkzeug-Ergebnisse den Verlauf verlaengern, wurde
  // jeder Aufruf teurer als der davor.
  //
  // WAS DAS KOSTET, ehrlich: eine Kette, bei der die Eingabe des zweiten
  // Werkzeugs vom Ergebnis des ersten abhaengt (erst `manage_memory` mit
  // 'list', dann gezielt loeschen), passt nicht mehr in eine Nachricht. Der
  // Coach kann sie aber in zwei Zuegen erledigen, und alle SCHREIBENDEN
  // Werkzeuge — die Mehrheit der tatsaechlichen Nutzung — brauchen keine
  // Verkettung. Ueber COACH_TOOL_RUNDEN wieder anhebbar.
  const MAX_TOOL_ITERATIONS = Number(process.env.COACH_TOOL_RUNDEN || "1") + (profile.coachIntroCompleted ? 0 : 1);
  const systemBlocks = coachSystemBlocks(
    "\n- Du schreibst per Messenger: kurze Nachrichten, kein Markdown, keine Tabellen." +
      // Kennenlernphase: solange der Coach den Athleten nicht kennt, führt er
      // das Onboarding im Gespräch (Fragenkatalog, trägt Antworten per
      // Werkzeug ein) — auch über Telegram/WhatsApp.
      (profile.coachIntroCompleted ? "" : ONBOARDING_SUFFIX) +
      // Ab 60 % Budget: siehe KURZFASSEN_SUFFIX in lib/budget.ts. Ohne diese
      // Anweisung spart die Stufe nichts, sie schneidet nur ab.
      (routing.kurz ? KURZFASSEN_SUFFIX : ""),
  );
  let currentMessages = chatMessages;
  let reply = "";
  // Text einer einzelnen Runde, zwischengepuffert — siehe die ausfuehrliche
  // Begruendung im Zwilling app/api/coach/route.ts. Kurz: der Text VOR einem
  // Werkzeug-Aufruf ist vorlaeufig und wurde frueher ungetrennt mit der
  // Abschluss-Antwort zusammengeklebt ("...oder laeufts so?Erledigt.").
  // Uebernommen wird er nur, wenn die Schleife mit einer Endantwort endet.
  let rundenText = "";
  let toolLoopFailed = false;
  // true, wenn die letzte erlaubte Runde NOCH einen Tool-Aufruf enthielt —
  // dann fehlt die eigentliche Antwort an den Athleten noch.
  let toolsPending = false;
  // Sicherheitsnetz gegen "zugesagt, aber nichts getan" (lib/engines/planAbsicht.ts):
  // genau EINE zusaetzliche Runde, und nur wenn eine Plan-Absicht erkannt wurde.
  const absicht = erkennePlanAbsicht(
    userText,
    // Die letzte Coach-Nachricht: eine kurze Zustimmung ("option 2") traegt
    // ihren Tagesbezug nicht selbst, sondern steht im Vorschlag davor.
    rawHistory.filter((m) => m.role === "assistant").at(-1)?.content ?? "",
  );
  let nachgefasst = false;
  let extraRunden = 0;
  // Diagnose-Spur, siehe app/api/coach/route.ts für die Begründung.
  const turnLog: CoachTurnLog = {
    at: new Date().toISOString(),
    channel: "messenger",
    rounds: 0,
    tools: [],
    closingUsed: false,
    replyChars: 0,
    error: null,
  };

  for (let i = 0; i < MAX_TOOL_ITERATIONS + extraRunden; i++) {
    turnLog.rounds = i + 1;
    let msg;
    try {
      zaehleAufruf(turnLog);
      msg = await chatAufruf({
        model: routing.model,
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        system: systemBlocks,
        // Nicht mehr die Engine-Einstellung, sondern das Routing: auf Haiku
        // MUSS ohne defer_loading gearbeitet werden, sonst faellt der
        // gecachte Prefix unter Haikus 4'096-Token-Mindestgroesse und es wird
        // still gar nicht gecacht (siehe lib/modelRouting.ts).
        tools: coachTools(routing.werkzeugeNachladen),
        messages: currentMessages,
      });
      await protokolliereNutzung({ userId, model: msg.model, label: "chat", usage: msg.usage, provider: msg.provider, durationMs: msg.dauerMs, ...(msg.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
      turnLog.stopReason = msg.stop_reason;
      merkeVerbrauch(turnLog, msg.usage);
    } catch (toolErr) {
      // Tool-Use ist "best effort" — siehe app/api/coach/route.ts für die
      // ausführliche Begründung des Fallbacks unten.
      console.error("Coach-Tool-Use fehlgeschlagen, falle auf Antwort ohne Tools zurück:", toolErr);
      turnLog.error = `Runde ${i + 1}: ${toolErr instanceof Error ? toolErr.message : String(toolErr)}`;
      toolLoopFailed = true;
      break;
    }

    rundenText = msg.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");

    // ALLE tool_use-Blöcke behandeln, nicht nur den ersten — siehe
    // lib/coachTools.ts für die Begründung (mehrere Tools in einer Antwort
    // brauchen je ein eigenes tool_result).
    // Werkzeug-Suche mitzaehlen: der einzige Weg zu sehen, ob das Nachladen
    // im Betrieb wirklich greift (siehe CoachTurnLog.suchen).
    const suchen = msg.content.filter((b) => b.type === "server_tool_use").length;
    if (suchen > 0) turnLog.suchen = (turnLog.suchen ?? 0) + suchen;

    const toolUses = msg.content.filter((b) => b.type === "tool_use");
    if (toolUses.length === 0) {
      // Abgeschnittene Antwort ohne verwertbares Ergebnis: einmal kompakter
      // versuchen lassen, statt kommentarlos nichts zu tun.
      // Gegen rundenText pruefen, nicht gegen reply: waehrend der Schleife ist
      // reply seit dem Puffer-Umbau immer leer.
      if (msg.stop_reason === "max_tokens" && !rundenText.trim() && i < MAX_TOOL_ITERATIONS - 1) {
        currentMessages = appendUserNote(currentMessages, TRUNCATION_HINT);
        continue;
      }
      // ── SICHERHEITSNETZ: zugesagt, aber nichts getan ─────────────────────
      //
      // Der Athlet hat eine Aenderung fuer einen bestimmten Tag vereinbart und
      // das Modell hat nur geantwortet. Genau so ging am 11.08. die Absprache
      // "morgen Radtour statt Lauf" verloren — der Coach schrieb "ist notiert"
      // und rief kein Werkzeug auf. Einmal ausdruecklich nachfassen; bleibt es
      // auch dann dabei, laeuft alles wie bisher weiter.
      if (!nachgefasst && absicht.erkannt && !turnLog.tools.some((t) => PLAN_WERKZEUGE.includes(t))) {
        nachgefasst = true;
        extraRunden = 1;
        turnLog.nachgefasst = true;
        currentMessages = appendUserNote(
          [...currentMessages, { role: "assistant", content: msg.content.filter((b) => !(b.type === "text" && b.text.trim() === "")) }],
          PLAN_NACHFASSEN,
        );
        continue;
      }
      // Kein Werkzeug und kein Nachfassen: DAS ist die Endantwort.
      reply += rundenText;
      toolsPending = false;
      break;
    }
    toolsPending = true;
    turnLog.tools.push(...toolUses.map((t) => t.name));
    // Vorlaeufigen Text verwerfen — was tatsaechlich passiert ist, sagt die
    // Abschluss-Antwort unten.
    rundenText = "";

    const toolResults = await Promise.all(
      toolUses.map(async (toolUse) => ({
        type: "tool_result" as const,
        tool_use_id: toolUse.id,
        content: await dispatchCoachTool(userId, toolUse),
      })),
    );

    // Leere Text-Blöcke rausfiltern (siehe app/api/coach/route.ts für die
    // ausführliche Begründung: "text content blocks must be non-empty").
    const assistantContent = msg.content.filter((b) => !(b.type === "text" && b.text.trim() === ""));

    currentMessages = [
      ...currentMessages,
      { role: "assistant", content: assistantContent },
      { role: "user", content: toolResults },
    ];
  }

  // !toolsPending: liefen bereits Werkzeuge erfolgreich und erst eine SPAETERE
  // Runde scheiterte, ist der Abschluss-Aufruf unten die bessere Wahl — er
  // sieht die tool_results, dieser Rueckfall setzt bewusst auf dem
  // urspruenglichen Kontext auf und wuesste von den Aenderungen nichts.
  if (toolLoopFailed && !toolsPending && !reply.trim()) {
    try {
      zaehleAufruf(turnLog);
      const fallback = await chatAufruf({
        model: routing.model,
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        // Werkzeuge MITGEBEN und abschalten statt weglassen: fehlt "tools",
        // gilt das als geaenderte Werkzeug-Definition — der schwerste Fall der
        // Cache-Invalidierung (verwirft Werkzeug-, System- UND Nachrichten-
        // Cache und schreibt eine zweite, nie gelesene Linie). tool_choice
        // "none" entwertet nur den Nachrichten-Cache, erzwingt aber genauso
        // eine Textantwort.
        tools: coachTools(routing.werkzeugeNachladen),
        toolChoice: { type: "none" as const },
        system: systemBlocks,
        messages: chatMessages,
      });
      merkeVerbrauch(turnLog, fallback.usage);
      await protokolliereNutzung({ userId, model: fallback.model, label: "chat", usage: fallback.usage, provider: fallback.provider, durationMs: fallback.dauerMs, ...(fallback.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
      reply = fallback.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");
    } catch (err) {
      // Auch der Rückfall darf nicht durchschlagen: sonst verlässt askCoach
      // die Funktion per Exception, es wird KEINE Antwort gespeichert, und
      // die unbeantwortete Nachricht bricht ab dann jeden weiteren Aufruf
      // (siehe lib/conversation.ts) — genau diese Kette war live zu sehen.
      console.error("Coach-Rückfall ohne Tools ebenfalls fehlgeschlagen:", err);
      turnLog.error = `${turnLog.error ?? ""} | Rückfall: ${err instanceof Error ? err.message : String(err)}`;
    }
  } else if (toolsPending || !reply.trim()) {
    turnLog.closingUsed = true;
    // ABSCHLUSS-AUFRUFE OHNE TOOLS — der eigentliche Fehler hinter dem live
    // beobachteten "Alles klar.": ruft das Modell in JEDER erlaubten Runde
    // ein Werkzeug auf, endete die Schleife nach der letzten Runde, ohne je
    // nach der Antwort an den Athleten zu fragen. Übrig blieb nur der Text,
    // der die Tool-Aufrufe begleitete — und der ist meistens leer, weshalb
    // der Ersatztext griff und der Athlet dachte, es sei nichts passiert.
    // Ohne Tools erzwingt dieser Aufruf eine Textantwort, und weil alle
    // tool_results im Verlauf stehen, kann das Modell konkret sagen, was es
    // geändert hat.
    try {
      zaehleAufruf(turnLog);
      const closing = await chatAufruf({
        model: routing.model,
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        // Werkzeuge MITGEBEN und abschalten statt weglassen: fehlt "tools",
        // gilt das als geaenderte Werkzeug-Definition — der schwerste Fall der
        // Cache-Invalidierung (verwirft Werkzeug-, System- UND Nachrichten-
        // Cache und schreibt eine zweite, nie gelesene Linie). tool_choice
        // "none" entwertet nur den Nachrichten-Cache, erzwingt aber genauso
        // eine Textantwort.
        tools: coachTools(routing.werkzeugeNachladen),
        toolChoice: { type: "none" as const },
        system: systemBlocks,
        messages: withClosingRequest(currentMessages),
      });
      merkeVerbrauch(turnLog, closing.usage);
      await protokolliereNutzung({ userId, model: closing.model, label: "chat", usage: closing.usage, provider: closing.provider, durationMs: closing.dauerMs, ...(closing.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
      reply += closing.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");
    } catch (err) {
      console.error("Abschluss-Antwort nach Tool-Nutzung fehlgeschlagen:", err);
      turnLog.error = `Abschluss: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  // NIE eine leere Antwort persistieren oder zurückgeben: eine leere
  // Assistant-Nachricht im Verlauf würde JEDEN künftigen Coach-Aufruf für
  // diesen Nutzer brechen ("text content blocks must be non-empty"), weil
  // sie als leerer Text-Block Teil des Kontexts jeder weiteren Anfrage
  // wird — genau das ist einmal live passiert und mit einer DB-Bereinigung
  // behoben worden.
  // Auch hier NIE leer bleiben — aber ehrlich statt beschwichtigend: das
  // frühere "Alles klar." liess den Athleten glauben, seine Anweisung sei
  // ausgeführt worden, obwohl gar nichts passiert war.
  if (!reply.trim()) {
    reply =
      "Da ist bei mir gerade etwas schiefgelaufen — ich konnte deine Nachricht nicht zu Ende verarbeiten. Sie ist aber angekommen: schick sie mir bitte nochmal, am besten in einem Satz pro Änderung.";
  }

  await addCoachMessage(userId, "assistant", reply);
  turnLog.replyChars = reply.length;
  await recordCoachTurn(userId, turnLog);
  return reply;
}
