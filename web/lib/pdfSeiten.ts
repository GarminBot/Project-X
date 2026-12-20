/**
 * PDF-Seiten als Bilder — damit das Lese-Modell ein Dokument SIEHT, statt nur
 * den Text zu bekommen, den eine Texterkennung daraus macht.
 *
 * ── WARUM ─────────────────────────────────────────────────────────────────
 * Bis zum 20.12.2026 las ein PDF die Texterkennung von OpenRouter
 * (file-parser, mistral-ocr), und das Sprachmodell bekam nur ihren Text.
 * Gemessen am 20.12. an selbst gebauten PDFs mit bekannter Wahrheit
 * (.local/modell-audit-2026-12-20/pdf-test, zwei Laeufe je Weg, digital und
 * als Scan): Kurven, Balken und Tabellen kamen meist richtig an, aber alles,
 * was NUR in der Farbe steckt, ging verloren — in einem Kalender, der die Art
 * der Einheit ueber die Farbe zeigt, wurden 0 bis 12 von 28 Tagen richtig
 * erkannt (= alles "locker"). Mistral 5 Flash mit den Seiten als Bilder: 28
 * von 28 in jedem Lauf, auch der 20-Wochen-Plan (140 von 140 Tagen), und
 * billiger als die Texterkennung (die kostet je Seite).
 *
 * ── WIE ───────────────────────────────────────────────────────────────────
 * pdf.js (Mozilla) zeichnet jede Seite auf einen Canvas (@napi-rs/canvas).
 * Beide laufen als externe Pakete (next.config.ts, serverExternalPackages),
 * und ihre Laufzeitdateien — Ersatzschriften fuer nicht eingebettete Fonts,
 * die Decoder fuer JBIG2/JPEG-2000-Scans, Zeichentabellen — liest pdf.js
 * per Dateipfad. Next verfolgt solche Lesezugriffe NICHT; ohne den Eintrag
 * in outputFileTracingIncludes fehlten sie im Deploy, und ein PDF mit
 * Helvetica ohne eingebettete Schrift kaeme als Seite ohne Text an.
 *
 * Scheitert hier irgendetwas (kaputtes oder verschluesseltes PDF, zu viele
 * Seiten, fehlende Datei, eine Schrift, die sich nicht zeichnen laesst), gibt die Funktion `ok: false` zurueck, und der
 * Aufrufer liest das PDF wie bisher ueber die Texterkennung
 * (lib/trainingHistory.ts). Ein Dokument geht also nie wegen dieses Wegs
 * verloren, es wird hoechstens ohne Farben gelesen.
 */
import path from "node:path";

/**
 * Hoechstens so viele Seiten gehen als Bilder an das Modell. Mehr liest die
 * Texterkennung. Gemessen 20.12.2026: 20 Seiten in EINEM Aufruf an Mistral 5
 * Flash 47 s (44'862 Eingabe-Tokens); 30 Seiten bleiben damit unter der
 * Frist eines OpenRouter-Aufrufs (OPENROUTER_FRIST_MS, 120 s).
 */
export const PDF_BILD_MAX_SEITEN = 30;

/**
 * Laengere Seitenkante in Pixeln: A4 mit 150 dpi (1240 × 1754). So gross
 * waren die Seiten im Test, an dem der Entscheid haengt — kleine Schrift in
 * Tabellen und Achsen blieb lesbar.
 */
export const PDF_BILD_LANGE_KANTE_PX = 1754;

/** Ueber dieser Groesse wird eine Seite JPEG statt PNG (Fotos, Scans). */
const PNG_HOECHSTENS_BYTES = 1_500_000;

/**
 * Schriften, deren Daten pdf.js nicht hat (`missingFile`): nicht im PDF
 * eingebettet und keine der Standardschriften, fuer die pdf.js Ersatz
 * mitbringt — oder die Ersatzschriften selbst fehlen im Deploy.
 */
export function fehlendeSchriften(objekte: Iterable<[string, unknown]>): string[] {
  const namen = new Set<string>();
  for (const [id, obj] of objekte) {
    if (obj && typeof obj === "object" && (obj as { missingFile?: unknown }).missingFile === true) {
      namen.add((obj as { fallbackName?: string }).fallbackName ? `${id} (${(obj as { fallbackName?: string }).fallbackName})` : id);
    }
  }
  return [...namen];
}

export type Seitenbild = { mediaType: "image/png" | "image/jpeg"; base64: string };

export type SeitenbildErgebnis =
  | { ok: true; seiten: Seitenbild[]; seitenzahl: number }
  | { ok: false; grund: string; seitenzahl?: number };

/**
 * Ordner der pdf.js-Laufzeitdateien. pdf.js verlangt einen VORWAERTS-
 * Schraegstrich am Ende ("must include trailing slash", auch unter Windows)
 * und haengt den Dateinamen an; fs liest den Pfad auf beiden Systemen.
 */
function pdfjsOrdner(unterordner: string): string {
  return path.join(process.cwd(), "node_modules", "pdfjs-dist", unterordner).replace(/\\/g, "/") + "/";
}

export async function pdfAlsSeitenbilder(
  base64Pdf: string,
  opt: { maxSeiten?: number; langeKantePx?: number } = {},
): Promise<SeitenbildErgebnis> {
  const maxSeiten = opt.maxSeiten ?? PDF_BILD_MAX_SEITEN;
  const langeKante = opt.langeKantePx ?? PDF_BILD_LANGE_KANTE_PX;
  let aufgabe: { destroy: () => Promise<void> } | undefined;
  try {
    // Erst hier geladen: lib/trainingHistory.ts haengt an vielen Routen, und
    // pdf.js ist gross. Der Worker laeuft im selben Prozess ("fake worker"):
    // sein Import setzt globalThis.pdfjsWorker, und pdf.js nimmt ihn von dort
    // statt ihn selbst per Pfad nachzuladen.
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    // @ts-expect-error -- pdf.js liefert fuer den Worker keine Typen; der Import setzt nur globalThis.pdfjsWorker.
    await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    const { createCanvas } = await import("@napi-rs/canvas");

    const ladend = pdfjs.getDocument({
      data: new Uint8Array(Buffer.from(base64Pdf, "base64")),
      standardFontDataUrl: pdfjsOrdner("standard_fonts"),
      wasmUrl: pdfjsOrdner("wasm"),
      cMapUrl: pdfjsOrdner("cmaps"),
      cMapPacked: true,
      iccUrl: pdfjsOrdner("iccs"),
      // Keine Systemschriften: auf Vercel gibt es keine, lokal saehe das Bild
      // sonst anders aus als live. (Eval kennt pdf.js 6 nicht mehr — die
      // Option isEvalSupported der alten Fassungen gibt es nicht.)
      useSystemFonts: false,
      verbosity: 0,
    });
    aufgabe = ladend;
    const doc = await ladend.promise;

    const seitenzahl = doc.numPages;
    if (seitenzahl < 1) return { ok: false, grund: "keine Seiten", seitenzahl };
    if (seitenzahl > maxSeiten) return { ok: false, grund: `${seitenzahl} Seiten, als Bilder hoechstens ${maxSeiten}`, seitenzahl };

    const seiten: Seitenbild[] = [];
    for (let nr = 1; nr <= seitenzahl; nr++) {
      const seite = await doc.getPage(nr);
      const roh = seite.getViewport({ scale: 1 });
      const scale = langeKante / Math.max(roh.width, roh.height);
      const viewport = seite.getViewport({ scale });
      const canvas = createCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
      const ctx = canvas.getContext("2d");
      // Weiss statt durchsichtig: ein PDF ohne eigenen Hintergrund kaeme
      // sonst als schwarze Flaeche mit schwarzer Schrift beim Modell an.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // @napi-rs/canvas ist kein DOM-Canvas, kann aber alles, was pdf.js davon
      // braucht (pdf.js nimmt in Node selbst dieses Paket fuer Zwischenflaechen).
      await seite.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport }).promise;
      // Eine Schrift, die weder im PDF steckt noch aus den Ersatzschriften
      // von pdf.js kommt, zeichnet der Canvas mit einer Systemschrift. Auf
      // Vercel gibt es keine: der Text fehlte im Bild, ohne jede Meldung —
      // und lokal unter Windows faellt es nicht auf (die Systemschriften
      // springen ein; gemessen 20.12.2026). Dann lieber die Texterkennung.
      const fehlend = fehlendeSchriften(seite.commonObjs as unknown as Iterable<[string, unknown]>);
      if (fehlend.length) return { ok: false, grund: `Schrift weder im PDF noch ersetzbar: ${fehlend.join(", ")}`, seitenzahl };
      seite.cleanup();
      let bytes = await canvas.encode("png");
      let mediaType: Seitenbild["mediaType"] = "image/png";
      if (bytes.length > PNG_HOECHSTENS_BYTES) {
        bytes = await canvas.encode("jpeg", 85);
        mediaType = "image/jpeg";
      }
      seiten.push({ mediaType, base64: Buffer.from(bytes).toString("base64") });
    }
    return { ok: true, seiten, seitenzahl };
  } catch (err) {
    return { ok: false, grund: err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : String(err).slice(0, 200) };
  } finally {
    await aufgabe?.destroy().catch(() => undefined);
  }
}
