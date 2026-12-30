// Ernährungsspeicher: kumuliert alles, was der Athlet per Foto geloggt hat,
// zu Tages- und Wochensummen — und stellt sie dem Bedarf DIESES Tages
// gegenüber.
//
// Datenquelle ist die bestehende meals-Tabelle (jede analysierte Mahlzeit
// steht dort bereits mit kcal/Kohlenhydraten/Protein/Fett). Es braucht also
// KEINE neue Tabelle: der "Speicher" ist eine Aggregation über den Zeitraum.
//
// Zum Bedarf: die App speichert bewusst kein Körpergewicht (siehe CLAUDE.md),
// eine hart codierte Formel wie "6 g Kohlenhydrate pro kg" wäre deshalb frei
// erfunden. Stattdessen leitet der Coach zwei Dinge ab: einen BASISWERT für
// einen ruhigen Tag und — darauf aufbauend — den Bedarf für den konkreten
// heutigen Tag, abhängig davon, was bereits absolviert wurde und was laut
// Plan noch aussteht. Der Tageswert wird neu berechnet, sobald sich das
// Training des Tages ändert (Fingerabdruck `trainingKey`).

import { createHash } from "node:crypto";
import type { NutritionDayTarget, NutritionTargets } from "@/db/schema";
import { bilanzHinweis, wirksameTagesMahlzeiten } from "./mahlzeitenBilanz";
import { renderNaehrstoffe } from "./tagesDetailText";
import { mitSparModell, buildAthleteContext, HEALTH_CONTEXT_DAYS, type Kontexttiefe } from "./coach";
import { routeFuerAthlet } from "./llm/modellWahl";
import { rueckfallModellFuer } from "./llm/modelle";
import { schluesselVorhanden } from "./llm/aufruf";
import { strukturierterAufruf } from "./llm/strukturiert";
import { ladePlanSicht } from "./plan";
import { einheitenAmTag, einheitenText } from "./planner";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getZyklusTage,
  getLatestWeight,
  getLatestGarminSnapshot,
  getMealsForRange,
  getMemoryEntries,
  getRaces,
  getRennserien,
  updateAthleteProfile,
  type SichtOpts,
} from "./repo";
import { quellenAusNamen, quellenDerEinheiten, type Quellen } from "./garminNennung";
import { schritteHeute } from "./geraeteWerte";
import {
  berechneTdee,
  bindeAnBedarf,
  fettfreieMasse,
  KOERPERFETT_FRISCH_TAGE,
  renderTdee,
  type TdeeErgebnis,
  type TdeeNichtBerechenbar,
} from "./tdee";
import { lastDaysZurich, todayIsoZurich, zonenTeile, zurichDayKey } from "./time";
import { ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { ladeBestaetigteWochen } from "./planProtokoll";
import { LAST_ZEILEN } from "./trainingLoad";
import { ladeMahlzeitenFenster } from "./mahlzeitenFenster";
import { offenText, trainingFuerBedarf } from "./bedarfTraining";
import { sportName } from "./einheitBildDaten";
import { istDrinnen } from "./wetterPlausibel";
import { INTERNE_GRUNDLAGEN_KURZ } from "./internesWissen";
import type { Level, Sport } from "./framework";
import { mastersRahmenAusProfil } from "./masters";
import { mastersProteinZiel, PROTEIN_G_PRO_KG } from "./nutritionRules";

export type NutritionTotals = { calories: number; carbs: number; protein: number; fat: number; entries: number };
/**
 * Ein einzelner Eintrag, wie er im Speicher sichtbar wird.
 *
 * Bis hierher zeigte /ernaehrung nur "3 Mahlzeiten, 2625 kcal" — WAS erfasst
 * wurde, stand nirgends. Damit konnte der Athlet eine falsch geschaetzte
 * Portion gar nicht erkennen, und genau das ist der haeufigste Fehler dieser
 * Kette: der Coach schaetzt aus einer Beschreibung, und niemand sieht die
 * Schaetzung. Die Uhrzeit gehoert dazu — ohne sie ist "Spaghetti 1240 kcal"
 * nicht zuzuordnen, und bei zwei aehnlichen Eintraegen sieht es aus wie ein
 * Doppel.
 */
export type MahlzeitEintrag = {
  id: string;
  /** Ortszeit als "HH:MM", nicht als Zeitstempel — die Seite zeigt einen Tag. */
  zeit: string;
  gericht: string;
  quelle: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  /** Klartext der weiteren Naehrwerte einer Tagesbilanz (lib/tagesDetailText.ts), sonst null. */
  naehrstoffe: string | null;
};

export type DayTotals = { date: string; totals: NutritionTotals; eintraege: MahlzeitEintrag[] };

export type NutritionSummary = {
  today: NutritionTotals;
  week: NutritionTotals;
  days: DayTotals[];
  // Basiswerte (ruhiger Tag) — nur noch als Referenz sichtbar.
  baseTargets: NutritionTargets | null;
  // Der tatsächlich geltende Bedarf für heute. Fehlt er, gibt es nur Summen.
  todayTarget: NutritionDayTarget | null;
  // true, wenn Basiswerte existieren, der Tageswert aber fehlt oder zu einem
  // anderen Trainingstag gehört — dann lohnt eine Neuberechnung.
  todayTargetStale: boolean;
  remainingToday: { calories: number; carbs: number; protein: number; fat: number } | null;
  /**
   * Nur gesetzt, wenn heute eine Cronometer-Teilbilanz verworfen wurde
   * (lib/mahlzeitenBilanz.ts) — die Seite MUSS das sagen, sonst sieht der
   * Athlet eine Summe, die zur App-Historie nicht passt, und haelt das Loggen
   * fuer kaputt (genau der gemeldete Fall vom 29.08.).
   */
  bilanzHinweisHeute: string | null;
  /** Woher die heutigen Einheiten stammen, die im Bedarf stecken (lib/garminNennung.ts). Gewicht und Schritte: bedarfKoerperQuellen. */
  quellenHeute: Quellen;
};

const EMPTY: NutritionTotals = { calories: 0, carbs: 0, protein: 0, fat: 0, entries: 0 };

function add(a: NutritionTotals, m: { calories: number; carbs: number; protein: number; fat: number }): NutritionTotals {
  return {
    calories: a.calories + m.calories,
    carbs: a.carbs + m.carbs,
    protein: a.protein + m.protein,
    fat: a.fat + m.fat,
    entries: a.entries + 1,
  };
}

/**
 * Das heutige Training, EINMAL geladen und aufgeloest (lib/bedarfTraining.ts):
 * dieselbe Einheit aus Garmin und Strava zaehlt einmal, und geplant zaehlt nur,
 * was noch offen ist. Text, Fingerabdruck und gerechneter Bedarf lesen alle
 * diese eine Aufloesung — vorher nahm jeder die rohen Zeilen selbst, und der
 * Text an das Modell nannte denselben Lauf zweimal.
 */
async function ladeTrainingHeute(userId: string, sicht: SichtOpts = {}) {
  const heute = todayIsoZurich();
  const profile = await getAthleteProfile(userId);
  const [activities, { plan }] = await Promise.all([getActivities(userId, LAST_ZEILEN, undefined, sicht), ladePlanSicht(userId, profile)]);
  const training = trainingFuerBedarf({
    datum: heute,
    aktivitaeten: activities,
    plan: einheitenAmTag(plan, heute),
    quellenReihenfolge: profile.sourcePriority,
  });
  return { heute, profile, plan, training };
}
type TrainingHeute = Awaited<ReturnType<typeof ladeTrainingHeute>>;

// Beschreibt das Training des heutigen Tages im Klartext — einmal für den
// Prompt, einmal (gehasht) als Erkennungsmerkmal für Änderungen.
export async function describeTrainingToday(userId: string, stand?: TrainingHeute): Promise<{ text: string; key: string }> {
  const { heute: today, plan, training } = stand ?? (await ladeTrainingHeute(userId));
  // ALLE Einheiten des Tages (8.4): der Tagesbedarf ist die Summe. Mit nur
  // der ersten waere er bei einem AM/PM-Tag systematisch zu niedrig — und
  // genau daran haengt die abendliche Naehrstoff-Nachricht.
  const geplantHeute = einheitenAmTag(plan, today);
  const done = training.erledigt;

  const doneText =
    done.length > 0
      ? done
          // Diese Zeile liest auch er (/ernaehrung): der Name der Sportart, nicht «virtual_ride».
          .map((a) => `${a.title} (${sportName(a.type)}${istDrinnen(a.type, a.title) ? " drinnen" : ""}, ${a.distanceKm > 0 ? `${a.distanceKm} km, ` : ""}${a.durationMin} Min${a.avgHr ? `, Ø Puls ${a.avgHr}` : ""})`)
          .join("; ")
      : "bisher nichts absolviert";
  // Nach der ersten Einheit nur noch das, was OFFEN ist: stand hier weiter der
  // ganze Plan, las das Modell den absolvierten Longrun einmal als erledigt und
  // einmal als geplant.
  const planText =
    done.length === 0
      ? `Laut Plan heute vorgesehen: ${einheitenText(plan, today) ?? "keine Einheit im Plan"}.`
      : `Laut Plan heute noch offen: ${offenText(training.offen) ?? "nichts mehr"}.`;

  return {
    text: `Heute bereits absolviert: ${doneText}.\n${planText}`,
    // Der Fingerabdruck enthält bewusst Dauer und Distanz: wird eine geplante
    // Einheit tatsächlich absolviert, ändert sich der Bedarf, und der
    // Tageswert muss neu bestimmt werden. Die ZUSAMMENGEFUEHRTEN Einheiten:
    // kommt die Strava-Kopie eines Garmin-Laufs nach, aendert sich am Bedarf
    // nichts, und dafuer soll auch kein neuer Modellaufruf laufen.
    key: createHash("sha256")
      // ALLE geplanten Titel des Tages in den Fingerabdruck: wird die zweite
      // Einheit hinzugefuegt oder gestrichen, aendert sich der Tagesbedarf.
      .update(
        JSON.stringify({
          today,
          done: done.map((a) => [a.id, a.durationMin, a.distanceKm]),
          planned: geplantHeute.map((p) => p.title),
          offen: training.offen.map((p) => p.title),
        }),
      )
      .digest("hex")
      .slice(0, 16),
  };
}

/** "HH:MM" in Zurich — dieselbe Zone, in der die Tage geschnitten werden. */
function uhrzeit(d: Date): string {
  const t = zonenTeile(d, null);
  return `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

/**
 * `sicht`: die Sichtgrenze der Seite (lib/sichtgrenze.ts). Mit ihr zaehlt nur
 * Training bis zur Grenze — ein Tagesbedarf aus dem Training von heute stuende
 * sonst fuer jemanden da, dem die App den Stand von damals zeigt.
 */
export async function getNutritionSummary(userId: string, opts: { sicht?: SichtOpts } = {}): Promise<NutritionSummary> {
  const { days: dayKeys, start, end } = lastDaysZurich(7);

  const [profile, meals, training] = await Promise.all([
    getAthleteProfile(userId),
    getMealsForRange(userId, start, end),
    ladeTrainingHeute(userId, opts.sicht).then(async (stand) => ({
      ...(await describeTrainingToday(userId, stand)),
      quellen: quellenDerEinheiten(stand.training.erledigt),
    })),
  ]);

  // DOPPELZAEHLUNG VERHINDERN — pro Tag aufgeloest ueber die EINE Regel in
  // lib/mahlzeitenBilanz.ts: eine externe Tagesbilanz (Cronometer) ersetzt die
  // Einzeleintraege nur, wenn sie plausibel der ganze Tag ist. Eine Teilbilanz
  // (594 kcal neben ~2'900 einzeln erfassten, 29.08.) verdraengte hier vorher
  // alles — die Seite zeigte 594 kcal, der Athlet hielt das Loggen fuer kaputt,
  // und der Coach trug dieselben Mahlzeiten mehrfach neu ein.
  const proTag = new Map<string, typeof meals>();
  for (const m of meals) {
    const day = zurichDayKey(new Date(m.createdAt));
    const liste = proTag.get(day) ?? [];
    liste.push(m);
    proTag.set(day, liste);
  }

  const todayKey = dayKeys[dayKeys.length - 1];
  const byDay = new Map<string, NutritionTotals>(dayKeys.map((d) => [d, { ...EMPTY }]));
  // Dieselbe Aufloesung wie die Summe, damit Liste und Summe nicht auseinander
  // laufen koennen: gezeigt wird genau das, was auch gezaehlt wurde. An einem
  // Tag mit gueltiger Cronometer-Tagesbilanz steht deshalb EIN Eintrag, nicht
  // die verdraengten Einzelfotos.
  const eintraegeProTag = new Map<string, MahlzeitEintrag[]>(dayKeys.map((d) => [d, []]));
  let week = { ...EMPTY };
  let bilanzHinweisHeute: string | null = null;
  for (const [day, liste] of proTag) {
    const aufloesung = wirksameTagesMahlzeiten(liste);
    if (day === todayKey) bilanzHinweisHeute = bilanzHinweis(aufloesung);
    for (const m of aufloesung.wirksam) {
      byDay.set(day, add(byDay.get(day) ?? { ...EMPTY }, m));
      week = add(week, m);
      const liste2 = eintraegeProTag.get(day);
      if (liste2) {
        liste2.push({
          id: m.id,
          zeit: uhrzeit(new Date(m.createdAt)),
          gericht: m.dish,
          quelle: m.source,
          calories: m.calories,
          carbs: m.carbs,
          protein: m.protein,
          fat: m.fat,
          naehrstoffe: renderNaehrstoffe(m.naehrstoffe) || null,
        });
      }
    }
  }
  const today = byDay.get(todayKey) ?? { ...EMPTY };
  const baseTargets = profile.nutritionTargets ?? null;
  const storedDay = baseTargets?.day ?? null;
  const dayIsCurrent = storedDay != null && storedDay.date === todayKey && storedDay.trainingKey === training.key;
  const todayTarget = dayIsCurrent ? storedDay : null;

  return {
    today,
    week,
    days: [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, totals]) => ({
        date,
        totals,
        eintraege: (eintraegeProTag.get(date) ?? []).sort((x, y) => x.zeit.localeCompare(y.zeit)),
      })),
    baseTargets,
    todayTarget,
    todayTargetStale: Boolean(baseTargets) && !dayIsCurrent,
    remainingToday: todayTarget
      ? {
          calories: Math.round(todayTarget.calories - today.calories),
          carbs: Math.round(todayTarget.carbs - today.carbs),
          protein: Math.round(todayTarget.protein - today.protein),
          fat: Math.round(todayTarget.fat - today.fat),
        }
      : null,
    bilanzHinweisHeute,
    quellenHeute: training.quellen,
  };
}

const TARGETS_SCHEMA = {
  type: "object",
  properties: {
    base: {
      type: "object",
      description: "Bedarf an einem ruhigen Tag ohne nennenswertes Training.",
      properties: {
        calories: { type: "integer" },
        carbs: { type: "integer" },
        protein: { type: "integer" },
        fat: { type: "integer" },
        rationale: { type: "string", description: "1-2 Sätze mit Bezug auf Sportart, Umfang und Ziel." },
      },
      required: ["calories", "carbs", "protein", "fat", "rationale"],
      additionalProperties: false,
    },
    today: {
      type: "object",
      description: "Bedarf für HEUTE, abgeleitet aus dem bereits absolvierten und dem noch ausstehenden Training.",
      properties: {
        calories: { type: "integer" },
        carbs: { type: "integer" },
        protein: { type: "integer" },
        fat: { type: "integer" },
        rationale: {
          type: "string",
          description:
            "2-3 Sätze, direkt an den Athleten (Du-Form): warum heute mehr oder weniger als an einem ruhigen Tag, und WANN er was essen sollte (vor/nach der noch ausstehenden Einheit).",
        },
      },
      required: ["calories", "carbs", "protein", "fat", "rationale"],
      additionalProperties: false,
    },
  },
  required: ["base", "today"],
  additionalProperties: false,
} as const;

const DAY_ONLY_SCHEMA = {
  type: "object",
  properties: TARGETS_SCHEMA.properties.today.properties,
  required: TARGETS_SCHEMA.properties.today.required,
  additionalProperties: false,
} as const;

// Das Gewicht wird NICHT mehr pauschal als unbekannt erklärt: es steht im
// Athletenkontext, sobald eines vorliegt (Waage über Apple Health/WHOOP oder
// vom Coach per log_health_metric eingetragen). Vorher stand hier eine harte
// Behauptung, die eine vorhandene Zahl überstimmt hätte — und damit genau die
// g/kg-Richtwerte blockiert, für die das Feld angelegt wurde.
const SYSTEM =
  "Du bist Sporternährungsberater. Der Tagesbedarf eines Ausdauersportlers schwankt stark: ein Ruhetag und ein Tag mit 60 km Rad oder einem Longrun brauchen deutlich unterschiedliche Mengen, vor allem an Kohlenhydraten. " +
  // 6.5: der Kalorienwert wird GERECHNET, nicht geschaetzt. Steht er im
  // Kontext, ist er verbindlich — das ist der Kern des Bugfixes. Ohne diesen
  // Satz wuerde das Modell weiterhin frei schaetzen und die gerechnete Zahl
  // bestenfalls als Anregung behandeln.
  "WICHTIG: Steht unter <bedarf> ein gerechneter Tagesbedarf, ist dieser VERBINDLICH — er kommt aus dem Grundumsatz (Cunningham aus der fettfreien Masse, sonst Mifflin-St Jeor) plus den gemessenen oder MET-geschätzten Einheiten, nicht aus einer Schätzung. Verteile diese Kalorien auf die Makros, statt eine eigene Summe zu bilden. " +
  "Die üblichen g/kg-Spannen für Kohlenhydrate sind Richtwerte für hochvolumige Tage; an einem moderaten Tag liegst du am unteren Rand oder darunter. Protein hältst du bei mindestens 1.6 g/kg, Fett bei mindestens 0.8 g/kg, den Rest tragen die Kohlenhydrate. " +
  "Steht dort KEIN gerechneter Bedarf, sag in der Begründung ehrlich, dass die Angabe geschätzt ist und welche Angabe dafür fehlt. Lieber ein ehrlicher Richtwert als eine Scheingenauigkeit. " +
  INTERNE_GRUNDLAGEN_KURZ;

/**
 * Der gerechnete Tagesbedarf (Abschnitt 6.5, R-36).
 *
 * Sammelt die Eingaben aus drei Quellen: Koerperdaten aus dem Profil, Gewicht
 * und Schrittzahl aus den Geraetedaten, und die Einheiten des Tages —
 * absolvierte UND noch geplante, weil der Bedarf fuer den GANZEN Tag gilt.
 */
export async function tdeeFuerHeute(userId: string, stand?: TrainingHeute): Promise<TdeeErgebnis | TdeeNichtBerechenbar> {
  const [{ heute, profile, training }, healthDays, snapRow, letztesGewicht] = await Promise.all([
    stand ?? ladeTrainingHeute(userId),
    getHealthMetrics(userId, 30),
    getLatestGarminSnapshot(userId),
    getLatestWeight(userId),
  ]);

  // Gewicht: der jüngste vorhandene Wert, nicht zwingend der von heute — eine
  // Waage wird nicht täglich benutzt, und das Gewicht ändert sich langsam.
  //
  // OHNE JEDE GRENZE als Rückfall, wenn der Aufruf oben keinen liefert.
  //
  // getHealthMetrics(…, 30) ist eine ZEILEN-Grenze, keine Datumsgrenze: es
  // kommen die 30 neuesten Zeilen je Quelle. Bei einem Athleten mit Uhr gibt
  // es für jeden Tag eine Zeile (Schlaf, Puls) — ein bei der Registrierung
  // erfasstes Gewicht rutscht damit nach 30 Tagen aus dem Ergebnis, und er
  // stand wieder bei "Bedarf nicht berechenbar", obwohl er den Wert angegeben
  // hatte. Am echten Fall nachgestellt: 60 Tage Garmin-Daten plus ein 90 Tage
  // altes Gewicht -> im 30er-Aufruf nicht enthalten.
  //
  // Ein Monate altes Gewicht ist für den Grundumsatz deutlich besser als gar
  // keines (Mifflin reagiert schwach darauf), und wie alt es ist, steht in
  // den Annahmen.
  const gewicht = healthDays.find((h) => h.weightKg != null)?.weightKg ?? letztesGewicht?.weightKg ?? null;
  const gewichtAlter =
    healthDays.some((h) => h.weightKg != null) ? 0 : (letztesGewicht?.tageAlt ?? 0);
  const snap = (snapRow?.payload ?? null) as { steps?: number | null; date?: string } | null;
  // Schritte nur vom HEUTIGEN Tag — ein gestriger Zähler würde eine
  // Alltagsaktivität behaupten, die heute so nicht stattgefunden hat.
  // Quellen-agnostisch über lib/geraeteWerte.ts (Garmin-Schnappschuss, sonst
  // health_metrics/Apple): für einen Athleten ohne Garmin war die PAL-Stufe
  // sonst immer der mittlere Richtwert, obwohl sein iPhone Schritte liefert.
  const schritte =
    schritteHeute(snapRow ? { date: snapRow.date, steps: snap?.steps ?? null } : null, heute, healthDays)?.wert ?? null;

  // Absolvierte Einheiten von heute plus alles, was laut Plan noch aussteht —
  // aufgeloest in lib/bedarfTraining.ts. Was die Uhr gemessen hat, schlaegt
  // dort jede MET-Schaetzung (an 25 echten Einheiten lag die Schaetzung im
  // Mittel 34 % daneben, siehe lib/tdee.ts), dieselbe Einheit aus zwei
  // Quellen zaehlt einmal, und ihre Schritte stehen dabei, damit die
  // Alltagsstufe sie nicht ein zweites Mal zaehlt.
  const { einheiten, ohneDauer } = training;
  // Frische Koerperfettmessung -> Grundumsatz aus der fettfreien Masse
  // (lib/tdee.ts, fettfreieMasse). healthDays reicht dafuer: 30 Zeilen je
  // Quelle decken die 30-Tage-Frist mindestens ab.
  const ffm = fettfreieMasse(healthDays, heute, gewicht);

  const ergebnis = berechneTdee({
    gewichtKg: gewicht,
    groesseCm: profile.heightCm ?? null,
    geburtsjahr: profile.birthYear ?? null,
    geschlecht: profile.sex ?? null,
    schritte,
    einheiten,
    fettfreieMasse: ffm,
  });
  // Eine Messung, die es gibt, aber zu alt ist, bleibt nicht still liegen.
  const letzteFettmessung = healthDays.find((h) => h.bodyFatPct != null)?.date ?? null;
  if (ergebnis.kcal != null && ffm == null && letzteFettmessung != null) {
    ergebnis.annahmen.push(
      `Körperfett zuletzt am ${letzteFettmessung} gemessen — älter als ${KOERPERFETT_FRISCH_TAGE} Tage, Grundumsatz deshalb nach Mifflin-St Jeor`,
    );
  }
  // Eine Einheit ohne erkennbare Dauer faellt aus der Rechnung. Das MUSS
  // sichtbar sein: sonst ist der Bedarf zu niedrig, und niemand merkt warum.
  if (ergebnis.kcal != null && ohneDauer.length > 0) {
    ergebnis.annahmen.push(
      `Ohne Dauerangabe im Plan und daher nicht eingerechnet: ${ohneDauer.join(", ")} — der Bedarf ist dadurch eher zu niedrig`,
    );
  }
  // Ein altes Gewicht ist besser als keines, darf aber nicht als aktueller
  // Messwert durchgehen. Ab etwa zwei Monaten lohnt eine Nachfrage.
  if (ergebnis.kcal != null && gewichtAlter > 30) {
    ergebnis.annahmen.push(
      `Gewicht ist ${gewichtAlter} Tage alt (${letztesGewicht?.date}) — bei grösserer Veränderung stimmt der Grundumsatz nicht mehr`,
    );
  }
  if (ergebnis.kcal != null) ergebnis.gewichtKg = gewicht;
  return ergebnis;
}

/**
 * Woher Gewicht, Koerperfett und Schritte im Bedarf stammen — dieselben
 * Eingaben wie in tdeeFuerHeute, damit /ernaehrung die Geraete nennt, die in
 * der Zahl stecken (lib/garminNennung.ts).
 */
export async function bedarfKoerperQuellen(userId: string, sicht: SichtOpts = {}): Promise<Quellen> {
  const heute = todayIsoZurich();
  const [healthDays, snapRow, letztesGewicht] = await Promise.all([
    getHealthMetrics(userId, 30, undefined, undefined, sicht),
    getLatestGarminSnapshot(userId, sicht),
    getLatestWeight(userId, sicht),
  ]);
  const gewicht = healthDays.find((h) => h.weightKg != null);
  const koerperfett = healthDays.find((h) => h.bodyFatPct != null);
  const snap = (snapRow?.payload ?? null) as { steps?: number | null } | null;
  return quellenAusNamen([
    gewicht ? (gewicht.herkunft?.weightKg?.quelle ?? gewicht.source) : letztesGewicht?.quelle,
    koerperfett ? (koerperfett.herkunft?.bodyFatPct?.quelle ?? koerperfett.source) : null,
    schritteHeute(snapRow ? { date: snapRow.date, steps: snap?.steps ?? null } : null, heute, healthDays)?.quelle,
  ]);
}

/**
 * Ab 45 in einer Ausdauersportart (R-83 Punkt 4): Protein FIX am oberen Ende — das
 * Tagesziel 2.0 g/kg, auf 3-4 Mahlzeiten verteilt (anabole Resistenz).
 *
 * Das Modell der Ziele kennt nur "mindestens 1.6 g/kg", und ein gespeichertes Ziel geht
 * in Wochen-Essplan, Hinweisen und Chat der Masters-Regel vor (lib/essplanGrundlage.ts,
 * lib/nutritionRules.ts). Ohne diesen Schritt kam die Regel bei jedem Konto mit Zielen
 * nie an (Pruefer-Befund 11.11.2026). Also hebt der Code das Protein der ERZEUGTEN Ziele
 * an; die Kalorien bleiben (gerechnet), die Kohlenhydrate tragen die Differenz. Ein Ziel,
 * das der Athlet selbst setzt (Werkzeug), fasst das nicht an.
 */
export function mitMastersProtein<T extends { calories: number; carbs: number; protein: number; fat: number }>(
  werte: T,
  gewichtKg: number | null | undefined,
  masters: boolean,
  /** Das Basisziel hat der Coach im Chat gesetzt (NutritionTargets.proteinGesetzt): dann gilt es. */
  gesetzt = false,
): { werte: T; zusatz: string } {
  const ziel = mastersProteinZiel({ ziel: werte.protein, gewichtKg, masters, gesetzt });
  if (ziel == null) return { werte, zusatz: "" };
  const mehr = ziel - werte.protein;
  return {
    werte: { ...werte, protein: ziel, carbs: Math.max(0, Math.round(werte.carbs - mehr)) },
    zusatz: ` Ab 45 gilt für Protein das obere Ende (${PROTEIN_G_PRO_KG.max.toFixed(1)} g/kg), verteilt auf 3–4 Mahlzeiten — die Kohlenhydrate tragen den Rest.`,
  };
}

/** Ist das Profil ein Masters-Profil (R-83: ab 45 in einer Ausdauersportart)? Das Level spielt dafuer keine Rolle. */
function istMastersProfil(p: { birthYear?: number | null; sport?: string | null; level: string; weeklyGoalHours?: number | null }): boolean {
  return mastersRahmenAusProfil({ birthYear: p.birthYear, sport: p.sport as Sport | null, level: p.level as Level, weeklyGoalHours: p.weeklyGoalHours }) != null;
}

/** Der gerechnete Bedarf als Prompt-Block. Fehlt er, wird das ehrlich gesagt. */
function bedarfBlock(t: TdeeErgebnis | TdeeNichtBerechenbar): string {
  if (t.kcal == null) return `<bedarf>\nNicht berechenbar. ${t.hinweis}\n</bedarf>`;
  return (
    `<bedarf>\nGerechneter Tagesbedarf (Abschnitt 6.5, verbindlich): ${renderTdee(t)}\n` +
    `Herleitung: ${t.herleitung}\n` +
    `Nimm ${t.kcal} kcal als Zielwert für HEUTE und verteile sie auf die Makros.\n</bedarf>`
  );
}

/**
 * Bindet einen Modellvorschlag an den gerechneten Bedarf (lib/tdee.ts,
 * bindeAnBedarf): die Makros wie bisher nach der 6.5-Konsistenzregel, und
 * jetzt auch die genannte Kalorienzahl selbst — sie ist die Zahl, die der
 * Athlet auf /ernaehrung sieht, und die wurde bisher gar nicht verglichen.
 */
export function angleichen(
  werte: { calories: number; carbs: number; protein: number; fat: number },
  tdee: TdeeErgebnis | TdeeNichtBerechenbar,
): { werte: { calories: number; carbs: number; protein: number; fat: number }; zusatz: string } {
  if (tdee.kcal == null) return { werte, zusatz: "" };
  const k = bindeAnBedarf(werte, tdee.kcal, null);
  if (!k.angepasst) return { werte, zusatz: "" };
  return { werte: k.makros, zusatz: ` ${k.hinweis}` };
}


/**
 * Der Athletenkontext fuer die Naehrwertziele — und fuer den Wochen-
 * Ernaehrungsplan (lib/essplanErstellen.ts), damit beide aus DERSELBEN
 * Zusammenstellung planen statt aus zwei, die auseinanderlaufen koennen.
 *
 * `tiefe` kommt vom AUFRUFER, weil sie am gewaehlten Modell haengt
 * (kontextVollFuer). Sie fehlte hier als einziger von neun compact-Aufrufern:
 * ohne sie greift die Vorgabe "knapp", und die Ziele entstuenden aus 3
 * Aktivitaeten und 3 Gesundheitstagen — auch dann, wenn ein guenstiges
 * Modell den vollen Kontext ohnehin bezahlt bekaeme.
 */
export async function buildContext(userId: string, tiefe: Kontexttiefe): Promise<string> {
  const profile = await getAthleteProfile(userId);
  const [activities, healthDays, races, memory, zyklusTage, rennserien, krankheitsVorher, bestaetigteWochen] = await Promise.all([
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getZyklusTage(userId),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(userId),
    ladeKrankheitsVorgeschichte(userId),
    ladeBestaetigteWochen(userId, todayIsoZurich()),
  ]);
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase } = await ladePlanSicht(userId, profile);
  const { fenster: mahlzeitenFenster } = await ladeMahlzeitenFenster(userId);
  return buildAthleteContext({
    eigenePrognose: null /* bewusst weggelassen: Ernaehrungsziele, Wettkampfzeiten spielen keine Rolle */,
    // Ohne das Fenster ist die Domaene "energie" des REDs-Screenings blind,
    // und genau dieses Urteil traegt die Progressionssperre (6.1-6.3).
    mahlzeitenFenster,
    profile,
    memory,
    activities,
    healthDays,
    krankheitsVorher,
    zyklusTage,
    races,
    rennserien,
    bestaetigteWochen,
    plan,
    roughPlan,
    macroOutlook,
    planIsCustom: isCustom,
    planSource: source,
    tiefe,
    planRoughIsCustom: roughIsCustom,
    currentPhase,
    compact: true,
  });
}

type NutritionWerte = { calories: number; carbs: number; protein: number; fat: number };

/**
 * Sind die Werte ueberhaupt plausibel? Das JSON-Schema erzwingt nur die FORM
 * (vier Zahlen), nicht die Vernunft — ein Modell koennte 200 oder 12000 kcal
 * liefern und das Schema waere erfuellt. Ohne diese Pruefung waere der Einsatz
 * des guenstigen Modells reines Hoffen; mit ihr faellt ein Fehlgriff auf und
 * wird mit dem starken Modell wiederholt.
 *
 * Grenzen bewusst weit: hier soll Unsinn abgefangen werden, nicht fachlich
 * feinjustiert werden. Dazu die Gegenprobe ueber die Brennwerte (KH und
 * Protein je 4 kcal/g, Fett 9) — die Makros muessen ungefaehr die Kalorien
 * ergeben, sonst passen Zahl und Aufteilung nicht zusammen.
 */
function sindNaehrwerteplausibel(w: { calories: number; carbs: number; protein: number; fat: number }): boolean {
  const { calories, carbs, protein, fat } = w;
  if (![calories, carbs, protein, fat].every((z) => typeof z === "number" && Number.isFinite(z) && z >= 0)) return false;
  if (calories < 1200 || calories > 8000) return false;
  if (carbs < 50 || carbs > 1500) return false;
  if (protein < 30 || protein > 500) return false;
  if (fat < 20 || fat > 400) return false;
  const ausMakros = carbs * 4 + protein * 4 + fat * 9;
  return Math.abs(ausMakros - calories) <= calories * 0.35;
}

// Erstberechnung: Basiswert für einen ruhigen Tag UND der Bedarf für heute,
// in einem einzigen Aufruf.
export async function deriveNutritionTargets(userId: string): Promise<NutritionTargets | null> {

  try {
    // Das Routing zuerst: buildContext braucht die Tiefe, und die haengt am
    // gewaehlten Modell.
    const routing = await routeFuerAthlet(userId, "profile_update", undefined, { fremdErlaubt: true });
    // Am gewaehlten Modell statt pauschal ANTHROPIC_API_KEY — siehe watchStepGen.
    if (!schluesselVorhanden(routing.model)) return null;
    // Das Training EINMAL laden — Text, Fingerabdruck und gerechneter Bedarf
    // lesen dieselbe Aufloesung (ladeTrainingHeute).
    const stand = await ladeTrainingHeute(userId);
    const [context, training, tdee] = await Promise.all([
      buildContext(userId, routing.kontextVoll ? "voll" : "knapp"),
      describeTrainingToday(userId, stand),
      tdeeFuerHeute(userId, stand),
    ]);
    // Guenstiges Modell mit Netz: Naehrwertziele sind schema-gebunden und die
    // Zahlen sind maschinell auf Plausibilitaet pruefbar. Faellt die Pruefung
    // durch, laeuft derselbe Aufruf mit dem starken Modell — der Athlet sieht
    // also nie schlechtere Werte, nur seltener teurere.
    const response = await mitSparModell(
      // stark = Gegenmodell statt SONNET — siehe lib/watchStepGen.ts, gleicher Review-Befund.
      { guenstig: routing.model, stark: rueckfallModellFuer(routing.model) ?? routing.model },
      (model) =>
        strukturierterAufruf({
          userId,
          label: "ernaehrungsziele",
          model,
          // Schema-gebundene Ausgabe: abgeschnitten heisst unparsbar, nicht
          // "etwas kuerzer". Reasoning-/Denk-Tokens zaehlen gegen dasselbe
          // Budget: bei GLM das Pflicht-Reasoning, und bei einem manuellen
          // Anthropic-Not-Schalter denkt Sonnet 5 hier adaptiv, weil dieser
          // Aufruf — anders als watchStepGen — kein thinking-Feld setzt.
          // Aus dem Routing mit 3000 als Untergrenze (Review-Befund 27.08.:
          // das geroutete Budget hatte hier keinen Leser — bei GLM zaehlt
          // das Pflicht-Reasoning gegen dieselbe Grenze).
          maxTokens: Math.max(routing.maxTokens, 3000),
          system: SYSTEM,
          schema: TARGETS_SCHEMA,
          inhalt: [
            {
              art: "text",
              text:
                `<athlete_context>\n${context}\n</athlete_context>\n\n<heute>\n${training.text}\n</heute>\n\n` +
                `${bedarfBlock(tdee)}\n\nLeite den Basisbedarf (ruhiger Tag) und den Bedarf für heute ab.`,
            },
          ],
        }),
      (r) => {
        const t = r.text;
        if (!t) return false;
        try {
          const p = JSON.parse(t) as { base?: NutritionWerte; today?: NutritionWerte };
          return Boolean(p.base && p.today) && sindNaehrwerteplausibel(p.base!) && sindNaehrwerteplausibel(p.today!);
        } catch {
          return false;
        }
      },
      `deriveNutritionTargets(${userId})`,
    );
    const text = response.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as {
      base: { calories: number; carbs: number; protein: number; fat: number; rationale: string };
      today: { calories: number; carbs: number; protein: number; fat: number; rationale: string };
    };
    // 6.5-Konsistenzregel: das Modell darf die g/kg-Vorgaben nicht unabhaengig
    // vom gerechneten Bedarf ausgeben. Weicht seine Summe zu weit ab, wird
    // ueber die Kohlenhydrate nachjustiert — und der Athlet erfaehrt es.
    // R-83 Punkt 4 vor der Bindung an den Bedarf: das Protein steht, die Kohlenhydrate tragen den Rest.
    const masters = istMastersProfil(stand.profile);
    const gewichtKg = tdee.kcal != null ? tdee.gewichtKg : null;
    const basisM = mitMastersProtein(parsed.base, gewichtKg, masters);
    const heuteM = mitMastersProtein(parsed.today, gewichtKg, masters);
    const heuteGeprueft = angleichen(heuteM.werte, tdee);
    const targets: NutritionTargets = {
      ...basisM.werte,
      rationale: parsed.base.rationale + basisM.zusatz,
      day: {
        ...heuteM.werte,
        ...heuteGeprueft.werte,
        rationale: parsed.today.rationale + heuteM.zusatz + heuteGeprueft.zusatz,
        date: todayIsoZurich(),
        trainingSummary: training.text,
        trainingKey: training.key,
      },
    };
    await updateAthleteProfile(userId, { nutritionTargets: targets });
    return targets;
  } catch (err) {
    console.error(`deriveNutritionTargets fehlgeschlagen für User ${userId}:`, err);
    return null;
  }
}

// Nur den Tagesbedarf neu bestimmen — läuft, sobald sich das Training des
// Tages geändert hat (neue Einheit absolviert, Plan angepasst) oder ein neuer
// Tag begonnen hat. Deutlich billiger als die Erstberechnung.
export async function refreshDailyNutritionTarget(userId: string): Promise<NutritionDayTarget | null> {

  const profile = await getAthleteProfile(userId);
  const base = profile.nutritionTargets;
  // Ohne Basiswerte gibt es nichts abzuleiten — dann ist die Erstberechnung
  // dran (der Athlet hat sie noch nie angefordert).
  if (!base?.calories) return null;

  try {
    const routing = await routeFuerAthlet(userId, "profile_update", undefined, { fremdErlaubt: true });
    if (!schluesselVorhanden(routing.model)) return null;
    const stand = await ladeTrainingHeute(userId);
    const [context, training] = await Promise.all([
      buildContext(userId, routing.kontextVoll ? "voll" : "knapp"),
      describeTrainingToday(userId, stand),
    ]);
    if (base.day?.date === todayIsoZurich() && base.day.trainingKey === training.key) return base.day;
    // Erst NACH dem Frische-Kurzschluss rechnen: an einem unveraenderten Tag
    // spart das drei Datenbankabfragen, die niemand liest.
    const tdee = await tdeeFuerHeute(userId, stand);

    const response = await mitSparModell(
      // stark = Gegenmodell statt SONNET — siehe lib/watchStepGen.ts, gleicher Review-Befund.
      { guenstig: routing.model, stark: rueckfallModellFuer(routing.model) ?? routing.model },
      (model) =>
        strukturierterAufruf({
          userId,
          label: "ernaehrungsziele",
          model,
          // siehe oben — schema-gebunden, Reasoning zaehlt mit.
          maxTokens: Math.max(routing.maxTokens, 3000),
          system: SYSTEM,
          schema: DAY_ONLY_SCHEMA,
          inhalt: [
            {
              art: "text",
              text:
                `<athlete_context>\n${context}\n</athlete_context>\n\n<heute>\n${training.text}\n</heute>\n\n` +
                `${bedarfBlock(tdee)}\n\n` +
                `Basisbedarf an einem ruhigen Tag: ${base.calories} kcal, ${base.carbs} g Kohlenhydrate, ${base.protein} g Protein, ${base.fat} g Fett.\n` +
                "Wie sieht der Bedarf HEUTE aus?",
            },
          ],
        }),
      (r) => {
        const t = r.text;
        if (!t) return false;
        try {
          return sindNaehrwerteplausibel(JSON.parse(t) as NutritionWerte);
        } catch {
          return false;
        }
      },
      `refreshDailyNutritionTarget(${userId})`,
    );
    const text = response.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as { calories: number; carbs: number; protein: number; fat: number; rationale: string };
    // R-83 Punkt 4, wie in deriveNutritionTargets — ausser der Coach hat das Protein im Chat gesetzt.
    const heuteM = mitMastersProtein(parsed, tdee.kcal != null ? tdee.gewichtKg : null, istMastersProfil(profile), base.proteinGesetzt === true);
    const geprueft = angleichen(heuteM.werte, tdee);
    const day: NutritionDayTarget = {
      ...heuteM.werte,
      ...geprueft.werte,
      rationale: parsed.rationale + heuteM.zusatz + geprueft.zusatz,
      date: todayIsoZurich(),
      trainingSummary: training.text,
      trainingKey: training.key,
    };
    await updateAthleteProfile(userId, { nutritionTargets: { ...base, day } });
    return day;
  } catch (err) {
    console.error(`refreshDailyNutritionTarget fehlgeschlagen für User ${userId}:`, err);
    return null;
  }
}
