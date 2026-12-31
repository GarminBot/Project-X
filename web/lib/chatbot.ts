// Gemeinsame Coach-Logik für alle Messaging-Kanäle (Telegram, WhatsApp).
// Ein Bot/eine Nummer bedient alle Nutzer — welcher Account zu welchem Chat
// gehört, steht in der connections-Tabelle (Verknüpfung über Code-Flow,
// siehe tryLinkCode unten und /verbindungen).

import type { GarminSnapshot } from "./garminMetrics";
import type Anthropic from "@anthropic-ai/sdk";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { linkCodes } from "@/db/schema";
import { istSchnellKandidat, leseKurzbefehl, nachBeschwerdeGefragt, schnellAntwort, wartetAufAntwort, type SchnellZusatz } from "./engines/quickReply";
import { angebotUnerledigt, fadenStandAus, gespraechsFaden, renderFaden } from "./engines/gespraechsFaden";
import { gesperrteThemen } from "./engines/frageTor";
import { schonGegeben } from "./engines/hinweise";
import { durchsFrageTor, durchsHinweisTor, durchsVorliebenTor } from "./gespraechsStand";
import { mehrereZustandsfragen } from "./engines/fragen";
import { nichtNachgesehen } from "./engines/nachsehen";
import { beantworteBewertung } from "./bewertungAntwort";
import { beantworteFahrtagFrage } from "./fahrtagAntwort";
import { beantworteRadFrage } from "./radAntwort";
import { letzteRadFrage } from "./radFrage";
import { beantworteEssplanFrage } from "./essplanFrageAntwort";
import { BESTWERTE_TAGE, radBestwerte } from "./leistungskurve";
import { loadAthleteState } from "./engines/state";
import { buildAthleteContext, jetztBlock, coachSystemBlocks, mockCoachReply, HEALTH_CONTEXT_DAYS } from "./coach";
import { beschreibeKontext } from "./kontextBausteine";
import { routeFuerAthlet } from "./llm/modellWahl";
import { darfChatten } from "./budget";
import { CHAT_REGEL, MAX_NACHRICHT_ZEICHEN, pruefeUndZaehle, SCHNELL_REGEL, sperrText } from "./rateLimit";
import { protokolliereNutzung } from "./usage";
import { chatAufruf } from "./llm/chatAufruf";
import { schluesselVorhanden } from "./llm/aufruf";
import { mitSpur, spurAbschluss, MESSENGER_BUDGET_MS } from "./llm/kontext";
import { athletenFehlertext, istZeitueberschreitung } from "./llm/rueckfall";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { ladePlanSicht, getPlanAdherence, getFundamentEinhaltung, neuaufbauLaeuft } from "./plan";
import { erkennePlanAbsicht, planNachfassGrund } from "./engines/planAbsicht";
import { essNachfassGrund } from "./engines/essAbsicht";
import {
  antwortNachNachfassen,
  nachfassGrund,
  nachfassNotiz,
  ohneUnveraendert,
  pruefePhasenBehauptung,
  pruefeBeschwerdeBehauptung,
  pruefeSkelettBehauptung,
  pruefeSpeicherBehauptung,
} from "./engines/nachfassen";
import type { WerkzeugErgebnis } from "./engines/speicherBehauptung";
import { speicherStandFuer } from "./speicherStand";
import { FORMAT_KURZ } from "./textFormat";
import { merkeLaengenWunsch, merkeTextVorliebe } from "./laengenWunsch";
import { merkeNachtMeldung } from "./nachtMeldung";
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
} from "./coachTools";
import { mitBeilagen } from "./chatMarker";
import { neuErzeugen, notfassung } from "./ausgabeFilter";
import { mitGeraeteHinweis, pruefeAussagen } from "./aussagenPruefung";
import { merkeSchwellenZweifel } from "./schwellenZweifel";
import { planWarumText } from "./planWarum";
import { NEUAUFBAU_KONTEXT } from "./neuaufbauText";
import { mitQuelle, tagesQuelle } from "./coachQuelle";
import { ohneAussagen } from "./engines/aussagen";
import { begrenzeVerlauf, toAlternatingMessages } from "./conversation";
import { WERKZEUG_AUSFALL_HINWEIS } from "./coach";
import { schlussErinnerung, stilFuer, stilSuffix } from "./coachStil";
import { bewerteEinheit, rueckfrageMitSkala } from "./rpeAblauf";
import {
  addCoachMessage,
  getActivities,
  getAthleteProfile,
  getCoachMessages,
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
  updateAthleteProfile,
  clearPendingMealCalibration,
  type ConnectionProvider,
  upsertConnection,
  getLatestGarminSnapshot,
  getVerbundeneApps,
  getVo2maxVerlauf,
  getLeistungskurven,
} from "./repo";
import { mastersRahmenAusProfil, vo2maxPflichtAus } from "./masters";
import type { Level, Sport } from "./framework";
import type { CoachTurnLog } from "@/db/schema";
import { shiftIsoDate, todayIsoIn, todayIsoZurich, todayRangeZurich, zeitzoneOderZurich } from "./time";
import { offeneZusagen } from "./zusagen";
import { ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { ladeBestaetigteWochen } from "./planProtokoll";
import { normalisiereBeschwerden } from "./beschwerden";
import { wiedereinstiegAus } from "./wiedereinstieg";
import { fundamentStandFuerPruefung } from "./fundament";
import { ladeEigenePrognoseKontext } from "./eigenePrognoseLaden";
import { ladeReizDaten } from "./reizDatenLaden";
import { ladeAktuellenEssplan, merkeEssplanSpur } from "./essplanRepo";
import { getWeather, weatherToText } from "./weather";
import { LAST_ZEILEN } from "./trainingLoad";
import { ladeMahlzeitenFenster } from "./mahlzeitenFenster";
import { mitChatZug } from "./chatZug";
import { meldeAn, meldeErgebnis, zaehltAlsGleich } from "./gleicheNachricht";

/**
 * Loest einen Verknuepfungs-Code ein und liefert den Athleten dahinter —
 * oder null, wenn der Code unbekannt, verbraucht oder abgelaufen ist.
 *
 * Die userId ist der Grund fuer diese Fassung: der Bot begruesst nach dem
 * Verknuepfen im Namen des gewaehlten Charakters (Kai, Ruben, Mila), und den
 * kennt er erst, wenn er weiss, WESSEN Code das war. Ein blosses true/false
 * reichte dafuer nicht.
 */
export async function linkCodeEinloesen(
  channel: Extract<ConnectionProvider, "telegram" | "whatsapp">,
  code: string,
  externalId: string,
  meta?: Record<string, unknown>,
): Promise<string | null> {
  const [row] = await db
    .select()
    .from(linkCodes)
    .where(and(eq(linkCodes.code, code.toUpperCase()), eq(linkCodes.channel, channel), gt(linkCodes.expiresAt, new Date())))
    .limit(1);

  if (!row || row.usedAt) return null;

  await upsertConnection(row.userId, channel, { externalId, meta: meta ?? null });
  await db.update(linkCodes).set({ usedAt: new Date() }).where(eq(linkCodes.id, row.id));
  return row.userId;
}

export async function tryLinkCode(
  channel: Extract<ConnectionProvider, "telegram" | "whatsapp">,
  code: string,
  externalId: string,
  meta?: Record<string, unknown>,
): Promise<boolean> {
  return (await linkCodeEinloesen(channel, code, externalId, meta)) != null;
}

/**
 * Der Name, unter dem sich der Coach im Messenger vorstellt.
 *
 * EIN Bot fuer alle Athleten (Entscheidung B, 15.09.2026): Telegram kennt
 * keinen Namen pro Chat, also heisst der Bot neutral "Sniixx" — und der Coach
 * schreibt in seiner Stimme und stellt sich beim Verknuepfen mit seinem
 * Namen vor. Dieselbe Aufloesung wie im System-Prompt (stilFuer), damit der
 * Name in der Vorstellung und in den Antworten nicht auseinanderlaeuft.
 */
export async function coachNameFuer(userId: string): Promise<string> {
  const { nameFuerStil } = await import("./coachStil");
  const profile = await getAthleteProfile(userId);
  return nameFuerStil(stilFuer(profile).style);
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
    const zeilen = await getCoachMessages(userId, 2, 10);
    const letzte = zeilen.filter((m) => m.role === "assistant").at(-1)?.content ?? "";
    // Und ob etwas offen steht, entscheidet, ob ein "ja" eine Quittung ist (R-139).
    //
    // Was nur ein Befehl braucht, wird nur fuer ihn geladen: der Essplan steht
    // nicht im Athletenzustand, und jede andere Schnellantwort kaeme ohne aus.
    const zusatz: SchnellZusatz = {
      wartet: wartetAufAntwort(zeilen, fadenStandAus(state.activities, state.healthDays)),
      beschwerdeOffen: nachBeschwerdeGefragt(zeilen),
    };
    if (leseKurzbefehl(userText) === "essplan") zusatz.essplan = await ladeAktuellenEssplan(userId, state.today);
    const antwort = schnellAntwort(userText, state, letzte, zusatz);
    if (!antwort) return null;

    if (antwort.rpe) {
      const { rueckfrage } = await bewerteEinheit(userId, antwort.rpe.activityId, antwort.rpe.wert, "chat");
      // Passt die Zahl nicht zum Puls, fragt die Quittung einmal nach (R-130).
      if (rueckfrage) antwort.text = `Notiert: ${antwort.rpe.wert}/10. ${rueckfrageMitSkala(rueckfrage, antwort.rpe.activityId)}`;
    }
    if (antwort.referenzmassZuruecksetzen) {
      await updateAthleteProfile(userId, { indexFingerCm: null });
      await clearPendingMealCalibration(userId);
    }
    // Wie der Cron beim einmaligen Angebot (lib/essplanRunde.ts): der Coach
    // liest im Kontext "angeboten am …" und weiss, worauf ein "Ja, montags"
    // antwortet.
    if (antwort.essplanAngebot) await merkeEssplanSpur(userId, { angebotAm: state.today });
    // Der Essplan ist beim Lesen schon gefiltert (lib/essplanRepo.ts), und seine Einkaufsliste behaelt ihre Mengen.
    antwort.text = await durchsVorliebenTor(userId, antwort.text, { bestellt: antwort.art === "essplan" });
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
//
// bildHinweis: was der Coach zum Bild wissen muss, der Athlet aber nicht
// geschrieben hat (lib/fotoHinweis.ts). Geht nur in diese eine Anfrage, nie in
// den Verlauf und nie in die Pruefungen, die seinen Text lesen (R-154).
export async function askCoach(userId: string, userText: string, images: CoachImage[] = [], bildHinweis = ""): Promise<string> {
  // EINE Spur pro eingehender Nachricht. Alles, was daraus an Modell-Aufrufen
  // entsteht — Werkzeug-Runden, Rueckfall, Abschluss-Aufruf — traegt dieselbe
  // Kennung im Log und zaehlt gegen dasselbe Budget.
  return mitSpur({ quelle: "messenger", userId, budgetMs: MESSENGER_BUDGET_MS }, async () => {
    try {
      // Dieselbe Nachricht nochmal (lib/gleicheNachricht.ts): laeuft die erste noch, nichts tun
      // (ihre Antwort kommt in denselben Chat); ist sie beantwortet, dieselbe Antwort ohne Modell
      // und ohne sie nochmals zu speichern. Vor der Warteschlange: sonst wartete die zweite auf
      // die erste und schickte danach die Antwort ein zweites Mal.
      const gleich = zaehltAlsGleich(userText, images.length > 0) ? await meldeAn(userId, userText) : null;
      if (gleich?.art === "laeuft-schon") {
        console.log(`[gleiche-nachricht] ${userId}: dieselbe Nachricht laeuft schon — keine zweite Antwort.`);
        return "";
      }
      if (gleich?.art === "beantwortet") {
        console.log(`[gleiche-nachricht] ${userId}: dieselbe Nachricht ist beantwortet — die Antwort nochmals, ohne Modell.`);
        return gleich.antwort;
      }
      const marke = gleich?.art === "laeuft-jetzt" ? gleich.marke : null;
      let antwort: string | null = null;
      try {
        // Ein Zug nach dem anderen (lib/chatZug.ts). INNERHALB der Spur: die
        // Wartezeit geht vom Zeitbudget der Invocation ab, sonst reichten die
        // Fristen der Modellaufrufe ueber den Zeitdeckel von Vercel hinaus.
        antwort = await mitChatZug(userId, () => beantworteNachricht(userId, userText, images, bildHinweis));
        return antwort;
      } finally {
        await meldeErgebnis(marke, antwort);
      }
    } finally {
      spurAbschluss();
    }
  });
}

async function beantworteNachricht(userId: string, userText: string, images: CoachImage[], bildHinweis: string): Promise<string> {
  // ── ANTWORT AUF DIE BEWERTUNGSFRAGE (lib/bewertungAntwort.ts) ─────────────
  // Vor allem anderen: eine „4“ direkt nach der Frage ist die Bewertung, nicht
  // das Empfinden nach dem Training. Ohne Modell; greift nur, solange bei
  // diesem Konto eine Bewertung offen ist (eine Abfrage auf eine winzige
  // Tabelle). Ein Fehler hier darf die Nachricht nie verschlucken.
  if (images.length === 0) {
    const bewertung = await beantworteBewertung(userId, userText).catch((err) => {
      console.error(`Bewertungsantwort fehlgeschlagen für ${userId}:`, err);
      return null;
    });
    if (bewertung) {
      await recordCoachTurn(userId, {
        at: new Date().toISOString(),
        channel: "messenger",
        rounds: 0,
        tools: [`bewertung:${bewertung.art}`],
        closingUsed: false,
        replyChars: bewertung.text.length,
        error: null,
      });
      return bewertung.text;
    }
    // Die Antwort auf die Fahrtag-Rueckfrage (lib/fahrtagAntwort.ts): «Klappt» oder «Klappt
    // nicht», ohne Modell in die Struktur. Ein Fehler hier verschluckt die Nachricht nie.
    const fahrtag = await beantworteFahrtagFrage(userId, userText).catch((err) => {
      console.error(`Fahrtag-Antwort fehlgeschlagen für ${userId}:`, err);
      return null;
    });
    if (fahrtag) {
      await recordCoachTurn(userId, {
        at: new Date().toISOString(),
        channel: "messenger",
        rounds: 0,
        tools: [`fahrtag:${fahrtag.art}`],
        closingUsed: false,
        replyChars: fahrtag.text.length,
        error: null,
      });
      return fahrtag.text;
    }
    // Die Antwort auf die Frage, ob wieder ein Rad da ist (lib/radAntwort.ts): «Ja, wieder da» oder «Noch nicht»,
    // ohne Modell in die feste Regel. Ein Fehler hier verschluckt die Nachricht nie.
    const rad = await beantworteRadFrage(userId, userText).catch((err) => {
      console.error(`Rad-Antwort fehlgeschlagen für ${userId}:`, err);
      return null;
    });
    if (rad) {
      await recordCoachTurn(userId, {
        at: new Date().toISOString(),
        channel: "messenger",
        rounds: 0,
        tools: [`rad-frage:${rad.art}`],
        closingUsed: false,
        replyChars: rad.text.length,
        error: null,
      });
      return rad.text;
    }
    // Die Antwort auf die Frage vor dem naechsten Essplan (lib/essplanFrageAntwort.ts):
    // «Vorkochen» oder «Jeden Tag frisch», ohne Modell in die Angaben. Alles andere geht
    // an den Coach. Ein Fehler hier verschluckt die Nachricht nie.
    const kochweise = await beantworteEssplanFrage(userId, userText).catch((err) => {
      console.error(`Essplan-Frage: Antwort fehlgeschlagen für ${userId}:`, err);
      return null;
    });
    if (kochweise) {
      await recordCoachTurn(userId, {
        at: new Date().toISOString(),
        channel: "messenger",
        rounds: 0,
        tools: [`essplan-frage:${kochweise.art}`],
        closingUsed: false,
        replyChars: kochweise.text.length,
        error: null,
      });
      return kochweise.text;
    }
  }

  // ── DECISION ENGINE für eingehende Nachrichten ───────────────────────────
  // „ok", ein Daumen-hoch, /plan, /status — und vor allem die Zahl, mit der
  // der Athlet die Rückfrage nach dem Empfinden beantwortet: dafür braucht es
  // kein Sprachmodell. Die reine Textprüfung läuft zuerst, damit für eine
  // normale Frage nichts zusätzlich geladen wird. Bilder gehen immer ans
  // Modell — ein Foto ist nie trivial.
  if (images.length === 0 && istSchnellKandidat(userText)) {
    // Kostet kein Modell, schreibt aber zwei Zeilen und laedt den Zustand —
    // ein Flood aus "ok" fuellte die Datenbank ohne Grenze. SCHNELL_REGEL ist
    // so weit, dass kein echter Athlet je hineinlaeuft; der chat-Zaehler unten
    // bleibt davon unberuehrt.
    const schnellDrossel = await pruefeUndZaehle("schnell", userId, SCHNELL_REGEL);
    if (!schnellDrossel.erlaubt) return sperrText(schnellDrossel.sperreSekunden);
    const schnell = await beantworteOhneModell(userId, userText);
    if (schnell) return schnell;
  }

  // ── BUDGET-GUARD ─────────────────────────────────────────────────────────
  // VOR dem Laden des Kontexts: waere er schon gebaut, haetten wir die
  // Datenbankarbeit umsonst gemacht — und bei einer gesperrten Nachricht
  // faellt sie komplett weg.
  // Drossel und Laenge — VOR dem Budget, vor dem Kontext-Aufbau, vor dem
  // Speichern. Derselbe Zaehler wie im Web-Chat ("chat" je Athlet): ein
  // Athlet, eine Grenze, egal ueber welchen Kanal. Die Schnellantwort oben
  // zaehlt nicht mit — sie kostet nichts. Die Absage geht als Text an den
  // Messenger und wird nicht gespeichert, wie die Budget-Absage darunter.
  if (userText.length > MAX_NACHRICHT_ZEICHEN) {
    return `Die Nachricht ist zu lang (max. ${MAX_NACHRICHT_ZEICHEN} Zeichen). Schick sie mir in Teilen.`;
  }
  const drossel = await pruefeUndZaehle("chat", userId, CHAT_REGEL);
  if (!drossel.erlaubt) return sperrText(drossel.sperreSekunden);
  const entscheid = await darfChatten(userId);
  if (!entscheid.erlaubt) return entscheid.nachricht;

  // «Fass dich kürzer» gilt schon fuer diese Antwort: gespeichert, bevor das Profil geladen wird.
  await merkeLaengenWunsch(userId, userText);
  await merkeTextVorliebe(userId, userText);
  // «Uhr nicht getragen»: ab dieser Antwort nennt niemand mehr Werte der letzten Nacht (R-143).
  await merkeNachtMeldung(userId, userText);

  const [profile, activities, healthDays, zyklusTage, races, rawHistory, memory, garminRow, verbundeneApps, zyklusMarker, rennserien, krankheitsVorher, messwerte, bestaetigteWochen] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, LAST_ZEILEN),
    // 14 statt Default 7 — mind. 14 Tage Gesundheitsdaten für die Planung.
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    // Eigenes, laengeres Fenster: das RED-S-Zyklussignal urteilt ueber 45 und
    // 90 Tage, HEALTH_CONTEXT_DAYS deckt nur 60 ab (siehe getZyklusTage).
    getZyklusTage(userId),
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
    // Welche Apps verbunden sind — steuert die Werkzeug-Auswahl (coachTools)
    // und steht im Kontext, damit der Coach den Grund nennen kann.
    getVerbundeneApps(userId),
    getZyklusMarker(userId),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(userId),
    ladeKrankheitsVorgeschichte(userId),
    getMesswerte(userId),
    ladeBestaetigteWochen(userId, todayIsoZurich()),
  ]);

  // fremdErlaubt: beide Chat-Pfade laufen jetzt ueber lib/llm/chatAufruf.ts,
  // das Werkzeuge und Verlauf zwischen Anthropic- und OpenAI-Form uebersetzt.
  // Die Bild-Sperre greift weiterhin: mit Bild wird "vision" geroutet, und
  // dort faellt jedes Modell ohne Bildverstaendnis durch — seit dem Fix auch
  // ab 80 % Budget. Vorher uebersprang das Routing den vision-Zweig dann und
  // liess das Foto im Chat-Zweig landen, wo genau diese Pruefung fehlt.
  // Nach dem Profil, weil die Altersformel des Maximalpulses das Geburtsjahr braucht.
  const eigenePrognose = await ladeEigenePrognoseKontext(userId, { heute: todayIsoZurich(), geburtsjahr: profile.birthYear ?? null });
  // Die Reiz-Bilanz braucht die Runden ALLER Laeufe der letzten 84 Tage — als Summen
  // aus der Datenbank, nicht aus den 20 Zeilen mit Detail (lib/reizDatenLaden.ts).
  const reizDaten = await ladeReizDaten(userId, profile.performanceSettings, todayIsoZurich(), profile.sourcePriority);
  // Die Kriterien der Fundamentphase: die bewerteten Planeinheiten der letzten vier Wochen.
  const fundamentEinhaltung = await getFundamentEinhaltung(userId, activities);
  // Masters (R-83): die Geraete-VO2max der letzten 60 Tage — Anzeichen fuer einen
  // Entwicklungsblock, den der Coach im Chat vorschlaegt. Nur fuer Masters geladen;
  // scheitert die Abfrage, fehlt nur das Trend-Anzeichen.
  const vo2maxVerlauf = mastersRahmenAusProfil({
    birthYear: profile.birthYear,
    sport: profile.sport as Sport,
    level: profile.level as Level,
    weeklyGoalHours: profile.weeklyGoalHours,
  }) ||
  // Seit dem 16.11.2026 gilt der VO2max-Erhalt fuer alle mit Ausdauerkern (lib/masters.ts vo2maxPflichtAus).
  vo2maxPflichtAus({ sport: profile.sport, level: profile.level as Level })
    ? await getVo2maxVerlauf(userId, 60, todayIsoZurich()).catch(() => [])
    : null;
  // Die Rad-Bestwerte der letzten 90 Tage (lib/leistungskurve.ts) — fuer das Limiter-Gespraech;
  // scheitert die Abfrage, fehlt nur die Zeile.
  const radBestwerteStand = await getLeistungskurven(userId, shiftIsoDate(todayIsoZurich(), -BESTWERTE_TAGE))
    .then((z) => radBestwerte(z, todayIsoZurich()))
    .catch(() => null);
  const routing = await routeFuerAthlet(userId, images.length > 0 ? "vision" : "chat", entscheid.budget, {
    fremdErlaubt: true,
    // Siehe app/api/coach/route.ts: im Kennenlernen alle Werkzeuge laden.
  });
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  // Verlauf in eine Form bringen, die die API sicher akzeptiert (streng
  // abwechselnd, beginnend mit user) — siehe lib/conversation.ts für die
  // ausführliche Begründung. Kern: proaktive Coach-Nachrichten und
  // unbeantwortete Athleten-Nachrichten erzeugen sonst mehrere Einträge
  // derselben Rolle hintereinander.
  //
  // ── DER VERLAUF GEHT JETZT VOLLSTAENDIG MIT ──────────────────────────────
  // Hier stand ein Fenster ueber sechs Athleten-Wortwechsel plus eine per
  // Modellaufruf erzeugte Kurzfassung der aelteren Nachrichten. Beides ist weg:
  // die Kurzfassung war eine Paraphrase (50:1 verdichtet, kein Auszug) und
  // kostete einen ZWEITEN Aufruf mitten im Nachrichtenpfad — teils bei einem
  // anderen Anbieter als die Antwort selbst. Auf DeepSeek kostet der volle
  // 4-Tage-Verlauf rund 0.20 $ im Monat mehr; die Rechnung steht bei
  // VERLAUF_MAX_ZEICHEN.
  //
  // Was aelter als vier Tage ist, traegt jetzt allein das Gedaechtnis
  // (memory_entries) — die Kurzfassung war bis hierher die einzige Bruecke
  // darueber hinaus.
  const normalized = toAlternatingMessages(
    begrenzeVerlauf(rawHistory.map((m) => ({ role: m.role as "user" | "assistant", content: m.content }))),
  );
  // Endet der Verlauf mit einer unbeantworteten Nachricht des Athleten, wird
  // sie der neuen vorangestellt statt verworfen — sonst stünden zwei
  // user-Nachrichten hintereinander UND seine damalige Frage ginge verloren.
  const unanswered = normalized[normalized.length - 1]?.role === "user" ? normalized.pop()!.content : "";
  const history = normalized;
  const newestUserText = unanswered ? `${unanswered}\n\n${userText}` : userText;
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil, gemeinsameTermine } = await ladePlanSicht(userId, profile, races);
  const adherence = await getPlanAdherence(userId, activities);
  // Der Wochen-Ernaehrungsplan, der heute gilt — dieselbe Quelle wie /ernaehrung
  // und der Web-Chat. Scheitert die Abfrage, faellt nur der Block weg.
  const essplan = await ladeAktuellenEssplan(userId, todayIsoIn(profile.timezone)).catch(() => undefined);
  const kalenderKontext = await ladeKalenderFuerKontext(userId, profile.timezone);

  await addCoachMessage(userId, "user", userText);

  // Geprueft wird der Schluessel, den das GEWAEHLTE Modell braucht — nicht
  // pauschal ANTHROPIC_API_KEY. Steht die Modellwahl auf OpenRouter und ist
  // nur OPENROUTER_API_KEY gesetzt, liefe der Aufruf einwandfrei; die alte
  // Pruefung schickte den Athleten trotzdem in den Demo-Modus.
  if (!schluesselVorhanden(routing.model)) {
    await addCoachMessage(userId, "assistant", mockCoachReply);
    return mockCoachReply;
  }

  const weather = weatherToText(await getWeather(profile.city));
  // Heute erfasste Mahlzeiten: sonst könnte der Coach per Telegram weder
  // sagen, was schon im Speicher steht, noch eine Angabe gezielt korrigieren.
  const { fenster: mahlzeitenFenster, heute: mealsToday } = await ladeMahlzeitenFenster(userId);
  // Was schon auf eine Uhrzeit gelegt ist. Steht im Kontext, damit der Coach
  // schedule_message nicht rufen muss, um nachzusehen — siehe
  // geplanteNachrichtenBlock in lib/coach.ts.
  const geplant = await getOffeneNachrichten(userId);

  // Zweiter Cache-Breakpoint auf der letzten Verlaufsnachricht: ohne ihn
  // wächst der ungecachte Anteil mit jeder Nachricht weiter, siehe
  // app/api/coach/route.ts für die ausführliche Begründung. Explizite
  // Typannotation nötig, sonst verwechselt sich TS bei der Vereinheitlichung
  // des gespreadeten Arrays mit den umgebenden Objektliteralen.
  // Nimmt den fluechtigen Ernaehrungs-Teil entgegen (siehe ernaehrungFluechtig)
  // — er gehoert hinter die Cache-Grenze, nicht in den gecachten Kontext.
  const ernaehrungOut = { text: "" };
  // In einer Variablen statt inline: das Zug-Protokoll beschreibt den TEXT,
  // den das Modell tatsaechlich gelesen hat — nicht die Bausteine, aus denen
  // er entstanden ist. Das waere eine Behauptung darueber.
  const planTageImKontext = plan.length + (roughPlan?.length ?? 0);
  // Worauf sich eine kurze Nachricht bezieht (R-138): die letzte Nachricht des Coachs, die offene
  // Frage, das offene Angebot. Steht direkt vor seiner Nachricht, hinter allen Cache-Grenzen.
  const jetztIst = new Date();
  const faden = gespraechsFaden(rawHistory, jetztIst, fadenStandAus(activities, healthDays));
  // Und wonach er nicht noch einmal fragt (R-151): das Wichtigste steht hier, geprueft wird die Antwort unten.
  const schonGefragt = gesperrteThemen({ zeilen: rawHistory, einheiten: activities, beschwerden: profile.beschwerden, zone: zeitzoneOderZurich(profile.timezone) }, jetztIst, { aktuell: userText });
  const fadenText = renderFaden(faden, jetztIst, profile.timezone, offeneZusagen({ regeln: profile.trainingSkeleton?.festeRegeln, nachrichten: geplant, einheiten: plan }, profile.timezone, jetztIst), schonGefragt, schonGegeben(rawHistory, jetztIst));
  // «Warum ist der Donnerstag anders?»: die Antwort kommt aus dem Aenderungsprotokoll (R-145).
  const warumText = await planWarumText(userId, userText);
  const wirdNeuGemacht = await neuaufbauLaeuft(userId);
  const athletenKontextText = buildAthleteContext({ rennserien, bestaetigteWochen, profile, verbundeneApps, memory, messwerte, garmin, eigenePrognose, reizDaten, fundamentEinhaltung, vo2maxVerlauf, radBestwerte: radBestwerteStand, activities, healthDays, krankheitsVorher, zyklusTage, zyklusMarker, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, gemeinsameTermine, adherence, weather, compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", mealsToday, ohneJetzt: true, geplant, mahlzeitenFenster, fluechtigOut: ernaehrungOut, essplan });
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
      content: `<athlete_context>\n${athletenKontextText}\n</athlete_context>`,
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
${jetztBlock(profile, weather, { memory, messwerte, frage: userText, vorher: rawHistory.findLast((m) => m.role === "assistant")?.content }, garmin, kalenderKontext, profile.raceCandidates, races, activities, healthDays)}
${ernaehrungOut.text}</jetzt>` },
        ...images.map((img) => ({
          type: "image" as const,
          source: { type: "base64" as const, media_type: img.mediaType, data: img.data },
        })),
        ...(images.length > 0 && bildHinweis ? [{ type: "text" as const, text: bildHinweis }] : []),
        ...(warumText ? [{ type: "text" as const, text: warumText }] : []),
        ...(wirdNeuGemacht ? [{ type: "text" as const, text: NEUAUFBAU_KONTEXT }] : []),
        ...(fadenText ? [{ type: "text" as const, text: fadenText }] : []),
        { type: "text" as const, text: newestUserText || "(ohne Text)" },
        // Laenge und "nichts anhaengen" zuletzt — siehe schlussErinnerung.
        { type: "text" as const, text: schlussErinnerung(stilFuer(profile).length) },
      ],
    },
  ];

  // Tool-Use-Schleife wie im Web-Chat (app/api/coach/route.ts) — der Coach
  // kann den Plan auch per Telegram/WhatsApp direkt anpassen, siehe
  // lib/planTool.ts. Begrenzt auf wenige Runden gegen Endlos-Loops.
  // 5 statt 3 — siehe Begründung in app/api/coach/route.ts (mehrere Werkzeuge
  // pro Nachricht sind mit elf verfügbaren Werkzeugen der Normalfall).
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
  const systemBlocks = coachSystemBlocks(
    // Frueher stand hier "kein Markdown" — das war richtig, solange Telegram
    // ohne parse_mode sendete und "**8.4 h**" woertlich ankam. Seit
    // lib/telegram.ts uebersetzt, ist die Auszeichnung im Messenger echt; nur
    // Ueberschriften und Tabellen bleiben verboten (siehe FORMAT_KURZ).
    `\n- Du schreibst per Messenger: kurze Nachrichten. ${FORMAT_KURZ}` +
      // Der Stil steht NACH dem Messenger-Hinweis und VOR der Budget-Drossel
      // — dieselbe Rangfolge wie im Web-Chat, nur mit einem Glied mehr:
      // Kanal-Eigenschaft, dann Auftreten, dann Kostenbremse. Die Position
      // allein entscheidet das aber nicht (darauf zu bauen waere Raten): die
      // Rangfolge steht ausgeschrieben im Basisblock, siehe RANGFOLGE in
      // lib/coach.ts. Eine Push-Nachricht auf dem Sperrbildschirm bleibt auch
      // bei "lang" eine kurze Nachricht.
      stilSuffix(stilFuer(profile)),
  );
  let currentMessages = chatMessages;
  let reply = "";
  // Dateien, die ein Werkzeug an die Antwort haengt (manage_meal_plan, pdf) —
  // der Code haengt sie an, nicht das Modell (lib/chatMarker.ts).
  const beilagen: string[] = [];
  // Text einer einzelnen Runde, zwischengepuffert — siehe die ausfuehrliche
  // Begruendung im Zwilling app/api/coach/route.ts. Kurz: der Text VOR einem
  // Werkzeug-Aufruf ist vorlaeufig und wurde frueher ungetrennt mit der
  // Abschluss-Antwort zusammengeklebt ("...oder laeufts so?Erledigt.").
  // Uebernommen wird er nur, wenn die Schleife mit einer Endantwort endet.
  let rundenText = "";
  let toolLoopFailed = false;
  // Siehe den catch-Block der Werkzeug-Schleife: genau eine Wiederholung.
  let werkzeugWiederholt = false;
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
  // Die Antwort VOR dem Nachfassen: findet die Runde nichts zu tun, geht sie
  // so hinaus (lib/engines/nachfassen.ts) — aber nur, solange seither kein
  // Werkzeug lief.
  let vorNachfassen = "";
  let werkzeugeBeimHinweis = 0;
  let extraRunden = 0;
  // Jeder Werkzeug-Aufruf dieses Zuges samt Ergebnis: sagt die Antwort
  // "erledigt", nachdem ein Werkzeug abgelehnt hat, wird nachgefasst
  // (lib/engines/speicherBehauptung.ts).
  const werkzeugErgebnisse: WerkzeugErgebnis[] = [];
  // Diagnose-Spur, siehe app/api/coach/route.ts für die Begründung.
  const turnLog: CoachTurnLog = {
    at: new Date().toISOString(),
    channel: "messenger",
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

  for (let i = 0; i < MAX_TOOL_ITERATIONS + extraRunden; i++) {
    turnLog.rounds = i + 1;
    let msg;
    try {
      zaehleAufruf(turnLog);
      msg = await chatAufruf({
        model: routing.model,
        herkunft: routing.entscheidung.herkunft,
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        reasoning: routing.reasoning,
        userId: userId,
        system: systemBlocks,
        // Nicht mehr die Engine-Einstellung, sondern das Routing: auf Haiku
        // MUSS ohne defer_loading gearbeitet werden, sonst faellt der
        // gecachte Prefix unter Haikus 4'096-Token-Mindestgroesse und es wird
        // still gar nicht gecacht (siehe lib/modelRouting.ts).
        tools: coachTools(verbundeneApps),
        messages: currentMessages,
      });
      await protokolliereNutzung({ userId, model: msg.model, label: "chat", usage: msg.usage, fallbackFrom: msg.rueckfall ? routing.model : null, fallbackGrund: msg.rueckfallGrund ?? null, provider: msg.provider, durationMs: msg.dauerMs, ...(msg.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
      turnLog.stopReason = msg.stop_reason;
      merkeVerbrauch(turnLog, msg.usage);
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
      //
      // Dasselbe fuers ESSEN (lib/engines/essAbsicht.ts): am 13.09. und 16.09.
      // sagte der Coach "Erfasst" samt Naehrwerten und rief kein log_meal auf.
      // Zwei Wege fuehren hier zum Nachfassen, und der zweite ist der
      // verlaesslichere: die Behauptung in der eigenen Antwort ist pruefbar,
      // egal ob die Mahlzeit als Foto, Sprachnachricht oder Aufzaehlung kam.
      // Seit dem 30.10. auch die Behauptung in der Antwort ("Zurückgesetzt:
      // Sa 14.11. …" ohne Werkzeug), nicht nur die Absicht des Athleten.
      const planOffen = planNachfassGrund({ absicht, antwortText: rundenText, gelaufeneWerkzeuge: turnLog.tools });
      const essGrund = essNachfassGrund({ athletenText: userText, antwortText: rundenText, gelaufeneWerkzeuge: turnLog.tools });
      const essOffen = essGrund !== null;
      // Und das WOCHENSKELETT (30.10.2026): am 29.10. schrieb der Coach "Di und
      // Do sind aus dem Wochenskelett raus", und beide standen weiter drin.
      // Gelesen wird der Stand NACH den Werkzeugen dieses Zuges, und nur, wenn
      // die Antwort das Skelett nennt.
      const skelett = nachgefasst
        ? null
        : await pruefeSkelettBehauptung(rundenText, async () => (await getAthleteProfile(userId)).trainingSkeleton ?? null);
      // Und was die Antwort sonst als gespeichert ausgibt (31.10.2026):
      // "gemerkt", "ich melde mich um 21:15", "Erfasst — RPE 3", "Erledigt"
      // nach einer Ablehnung. Gelesen wird nur, was die Antwort behauptet.
      const speicher = nachgefasst
        ? null
        : await pruefeSpeicherBehauptung(
            rundenText,
            { athletenText: userText, werkzeuge: werkzeugErgebnisse, beginn: new Date(turnLog.at), radFrage: letzteRadFrage(rawHistory), planWirdNeu: wirdNeuGemacht },
            speicherStandFuer(userId),
          );
      // Und ein behaupteter WIEDEREINSTIEG (11.11.2026): am 10.11. begruendete der Coach
      // den Plan mit einem Wiedereinstieg aus dem Gedaechtnis, bei einem Athleten ohne
      // Pause seit Mai. Der Zustand wird aus den Trainingstagen gerechnet — dieselben
      // Einheiten, aus denen der Kontext dieses Zuges gebaut ist — und nur, wenn die
      // Antwort das Wort nennt. Dazu die Fundamentphase (lib/fundament.ts), aus dem
      // Profil NACH den Werkzeugen dieses Zuges: hat der Coach sie gerade begonnen,
      // stimmt "du bist jetzt in der Fundamentphase".
      const phase = nachgefasst
        ? null
        : await pruefePhasenBehauptung(rundenText, async () => {
            const profil = await getAthleteProfile(userId);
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
        : await pruefeBeschwerdeBehauptung(rundenText, userText, async () => ({
            liste: normalisiereBeschwerden((await getAthleteProfile(userId)).beschwerden),
            heute: todayIsoZurich(),
          }));
      // Und ein VERDORBENER Text (R-154, 23.12.2026): fremde Schriftzeichen oder ein
      // hingeschriebener Werkzeug-Aufruf. Er geht nie hinaus, das Modell schreibt neu.
      const ausgabe = nachgefasst ? null : neuErzeugen(rundenText, userText);
      // Und was der Coach ueber den Athleten BEHAUPTET (23.12.2026, lib/aussagenPruefung.ts): "du hast
      // 3/10 gemeldet" nur mit einer Zahl von ihm (R-146), "12 Tage in Folge" und "93 Min Longrun am
      // Sonntag" nur aus den Aufzeichnungen (R-153).
      const aussagen = nachgefasst ? null : await pruefeAussagen(userId, rundenText, userText, werkzeugErgebnisse, { bild: images.length > 0 });
      // Und ein ANGENOMMENES ANGEBOT (R-139): "Soll ich sie auf die Uhr senden?" — "Ja" — "Mach ich."
      // ohne Werkzeug. Das Modell fuehrt aus, der Code prueft, ob dafuer etwas lief.
      const angebot = nachgefasst ? null : angebotUnerledigt({ faden, athletenText: userText, antwortText: rundenText, gelaufeneWerkzeuge: turnLog.tools });
      // Und ein Messwert, den es angeblich nicht gibt (24.12.2026): "die Kadenz liefert mir deine
      // Uhr nicht mit", ohne nachgesehen zu haben (lib/engines/nachsehen.ts).
      const nachsehen = nachgefasst
        ? null
        : nichtNachgesehen({ athletenText: userText, antwortText: rundenText, werkzeuge: coachTools(verbundeneApps), gelaufeneWerkzeuge: turnLog.tools });
      // Und MEHRERE FRAGEN auf einmal, deren Antwort eingetragen wird (R-140): «wie stark ist der Schmerz,
      // und ist Gehen schmerzfrei?» — «3». Rund eine von hundert Antworten, fast immer bei Beschwerden.
      const fragen = nachgefasst ? null : mehrereZustandsfragen(rundenText);
      if (!nachgefasst && (angebot || nachsehen || planOffen || essOffen || skelett || speicher || phase || beschwerde || ausgabe || aussagen || fragen)) {
        nachgefasst = true;
        // += statt =: eine Runde, die eine gerissene Frist schon dazugab,
        // darf das Nachfassen nicht wieder wegnehmen.
        extraRunden += 1;
        turnLog.nachgefasst = true;
        turnLog.nachfassGrund = nachfassGrund({ angebot, nachsehen, planOffen, essGrund, skelett, speicher, phase, beschwerde, ausgabe, aussagen, fragen });
        vorNachfassen = notfassung(rundenText, userText);
        werkzeugeBeimHinweis = turnLog.tools.length;
        currentMessages = appendUserNote(
          [...currentMessages, { role: "assistant", content: msg.content.filter((b) => !(b.type === "text" && b.text.trim() === "")) }],
          nachfassNotiz({ angebot, nachsehen, planOffen, essGrund, skelett, speicher, phase, beschwerde, ausgabe, aussagen, fragen }),
        );
        continue;
      }
      // Kein Werkzeug und kein Nachfassen: DAS ist die Endantwort. Nach dem
      // Nachfassen kann sie "[unveraendert]" heissen — dann die von vorher.
      if (nachgefasst) {
        const nach = antwortNachNachfassen(vorNachfassen, rundenText, turnLog.tools.length - werkzeugeBeimHinweis);
        if (nach.unveraendert) turnLog.nachfassUnveraendert = true;
        rundenText = nach.text;
      }
      // Auch die zweite Fassung verdorben: der lesbare Rest, oder der Abschluss-Aufruf unten.
      reply += notfassung(rundenText, userText);
      toolsPending = false;
      break;
    }
    toolsPending = true;
    turnLog.tools.push(...toolUses.map(nameImZug));
    // Vorlaeufigen Text verwerfen — was tatsaechlich passiert ist, sagt die
    // Abschluss-Antwort unten.
    rundenText = "";

    const toolResults = await Promise.all(
      toolUses.map(async (toolUse) => ({
        type: "tool_result" as const,
        tool_use_id: toolUse.id,
        content: await dispatchMitBeilagen(userId, toolUse, userText, beilagen, images.length > 0),
      })),
    );
    werkzeugErgebnisse.push(...toolResults.map((r, k) => ({ name: nameImZug(toolUses[k]), text: r.content })));

    // Leere Text-Blöcke rausfiltern (siehe app/api/coach/route.ts für die
    // ausführliche Begründung: "text content blocks must be non-empty").
    const assistantContent = msg.content.filter((b) => !(b.type === "text" && b.text.trim() === ""));

    currentMessages = [
      ...currentMessages,
      { role: "assistant", content: assistantContent },
      { role: "user", content: toolResults },
    ];
  }

  // Nachgefasst, aber die Runde brachte nichts (scheiterte oder fand keinen
  // Platz mehr) und seither lief kein Werkzeug: dann gilt die Antwort von
  // vorher. Rueckfall und Abschluss-Aufruf unten saehen den Hinweis und
  // schrieben womoeglich "[unveraendert]" — oder verwuerfen die Antwort ganz.
  if (nachgefasst && !reply.trim() && turnLog.tools.length === werkzeugeBeimHinweis && vorNachfassen.trim()) {
    reply = vorNachfassen;
    turnLog.nachfassUnveraendert = true;
    toolLoopFailed = false;
    toolsPending = false;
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
        herkunft: routing.entscheidung.herkunft,
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        reasoning: routing.reasoning,
        userId: userId,
        // Werkzeuge MITGEBEN und abschalten statt weglassen: fehlt "tools",
        // gilt das als geaenderte Werkzeug-Definition — der schwerste Fall der
        // Cache-Invalidierung (verwirft Werkzeug-, System- UND Nachrichten-
        // Cache und schreibt eine zweite, nie gelesene Linie). tool_choice
        // "none" entwertet nur den Nachrichten-Cache, erzwingt aber genauso
        // eine Textantwort.
        tools: coachTools(verbundeneApps),
        toolChoice: { type: "none" as const },
        // Der Hinweis kommt NACH den gecachten Bloecken — der Prefix bleibt
        // unveraendert, und das Modell weiss, dass seine Werkzeuge
        // existieren und nur gerade nicht erreichbar sind.
        system: [...systemBlocks, { type: "text" as const, text: WERKZEUG_AUSFALL_HINWEIS }],
        messages: chatMessages,
      });
      merkeVerbrauch(turnLog, fallback.usage);
      await protokolliereNutzung({ userId, model: fallback.model, label: "chat", usage: fallback.usage, fallbackFrom: fallback.rueckfall ? routing.model : null, fallbackGrund: fallback.rueckfallGrund ?? null, provider: fallback.provider, durationMs: fallback.dauerMs, ...(fallback.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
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
      // Der Athlet bekommt einen Satz, mit dem er etwas anfangen kann — statt
      // eines leeren Textes, der spaeter als "Alles klar." durchging.
      reply = athletenFehlertext(err);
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
        herkunft: routing.entscheidung.herkunft,
        maxTokens: routing.maxTokens,
        thinking: routing.thinking,
        reasoning: routing.reasoning,
        userId: userId,
        // Werkzeuge MITGEBEN und abschalten statt weglassen: fehlt "tools",
        // gilt das als geaenderte Werkzeug-Definition — der schwerste Fall der
        // Cache-Invalidierung (verwirft Werkzeug-, System- UND Nachrichten-
        // Cache und schreibt eine zweite, nie gelesene Linie). tool_choice
        // "none" entwertet nur den Nachrichten-Cache, erzwingt aber genauso
        // eine Textantwort.
        tools: coachTools(verbundeneApps),
        toolChoice: { type: "none" as const },
        system: systemBlocks,
        // Hier gibt es keine Nachfass-Runde mehr: hat ein Werkzeug in allen
        // Runden abgelehnt, steht das vor der Antwort (ablehnungsHinweis).
        messages: mitAblehnungsHinweis(withClosingRequest(currentMessages), werkzeugErgebnisse),
      });
      merkeVerbrauch(turnLog, closing.usage);
      await protokolliereNutzung({ userId, model: closing.model, label: "chat", usage: closing.usage, fallbackFrom: closing.rueckfall ? routing.model : null, fallbackGrund: closing.rueckfallGrund ?? null, provider: closing.provider, durationMs: closing.dauerMs, ...(closing.provider === "anthropic" ? { cacheTtl: "1h" as const } : {}) });
      const abschluss = closing.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("");
      // Nach dem Nachfassen steht der Hinweis im Verlauf, den dieser Aufruf
      // liest — das Zeichen daraus erreicht den Athleten nie.
      reply += nachgefasst ? ohneUnveraendert(abschluss) : abschluss;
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
  reply = notfassung(reply, userText);
  // Steht die falsche Behauptung auch jetzt noch da (zweite Fassung, Rueckfall, Abschluss), faellt der Satz weg.
  const falsch = await pruefeAussagen(userId, reply, userText, werkzeugErgebnisse, { bild: images.length > 0 });
  if (falsch) reply = ohneAussagen(reply, falsch);
  // Nennt sie auf seine Frage einen Wert seiner Uhr, steht dabei, was er ist (R-142).
  reply = await mitGeraeteHinweis(userId, reply);
  // Und die angehaengte Frage, die er heute schon hatte oder die ruht (R-151).
  reply = (await durchsFrageTor(userId, reply, { aktuell: userText })).text;
  // Und der Hinweis, den er diese Woche schon hatte, ohne dass er davon schreibt (R-151).
  reply = (await durchsHinweisTor(userId, reply, { aktuell: userText, werkzeuge: turnLog.tools })).text;
  // Zuletzt, was er in keinem Text lesen will (R-136).
  reply = await durchsVorliebenTor(userId, reply, { aktuell: userText });
  // Auch hier NIE leer bleiben — aber ehrlich statt beschwichtigend: das
  // frühere "Alles klar." liess den Athleten glauben, seine Anweisung sei
  // ausgeführt worden, obwohl gar nichts passiert war.
  if (!reply.trim()) {
    reply =
      "Da ist bei mir gerade etwas schiefgelaufen — ich konnte deine Nachricht nicht zu Ende verarbeiten. Sie ist aber angekommen: schick sie mir bitte nochmal, am besten in einem Satz pro Änderung.";
  }

  // Einmal am Tag, woher die Messwerte stammen (lib/coachQuelle.ts); im Web-Chat steht es im Kopf.
  const quelle = tagesQuelle({ einheiten: activities.slice(0, 10), tage: healthDays.slice(0, 7) }, rawHistory);
  reply = mitQuelle(mitBeilagen(reply, beilagen), quelle);
  await addCoachMessage(userId, "assistant", reply);
  // Nennt er eine gespeicherte Schwelle selbst falsch, gilt sie ab jetzt als ungeklaert (R-133).
  await merkeSchwellenZweifel(userId, reply);
  turnLog.replyChars = reply.length;
  await recordCoachTurn(userId, turnLog);
  return reply;
}
