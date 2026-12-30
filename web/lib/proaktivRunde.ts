// ── EINE Werkzeug-Runde fuer proaktive Nachrichten ──────────────────────────
//
// Das Muster (Aufruf mit Werkzeugen -> tool_use ausfuehren -> Abschluss-Aufruf)
// existierte nur in lib/sync.ts (Post-Workout, seit Session 30: "der Kanal
// darf HANDELN, nicht nur kommentieren"). Morgengruss und Gesundheitsalarm
// hatten dieselbe Luecke, die dort geschlossen wurde: sie konnten eine
// Ueberlastung FESTSTELLEN und mussten zusehen, wie der Plan unveraendert
// weiterlief. Jetzt liegt die Runde einmal hier, und alle drei Prosa-Pfade
// benutzen sie — eine dritte Kopie waere die naechste Stelle gewesen, an der
// sie auseinanderlaufen (die Mahlzeiten-Regel stand viermal im Code, und die
// vierte Kopie war fehlerhaft).
//
// BEWUSST NUR EINE RUNDE UND NUR HANDLUNGS-WERKZEUGE:
//  - Eine Runde, weil proaktive Pfade im Zeitbudget eines Cron-Laufs leben
//    (60 s, harter Vercel-Abbruch umgeht jedes catch) — zwei Modellaufrufe
//    sind das Maximum, das dort zuverlaessig Platz hat. Einzige Ausnahme seit
//    dem 23.12.2026: ein verdorbener Text wird einmal neu erzeugt (unten).
//    Reicht die Restzeit dafuer nicht, faengt der Aufruf gar nicht an
//    (fristMs in lib/llm/kontext.ts).
//  - Nur edit_planned_workouts und schedule_message, KEINE Lese-Werkzeuge:
//    alles Lesbare steht bereits im Kontext (dafuer sorgt die Kontext-
//    Paritaet der proaktiven Pfade), und ein Lese-Aufruf wuerde die eine
//    Runde verbrauchen, bevor gehandelt wurde. schedule_message ist dabei,
//    damit der Coach aus einer Morgen- oder Trainingsnachricht heraus selbst
//    eine spaetere Nachricht einplanen kann ("melde mich um 17:00 nochmal").

import type Anthropic from "@anthropic-ai/sdk";
import { chatAufruf, type ChatAnfrage, type ChatAntwort } from "./llm/chatAufruf";
import { appendUserNote, dispatchCoachTool, nameImZug, withClosingRequest } from "./coachTools";
import { neuErzeugen, neuErzeugenHinweis, notfassung } from "./ausgabeFilter";
import { pruefeAussagen } from "./aussagenPruefung";
import { merkeSchwellenZweifel } from "./schwellenZweifel";
import { aussagenHinweis, ohneAussagen, type Falschaussage } from "./engines/aussagen";
import { nurEineFrage, zuVieleFragen, zuVieleFragenHinweis } from "./engines/fragen";
import { durchsFrageTor, durchsHinweisTor, durchsVorliebenTor } from "./gespraechsStand";
import { ohneWerkzeugReste } from "./textFormat";
import { PLAN_EDIT_TOOL } from "./planEditTool";
import { SCHEDULE_TOOL } from "./scheduleTool";
import { begrenzeProaktivePlanAenderung } from "./massnahmeHorizont";
import { todayIsoZurich } from "./time";

export const PROAKTIV_WERKZEUGE: Anthropic.Tool[] = [PLAN_EDIT_TOOL, SCHEDULE_TOOL];

/**
 * Der Satz, der den Kanaelen sagt, DASS sie handeln koennen — einmal
 * formuliert. Bis zum 25.12.2026 verpflichtete ein REDUZIEREN aus der
 * Ueberlastungs-Pruefung zum Handeln, in jeder Nachricht von neuem. Die Last
 * nimmt jetzt der Code heraus, einmal (lib/lastpruefungAblauf.ts); weichere
 * Gate-Downgrades bleiben ein Angebot an den Athleten — diese Abstufung steht
 * so in den Kanal-Anweisungen selbst.
 */
export const PROAKTIV_WERKZEUG_HINWEIS =
  "Du kannst handeln, nicht nur schreiben. Was du am Plan aenderst, aenderst du wirklich, mit edit_planned_workouts, " +
  "und schreibst in einem Satz, was und warum. Deine REICHWEITE sind heute und die sechs Tage danach, und ein Tag, den " +
  "du so aenderst, ist nie 'vereinbart' — der Athlet hat dazu nichts gesagt. Steht im Kontext bei der " +
  "Ueberlastungs-Pruefung REDUZIEREN, aenderst du deswegen NICHTS: die Last nimmt die Lastpruefung selbst heraus, und " +
  "er bekommt dazu eine eigene Nachricht. " +
  "Und wenn es hilft, spaeter am Tag nachzuhaken (z.B. nach dem geplanten Training oder am fruehen Abend), " +
  "plane mit schedule_message eine kurze Nachricht fuer eine konkrete Uhrzeit ein — sparsam, " +
  "hoechstens eine pro Tag, und nie fuer Dinge, die auch in dieser Nachricht Platz haben. " +
  // Der Nachsehen-Aufruf ist der teure Fehler: er zieht eine zweite Runde nach
  // sich, und am 10.09.2026 kam aus dieser zweiten Runde nur noch die
  // Werkzeug-Bestaetigung beim Athleten an. Was schon steht, steht im Kontext.
  "Was bereits eingeplant ist, steht im Kontext unter GEPLANTE NACHRICHTEN — sieh dort nach, " +
  "statt schedule_message zum Nachschauen zu rufen, und erwaehne eine schon geplante Erinnerung " +
  "hoechstens in einem Halbsatz.";

export type ProaktivErgebnis = {
  text: string;
  /** stop_reason des LETZTEN Aufrufs — fuer die Abschneide-Behandlung des Aufrufers. */
  stopReason: string | null;
  benutzteWerkzeuge: string[];
  /**
   * Verbrauch je tatsaechlichem Aufruf — der Aufrufer bucht mit seinem Etikett
   * (merkeTokens). `unknown` wie in ChatAntwort: die beiden Anbieter liefern
   * verschiedene usage-Formen, normalisiert wird erst in leseVerbrauch.
   */
  aufrufe: { usage: unknown; model: string; rueckfall?: ModellRueckfall }[];
  /** Fragen, die schon gestellt oder beantwortet sind (lib/engines/frageTor.ts). Ist der Text leer und steht hier etwas, gab es sonst nichts zu sagen. */
  gestrichen: string[];
};
/** Ein Ausweichmodell nur bei einem Ausfall, und dann mit Vermerk im Protokoll (R-141). */
export type ModellRueckfall = { von: string; grund: ChatAntwort["rueckfallGrund"] | null };

export async function proaktiveWerkzeugRunde(p: {
  userId: string;
  /** Etikett fuer Log/Abrechnung des chatAufruf-Fehlerpfads. */
  label: string;
  model: string;
  thinking?: Anthropic.MessageCreateParams["thinking"];
  reasoning?: ChatAnfrage["reasoning"];
  maxTokens: number;
  system: ChatAnfrage["system"];
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  /** Die Einheit, von der die Nachricht handelt: «Wie war's?» meint dann genau sie. */
  einheit?: string;
  /** Eine weitere Pruefung des fertigen Texts, die nur dieser Schreiber kennt (lib/engines/tadel.ts). */
  pruefeDazu?: (text: string) => Falschaussage[] | null;
  /** Test-Naehte: echte Vorgaben sind chatAufruf/dispatchCoachTool. */
  aufruf?: (a: ChatAnfrage) => Promise<ChatAntwort>;
  dispatch?: typeof dispatchCoachTool;
  /** Test-Naht: sonst liest pruefeAussagen aus der Datenbank. */
  aussagen?: (text: string) => Promise<Falschaussage[] | null>;
  /** Test-Naht: sonst laedt durchsFrageTor den Verlauf. */
  frageTor?: (text: string) => Promise<{ text: string; gestrichen: readonly { frage: string }[] }>;
  /** Test-Naht: sonst laedt durchsHinweisTor die letzten sieben Tage. */
  hinweisTor?: (text: string, werkzeuge: readonly string[]) => Promise<{ text: string }>;
  /** Der Gesundheits-Alarm: «früh ins Bett» und die Lastpruefung sind dort der Inhalt, keine Floskel. */
  alleHinweise?: true;
  /** Der einzelne grosse, geplante Tag (lib/overload.ts grosserTag): dass er in der Last steht und der Plan bleibt, soll er einmal hoeren. */
  lastHinweis?: boolean;
}): Promise<ProaktivErgebnis> {
  const rufe = p.aufruf ?? chatAufruf;
  const fuehreAus = p.dispatch ?? dispatchCoachTool;
  // Eine LEERE Liste heisst "diese Runde ausdruecklich ohne Werkzeuge" (z.B.
  // der Wiederholungsversuch nach einer abgeschnittenen Antwort, wenn die
  // Werkzeuge im ersten Versuch schon gelaufen sind — sonst wuerde ein
  // schedule_message doppelt eingeplant). Dann geht das Feld gar nicht mit.
  const tools = p.tools ?? PROAKTIV_WERKZEUGE;
  const aufrufe: ProaktivErgebnis["aufrufe"] = [];
  const messages = [...p.messages];
  const buche = (r: ChatAntwort): void => {
    aufrufe.push({ usage: r.usage, model: r.model, ...(r.rueckfall ? { rueckfall: { von: p.model, grund: r.rueckfallGrund ?? null } } : {}) });
  };

  const basis = {
    userId: p.userId,
    label: p.label,
    model: p.model,
    thinking: p.thinking,
    ...(p.reasoning !== undefined ? { reasoning: p.reasoning } : {}),
    maxTokens: p.maxTokens,
    system: p.system,
  };

  let response = await rufe({ ...basis, ...(tools.length > 0 ? { tools } : {}), messages });
  buche(response);

  const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
  const benutzteWerkzeuge = toolUses.map(nameImZug);
  // ── KEIN RUECKFALL AUF DEN ENTWURF ──────────────────────────────────────
  //
  // Naheliegend waere, bei leerem Abschluss den Text aus Runde 1 zu nehmen —
  // er ist bezahlt und sieht vollstaendig aus. Genau das waere falsch: der
  // Entwurf entstand VOR dem tool_result und kann eine Zusage tragen, die
  // nicht eingetreten ist ("ich hab dir fuer 17:00 eine Erinnerung
  // eingeplant", "ich hab den Longrun verschoben"), waehrend das Werkzeug
  // abgelehnt oder gescheitert ist — dispatchCoachTool gibt Absagen als
  // gewoehnlichen Text zurueck. Der Abschluss-Aufruf ist die EINZIGE Stelle,
  // an der ein fehlgeschlagenes Werkzeug in die Nachricht kommt.
  //
  // Eine ausgefallene Nachricht ist billiger als eine falsche: bei leerem
  // Text wiederholt lib/briefing.ts von selbst (ohne Werkzeuge), und die
  // Reservierung wird freigegeben. Die anderen beiden Kanaele senden dann
  // nichts — auch das ist besser, als eine Zusage zu verschicken, die niemand
  // eingeloest hat.
  const results: Anthropic.ToolResultBlockParam[] = [];
  if (toolUses.length > 0) {
    for (const t of toolUses) {
      // Plan-Aenderungen aus einer ungefragten Nachricht: nur die naechsten
      // Tage und nie gepinnt (lib/massnahmeHorizont.ts) — hart hier, nicht nur
      // im Hinweis, weil genau dieser Weg am 30.10. den Schwellenlauf in zwei
      // Wochen herabgestuft und festgeschrieben hat.
      if (t.name === PLAN_EDIT_TOOL.name) {
        const { input, abgelehnt } = begrenzeProaktivePlanAenderung(t.input, todayIsoZurich());
        // Hat der Riegel alles abgelehnt, erreicht der Aufruf das Werkzeug nicht;
        // einen leeren Aufruf beantwortet das Werkzeug wie bisher selbst.
        const ergebnis = input.operations.length > 0 || abgelehnt.length === 0 ? await fuehreAus(p.userId, { ...t, input }) : "";
        results.push({ type: "tool_result", tool_use_id: t.id, content: [ergebnis, ...abgelehnt].filter(Boolean).join("\n") });
        continue;
      }
      // Eine Serie ("jeden Tag um 11:55", lib/wiederholung.ts) legt nur der
      // Chat an — auf Wunsch des Athleten. Eine ungefragte Nachricht plant
      // hoechstens einmalig: sonst kaeme sie jeden Tag, ohne dass er je darum bat.
      const eingabe = t.input as Record<string, unknown> | null;
      if (t.name === SCHEDULE_TOOL.name && eingabe && eingabe.wiederholen != null && eingabe.wiederholen !== "") {
        const einmalig = { ...eingabe };
        delete einmalig.wiederholen;
        const ergebnis = await fuehreAus(p.userId, { ...t, input: einmalig });
        results.push({
          type: "tool_result",
          tool_use_id: t.id,
          content: `${ergebnis}\nWiederkehrend plane ich nur, wenn der Athlet es im Chat verlangt — diese Nachricht kommt einmal.`,
        });
        continue;
      }
      results.push({ type: "tool_result", tool_use_id: t.id, content: await fuehreAus(p.userId, t) });
    }
    messages.push(
      // ── DER ENTWURF GEHT NICHT ZURUECK ────────────────────────────────────
      //
      // Der TEXT von Runde 1 geht nicht mit zurueck (alles andere schon,
      // siehe unten). Der Grund ist ein Vorfall vom 10.09.2026, und er sass
      // genau hier:
      //
      // Der Morgengruss schrieb in Runde 1 die vollstaendige Nachricht (632
      // Output-Tokens: Nacht, Werte, heutiges Training) UND rief nebenbei
      // schedule_message. Das Werkzeug meldete "fuer diesen Tag steht schon
      // eine Nachricht". Der Abschluss-Aufruf schrieb daraufhin 122 Tokens:
      // "Die Erinnerung nach dem Fussballtraining steht schon — ich melde
      // mich heute Abend um 21:30." DAS war die ganze Morgennachricht.
      //
      // Das Modell hat sich dabei voellig richtig verhalten: sein Entwurf
      // stand als eigene assistant-Nachricht im Verlauf, also war der
      // Morgengruss aus seiner Sicht GESAGT und der Abschluss nur noch der
      // Nachtrag. Dagegen kommt kein Prompt an — CLOSING_REQUEST_PROAKTIV
      // sagt seit dem 03.09. woertlich "ein Werkzeug-Aufruf ersetzt den
      // Anlass NICHT", und genau dieser Fall ist trotzdem wieder passiert.
      // Ein Prompt, der gegen die Struktur des Verlaufs argumentiert,
      // verliert; also aendern wir die Struktur.
      //
      // Ohne den Text-Block sieht das Modell: Auftrag -> Werkzeug gelaufen ->
      // "schreib jetzt die Nachricht". Es hat nichts gesagt, was es fuer
      // gesagt halten koennte, und schreibt die ganze Nachricht.
      //
      // Im CHAT ist das bewusst anders geloest (dort bleibt der Entwurf im
      // Verlauf und wird nur verworfen) — diese Runde hier benutzen
      // ausschliesslich die drei proaktiven Pfade, der Chat ist unberuehrt.
      //
      // Eine assistant-Nachricht ohne Text ist der Normalfall, wenn ein Modell
      // ohne Begleittext ein Werkzeug ruft; die OpenAI-Uebersetzung in
      // llm/chatAufruf.ts setzt dafuer content: null plus tool_calls.
      //
      // WEG FAELLT NUR DER TEXT, nicht "alles ausser tool_use". Der
      // Unterschied ist keine Feinheit: denkt ein Anthropic-Modell erweitert
      // (denkenFuer liefert Sonnet {type: "adaptive"}), stehen in derselben
      // Antwort thinking- bzw. redacted_thinking-Bloecke, und Anthropic
      // verlangt sie in einer Werkzeug-Runde UNVERAENDERT zurueck — fehlen
      // sie, ist es ein 400er. Heute liefe das nicht auf: die Kanaele laufen
      // auf GLM, und OpenRouters Uebersetzung kennt diese Bloecke ohnehin
      // nicht. Der dokumentierte Not-Schalter auf Claude (Modellwahl auf
      // /admin) waere damit aber genau in einem Hintergrund-Job gebrochen,
      // wo es niemand sieht.
      { role: "assistant", content: response.content.filter((b) => b.type !== "text") },
      { role: "user", content: results },
    );
    // Abschluss mit tools + tool_choice "none", NICHT ohne tools: ein Verlauf
    // mit tool_use/tool_result-Bloecken verlangt bei Anthropic das tools-Feld
    // (Session-38-Befund, in beiden Chat-Pfaden so geloest). Der alte
    // Abschluss-Aufruf in lib/sync.ts liess beides weg — auf GLM toleriert
    // von OpenRouters Uebersetzung, mit einer Anthropic-Modellwahl ein 400er
    // in einem Hintergrund-Job, wo ihn niemand sieht.
    response = await rufe({ ...basis, tools, toolChoice: { type: "none" }, messages: withClosingRequest(messages, true) });
    buche(response);
  }

  // ── VERDORBEN HEISST: EINMAL NEU ────────────────────────────────────────
  //
  // Fremde Schriftzeichen oder ein hingeschriebener Werkzeug-Aufruf (R-154,
  // 23.12.2026, lib/ausgabeFilter.ts). Der Entwurf geht nicht zurueck, aus
  // demselben Grund wie oben: stuende er im Verlauf, hielte das Modell die
  // Nachricht fuer gesagt. Ohne Werkzeuge, damit nichts doppelt laeuft. Reicht
  // die Zeit nicht oder bleibt es dabei, gilt der lesbare Rest — oder leer, und
  // jeder Aufrufer tut, was er bei einer leeren Antwort immer tat.
  //
  // Ebenso eine Behauptung ueber den Athleten, die nicht stimmt ("du hast 3/10
  // gemeldet", "12 Tage in Folge", lib/aussagenPruefung.ts). Bleibt sie auch in der
  // zweiten Fassung, faellt der Satz weg. Und mehr als EINE Frage, wenn eine der Antworten in einen
  // Zustand gehoert (R-140, lib/engines/fragen.ts): dann bleibt am Ende nur eine stehen.
  const befund = neuErzeugen(rohText(response));
  // Die Minuten einer Woche, die ein Werkzeug eben gerechnet hat, darf die Nachricht nennen.
  const gerechnet = results.flatMap((r) => (typeof r.content === "string" ? [r.content] : []));
  const pruefe = async (t: string): Promise<Falschaussage[] | null> => {
    const alle = [...((await (p.aussagen ?? ((x: string) => pruefeAussagen(p.userId, x, "", null, { gerechnet })))(t)) ?? []), ...(p.pruefeDazu?.(t) ?? [])];
    return alle.length > 0 ? alle : null;
  };
  const falsch = befund ? null : await pruefe(rohText(response));
  const fragen = befund ? null : zuVieleFragen(rohText(response));
  if (befund || falsch || fragen) {
    const grund = befund?.grund ?? [...(falsch ?? []).map((f) => f.art), ...(fragen ? [`${fragen.length} Fragen`] : [])].join(", ");
    console.warn(`Proaktive Runde (${p.label}): ${grund} — die Nachricht wird neu erzeugt.`);
    try {
      const bisher = toolUses.length > 0 ? withClosingRequest(messages, true) : messages;
      const zweite = await rufe({
        ...basis,
        ...(tools.length > 0 ? { tools, toolChoice: { type: "none" as const } } : {}),
        messages: appendUserNote(
          bisher,
          befund ? neuErzeugenHinweis(befund, false) : [falsch && aussagenHinweis(falsch), fragen && zuVieleFragenHinweis(fragen)].filter(Boolean).join("\n"),
        ),
      });
      buche(zweite);
      if (textAus(zweite)) response = zweite;
    } catch (err) {
      console.error(`Proaktive Runde (${p.label}): zweiter Versuch gescheitert:`, err);
    }
  }

  const text = textAus(response);
  const uebrig = befund || falsch || fragen ? await pruefe(text) : null;
  // Zuletzt das Frage-Tor (R-141, R-151): was heute schon gefragt oder beantwortet ist, fragt auch dieser Schreiber nicht.
  const tor = await (p.frageTor ?? ((t: string) => durchsFrageTor(p.userId, t, { einheit: p.einheit })))(nurEineFrage(uebrig ? ohneAussagen(text, uebrig) : text));
  // Und derselbe Hinweis hoechstens einmal pro Woche, die Lastpruefung nur zu einer Aenderung (R-151).
  const fertig = p.alleHinweise ? tor : await (p.hinweisTor ?? ((t: string, w: readonly string[]) => durchsHinweisTor(p.userId, t, { werkzeuge: w, lastHinweis: p.lastHinweis })))(tor.text, benutzteWerkzeuge);
  // Nennt sie eine gespeicherte Schwelle selbst falsch, gilt die ab jetzt als ungeklaert (R-133).
  await merkeSchwellenZweifel(p.userId, fertig.text);
  return {
    // Der Text des LETZTEN Aufrufs ist die Nachricht — nie an den Entwurf
    // geklebt (das waere die Zusammenkleb-Klasse aus dem Chat, "...oder
    // laeufts so?Erledigt.") und nie durch ihn ersetzt (siehe oben).
    // Zuletzt, was er in keinem Text lesen will (R-136).
    text: await durchsVorliebenTor(p.userId, fertig.text),
    stopReason: response.stop_reason ?? null,
    benutzteWerkzeuge,
    aufrufe,
    gestrichen: tor.gestrichen.map((g) => g.frage),
  };
}

function rohText(response: ChatAntwort): string {
  const block = response.content.find((b) => b.type === "text");
  return block && block.type === "text" ? block.text.trim() : "";
}

function textAus(response: ChatAntwort): string {
  const text = rohText(response);
  // Werkzeug-Syntax im Text: Reste abschneiden, und wenn danach keine Prosa
  // bleibt, wie eine leere Antwort behandeln (siehe ohneWerkzeugReste).
  // Jeder Aufrufer hat fuer den leeren Fall eine erprobte Reaktion; ohne
  // diese Pruefung ging der Rohtext am 19.09.2026 als Post-Workout-
  // Rueckmeldung an den Athleten und zusaetzlich als coach_note in die
  // Datenbank.
  const gepruft = ohneWerkzeugReste(text);
  if (gepruft.verworfen) {
    console.error(`Proaktive Runde: Werkzeug-Syntax statt Nachricht verworfen — ${text.slice(0, 120)}`);
  } else if (gepruft.text !== text) {
    console.warn(`Proaktive Runde: Werkzeug-Reste aus der Nachricht entfernt (${text.length} -> ${gepruft.text.length} Zeichen).`);
  }
  return notfassung(gepruft.text);
}
