// Gesundheitsdaten mehrerer Quellen zu EINER Zeile pro Tag zusammenführen —
// feldweise, mit Herkunft und mit Schutz gegen Messreihen-Brüche.
//
// WARUM EIN EIGENES MODUL: das ist der Teil, an dem in diesem Projekt schon
// zweimal ein echter Fehler entstanden ist (zwei Ruhepuls-Definitionen in
// einer Reihe → Trainingsbereitschaft 8/100; ein vergessenes Feld → das vom
// Coach entgegengenommene Gewicht war nie wieder sichtbar). Ohne
// Datenbankzugriff lässt er sich direkt prüfen, statt nur durchgelesen zu
// werden. Einzige Abhängigkeit ist lib/sourcePriority.ts, das selbst keine hat.

import { MANUAL_SOURCE, sortiereNachQuelle } from "./sourcePriority";
import { nachtMeldungGilt, ohneNachtwerte } from "./nachtLage";
import type { MorgenCheck, NachtMeldung } from "@/db/schema";

/** Die Felder, die pro Tag einzeln aus einer anderen Quelle stammen können. */
export type HealthFeld =
  | "sleepHours"
  | "sleepEndAt"
  | "restingHr"
  | "hrv"
  | "bodyBattery"
  | "weightKg"
  | "stressScore"
  | "steps"
  | "vo2max"
  | "activeKcal"
  | "exerciseMin"
  | "bodyFatPct"
  | "tagesDetail"
  // Menstruationsfluss — BESONDERE KATEGORIE (Art. 9 DSGVO), kategorial.
  //
  // WARUM ER HIER STEHEN MUSS: ohne ihn ueberlebt der Wert nur ueber den
  // `...leit`-Spread der Leitzeile. Apple Health steht in
  // DEFAULT_SOURCE_PRIORITY an sechster Stelle — bei jeder Athletin mit
  // Garmin fuehrt eine Garmin-Zeile den Tag, und der Zykluswert verschwand
  // lautlos. Das RED-S-Signal meldete dann korrekt "nicht beurteilbar", und
  // von aussen war das von "nichts erfasst" nicht zu unterscheiden.
  | "menstrualFlow"
  // Die vier subjektiven Morgen-Items (R-59 / 5.8).
  //
  // AUS DEMSELBEN GRUND HIER WIE menstrualFlow, nur noch zwingender: der
  // Check kommt IMMER von der Quelle "Manuell", und die steht in jeder
  // Prioritaetsreihenfolge hinten. Bei jedem Athleten mit Uhr fuehrt eine
  // Geraetezeile den Tag — ohne diesen Eintrag waere das Signal genau bei
  // denen tot, die ueberhaupt Daten liefern.
  | "morgenCheck"
  // Die Schlafphasen. Sie stehen hier, obwohl sie kein Messwert wie die
  // uebrigen sind, weil sie aus einer ANDEREN Zeile stammen koennen als die
  // Dauer darueber — und dann braucht die Anzeige ihre eigene Herkunft.
  //
  // Ohne den Eintrag waere das Feld nur zur Laufzeit da: die Herkunft ist ein
  // Objektliteral in einem generischen push(), und TypeScript prueft dort
  // keine ueberzaehligen Schluessel. Ein frei erfundenes "quatschFeldXY" laeuft
  // dort ohne Fehler durch — nachgemessen. Ein Leser haette also casten
  // muessen, und ein Tippfehler waere still geblieben.
  | "sleepDetail";

export type FeldHerkunft = {
  /** Aus welcher Quelle dieser eine Wert stammt. */
  quelle: string;
  /** Nur beim Ruhepuls: RHR_DEVICE / RHR_ESTIMATED / RHR_MANUAL / RHR_POLAR_NIGHTLY. */
  methode?: string | null;
  /**
   * true, wenn der Wert NICHT von der Primärquelle des Athleten kommt, also
   * ein Rückfall ist.
   *
   * Bezug ist bewusst die Primärquelle des ATHLETEN (die erste Gerätequelle
   * seiner Reihenfolge, die überhaupt Daten hat) und nicht die führende Zeile
   * DIESES Tages. Sonst wäre ein Tag, an dem die Primärquelle noch gar keine
   * Zeile hat, komplett unmarkiert: die Kopfzeile sagt "Erholungsdaten:
   * Garmin", darunter stünden reine Polar-Werte ohne jeden Hinweis. Genau der
   * Morgen-Normalfall, solange der Garmin-Sync noch nicht durch ist.
   */
  abweichend: boolean;
  /**
   * true, wenn ein vorhandener Wert bewusst NICHT in die Reihe gelassen wurde,
   * weil er aus einer anderen Messung stammt als die Vergleichsreihe (siehe
   * VERGLEICHSFELDER).
   */
  unterdrueckt?: boolean;
  /**
   * Der unterdrückte Rohwert.
   *
   * Ohne ihn wäre "unterdrückt" für die Anzeige dasselbe wie "kein Wert" — der
   * Athlet sähe einen Strich, obwohl sein zweites Gerät gemessen hat. Mit ihm
   * kann die Oberfläche ehrlich sagen, was der Fall ist: "62 ms von Polar,
   * nicht mit deiner Garmin-Reihe vergleichbar".
   */
  wert?: number | null;
};

/**
 * Die Form, die das Zusammenführen braucht — strukturell statt als Import aus
 * db/schema, damit dieses Modul ohne Datenbank auskommt. Die echte Zeile aus
 * health_metrics erfüllt sie und bringt ihre übrigen Spalten (id, userId …)
 * über den Generic mit.
 */
export type GesundheitsZeile = {
  date: string;
  source: string;
  sleepHours: number | null;
  sleepStatus: string | null;
  sleepDetail: Record<string, unknown> | null;
  sleepEndAt: Date | null;
  restingHr: number | null;
  restingHrMethod: string | null;
  hrv: number | null;
  bodyBattery: number | null;
  weightKg: number | null;
  /** Subjektiver Stress 1-10 (5.2). Kommt ausschliesslich vom Athleten. */
  stressScore: number | null;
  /** Schritte des Tages (Apple-Health-Ingest). Absolut — kein Vergleichsfeld. */
  steps: number | null;
  /** Geraeteschaetzung in ml/kg/min (Apple "Cardio Fitness"). Absolut. */
  vo2max: number | null;
  /**
   * Die vier Apple-Tageswerte ohne Gegenstueck bei anderen Geraeten. OPTIONAL,
   * damit Aufrufer, die nur die Kernfelder laden (schlanke Abfragen), den Typ
   * weiter erfuellen; wer sie nicht mitbringt, bekommt sie als null zurueck.
   * Alle absolut, keines in VERGLEICHSFELDER.
   */
  activeKcal?: number | null;
  exerciseMin?: number | null;
  bodyFatPct?: number | null;
  tagesDetail?: Record<string, unknown> | null;
  /**
   * Menstruationsfluss: "keine" | "leicht" | "mittel" | "stark" | "unbekannt".
   * Einziges nicht-numerisches Messfeld hier — deshalb nirgends in einer
   * Z-Wert-Reihe und bewusst NICHT in VERGLEICHSFELDER.
   */
  menstrualFlow: string | null;
  morgenCheck: MorgenCheck | null;
};

export type HealthTag<T extends GesundheitsZeile = GesundheitsZeile> = T & {
  herkunft: Partial<Record<HealthFeld, FeldHerkunft>>;
};

/**
 * Felder, deren Wert gegen die EIGENE Norm der Vortage verglichen wird
 * (Z-Wert). Genau hier — und nur hier — ist ein Quellenwechsel gefährlich:
 *
 *   Garmin (nächtlicher RMSSD-Status), WHOOP (RMSSD über den Tiefschlaf),
 *   Oura (nächtlicher Mittelwert) und Polar (Nightly Recharge) heissen alle
 *   "HRV in ms" und liegen systematisch zweistellig auseinander. Ein einzelner
 *   Fremdwert in einer sonst einheitlichen Reihe erzeugt einen Z-Wert am
 *   Anschlag — exakt der Fehler, der am 03.08. eine Trainingsbereitschaft von
 *   8/100 erzeugt hat, damals durch zwei Ruhepuls-Definitionen in einer Reihe.
 *
 *   bodyBattery  Garmins Body Battery (Energiereserve, sinkt über den Tag) und
 *                WHOOPs Recovery (%-Erholung der Nacht) liegen in DERSELBEN
 *                Spalte — das weiss das Dashboard selbst und beschriftet die
 *                Kachel danach. Zwei Grössen unter einem Etikett sind exakt die
 *                Konstellation, gegen die dieser Schutz gebaut ist, und die
 *                Reihe wird auf /analytics als Diagramm gezeichnet
 *                (wellnessTrend). Ein Wechseltakt zwischen 82 (Garmin) und 34
 *                (WHOOP) wäre dort eine Zickzacklinie und über Gewicht 0.25
 *                zwölf Punkte Tagesform, die nur aus dem Quellenwechsel kommen.
 *
 * Bewusst NICHT in dieser Liste:
 *   sleepHours   wird absolut gegen ein Ziel gerechnet (Schlafschuld, "unter
 *                Norm") — Stunden sind Stunden, egal welches Gerät sie misst.
 *   weightKg     absolut.
 *   stressScore  eine Selbstauskunft auf einer festen 1-10-Skala — es gibt gar
 *                keine zweite Quelle, die ihn anders messen koennte.
 *   sleepEndAt   ein Zeitstempel, keine Messgrösse.
 * Für diese Felder ist der Rückfall uneingeschränkt erlaubt und nützlich.
 */
const VERGLEICHSFELDER = ["restingHr", "hrv", "bodyBattery"] as const;

/**
 * Trägt diese Zeile für das Feld einen verwertbaren Wert?
 *
 * `!= null` allein reicht nicht: manche Quellen schreiben einen NULL-PLATZHALTER
 * statt das Feld wegzulassen. Bei HRV ist das belegt möglich — Garmins Sync
 * liest `hrvSummary.lastNightAvg ?? weeklyAvg` und prüft danach nur
 * `typeof === "number"`; `??` greift bei 0 nicht, 0 kommt also durch. Eine HRV
 * von 0 ms ist physiologisch unmöglich, und lib/analyticsReadiness.ts wertet
 * sie schon lange ausdrücklich als "nicht geliefert".
 *
 * Ohne diese Prüfung gewinnt eine 0 der führenden Quelle das Feld und verdeckt
 * den echten Wert der Rückfallquelle — ausgerechnet bei dem Athleten, für den
 * der Rückfall gebaut wurde (Uhr ohne HRV-Sensor), und lautlos: die Anzeige
 * behauptet dann "dein Gerät liefert keine HRV", obwohl eines es tut.
 *
 * Nur für HRV: 0 Stunden Schlaf, 0 kg oder ein Ruhepuls von 0 sind ebenso
 * unmöglich, kommen aber in keinem Schreibpfad dieses Projekts vor — und ein
 * Body-Battery-Wert von 0 ist eine gültige Aussage (Reserve leer).
 */
export function hatWert(zeile: GesundheitsZeile, feld: HealthFeld): boolean {
  const v = zeile[feld];
  if (v == null) return false;
  if (feld === "hrv" && v === 0) return false;
  return true;
}

/** Erste Zeile der Kette, die für dieses Feld überhaupt einen Wert trägt. */
export function ersteMit<T extends GesundheitsZeile>(zeilen: T[], feld: HealthFeld): T | undefined {
  return zeilen.find((r) => hatWert(r, feld));
}

/**
 * Traegt mehr als eine Quelle den Tag, gilt die genaueste Angabe: eine Staerke
 * vor "unbekannt" vor "keine". Garmin nennt nur den Tag, an dem die Periode
 * begann, und stuende sonst vor der Staerke, die sie anderswo eingetragen hat.
 */
export function genauererFluss(a: string | null | undefined, b: string | null | undefined): string | null {
  const rang = (f: string | null | undefined) => (f == null ? 0 : f === "keine" ? 1 : f === "unbekannt" ? 2 : 3);
  return (rang(b) > rang(a) ? b : a) ?? null;
}

/**
 * Das Tagesdetail eines Tages aus allen Quellen.
 *
 * Grundlage ist das Detail des führenden GERÄTS, nicht der ersten Zeile der
 * Kette: dort steht "Manuell" vorn, und seit der Coach im Chat gemeldete
 * Symptome einträgt (log_health_metric, 31.10.2026), trägt die manuelle Zeile
 * ein Tagesdetail mit nur `symptome`. Als Ganzes genommen verdeckte es Apples
 * Detail desselben Tages — Temperatur, Ereignisse, Apples eigene Symptome.
 * Die Symptome werden VEREINIGT, je Name die höchste Stufe: sonst sähe die
 * Sperre (lib/krankheit.ts) entweder den gemeldeten Husten oder Apples
 * Fieber, nie beides. Fehlende Felder der Grundlage füllt die nächste Zeile
 * der Kette auf — so kommt auch die Entwarnung (symptomfrei, arztAbgeklaert) mit,
 * die nur in der manuellen Zeile steht. Mit nur einer Quelle bleibt alles, wie es war.
 */
export function tagesDetailAus<T extends GesundheitsZeile>(
  zeilen: T[],
): { zeile: T | undefined; detail: Record<string, unknown> | null } {
  const mit = zeilen.filter((r) => hatWert(r, "tagesDetail"));
  if (mit.length === 0) return { zeile: undefined, detail: null };
  if (mit.length === 1) return { zeile: mit[0], detail: mit[0].tagesDetail ?? null };

  const grundlage = mit.find((r) => r.source !== MANUAL_SOURCE) ?? mit[0];
  const reihe = [grundlage, ...mit.filter((r) => r !== grundlage)];
  const detail: Record<string, unknown> = { ...(grundlage.tagesDetail as Record<string, unknown>) };
  const symptome: Record<string, number> = {};
  for (const r of reihe) {
    const d = r.tagesDetail as Record<string, unknown>;
    if (r !== grundlage) {
      for (const [k, v] of Object.entries(d)) {
        if (k !== "symptome" && detail[k] == null && v != null) detail[k] = v;
      }
    }
    if (d.symptome && typeof d.symptome === "object") {
      for (const [name, stufe] of Object.entries(d.symptome as Record<string, unknown>)) {
        if (typeof stufe === "number") symptome[name] = Math.max(symptome[name] ?? 0, stufe);
      }
    }
  }
  if (Object.keys(symptome).length > 0) detail.symptome = symptome;
  return { zeile: grundlage, detail };
}

/**
 * Die Zeilen eines Tages ohne die Nacht der Geraete, solange die Meldung des Athleten gilt («Uhr
 * nicht getragen», lib/nachtMeldung.ts). Hier und nicht bei den Lesern: so nennt an diesem Tag kein
 * einziger Schreiber einen Wert der Nacht (R-143, F-07). Was er selbst genannt hat, bleibt.
 */
export function ohneGemeldeteNacht<T extends GesundheitsZeile>(zeilen: T[]): T[] {
  const meldung = zeilen.find((r) => r.source === MANUAL_SOURCE)?.tagesDetail?.nachtMeldung as NachtMeldung | undefined;
  if (!meldung) return zeilen;
  const geraete = zeilen.filter((r) => r.source !== MANUAL_SOURCE);
  const gilt = nachtMeldungGilt(meldung, {
    sleepHours: ersteMit(geraete, "sleepHours")?.sleepHours,
    sleepEndAt: ersteMit(geraete, "sleepEndAt")?.sleepEndAt,
  });
  if (gilt) return zeilen.map((r) => (r.source === MANUAL_SOURCE ? r : ohneNachtwerte(r)));
  // Neue Daten sind da: die Meldung ist erledigt und darf auch in keinem Text mehr stehen.
  return zeilen.map((r) => (r.source === MANUAL_SOURCE ? { ...r, tagesDetail: { ...r.tagesDetail, nachtMeldung: undefined } } : r));
}

function herkunftVon(
  zeile: GesundheitsZeile | undefined,
  primaerquelle: string,
  methode?: string | null,
): FeldHerkunft | undefined {
  if (!zeile) return undefined;
  return {
    quelle: zeile.source,
    abweichend: zeile.source !== primaerquelle,
    ...(methode !== undefined ? { methode } : {}),
  };
}

/**
 * Zeilen mehrerer Quellen → eine Zeile pro Tag, feldweise aus der besten
 * verfügbaren Quelle.
 *
 * Drei Eigenschaften, die dabei zwingend sind:
 *
 *  1. Zu jedem Wert steht in `herkunft`, aus welcher Quelle er stammt. Ohne
 *     das sähe ein Polar-Wert auf dem Dashboard exakt aus wie ein Garmin-Wert
 *     — genau die unehrliche Beschriftung, die hier nicht mehr vorkommen darf.
 *  2. Status und Schlafphasen folgen dem Schlafwert, der gewonnen hat, statt
 *     der Basiszeile. Sonst stünde Garmins Phasenaufteilung einer 7.5-h-Nacht
 *     unter den vom Athleten getippten 5 Stunden.
 *  3. Für Ruhepuls und HRV wird der Rückfall nicht in die Vergleichsreihe
 *     gelassen (siehe schuetzeVergleichsreihen).
 *
 * @param rows   Zeilen ALLER Quellen der Kette, beliebige Reihenfolge.
 * @param kette  Quellen nach Priorität, "Manuell" zuerst.
 * @param days   Wie viele Tage (neueste zuerst) zurückkommen.
 */
export function fuehreGesundheitsTageZusammen<T extends GesundheitsZeile>(
  rows: T[],
  kette: string[],
  days: number,
): HealthTag<T>[] {
  const proDatum = new Map<string, T[]>();
  for (const r of rows) {
    const liste = proDatum.get(r.date);
    if (liste) liste.push(r);
    else proDatum.set(r.date, [r]);
  }

  // Absteigend nach Datum, unabhängig davon, wie die Zeilen hereinkamen — die
  // Bezugswahl im Vergleichsschutz hängt daran, dass tage[0] wirklich der
  // neueste Tag ist.
  const datumsListe = [...proDatum.keys()].sort((a, b) => b.localeCompare(a)).slice(0, days);

  // Die Primärquelle des ATHLETEN: die erste Gerätequelle seiner Reihenfolge.
  // Sie ist der Bezug für "abweichend" (siehe FeldHerkunft) — anders als die
  // führende Zeile eines einzelnen Tages ist sie über alle Tage dieselbe, und
  // genau das braucht eine ehrliche Beschriftung.
  const primaerquelle = kette.find((q) => q !== MANUAL_SOURCE) ?? kette[0] ?? "";

  const tage: HealthTag<T>[] = [];
  for (const datum of datumsListe) {
    const zeilen = ohneGemeldeteNacht(sortiereNachQuelle(proDatum.get(datum)!, (r) => r.source, kette));
    // Die Leitzeile ist das führende GERÄT des Tages — sie liefert die
    // übrigen Spalten (id, userId …) und beschriftet die Zeile. Nur wenn es
    // gar kein Gerät gibt, führt die manuelle Zeile; sonst würde ein
    // einzelner getippter Wert die ganze Quelle umbenennen.
    const leit = zeilen.find((r) => r.source !== MANUAL_SOURCE) ?? zeilen[0];

    const sleepRow = ersteMit(zeilen, "sleepHours");
    const endRow = ersteMit(zeilen, "sleepEndAt");
    const rhrRow = ersteMit(zeilen, "restingHr");
    const hrvRow = ersteMit(zeilen, "hrv");
    const bbRow = ersteMit(zeilen, "bodyBattery");
    const weightRow = ersteMit(zeilen, "weightKg");
    const stressRow = ersteMit(zeilen, "stressScore");
    const stepsRow = ersteMit(zeilen, "steps");
    const vo2Row = ersteMit(zeilen, "vo2max");
    const aktivRow = ersteMit(zeilen, "activeKcal");
    const exRow = ersteMit(zeilen, "exerciseMin");
    const fettRow = ersteMit(zeilen, "bodyFatPct");
    const { zeile: detailRow, detail: tagesDetail } = tagesDetailAus(zeilen);
    const fluss = zeilen.reduce<string | null>((bisher, z) => genauererFluss(bisher, z.menstrualFlow), null);
    const morgenRow = ersteMit(zeilen, "morgenCheck");
    // Die Phasen kommen aus der MESSUNG — auch dann, wenn für die DAUER eine
    // von Hand getippte Angabe gewonnen hat.
    //
    // WARUM DAS EINMAL ANDERS WAR: hier stand `sleepRow.source !== MANUAL_SOURCE`,
    // also "sobald die Dauer von Hand kommt, gibt es keine Phasen". Das Argument
    // dahinter ist richtig und gilt weiter — Garmins Aufteilung einer 7.5-h-Nacht
    // unter getippten 5 Stunden wäre widersprüchlich. Nur war die Konsequenz
    // falsch: gelöscht wurde nicht der Widerspruch, sondern die Messung.
    //
    // WAS DAS AN ECHTEN DATEN KOSTETE: der Coach trägt einen im Kontext
    // gelesenen Schlafwert selbst als Selbstauskunft nach (coach.ts, Regel zu
    // log_health_metric). Damit verdrängte an sechs Tagen in Folge eine
    // gerundete Kopie der Messung (5.4 gegen gemessene 5.42) die komplette
    // Nacht: Tief, REM, Leicht, Wach, SpO2, Atmung — alles null, obwohl es in
    // derselben Tabelle stand. Von aussen sah das aus wie "Apple Health liefert
    // keine Schlafdaten", und genau so wurde es gemeldet.
    //
    // Der Widerspruch ist damit nicht verschwiegen, sondern benannt: die
    // Herkunft von sleepDetail trägt die GEMESSENE Dauer (`wert`), und wer die
    // Phasen anzeigt, kann sie danebenstellen, sobald sie abweicht. Die Regel
    // ist die im Projekt übliche — berichten statt wegwerfen.
    const schlafVomGeraet =
      sleepRow && sleepRow.source !== MANUAL_SOURCE
        ? sleepRow
        : zeilen.find((r) => r.source !== MANUAL_SOURCE && (r.sleepDetail != null || r.sleepStatus != null));

    tage.push({
      ...leit,
      date: datum,
      source: leit.source,
      sleepHours: sleepRow?.sleepHours ?? null,
      sleepStatus: schlafVomGeraet?.sleepStatus ?? null,
      sleepDetail: schlafVomGeraet?.sleepDetail ?? null,
      sleepEndAt: endRow?.sleepEndAt ?? null,
      restingHr: rhrRow?.restingHr ?? null,
      // Die Methode folgt dem Wert, nicht der Zeile: gewinnt der von Hand
      // getippte Ruhepuls, gilt auch dessen Herkunft. Sonst stünde ein
      // handgetippter Wert unter dem Etikett "device" und liefe in dieselbe
      // Baseline wie Garmins gerechnete Werte.
      restingHrMethod: rhrRow?.restingHrMethod ?? null,
      hrv: hrvRow?.hrv ?? null,
      bodyBattery: bbRow?.bodyBattery ?? null,
      weightKg: weightRow?.weightKg ?? null,
      stressScore: stressRow?.stressScore ?? null,
      steps: stepsRow?.steps ?? null,
      vo2max: vo2Row?.vo2max ?? null,
      activeKcal: aktivRow?.activeKcal ?? null,
      exerciseMin: exRow?.exerciseMin ?? null,
      bodyFatPct: fettRow?.bodyFatPct ?? null,
      tagesDetail,
      menstrualFlow: fluss,
      morgenCheck: morgenRow?.morgenCheck ?? null,
      herkunft: {
        sleepHours: herkunftVon(sleepRow, primaerquelle),
        // Die Phasen tragen ihre eigene Herkunft, weil sie aus einer anderen
        // Zeile stammen können als die Dauer. `wert` ist die Dauer DIESER
        // Messung — nur damit kann eine Anzeige ehrlich sein, wenn der
        // getippte Wert daneben liegt ("5 h laut dir, gemessen 7.5 h").
        sleepDetail: schlafVomGeraet
          ? {
              quelle: schlafVomGeraet.source,
              abweichend: schlafVomGeraet.source !== primaerquelle,
              wert: schlafVomGeraet.sleepHours,
            }
          : undefined,
        sleepEndAt: herkunftVon(endRow, primaerquelle),
        restingHr: herkunftVon(rhrRow, primaerquelle, rhrRow?.restingHrMethod ?? null),
        hrv: herkunftVon(hrvRow, primaerquelle),
        bodyBattery: herkunftVon(bbRow, primaerquelle),
        weightKg: herkunftVon(weightRow, primaerquelle),
        stressScore: herkunftVon(stressRow, primaerquelle),
        steps: herkunftVon(stepsRow, primaerquelle),
        vo2max: herkunftVon(vo2Row, primaerquelle),
        activeKcal: herkunftVon(aktivRow, primaerquelle),
        exerciseMin: herkunftVon(exRow, primaerquelle),
        bodyFatPct: herkunftVon(fettRow, primaerquelle),
        tagesDetail: herkunftVon(detailRow, primaerquelle),
        // morgenCheck BEWUSST OHNE HERKUNFT: er kommt per Definition vom
        // Athleten selbst. "Muedigkeit 4/5 (laut Manuell)" waere eine
        // Quellenangabe fuer eine Selbstauskunft — also Rauschen.
        //
        // menstrualFlow BEWUSST OHNE HERKUNFT.
        //
        // Die Herkunft traegt den Quellennamen, und der geht bei jedem
        // anderen Feld woertlich in den Prompt (lib/coach.ts, messwerte:
        // `if (q?.abweichend) zusaetze.push(q.quelle)`). Fuer alle uebrigen
        // Felder ist das der bewusst gewaehlte Ehrlichkeitsmechanismus; hier
        // waere es eine Geraetemarke neben einer besonderen Datenkategorie —
        // untersagt durch RF-16 und Abschnitt 3 des Athletinnen-Dokuments,
        // und durch die Sprachregel R-26 ohnehin.
        //
        // Weggelassen statt beim Rendern gefiltert: was nicht existiert, kann
        // keine spaetere Zeile versehentlich ausgeben. `herkunft` ist ein
        // Partial, das Feld darf fehlen.
      },
    });
  }

  return schuetzeVergleichsreihen(tage);
}

/**
 * Sorgt dafür, dass Ruhepuls, HRV und Body Battery je eine in sich
 * vergleichbare Reihe bleiben.
 *
 * BEZUG IST DIE DOMINANTE REIHE DES FENSTERS — die Messung (Quelle, beim
 * Ruhepuls zusätzlich das Verfahren), die im ganzen Fenster die meisten Tage
 * trägt; bei Gleichstand die höherpriorisierte. Jeder Tag, dessen Wert aus
 * einer anderen Messung stammt, wird auf null gesetzt und in der Herkunft als
 * `unterdrueckt` markiert, samt Rohwert für eine ehrliche Anzeige.
 *
 * WARUM NICHT "DER NEUESTE TAG ENTSCHEIDET" (die erste Fassung): das ist der
 * instabilste denkbare Anker. Fehlt der führenden Quelle an EINEM Tag ein Wert,
 * springt der Bezug auf die Zweitquelle, und die gesamte Historie der
 * Erstquelle fällt weg — am Folgetag wieder zurück. An echten Daten gemessen:
 * ein einziger fehlender Tageswert kostete 39 von 40 Ruhepuls-Tagen. Genauso
 * schwer wog die Rückwirkung: /analytics rechnet für JEDEN Tag eine eigene
 * Tagesform mit `healthDays.slice(i)` als Fenster; ein einziger neuer Wert von
 * heute veränderte damit die Punktzahl von vorgestern.
 *
 * Die dominante Reihe ist gegen beides stabil: sie kippt nur, wenn tatsächlich
 * dauerhaft die Quelle gewechselt hat — und dann SOLL die Reihe wechseln.
 *
 * Folge unverändert: eine gemischte Reihe verliert Vergleichstage, statt einen
 * falschen Z-Wert zu erzeugen. Dieselbe sichere Richtung wie in
 * lib/restingHrMethod.ts, nur jetzt auch über Quellen hinweg.
 *
 * Warum HIER und nicht in den vier Rechenmodulen (readiness,
 * analyticsReadiness, overload, alerts): so greift der Schutz für JEDEN
 * Aufrufer, auch für die, die ihre Daten selbst laden — und keiner von ihnen
 * muss die Herkunft kennen. Die Datenbank behält alle Werte; das ist eine
 * reine Lese-Aufbereitung.
 */
function schuetzeVergleichsreihen<T extends GesundheitsZeile>(tage: HealthTag<T>[]): HealthTag<T>[] {
  for (const feld of VERGLEICHSFELDER) {
    // Beim Ruhepuls zählt zusätzlich die Methode: Garmins eigener Wert und
    // unsere Näherung (Tagesminimum der Herzfrequenzkurve) liegen an echten
    // Daten 4-6 bpm auseinander, obwohl sie aus derselben Quelle kommen.
    const signatur = (t: HealthTag<T>): string | null => {
      const h = t.herkunft[feld];
      if (!h) return null;
      return feld === "restingHr" ? `${h.quelle}|${h.methode ?? ""}` : h.quelle;
    };

    // Die dominante Messung bestimmen. Reihenfolge des ersten Auftretens ist
    // die Quellen-Reihenfolge (die Tage sind feldweise nach ihr befüllt), also
    // gewinnt bei Gleichstand automatisch die höherpriorisierte — Map behält
    // die Einfügereihenfolge, und `>` statt `>=` lässt den ersten Eintrag
    // vorn.
    const zaehler = new Map<string, number>();
    for (const tag of tage) {
      if (tag[feld] == null) continue;
      const sig = signatur(tag);
      if (sig == null) continue;
      zaehler.set(sig, (zaehler.get(sig) ?? 0) + 1);
    }
    let bezug: string | null = null;
    let beste = 0;
    for (const [sig, n] of zaehler) {
      if (n > beste) {
        beste = n;
        bezug = sig;
      }
    }
    if (bezug == null) continue;

    for (const tag of tage) {
      const roh = tag[feld];
      if (roh == null || signatur(tag) === bezug) continue;
      if (feld === "restingHr") {
        tag.restingHr = null;
        tag.restingHrMethod = null;
      } else if (feld === "hrv") {
        tag.hrv = null;
      } else {
        tag.bodyBattery = null;
      }
      const h = tag.herkunft[feld];
      if (h) tag.herkunft[feld] = { ...h, unterdrueckt: true, wert: typeof roh === "number" ? roh : null };
    }
  }
  return tage;
}
