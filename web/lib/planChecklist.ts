// Was VOR der Planung vorliegen muss — gerechnet, nicht erhofft.
//
// ── DER SATZ, DER DIESES MODUL BEGRUENDET ────────────────────────────────────
// Abschnitt 1 der Plan-Anforderungen endet mit: "Ein Plan, der Schritt 1-4
// ueberspringt, ist strukturell nicht vertrauenswuerdig, selbst wenn Schritt 10
// (Wissenschaft) korrekt ausgefuehrt wurde — das ist exakt der aktuell
// beobachtete Fehler."
//
// Genau diese Diagnose ist der Grund fuer die Bauform hier: das Modell wendet
// die Regeln korrekt an, nur auf einer luecken haften Grundlage. Eine Luecke
// faellt ihm aber nicht auf — im Prompt steht dann schlicht nichts, und ein
// fehlender Abschnitt sieht fuer ein Sprachmodell nicht anders aus als ein
// unwichtiger. Es fuellt die Luecke mit einem plausiblen Durchschnittswert und
// merkt nicht, dass es geraten hat.
//
// Deshalb wird das Fehlen hier BENANNT statt uebersprungen. Der Unterschied ist
// der zwischen "keine Schwellenwerte im Kontext" (unsichtbar) und "FEHLT:
// getestete Zonen — leite sie aus der Trainingsrealitaet ab, erfinde keine
// generischen" (eine Anweisung).
//
// ── WAS DAS MODUL NICHT TUT ─────────────────────────────────────────────────
// Es blockiert nicht. Ein Athlet in der ersten Woche hat naturgemaess weder
// Historie noch Testwerte, und ihm die Planung zu verweigern waere die
// schlechteste aller Antworten. Fehlende Schritte aendern, WIE geplant wird
// (vorsichtiger, mit Rueckfrage), nicht OB.

export type SchrittId =
  | "profil"
  | "zonen"
  | "historie"
  | "skelett"
  | "dokumente"
  | "kalender"
  | "wettkaempfe"
  | "zyklus"
  | "zustand";

export type Schritt = {
  id: SchrittId;
  nr: number;
  name: string;
  erfuellt: boolean;
  /**
   * Nur die Schritte 1-4 sind laut Dokument strukturkritisch — bei ihnen
   * entscheidet das Fehlen darueber, ob der Plan ueberhaupt vertrauenswuerdig
   * ist. Die uebrigen sind wichtig, aber nicht in diesem Sinne tragend.
   */
  kritisch: boolean;
  /** Was zu tun ist, wenn der Schritt NICHT erfuellt ist. Leer, wenn erfuellt. */
  anweisung: string;
};

export type ChecklistEingabe = {
  sport?: string | null;
  level?: string | null;
  trainingAgeYears?: number | null;
  birthYear?: number | null;
  heightCm?: number | null;
  /** Aus den Gesundheitsdaten, nicht aus dem Profil — dort steht es nicht. */
  gewichtKg?: number | null;
  hatSchwellenwerte: boolean;
  /** Werte sind da, aber in der Hauptsportart gibt es daraus keine Zahl als Vorgabe (lib/messbar.ts): dann heissen sie hier nicht «getestet». */
  zonenOhneZahl?: boolean;
  hatPowermeter: boolean;
  einheitenLetzte8Wochen: number;
  hatSkelett: boolean;
  dokumenteImGedaechtnis: number;
  kalenderFreigegeben: boolean;
  /**
   * Verbunden, aber nicht freigegeben — ein eigener Fall.
   *
   * Ohne diese Unterscheidung bekaeme ein Athlet, der seinen Kalender laengst
   * hinterlegt hat, die Aufforderung, seine festen Termine aufzuzaehlen. Er
   * braucht aber nur einen Schalter.
   */
  kalenderVerbunden: boolean;
  kuenftigeWettkaempfe: number;
  /** Liegt fuer die letzten drei Tage mindestens ein Erholungswert vor? */
  hatAktuellenZustand: boolean;
};

export function pruefeChecklist(e: ChecklistEingabe): Schritt[] {
  const profilLuecken = [
    !e.sport && "Sportart",
    !e.level && "Level",
    e.trainingAgeYears == null && "Trainingsalter",
    !e.birthYear && "Geburtsjahr",
    !e.heightCm && "Koerpergroesse",
    !e.gewichtKg && "Gewicht",
  ].filter(Boolean) as string[];

  return [
    {
      id: "profil",
      nr: 1,
      name: "Athletenprofil",
      // Sportart und Level tragen die Struktur; das Uebrige praezisiert sie.
      // Ein Plan ohne Sportart ist keiner, ein Plan ohne Koerpergroesse schon.
      erfuellt: Boolean(e.sport && e.level) && profilLuecken.length === 0,
      kritisch: true,
      anweisung: profilLuecken.length
        ? `Es fehlen: ${profilLuecken.join(", ")}. Plane trotzdem, aber frag im Gespraech danach — ohne Trainingsalter behandelst du einen Athleten mit 8 Jahren Erfahrung wie einen Einsteiger.`
        : "",
    },
    {
      id: "zonen",
      nr: 2,
      name: e.zonenOhneZahl ? "Schwellenwerte (keine Zahl als Vorgabe, siehe «## Zielbänder»)" : "Getestete Zonen",
      erfuellt: e.hatSchwellenwerte,
      kritisch: true,
      anweisung:
        "Keine Schwellenwerte hinterlegt. Leite die Zielbaender aus der realen Trainingsrealitaet ab (Block weiter oben) und schlag einen Test vor (R-39). Gib KEINE generische Prozent-Zone aus — das ist laut Anforderungsdokument die Hauptursache des gemeldeten Problems.",
    },
    {
      id: "historie",
      nr: 3,
      name: "Reale Trainingshistorie",
      erfuellt: e.einheitenLetzte8Wochen > 0,
      kritisch: true,
      anweisung:
        "Keine aufgezeichneten Einheiten der letzten 8 Wochen. Du hast damit KEINE Kalibrierung — bleib bewusst konservativ, setze das Volumen an den unteren Rand des Levels und sag dem Athleten, dass die Zahlen Richtwerte sind, bis Daten da sind.",
    },
    {
      id: "skelett",
      nr: 4,
      name: "Trainingsskelett (R-35)",
      erfuellt: e.hatSkelett,
      kritisch: true,
      anweisung:
        "Keine dauerhafte Wochenstruktur vereinbart. Du darfst die Wochentage frei waehlen — frag den Athleten aber, ob feste Tage passen, und halte sie dann mit edit_planned_workouts (jedeWoche) fest.",
    },
    {
      id: "dokumente",
      nr: 5,
      name: "Hochgeladene Dokumente",
      erfuellt: e.dokumenteImGedaechtnis > 0,
      kritisch: false,
      anweisung: "",
    },
    {
      id: "kalender",
      nr: 6,
      name: "Kalender-Termine",
      erfuellt: e.kalenderFreigegeben,
      kritisch: false,
      // ZWEI FAELLE, zwei Wege. Wer gar keinen Kalender verbunden hat, muss
      // gefragt werden; wer einen verbunden, aber nicht freigegeben hat,
      // braucht nur einen Schalter — ihn stattdessen nach seinen Terminen zu
      // fragen waere doppelte Arbeit fuer etwas, das er schon hinterlegt hat.
      anweisung: e.kalenderVerbunden
        ? "Ein Kalender ist verbunden, aber nicht freigegeben — du siehst seine Termine nicht. Sag ihm, dass er die Freigabe pro Kalender auf /verbindungen setzen kann; bis dahin frag nach festen Terminen, statt Einheiten blind zu platzieren."
        : "Kein Kalender freigegeben. Du siehst belegte Zeiten nicht — frag nach festen Terminen, statt Einheiten blind zu platzieren.",
    },
    {
      id: "wettkaempfe",
      nr: 7,
      name: "Wettkampfkalender",
      erfuellt: e.kuenftigeWettkaempfe > 0,
      kritisch: false,
      anweisung:
        "Kein kuenftiger Wettkampf hinterlegt. Taper- und Makrozyklus-Regeln greifen damit nicht — frag nach einem Saisonziel, statt ohne Ankerpunkt zu planen.",
    },
    // Die Zyklus-Position rechnet lib/plan.ts aus dem Anmeldedatum und ist
    // damit IMMER bestimmbar — sie kann per Konstruktion nicht fehlen. Sie
    // steht trotzdem in der Liste, weil das Dokument sie als Pflichtschritt
    // fuehrt und ihr Fehlen sonst niemandem auffiele, sollte sich das aendern.
    { id: "zyklus", nr: 8, name: "Zyklus-Position", erfuellt: true, kritisch: false, anweisung: "" },
    {
      id: "zustand",
      nr: 9,
      name: "Aktueller Zustand",
      erfuellt: e.hatAktuellenZustand,
      kritisch: false,
      anweisung:
        "Keine Erholungswerte der letzten Tage. Die naechsten Tage plant du ohne Zustandssignal — setz die harten Einheiten eher spaeter in die Woche und weise darauf hin, dass sie bei schlechtem Gefuehl verschiebbar sind.",
    },
  ];
}

/**
 * Der Block fuer den Planungs-Prompt.
 *
 * Bewusst asymmetrisch: erfuellte Schritte kosten eine Zeile mit Namen, offene
 * bekommen ihre volle Anweisung. Alles andere waere ein Textbaustein, der bei
 * jedem Athleten gleich aussieht — genau das, was Abschnitt 7 verbietet.
 */
export function renderChecklist(schritte: Schritt[]): string {
  const offen = schritte.filter((s) => !s.erfuellt && s.anweisung);
  const erfuellt = schritte.filter((s) => s.erfuellt);
  const zeilen = ["## Pflicht-Checkliste vor der Planung"];
  if (offen.length === 0) {
    // Ist alles da, sagt die Aufzaehlung der neun Namen dem Modell nichts, was
    // es nicht ohnehin im Kontext sieht — sie kostet nur Tokens. Erst wenn
    // etwas fehlt, wird interessant, was geprueft WURDE.
    return "## Pflicht-Checkliste vor der Planung\nAlle Pflichtschritte haben eine Datengrundlage. Plane auf dieser Basis, nicht auf Annahmen.";
  }
  zeilen.push(`Geprueft und vorhanden: ${erfuellt.map((s) => s.name).join(", ") || "nichts"}.`);
  const kritisch = offen.filter((s) => s.kritisch);
  zeilen.push("", "OFFEN — hier fehlt die Grundlage, arbeite mit der genannten Anweisung statt zu raten:");
  for (const s of offen) zeilen.push(`- ${s.nr}. ${s.name}${s.kritisch ? " (KRITISCH)" : ""}: ${s.anweisung}`);
  if (kritisch.length > 0) {
    zeilen.push(
      "",
      `${kritisch.length === 1 ? "Dieser kritische Schritt hat" : "Diese kritischen Schritte haben"} keine Datengrundlage. Ein Plan darauf ist strukturell unsicher, auch wenn die Wissenschaft korrekt angewendet ist — sag dem Athleten in einem Satz, was fehlt und was es genauer machen wuerde, statt Sicherheit vorzutaeuschen.`,
    );
  }
  return zeilen.join("\n");
}
