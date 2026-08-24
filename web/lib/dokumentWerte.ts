/**
 * Was aus einem hochgeladenen Dokument an konkreten Zahlen herausfaellt —
 * und was damit passiert.
 *
 * Dokument A, Abschnitt 3: "Strukturierte Extraktion statt grober
 * Zusammenfassung — konkrete Zahlen (Testergebnisse, Zonen, PRs, Diagnosen mit
 * Trainingsrelevanz) muessen extrahiert und mit den bestehenden Athletendaten
 * abgeglichen werden — bei Widerspruch hat die NEUERE, SPEZIFISCHERE Quelle
 * Vorrang, mit einem kurzen Hinweis an den Nutzer, welche Quelle verwendet
 * wurde."
 *
 * ZWEI SORTEN INHALT, ZWEI WEGE — das ist die tragende Entscheidung hier.
 *
 * Schwellenwerte werden NICHT automatisch uebernommen. Sie entscheiden ueber
 * jede Zone, jedes Wattziel auf der Uhr und die gesamte hrTSS-Rechnung der
 * Trainingslast; genau deshalb liegt ihre Aenderung hinter einem Werkzeug mit
 * Bestaetigungspflicht, und der Garmin-Schnappschuss schreibt nur, was noch
 * leer ist. Ein Upload, der still durchschreibt, verschiebt die Trainingslast
 * des Athleten ohne seine Zustimmung — und ohne dass er es merkt. Sie werden
 * deshalb als VORSCHLAG hinterlegt.
 *
 * Aerztliche Einschraenkungen dagegen sind bindend ("uebersteuern jede
 * Wissenschafts-Regel des Frameworks — Sicherheit vor Optimierung"). Sie
 * brauchen keine Bestaetigung, sondern Sichtbarkeit: sie gehen als eigener
 * Gedaechtnis-Eintrag mit eigener Quelle ins System und werden im Kontext
 * unuebersehbar gerendert, in BEIDEN Modi.
 */

import type { DokumentWerte } from "./trainingHistory";

/**
 * Quelle fuer aerztliche Einschraenkungen.
 *
 * Eigene Quelle, damit lib/engines/memory.ts und lib/engines/episodisch.ts sie
 * behandeln koennen wie `coach-memo`: keine Chat-Quote, kein Verfall nach
 * Tagen. Eine bindende medizinische Aussage, die nach zwei Wochen aus dem
 * Kontext faellt, waere schlimmer als gar keine — der Coach haette sie einmal
 * gesehen und plante danach wieder dagegen.
 */
export const QUELLE_ARZT = "arzt";

/** Quelle fuer vorgeschlagene, noch nicht bestaetigte Schwellenwerte. */
export const QUELLE_VORSCHLAG = "testwerte-vorschlag";

const FELD_LABEL: Record<string, { label: string; einheit: string }> = {
  lthrRun: { label: "Schwellenpuls Laufen", einheit: "bpm" },
  lthrRide: { label: "Schwellenpuls Rad", einheit: "bpm" },
  ftpWatts: { label: "FTP", einheit: "W" },
  thresholdPaceMinPerKm: { label: "Schwellenpace", einheit: "min/km" },
  strydCpWatts: { label: "Critical Power (Stryd)", einheit: "W" },
  gewichtKg: { label: "Koerpergewicht", einheit: "kg" },
};

/**
 * Der Vorschlagstext fuer das Gedaechtnis. Leer, wenn nichts Verwertbares dabei
 * war — dann wird auch kein Eintrag angelegt.
 */
export function vorschlagsText(werte: DokumentWerte | undefined, dateiname: string): string {
  if (!werte) return "";
  const zeilen = Object.entries(FELD_LABEL)
    .map(([feld, l]) => {
      const v = (werte as Record<string, unknown>)[feld];
      return typeof v === "number" ? `${l.label} ${v} ${l.einheit}` : null;
    })
    .filter((x): x is string => x != null);
  if (zeilen.length === 0) return "";

  const datum = werte.quelleDatum ? ` (Stand ${werte.quelleDatum})` : "";
  return (
    `Aus "${dateiname}" gelesene Testwerte${datum}: ${zeilen.join(", ")}. ` +
    `NOCH NICHT UEBERNOMMEN — frag den Athleten, ob sie aktuell sind und wie sie zustande kamen (Testprotokoll), ` +
    `und trag sie dann mit update_performance_settings ein. Ist ein bestehender Wert neuer als ${werte.quelleDatum ?? "dieses Dokument"}, gilt der bestehende.`
  );
}

/** Der Eintrag fuer aerztliche Einschraenkungen. Leer, wenn keine da sind. */
export function arztText(werte: DokumentWerte | undefined, dateiname: string): string {
  const a = werte?.aerztlicheEinschraenkungen ?? [];
  if (a.length === 0) return "";
  return `Aerztliche Einschraenkung aus "${dateiname}": ${a.join(" | ")}`;
}

/**
 * Der Kontextblock — leer, wenn der Athlet keine Einschraenkung hat.
 *
 * Bewusst OHNE Kuerzung des Textes: eine gekuerzte medizinische Auflage ist
 * eine geaenderte. Und bewusst mit der Aufforderung, im Zweifel NICHT zu
 * planen: das Dokument sagt "Sicherheit vor Optimierung, ohne Abwaegung".
 */
export function arztBlock(memory: { content: string; source?: string | null }[]): string {
  const eintraege = memory.filter((m) => m.source === QUELLE_ARZT).map((m) => m.content.trim());
  if (eintraege.length === 0) return "";
  return (
    `\n## Ärztliche Einschränkungen (BINDEND)\n` +
    eintraege.map((e) => `- ${e}`).join("\n") +
    `\nDiese Vorgaben übersteuern JEDE Regel des Trainingsframeworks — auch Plan, Taper, Zyklus und jede Empfehlung, die du sonst geben würdest. ` +
    `Sicherheit vor Optimierung, ohne Abwägung. Bist du unsicher, ob eine Einheit dagegen verstösst, plan sie NICHT und frag nach. ` +
    `Sie gelten, bis der Athlet ausdrücklich sagt, dass sie aufgehoben sind.`
  );
}
