// Wann gilt die Kennenlernphase als abgeschlossen?
//
// ── WARUM DAS EINE EIGENE, REINE FUNKTION IST ─────────────────────────────
// Die Pruefung lag in executeSettingsTool, das die Datenbank braucht — also
// ohne laufenden Server nicht testbar. Genau deshalb blieb drei Sitzungen
// unbemerkt, dass ZWEI ihrer vier Pflichtpruefungen tot waren: `sport` und
// `level` sind `notNull().default(...)` mit "laufsport" bzw. "einsteiger", und
// `getAthleteProfile` legt ein fehlendes Profil mit genau diesen Werten an.
// `!nach.sport` konnte nie wahr werden. Dasselbe galt fuer die
// Wohnort-Erinnerung (`city` defaultet auf "Zürich").
//
// Als reine Funktion faengt ein Test jeden Rueckfall — so wie levelRule.ts,
// gating.ts und overload.ts es im Projekt schon vormachen.

/** Der Standardwert der Spalte `city` — er bedeutet "nie gefragt", nicht "wohnt dort". */
export const CITY_DEFAULT = "Zürich";

export type AbschlussEingabe = {
  /** Profilstand INKLUSIVE dieses Aufrufs (patch gewinnt ueber die Datenbank). */
  nach: {
    goal?: unknown;
    weeklyGoalHours?: unknown;
    city?: unknown;
    trainingAgeYears?: unknown;
    constraints?: unknown;
    methodologyPreference?: unknown;
    /** Steht er noch auf dem Standard, wurde nie danach gefragt. */
    coachStyle?: unknown;
  };
  /** Nur was DIESER Aufruf gesetzt hat. */
  patch: { sport?: unknown; level?: unknown; city?: unknown };
  /** Werte, die dieser Aufruf verworfen hat. */
  abgelehnt: string[];
};

export type AbschlussUrteil = {
  /** Blockiert den Abschluss. Leer = fertig. */
  fehlt: string[];
  /** Blockiert NICHT, aber der Coach soll danach fragen. */
  offen: string[];
};

export function pruefeAbschluss({ nach, patch, abgelehnt }: AbschlussEingabe): AbschlussUrteil {
  const fehlt: string[] = [];

  // ── SPORTART UND LEVEL AUS DEM AUFRUF, NICHT AUS DER DATENBANK ───────────
  //
  // Fuer diese beiden gibt es kein "wurde beantwortet"-Signal in der
  // Datenbank — die Spalte hat immer einen Wert. Deshalb zaehlt, was DIESER
  // Aufruf gesetzt hat: beim Abschluss muss das Modell sie mitschicken. Das
  // kostet es nichts (beide stehen in dem Moment im Kontext, der Prompt laesst
  // sie unmittelbar davor bestaetigen) und macht aus zwei toten Ausdruecken
  // zwei lebende.
  if (patch.sport == null) fehlt.push("Hauptsportart — schick sie beim Abschluss mit");
  if (patch.level == null) fehlt.push("Level — schick es beim Abschluss mit");
  if (typeof nach.goal !== "string" || !nach.goal.trim()) fehlt.push("Ziel");
  // NULL = nie gefragt. 0 = ausdruecklich offen gelassen ("du bestimmst").
  if (nach.weeklyGoalHours == null) fehlt.push("Wochenstunden (0 = du bestimmst)");
  // Ein Aufruf mit einem verworfenen Wert darf nicht trotzdem abschliessen.
  if (abgelehnt.length > 0) fehlt.push("die oben abgelehnten Werte");

  if (fehlt.length > 0) return { fehlt, offen: [] };

  // Die vier Pflichtfelder sind, was der Plan zwingend braucht. Die uebrigen
  // Fragen haben kein eigenes Pflichtfeld und werden deshalb erinnert statt
  // blockiert: wer wirklich nichts dazu zu sagen hat, soll nicht am Abschluss
  // gehindert werden.
  const offen: string[] = [];
  if (nach.city === CITY_DEFAULT && patch.city == null) {
    offen.push(`Wohnort (steht auf dem Standardwert ${CITY_DEFAULT} — falls er wirklich dort wohnt, einmal bestätigen)`);
  }
  if (nach.trainingAgeYears == null) offen.push("Trainingsalter");
  if (!nach.constraints) offen.push("feste Termine");
  if (!nach.methodologyPreference) offen.push("Anweisungen an dich");
  // DAS NETZ FUER DIE CHARAKTERFRAGE. Sie steht im Katalog vor dem Abschluss,
  // aber der Katalog faellt mit introCompleted=true aus dem Prompt — wird sie
  // uebersprungen, gibt es danach keinen Anlass mehr, sie zu stellen. In
  // Produktion ist genau das passiert: das Flag stand nach Frage 3 von 11.
  //
  // Bewusst in `offen` und nicht in `fehlt`: der Ton ist nicht planungs-
  // kritisch, und wer nicht antworten will, soll nicht am Abschluss haengen.
  // Der Standardwert ist hier kein "nie gefragt"-Beweis — jemand kann
  // "partner" bewusst gewaehlt haben. Ein Hinweis zu viel ist aber billiger
  // als eine Einstellung, von der der Athlet nie erfaehrt.
  if (nach.coachStyle == null || nach.coachStyle === "partner") {
    offen.push("wie du auftreten sollst (coachStyle) — bringt die Antwortlaenge gleich mit");
  }
  return { fehlt: [], offen };
}
