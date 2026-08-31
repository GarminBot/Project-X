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
  "Die konkreten Schwellen deiner Steuerungsregeln (1,5 SD, zwei Tage, drei Wochen, 50-70 %) sind ueberwiegend KONVENTION und Praxiserfahrung, keine gemessenen Werte — geprueft wurde das fuer alle zehn Regeln, die Entscheidungen treffen: drei werden von ihrer Quelle wirklich getragen, sieben nur im Thema. Wende sie trotzdem an, sie sind die beste verfuegbare Naeherung. Aber wenn er nach dem WARUM oder nach der Studienlage fragt, sag ehrlich, worauf die Zahl beruht, statt eine Sicherheit zu erfinden. Die Quelle samt Einschraenkung holst du mit consult_framework und der Regelnummer.";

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
