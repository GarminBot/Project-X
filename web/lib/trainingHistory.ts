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

// Das Modell kommt aus der Registry statt als Literal — hier bewusst weiterhin
// das starke: die Auswertung laeuft EINMAL pro Dokument, und was hier verloren
// geht, merkt niemand (es fehlt einfach der Rest). Eine eigene Aufgabe im
// Routing bekommt dieser Pfad in Phase 3, wenn die task_type-Liste steht.
import { SONNET } from "./llm/modelle";
import { strukturierterAufruf } from "./llm/strukturiert";

export type PdfExtractionResult = { ok: true; summary: string } | { ok: false; error: string };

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
  if (/401|authentication_error|invalid x-api-key|api key/i.test(roh)) {
    return "Bei mir klemmt gerade der Zugang zum Modell — das liegt an mir, nicht an deiner Datei. Schick sie gleich nochmal.";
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

export async function extractTrainingHistoryFromPdf(
  base64Pdf: string,
  /** Nur fuer die Kostenzeile. Ohne ihn laeuft der Aufruf wie bisher, nur ohne Protokoll. */
  userId?: string,
): Promise<PdfExtractionResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("PDF-Auswertung: ANTHROPIC_API_KEY fehlt.");
    return { ok: false, error: "Bei mir fehlt gerade der Zugang zum Modell — das liegt an mir, nicht an deiner Datei." };
  }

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
      model: SONNET,
      // 16000 statt 8192: der Prompt fordert ausdruecklich Vollstaendigkeit
      // statt Zusammenfassung (auf Nutzerwunsch, kein Zeichenlimit), und auf
      // Sonnet 5 zaehlen die Denk-Tokens gegen dasselbe Budget. Ein
      // abgeschnittenes Dokument faellt niemandem auf — es fehlt einfach der
      // Rest. Sonnet erlaubt bis 128k; abgerechnet wird nur das Erzeugte.
      maxTokens: 16000,
      system:
        "Du liest ein Dokument mit Trainingsinformationen eines Athleten (z.B. ein bisheriger Trainingsplan, Coach-Anweisungen, Trainingstagebuch, eine Übergabe von einem früheren Coach). Gib die für einen Trainingscoach relevanten Inhalte so VOLLSTÄNDIG und KONKRET wie möglich auf Deutsch wieder — Trainingsstruktur/-methodik, wiederkehrende feste Termine (z.B. Vereinstraining an bestimmten Wochentagen), Umfänge/Intensitäten je Phase, Verfügbarkeit, explizit genannte Vorlieben oder Einschränkungen, Ziele, Zeitrahmen. Kürze NICHT künstlich zusammen, um Platz zu sparen — Vollständigkeit hat Vorrang vor Kürze, dieser Text ist das dauerhafte Gedächtnis des Coaches über den Athleten. Gliedere strukturiert (Abschnitte/Stichpunkte). Nenne nur, was tatsächlich im Dokument steht — erfinde nichts und interpretiere nicht über den Text hinaus.",
      inhalt: [
        { art: "dokument", mediaType: "application/pdf", base64: base64Pdf },
        { art: "text", text: "Gib den Inhalt dieses Dokuments vollständig und strukturiert für den Trainingscoach wieder." },
      ],
    });

    const summary = response.text.trim();
    if (summary) return { ok: true, summary };
    console.error("PDF-Auswertung: Modell lieferte leeren Text.");
    return { ok: false, error: "Aus der Datei kam kein lesbarer Text zurueck — vielleicht ist es ein reiner Bild-Scan?" };
  } catch (err) {
    return { ok: false, error: lesbarerFehler(err) };
  }
}
