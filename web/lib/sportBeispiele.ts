// Beispieltexte je Sportart — Platzhalter, Vorlagen und Chips.
//
// Der Anlass (25.10.2026, Fynn): die App war auf Laeufer gebaut, auch in den
// Beispielen. Eine Radfahrerin las "z.B. Zürich Marathon", "42.2 km, Ziel
// 3:30", "Was soll ich vor dem Longrun essen?" und "1–2× pro Woche Velo statt
// zusätzlichem Laufen" — als waere sie Laeuferin. Dieselbe Sache wie die
// Reihenfolge der Daten (lib/sportreihe.ts): die eigene Sportart zuerst.
//
// EINE Tabelle, damit /plan, /profil, die Einrichtung, /verbindungen und der
// Coach-Chat dieselben Beispiele zeigen. tests/sportReihenfolge.test.mjs
// haelt fest, dass jede der neun Sportarten jedes Feld hat und keine Seite
// die alten Lauf-Beispiele fest stehen laesst.
//
// Was hier steht, ist BEISPIEL, kein Versprechen: keine Zahl daraus fliesst
// in eine Rechnung, und die Wettkampfnamen sind Platzhalter wie vorher
// "Zürich Marathon". AUSNAHME `bestzeit`: ein Tipp auf die Kachel speichert
// sie als Ziel (SchrittZiel) — deshalb dort nie ein bestimmtes Rennen.

export type SportBeispiele = {
  /** Name eines Wettkampfs (/plan "Termin eintragen", Einrichtung). */
  wettkampf: string;
  /** Distanz, Zielzeit oder Notiz zum Wettkampf (/plan). */
  wettkampfNotiz: string;
  /** Ein Saisonziel in eigenen Worten (/profil, Einrichtung). */
  ziel: string;
  /** Vorlage der Kachel "Eine Bestzeit" in der Einrichtung. */
  bestzeit: string;
  /** Ein abgetippter Wochenplan (Einrichtung, Schritt Plan). */
  plan: string;
  /** Vorlieben (/profil). */
  vorlieben: string;
  /** "Etwas ergänzen" (/profil). */
  ergaenzen: string;
  /** Titel einer Einheit — fuer das Beispiel der Strava-Beschreibung (/verbindungen). */
  einheit: string;
  /** Frage-Chip im leeren Chat. */
  essenFrage: string;
  /** "wie ein Lauf war" in der Begruessung des Coachs. */
  wieWar: string;
  /** Anweisungen an den Coach (Einstellungen). */
  anweisung: string;
  /** Was er auf eine Reise mitnimmt — fuer die Rueckfrage bei einer erkannten Abwesenheit. */
  ausruestung: string;
};

const LAUFSPORT: SportBeispiele = {
  wettkampf: "Zürich Marathon",
  wettkampfNotiz: "42.2 km, Ziel 3:30",
  ziel: "10 km unter 55 Minuten bis Ende September",
  bestzeit: "Bestzeit über 10 km",
  plan: "Mo Ruhetag, Di 10x400m, Mi 45 Min locker, …",
  vorlieben: "lieber abends, keine Intervalle auf der Bahn",
  ergaenzen: "Ich habe jetzt eine 10-km-Anmeldung und will strukturierter trainieren…",
  einheit: "Longrun Zone 1-2",
  essenFrage: "Was soll ich vor dem Longrun essen?",
  wieWar: "wie ein Lauf war",
  anweisung: "Am liebsten polarisiert, dazu 1–2× pro Woche Velo statt zusätzlichem Laufen.",
  ausruestung: "die Laufschuhe",
};

export const SPORT_BEISPIELE: Record<string, SportBeispiele> = {
  laufsport: LAUFSPORT,
  radsport: {
    wettkampf: "Engadin Radmarathon",
    wettkampfNotiz: "211 km, 3800 Hm",
    ziel: "FTP auf 250 W bis Ende Juni",
    bestzeit: "Bestzeit im 40-km-Zeitfahren",
    plan: "Mo Ruhetag, Di 3x12 Min Sweetspot, Mi 60 Min locker, …",
    vorlieben: "lieber morgens, Intervalle auf der Rolle",
    ergaenzen: "Ich habe mich für einen Radmarathon angemeldet und will strukturierter trainieren…",
    einheit: "Grundlagenfahrt Zone 2",
    essenFrage: "Was soll ich vor der langen Ausfahrt essen?",
    wieWar: "wie eine Ausfahrt war",
    anweisung: "Am liebsten polarisiert, dazu 1× pro Woche Laufen statt einer zusätzlichen Ausfahrt.",
    ausruestung: "das Velo oder die Rolle",
  },
  mtb: {
    wettkampf: "MTB-Marathon",
    wettkampfNotiz: "Langdistanz, Ziel unter 6 Stunden",
    ziel: "die Hausrunde unter einer Stunde bis Ende Sommer",
    bestzeit: "Bestzeit am Hausberg",
    plan: "Mo Ruhetag, Di 5x4 Min bergauf, Mi 60 Min locker, …",
    vorlieben: "lieber im Gelände, Intervalle am Berg",
    ergaenzen: "Ich habe mich für einen MTB-Marathon angemeldet und will strukturierter trainieren…",
    einheit: "Grundlagenfahrt Zone 2",
    essenFrage: "Was soll ich vor der langen Tour essen?",
    wieWar: "wie eine Tour war",
    anweisung: "Am liebsten polarisiert, dazu 1× pro Woche Technik im Trail.",
    ausruestung: "das Bike",
  },
  triathlon: {
    wettkampf: "Mitteldistanz-Triathlon",
    wettkampfNotiz: "1.9 / 90 / 21.1 km, Ziel 5:30",
    ziel: "die Olympische Distanz unter 2:45 bis August",
    bestzeit: "Bestzeit über die Sprintdistanz",
    plan: "Mo Schwimmen 45 Min, Di 3x10 Min Rad Schwelle, Mi 50 Min locker laufen, …",
    vorlieben: "lieber morgens schwimmen, Koppeltraining am Wochenende",
    ergaenzen: "Ich habe mich für eine Mitteldistanz angemeldet und will strukturierter trainieren…",
    einheit: "Koppeltraining Rad und Lauf",
    essenFrage: "Was soll ich vor dem Koppeltraining essen?",
    wieWar: "wie eine Einheit war",
    anweisung: "Am liebsten polarisiert, Schwimmen eher technisch.",
    ausruestung: "Laufschuhe, Velo und Badesachen",
  },
  hyrox: {
    wettkampf: "HYROX",
    wettkampfNotiz: "Open, Ziel 1:20",
    ziel: "HYROX Open unter 1:20 bis Frühling",
    bestzeit: "HYROX-Bestzeit",
    plan: "Mo Ruhetag, Di 8x1 km mit Stationen, Mi Kraft Ganzkörper, …",
    vorlieben: "lieber abends, Stationen im Gym",
    ergaenzen: "Ich habe mich für ein HYROX-Rennen angemeldet und will strukturierter trainieren…",
    einheit: "Läufe zwischen den Stationen",
    essenFrage: "Was soll ich vor dem Rennen essen?",
    wieWar: "wie das Training war",
    anweisung: "Am liebsten 2× pro Woche Kraft, dazu Läufe zwischen den Stationen.",
    ausruestung: "Laufschuhe und Trainingssachen",
  },
  fitness: {
    wettkampf: "Firmenlauf",
    wettkampfNotiz: "5 km, einfach durchkommen",
    ziel: "dreimal pro Woche trainieren bis Ende Jahr",
    bestzeit: "Bestzeit über 5 km",
    plan: "Mo Kraft Ganzkörper, Mi 30 Min locker, Fr Kraft Oberkörper, …",
    vorlieben: "lieber kurz und abends, Kraft im Gym",
    ergaenzen: "Ich will regelmässiger trainieren und etwas stärker werden…",
    einheit: "Kraft Ganzkörper",
    essenFrage: "Was soll ich nach dem Krafttraining essen?",
    wieWar: "wie das Training war",
    anweisung: "Am liebsten 2× pro Woche Kraft, dazu etwas Ausdauer.",
    ausruestung: "die Trainingssachen",
  },
  fussball: {
    wettkampf: "Cupspiel",
    wettkampfNotiz: "Anpfiff 15 Uhr",
    ziel: "fit in die Rückrunde und 90 Minuten durchspielen",
    bestzeit: "Bestwert im Yo-Yo-Test",
    plan: "Di Vereinstraining, Do Vereinstraining, Sa Match, …",
    vorlieben: "Vereinstraining Dienstag und Donnerstag, Match am Wochenende",
    ergaenzen: "Ich will in der Vorbereitung fitter werden und weniger verletzt sein…",
    einheit: "Athletik und Sprints",
    essenFrage: "Was soll ich vor dem Match essen?",
    wieWar: "wie das Training war",
    anweisung: "Neben dem Verein lieber Athletik und kurze Läufe als lange Einheiten.",
    ausruestung: "die Fussballschuhe",
  },
  mx: {
    wettkampf: "MX-Rennen",
    wettkampfNotiz: "zwei Läufe, Klasse Open",
    ziel: "zwei volle Motos ohne Arm-Pump bis Saisonstart",
    bestzeit: "Schnellste Runde auf der Hausstrecke",
    plan: "Mi zwei Motos à 20 Min, Do Kraft und Griff, Sa 90 Min Velo locker, …",
    vorlieben: "Fahrtage am Mittwoch und Samstag, Kraft im Gym",
    ergaenzen: "Ich will die Motos länger durchhalten und weniger Arm-Pump haben…",
    einheit: "Moto-Training",
    essenFrage: "Was soll ich am Renntag essen?",
    wieWar: "wie die Motos liefen",
    anweisung: "Rad als Grundlage, dazu 2× pro Woche Kraft und Griff.",
    ausruestung: "die MX-Ausrüstung",
  },
  ski: {
    wettkampf: "Engadin Skimarathon",
    wettkampfNotiz: "42 km Skating, Ziel unter 2:30",
    ziel: "den Engadiner unter 2:30 bis März",
    bestzeit: "Bestzeit über 30 km Skating",
    plan: "Di Intervalle Skating, Do 60 Min Laufen locker, Sa 2 h klassisch, …",
    vorlieben: "im Sommer Rollski und Laufen, im Winter auf der Loipe",
    ergaenzen: "Ich habe mich für einen Volkslauf angemeldet und will strukturierter trainieren…",
    einheit: "Skating locker",
    essenFrage: "Was soll ich vor der langen Einheit auf der Loipe essen?",
    wieWar: "wie eine Einheit auf der Loipe war",
    anweisung: "Im Sommer viel Rollski, dazu 1× pro Woche Laufen bergauf.",
    ausruestung: "die Ski oder die Rollski",
  },
};

/** Die Beispiele fuer EINE Sportart; unbekannt oder leer: die des Laufsports wie bisher. */
export function sportBeispiele(sport: string | null | undefined): SportBeispiele {
  return SPORT_BEISPIELE[sport ?? ""] ?? LAUFSPORT;
}
