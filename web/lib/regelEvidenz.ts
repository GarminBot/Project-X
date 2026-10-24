// Phase 4 des Recherche-Auftrags: die Bruecke von der Regel zur Evidenz.
//
// ── WARUM ──────────────────────────────────────────────────────────────────
// Die haeufigste Frage des Athleten ist "warum" — an den echten Daten
// gemessen sechsmal haeufiger als jede Wissensfrage. Bisher konnte der Coach
// darauf nur die Regel wiederholen ("Regel R-14 greift"), und einmal fragte
// der Athlet direkt zurueck: "warum passieren diese Fehler? stuetzt du dich
// nicht auf das hinterlegte Framework?"
//
// Das Referenzdokument hat in Abschnitt 18 eine ordentliche Quellenbasis —
// 32 Arbeiten, aber ohne DOI, ohne Link und ohne Zuordnung zu einer einzelnen
// Regel. Die Bruecke existierte und war eine Sackgasse.
//
// ── WAS DIE RECHERCHE ERGEBEN HAT, UND ES IST ERNUECHTERND ─────────────────
// Fuer jede der zehn Regeln, die im Code tatsaechlich Entscheidungen treffen,
// wurde die Primaerquelle gesucht und anschliessend von einem zweiten Durchgang
// gegen Crossref geprueft. Ergebnis:
//
//   10 von 10 DOIs existieren (keine erfunden)
//    3 von 10 Quellen tragen die Regel wirklich  (R-07, R-13, R-16)
//    7 von 10 beruehren nur das Thema
//    0 von 10 haben eine "gute" Beleglage
//
// DAS IST KEIN MANGEL DIESER DATEI, SONDERN DER BEFUND. Die konkreten
// Schwellen der Trainingssteuerung — "1,5 SD", "zwei Tage in Folge", "drei
// Wochen", "50-70 %" — sind ueberwiegend Konvention und Praxiserfahrung, keine
// gemessenen Werte. Das Referenzdokument sagt das fuer Fussball, MX und Hyrox
// bereits selbst ("als Best Practice statt wissenschaftlich belegt
// kennzeichnen"); fuer die Kernregeln der taeglichen Steuerung war es bis
// hierher unbekannt.
//
// Fuer den Coach heisst das: er darf die Regel anwenden UND ehrlich sagen,
// worauf sie beruht. "Diese Grenze ist eine Konvention, keine Naturkonstante"
// ist eine bessere Antwort als eine erfundene Sicherheit — und sie ist seit
// Phase 1 ohnehin gefordert.

/** Wie gut eine Arbeit die Regel tatsaechlich stuetzt. */
export type Beleglage =
  /** Die Arbeit prueft genau diese Aussage. Kommt bei unseren Regeln NICHT vor. */
  | "gut"
  /** Die Arbeit stuetzt den Kern, aber nicht jede Zahl. */
  | "mittel"
  /** Die Arbeit beruehrt das Thema; die konkrete Schwelle steht dort nicht. */
  | "duenn"
  /** Keine passende Arbeit gefunden. */
  | "keine";

export type RegelBeleg = {
  regel: string;
  /** Wofuer die Regel im Code sorgt — in einem Satz, in der Sprache des Athleten. */
  wofuer: string;
  quelle: string;
  doi: string | null;
  beleglage: Beleglage;
  /** Was in der Arbeit tatsaechlich steht. */
  zeigt: string;
  /** Wo die Quelle die Regel NICHT deckt. Das ist der wertvollste Teil. */
  grenze: string;
};

/**
 * Die zehn Regeln, die im Code Entscheidungen treffen.
 *
 * BEWUSST NICHT ALLE 52: die uebrigen sind Prosa im Referenzdokument ohne
 * Code-Wirkung. Sie zu belegen waere Fleissarbeit ohne Nutzen — und jede
 * Zeile hier ist Text, den irgendwann jemand pflegen muss.
 *
 * Alle DOIs sind gegen Crossref geprueft (31.08.2026).
 */
export const REGEL_BELEGE: RegelBeleg[] = [
  {
    regel: "R-07",
    wofuer: "Nach einer Pause faengt der Plan bei 50-70 % des vorherigen Volumens an.",
    quelle: "Caterisano et al. (2019), CSCCa/NSCA Joint Consensus Guidelines for Transition Periods, Strength & Conditioning Journal 41(3)",
    doi: "10.1519/SSC.0000000000000477",
    beleglage: "mittel",
    zeigt:
      "Konsensuspapier zweier Verbaende, entstanden nach einer Haeufung schwerer Zwischenfaelle beim Wiedereinstieg. Definiert die 50/30/20/10-Regel: Woche 1 um mindestens 50 % reduziert, dann 30, 20, 10 %.",
    grenze:
      "Expertenkonsens, keine Dosis-Wirkungs-Studie — die Zahlen sind gesetzte Sicherheitsgrenzen. Zielgruppe war College-Kraftsport nach Off-Season; die Uebertragung auf Ausdauer nach Infekt ist bei Metzl et al. (2020) peer-reviewt vollzogen. Unsere Rampe von +10 %/Woche ist deutlich konservativer als die des Papiers.",
  },
  {
    regel: "R-11",
    wofuer: "Lockere Grundlage wird nie wegen Form, Stress oder einem HRV-Tief gekuerzt.",
    quelle: "Vesterinen et al. (2016), Individual Endurance Training Prescription with Heart Rate Variability, Med Sci Sports Exerc 48(7)",
    doi: "10.1249/mss.0000000000000910",
    beleglage: "duenn",
    zeigt:
      "40 Freizeitlaeufer, 8 Wochen. Die taegliche HRV entschied nur ueber das Timing der harten Einheit; lag sie ausserhalb des Korridors, wurde stattdessen locker trainiert. Ergebnis: deutlich weniger harte Einheiten, gleiche VO2max, leicht bessere 3000-m-Zeit.",
    grenze:
      "'Lockeres bleibt unangetastet' war in BEIDEN Studienarmen ein festes Protokollmerkmal und nie die geprueft Variable — die Arbeit belegt also das Gating der harten Einheit, nicht das Verbot, lockere zu kuerzen. Zur TSB-Haelfte der Regel sagt sie nichts.",
  },
  {
    regel: "R-12",
    wofuer: "Eine Schwelleneinheit wird nur abgeschwaecht, wenn Form UND Erholungswerte auffaellig sind.",
    quelle: "Bellenger et al. (2016), Monitoring Athletic Training Status Through Autonomic Heart Rate Regulation, Sports Medicine 46(10)",
    doi: "10.1007/s40279-016-0484-2",
    beleglage: "duenn",
    zeigt:
      "Meta-Analyse ueber 27 Studien an Ausdauerathleten. Ein Anstieg der vagal vermittelten HRV tritt sowohl bei positiver Anpassung ALS AUCH bei Overreaching auf — die Richtung allein sagt also wenig.",
    grenze:
      "WIDERSPRICHT der Annahme in Abschnitt 5.2: dort faellt die HRV bei Ueberlastung unter die Baseline, bei Bellenger ist die Ruhe-HRV bei Overreaching 'largely unaffected'. Genau deshalb ist die Zwei-Signal-Bedingung der Regel vernuenftig — belegt ist sie damit aber nicht.",
  },
  {
    regel: "R-13",
    wofuer: "Eine harte Einheit wird aus dem Gesamtbild beurteilt, nie aus einem Wert allein.",
    quelle: "Halson (2014), Monitoring training load to understand fatigue in athletes, Sports Medicine 44(Suppl 2)",
    doi: "10.1007/s40279-014-0253-z",
    beleglage: "mittel",
    zeigt:
      "Bilanziert die verfuegbaren Ermuedungsmarker (herzfrequenzbasierte Werte, Belastungsmasse, Fragebogen, Schlaf, wahrgenommene Anstrengung) und haelt fest, dass kein einzelner Marker fuer sich ausreicht.",
    grenze:
      "Stuetzt das Prinzip 'mehrere Signale zusammen', nicht die konkrete Gewichtung oder Schwelle unserer Umsetzung.",
  },
  {
    regel: "R-14",
    wofuer: "Faellt die HRV zwei Tage deutlich unter die eigene Norm, wird die harte Einheit ersetzt.",
    quelle: "Buchheit (2014), Monitoring training status with HR measures: do all roads lead to Rome?, Frontiers in Physiology 5:73",
    doi: "10.3389/fphys.2014.00073",
    beleglage: "duenn",
    zeigt:
      "Der Review beschreibt die Praxis, nach einer deutlichen Verschlechterung der Herzfrequenzmarker entweder sofort zu reagieren oder abzuwarten, bis sich die Veraenderung ueber zwei bis drei aufeinanderfolgende Tage bestaetigt.",
    grenze:
      "Belegt die Handlungslogik, nicht die Schwelle. Die 1,5 Standardabweichungen sind eine Setzung. BEMERKENSWERT: Abschnitt 18 des Referenzdokuments enthaelt KEINE einzige Quelle zum HRV-Monitoring — obwohl mehrere Kernregeln darauf beruhen.",
  },
  {
    regel: "R-15",
    wofuer: "Alltagsstress reduziert harte Einheiten abgestuft, lockere gar nicht.",
    quelle: "Stults-Kolehmainen & Bartholomew (2012), Psychological stress impairs short-term muscular recovery from resistance exercise, Med Sci Sports Exerc",
    doi: "10.1249/mss.0b013e31825f67a0",
    beleglage: "duenn",
    zeigt:
      "31 Krafttrainierte nach einem schweren Beinprotokoll: wer vorher hohen Alltagsstress berichtete, erholte sich messbar langsamer.",
    grenze:
      "Krafttraining bei Studierenden, nicht Ausdauer-Sessiontypen; misst chronischen Lebensstress, nicht den Tageswert einer Uhr. Die Abstufung 4-6 / 7-8 / 9-10 steht dort nicht.",
  },
  {
    regel: "R-16",
    wofuer: "Drei Wochen auffaelliges Verletzungsrisiko trotz Reduktion fuehren zur Entlastungswoche.",
    quelle: "Meeusen et al. (2013), Prevention, diagnosis and treatment of the overtraining syndrome — ECSS/ACSM Joint Consensus Statement, Med Sci Sports Exerc",
    doi: "10.1249/mss.0b013e318279a10a",
    beleglage: "mittel",
    zeigt:
      "Trennt funktionelles Overreaching (kurzer Einbruch, danach Leistungssteigerung) von nicht-funktionellem (entsteht, wenn Belastung und Erholung dauerhaft auseinanderlaufen) und beschreibt die Eskalation.",
    grenze:
      "Die Zeitangaben beziehen sich auf die Dauer des Leistungseinbruchs, nicht auf die Beobachtungsdauer eines app-eigenen Risikowerts. Die 'drei Wochen' sind unsere Uebersetzung.",
  },
  {
    regel: "R-23",
    wofuer: "Zustandswechsel (Taper, Wiedereinstieg, Lager) bekommen einen erklaerenden Text.",
    quelle: "Deci et al. (1994), Facilitating internalization: the self-determination theory perspective, Journal of Personality 62(1)",
    doi: "10.1111/j.1467-6494.1994.tb00797.x",
    beleglage: "duenn",
    zeigt:
      "Experimentell: eine nachvollziehbare Begruendung zusammen mit dem Anerkennen der Perspektive erhoeht die Bereitschaft, eine vorgegebene Aufgabe mitzutragen.",
    grenze:
      "Laborexperiment mit Studierenden an einer Bildschirmaufgabe — nicht mit Athleten und nicht mit automatischen Plananpassungen. Die Uebertragung ist eine Analogie.",
  },
  {
    regel: "R-41",
    wofuer: "Bei mehreren Sportarten traegt nur eine Disziplin die harten Einheiten pro Zyklus.",
    quelle: "Issurin (2010), New horizons for the methodology and physiology of training periodization, Sports Medicine 40(3)",
    doi: "10.2165/11319770-000000000-00000",
    beleglage: "duenn",
    zeigt:
      "Begruendet Block-Periodisierung damit, dass die gleichzeitige Entwicklung vieler Zielqualitaeten zu widerstreitenden Anpassungen, uebermaessiger Ermuedung und zu schwachem Einzelreiz fuehrt.",
    grenze:
      "Bezieht sich auf Trainingsqualitaeten innerhalb einer Sportart, nicht auf zwei Disziplinen. Eine Arbeit, die genau unsere Frage untersucht, war in Europe PMC nicht zu finden.",
  },
  {
    regel: "R-43",
    wofuer: "Bei Triathlon/Hyrox gehen die harten Einheiten in die schwaechste Disziplin.",
    quelle: "Sousa et al. (2021), What Is the Best Discipline to Predict Overall Triathlon Performance?, Frontiers in Physiology 12",
    doi: "10.3389/fphys.2021.654552",
    beleglage: "duenn",
    zeigt:
      "Analyse von 16'667 Wettkampfergebnissen: welcher Teil die Gesamtleistung am besten vorhersagt, haengt von der Distanz ab (Schwimmen bei Sprint, Rad bei den langen Formaten).",
    grenze:
      "Relativiert die Regel sogar: entscheidend ist nicht allein, wo der Athlet relativ am schwaechsten ist, sondern welchen Zeitanteil die Disziplin auf der Zieldistanz hat.",
  },

  // ── Abschnitt 19 (Gelaende) und 5.4.1, recherchiert und von einem
  // unabhaengigen Pruefer gegen die Originale gehalten am 24.09.2026
  // (ENTWURF-ABSCHNITT-19-GELAENDE.md, Teil F). Je Regel die Arbeit, die sie
  // am meisten traegt; die uebrigen stehen in Abschnitt 19 und 18.
  {
    regel: "R-69",
    wofuer: "Eine Einheit bekommt hoechstens 10 % oder 150 Hm mehr Aufstieg als die groesste der letzten 30 Tage.",
    quelle: "Frandsen et al. (2025), How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study, Br J Sports Med 59(17)",
    doi: "10.1136/bjsports-2024-109380",
    beleglage: "duenn",
    zeigt:
      "5'205 Laeufer, 588'071 Einheiten: Ueberlastungsverletzungen wurden haeufiger, sobald eine einzelne Einheit die laengste der letzten 30 Tage um mehr als 10 % uebertraf (10-30 %: Faktor 1.64, 30-100 %: 1.52, ueber 100 %: 2.28). Das Wochenverhaeltnis hing nicht damit zusammen.",
    grenze:
      "Gemessen an der DISTANZ, nicht an Hoehenmetern — zur Steigerung von Hoehenmetern fand die Recherche keine einzige Studie. Die Uebertragung auf den Aufstieg und der Sockel von +150 Hm sind Setzungen.",
  },
  {
    regel: "R-70",
    wofuer: "Wer flach wohnt und ein Bergrennen laeuft, trainiert auf Band und Treppe nach Puls statt nach Tempo.",
    quelle: "Giovanelli et al. (2022), Energetics and mechanics of steep treadmill versus overground pole walking: a pilot study, Int J Sports Physiol Perform 17(4)",
    doi: "10.1123/ijspp.2021-0252",
    beleglage: "duenn",
    zeigt:
      "Steiles Gehen mit Stoecken kostete auf dem Laufband rund 8 % weniger Energie je Hoehenmeter als auf einem Bergpfad, bei gleichem Puls.",
    grenze:
      "Pilotstudie mit sechs Trailläufern, Gehen mit Stoecken, nicht Laufen. Die Ausloeser (20 Hm/km, weniger als die Haelfte im Training) sind gesetzt.",
  },
  {
    regel: "R-71",
    wofuer: "Der Hoehenmeter-Aufbau beginnt spaetestens 16 Wochen vor einem Bergrennen, die spezifische Phase 10 Wochen vorher.",
    quelle: "Bohm et al. (2015), Human tendon adaptation in response to mechanical loading: a systematic review and meta-analysis of exercise intervention studies on healthy adults, Sports Med Open 1",
    doi: "10.1186/s40798-015-0009-9",
    beleglage: "duenn",
    zeigt:
      "Sehnen passen sich an Belastung schon ab 8 Wochen an; Programme ab 12 Wochen wirkten tendenziell staerker, der Unterschied war nicht signifikant. Die Autoren empfehlen ueber 12 Wochen.",
    grenze:
      "Ueberwiegend Krafttraining, kein Laufen. Keine Studie vergleicht lange Laeufe im renntypischen Gelaende mit flachen — die 6-10 Wochen und die 60-75 % des Rennaufstiegs sind Konvention.",
  },
  {
    regel: "R-72",
    wofuer: "Abfahrten werden bis zur halben Rennabfahrt aufgebaut, spaetestens 10 Tage vor dem Rennen.",
    quelle: "Maeo et al. (2015), Effect of a prior bout of preconditioning exercise on muscle damage from downhill walking, Appl Physiol Nutr Metab 40(3)",
    doi: "10.1139/apnm-2014-0390",
    beleglage: "mittel",
    zeigt:
      "20 Minuten Bergabgehen schuetzten eine oder vier Wochen spaeter die folgenden 40 Minuten um 54-61 % (Kraftverlust, CK, Muskelkater) und kosteten selbst nur rund ein Drittel des Schadens.",
    grenze:
      "Gehen mit Rucksack bei gesunden jungen Erwachsenen, keine Laeufer. Fuer Laeufer ist die Dosis nicht bestimmt; die halbe Rennabfahrt, 100-150 m Einstieg und 72 h Abstand sind gesetzt.",
  },
  {
    regel: "R-73",
    wofuer: "Im Taper vor einem Bergrennen sinkt der Abstieg zuerst, die letzte grosse Abfahrt liegt 10-28 Tage vorher.",
    quelle: "Bosquet et al. (2007), Effects of Tapering on Performance: A Meta-Analysis, Med Sci Sports Exerc 39(8)",
    doi: "10.1249/mss.0b013e31806010e0",
    beleglage: "duenn",
    zeigt:
      "Der allgemeine Taper wirkt am besten ueber rund zwei Wochen mit 41-60 % weniger Volumen bei gleicher Intensitaet und Haeufigkeit.",
    grenze:
      "Einen Taper speziell fuer Berg- oder Trailrennen hat niemand untersucht. Das Fenster folgt aus zwei anderen Befunden: Erholung nach einer Abfahrt 3-4 Tage (Coratella 2024), Schutz 2-4 Wochen (Maeo 2015). Die Zahlen sind gesetzt.",
  },
  {
    regel: "R-74",
    wofuer: "Abstieg zaehlt als eigene Groesse neben den Minuten — ein lockerer Puls bergab heisst nicht lockere Beine.",
    quelle: "Schwane et al. (1983), Delayed-onset muscular soreness and plasma CPK and LDH activities after downhill running, Med Sci Sports Exerc 15(1)",
    doi: "10.1249/00005768-198315010-00010",
    beleglage: "mittel",
    zeigt:
      "45 Minuten bergab bei 57 % VO2max brachten Muskelkater und einen CK-Anstieg um 351 %, 45 Minuten flach bei 78 % VO2max nichts davon.",
    grenze:
      "Ein validiertes Lastmodell fuer Abstiegsmeter gibt es nicht; die Schwellen (300 m, 1.5 x Median, 80 % Abdeckung) sind gesetzt. Abstieg = Aufstieg beim Rundlauf ist Geometrie, keine Studie.",
  },
  {
    regel: "R-75",
    wofuer: "Vor Bergrennen gehoert exzentrische Kraft fuer Oberschenkel und Waden in jede Kraftphase.",
    quelle: "Boyd et al. (2023), The Effects of Pre-conditioning on Exercise-Induced Muscle Damage: A Systematic Review and Meta-analysis, Sports Med 53(8)",
    doi: "10.1007/s40279-023-01839-8",
    beleglage: "duenn",
    zeigt:
      "Eine Vorbelastung senkt CK und Muskelkater nach exzentrischer Belastung und erhaelt die Kraft, am besten 2-4 Tage vorher.",
    grenze:
      "Nur Untrainierte. Bei trainierten Traillaeufern hing Krafttraining nicht signifikant mit weniger Schaden zusammen, Bergab-Intervalle schon (Martinez-Navarro 2026) — Kraft ergaenzt das Bergablaufen, sie ersetzt es nicht.",
  },
  {
    regel: "R-76",
    wofuer: "Ueber 20 % Steigung wird zuegig gegangen, und das Gehen wird vor dem Rennen geuebt.",
    quelle: "Giovanelli et al. (2016), Energetics of vertical kilometer foot races; is steeper cheaper?, J Appl Physiol 120(3)",
    doi: "10.1152/japplphysiol.00546.2015",
    beleglage: "mittel",
    zeigt:
      "Bei 1'260 Hm/h war Gehen je Hoehenmeter rund 8 % guenstiger als Laufen, ab 15.8 Grad Steigung; am guenstigsten steigt man zwischen etwa 20 und 35 Grad.",
    grenze:
      "Die Grenze haengt am Tempo; bei 16.6 % war Gehen noch nicht guenstiger. Die 20 %, die 1'400 Hm/h und das Gehtraining selbst sind gesetzt — ob man das Gehen trainieren muss, hat niemand untersucht.",
  },
  {
    regel: "R-77",
    wofuer: "Stoecke am Steilen versprechen ein leichteres Gefuehl, keine gesparte Energie.",
    quelle: "Giovanelli et al. (2019), Do poles save energy during steep uphill walking?, Eur J Appl Physiol 119(7)",
    doi: "10.1007/s00421-019-04145-2",
    beleglage: "mittel",
    zeigt:
      "Stoecke sparten nur ab etwa 25 Grad Energie, 2-3 % je Hoehenmeter; das Anstrengungsempfinden sank ab 15 Grad um 14-18 %.",
    grenze:
      "Ob man mit Stoecken trainieren sollte, hat niemand untersucht. Dass mit Stoecken der Puls statt der RPE das Uhr-Ziel ist, ist daraus abgeleitet, nicht gemessen.",
  },
  {
    regel: "R-78",
    wofuer: "Vor einem Bergrennen ist genau eine harte Einheit pro Woche ein Bergintervall, die zweite bleibt flach.",
    quelle: "Tham et al. (2026), Effects of uphill running on muscle strength, jumping performance, running time, and aerobic capacity outcomes: a systematic review and meta-analysis, Medicine 105(31)",
    doi: "10.1097/md.0000000000049977",
    beleglage: "duenn",
    zeigt:
      "Gepoolt keine signifikanten Effekte des Bergauftrainings gegenueber Kontrollen, bei geringer Sicherheit der Evidenz — Bergintervalle wirken etwa wie flache, besser sind sie nicht nachgewiesen.",
    grenze:
      "Die Aufteilung ein Slot bergauf, einer flach ist gesetzt. Der klare Vorteil ist mechanisch: weniger Aufprall bei gleicher Sauerstoffaufnahme (Lemire et al. 2022), weniger Verletzungen sind damit nicht gezeigt.",
  },
  {
    regel: "R-79",
    wofuer: "Bergauf bekommt die Uhr nie ein Tempo-Ziel, sondern Puls, Leistung oder RPE.",
    quelle: "Lemire et al. (2024), Peak Oxygen Uptake is Slope Dependent: Insights from Ground Reaction Forces and Muscle Oxygenation in Trained Male Runners, Sports Med Open 10",
    doi: "10.1186/s40798-024-00746-0",
    beleglage: "mittel",
    zeigt:
      "13 trainierte Laeufer, Stufentests bei -15, -7.5, 0, +7.5 und +15 %: die maximale Sauerstoffaufnahme war zwischen -7.5 % und +15 % gleich, nur bei -15 % tiefer; der Maximalpuls wurde in allen Bedingungen erreicht — die Pulszonen aus dem flachen Test gelten bergauf.",
    grenze:
      "Dass Tempo bergauf nichts taugt, folgt aus den Kosten je Meter (Minetti 2002: bei +45 % das 5.6-Fache), nicht aus einem Versuch mit Uhr-Zielen. 'Puls erst ab der zweiten Haelfte werten' ist gesetzt.",
  },
  {
    regel: "R-80",
    wofuer: "Der Oekonomie-Trend und die aerobe Drift rechnen nur mit flachen Laeufen.",
    quelle: "Minetti et al. (2002), Energy cost of walking and running at extreme uphill and downhill slopes, J Appl Physiol 93(3)",
    doi: "10.1152/japplphysiol.01177.2001",
    beleglage: "mittel",
    zeigt:
      "Die Kosten je Meter haengen stark an der Steigung (flach 3.40 J/kg/m, bei -20 % 1.73, bei +45 % rund das 5.6-Fache) — Tempo je Herzschlag misst im Gelaende die Steigung mit.",
    grenze:
      "Die 10 Hm/km sind gesetzt. Belegt ist die Verzerrung auch an eigenen Daten: am 24.09.2026 lagen beim Trail-Athleten huegelige lockere Laeufe 21 % unter den flachen, der Trend stand auf 'fallend -18.7 %'.",
  },
  {
    regel: "R-81",
    wofuer: "Kein Lauf wird laenger als 10 % ueber dem laengsten der letzten 30 Tage geplant.",
    quelle: "Frandsen et al. (2025), How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study, Br J Sports Med 59(17)",
    doi: "10.1136/bjsports-2024-109380",
    beleglage: "gut",
    zeigt:
      "Genau diese Aussage wurde geprueft: 5'205 Laeufer, 588'071 Einheiten, Ueberlastungsverletzungen ab einer Einzeleinheit mehr als 10 % ueber der laengsten der 30 Tage (Faktor 1.52-2.28 je nach Groesse); das Wochenverhaeltnis hing nicht damit zusammen.",
    grenze:
      "Beobachtung, keine Intervention: dass das Kappen der Einheit die Verletzungen verhindert, ist die naheliegende Umkehrung, geprueft ist sie nicht. Die Verletzungen waren selbst gemeldet.",
  },

  // ── Update vom 24.10.2026 (1.3, 4.2, 16.4.10). DOIs gegen Crossref, die
  // Aussagen gegen die PubMed-Abstracts gehalten (24.10.2026).
  {
    regel: "R-82",
    wofuer: "MX-Athleten bekommen 2x pro Woche einen kurzen Unterarm- und Schulterguertel-Baustein im Kraft-Slot.",
    quelle: "Konttinen, Haekkinen & Kyroelaeinen (2007), Cardiopulmonary loading in motocross riding, J Sports Sci 25(9)",
    doi: "10.1080/02640410600944584",
    beleglage: "duenn",
    zeigt:
      "Neun A-Lizenz-Fahrer, 15 Minuten auf der Strecke: die maximale isometrische Griffkraft lag danach 16 % tiefer, bei einem mittleren Puls von 95 % des Maximums — der Griff ermuedet beim MX-Fahren messbar.",
    grenze:
      "Belegt die Ermuedung, nicht das Gegenmittel: ein Praeventionsprotokoll wurde dort nicht geprueft. Uebungen und Dosierung sind aus der allgemeinen Kraftwissenschaft uebertragen (Evidenz B/C) — deshalb prueft die Regel die Wirkung am eigenen Grip-Decay-Trend, statt sie vorauszusetzen.",
  },
  {
    regel: "R-83",
    wofuer: "Ab 45 bleibt alle 2-3 Wochen ein VO2max-Reiz im Plan, und harte Tage liegen mindestens 72 h auseinander.",
    quelle: "Tanaka & Seals (2008), Endurance exercise performance in Masters athletes: age-associated changes and underlying physiological mechanisms, J Physiol 586(1)",
    doi: "10.1113/jphysiol.2007.141879",
    beleglage: "duenn",
    zeigt:
      "Review: die Ausdauerleistung haelt sich bis etwa 35, sinkt bis 50-60 maessig und danach steiler. Hauptmechanismus ist die sinkende VO2max; die Schwelle sinkt eher als deren Folge, die Oekonomie bleibt. Der Rueckgang haengt zu einem grossen Teil daran, dass weniger intensiv und weniger umfangreich trainiert wird.",
    grenze:
      "Begruendet, warum Intensitaet im Alter zaehlt — nicht den Takt 'alle 2-3 Wochen'. Die 72 h stuetzen sich auf Borges et al. (2016, DOI 10.1123/japa.2015-0021), und dort steht nur, dass die begrenzte Forschung einen Alterseffekt auf die Erholung NAHELEGT. Die reduzierte Blockwoche nennt das Dokument selbst eine Heuristik.",
  },
  {
    regel: "R-84",
    wofuer: "Lockere Rad-/Lauf-Einheiten und VO2max-Einheiten wechseln ihre Form nach festem Takt; Zone, Dauer und Wochentag bleiben.",
    quelle: "Foster (1998), Monitoring training in athletes with reference to overtraining syndrome, Med Sci Sports Exerc 30(7)",
    doi: "10.1097/00005768-199807000-00023",
    beleglage: "duenn",
    zeigt:
      "25 erfahrene Athleten: ein grosser Teil der banalen Infekte trat auf, wenn individuelle Schwellen der Trainingslast ueberschritten wurden — vor allem beim 'Strain', dem Produkt aus Last und Monotonie (Tagesmittel durch Streuung der Tageslast).",
    grenze:
      "Monotonie heisst dort gleichfoermige TAGESLAST, nicht dieselbe Uebungsform — Antritte statt gleichmaessig aendern die Last kaum. 'Hoechstens zweimal dieselbe Form in Folge' ist gesetzt. Belegt sind die zwei VO2max-Formen: Ronnestad et al. 2020 (DOI 10.1111/sms.13627, Elite-Radfahrer, Kurzintervalle ueberlegen) und Bossi et al. 2020 (DOI 10.1123/ijspp.2019-0260, mehr Zeit ueber 90 % VO2max bei gleichem RPE).",
  },
];

const NACH_ID = new Map(REGEL_BELEGE.map((b) => [b.regel.toUpperCase(), b]));

export const belegFuer = (regel: string): RegelBeleg | undefined => NACH_ID.get(regel.trim().toUpperCase());

/**
 * Ein Satz zur GESAMTLAGE — der wichtigste Teil dieser Datei.
 *
 * Er geht in den System-Prompt, weil er fuer JEDE Warum-Frage gilt und nicht
 * erst abgerufen werden soll. Die Einzelbelege kosten dagegen nichts im
 * Prefix: sie kommen ueber consult_framework, wenn wirklich jemand fragt.
 */
export const EVIDENZ_HINWEIS =
  "Die konkreten Schwellen deiner Steuerungsregeln (1,5 SD, zwei Tage, drei Wochen, 50-70 %) sind ueberwiegend KONVENTION und Praxiserfahrung, keine gemessenen Werte — geprueft wurde das fuer alle zehn Regeln, die Entscheidungen treffen: drei werden von ihrer Quelle wirklich getragen, sieben nur im Thema. Fuer die Gelaende-Regeln aus Abschnitt 19 (R-69 bis R-81) gilt dasselbe: eine traegt ihre Quelle genau (R-81), die uebrigen stuetzen die Richtung, ihre Zahlen sind gesetzt. Wende sie trotzdem an, sie sind die beste verfuegbare Naeherung. Aber wenn er nach dem WARUM oder nach der Studienlage fragt, sag ehrlich, worauf die Zahl beruht, statt eine Sicherheit zu erfinden. Die Quelle samt Einschraenkung holst du mit consult_framework und der Regelnummer.";

/** Fuer das Werkzeug: eine Regel im Klartext, mit ihrer Grenze. */
export function renderBeleg(b: RegelBeleg): string {
  const lage = {
    gut: "gut belegt — die Arbeit prueft genau diese Aussage",
    mittel: "mittel belegt — die Arbeit stuetzt den Kern, aber nicht jede Zahl",
    duenn: "duenn belegt — die Arbeit beruehrt das Thema, die konkrete Schwelle steht dort nicht",
    keine: "nicht belegt — keine passende Arbeit gefunden",
  }[b.beleglage];
  return [
    `${b.regel}: ${b.wofuer}`,
    "",
    `Beleglage: ${lage}.`,
    `Quelle: ${b.quelle}${b.doi ? ` (DOI ${b.doi})` : ""}`,
    `Was dort steht: ${b.zeigt}`,
    `Wo es die Regel NICHT deckt: ${b.grenze}`,
    "",
    "Gib das in eigenen Worten weiter. Wenn die Beleglage duenn ist, sag genau das — eine ehrliche Konvention ist mehr wert als eine erfundene Sicherheit.",
  ].join("\n");
}

/** Uebersicht, wenn keine Regelnummer genannt wurde. */
export function renderBelegListe(): string {
  const zeilen = REGEL_BELEGE.map((b) => `- ${b.regel} (${b.beleglage}): ${b.wofuer}`);
  return `Belegte Steuerungsregeln — mit Regelnummer abrufbar:\n${zeilen.join("\n")}`;
}
