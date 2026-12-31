import type Anthropic from "@anthropic-ai/sdk";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import { revalidatePath } from "next/cache";
import { getCurrentUser, sitzungIstAktuell } from "@/lib/auth";
import { buildAthleteContext, jetztBlock, coachSystemBlocks, mockCoachReply, HEALTH_CONTEXT_DAYS, WERKZEUG_AUSFALL_HINWEIS } from "@/lib/coach";
import { schlussErinnerung, stilFuer, stilSuffix } from "@/lib/coachStil";
import { beschreibeKontext } from "@/lib/kontextBausteine";
import { routeFuerAthlet } from "@/lib/llm/modellWahl";
import { erkennePlanAbsicht, planNachfassGrund } from "@/lib/engines/planAbsicht";
import { essNachfassGrund } from "@/lib/engines/essAbsicht";
import {
  antwortNachNachfassen,
  nachfassGrund,
  nachfassNotiz,
  ohneUnveraendert,
  pruefePhasenBehauptung,
  pruefeBeschwerdeBehauptung,
  pruefeSkelettBehauptung,
  pruefeSpeicherBehauptung,
} from "@/lib/engines/nachfassen";
import type { WerkzeugErgebnis } from "@/lib/engines/speicherBehauptung";
import { speicherStandFuer } from "@/lib/speicherStand";
import { aboPauseAntwort, darfChatten } from "@/lib/budget";
import { CHAT_REGEL, DOKUMENT_REGEL, MAX_NACHRICHT_ZEICHEN, pruefeUndZaehle, retryAfter, sperrText } from "@/lib/rateLimit";
import { protokolliereNutzung } from "@/lib/usage";
import { athletenFehlertext } from "@/lib/llm/rueckfall";
import { deferPlanRegeneration } from "@/lib/plan";
import { chatAufruf, textAus } from "@/lib/llm/chatAufruf";
import { schluesselVorhanden } from "@/lib/llm/aufruf";
import { mitSpur, spurAbschluss } from "@/lib/llm/kontext";
import { ladeKalenderFuerKontext } from "@/lib/calendar/kontext";
import { ladePlanSicht, getPlanAdherence, getFundamentEinhaltung, neuaufbauLaeuft } from "@/lib/plan";
import {
  appendUserNote,
  coachTools,
  dispatchMitBeilagen,
  nameImZug,
  TRUNCATION_HINT,
  withClosingRequest,
  mitAblehnungsHinweis,
  merkeVerbrauch,
  zaehleAufruf,
} from "@/lib/coachTools";
import { mitBeilagen } from "@/lib/chatMarker";
import { meldeAnUndWarte, meldeErgebnis, zaehltAlsGleich, type GleichMarke } from "@/lib/gleicheNachricht";
import { ausgabeStrom, fuerAthleten, neuErzeugen, notfassung } from "@/lib/ausgabeFilter";
import { geraeteNachsatz, mitGeraeteHinweis, pruefeAussagen } from "@/lib/aussagenPruefung";
import { merkeSchwellenZweifel } from "@/lib/schwellenZweifel";
import { planWarumText } from "@/lib/planWarum";
import { NEUAUFBAU_KONTEXT } from "@/lib/neuaufbauText";
import { imGespraech } from "@/lib/planProtokoll";
import { angebotUnerledigt, fadenStandAus, gespraechsFaden, renderFaden } from "@/lib/engines/gespraechsFaden";
import { gesperrteThemen } from "@/lib/engines/frageTor";
import { schonGegeben } from "@/lib/engines/hinweise";
import { durchsFrageTor, durchsHinweisTor, durchsVorliebenTor, vorliebenFilter } from "@/lib/gespraechsStand";
import { ohneVorlieben } from "@/lib/textVorlieben";
import { mehrereZustandsfragen } from "@/lib/engines/fragen";
import { nichtNachgesehen } from "@/lib/engines/nachsehen";
import { ohneAussagen, richtigstellung } from "@/lib/engines/aussagen";
import { begrenzeVerlauf, toAlternatingMessages } from "@/lib/conversation";
import {
  addCoachMessage,
  addMemoryEntry,
  getActivities,
  getCoachMessages,
  getAthleteProfile,
  getHealthMetrics,
  getZyklusTage,
  getZyklusMarker,
  getMealsForDay,
  getMemoryEntries,
  getMesswerte,
  getOffeneNachrichten,
  getRaces,
  getRennserien,
  recordCoachTurn,
  getLatestGarminSnapshot,
  getVerbundeneApps,
  getVo2maxVerlauf,
  getLeistungskurven,
} from "@/lib/repo";
import { mastersRahmenAusProfil, vo2maxPflichtAus } from "@/lib/masters";
import type { Level, Sport } from "@/lib/framework";
import type { CoachTurnLog } from "@/db/schema";
import { shiftIsoDate, todayIsoIn, todayIsoZurich, todayRangeZurich, zeitzoneOderZurich } from "@/lib/time";
import { offeneZusagen } from "@/lib/zusagen";
import { ladeKrankheitsVorgeschichte } from "@/lib/krankheitLaden";
import { ladeBestaetigteWochen } from "@/lib/planProtokoll";
import { normalisiereBeschwerden } from "@/lib/beschwerden";
import { wiedereinstiegAus } from "@/lib/wiedereinstieg";
import { fundamentStandFuerPruefung } from "@/lib/fundament";
import { ladeReizDaten } from "@/lib/reizDatenLaden";
import { ladeEigenePrognoseKontext } from "@/lib/eigenePrognoseLaden";
import { ladeAktuellenEssplan } from "@/lib/essplanRepo";
import { extractTrainingHistoryFromPdf } from "@/lib/trainingHistory";
import { arztText, vorschlagsText, QUELLE_ARZT, QUELLE_VORSCHLAG } from "@/lib/dokumentWerte";
import { getWeather, weatherToText } from "@/lib/weather";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { istZeitueberschreitung } from "@/lib/llm/rueckfall";
import { ladeMahlzeitenFenster } from "@/lib/mahlzeitenFenster";
import { beantworteBewertung } from "@/lib/bewertungAntwort";
import { merkeLaengenWunsch, merkeTextVorliebe } from "@/lib/laengenWunsch";
import { merkeNachtMeldung } from "@/lib/nachtMeldung";
import { beantworteFahrtagFrage } from "@/lib/fahrtagAntwort";
import { beantworteRadFrage } from "@/lib/radAntwort";
import { letzteRadFrage } from "@/lib/radFrage";
import { beantworteEssplanFrage } from "@/lib/essplanFrageAntwort";
import { BESTWERTE_TAGE, radBestwerte } from "@/lib/leistungskurve";

export const runtime = "nodejs";
// VON 60 AUF 300 (18.08.). Die 60 waren selbst gesetzt, nicht erzwungen: mit
// Fluid Compute (Standard) erlaubt Vercels Hobby-Tarif 300 s Default UND
// Maximum. Abgerechnet wird Active CPU, und die pausiert waehrend auf das
// Modell gewartet wird — eine lange Antwort kostet hier also fast keine
// Rechenzeit. Das ist die Voraussetzung dafuer, dass Reasoning ueberhaupt
// eine Chance hat: gemessene 32-55 s haetten unter 60 s nie zuverlaessig
// gepasst.
export const maxDuration = 300;

// Anhänge werden NICHT in der DB gespeichert (keine Bild-/PDF-Bytes im
// coach_messages-Verlauf) — Fotos werden nur für diese eine Antwort an Claude
// geschickt (siehe imageAttachments unten), PDFs werden einmalig
// zusammengefasst und dauerhaft als Gedaechtnis-Eintrag abgelegt (siehe
// lib/trainingHistory.ts), damit das Wissen über dieses Gespräch hinaus
// erhalten bleibt. Grössenlimits halten die Anfrage unter Vercels
// Function-Payload-Grenze (~4.5 MB) — grössere Dateien laufen über /profil
// (Server Action mit höherem bodySizeLimit, siehe next.config.ts).
type Attachment = { name: string; mediaType: string; dataBase64: string };
type ChatMessage = { role: "user" | "assistant"; content: string; attachments?: Attachment[] };

const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request) {
  // EINE Spur pro eingehender Nachricht — siehe lib/llm/kontext.ts. Alles,
  // was daraus an Modell-Aufrufen entsteht, traegt dieselbe Kennung und
  // zaehlt gegen dasselbe Budget.
  // KEIN finally mit spurAbschluss hier: die Antwort ist ein Stream, das
  // finally feuert also schon beim Zurueckgeben der Response — also VOR dem
  // eigentlichen Modell-Aufruf. Die Abschlusszeile steht deshalb am Ende des
  // Streams (siehe controller.close() weiter unten). Der Kontext selbst lebt
  // dank AsyncLocalStorage bis dorthin weiter.
  // budgetMs aus dem maxDuration DIESER Datei — damit kann es nicht
  // auseinanderlaufen. Die Frist jedes Modell-Aufrufs leitet sich davon ab
  // (lib/llm/kontext.ts, fristMs), statt aus einer festen Konstante.
  return mitSpur({ quelle: "web", budgetMs: maxDuration * 1000 }, async () => {
    // Dieselbe Nachricht nochmal (lib/gleicheNachricht.ts): den Ausgang des Zugs meldet der
    // Strom an seinem Ende. Endet die Anfrage vorher (Absage, Fehler, kein Strom), gilt der Zug
    // als gescheitert, und dieselbe Nachricht laeuft beim naechsten Mal normal.
    const gleich: GleichHalter = { marke: null, strom: false };
    try {
      const antwort = await beantworteAnfrage(req, gleich);
      if (!gleich.strom) await meldeErgebnis(gleich.marke, null);
      return antwort;
    } catch (err) {
      await meldeErgebnis(gleich.marke, null);
      throw err;
    }
  });
}

/** Die Marke dieses Zugs fuer lib/gleicheNachricht.ts, und ob der Strom sie selbst abschliesst. */
type GleichHalter = { marke: GleichMarke | null; strom: boolean };

async function beantworteAnfrage(req: Request, gleich: GleichHalter) {
  // 401 statt 500: requireUser() wirft ohne Sitzung, und die Ausnahme landete
  // als Serverfehler im Log — obwohl nur das Cookie fehlte (abgelaufener Tab).
  const user = await getCurrentUser();
  if (!user) return new Response("Nicht angemeldet — bitte neu anmelden.", { status: 401 });
  // Widerrufene Sitzung: hier NICHT ueber requireExistingUser, das leitet um.
  // Der NEXT_REDIRECT laeuft durch mitSpur hindurch, der POST landet als 307
  // auf /api/auth/logout, und der Client bekommt {"ok":true} statt eines
  // Streams — also eine leere Antwortblase statt einer Fehlermeldung.
  if (!(await sitzungIstAktuell(user))) {
    return new Response("Sitzung abgelaufen — bitte neu anmelden.", { status: 401 });
  }
  // Der Client schickt nur noch die NEUE Nachricht (components/CoachChat.tsx);
  // den Verlauf holt sich der Server weiter unten aus der Datenbank. Die Suche
  // nach der letzten user-Zeile bleibt trotzdem stehen: ein Browser-Tab, der
  // noch den alten Stand offen hat, schickt weiterhin das ganze Array — dann
  // gilt eben die letzte Zeile daraus.
  const { messages: eingehend } = (await req.json()) as { messages: ChatMessage[] };
  const lastUserMessage = [...eingehend].reverse().find((m) => m.role === "user");
  // ── DROSSEL UND LAENGE, VOR ALLEM ANDEREN ──────────────────────────────
  // Vor dem Speichern (sonst fuellt ein Flood die Datenbank mit user-Zeilen),
  // vor der Anhang-Verarbeitung (die PDF-Auswertung ist selbst ein
  // Modellaufruf) und vor dem Kontext-Aufbau (elf Datenbankabfragen). Die
  // Antwort ist Klartext mit 413/429 — der Client zeigt sie als Fehlerblase
  // (components/CoachChat.tsx, components/dashboard/ProtokollChat.tsx).
  // Bewusst NICHT im Verlauf gespeichert: eine unbeantwortete user-Zeile gibt
  // es damit gar nicht erst.
  if ((lastUserMessage?.content.length ?? 0) > MAX_NACHRICHT_ZEICHEN) {
    return new Response(`Die Nachricht ist zu lang (max. ${MAX_NACHRICHT_ZEICHEN} Zeichen). Teil sie auf.`, { status: 413 });
  }
  const drossel = await pruefeUndZaehle("chat", user.sub, CHAT_REGEL);
  if (!drossel.erlaubt) {
    return new Response(sperrText(drossel.sperreSekunden), { status: 429, headers: retryAfter(drossel.sperreSekunden) });
  }
  const attachments = (lastUserMessage?.attachments ?? []).slice(0, MAX_ATTACHMENTS);

  for (const a of attachments) {
    const approxBytes = (a.dataBase64.length * 3) / 4;
    if (approxBytes > MAX_ATTACHMENT_BYTES) {
      return new Response(`${a.name} ist zu gross (max. 4 MB pro Anhang).`, { status: 413 });
    }
    if (a.mediaType !== "application/pdf" && a.mediaType !== "image/jpeg") {
      return new Response(`${a.name}: nicht unterstützter Dateityp.`, { status: 415 });
    }
  }

  // ── ANTWORT AUF DIE BEWERTUNGSFRAGE (lib/bewertungAntwort.ts) ─────────────
  // Derselbe Weg wie im Messenger (lib/chatbot.ts): ein Chip „4“ oder eine
  // getippte Zahl nach der Frage — ohne Modell, vor dem Kontext-Aufbau. Beide
  // Seiten speichert beantworteBewertung selbst.
  if (lastUserMessage && attachments.length === 0) {
    const bewertung = await beantworteBewertung(user.sub, lastUserMessage.content).catch((err) => {
      console.error(`Bewertungsantwort fehlgeschlagen für ${user.sub}:`, err);
      return null;
    });
    if (bewertung) {
      return new Response(bewertung.text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    // Die Antwort auf die Fahrtag-Rueckfrage (lib/fahrtagAntwort.ts), derselbe Weg wie im Messenger.
    const fahrtag = await beantworteFahrtagFrage(user.sub, lastUserMessage.content).catch((err) => {
      console.error(`Fahrtag-Antwort fehlgeschlagen für ${user.sub}:`, err);
      return null;
    });
    if (fahrtag) {
      return new Response(fahrtag.text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    // Die Antwort auf die Frage, ob wieder ein Rad da ist (lib/radAntwort.ts), derselbe Weg wie im Messenger.
    const rad = await beantworteRadFrage(user.sub, lastUserMessage.content).catch((err) => {
      console.error(`Rad-Antwort fehlgeschlagen für ${user.sub}:`, err);
      return null;
    });
    if (rad) {
      return new Response(rad.text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    // Die Antwort auf die Frage vor dem naechsten Essplan (lib/essplanFrageAntwort.ts), derselbe Weg wie im Messenger.
    const kochweise = await beantworteEssplanFrage(user.sub, lastUserMessage.content).catch((err) => {
      console.error(`Essplan-Frage: Antwort fehlgeschlagen für ${user.sub}:`, err);
      return null;
    });
    if (kochweise) {
      return new Response(kochweise.text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  }

  // ── DIESELBE NACHRICHT NOCHMAL (lib/gleicheNachricht.ts) ──────────────────
  // Am 05.11. kam derselbe Text dreimal, der zweite, waehrend der erste noch lief: zwei Zuege
  // bauten den Plan gleichzeitig um. Laeuft der erste noch, wartet dieser auf ihn (der Strom
  // des ersten erreicht den Browser nach einem Abriss nicht mehr) und zeigt dessen Antwort; ist
  // er beantwortet, kommt dieselbe Antwort ohne Modell und ohne neue Zeilen im Verlauf.
  if (lastUserMessage && zaehltAlsGleich(lastUserMessage.content, attachments.length > 0)) {
    const lage = await meldeAnUndWarte(user.sub, lastUserMessage.content);
    if (lage?.art === "beantwortet") {
      console.log(`[gleiche-nachricht] ${user.sub}: dieselbe Nachricht ist beantwortet — die Antwort nochmals, ohne Modell.`);
      return new Response(lage.antwort, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (lage?.art === "laeuft-jetzt") gleich.marke = lage.marke;
  }

  // «Fass dich kürzer» gilt schon fuer diese Antwort: gespeichert, bevor das Profil geladen wird.
  if (lastUserMessage) await merkeLaengenWunsch(user.sub, lastUserMessage.content);
  if (lastUserMessage) await merkeTextVorliebe(user.sub, lastUserMessage.content);
  // «Uhr nicht getragen»: ab dieser Antwort nennt niemand mehr Werte der letzten Nacht (R-143).
  if (lastUserMessage) await merkeNachtMeldung(user.sub, lastUserMessage.content);

  const [profile, activities, healthDays, zyklusTage, races, zyklusMarker, rennserien, krankheitsVorher, bestaetigteWochen] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivities(user.sub, LAST_ZEILEN),
    // 14 statt Default 7 — der Coach soll für die Planung mind. 14 Tage
    // Gesundheitsdaten (Schlaf/RHR/HRV/Body Battery) sehen, nicht nur eine Woche.
    getHealthMetrics(user.sub, HEALTH_CONTEXT_DAYS),
    // Eigenes, laengeres Fenster: das RED-S-Zyklussignal urteilt ueber 45 und
    // 90 Tage, HEALTH_CONTEXT_DAYS deckt nur 60 ab (siehe getZyklusTage).
    // Der Messenger-Zwilling in lib/chatbot.ts holt es laengst — hier fehlte
    // es, und damit sah derselbe Athlet im Web ein anderes Zyklusfenster als
    // ueber Telegram. Genau diese Asymmetrie zwischen den beiden Chat-Pfaden
    // hat dieses Projekt schon einmal beschaeftigt (Gespraechs-Kurzfassung).
    getZyklusTage(user.sub),
    getRaces(user.sub),
    getZyklusMarker(user.sub),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(user.sub),
    ladeKrankheitsVorgeschichte(user.sub),
    ladeBestaetigteWochen(user.sub, todayIsoZurich()),
  ]);

  // PDFs sofort als Gedächtnis-Eintrag ablegen, BEVOR der Athletenkontext
  // für diese Antwort gebaut wird — damit der Coach in derselben Antwort
  // schon darauf eingehen kann. Ein fehlgeschlagenes PDF (ungültiger Key,
  // Netzwerkfehler) bricht die Anfrage nicht ab, sondern wird dem Athleten
  // ehrlich als Fehler mitgeteilt statt stillschweigend zu verschwinden.
  const pdfAttachments = attachments.filter((a) => a.mediaType === "application/pdf");
  const pdfErrors: string[] = [];
  // Was der Athlet ueber seine Datei erfaehrt — UNABHAENGIG davon, ob das
  // Modell danach noch antwortet.
  //
  // WARUM DAS NOETIG IST: am 17.08. lief die Auswertung nachweislich durch
  // (Gedaechtnis-Eintrag 18:22:44, 7'007 Zeichen), aber der Chat-Aufruf danach
  // lief in die Frist und die Function in den harten Abbruch. Der Athlet sah
  // NICHTS — weder Text noch Fehler — und tippte den Plan sieben Minuten
  // spaeter von Hand ab, in der Annahme, die Datei sei nicht angekommen.
  // Solange die einzige Rueckmeldung die Modellantwort ist, sieht ein
  // erfolgreicher Import genauso aus wie gar nichts.
  const dateiMeldungen: string[] = [];
  // Je PDF ein Treffer im "dokument"-Zaehler, und zwar ALLE vor der ersten
  // Auswertung: die Nachrichten-Drossel oben zaehlt Nachrichten, eine
  // Nachricht traegt aber bis zu drei PDFs mit je einem vollen Modellaufruf.
  // Derselbe Bucket wie Telegram und /profil. Ein Nein bricht ab, bevor
  // irgendetwas im Gedaechtnis landet — sonst staende PDF eins drin und PDF
  // zwei nicht, ohne dass der Athlet den Grund saehe.
  // In einer Abo-Pause wird nichts gelesen: die Auswertung kostet ein Modell,
  // und die Antwort ist ohnehin die automatische (darfChatten unten).
  const zuLesen = pdfAttachments.length > 0 && (await aboPauseAntwort(user.sub)) ? [] : pdfAttachments;
  for (let i = 0; i < zuLesen.length; i++) {
    const dokDrossel = await pruefeUndZaehle("dokument", user.sub, DOKUMENT_REGEL);
    if (!dokDrossel.erlaubt) {
      return new Response(sperrText(dokDrossel.sperreSekunden), { status: 429 });
    }
  }
  for (const pdf of zuLesen) {
    // userId MIT: ohne ihn schrieb dieser Aufruf keine Kostenzeile — in
    // api_usage stand null mal `pdf-auswertung`, obwohl es ein Sonnet-Aufruf
    // ueber ein ganzes Dokument mit 16'000 max_tokens ist.
    const result = await extractTrainingHistoryFromPdf(pdf.dataBase64, user.sub);
    if (result.ok) {
      await addMemoryEntry(user.sub, `${pdf.name}:\n${result.summary}`, `pdf:${pdf.name}`);
      // Dokument A, Abschnitt 3: konkrete Zahlen und aerztliche Einschraenkungen
      // gehoeren strukturiert erfasst, nicht nur als Prosa im Gedaechtnis.
      // Schwellenwerte werden dabei NICHT automatisch uebernommen — siehe
      // lib/dokumentWerte.ts.
      const arzt = arztText(result.werte, pdf.name);
      if (arzt) await addMemoryEntry(user.sub, arzt, QUELLE_ARZT);
      const vorschlag = vorschlagsText(result.werte, pdf.name);
      if (vorschlag) await addMemoryEntry(user.sub, vorschlag, QUELLE_VORSCHLAG);
      dateiMeldungen.push(
        `📄 **${pdf.name}** gelesen — ${result.summary.length} Zeichen liegen jetzt dauerhaft in meinem Gedaechtnis.` +
          (vorschlag ? " Testwerte habe ich mir notiert, uebernehme sie aber erst nach Ruecksprache." : "") +
          (arzt ? " Die aerztliche Einschraenkung gilt ab sofort." : ""),
      );
    } else {
      pdfErrors.push(`${pdf.name}: ${result.error}`);
      dateiMeldungen.push(`⚠️ **${pdf.name}** konnte ich nicht lesen: ${result.error}`);
    }
  }
  for (const [i, m] of dateiMeldungen.entries()) dateiMeldungen[i] = await durchsVorliebenTor(user.sub, m);
  // FRÜHER wurde hier nach jedem erfolgreichen PDF-Upload automatisch
  // coachIntroCompleted=true gesetzt (Logik aus der Formular-Ära, als der
  // PDF-Upload das Kennenlernen WAR). Das Flag setzt heute ausschliesslich
  // der Abschluss der Einrichtung (/einrichten, Schritt 10 —
  // lib/einrichtenActions.ts schliesseEinrichtungAb); ein Upload im Chat
  // aendert daran nichts.
  if (pdfAttachments.length > pdfErrors.length) {
    revalidatePath("/profil");
    // ── EIN DOKUMENT AENDERT DEN PLAN, NICHT NUR DAS GEDAECHTNIS ───────────
    //
    // An echten Daten: der Athlet lud um 18:22 den Plan seines bisherigen
    // Coachs hoch (7'007 Zeichen). Der Eintrag entstand, der Plan blieb
    // unveraendert — `plan_last_regenerated_at` steht seit 18:18 still. Der
    // /profil-Weg (submitAthleteKnowledgeAction) hat diesen Anstoss laengst,
    // der Chat-Weg hatte ihn nie.
    //
    // Waehrend des Kennenlernens greift die Sperre in deferPlanRegeneration,
    // danach zaehlt die 90-Sekunden-Drossel — mehrere PDFs in einer Nachricht
    // loesen also genau eine Neuplanung aus.
    await imGespraech(async () => deferPlanRegeneration(user.sub, "Dokument im Chat hochgeladen"));
  }

  const todayRange = todayRangeZurich();
  const [memory, { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil, gemeinsameTermine }, mahlzeiten, garminRow, verbundeneApps, geplant, eigenePrognose, essplan, messwerte] = await Promise.all([
    getMemoryEntries(user.sub),
    ladePlanSicht(user.sub, profile, races),
    ladeMahlzeitenFenster(user.sub),
    getLatestGarminSnapshot(user.sub),
    // Welche Apps verbunden sind — steuert, welche Werkzeuge ueberhaupt
    // mitgeschickt werden (lib/coachTools.ts) und steht im Kontext, damit der
    // Coach den Grund nennen kann statt nur ein fehlendes Werkzeug.
    getVerbundeneApps(user.sub),
  // Was schon auf eine Uhrzeit gelegt ist. Steht im Kontext, damit der Coach
  // schedule_message nicht rufen muss, um nachzusehen — siehe
  // geplanteNachrichtenBlock in lib/coach.ts.
    getOffeneNachrichten(user.sub),
    // Dieselbe Rechnung wie auf /analytics (lib/eigenePrognoseLaden.ts).
    ladeEigenePrognoseKontext(user.sub, { heute: todayIsoZurich(), geburtsjahr: profile.birthYear ?? null }),
    // Der Wochen-Ernaehrungsplan, der heute gilt — damit "was esse ich heute?"
    // aus demselben gespeicherten Plan beantwortet wird wie /ernaehrung.
    // Scheitert die Abfrage, faellt nur der Block weg (undefined), nicht die
    // Nachricht.
    ladeAktuellenEssplan(user.sub, todayIsoIn(profile.timezone)).catch(() => undefined),
    getMesswerte(user.sub),
  ]);
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  const mealsToday = mahlzeiten.heute;
  const adherence = await getPlanAdherence(user.sub, activities);
  // Kalender: nur freigegebene, nur Struktur. Landet im FLUECHTIGEN Teil des
  // Kontexts, damit eine fremde Terminaenderung nicht den Cache entwertet.
  const kalenderKontext = await ladeKalenderFuerKontext(user.sub, profile.timezone);

  if (lastUserMessage) {
    const attachNote = attachments.length > 0 ? `\n\n📎 ${attachments.map((a) => a.name).join(", ")}` : "";
    // KEIN Fehlertext mehr in der Nachricht DES ATHLETEN: der steht jetzt in
    // der Antwort des Coachs (dateiMeldungen), wo er hingehoert. Doppelt war
    // er nicht nur redundant, sondern verwirrend — es sah aus, als haette der
    // Athlet die Fehlermeldung selbst geschrieben.
    await addCoachMessage(user.sub, "user", lastUserMessage.content + attachNote);
  }

  // ── VERLAUF AUS DER DATENBANK, nicht aus dem Browser ─────────────────────
  //
  // Bis hierher kam der Verlauf aus dem `messages`-Array des Clients. Der kennt
  // aber nur, was seit dem Seitenaufruf im Browser passiert ist — eine
  // Telegram-Unterhaltung, der Morgengruss, eine Rueckmeldung nach dem Training
  // fehlten dem Coach im Web-Chat vollstaendig. Der Messenger-Zwilling
  // (lib/chatbot.ts) hat es immer schon so gemacht; jetzt sehen beide Kanaele
  // denselben Faden.
  //
  // BEWUSST NACH dem Speichern der neuen Nachricht: dann enthaelt der geladene
  // Verlauf sie bereits, und alles darunter (Fenster, Normalisierung, Kontext)
  // bleibt unveraendert. Und der Fall "letzte Nachricht des Athleten blieb
  // unbeantwortet" loest sich von selbst — es stehen dann zwei user-Zeilen
  // hintereinander, und toAlternatingMessages legt sie zu EINER zusammen, statt
  // die aeltere zu verlieren (lib/conversation.ts).
  //
  // Dieselben Grenzen wie im Messenger: 4 Tage, hoechstens 80 Zeilen — das ist
  // die Vorauswahl, geschnitten wird gleich danach nach Athleten-Nachrichten.
  const rawHistory = await getCoachMessages(user.sub, 4, 80);
  const messages: ChatMessage[] = rawHistory.map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  // ── KEINE VERDICHTUNG MEHR ───────────────────────────────────────────────
  //
  // Hier stand ein zweiter Modellaufruf, der den aus dem Fenster gefallenen
  // Verlauf zu Stichpunkten paraphrasierte. Er ist ersatzlos weg, und das
  // Fenster dafuer offen: der volle 4-Tage-Verlauf geht jetzt direkt mit
  // (siehe begrenzeVerlauf in lib/conversation.ts fuer die Kostenrechnung).
  //
  // Bewusst identisch zum Messenger-Zwilling lib/chatbot.ts — die beiden
  // Kanaele sind schon einmal auseinandergelaufen, und der Athlet merkt es
  // daran, dass der Coach ueber Telegram etwas weiss, was er im Web vergisst.

  // Bild-Anhänge gehen direkt (unpersistiert) in die aktuelle Nachricht, damit
  // der Coach sie in dieser Antwort "sieht" — frühere Nachrichten im Verlauf
  // bleiben reiner Text (der Client schickt Bild-Bytes nur für die neueste
  // Nachricht, siehe components/CoachChat.tsx). Hier oben deklariert, weil das
  // Routing gleich darunter wissen muss, ob ein Bild dabei ist.  const imageAttachments = attachments.filter((a) => a.mediaType === "image/jpeg");

  // ── BUDGET-GUARD ─────────────────────────────────────────────────────────
  // Die Nachricht des Athleten ist oben schon gespeichert — die Absage kommt
  // deshalb als normale Coach-Antwort in den Verlauf und nicht als roher
  // Fehler. Wichtig: sie MUSS gespeichert werden, sonst bliebe eine
  // unbeantwortete user-Zeile stehen und braeche jeden Folgeaufruf
  // (lib/conversation.ts).
  const entscheid = await darfChatten(user.sub);
  if (!entscheid.erlaubt) {
    await addCoachMessage(user.sub, "assistant", entscheid.nachricht);
    return new Response(entscheid.nachricht, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  // Bilder in der aktuellen Nachricht -> Sonnet (Bildverstehen), sonst Haiku.
  // fremdErlaubt: beide Chat-Pfade laufen jetzt ueber lib/llm/chatAufruf.ts,
  // das Werkzeuge und Verlauf zwischen Anthropic- und OpenAI-Form uebersetzt.
  // Die Bild-Sperre greift weiterhin: mit Bild wird "vision" geroutet, und
  // dort faellt jedes Modell ohne Bildverstaendnis durch — seit dem Fix auch
  // ab 80 % Budget. Vorher uebersprang das Routing den vision-Zweig dann und
  // liess das Foto im Chat-Zweig landen, wo genau diese Pruefung fehlt.
  const routing = await routeFuerAthlet(user.sub, imageAttachments.length > 0 ? "vision" : "chat", entscheid.budget, {
    fremdErlaubt: true,
  });

  // Geprueft wird der Schluessel, den das GEWAEHLTE Modell braucht — nicht
  // pauschal ANTHROPIC_API_KEY. Steht die Modellwahl auf OpenRouter und ist
  // nur OPENROUTER_API_KEY gesetzt, liefe der Aufruf einwandfrei; die alte
  // Pruefung schickte den Athleten trotzdem in den Demo-Modus.
  if (!schluesselVorhanden(routing.model)) {
    await addCoachMessage(user.sub, "assistant", mockCoachReply);
    return new Response(mockCoachReply, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const weather = weatherToText(await getWeather(profile.city));

  // Bild-Anhänge gehen direkt (unpersistiert) in die aktuelle Nachricht, damit
  // der Coach sie in dieser Antwort "sieht" — frühere Nachrichten im Verlauf
  // bleiben reiner Text (der Client schickt Bild-Bytes nur für die neueste
  // Nachricht, siehe components/CoachChat.tsx).
  // Zweiter Cache-Breakpoint auf der letzten Nachricht VOR der neuesten:
  // Ohne ihn wächst der ungecachte Anteil mit jeder Antwort weiter (der erste
  // Breakpoint deckt nur System-Prompt + Athletenkontext ab, nicht den
  // wachsenden Chatverlauf) — bei langen Gesprächen zahlt man sonst jedes Mal
  // den vollen Preis für den gesamten bisherigen Verlauf erneut. Siehe
  // https://platform.claude.com/docs/en/build-with-claude/prompt-caching
  // ("Multi-Turn-Konversationen").
  // Der Client schickt den gesamten sichtbaren Verlauf mit — fürs Modell
  // reicht der aktuelle Gesprächsfaden. Bei einem echten Konto lagen 78
  // Nachrichten aus 4 Tagen bei ~8'300 Input-Tokens, die bei JEDER neuen
  // Nachricht erneut abgerechnet wurden. Serverseitig gekappt (nicht im
  // Client), damit der Athlet seinen vollständigen Verlauf weiterhin sieht.
  // Gezählt wird der GESPRÄCHSFADEN, nicht die Zeilen im Verlauf: proaktive
  // Coach-Nachrichten (Post-Workout, Morgen-Briefing, Nährstoff-Check) landen
  // ebenfalls in coach_messages, ohne dass der Athlet etwas geschrieben hat.
  //
  // Es wird nicht mehr auf eine Zahl von Wortwechseln geschnitten: der volle
  // Verlauf der Abfrage (4 Tage, hoechstens 80 Zeilen) geht mit, begrenzt nur
  // noch durch das Zeichen-Netz in begrenzeVerlauf. Das frueher noetige "+1"
  // gegenueber dem Messenger-Zwilling faellt damit weg — dass diese Route die
  // gerade gesendete Nachricht schon enthaelt, spielt fuer eine Zeichengrenze
  // keine Rolle mehr.
  const contextWindow = begrenzeVerlauf(messages);
  // ERST kürzen, DANN normalisieren — nicht umgekehrt. Wird nach dem
  // Normalisieren geschnitten, kann das Fenster mitten in der Abfolge mit
  // einer assistant-Nachricht beginnen; die stünde dann direkt hinter dem
  // fest eingebauten "Verstanden, ich kenne den Athleten" und ergäbe erneut
  // zwei gleiche Rollen hintereinander — genau der Fehler, den die
  // Normalisierung verhindern soll. toAlternatingMessages wirft führende
  // assistant-Einträge weg und garantiert danach den Start mit user.
  const contextMessages = toAlternatingMessages(contextWindow);

  const priorMessages = contextMessages.slice(0, -1).map((m, i, arr) => ({
    role: m.role,
    content: [
      i === arr.length - 1
        // Standard-TTL (5 Min) statt 1h: ab sieben Athleten-Nachrichten faellt
        // pro Turn der aelteste Wortwechsel aus dem Fenster, damit aendert sich
        // priorMessages[0] und dieser Breakpoint wird geschrieben, aber nie
        // gelesen — 1h kostet dann 2x statt 1.25x fuer nichts.
        ? { type: "text" as const, text: m.content, cache_control: { type: "ephemeral" as const } }
        : { type: "text" as const, text: m.content },
    ],
  }));
  // Der Athletenkontext wird VOR dem fluechtigen Teil gebaut, weil er den
  // Ernaehrungs-Block dorthin durchreicht (siehe ernaehrungFluechtig).
  const ernaehrungOut = { text: "" };
  // In einer Variablen, weil das Zug-Protokoll den TEXT beschreibt, den das
  // Modell tatsaechlich gelesen hat — nicht die Bausteine, aus denen er
  // entstanden ist. Das waere eine Behauptung darueber.
  const planTageImKontext = plan.length + (roughPlan?.length ?? 0);
  // Die Reiz-Bilanz braucht die Runden ALLER Laeufe der letzten 84 Tage — als Summen
  // aus der Datenbank, nicht aus den 20 Zeilen mit Detail (lib/reizDatenLaden.ts).
  const reizDaten = await ladeReizDaten(user.sub, profile.performanceSettings, todayIsoZurich(), profile.sourcePriority);
  // Die Kriterien der Fundamentphase: die bewerteten Planeinheiten der letzten vier Wochen.
  const fundamentEinhaltung = await getFundamentEinhaltung(user.sub, activities);
  // Masters (R-83): der VO2max-Verlauf fuer die Anzeichen eines Entwicklungsblocks — siehe lib/chatbot.ts.
  const vo2maxVerlauf = mastersRahmenAusProfil({
    birthYear: profile.birthYear,
    sport: profile.sport as Sport,
    level: profile.level as Level,
    weeklyGoalHours: profile.weeklyGoalHours,
  }) ||
  // Seit dem 16.11.2026 gilt der VO2max-Erhalt fuer alle mit Ausdauerkern (lib/masters.ts vo2maxPflichtAus).
  vo2maxPflichtAus({ sport: profile.sport, level: profile.level as Level })
    ? await getVo2maxVerlauf(user.sub, 60, todayIsoZurich()).catch(() => [])
    : null;
  // Die Rad-Bestwerte der letzten 90 Tage (lib/leistungskurve.ts) — siehe lib/chatbot.ts.
  const radBestwerteStand = await getLeistungskurven(user.sub, shiftIsoDate(todayIsoZurich(), -BESTWERTE_TAGE))
    .then((z) => radBestwerte(z, todayIsoZurich()))
    .catch(() => null);
  const athletenKontextText = buildAthleteContext({ rennserien, bestaetigteWochen, profile, verbundeneApps, memory, messwerte, garmin, eigenePrognose, reizDaten, fundamentEinhaltung, vo2maxVerlauf, radBestwerte: radBestwerteStand, activities, healthDays, krankheitsVorher, zyklusTage, zyklusMarker, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, gemeinsameTermine, adherence, weather, compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", mealsToday, ohneJetzt: true, geplant, mahlzeitenFenster: mahlzeiten.fenster, fluechtigOut: ernaehrungOut, essplan });

  // Worauf sich eine kurze Nachricht bezieht (R-138) — siehe lib/chatbot.ts. Seine neue Nachricht
  // steht hier schon im Verlauf; der Faden laesst sie weg.
  const jetztIst = new Date();
  const faden = gespraechsFaden(rawHistory, jetztIst, fadenStandAus(activities, healthDays));
  const schonGefragt = gesperrteThemen({ zeilen: rawHistory, einheiten: activities, beschwerden: profile.beschwerden, zone: zeitzoneOderZurich(profile.timezone) }, jetztIst, { aktuell: lastUserMessage?.content ?? "" });
  const fadenText = renderFaden(faden, jetztIst, profile.timezone, offeneZusagen({ regeln: profile.trainingSkeleton?.festeRegeln, nachrichten: geplant, einheiten: plan }, profile.timezone, jetztIst), schonGefragt, schonGegeben(rawHistory, jetztIst));
  const warumText = await planWarumText(user.sub, lastUserMessage?.content ?? "");
  const wirdNeuGemacht = await neuaufbauLaeuft(user.sub);

  const newestMessage = contextMessages[contextMessages.length - 1];
  const newestTurn = newestMessage
    ? [
        {
          role: newestMessage.role,
          content: [
            // Fluechtiger Teil des Kontexts, bewusst HIER und nicht oben: alles
            // vor dem letzten Breakpoint muss byte-stabil bleiben, sonst wird
            // der ganze Kontext bei jeder neuen Minute neu geschrieben.
            { type: "text" as const, text: `<jetzt>
${jetztBlock(profile, weather, { memory, messwerte, frage: lastUserMessage?.content ?? "", vorher: rawHistory.findLast((m) => m.role === "assistant")?.content }, garmin, kalenderKontext, profile.raceCandidates, races, activities, healthDays)}
${ernaehrungOut.text}</jetzt>` },
            ...imageAttachments.map((a) => ({
              type: "image" as const,
              source: { type: "base64" as const, media_type: "image/jpeg" as const, data: a.dataBase64 },
            })),
            ...(warumText ? [{ type: "text" as const, text: warumText }] : []),
            ...(wirdNeuGemacht ? [{ type: "text" as const, text: NEUAUFBAU_KONTEXT }] : []),
            ...(fadenText ? [{ type: "text" as const, text: fadenText }] : []),
            { type: "text" as const, text: newestMessage.content || "(siehe Foto)" },
            // Laenge und "nichts anhaengen" zuletzt — siehe schlussErinnerung.
            { type: "text" as const, text: schlussErinnerung(stilFuer(profile).length) },
          ],
        },
      ]
    : [];

  const chatMessages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `<athlete_context>\n${athletenKontextText}\n</athlete_context>`,
    },
    {
      role: "assistant",
      content: [
        {
          type: "text",
          text: "Verstanden, ich kenne den Athleten und seine Daten.",
          // 1h statt 5 Min: zwischen zwei Nachrichten eines Gespraechs liegen
          // regelmaessig mehr als fuenf Minuten — mit der Standard-TTL war der
          // Kontext dann abgelaufen und wurde voll neu bezahlt.
          cache_control: { type: "ephemeral", ttl: "1h" },
        },
      ],
    },
    ...priorMessages,
    ...newestTurn,
  ];

  // Tool-Use-Schleife: der Coach kann den Trainingsplan direkt aus dem
  // Gespräch heraus anpassen (siehe lib/planTool.ts), statt nur ein
  // Kommentator des generierten Plans zu sein. Ruft er das Tool auf, wird
  // das Ergebnis als tool_result zurückgegeben und das Gespräch fortgesetzt
  // — begrenzt auf wenige Runden, damit kein Endlos-Loop entsteht.
  // 5 statt 3: mit inzwischen elf Werkzeugen ist eine Nachricht wie "ich hab
  // gestern Fussball gespielt, war brutal, und nächsten Samstag ist ein Match"
  // realistisch drei Aufrufe wert (log_training, manage_races,
  // edit_planned_workouts) — bei drei Runden blieb danach keine für die
  // eigentliche Antwort, und der Athlet bekam nur den Ersatztext. Der
  // Abschluss-Aufruf ohne Werkzeuge fängt das zwar ab, kostet aber einen
  // zusätzlichen Durchgang.
  // Kennenlernphase: solange der Coach den Athleten nicht kennt, fuehrt er
  // das Onboarding im Chat (Fragenkatalog, traegt Antworten per Werkzeug ein).
  const systemSuffix = stilSuffix(stilFuer(profile));
  // WARUM DREI. Bis zum 18.08. stand hier 1, und das war eine Kostenmassnahme:
  // jede Runde schickt den vollen Kontext erneut. Die Rechnung dahinter galt
  // fuer Haiku (0.0317 $ je Nachricht). Auf DeepSeek Flash kostet dieselbe
  // Nachricht 0.0022 $ — drei Runden sind dort billiger als frueher eine.
  //
  // Und eine Runde bedeutet woertlich: der Coach darf EINEN Werkzeugschritt
  // pro Nachricht machen. Jede Kette, deren zweiter Schritt vom Ergebnis des
  // ersten abhaengt (erst `manage_memory` 'list', dann gezielt loeschen; erst
  // `get_live_garmin_data`, dann den Plan danach anpassen; erst
  // `push_workout_to_watch` mit Vorschau, dann bestaetigen), war strukturell
  // unmoeglich — der Athlet musste sie selbst in zwei Nachrichten zerlegen.
  // Genau das faellt von aussen als "der Bot kann nichts" auf.
  //
  // Die Grenze bleibt, weil sie eine Endlosschleife verhindern soll, nicht
  // weil sie sparen soll. Ueber COACH_TOOL_RUNDEN anpassbar.
  const MAX_TOOL_ITERATIONS = Number(process.env.COACH_TOOL_RUNDEN || "3");
  const encoder = new TextEncoder();
  /** Nur was das MODELL geliefert hat — siehe die Pruefungen weiter unten. */
  let fullReply = "";
  /** Dateien, die ein Werkzeug an die Antwort haengt (manage_meal_plan, pdf) — lib/chatMarker.ts. */
  const beilagen: string[] = [];
  /** Datei-Rueckmeldungen: gehen an den Athleten und in den Verlauf, zaehlen
   *  aber nicht als Antwort des Modells. */
  const vorspann = dateiMeldungen.map((m) => m + "\n\n").join("");
  // Text einer einzelnen Runde, ZWISCHENGEPUFFERT statt sofort gestreamt.
  //
  // Ruft das Modell ein Werkzeug auf, ist der Text davor vorlaeufig — ein
  // "ich schau mal nach" oder sogar eine Rueckfrage, die nach dem Werkzeug
  // gar nicht mehr gilt. Frueher lief er ungetrennt in dieselbe Variable wie
  // die Abschluss-Antwort, und der Athlet las beides als einen Absatz:
  //   "...oder laeufts so?Erledigt. Freitag 14.08. ist jetzt wieder eingetragen"
  // Der Coach stellte also eine Frage und beantwortete sie im selben Atemzug.
  //
  // Regel jetzt: der Rundentext zaehlt NUR, wenn die Schleife mit einer
  // echten Endantwort verlassen wird. Jede Werkzeug-Runde und jedes continue
  // verwerfen ihn.
  let rundenText = "";
  const athletenText = lastUserMessage?.content ?? "";
  /** Uebernimmt den gepufferten Rundentext als Antwort und gibt ihn aus. */
  const uebernehmen = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    if (!rundenText) return;
    fullReply += rundenText;
    // Ohne Verweis auf die internen Grundlagen und ohne Namen aus dem Code
    // (lib/ausgabeFilter.ts). fullReply bleibt roh: gespeichert wird ueber
    // addCoachMessage, und das filtert dieselbe Fassung noch einmal.
    controller.enqueue(encoder.encode(fuerAthleten(rundenText)));
    rundenText = "";
  };

  // Diagnose-Spur: ohne sie war von aussen nur sichtbar, DASS keine Antwort
  // kam — nie warum. Wird am Ende in jedem Fall geschrieben.
  const turnLog: CoachTurnLog = {
    at: new Date().toISOString(),
    channel: "web",
    rounds: 0,
    tools: [],
    closingUsed: false,
    replyChars: 0,
    error: null,
    // WAS DER COACH GESEHEN HAT — als Struktur, nicht als Inhalt.
    //
    // Ohne diese Zeile war bei "der Bot hat X behauptet" nicht zu
    // unterscheiden, ob X im Kontext stand oder erfunden war. Gespeichert
    // werden Abschnittsnamen und Laengen, keine Gesundheitsdaten; und immer
    // nur der letzte Zug, also ohne Historie.
    kontext: beschreibeKontext(athletenKontextText, planTageImKontext),
  };

  const readable = new ReadableStream({
    async start(controller) {
      try {
        // ZUERST die Datei-Rueckmeldung — sie haengt an nichts, was danach
        // noch schiefgehen kann.
        //
        // BEWUSST NICHT IN fullReply: dort steht ausschliesslich, was das
        // MODELL geliefert hat, und mehrere Verzweigungen weiter unten pruefen
        // genau darauf ("haben wir ueberhaupt eine Antwort?", !fullReply.trim()).
        // Eine Datei-Meldung dort wuerde eine Antwort vortaeuschen und sowohl
        // den Rueckfall als auch den Abschluss-Aufruf ueberspringen — im Test
        // genau so passiert. Gespeichert wird der Vorspann trotzdem (siehe
        // gespeicherteAntwort weiter unten), damit er einen Reload ueberlebt.
        for (const m of dateiMeldungen) {
          controller.enqueue(encoder.encode(m + "\n\n"));
        }
        let currentMessages = chatMessages;
        let toolLoopFailed = false;
        // Siehe den catch-Block der Werkzeug-Schleife: genau eine Wiederholung.
        let werkzeugWiederholt = false;
        // true, wenn die letzte erlaubte Runde NOCH einen Tool-Aufruf enthielt
        // — dann fehlt die eigentliche Antwort an den Athleten noch.
        let toolsPending = false;
        // Nur EIN Lebenszeichen pro Zug, auch wenn mehrere Runden Werkzeuge nutzen.
        let statusGezeigt = false;
        // Sicherheitsnetz gegen "zugesagt, aber nichts getan" — siehe
        // lib/engines/planAbsicht.ts und denselben Block in lib/chatbot.ts.
        const absicht = erkennePlanAbsicht(
          lastUserMessage?.content ?? "",
          [...messages].reverse().find((m) => m.role === "assistant")?.content ?? "",
        );
        let nachgefasst = false;
        // Die Antwort VOR dem Nachfassen — siehe denselben Block in lib/chatbot.ts.
        let vorNachfassen = "";
        let werkzeugeBeimHinweis = 0;
        let extraRunden = 0;
        // Werkzeug-Aufrufe samt Ergebnis — siehe denselben Block in lib/chatbot.ts.
        const werkzeugErgebnisse: WerkzeugErgebnis[] = [];

        for (let i = 0; i < MAX_TOOL_ITERATIONS + extraRunden; i++) {
          turnLog.rounds = i + 1;
          let final;
          try {
            zaehleAufruf(turnLog);
            final = await chatAufruf({
              model: routing.model,
        herkunft: routing.entscheidung.herkunft,
              maxTokens: routing.maxTokens,
              thinking: routing.thinking,
              reasoning: routing.reasoning,
              userId: user.sub,
              system: coachSystemBlocks(systemSuffix),
              tools: coachTools(verbundeneApps),
              messages: currentMessages,
            });
            // Der Text kommt aus den fertigen Bloecken statt aus Stream-Deltas.
            // Das ist KEINE Verhaltensaenderung: er wurde auch vorher nur
            // gepuffert und erst durch uebernehmen() am Stueck ausgegeben —
            // nie Token fuer Token. Waehrend einer Werkzeug-Runde ist er
            // ohnehin vorlaeufig und wird verworfen.
            rundenText = textAus(final.content);
            turnLog.stopReason = final.stop_reason;
            merkeVerbrauch(turnLog, final.usage);
            // MIT DEM TATSAECHLICHEN Modell abrechnen, nicht mit dem
            // gewaehlten: nach einem Rueckfall sind sie verschieden.
            await protokolliereNutzung({
              userId: user.sub,
              model: final.model,
              label: "chat",
              usage: final.usage,
              fallbackFrom: final.rueckfall ? routing.model : null, fallbackGrund: final.rueckfallGrund ?? null, provider: final.provider,
              durationMs: final.dauerMs,
              ...(final.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}),
            });
          } catch (toolErr) {
            // ── EINE WIEDERHOLUNG MIT WERKZEUGEN ─────────────────────────
            //
            // Eine Zeitueberschreitung ist ein TRANSPORTfehler, kein
            // Modellfehler — der Aufruf kam gar nicht erst zurueck. Frueher
            // fiel der Coach hier sofort auf die werkzeuglose Antwort, und
            // damit war der ganze Zug ohne Werkzeuge, obwohl an ihnen nichts
            // fehlte.
            //
            // Am 26.08.2026 an echten Daten gemessen: in ALLEN DREI Faellen,
            // in denen Runde 1 die Frist riss, gelang der unmittelbar
            // folgende Aufruf (6.3 s, 33.5 s, 14.6 s). Eine Wiederholung ist
            // also nicht Hoffnung, sondern die belegt wahrscheinlichere
            // Variante — und sie behaelt die Werkzeuge.
            //
            // GENAU EINMAL, und nie bei ZeitbudgetErschoepft: dort ist die
            // Zeit der Invocation aufgebraucht, ein weiterer Versuch koennte
            // gar nicht mehr starten.
            const fristGerissen =
              istZeitueberschreitung(toolErr) &&
              !(toolErr instanceof Error && toolErr.name === "ZeitbudgetErschoepft");
            if (fristGerissen && !werkzeugWiederholt) {
              werkzeugWiederholt = true;
              turnLog.werkzeugWiederholung = true;
              extraRunden += 1;
              console.warn("Frist gerissen — eine Wiederholung MIT Werkzeugen:", toolErr);
              continue;
            }

            // Tool-Use ist "best effort": schlägt eine Anfrage mit aktiven
            // Tools fehl (z.B. ein Zwischenschritt, den die API ablehnt),
            // fällt der Coach unten auf eine normale Antwort ohne Tools
            // zurück, statt dem Nutzer einen rohen API-Fehler zu zeigen —
            // wichtig, damit der Chat nie komplett ausfällt.
            console.error("Coach-Tool-Use fehlgeschlagen, falle auf Antwort ohne Tools zurück:", toolErr);
            turnLog.error = `Runde ${i + 1}: ${toolErr instanceof Error ? toolErr.message : String(toolErr)}`;
            toolLoopFailed = true;
            break;
          }

          // ALLE tool_use-Blöcke behandeln (nicht nur den ersten) — Claude
          // kann z.B. Plan UND Leistungsschwellen in derselben Antwort
          // anpassen, und jeder Aufruf braucht sein eigenes tool_result,
          // sonst lehnt die API den nächsten Request ab.
          // Siehe lib/chatbot.ts: zaehlt, ob die Werkzeug-Suche greift.
          const suchen = final.content.filter((b) => b.type === "server_tool_use").length;
          if (suchen > 0) turnLog.suchen = (turnLog.suchen ?? 0) + suchen;

          const toolUses = final.content.filter((b) => b.type === "tool_use");
          if (toolUses.length === 0) {
            // Abgeschnittene Antwort ohne verwertbares Ergebnis: einmal
            // kompakter versuchen lassen, statt kommentarlos nichts zu tun.
            // Gegen rundenText pruefen, nicht gegen fullReply: waehrend der
            // Schleife ist fullReply seit dem Puffer-Umbau immer leer, die
            // Wiederholung wuerde sonst bei JEDEM max_tokens feuern.
            if (final.stop_reason === "max_tokens" && !rundenText.trim() && i < MAX_TOOL_ITERATIONS - 1) {
              currentMessages = appendUserNote(currentMessages, TRUNCATION_HINT);
              continue;
            }
            // Dasselbe fuers ESSEN — siehe lib/engines/essAbsicht.ts und den
            // Zwilling in lib/chatbot.ts.
            // Auch die behauptete Planaenderung ohne Werkzeug (planAbsicht.ts TEIL 2).
            const planOffen = planNachfassGrund({ absicht, antwortText: rundenText, gelaufeneWerkzeuge: turnLog.tools });
            const essGrund = essNachfassGrund({ athletenText: lastUserMessage?.content ?? "", antwortText: rundenText, gelaufeneWerkzeuge: turnLog.tools });
            const essOffen = essGrund !== null;
            // Und das WOCHENSKELETT — siehe denselben Block in lib/chatbot.ts.
            const skelett = nachgefasst
              ? null
              : await pruefeSkelettBehauptung(rundenText, async () => (await getAthleteProfile(user.sub)).trainingSkeleton ?? null);
            // Und was sonst als gespeichert ausgegeben wird — siehe lib/chatbot.ts.
            const speicher = nachgefasst
              ? null
              : await pruefeSpeicherBehauptung(
                  rundenText,
                  { athletenText: lastUserMessage?.content ?? "", werkzeuge: werkzeugErgebnisse, beginn: new Date(turnLog.at), radFrage: letzteRadFrage(rawHistory), planWirdNeu: wirdNeuGemacht },
                  speicherStandFuer(user.sub),
                );
            // Und ein behaupteter WIEDEREINSTIEG (11.11.2026): am 10.11. begruendete der Coach
            // den Plan mit einem Wiedereinstieg aus dem Gedaechtnis, bei einem Athleten ohne
            // Pause seit Mai. Der Zustand wird aus den Trainingstagen gerechnet — dieselben
            // Einheiten, aus denen der Kontext dieses Zuges gebaut ist — und nur, wenn die
            // Antwort das Wort nennt. Dazu die Fundamentphase — siehe lib/chatbot.ts.
            const phase = nachgefasst
              ? null
              : await pruefePhasenBehauptung(rundenText, async () => {
                  const profil = await getAthleteProfile(user.sub);
                  const trainingsTage = activities.map((a) => a.date);
                  return {
                    ...wiedereinstiegAus(trainingsTage, todayIsoZurich(), profil.fundament?.ohnePauseBis ?? null),
                    fundament: fundamentStandFuerPruefung({ profile: profil, heute: todayIsoZurich(), trainingsTage }),
                  };
                });
            // Und SCHMERZ ODER VERLETZUNG (15.11.2026): "Laufen bleibt gestrichen" ohne Eintrag
            // unter den Beschwerden aendert keinen Plan, und eine Diagnose stellt der Coach nie
            // (lib/engines/beschwerdeBehauptung.ts). Der Stand wird NACH den Werkzeugen dieses
            // Zuges gelesen, und nur, wenn die Antwort eine Sportpause behauptet.
            const beschwerde = nachgefasst
              ? null
              : await pruefeBeschwerdeBehauptung(rundenText, lastUserMessage?.content ?? "", async () => ({
                  liste: normalisiereBeschwerden((await getAthleteProfile(user.sub)).beschwerden),
                  heute: todayIsoZurich(),
                }));
            // Und ein VERDORBENER Text (R-154, 23.12.2026) — siehe lib/chatbot.ts.
            const ausgabe = nachgefasst ? null : neuErzeugen(rundenText, athletenText);
            // Und was der Coach ueber den Athleten BEHAUPTET (R-146, R-153) — siehe lib/chatbot.ts.
            const aussagen = nachgefasst ? null : await pruefeAussagen(user.sub, rundenText, athletenText, werkzeugErgebnisse, { bild: imageAttachments.length > 0 });
            // Und ein ANGENOMMENES ANGEBOT, fuer das nichts lief (R-139) — siehe lib/chatbot.ts.
            const angebot = nachgefasst
              ? null
              : angebotUnerledigt({ faden, athletenText: lastUserMessage?.content ?? "", antwortText: rundenText, gelaufeneWerkzeuge: turnLog.tools });
            // Und ein Messwert, den es angeblich nicht gibt — siehe lib/chatbot.ts.
            const nachsehen = nachgefasst
              ? null
              : nichtNachgesehen({ athletenText: lastUserMessage?.content ?? "", antwortText: rundenText, werkzeuge: coachTools(verbundeneApps), gelaufeneWerkzeuge: turnLog.tools });
            // Und MEHRERE FRAGEN auf einmal, deren Antwort eingetragen wird (R-140) — siehe lib/chatbot.ts.
            const fragen = nachgefasst ? null : mehrereZustandsfragen(rundenText);
            if (!nachgefasst && (angebot || nachsehen || planOffen || essOffen || skelett || speicher || phase || beschwerde || ausgabe || aussagen || fragen)) {
              nachgefasst = true;
              // += statt =: siehe lib/chatbot.ts.
              extraRunden += 1;
              turnLog.nachgefasst = true;
              turnLog.nachfassGrund = nachfassGrund({ angebot, nachsehen, planOffen, essGrund, skelett, speicher, phase, beschwerde, ausgabe, aussagen, fragen });
              vorNachfassen = notfassung(rundenText, athletenText);
              werkzeugeBeimHinweis = turnLog.tools.length;
              currentMessages = appendUserNote(
                [...currentMessages, { role: "assistant", content: final.content.filter((b) => !(b.type === "text" && b.text.trim() === "")) }],
                nachfassNotiz({ angebot, nachsehen, planOffen, essGrund, skelett, speicher, phase, beschwerde, ausgabe, aussagen, fragen }),
              );
              continue;
            }
            // Kein Werkzeug und kein Nachfassen: DAS ist die Endantwort. Nach
            // dem Nachfassen kann sie "[unveraendert]" heissen — dann die von vorher.
            if (nachgefasst) {
              const nach = antwortNachNachfassen(vorNachfassen, rundenText, turnLog.tools.length - werkzeugeBeimHinweis);
              if (nach.unveraendert) turnLog.nachfassUnveraendert = true;
              rundenText = nach.text;
            }
            // Auch die zweite Fassung verdorben: der lesbare Rest, oder der Abschluss-Aufruf unten.
            rundenText = notfassung(rundenText, athletenText);
            // Steht die falsche Behauptung immer noch da, faellt der Satz weg.
            const falsch = nachgefasst ? await pruefeAussagen(user.sub, rundenText, athletenText, werkzeugErgebnisse, { bild: imageAttachments.length > 0 }) : null;
            if (falsch) rundenText = ohneAussagen(rundenText, falsch);
            // Nennt sie auf seine Frage einen Wert seiner Uhr, steht dabei, was er ist (R-142).
            rundenText = await mitGeraeteHinweis(user.sub, rundenText);
            // Und die angehaengte Frage, die er heute schon hatte oder die ruht (R-151) — siehe lib/chatbot.ts.
            rundenText = (await durchsFrageTor(user.sub, rundenText, { aktuell: lastUserMessage?.content ?? "" })).text;
            // Und der Hinweis, den er diese Woche schon hatte, ohne dass er davon schreibt (R-151) — siehe lib/chatbot.ts.
            rundenText = (await durchsHinweisTor(user.sub, rundenText, { aktuell: lastUserMessage?.content ?? "", werkzeuge: turnLog.tools })).text;
            // Zuletzt, was er in keinem Text lesen will (R-136).
            rundenText = await durchsVorliebenTor(user.sub, rundenText, { aktuell: athletenText });
            uebernehmen(controller);
            toolsPending = false;
            break;
          }
          toolsPending = true;
          turnLog.tools.push(...toolUses.map(nameImZug));
          // Vorlaeufigen Text verwerfen — die Abschluss-Antwort unten sagt,
          // was tatsaechlich passiert ist. Stattdessen ein kurzes Lebenszeichen
          // in den Stream, damit die Werkzeug-Laufzeit keine tote Pause ist.
          // BEWUSST NICHT in fullReply: es ist Anzeige, kein Verlaufseintrag.
          rundenText = "";
          if (!statusGezeigt) {
            statusGezeigt = true;
            controller.enqueue(encoder.encode(ohneVorlieben("⏳ Einen Moment …\n\n", profile.textVorlieben)));
          }

          const toolResults = await Promise.all(
            toolUses.map(async (toolUse) => ({
              type: "tool_result" as const,
              tool_use_id: toolUse.id,
              content: await dispatchMitBeilagen(user.sub, toolUse, lastUserMessage?.content ?? "", beilagen, attachments.length > 0),
            })),
          );
          werkzeugErgebnisse.push(...toolResults.map((r, k) => ({ name: nameImZug(toolUses[k]), text: r.content })));
          revalidatePath("/");
          revalidatePath("/plan");
          revalidatePath("/analytics");

          // Leere Text-Blöcke rausfiltern: ruft das Modell ein Tool ohne
          // begleitenden Text auf, kann die Antwort einen leeren Text-Block
          // enthalten — die API akzeptiert das als Output, lehnt ihn aber ab,
          // wenn er unverändert als Input im nächsten Request zurückkommt
          // ("text content blocks must be non-empty").
          const assistantContent = final.content.filter((b) => !(b.type === "text" && b.text.trim() === ""));

          currentMessages = [
            ...currentMessages,
            { role: "assistant", content: assistantContent },
            { role: "user", content: toolResults },
          ];
        }

        // Nachgefasst, aber die Runde brachte nichts und seither lief kein
        // Werkzeug: die Antwort von vorher — siehe denselben Block in
        // lib/chatbot.ts.
        if (nachgefasst && !fullReply.trim() && turnLog.tools.length === werkzeugeBeimHinweis && vorNachfassen.trim()) {
          rundenText = await durchsVorliebenTor(user.sub, vorNachfassen, { aktuell: athletenText });
          uebernehmen(controller);
          turnLog.nachfassUnveraendert = true;
          toolLoopFailed = false;
          toolsPending = false;
        }

        // Fallback: wenn die Tool-Runde scheiterte und bis dahin noch keine
        // brauchbare Antwort gestreamt wurde, eine normale Antwort ohne
        // Tools generieren — auf Basis des URSPRÜNGLICHEN Kontexts, nicht
        // des ggf. inkonsistenten Zwischenstands aus der gescheiterten Runde.
        // !toolsPending ist seit dem Puffer-Umbau noetig: liefen bereits
        // Werkzeuge erfolgreich und erst eine SPAETERE Runde scheiterte, ist
        // der Abschluss-Aufruf unten die bessere Wahl — er sieht die
        // tool_results, dieser Rueckfall setzt bewusst auf dem urspruenglichen
        // Kontext auf und wuesste von den Aenderungen nichts.
        const direktGestreamt = toolsPending || !fullReply.trim();
        if (toolLoopFailed && !toolsPending && !fullReply.trim()) {
          zaehleAufruf(turnLog);
          // Gestreamt wird Satz fuer Satz — der Filter haelt den laufenden
          // zurueck, bis klar ist, ob darin ein Verweis auf die internen
          // Grundlagen oder ein Name aus dem Code steht (lib/ausgabeFilter.ts), oder
          // etwas, das er nicht lesen will (lib/textVorlieben.ts).
          const strom = ausgabeStrom(await vorliebenFilter(user.sub, { aktuell: athletenText }));
          const fallbackFinal = await chatAufruf({
            model: routing.model,
        herkunft: routing.entscheidung.herkunft,
            maxTokens: routing.maxTokens,
            thinking: routing.thinking,
            reasoning: routing.reasoning,
            userId: user.sub,
            // Werkzeuge MITGEBEN und stattdessen abschalten: laesst man
            // "tools" weg, aendert sich die Werkzeug-Definition — der
            // schwerste Fall der Cache-Invalidierung, der Werkzeug-, System-
            // UND Nachrichten-Cache verwirft und eine zweite, nie gelesene
            // Cache-Linie schreibt. tool_choice "none" entwertet dagegen nur
            // den Nachrichten-Cache und erreicht denselben Zweck: Textantwort
            // erzwingen.
            tools: coachTools(verbundeneApps),
            toolChoice: { type: "none" as const },
            // Der Hinweis kommt NACH den gecachten Bloecken — der Prefix
            // bleibt unveraendert, und das Modell weiss, dass seine Werkzeuge
            // existieren und nur gerade nicht erreichbar sind.
            system: [...coachSystemBlocks(systemSuffix), { type: "text" as const, text: WERKZEUG_AUSFALL_HINWEIS }],
            messages: chatMessages,
            onText: (delta) => {
              fullReply += delta;
              const raus = strom.schreib(delta);
              if (raus) controller.enqueue(encoder.encode(raus));
            },
            // Bricht der Stream nach den ersten Tokens ab und ein neuer Versuch
            // startet (Wiederholung oder Kreuz-Rueckfall), waere der Halbsatz
            // sonst Teil der persistierten Antwort (Review-Befund Phase 4).
            // Gesendetes laesst sich nicht zuruecknehmen — der Marker macht das
            // Fragment als Abbruch erkennbar, und der Puffer startet leer.
            onNeustart: () => {
              fullReply = "";
              strom.neustart();
              controller.enqueue(encoder.encode("\n\n(Der erste Anlauf brach ab — neuer Versuch:)\n\n"));
            },
          });
          const fallbackRest = strom.ende();
          if (fallbackRest) controller.enqueue(encoder.encode(fallbackRest));
          merkeVerbrauch(turnLog, fallbackFinal.usage);
          await protokolliereNutzung({ userId: user.sub, model: fallbackFinal.model, label: "chat", usage: fallbackFinal.usage, fallbackFrom: fallbackFinal.rueckfall ? routing.model : null, fallbackGrund: fallbackFinal.rueckfallGrund ?? null, provider: fallbackFinal.provider, durationMs: fallbackFinal.dauerMs, ...(fallbackFinal.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
        } else if (toolsPending || !fullReply.trim()) {
          turnLog.closingUsed = true;
          // Wie beim Rueckfall oben: Satz fuer Satz, mit Rueckhalt am Ende.
          const strom = ausgabeStrom(await vorliebenFilter(user.sub, { aktuell: athletenText }));
          let abschlussNachHinweis = "";
          // ABSCHLUSS OHNE TOOLS: nutzte das Modell in JEDER erlaubten Runde
          // ein Werkzeug, endete die Schleife, ohne je nach der Antwort an den
          // Athleten zu fragen — übrig blieb nur der (meist leere) Text neben
          // den Tool-Aufrufen. Live sichtbar geworden als Antwort ohne Inhalt,
          // obwohl die Änderung tatsächlich lief. Ohne Tools erzwingt dieser
          // Aufruf eine Textantwort; alle tool_results stehen im Verlauf, das
          // Modell kann also konkret sagen, was es geändert hat.
          try {
            zaehleAufruf(turnLog);
            const closingFinal = await chatAufruf({
              model: routing.model,
        herkunft: routing.entscheidung.herkunft,
              // Volles Budget wie im Messenger-Zwilling (lib/chatbot.ts):
              // Sonnet 5 denkt ohne thinking-Feld adaptiv, und die Denk-Tokens
              // zählen gegen max_tokens — 1024 konnte die Schlussantwort
              // abschneiden oder ganz verschlucken.
              maxTokens: routing.maxTokens,
              thinking: routing.thinking,
              reasoning: routing.reasoning,
              userId: user.sub,
              // Werkzeuge MITGEBEN und stattdessen abschalten: laesst man
              // "tools" weg, aendert sich die Werkzeug-Definition — der
              // schwerste Fall der Cache-Invalidierung, der Werkzeug-, System-
              // UND Nachrichten-Cache verwirft und eine zweite, nie gelesene
              // Cache-Linie schreibt. tool_choice "none" entwertet dagegen nur
              // den Nachrichten-Cache und erreicht denselben Zweck: Textantwort
              // erzwingen.
              tools: coachTools(verbundeneApps),
              toolChoice: { type: "none" as const },
              system: coachSystemBlocks(systemSuffix),
              // Abgelehnte Werkzeuge vor die Antwort — siehe lib/chatbot.ts.
              messages: mitAblehnungsHinweis(withClosingRequest(currentMessages), werkzeugErgebnisse),
              onText: (delta) => {
                // Nach dem Nachfassen steht der Hinweis im Verlauf, den
                // dieser Aufruf liest: dann erst am Ende hinaus, ohne das
                // Zeichen (lib/engines/nachfassen.ts). Gestreamt liesse es
                // sich nicht mehr zuruecknehmen.
                if (nachgefasst) {
                  abschlussNachHinweis += delta;
                  return;
                }
                fullReply += delta;
                const raus = strom.schreib(delta);
                if (raus) controller.enqueue(encoder.encode(raus));
              },
              // Siehe den Rueckfall-Zweig oben — gleicher Review-Befund.
              onNeustart: () => {
                if (nachgefasst) {
                  abschlussNachHinweis = "";
                  return;
                }
                fullReply = "";
                strom.neustart();
                controller.enqueue(encoder.encode("\n\n(Der erste Anlauf brach ab — neuer Versuch:)\n\n"));
              },
            });
            merkeVerbrauch(turnLog, closingFinal.usage);
            await protokolliereNutzung({ userId: user.sub, model: closingFinal.model, label: "chat", usage: closingFinal.usage, fallbackFrom: closingFinal.rueckfall ? routing.model : null, fallbackGrund: closingFinal.rueckfallGrund ?? null, provider: closingFinal.provider, durationMs: closingFinal.dauerMs, ...(closingFinal.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
          } catch (err) {
            console.error("Abschluss-Antwort nach Tool-Nutzung fehlgeschlagen:", err);
            turnLog.error = `Abschluss: ${err instanceof Error ? err.message : String(err)}`;
          }
          if (abschlussNachHinweis) {
            const ohne = ohneUnveraendert(abschlussNachHinweis);
            fullReply += ohne;
            const raus = strom.schreib(ohne);
            if (raus) controller.enqueue(encoder.encode(raus));
          }
          // Auch nach einem Abbruch: was zurueckgehalten wurde, gehoert zur
          // Antwort und steht ohnehin in fullReply.
          const abschlussRest = strom.ende();
          if (abschlussRest) controller.enqueue(encoder.encode(abschlussRest));
        }

        // IMMER eine Antwort speichern — auch wenn nichts Brauchbares kam.
        // Bleibt die Nutzernachricht unbeantwortet im Verlauf stehen, ist die
        // Abfolge beim nächsten Mal noch schiefer, und der Chat bleibt
        // dauerhaft kaputt (siehe lib/conversation.ts). Der Ersatztext sagt
        // ehrlich, dass es schiefging, statt Erfolg vorzutäuschen.
        // Rueckfall und Abschluss sind gestreamt und lassen sich nicht zuruecknehmen;
        // gespeichert wird trotzdem nur, was lesbar ist (R-154).
        fullReply = await durchsVorliebenTor(user.sub, notfassung(fullReply, athletenText), { aktuell: athletenText });
        // Behauptet einer dieser zwei Aufrufe etwas Falsches ueber den Athleten (R-146, R-153), steht der Satz
        // schon auf dem Bildschirm. Statt ihn still aus dem Verlauf zu nehmen, folgt die Richtigstellung.
        // Steht ein Wert seiner Uhr darin, sagt derselbe Nachsatz wie sonst, was er ist und dass fuer den Plan
        // seine Erholung zaehlt (R-142): das ist die Richtigstellung dazu.
        const nachsatz = direktGestreamt ? await geraeteNachsatz(user.sub, fullReply) : null;
        const falschGestreamt = (direktGestreamt ? await pruefeAussagen(user.sub, fullReply, athletenText, werkzeugErgebnisse, { bild: imageAttachments.length > 0 }) : null)?.filter((f) => !nachsatz || f.art !== "geraet");
        const berichtigt = (nachsatz ? `\n\n${nachsatz}` : "") + (falschGestreamt?.length ? richtigstellung(falschGestreamt) : "");
        if (berichtigt) {
          fullReply += berichtigt;
          controller.enqueue(encoder.encode(berichtigt));
        }
        if (!fullReply.trim()) {
          fullReply =
            "Da ist bei mir gerade etwas schiefgelaufen — ich konnte deine Nachricht nicht zu Ende verarbeiten. Sie ist angekommen: schick sie mir bitte nochmal.";
          controller.enqueue(encoder.encode(fullReply));
        }
        // Beilagen (die PDFs) erst jetzt und nur als Nachsatz: gestreamt ist
        // bereits alles davor, mitBeilagen haengt nur an.
        const mitDateien = mitBeilagen(fullReply, beilagen);
        if (mitDateien !== fullReply) {
          controller.enqueue(encoder.encode(mitDateien.slice(fullReply.length)));
          fullReply = mitDateien;
        }
        await addCoachMessage(user.sub, "assistant", vorspann + fullReply);
        await merkeSchwellenZweifel(user.sub, fullReply);
        await meldeErgebnis(gleich.marke, vorspann + fullReply);
        turnLog.replyChars = fullReply.length;
        await recordCoachTurn(user.sub, turnLog);
        spurAbschluss();
        controller.close();
      } catch (err) {
        // Athletentauglich statt roh: die technische Meldung steht gleich
        // darunter in turnLog.error und im Log — mit einem Modellnamen und
        // einem Statuscode kann der Athlet nichts anfangen.
        const text = "\n\n" + athletenFehlertext(err);
        controller.enqueue(encoder.encode(text));
        // Auch im harten Fehlerfall protokollieren UND eine Antwort ablegen —
        // sonst bleibt die Nutzernachricht unbeantwortet und vergiftet alle
        // weiteren Anfragen.
        turnLog.error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        turnLog.replyChars = fullReply.length;
        try {
          await addCoachMessage(user.sub, "assistant", await durchsVorliebenTor(user.sub, (vorspann + (fullReply.trim() || text.trim())).trim(), { aktuell: athletenText }));
        } catch (saveErr) {
          console.error("Coach-Antwort konnte nach Fehler nicht gespeichert werden:", saveErr);
        }
        await meldeErgebnis(gleich.marke, null);
        await recordCoachTurn(user.sub, turnLog);
        spurAbschluss();
        controller.close();
      }
    },
  });

  // Ab hier meldet der Strom den Ausgang selbst (lib/gleicheNachricht.ts).
  gleich.strom = true;
  return new Response(readable, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
