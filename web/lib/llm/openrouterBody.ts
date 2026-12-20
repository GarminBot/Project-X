// Die Optionen, die JEDER OpenRouter-Aufruf braucht — an einer Stelle.
//
// ── WARUM ──────────────────────────────────────────────────────────────────
//
// Sie standen zweimal fast wortgleich da: in aufruf.ts (Text rein / Text raus)
// und in strukturiert.ts (Schema-Antworten). Beide Kopien tragen Optionen,
// deren Fehlen NICHT auffaellt — es gibt keinen Fehler, nur ein anderes
// Ergebnis:
//
//   reasoning     fehlt → das Modell denkt von sich aus und verbraucht bei
//                 knappem max_tokens die ganze Ausgabe dafuer. Gemessen 2 von
//                 4 Laeufen mit finish_reason "length" und NULL Zeichen Text.
//   usage         fehlt → usage.cost bleibt leer, kosten() faellt auf die
//                 eigene Preistabelle zurueck. /admin und der Budget-Waechter
//                 rechnen dann mit einer Schaetzung statt dem abgerechneten
//                 Betrag.
//   data_collection fehlt → der Athletenkontext duerfte zum Training
//                 verwendet werden.
//   strict        fehlt → das Schema ist ein Vorschlag, kein Zwang, und ein
//                 fehlendes Pflichtfeld faellt erst beim Schreiben in die
//                 Datenbank auf.
//
// Genau diese Sorte Doppelung hat in diesem Projekt schon mehrfach zu Drift
// gefuehrt (zuletzt zwei Antwort-Schemata, die sich in `required`
// unterschieden). Was hier steht, gilt damit fuer beide Wege.

import { anbieterListeFuer, brauchtReasoning, festeReihenfolge } from "./modelle";

/**
 * @param schema     JSON-Schema der Antwort, falls eine erzwungen wird.
 * @param schemaName Name im response_format — nur fuer die Fehlermeldung des
 *                   Anbieters, nicht fachlich relevant.
 * @param reasoningEffort Denk-Aufwand fuer Modelle mit Reasoning-PFLICHT
 *                   (siehe unten). Bei Modellen mit abschaltbarem Reasoning
 *                   wird er ignoriert — dort bleibt das Denken aus.
 */
/**
 * Der `provider`-Block — fuer ALLE drei OpenRouter-Wege an einer Stelle.
 *
 * Er stand dreimal fast wortgleich da (aufruf.ts, strukturiert.ts und
 * chatAufruf.ts, letzterer inline). Genau die Doppelung, vor der der Kopf
 * dieser Datei warnt — und mit dem Anbieter-Pinning waere sie gefaehrlich
 * geworden: eine vergessene Kopie hiesse, dass Art.-9-Daten doch an einen
 * beliebigen Anbieter gehen, ohne dass irgendwo ein Fehler auftritt.
 *
 * @param nurEinAnbieter Kein Ausweichen. Gesetzt fuer Athleten, die
 *   Zyklusdaten teilen (besondere Kategorie nach Art. 9 DSGVO): der Empfaenger
 *   muss im Voraus bestimmbar sein, sonst laesst sich weder ein
 *   Verarbeitungsverzeichnis fuehren noch eine Transfer-Folgenabschaetzung
 *   machen. PREIS: gemessen 3/5 statt 5/5 erfolgreiche Aufrufe, wenn der erste
 *   Anbieter gerade drosselt — deshalb NUR fuer die betroffenen Athleten,
 *   nicht als Vorgabe fuer alle.
 */
export function anbieterBlock(model: string, nurEinAnbieter = false): Record<string, unknown> {
  const liste = anbieterListeFuer(model);
  return {
    // Beim Pinning bleibt genau der ERSTE Eintrag uebrig. Das ist derselbe,
    // den allow_fallbacks:false ohnehin angesteuert haette — nur steht er
    // jetzt sichtbar in der Anfrage, statt sich aus einer Reihenfolge zu
    // ergeben, die niemand liest.
    only: nurEinAnbieter ? liste.slice(0, 1) : liste,
    // Reihenfolge statt Preis-Verteilung, wo das Register es verlangt
    // (`reihenfolge` in modelle.ts, heute nur V4.1 Flash: Fireworks, dann
    // Together). Beim Pinning ueberfluessig — da bleibt ohnehin einer.
    ...(!nurEinAnbieter && festeReihenfolge(model) ? { order: liste } : {}),
    // allow_fallbacks: TRUE im Normalfall, und das ist Absicht.
    //
    // Die urspruengliche Sorge ("kein stiller Wechsel auf einen teureren
    // Anbieter") erledigt bereits `only`: in der Liste stehen nur Anbieter,
    // die wir ausdruecklich wollen, und sie kosten dasselbe (Flash
    // 0.08-0.09, Pro alle 1.32). Mit false blieb es beim ERSTEN Eintrag —
    // gemessen 3/5 statt 5/5, weil Fireworks rate-limitiert war und
    // Together/Cloudflare gar nicht erst probiert wurden.
    allow_fallbacks: !nurEinAnbieter,
    data_collection: "deny",
    // KEIN provider.sort — siehe den Kommentar in modelle.ts: die
    // Sortierung konzentriert alle Aufrufe auf EINEN Anbieter und nimmt
    // dem zweiten Plan-Versuch (lib/phasePlan.ts) die Anbieter-Streuung.
  };
}

/**
 * Domains, auf die eine Websuche zu Gesundheitsthemen begrenzt wird.
 *
 * NICHT kosmetisch. Live gemessen am 31.08.2026 mit derselben Frage ("wie viel
 * Tiefschlaf ist normal?"): ohne Filter kamen barmer.de, focus.de, dak.de und
 * brain-effect.com — Letzteres ein Nahrungsergaenzungs-SHOP. Mit Filter kamen
 * pmc.ncbi.nlm.nih.gov, pubmed.ncbi.nlm.nih.gov und ncbi.nlm.nih.gov.
 *
 * Ein Coach, der ueber Supplemente spricht, darf einen Verkaeufer nicht als
 * Beleg zitieren. Der Regelweg fuer Gesundheitsfragen ist ohnehin Europe PMC
 * (lib/recherche.ts) — diese Liste ist der Riegel fuer den Fall, dass jemand
 * die Websuche fuer ein Gesundheitsthema anstoesst.
 */
export const FACHDOMAINS = [
  "pubmed.ncbi.nlm.nih.gov",
  "pmc.ncbi.nlm.nih.gov",
  "ncbi.nlm.nih.gov",
  "europepmc.org",
  "cochranelibrary.com",
  "who.int",
  "efsa.europa.eu",
  "acsm.org",
  "olympics.com",
  "worldathletics.org",
];

export function openrouterGrundgeruest(
  model: string,
  opt: {
    schema?: unknown;
    schemaName?: string;
    reasoningEffort?: "low" | "medium" | "high";
    /**
     * Denken AUCH bei einem Modell, das es abschalten kann ("aus") — mit
     * `reasoningEffort` als Stufe. Ohne dieses Feld bleibt die Abschaltung
     * unten, wie sie ist.
     *
     * Eingefuehrt am 20.12.2026 fuer die Planung auf 1214: das Routing sagte
     * "high", hier ging trotzdem `enabled: false` hinaus, und 1214 plante
     * ohne Denken (2'184 Ausgabe-Tokens in 7 s statt ~25'000 in ~80 s) —
     * gemessen und bewertet war nur die denkende Fassung. BEWUSST ein eigenes
     * Feld statt "reasoningEffort gesetzt heisst denken": mehrere Aufrufer
     * reichen routing.reasoning schon heute an DeepSeek durch und verlassen
     * sich darauf, dass es dort wirkungslos bleibt.
     */
    denkenAn?: boolean;
    nurEinAnbieter?: boolean;
    /**
     * Websuche fuer DIESEN Aufruf zuschalten.
     *
     * BEWUSST PRO AUFRUF und nicht global ueber den Modell-Slug (`:online`):
     * das Plugin sucht sonst bei JEDER Anfrage, also auch bei "wie war mein
     * Lauf" — gemessen 0.005-0.007 $ pro Suche, das waere bei ~21 Chat-
     * Nachrichten am Tag ein Vielfaches der heutigen Gesamtkosten fuer
     * Ergebnisse, die niemand braucht. Recherche muss eine Entscheidung sein.
     *
     * `nurFachdomains` begrenzt auf FACHDOMAINS (siehe oben).
     */
    webSuche?: { treffer?: number; nurFachdomains?: boolean };
    /** PDF-Auswertung (liest auch reine Bild-Scans). */
    dokument?: boolean;
  } = {},
): Record<string, unknown> {
  // EINE Liste fuer beide Plugins. Sie standen kurzzeitig an zwei Stellen —
  // `plugins` in strukturiert.ts fuer den PDF-Parser und hier fuer die
  // Websuche —, und zwei Spreads mit demselben Schluessel heben sich
  // gegenseitig auf: ein PDF MIT Websuche haette lautlos eines von beidem
  // verloren. Kein Fehler, nur ein anderes Ergebnis — genau die Sorte
  // Doppelung, vor der der Kopf dieser Datei warnt.
  const plugins: Record<string, unknown>[] = [];
  if (opt.dokument) plugins.push({ id: "file-parser", pdf: { engine: "mistral-ocr" } });
  if (opt.webSuche) {
    plugins.push({
      id: "web",
      max_results: opt.webSuche.treffer ?? 4,
      ...(opt.webSuche.nurFachdomains ? { include_domains: FACHDOMAINS } : {}),
    });
  }

  return {
    provider: anbieterBlock(model, opt.nurEinAnbieter),
    ...(plugins.length > 0 ? { plugins } : {}),
    // ⚠️ DIE WICHTIGSTE ZEILE HIER — UND SIE HAENGT SEIT DEM 27.08. AM MODELL.
    //
    // Fuer die DeepSeek-Modelle ("aus"): ohne die Abschaltung denkt Flash von
    // sich aus und verbraucht bei knappem max_tokens die GESAMTE Ausgabe fuers
    // Denken: gemessen 2 von 4 Laeufen mit `finish_reason: "length"` und null
    // Zeichen Text. Mit ausdruecklich abgeschaltetem Reasoning: 0 von 8
    // Fehlschlaegen. Dieselbe Fehlerklasse wie in Session 37 — dort hat sie
    // tagelang Morgennachrichten verschluckt.
    //
    // Fuer GLM-5.3-Flash ("pflicht") ist GENAU DIESE ZEILE ein 400: "Reasoning
    // is mandatory for this endpoint and cannot be disabled" (live gemessen,
    // 27.08.2026). Dort geht stattdessen `{effort}` raus — Vorgabe "low", vom
    // Aufrufer anhebbar (der Plan faehrt "medium"). Die Denk-Tokens zaehlen
    // gegen max_tokens; wer ein Pflicht-Reasoning-Modell einsetzt, gibt dem
    // Aufruf Luft (siehe das reasoning-Feld in lib/llm/modelle.ts).
    reasoning: brauchtReasoning(model) || opt.denkenAn ? { effort: opt.reasoningEffort ?? "low" } : { enabled: false },
    // Liefert usage.cost mit — den tatsaechlich abgerechneten Betrag, den
    // lib/pricing.ts unserer eigenen Tabelle vorzieht. Ohne das waeren die
    // Zahlen auf /admin und die Grundlage des Budget-Waechters eine
    // Schaetzung; bei allow_fallbacks auf einen Anbieter mit anderem Preis
    // auch der Hoehe nach falsch.
    usage: { include: true },
    // strict: true — sonst ist das Schema ein Vorschlag, kein Zwang.
    //
    // ACHTUNG bei neuen Schemata: unter strict muss JEDE Eigenschaft in
    // `required` stehen (OpenAIs Regel bei additionalProperties: false). Ein
    // wirklich optionales Feld gibt es dort nicht — nullable und in required
    // ist der Weg, siehe WATCH_SPORT_SCHEMA_NULLABLE.
    ...(opt.schema
      ? {
          response_format: {
            type: "json_schema",
            json_schema: { name: opt.schemaName ?? "antwort", strict: true, schema: opt.schema },
          },
        }
      : {}),
  };
}
