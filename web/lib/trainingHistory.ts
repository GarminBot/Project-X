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

export async function extractTrainingHistoryFromPdf(
  base64Pdf: string,
  /** Nur fuer die Kostenzeile. Ohne ihn laeuft der Aufruf wie bisher, nur ohne Protokoll. */
  userId?: string,
): Promise<PdfExtractionResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return { ok: false, error: "Kein ANTHROPIC_API_KEY konfiguriert." };
  }

  try {
    const response = await strukturierterAufruf({
      userId,
      label: "pdf-auswertung",
      // Nebenaufruf: erzeugt einen Gedaechtnis-Eintrag, nicht die Antwort an
      // den Athleten. Bei ausgeschoepftem Call-Budget wird er abgebrochen —
      // der Athlet bekommt dann trotzdem seine Antwort, nur ohne dass das
      // Dokument im selben Zug ausgewertet wurde.
      notwendig: false,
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
    return summary ? { ok: true, summary } : { ok: false, error: "Keine lesbare Antwort erhalten." };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler beim Lesen des PDFs." };
  }
}
