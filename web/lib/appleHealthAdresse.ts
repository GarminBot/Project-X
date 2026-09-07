// Die Adressen des Apple-Health-Ingests — an EINER Stelle.
//
// ── WARUM ES DAS BRAUCHT ───────────────────────────────────────────────────
//
// Bis hierher zeigte genau ein Knopf die Ingest-Adresse: "Verbinden" bzw.
// "Neu einrichten" (lib/actions.ts connectAppleHealthAction). Der erzeugt
// dabei ein NEUES Token und macht das alte ungueltig — der bestehende
// Kurzbefehl des Athleten ist danach tot. Wer nur nachsehen wollte, welche
// Adresse eine haengende Automation eigentlich rufen muesste, konnte das
// nicht, ohne sie zu zerschiessen.
//
// Deshalb hier: die Adresse OHNE Token, fuer eine schreibgeschuetzte Ansicht.
// Das Token selbst ist nach der Erzeugung nirgends mehr lesbar — gespeichert
// ist nur sein SHA-256 (connections.externalId), wie bei einem API-Key. Die
// Ansicht kann also die Adresse und die Platzhalter zeigen, das Token nur als
// Platzhalter benennen. Genau das reicht, um eine Automation zu pruefen:
// stimmt die Adresse, stimmen die Felder, und haengt das Token noch dran.
//
// Beide Wege (der erzeugende und der lesende) bauen die Adresse aus derselben
// Funktion — tests/appleHealthAdresse.test.mjs haelt sie zusammen.

export const INGEST_PFAD = "/api/connections/apple-health/ingest";

/**
 * Die Platzhalter des Kurzbefehl-Wegs — der Athlet setzt in der Kurzbefehle-
 * App die Health-Variablen an ihre Stelle. KALORIEN/KOHLENHYDRATE/PROTEIN/FETT
 * sind der Cronometer-Weg; wer keine Ernaehrungs-App nutzt, loescht sie.
 */
export const PLATZHALTER =
  "sleepHours=SCHLAF&restingHr=RUHEPULS&hrv=HRV&weightKg=GEWICHT&steps=SCHRITTE&vo2max=VO2MAX&calories=KALORIEN&carbs=KOHLENHYDRATE&protein=PROTEIN&fat=FETT";

/** Der Name, unter dem das Token in der schreibgeschuetzten Ansicht steht. */
export const TOKEN_PLATZHALTER = "DEIN-TOKEN";

export function appleHealthIngestUrl(base: string): string {
  return `${base}${INGEST_PFAD}`;
}

/** Die fertige Kurzbefehl-Adresse: Ingest + Token + Platzhalter. */
export function appleHealthKurzbefehlAdresse(base: string, token: string): string {
  return `${appleHealthIngestUrl(base)}?token=${token}&${PLATZHALTER}`;
}

/**
 * Was die schreibgeschuetzte Ansicht zeigt: dieselben Adressen, nur mit dem
 * Platzhalter an der Stelle des Tokens. Ruft nichts auf, rotiert nichts.
 */
export function appleHealthAdresseOhneToken(base: string): { ingestUrl: string; vorlage: string } {
  return {
    ingestUrl: appleHealthIngestUrl(base),
    vorlage: appleHealthKurzbefehlAdresse(base, TOKEN_PLATZHALTER),
  };
}
