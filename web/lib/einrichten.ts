// Die Einrichtung eines neuen Athleten — das Schritt-Modell.
//
// ── WARUM EIN ABLAUF IN CODE UND KEIN GESPRAECH ────────────────────────────
//
// Das Kennenlernen lief vom 01.08. bis zum 05.09.2026 im Chat: ein
// Fragenkatalog von rund 1'400 Woertern im System-Prompt, das Modell sollte
// elf Fragen der Reihe nach stellen, jede Antwort per Werkzeug speichern und
// am Ende ein Flag setzen. An allen vier Produktionskonten ist genau das
// gescheitert (AUFTRAG-ONBOARDING.md, Abschnitt 1): Spaltenvorgaben wurden
// als Fakten praesentiert ("du bist in Zuerich, Laufsport, Einsteiger"),
// Antworten gingen verloren, das Level wurde geraten statt gerechnet, und
// proaktive Nachrichten platzten mitten in die Fragen.
//
// Ein Fragebogen mit Reihenfolge, Pflichtfeldern und Abschluss ist eine
// Zustandsmaschine. Die gehoert in Code: sie kann keinen Schritt vergessen,
// keine Vorgabe fuer eine Angabe halten, kostet null Tokens, ist ohne Modell
// pruefbar und wiederaufnehmbar.
//
// ── WAS HIER STEHT ──────────────────────────────────────────────────────────
//
// Nur das Modell der Schritte: welche es gibt, in welcher Reihenfolge, und
// wie aus dem gespeicherten Stand (athlete_profiles.setup_schritt) der
// naechste folgt. Bewusst OHNE Importe, damit die Seite, die Server-Aktionen
// und die Tests dasselbe lesen, ohne die Datenbank zu beruehren.

export const SCHRITTE = [
  {
    id: "geraete",
    titel: "Deine Geräte",
    satz: "Verbinde deine Uhr oder App — dann kennt dein Coach Schlaf, Puls und jede Einheit von selbst. Ohne geht es genauso, du musst ihm dann mehr erzählen.",
  },
  {
    id: "koerper",
    titel: "Über dich",
    satz: "Alter, Grösse, Gewicht und Geschlecht braucht dein Coach für den gerechneten Kalorienbedarf. Alles freiwillig.",
  },
  {
    id: "sport",
    titel: "Deine Sportarten",
    satz: "Eine Hauptsportart, dazu alles, was du daneben regelmässig machst.",
  },
  {
    id: "erfahrung",
    titel: "Deine Erfahrung",
    satz: "Drei Angaben, aus denen dein Level gerechnet wird — kein Bauchgefühl, keine Vorgabe.",
  },
  {
    id: "ziel",
    titel: "Dein Ziel",
    satz: "Worauf arbeitest du hin? Ein Wettkampf mit Datum steuert den ganzen Aufbau.",
  },
  {
    id: "zeit",
    titel: "Zeit und feste Termine",
    satz: "Wie viele Stunden pro Woche, und welche Tage stehen schon fest?",
  },
  {
    id: "coach",
    titel: "Dein Coach",
    satz: "Wie soll dein Coach mit dir reden? Der Charakter ändert den Ton, nie die Trainingsentscheidung.",
  },
  {
    id: "gesundheit",
    titel: "Gesundheit und Sonstiges",
    satz: "Verletzungen, Einschränkungen, Vorlieben, Ausrüstung, dein Alltag — alles, was dein Coach wissen sollte.",
  },
  {
    id: "plan",
    titel: "Bestehender Plan",
    satz: "Trainierst du schon nach einem Plan? Dann führt dein Coach ihn weiter, statt von vorn zu beginnen.",
  },
  {
    id: "abschluss",
    titel: "Das habe ich verstanden",
    satz: "Prüfe, was dein Coach über dich weiss — dann geht es los.",
  },
] as const;

export type SchrittId = (typeof SCHRITTE)[number]["id"];

export const ERSTER_SCHRITT: SchrittId = SCHRITTE[0].id;
export const LETZTER_SCHRITT: SchrittId = SCHRITTE[SCHRITTE.length - 1].id;

export function istSchrittId(v: unknown): v is SchrittId {
  return typeof v === "string" && SCHRITTE.some((s) => s.id === v);
}

export function schrittIndex(id: SchrittId): number {
  return SCHRITTE.findIndex((s) => s.id === id);
}

export function schrittInfo(id: SchrittId) {
  return SCHRITTE[schrittIndex(id)];
}

/**
 * Der Schritt, der nach dem zuletzt ABGESCHLOSSENEN kommt.
 *
 * null oder ein unbekannter Wert (Altbestand, Tippfehler) heisst: von vorn.
 * Nach dem letzten Schritt bleibt es der letzte — er hat keinen Nachfolger,
 * sein Abschluss setzt das Flag (lib/einrichtenActions.ts).
 */
export function naechsterSchritt(letzterAbgeschlossen: string | null | undefined): SchrittId {
  if (!istSchrittId(letzterAbgeschlossen)) return ERSTER_SCHRITT;
  const i = schrittIndex(letzterAbgeschlossen);
  return SCHRITTE[Math.min(i + 1, SCHRITTE.length - 1)].id;
}

export function vorherigerSchritt(id: SchrittId): SchrittId | null {
  const i = schrittIndex(id);
  return i > 0 ? SCHRITTE[i - 1].id : null;
}

/**
 * Welcher Schritt angezeigt wird, wenn der Athlet ?schritt=… mitgibt.
 *
 * Zurueck zu einem bereits erledigten Schritt ist erlaubt (Angabe
 * korrigieren). Nach vorn springen ueber den naechsten offenen hinaus nicht —
 * sonst liesse sich per Adresse der Abschluss erreichen, ohne dass Sportart
 * oder Ziel je gefragt wurden. Genau die Luecke, die das Chat-Onboarding
 * hatte (introCompleted nach Frage 3 von 11).
 */
export function aktuellerSchritt(gespeichert: string | null | undefined, gewuenscht: string | null | undefined): SchrittId {
  const naechster = naechsterSchritt(gespeichert);
  if (istSchrittId(gewuenscht) && schrittIndex(gewuenscht) <= schrittIndex(naechster)) return gewuenscht;
  return naechster;
}

/**
 * Was beim Weiterklicken gespeichert wird: nur Fortschritt, nie Rueckschritt.
 * Wer von Schritt 7 zu Schritt 3 zurueckgeht und dort "Weiter" drueckt,
 * verliert nicht die Schritte 4 bis 7.
 */
export function neuerStand(gespeichert: string | null | undefined, erledigt: SchrittId): SchrittId {
  if (istSchrittId(gespeichert) && schrittIndex(gespeichert) >= schrittIndex(erledigt)) return gespeichert;
  return erledigt;
}
