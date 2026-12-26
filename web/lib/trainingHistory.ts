// Liest ein hochgeladenes PDF (bisheriger Trainingsplan, Coach-Anweisungen,
// Trainingshistorie) und überführt es möglichst vollständig in Text, damit
// der Coach direkt daran anknüpfen kann statt bei null anzufangen (siehe
// lib/coach.ts) — bewusst KEINE künstliche Kürzung: der Athlet soll nichts
// aus dem Dokument verlieren, nur weil ein Zusammenfassungs-Prompt Details
// weggelassen hat. Bewusst ein einzelner, seltener Aufruf (bei Upload) statt
// bei jeder Chat-Nachricht — Kosten fallen nur einmal pro Dokument an, nicht
// pro Gespräch (siehe app/api/coach/route.ts fürs eigentliche Kosten-Thema:
// Prompt-Caching für den laufenden Chat).
//
// Gibt IMMER ein Ergebnisobjekt zurück statt zu werfen: ein einzelnes
// fehlerhaftes PDF (ungültiger/fehlender API-Key, Netzwerkfehler, Rate
// Limit) darf nicht den ganzen Upload-Vorgang abbrechen und andere, bereits
// erfolgreich verarbeitete Angaben mitreissen (siehe lib/actions.ts).

// Das Modell kommt seit Phase 3 des GLM-Umbaus aus dem Routing (Aufgabe
// "profile_update", /admin-Feld "intern") statt hart aus der Registry —
// vorher stand hier SONNET als Literal, und jede Modellwahl lief an diesem
// Pfad vorbei.
import { schluesselVorhanden } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { route } from "./modelRouting";
import { strukturierterAufruf } from "./llm/strukturiert";
import { liestPdfAlsSeitenbilder } from "./llm/modelle";
import { pdfAlsSeitenbilder } from "./pdfSeiten";
import { schwelleIstPlausibel } from "./thresholds";

/**
 * Konkrete Zahlen, die im Dokument standen.
 *
 * Dokument A, Abschnitt 3: "Strukturierte Extraktion statt grober
 * Zusammenfassung — konkrete Zahlen (Testergebnisse, Zonen, PRs, Diagnosen
 * mit Trainingsrelevanz) muessen extrahiert und mit den bestehenden
 * Athletendaten abgeglichen werden."
 *
 * WICHTIG — DIESE WERTE WERDEN NICHT AUTOMATISCH UEBERNOMMEN.
 *
 * Schwellenwerte entscheiden ueber jede Zone, jedes Wattziel auf der Uhr und
 * die gesamte hrTSS-Rechnung der Trainingslast. Genau deshalb liegt ihre
 * Aenderung hinter einem Werkzeug mit Bestaetigungspflicht
 * (lib/performanceTool.ts), und der Garmin-Schnappschuss schreibt nur, was
 * NOCH LEER ist. Ein hochgeladenes PDF still durchzuschreiben wuerde die
 * Trainingslast des Athleten verschieben, ohne dass er zugestimmt hat — und
 * ohne dass er es merkt.
 *
 * Sie werden deshalb als VORSCHLAG im Kontext gerendert; der Coach fragt nach
 * und uebernimmt sie mit update_performance_settings.
 */
/**
 * Nur behalten, was plausibel ist.
 *
 * Dieselben Grenzen wie beim Werkzeug (lib/thresholds.ts) — ein aus einem
 * Scan falsch gelesenes "FTP 2450" soll gar nicht erst als Vorschlag
 * erscheinen. Und: eine Zahl, die das Modell aus dem Fliesstext HERGELEITET
 * hat, ist hier nicht erkennbar; die Prompt-Anweisung ist der einzige Schutz
 * davor, die Plausibilitaetsgrenze faengt nur den groben Unfug.
 */
function bereinigeWerte(w: DokumentWerte | undefined): DokumentWerte | undefined {
  if (!w || typeof w !== "object") return undefined;
  const out: DokumentWerte = {};
  for (const feld of ["lthrRun", "lthrRide", "ftpWatts", "thresholdPaceMinPerKm", "strydCpWatts"] as const) {
    const v = w[feld];
    if (typeof v === "number" && schwelleIstPlausibel(feld, v)) out[feld] = v;
  }
  if (typeof w.gewichtKg === "number" && w.gewichtKg >= 25 && w.gewichtKg <= 250) out.gewichtKg = w.gewichtKg;
  if (typeof w.quelleDatum === "string" && /^\d{4}-\d{2}-\d{2}$/.test(w.quelleDatum)) out.quelleDatum = w.quelleDatum;
  const a = (w.aerztlicheEinschraenkungen ?? [])
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((x) => x.trim())
    .slice(0, 10);
  if (a.length > 0) out.aerztlicheEinschraenkungen = a;
  return Object.keys(out).length > 0 ? out : undefined;
}

export type DokumentWerte = {
  lthrRun?: number;
  lthrRide?: number;
  ftpWatts?: number;
  thresholdPaceMinPerKm?: number;
  strydCpWatts?: number;
  gewichtKg?: number;
  /** Datum des Tests/Befunds aus dem Dokument (ISO), fuer die Quellenpriorisierung. */
  quelleDatum?: string;
  /**
   * Woertliche aerztliche Einschraenkungen.
   *
   * Dokument A: "Medizinische Inhalte: Aerztliche Einschraenkungen aus einem
   * PDF sind BINDEND und uebersteuern jede Wissenschafts-Regel des Frameworks
   * — Sicherheit vor Optimierung." Deshalb woertlich uebernehmen, nicht
   * zusammenfassen: eine gekuerzte Einschraenkung ist eine geaenderte.
   */
  aerztlicheEinschraenkungen?: string[];
};

export type PdfExtractionResult =
  | { ok: true; summary: string; werte?: DokumentWerte }
  | { ok: false; error: string };

/**
 * Das Antwortschema — STRICT-KONFORM (Review-Befund Phase 3).
 *
 * Seit dieser Pfad ueber das Routing an OpenRouter gehen kann, verpackt
 * openrouterBody.ts das Schema mit `strict: true` — und dessen Regeln
 * (OpenAIs Fassung) verlangen: JEDE Eigenschaft in `required`,
 * `additionalProperties: false` auf jeder Objektebene, "optional" gibt es
 * nicht, nur nullable. Die alte Fassung ("lass ein Feld weg") war der
 * EINZIGE nicht-konforme Ausreisser im Projekt: je nach servierendem
 * Anbieter ein 400 — und der waere dem Athleten als "Datei liess sich
 * nicht oeffnen" gemeldet worden, also als Fehler seiner Datei.
 * Exportiert, damit tests/multimodalOpenrouter.test.mjs die Konformitaet
 * rekursiv festnageln kann (der F-04-Guard in kleineBefunde.test.mjs
 * deckt nur Plan- und Roll-Schema ab).
 */
export const PDF_SCHEMA = {
  type: "object",
  properties: {
    text: {
      type: "string",
      description:
        "Der vollstaendige, strukturierte Inhalt des Dokuments fuer das Gedaechtnis des Coaches. Wie bisher: nicht kuerzen, Vollstaendigkeit vor Kuerze.",
    },
    werte: {
      // Nullable statt optional: unter strict muss das Feld in required
      // stehen — "im Dokument standen keine Zahlen" bleibt als null
      // ausdrueckbar. bereinigeWerte faengt null bereits ab (!w vor dem
      // typeof-Check, weil typeof null === "object").
      type: ["object", "null"],
      description:
        "Konkrete Zahlen, die WOERTLICH im Dokument stehen — oder null, wenn keine dastehen. Setze ein Feld auf null, wenn die Zahl nicht dasteht — NICHT schaetzen, nicht aus anderen Werten herleiten.",
      properties: {
        lthrRun: { type: ["number", "null"], description: "Schwellenpuls Laufen in bpm, sonst null." },
        lthrRide: { type: ["number", "null"], description: "Schwellenpuls Rad in bpm, sonst null." },
        ftpWatts: { type: ["number", "null"], description: "FTP in Watt, sonst null." },
        thresholdPaceMinPerKm: {
          type: ["number", "null"],
          description: "Schwellenpace in Minuten pro km als Dezimalzahl (4:12 min/km ist 4.2), sonst null.",
        },
        strydCpWatts: { type: ["number", "null"], description: "Critical Power Laufen in Watt (Stryd), sonst null." },
        gewichtKg: { type: ["number", "null"], description: "Koerpergewicht in kg, sonst null." },
        quelleDatum: {
          type: ["string", "null"],
          description:
            "Datum des Tests oder Befunds im Format YYYY-MM-DD, falls im Dokument genannt, sonst null. Entscheidet bei widersprechenden Quellen, welche gilt.",
        },
        aerztlicheEinschraenkungen: {
          type: ["array", "null"],
          items: { type: "string" },
          description:
            "Aerztliche oder physiotherapeutische Einschraenkungen, Verbote und Auflagen — WOERTLICH uebernehmen, nicht zusammenfassen. Nur was tatsaechlich dasteht; eine Trainingsempfehlung ohne medizinischen Absender gehoert NICHT hierher. Sonst null.",
        },
      },
      required: [
        "lthrRun",
        "lthrRide",
        "ftpWatts",
        "thresholdPaceMinPerKm",
        "strydCpWatts",
        "gewichtKg",
        "quelleDatum",
        "aerztlicheEinschraenkungen",
      ],
      additionalProperties: false,
    },
  },
  required: ["text", "werte"],
  additionalProperties: false,
} as const;

/**
 * Warum es nicht geklappt hat — in einem Satz, den der Athlet lesen kann.
 *
 * Der Fehler landet seit dem 18.08. DIREKT im Chat (vorher sah der Athlet gar
 * nichts). Damit wird aus einer internen Meldung eine Nachricht an ihn, und
 * eine rohe API-Antwort taugt dafuer nicht: im Test stand woertlich
 * `401 {"type":"error",...,"request_id":null}` in seinem Verlauf. Die
 * technische Fassung bleibt im Log.
 */
function lesbarerFehler(err: unknown): string {
  const roh = err instanceof Error ? err.message : String(err);
  console.error("PDF-Auswertung fehlgeschlagen:", roh.slice(0, 400));
  if (err instanceof Error && err.name === "EingabeZuGross") {
    return "Das Dokument ist zu lang, um es in einem Stück zu lesen. Schick mir nur die relevanten Seiten.";
  }
  if (/401|authentication_error|invalid x-api-key|api key/i.test(roh)) {
    return "Bei mir klemmt gerade etwas — das liegt an mir, nicht an deiner Datei. Schick sie gleich nochmal.";
  }
  if (/(429|529)|overloaded|rate.?limit/i.test(roh)) {
    return "Gerade ist zu viel los. Schick die Datei in ein paar Minuten nochmal.";
  }
  if (/400|invalid_request|could not process|unsupported|corrupt|encrypted|password/i.test(roh)) {
    return "Die Datei liess sich nicht oeffnen. Ist sie passwortgeschuetzt oder ein reiner Bild-Scan? Dann schick mir den Inhalt als Text oder als Foto.";
  }
  if (/abort|timeout|timed out/i.test(roh)) {
    return "Das Lesen hat zu lange gedauert. Bei einem langen Dokument hilft es, nur die relevanten Seiten zu schicken.";
  }
  return "Die Datei konnte ich nicht auswerten. Versuch es nochmal, oder schick mir den Inhalt als Text.";
}

/**
 * Ein Dokument fuer die Auswertung: ein PDF oder ein FOTO (abfotografierter
 * Plan, Screenshot einer App). Beide nehmen denselben Weg — das Modell liest
 * das Bild direkt (GLM und Claude koennen das, DeepSeek nicht; die Sperre
 * sitzt in lib/llm/strukturiert.ts). Ein Foto ist seit dem Chat-Onboarding
 * ein normaler Fall: "Trainierst du schon nach einem Plan? Schick ihn mir —
 * Text, PDF oder Foto." Die Einrichtung (/einrichten, Schritt 9) nimmt
 * dieselbe Funktion.
 */
export type DokumentTeil =
  | { art: "dokument"; mediaType: "application/pdf"; base64: string; seiten?: number }
  | { art: "bild"; mediaType: "image/jpeg" | "image/png" | "image/webp"; base64: string };

const AUFTRAG_FOTO =
  "Das ist ein Foto oder Screenshot eines Trainingsplans bzw. von Trainingsunterlagen. Lies alles Lesbare vollständig und strukturiert für den Trainingscoach heraus — Wochentage, Einheiten, Umfänge, Intensitäten, Termine. Was nicht lesbar ist, lässt du weg, statt zu raten.";
const AUFTRAG_PDF = "Gib den Inhalt dieses Dokuments vollständig und strukturiert für den Trainingscoach wieder.";

/**
 * Wie das Dokument zum Modell geht.
 *
 * Ein PDF geht an ein Modell, das es so lesen kann (`liestPdfAlsSeitenbilder`,
 * heute Mistral 5 Flash), als SEITENBILDER — so sieht es auch, was nur in
 * Grafiken und Farben steht (Messung an MISTRAL_FLASH in lib/llm/modelle.ts).
 * Geht das nicht — kaputtes oder verschluesseltes PDF, mehr als
 * PDF_BILD_MAX_SEITEN Seiten, ein Fehler beim Zeichnen —, geht das PDF selbst
 * hinaus und die Texterkennung liest es wie bis zum 20.12.2026: dann ohne
 * Farben, aber nie gar nicht. Ein Foto geht immer, wie es ist.
 */
export async function lesestoffFuer(teil: DokumentTeil, model: string): Promise<{ teile: DokumentTeil[]; auftrag: string; seitenbilder: number }> {
  if (teil.art === "bild") return { teile: [teil], auftrag: AUFTRAG_FOTO, seitenbilder: 0 };
  if (!liestPdfAlsSeitenbilder(model)) return { teile: [teil], auftrag: AUFTRAG_PDF, seitenbilder: 0 };
  const bilder = await pdfAlsSeitenbilder(teil.base64);
  if (!bilder.ok) {
    console.warn(`PDF-Auswertung: Seitenbilder nicht moeglich (${bilder.grund}) — lese ueber die Texterkennung.`);
    return { teile: [bilder.seitenzahl ? { ...teil, seiten: bilder.seitenzahl } : teil], auftrag: AUFTRAG_PDF, seitenbilder: 0 };
  }
  return {
    teile: bilder.seiten.map((b) => ({ art: "bild" as const, mediaType: b.mediaType, base64: b.base64 })),
    auftrag:
      `Das sind alle ${bilder.seitenzahl} Seiten eines PDF-Dokuments als Bilder, in ihrer Reihenfolge. ${AUFTRAG_PDF} ` +
      "Lies auch, was nur in Grafiken steht: Werte aus Kurven und Balken, und was eine Farbe laut Legende bedeutet.",
    seitenbilder: bilder.seitenzahl,
  };
}

export async function extractTrainingHistoryFromPdf(
  base64Pdf: string,
  /** Fuer Kostenzeile UND Modellwahl des Athleten. Ohne ihn: Code-Vorgabe, kein Protokoll. */
  userId?: string,
): Promise<PdfExtractionResult> {
  return extractTrainingHistoryFromDokument({ art: "dokument", mediaType: "application/pdf", base64: base64Pdf }, userId);
}

export async function extractTrainingHistoryFromDokument(
  teil: DokumentTeil,
  /** Fuer Kostenzeile UND Modellwahl des Athleten. Ohne ihn: Code-Vorgabe, kein Protokoll. */
  userId?: string,
): Promise<PdfExtractionResult> {
  // Ueber das Routing statt hart SONNET (Phase 3 des GLM-Umbaus). Seit dem
  // 20.12.2026 eine eigene Aufgabe "dokument" auf Mistral 5 Flash (vorher
  // "profile_update" auf GLM); ein PDF geht dort als Seitenbilder hinaus,
  // siehe lesestoffFuer unten.
  // Ohne userId (theoretischer Altpfad — alle echten Aufrufer geben eine mit)
  // entscheidet die Code-Vorgabe ohne Athletenwahl.
  //
  // BEWUSST: ohne ENABLE_OPENROUTER faellt der Zweig auf HAIKU zurueck (die
  // Zweig-Vorgabe seit jeher), nicht auf das alte Sonnet — ein Sonnet-
  // Sonderweg hier waere genau der Task-Default auf Anthropic, den Phase 4/5
  // abbaut. Wer das starke Modell fuer Dokumente will, stellt es ohne Deploy
  // auf /admin -> Modellwahl -> "Interne Ableitungen". Zu wissen dabei:
  // dieser Aufrufer ist der einzige des Zweigs OHNE maschinelle
  // Gegenpruefung (mitSparModell) — was hier verloren geht, merkt niemand.
  const routing = userId
    ? await routeFuerAthlet(userId, "dokument", undefined, { fremdErlaubt: true })
    : route("dokument", undefined, { fremdErlaubt: true });
  if (!schluesselVorhanden(routing.model)) {
    console.error(`PDF-Auswertung: Schluessel fuer ${routing.model} fehlt.`);
    return { ok: false, error: "Ich kann gerade keine Dateien lesen — das liegt an mir, nicht an deiner Datei. Versuch es später nochmal." };
  }

  const lesestoff = await lesestoffFuer(teil, routing.model);

  try {
    const response = await strukturierterAufruf({
      userId,
      label: "pdf-auswertung",
      // KEIN Nebenaufruf (18.08. umgestellt). Die alte Begruendung war, dass
      // hier "nur" ein Gedaechtnis-Eintrag entsteht und nicht die Antwort —
      // aber der Athlet hat die Datei GERADE selbst geschickt, sie ist damit
      // der eigentliche Inhalt seiner Nachricht. Ein stiller Abbruch waere hier
      // der schlimmste Fall: ein Dokument, das er fuer uebernommen haelt, das
      // aber nie gelesen wurde, und niemand erfaehrt davon.
      //
      // Praktisch konnte der Abbruch ohnehin nie greifen (die Auswertung laeuft
      // als ERSTES, das Budget ist da noch frei) — sich auf eine Reihenfolge zu
      // verlassen ist aber genau die Sorte stiller Annahme, die spaeter jemand
      // beim Umsortieren bricht.
      notwendig: true,
      model: routing.model,
      // Das Denken kommt aus dem Routing — mit einer Genauigkeit, die der
      // erste Kommentar hier falsch hatte (Review-Befund Phase 3):
      // `thinking` erreicht NUR den Anthropic-Zweig (vorher dachte Sonnet
      // hier adaptiv, die alte 16000er-Begruendung kompensierte das). Fuer
      // GLM — die Vorgabe dieses Pfades — ist Reasoning PFLICHT und laeuft
      // ueber `reasoningEffort` (gemessen 40-1700 Denk-Tokens gegen
      // DIESELBE max_tokens-Grenze). Die 20000 gehoeren also NICHT allein
      // dem Dokument; deshalb prueft der Parse-Pfad unten stopReason,
      // bevor er ein abgeschnittenes Fragment als "gelesen" meldet.
      thinking: routing.thinking,
      ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
      // 16000 statt 8192: der Prompt fordert ausdruecklich Vollstaendigkeit
      // statt Zusammenfassung (auf Nutzerwunsch, kein Zeichenlimit). Ein
      // abgeschnittenes Dokument faellt niemandem auf — es fehlt einfach der
      // Rest. Abgerechnet wird nur das Erzeugte.
      // 20000 statt 16000: der Fliesstext steckt jetzt in einem JSON-Feld und
      // traegt dessen Escaping mit.
      // Math.max statt Literal: dieselbe Leser-Regel wie ueberall seit
      // Phase 0 (tests/maxTokensLeser.test.mjs). Seit dem 20.12.2026 traegt
      // das Routing selbst 100'000 (Aufgabe "dokument"); die 20000 sind nur
      // noch der Boden.
      maxTokens: Math.max(routing.maxTokens, 20000),
      schema: PDF_SCHEMA,
      system:
        "Du liest ein Dokument mit Trainingsinformationen eines Athleten (z.B. ein bisheriger Trainingsplan, Coach-Anweisungen, Trainingstagebuch, eine Übergabe von einem früheren Coach). Gib die für einen Trainingscoach relevanten Inhalte so VOLLSTÄNDIG und KONKRET wie möglich auf Deutsch wieder — Trainingsstruktur/-methodik, wiederkehrende feste Termine (z.B. Vereinstraining an bestimmten Wochentagen), Umfänge/Intensitäten je Phase, Verfügbarkeit, explizit genannte Vorlieben oder Einschränkungen, Ziele, Zeitrahmen. Kürze NICHT künstlich zusammen, um Platz zu sparen — Vollständigkeit hat Vorrang vor Kürze, dieser Text ist das dauerhafte Gedächtnis des Coaches über den Athleten. Gliedere strukturiert (Abschnitte/Stichpunkte). Nenne nur, was tatsächlich im Dokument steht — erfinde nichts und interpretiere nicht über den Text hinaus. Trag zusätzlich unter \"werte\" die konkreten Zahlen ein, die WÖRTLICH im Dokument stehen (Testergebnisse, Schwellen, Gewicht) — setze jedes Feld auf null, dessen Zahl nicht dasteht, und leite nichts her. Ärztliche Einschränkungen gehören wörtlich in das dafür vorgesehene Feld, weil sie bindend sind.",
      inhalt: [...lesestoff.teile, { art: "text", text: lesestoff.auftrag }],
    });

    // Die Antwort ist jetzt JSON. Faellt das Parsen aus, bleibt der Rohtext
    // als Gedaechtnis-Eintrag — ein Dokument ohne extrahierte Zahlen ist immer
    // noch besser als gar keines, und genau so verhielt es sich vorher.
    let summary = response.text.trim();
    let werte: DokumentWerte | undefined;
    try {
      const p = JSON.parse(summary) as { text?: string; werte?: DokumentWerte };
      if (typeof p.text === "string" && p.text.trim()) summary = p.text.trim();
      werte = bereinigeWerte(p.werte);
    } catch {
      // Review-Befund Phase 3: der Rohtext-Rueckfall ist fuer den Fall
      // gebaut, dass das Modell NICHT in JSON antwortet — NICHT fuer ein am
      // Token-Limit abgeschnittenes JSON. Ohne diese Unterscheidung wuerde
      // das abgeschnittene Fragment als ok:true zurueckgehen, der Aufrufer
      // legte es als DAUERHAFTEN Gedaechtnis-Eintrag ab und meldete dem
      // Athleten "gelesen" fuer ein Dokument, dessen Rest fehlt. Dieselbe
      // Bauart wie im frueheren rollenden Tageslauf (bis 12.11.2026).
      if (response.stopReason === "max_tokens") {
        console.error(
          `PDF-Auswertung: Antwort am Token-Limit abgeschnitten (${summary.length} Zeichen) — kein vollstaendiges JSON.`,
        );
        return {
          ok: false,
          error:
            "Das Dokument war zu lang fuer eine vollstaendige Auswertung. Schick mir nur die relevanten Seiten, dann lese ich sie ganz.",
        };
      }
      console.warn("PDF-Auswertung: Antwort war kein JSON — nutze den Rohtext.");
    }
    if (summary) return { ok: true, summary, werte };
    console.error("PDF-Auswertung: Modell lieferte leeren Text.");
    return { ok: false, error: "Aus der Datei kam kein lesbarer Text zurück — vielleicht ist es ein reiner Bild-Scan?" };
  } catch (err) {
    return { ok: false, error: lesbarerFehler(err) };
  }
}
