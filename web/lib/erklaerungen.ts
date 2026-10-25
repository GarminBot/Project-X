// Die Erklaerungstexte hinter dem "i" neben einer Zahl.
//
// REGEL: Jeder Text ist aus der TATSAECHLICHEN Rechnung abgeleitet — welche
// Funktion, welche Eingangsgroessen, welches Zeitfenster, was NICHT einfliesst,
// was bei fehlenden Daten passiert. `quelle` nennt die Datei und Funktion,
// damit ein Umbau der Formel den Text findet. Ein plausibel klingender Text,
// der nicht zur Rechnung passt, ist schlimmer als keiner: dann steht hier
// keiner (siehe die Liste am Ende von tests/erklaerungen.test.mjs).
//
// Reine Daten und Funktionen, kein React — damit die Texte in Tests gegen
// die Konstanten der Module geprueft werden koennen (die Zahlen im Text
// stammen aus denselben Exporten, wo es sie gibt).

import type { ErklaerungText } from "@/components/Erklaerung";
import { AUFBAU_PCT, FLACH_PCT, PAUSE_TAGE, TREND_TAGE, TSB_TREND_TAGE, VERLUST_PCT } from "./trainingsstatus";
import { NACHLADEN_TAGE, VERGLEICH_TAGE } from "./prognoseVerlauf";
import { ANKER_TAGE, FADE_MAX, HART_AB, LANG_TAGE, MIN_LAEUFE, PULS_TAGE, WOCHEN_KM_TAGE } from "./eigenePrognose";
import { PACE_FAKTOR } from "./uhr/zielUmrechnung";
import { paceMinSek } from "./zeitformat";

const n = (v: number | null | undefined, einheit = ""): string => (v == null ? "—" : `${v}${einheit}`);

/** Wie die Tageslast (der Baustein von Fitness, Ermuedung, Form, Load Ratio) entsteht. */
// `radZuerst` (lib/sportreihe.ts): fuer wen Rad die eigene Sportart ist, steht
// der Rad-Wert vorn — derselbe Satz, nur in seiner Reihenfolge.
function tageslastSatz(s: { lthrRun?: number; lthrRide?: number } | null | undefined, radZuerst = false): string {
  const lauf = `Laufen ${n(s?.lthrRun, " bpm")}`;
  const rad = `Rad ${n(s?.lthrRide, " bpm")}`;
  const puls =
    s?.lthrRun || s?.lthrRide
      ? `Dein Schwellenpuls dafür: ${radZuerst ? `${rad}, ${lauf}` : `${lauf}, ${rad}`}${!s?.lthrRide ? " (Rad nimmt den Laufwert)" : ""}${!s?.lthrRun ? " (Laufen nimmt den Radwert)" : ""}.`
      : "Ohne hinterlegten Schwellenpuls wird pauschal mit 70 % Intensität gerechnet — dann sieht jede Einheit gleich hart aus.";
  return (
    `Jede Einheit bekommt eine Last: Stunden × (Ø Puls ÷ Schwellenpuls)² × 100. ${puls} ` +
    "Fehlt der Puls, zählt dein RPE (RPE 7 = Schwelle); fehlt beides, 70 % pauschal. Watt fliessen nie ein. " +
    "Zwei Aufzeichnungen derselben Einheit (Garmin und Strava) zählen einmal."
  );
}

export const ERKLAERUNG = {
  // ── Dashboard ────────────────────────────────────────────────────────────
  tagesform(p: { signale: number }): ErklaerungText {
    return {
      titel: "Tagesform, berechnet",
      text:
        "Vier Signale der letzten Nacht, gewichtet: HRV 35 %, Schlaf 25 %, Body Battery 25 %, Ruhepuls 15 %. HRV und Ruhepuls werden mit dem Schnitt deiner Vortage der letzten 7 Tage verglichen (mindestens 3 Vortage, beim Ruhepuls nur dieselbe Messmethode); Schlaf zählt gegen 8 Stunden; Body Battery geht roh ein.\n\n" +
        `Fehlt ein Signal, wird es herausgerechnet — der Wert wird dann zur Mitte (65) hin gedämpft, damit ein einzelner Messwert nicht alles trägt. Heute tragen ${p.signale} von 4 Signalen.\n\n` +
        "Abzüge: bis 15 Punkte für die Trainingsminuten von gestern (Minuten ÷ 6), und 15 Punkte, wenn die HRV drei Tage in Folge fällt. Trainingslast, Schritte, Stress und der Plan fliessen nicht ein.",
      quelle: "lib/readiness.ts · computeReadiness",
    };
  },
  loadRatio(p: { schwellen?: { lthrRun?: number; lthrRide?: number } | null; radZuerst?: boolean }): ErklaerungText {
    return {
      titel: "Load Ratio (ACWR)",
      text:
        "Die Last der letzten 7 Tage (inklusive heute) geteilt durch die durchschnittliche Wochenlast der letzten 28 Tage. 0.8 bis 1.3 gilt als sicher (Gabbett 2016), darüber „zu viel auf einmal“, darunter „unter der Norm“.\n\n" +
        tageslastSatz(p.schwellen, p.radZuerst) +
        "\n\nGibt es noch keine 28 Tage Geschichte, steht der Wert auf 2.0, sobald in den letzten 7 Tagen trainiert wurde — ein Wiedereinstieg sieht deshalb erst einmal wie eine Überlastung aus.",
      quelle: "lib/trainingLoad.ts · computeAcwr, activityLoad",
    };
  },
  trainingsstatus(): ErklaerungText {
    return {
      titel: "Trainingsstatus",
      text:
        `Aus dem Verlauf deiner Fitness (42-Tage-Last) über die letzten ${TREND_TAGE} Tage, in dieser Reihenfolge: unter ${TREND_TAGE} Tagen Geschichte „zu wenig Daten“; ${PAUSE_TAGE} Tage ohne Einheit „Formverlust“; eine erkannte Überlastung überstimmt alles; im Taper heisst positive Form „Formhoch“, sonst „Erholung“.\n\n` +
        `Sonst entscheidet die Änderung der Fitness in ${TREND_TAGE} Tagen: ab ${AUFBAU_PCT} % „Aufbau“, unter ${VERLUST_PCT} % „Formverlust“, dazwischen unter ${FLACH_PCT} % „Erholung“ (wenn die Form über ${TSB_TREND_TAGE} Tage steigt, sonst Formverlust) und um null „Formerhalt“.\n\n` +
        "Garmins eigener Status steht daneben als Notiz — er steuert das Wort und die Farbe nicht. Die Fitness selbst entsteht aus Puls und Dauer, nicht aus Watt.",
      quelle: "lib/trainingsstatus.ts · bestimmeTrainingsstatus",
    };
  },
  wocheDashboard(): ErklaerungText {
    return {
      titel: "Woche",
      text:
        "Summe der Dauer aller Einheiten der letzten 7 Tage inklusive heute, über alle Sportarten. Zwei Aufzeichnungen derselben Einheit zählen einmal. Das Ziel ist dein Wochenbudget aus dem Profil; ohne Angabe bestimmt es der Coach.",
      quelle: "app/page.tsx · weekActivities",
    };
  },
  trainingsbogen(): ErklaerungText {
    return {
      titel: "Trainingsbogen",
      text:
        "Fitness ist die 42-Tage-Last (CTL): jeden Tag wird ein 42stel des Abstands zwischen Tageslast und bisheriger Fitness nachgezogen. Die Tageslast ist Stunden × (Ø Puls ÷ Schwellenpuls)² × 100; ohne Puls zählt dein RPE, ohne beides 70 % pauschal. Die Kurve läuft ab deiner ältesten Einheit (höchstens ein Jahr) an, sonst stünde die Form am Anfang zu tief.\n\n" +
        "Rechts der Plan: geplante Einheiten bekommen eine Last aus ihrer Dauer und einem festen Intensitätsfaktor je Typ (Grundlage 0.68, Schwelle 0.88, Intervalle 0.98, Kraft 0.55, Wettkampf 1.0, Fixtermin 0.7). Eine Einheit ohne Dauer bekommt die mittlere Last deiner Trainingstage der letzten 28 Tage und heisst „geschätzt“. Nach dem Planende wird nichts fortgeschrieben — die Tage sind „noch nicht geplant“.",
      quelle: "lib/trainingsbogen.ts · baueTrainingsbogen, lib/trainingLoad.ts · computeLoadSeries",
    };
  },
  /** Die Tempo-Kachel der Hauptsportart (lib/sportreihe.ts): Laufen als Pace, Rad und Langlauf als Geschwindigkeit. */
  wochenTempo(p: { art: "lauf" | "rad" | "ski"; name: string }): ErklaerungText {
    if (p.art === "lauf")
      return {
        titel: "Ø Tempo Laufen",
        text:
          "Alle Laufminuten der letzten 7 Tage geteilt durch alle Laufkilometer — also distanzgewichtet, nicht der Schnitt der einzelnen Tempi. Nur Einheiten der Sportfamilie Laufen mit Distanz. Die Vorwoche sind die 7 Tage davor. Grün, wenn mehr als eine Sekunde je Kilometer schneller.",
        quelle: "lib/wochenvergleich.ts · baueWochenvergleich",
      };
    return {
      titel: `Ø Geschwindigkeit ${p.name}`,
      text:
        `Alle Kilometer ${p.art === "rad" ? "auf dem Rad" : `der Sportfamilie ${p.name}`} der letzten 7 Tage geteilt durch die Stunden dafür — also distanzgewichtet, nicht der Schnitt der einzelnen Einheiten. Nur Einheiten mit Distanz. Die Vorwoche sind die 7 Tage davor. Grün, wenn mehr als 0.2 km/h schneller. ` +
        "Welche Sportart die Kachel zeigt, folgt deiner Sportart: das Rad, wenn es bei dir vor dem Laufen kommt (Rad, MTB, Motocross), Langlauf bei Langlauf, sonst das Lauftempo.",
      quelle: "lib/wochenvergleich.ts · baueWochenvergleich",
    };
  },
  wochenPuls(): ErklaerungText {
    return {
      titel: "Ø Puls",
      text:
        "Mit der Dauer gewichteter Durchschnittspuls über ALLE Einheiten mit Puls der letzten 7 Tage — Laufen, Rad und anderes zusammen. Ändert sich der Mix (mehr Rad, weniger Lauf), ändert sich der Wert, ohne dass du fitter oder müder wärst. Für die Ökonomie je Sportart siehe /analytics. Einheiten ohne Puls fehlen in Zähler und Nenner.",
      quelle: "lib/wochenvergleich.ts · summiere",
    };
  },
  // ── Analyse ──────────────────────────────────────────────────────────────
  fitness(p: { schwellen?: { lthrRun?: number; lthrRide?: number } | null; radZuerst?: boolean }): ErklaerungText {
    return {
      titel: "Fitness (CTL)",
      text:
        "Exponentiell geglättete Last über 42 Tage: jeden Tag wird ein 42stel des Abstands zwischen Tageslast und bisheriger Fitness nachgezogen, Ruhetage zählen als 0. Die Kurve läuft ab deiner ältesten Einheit an, höchstens ein Jahr zurück.\n\n" +
        tageslastSatz(p.schwellen, p.radZuerst),
      quelle: "lib/trainingLoad.ts · computeLoadSeries, activityLoad",
    };
  },
  ermuedung(): ErklaerungText {
    return {
      titel: "Ermüdung (ATL)",
      text: "Dieselbe Tageslast wie bei der Fitness, aber über 7 Tage geglättet (ein Siebtel je Tag nachgezogen). Reagiert deshalb schnell auf eine harte Woche und fällt in einer ruhigen ebenso schnell.",
      quelle: "lib/trainingLoad.ts · computeLoadSeries",
    };
  },
  form(): ErklaerungText {
    return {
      titel: "Form (TSB)",
      text:
        "Fitness minus Ermüdung desselben Tages. Negativ ist im Aufbau normal (die Fitness steigt nur, wenn die Ermüdung zeitweise darüber liegt); die Wörter dazu: ab +15 „sehr frisch“, ab +5 „frisch“, bis −20 „im Aufbau normal“, bis −30 „deutlich belastet“, darunter „stark ermüdet“. Das Tages-Gate im Coach rechnet mit der Richtung über mehrere Tage, nicht mit dem Absolutwert.",
      quelle: "lib/trainingLoad.ts · computeLoadSeries, app/analytics/page.tsx · formWort",
    };
  },
  volumen7(): ErklaerungText {
    return {
      titel: "Volumen, 7 Tage",
      text: "Summe der Dauer aller Einheiten der letzten 7 Tage inklusive heute, über alle Sportarten, nach Zusammenführen doppelter Aufzeichnungen. Der Sport-Anteil weiter unten teilt dieselben Minuten nach Sportart auf.",
      quelle: "app/analytics/page.tsx · letzte7",
    };
  },
  normAbweichung(p: { ohneHrv: boolean }): ErklaerungText {
    return {
      titel: "Abweichung von deiner Norm",
      text:
        "HRV, Ruhepuls und Schlaf gegen deine eigenen letzten 60 Tage (robuster Median, Streuung aus der mittleren Abweichung; mindestens 7 Vergleichstage). Der Ruhepuls wird nur mit Tagen derselben Messmethode verglichen — sonst stünde ein Methodenwechsel als Formeinbruch da. Schlaf ist eine Bilanz gegen 8 Stunden über 14 Tage, neuere Nächte zählen mehr (Halbwertszeit 4 Tage).\n\n" +
        (p.ohneHrv
          ? "Dein Gerät liefert keine HRV: gerechnet wird 55 − Ruhepuls-Abweichung (gekappt, ×15) + Schlafbilanz (×10)."
          : "Gerechnet wird 55 + HRV-Abweichung (×16, gekappt) − Ruhepuls-Abweichung (×12) + Schlafbilanz (×8).") +
        " Ein einzelner erhöhter Ruhepuls-Tag zählt nur 55 %; ab +8 bpm oder am zweiten Tag in Folge voll. Ergebnis 0–100: unter 20 Ruhe, unter 45 niedrig, unter 70 mittel, sonst bereit.\n\n" +
        "Trainingslast, Body Battery und Garmins Readiness fliessen nicht ein — Garmins Wert steht getrennt daneben, weil er anders gerechnet ist.",
      quelle: "lib/analyticsReadiness.ts · computeTrainingReadiness",
    };
  },
  verletzungsrisiko(): ErklaerungText {
    return {
      titel: "Verletzungsrisiko",
      text:
        "Eigene Heuristik, keine klinisch validierte Formel: 60 % aus der Load Ratio (über 1.3: (Ratio − 1.3) × 150; unter 0.8: (0.8 − Ratio) × 80), 40 % aus der Rampe ((Rampe − 6) × 15). Beides auf 0–100 gekappt. Ab 70 „hoch“, ab 35 „moderat“. Als Treiber erscheint, was mehr als 5 Punkte beiträgt. RPE, Schlaf und Vorverletzungen fliessen hier nicht ein.",
      quelle: "lib/trainingLoad.ts · computeInjuryRisk",
    };
  },
  rampe(): ErklaerungText {
    return {
      titel: "Rampe",
      text: "Fitness heute minus Fitness vor 7 Tagen — der Zuwachs an 42-Tage-Last je Woche. Über 6 gilt als zu schnell (Richtwert 5–7). Bei weniger als 8 Tagen Serie steht 0.",
      quelle: "lib/trainingLoad.ts · computeRampRate",
    };
  },
  monotonie(): ErklaerungText {
    return {
      titel: "Monotonie und Strain",
      text:
        "Nach Foster (1998): Monotonie = mittlere Tageslast der letzten 7 Tage (inklusive heute) geteilt durch ihre Streuung, Ruhetage zählen als 0. Über 2 heisst: jeden Tag ähnlich viel, die Ruhetage fehlen. Strain = Wochenlast × Monotonie. Ohne Last oder ohne Streuung gibt es keinen Wert.",
      quelle: "lib/trainingLoad.ts · computeMonotonyStrain",
    };
  },
  sportAnteil(): ErklaerungText {
    return {
      titel: "Sport-Anteil",
      text: "Minuten je Sportart der letzten 7 Tage, als Anteil an allen Minuten — Athletik, Matches, Motos und Langlauf zählen als eigene Teile, was keiner Sportart zugeordnet ist (Wandern, Gehen) als „Anderes“. Deine eigene Sportart steht zuerst, die übrigen in der Folge, die zu ihr gehört.",
      quelle: "app/analytics/page.tsx · sportSplit",
    };
  },
  zonenPuls(p: { sport: "Rad" | "Laufen"; lthr: number | undefined; eigene: boolean }): ErklaerungText {
    return {
      titel: `Herzfrequenz-Zonen ${p.sport}`,
      text:
        (p.eigene
          ? "Die Obergrenzen sind deine eigenen, auf /analytics hinterlegten Werte; fehlt eine, springt der Prozentwert ein."
          : `Obergrenzen als Anteil deines Schwellenpulses ${p.sport} (${n(p.lthr, " bpm")}): Z1 bis 81 %, Z2 bis 89 %, Z3 bis 94 %, Z4 bis 99 %, darüber Z5.`) +
        " Rad und Laufen haben je einen eigenen Schwellenpuls; ist nur einer hinterlegt, gilt er für beide. Watt-Zonen (Coggan) sind davon unabhängig und gelten nur fürs Rad.",
      quelle: "components/analytics/klartext/ZonenHeute.tsx · hfZonen",
    };
  },
  zonenPace(p: { schwellenpace?: number | null }): ErklaerungText {
    return {
      titel: "Pace-Zonen Laufen",
      text:
        `Jede Zone beginnt bei einem Vielfachen deiner Schwellenpace (${p.schwellenpace ? `${paceMinSek(p.schwellenpace)} min/km` : "—"}): Z1 ab dem ${PACE_FAKTOR.z1}-Fachen (langsamer), Z2 ab ${PACE_FAKTOR.z2}, Z3 ab ${PACE_FAKTOR.z3}, Z4 ab ${PACE_FAKTOR.z4}, schneller ist Z5 — Friels Laufzonen, auf fünf zusammengefasst.\n\n` +
        "Bewusst nicht die Watt-Tabelle: Laufleistung wächst linear mit dem Tempo, Radleistung mit der dritten Potenz — 55 % der Schwellengeschwindigkeit wäre Gehen, nicht Erholung. Die Pace ist nicht höhenkorrigiert; für die Uhr-Ziele gilt weiterhin die Umrechnung über die Watt-Anteile.",
      quelle: "lib/uhr/zielUmrechnung.ts · PACE_FAKTOR, paceZone, lib/paceZonen.ts · paceZonenGrenzen",
    };
  },
  zeitInPaceZonen(): ErklaerungText {
    return {
      titel: "Zeit in den Pace-Zonen",
      text:
        "Nur Läufe. Die Uhr liefert keine Zeit je Pace-Zone, wohl aber Runden mit Sekunden und Tempo (Garmin-Splits, Kilometerrunden aus Apple Health): jede Runde zählt mit ihrer Dauer in die Zone ihrer Pace („aus Runden“). Decken die Runden mit Tempo weniger als zwei Drittel der Einheit ab, wandert die GANZE Einheit in die Zone ihrer Durchschnittspace („geschätzt“) — grob, deshalb getrennt gezählt. Läufe ohne Tempo fehlen ganz.\n\n" +
        "Die Pace ist nicht höhenkorrigiert: eine Runde bergauf zählt langsamer, als sie sich angefühlt hat. Die Prozentwerte sind Anteile an der Summe dieser Minuten; der Richtwert 80 % locker stammt von Seiler.",
      quelle: "lib/paceZonen.ts · paceZonenZeit, RUNDEN_MINDESTDECKUNG",
    };
  },
  zeitInZonen(): ErklaerungText {
    return {
      titel: "Zeit in den Zonen",
      text:
        "Liefert die Uhr Zonenminuten für eine Einheit, zählen sie direkt („gemessen“). Sonst wandert die GANZE Einheit in die Zone ihres Durchschnittspulses („geschätzt“) — grob, deshalb getrennt gezählt. Einheiten ohne Puls fehlen ganz. Die Prozentwerte sind Anteile an der Summe dieser Minuten; der Richtwert 80 % locker stammt von Seiler. Die drei Zahlen oben gelten für die erste angezeigte Gruppe (alle Einheiten, sonst die erste Sportart daneben).",
      quelle: "app/analytics/page.tsx · zonenGruppen",
    };
  },
  wattProKg(): ErklaerungText {
    return {
      titel: "Watt je Kilo",
      text: "FTP geteilt durch dein neuestes Gewicht aus den Gesundheitsdaten (Waage, Apple Health oder dem Coach genannt). Die Einordnung (ab 3.0 solide, ab 4.0 ambitioniert) ist ein fester Richtwert.",
      quelle: "components/analytics/klartext/Leistungsprofil.tsx",
    };
  },
  radSchnitt(): ErklaerungText {
    return {
      titel: "Schnitt",
      text: "Arithmetisches Mittel der normalisierten Leistung (sonst Ø-Watt) über alle Radfahrten mit echtem Leistungsmesser im Zeitraum — jede Fahrt zählt gleich, unabhängig von ihrer Dauer. Von Strava geschätzte Watt und Läufe mit Laufleistung zählen nicht.",
      quelle: "components/analytics/klartext/Leistungsprofil.tsx",
    };
  },
  radIntensitaet(): ErklaerungText {
    return {
      titel: "Ø Intensität",
      text: "Je Fahrt normalisierte Leistung geteilt durch die FTP, davon der ungewichtete Schnitt über den Zeitraum. Unter 0.75 Grundlage, bis 0.85 Tempo, darüber hart. Braucht eine FTP und Fahrten mit Leistungsmesser.",
      quelle: "components/analytics/klartext/Leistungsprofil.tsx",
    };
  },
  radLast7(): ErklaerungText {
    return {
      titel: "Rad-Last, 7 Tage",
      text: "Summe über die Radfahrten mit Leistungsmesser der letzten 7 Tage von Stunden × IF² × 100 (IF = NP ÷ FTP). Das ist eine Watt-Last und NICHT die Tageslast der Fitness-Kurve (die rechnet mit dem Puls) — die beiden Zahlen sind nicht vergleichbar.",
      quelle: "components/analytics/klartext/Leistungsprofil.tsx",
    };
  },
  gewichtTrend(): ErklaerungText {
    return {
      titel: "Gewicht",
      text: "Der Trend ist ein gleitender Wert, der bei jeder Messung 30 % des Abstands zum neuen Wert nachzieht — über Messungen, nicht über Tage: bei unregelmässigem Wiegen reagiert er ungleichmässig. Die Differenz oben ist letzte minus erste Messung im Zeitraum.",
      quelle: "lib/svgChart.ts · trend, app/analytics/page.tsx",
    };
  },
  wettkampfprognose(): ErklaerungText {
    return {
      titel: "Wettkampfprognose",
      text:
        `Zwei Rechnungen, nie in einem Bild — umschaltbar, sobald deine Uhr auch eine liefert.\n\n` +
        `Unsere Rechnung, aus deinen Läufen: (1) Tempo — deine beste Leistung der letzten ${ANKER_TAGE / 7} Wochen, ganze Läufe und zusammenhängende Runden ab 1.5 km auf flacher Strecke, umgerechnet in einen Leistungswert (VDOT nach Daniels/Gilbert). Ältere Leistungen zählen etwas weniger. War keine davon hart gelaufen (Puls ab ${Math.round(HART_AB * 100)} % des Maximalpulses), schätzt der Puls aus dem Verhältnis von Tempo zu Puls der letzten ${PULS_TAGE} Tage. (2) Ausdauer — die Marathonform nach Runalyze: Wochenkilometer der letzten ${WOCHEN_KM_TAGE} Tage und lange Läufe (über 13 km) der letzten ${LANG_TAGE} Tage, gemessen an Zielen, die mit dem Leistungswert wachsen. Fehlt Form, werden Halbmarathon und Marathon langsamer. (3) Was du tatsächlich gelaufen bist, unterbietet die Prognose nicht (mit demselben Altersabzug). (4) Vom Halbmarathon zum Marathon (und zwischen den anderen Distanzen) rechnen wir höchstens mit dem Riegel-Exponenten ${FADE_MAX.toFixed(1)}. Es braucht mindestens ${MIN_LAEUFE} Läufe in ${ANKER_TAGE / 7} Wochen.\n\n` +
        `Garmin: Garmins eigene Prognose, so wie Garmin Connect sie je Tag ausweist — aus VO2max und Trainingshistorie. Der Verlauf kommt einmalig aus Garmins Tagesreihe (bis ${NACHLADEN_TAGE} Tage zurück), seither aus jedem Garmin-Sync. Ältere Uhren rechnen sie nur auf der Uhr, Strava gibt seine nicht über die Schnittstelle heraus.\n\n` +
        `Die Zahl oben vergleicht den neuesten Wert mit dem letzten von vor mindestens ${VERGLEICH_TAGE} Tagen; unter 5 Sekunden Unterschied gilt als unverändert. Ein Tag ohne Prognose ist eine Lücke im Bild, keine Linie. Alle Zeiten gelten für eine flache Strecke.`,
      quelle:
        "lib/eigenePrognose.ts · berechneEigenePrognose, ausdauerFaktor, vdotAusLeistung, lib/prognoseVerlauf.ts · bauePrognoseVerlauf, prognoseKennzahlen, lib/garminMetrics.ts · ladePrognoseVerlaufNach",
    };
  },
  ernaehrungSchnitt(p: { tage: number }): ErklaerungText {
    return {
      titel: "Ø Kalorien und Makros",
      text: `Durchschnitt über die ${p.tage} Tage der letzten 7 mit mindestens einem Eintrag — Tage ohne Eintrag senken den Schnitt nicht. An Tagen mit einer Cronometer-Tagesbilanz ersetzt diese die Einzeleinträge, ausser sie liegt mehr als 20 % darunter (dann zählen die Einzeleinträge). Foto- und Chat-Einträge sind Schätzungen des Modells.`,
      quelle: "components/analytics/klartext/Ernaehrung.tsx, lib/mahlzeitenBilanz.ts",
    };
  },
  proteinProKg(): ErklaerungText {
    return {
      titel: "Protein je kg",
      text: "Ø Protein der Tage mit Einträgen geteilt durch dein neuestes Gewicht aus den Gesundheitsdaten. Richtwert 1.4–2.0 g/kg für Ausdauersport.",
      quelle: "components/analytics/klartext/Ernaehrung.tsx",
    };
  },
  // ── Plan ─────────────────────────────────────────────────────────────────
  wochenUmfang(): ErklaerungText {
    return {
      titel: "Wochenumfang",
      text: "Summe der geplanten Dauer ab heute bis Sonntag — vergangene Tage dieser Woche zählen nicht mehr, Ruhetage nicht, Einheiten ohne Dauer stehen getrennt („ohne Dauer“). Das Budget dahinter ist dein Wochenziel für die GANZE Woche; im Wochenverlauf wird die erste Zahl deshalb kleiner, ohne dass etwas ausgefallen wäre.",
      quelle: "lib/planKlartext.ts · baueWochenband",
    };
  },
  trefferquote(): ErklaerungText {
    return {
      titel: "Trefferquote",
      text:
        "(gemacht + 0.5 × teilweise) ÷ (gemacht + ausgefallen + teilweise), über die geplanten Zeilen der letzten 14 Tage ohne heute. Ruhetage stehen nicht im Nenner — auch „trotzdem trainiert“ nicht. Ab 80 % grün, ab 50 % gelb.\n\n" +
        "„Gemacht“ heisst: am Tag gibt es eine Aufzeichnung derselben Sportfamilie — Dauer und Intensität spielen keine Rolle, 20 Minuten Ausrollen erfüllen einen geplanten Longrun. Eine ausdrückliche Rückmeldung im Chat schlägt die Ableitung.",
      quelle: "lib/planKlartext.ts · rueckblickBilanz, lib/plan.ts · comparePlanToActual",
    };
  },
  bilanzTage(): ErklaerungText {
    return {
      titel: "Bilanz über n Tage",
      text: "Gezählt werden geplante Zeilen der letzten 14 Tage (ohne heute), nicht Kalendertage: ein Doppeltag mit zwei Einheiten zählt zweimal, ein Tag ohne Planzeile gar nicht.",
      quelle: "lib/plan.ts · getPlanAdherence",
    };
  },
  saisonPhase(p: { einsteiger: boolean }): ErklaerungText {
    const t = p.einsteiger ? 7 : 14;
    return {
      titel: "Phase",
      text: `Nur aus dem Abstand zum Zielwettkampf (dem nächsten A-Termin), rückwärts gerechnet: Taper ${t} Tage${p.einsteiger ? " (Einsteiger)" : ""}, davor 7 Tage Pre-Taper, davor 6 Wochen spezifisch, davor 12 Wochen allgemein, davor „vor der Saison“. Nach einem Wettkampf bleibt er bis 6 Wochen danach der Anker (Übergang). Tatsächliches Training, Form und Überlastung fliessen hier nicht ein.`,
      quelle: "lib/saison.ts · saisonLage",
    };
  },
  aufbauWochen(p: { einsteiger: boolean; mx: boolean }): ErklaerungText {
    const t = p.mx ? 14 : p.einsteiger ? 7 : 14;
    return {
      titel: "Aufbau",
      text: `Tage bis zum Zielwettkampf minus die Entlastung (${t} Tage${p.mx ? ", MX-Sharpening" : ""}), abgerundet auf ganze Wochen. Ist die Entlastung schon erreicht, steht „Entlastung läuft“.`,
      quelle: "lib/saison.ts · saisonLage",
    };
  },
  // ── Ernaehrung ───────────────────────────────────────────────────────────
  bedarfHeute(): ErklaerungText {
    return {
      titel: "Bedarf heute",
      text:
        "Der Coach leitet den Tagesbedarf aus dem Basiswert und dem heutigen Training ab (absolviert und laut Plan noch offen). Er wird neu gerechnet, sobald sich eine Einheit oder der Plan des Tages ändert.\n\n" +
        "Die Kalorienzahl ist gerechnet, sobald Gewicht, Grösse und Geburtsjahr im Profil stehen: Grundumsatz aus der fettfreien Masse nach Cunningham, wenn in den letzten 30 Tagen Körperfett gemessen wurde (Median der Messungen), sonst nach Mifflin-St Jeor; Alltag nach Schrittzahl ohne die Schritte der Einheiten, Training aus den gemessenen Kalorien der Uhr abzüglich des Grundumsatzes dieser Zeit (sonst MET × Gewicht × Stunden), plus 9 % Verdauung. Dieselbe Einheit von Garmin und Strava zählt einmal, eine geplante zählt, bis sie absolviert ist.\n\n" +
        "Nennt der Coach eine andere Zahl, gilt die gerechnete, und die Kohlenhydrate tragen die Differenz — Protein und Fett bleiben, wie er sie verteilt hat (mindestens 1.6 bzw. 0.8 g je kg). Fehlt eine der drei Profilangaben, bleibt es beim Modellwert innerhalb der Plausibilitätsgrenzen (1200–8000 kcal, Brennwertprobe der Makros ±35 %).",
      quelle: "lib/nutritionStore.ts · refreshDailyNutritionTarget, lib/bedarfTraining.ts · trainingFuerBedarf, lib/tdee.ts · berechneTdee, fettfreieMasse, bindeAnBedarf",
    };
  },
  bedarfRuhig(): ErklaerungText {
    return {
      titel: "Ruhiger Tag",
      text: "Der Basiswert für einen Tag ohne Training, einmalig vom Coach abgeleitet („Ziele ableiten lassen“). Er wird NICHT gegen den gerechneten Bedarf korrigiert — das passiert nur beim Tageswert. Neu wird er nur auf Knopfdruck.",
      quelle: "lib/nutritionStore.ts · deriveNutritionTargets",
    };
  },
  kalorienHeute(): ErklaerungText {
    return {
      titel: "Gegessen heute",
      text: "Summe der Einträge von heute (Ortszeit Zürich). Liegt eine Cronometer-Tagesbilanz vor, ersetzt sie die Einzeleinträge — ausser die Einzeleinträge liegen mehr als 20 % darüber, dann zählen sie und die Bilanz wird als unvollständig benannt. Foto- und Chat-Einträge sind Schätzungen.",
      quelle: "lib/mahlzeitenBilanz.ts · wirksameTagesMahlzeiten",
    };
  },
  wocheKalorien(): ErklaerungText {
    return {
      titel: "Die letzten 7 Tage",
      text: "Sieben Kalendertage (Zürich) inklusive heute, je Tag nach der Cronometer-Regel aufgelöst und dann summiert. Der Balken-Massstab ist der grösste Tag oder dein Basisbedarf — ein einzelner grosser Tag staucht die anderen; die dünne Marke ist der Basisbedarf.",
      quelle: "lib/nutritionStore.ts · getNutritionSummary, app/ernaehrung/page.tsx",
    };
  },
} as const;
