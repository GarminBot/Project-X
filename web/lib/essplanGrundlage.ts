// Was fuer den Wochen-Ernaehrungsplan GERECHNET wird, bevor das Modell plant.
//
// Drei Kennzahlen je Tag, alle aus bestehenden Rechnungen — keine neue Formel:
//   - Energiebedarf: berechneTdee (lib/tdee.ts, Grundumsatz plus MET der
//     geplanten Einheiten), derselbe Weg wie der Tagesbedarf auf /ernaehrung —
//     auch beim Grundumsatz: mit frischer Koerperfettmessung Cunningham aus
//     der fettfreien Masse, sonst Mifflin-St Jeor.
//   - Trinkmenge: tagesFluessigkeit (lib/hydration.ts), Basis je kg plus
//     Zuschlag je Einheit. Ohne Wetter — fuer die kommenden Tage gibt es keins,
//     der Zuschlag faellt dann auf die unterste Stufe (so steht es dort).
//   - Proteinziel: das aus den Ernaehrungszielen, sonst 1.8 g je kg (Mitte der
//     Spanne 1.6-2.0 aus lib/nutritionRules.ts); ab 45 in einer Ausdauersportart
//     2.0 g je kg, das obere Ende (R-83 Punkt 4, proteinZielAus).
//
// Das Training der sieben Tage kommt aus ladePlanSicht — der EINEN Aufloesung
// (CLAUDE.md, Regel 2). Der Plan, den der Athlet auf /plan sieht, ist der, fuer
// den gegessen wird.
//
// Fehlt eine Angabe (Gewicht, Groesse, Geburtsjahr), wird NICHT geraten: die
// Zahl bleibt leer, und `fehlend` sagt, warum.

import { slotLabel, type EssplanGrundlage } from "@/db/schema";
import { berechneTdee, fettfreieMasse, type TdeeEinheit } from "./tdee";
import { tagesFluessigkeit } from "./hydration";
import { dauerAusText, mastersProteinZiel, PROTEIN_G_PRO_KG } from "./nutritionRules";
import { ladePlanSicht } from "./plan";
import { getActivities, getHealthMetrics, getLatestWeight, type AthleteProfile } from "./repo";
import { quellenAusNamen, quellenDerEinheiten, quellenDerTage, vereineQuellen } from "./garminNennung";
import { lesePersonen, planZeitraum, stehtFuerWettkampf } from "./essplan";
import { mastersRahmenAusProfil } from "./masters";
import type { Level, Sport } from "./framework";

/** Ein Ruhetag im Plan: Dauer 0 oder so betitelt. */
function istRuhe(p: { title: string; durationMin?: number | null }): boolean {
  return p.durationMin === 0 || /^(ruhetag|ruhe|frei|pause)\b/i.test(p.title.trim());
}

const PROTEIN_MITTE = (PROTEIN_G_PRO_KG.min + PROTEIN_G_PRO_KG.max) / 2;

/**
 * Das Proteinziel des Wochenplans: das aus den Ernaehrungszielen, sonst je kg
 * Koerpergewicht — die Mitte der Spanne, ab 45 in einer Ausdauersportart das obere
 * Ende (R-83 Punkt 4, anabole Resistenz), auf 5 g gerundet: eine Zahl wie 131 g
 * taeuschte eine Genauigkeit vor, die eine g/kg-Spanne nicht hat.
 */
export function proteinZielAus(a: { ausZielen: unknown; gewicht: number | null; masters: boolean; gesetzt?: boolean }): { proteinZielG: number | null; proteinHerkunft: string } {
  // Ab 45 traegt ein ERZEUGTES Ziel unter dem oberen Ende die Regel nicht (R-83 Punkt 4,
  // mastersProteinZiel) — dann gilt die Rechnung unten. Ein im Chat gesetztes gilt.
  const ziel = typeof a.ausZielen === "number" && a.ausZielen > 0 ? a.ausZielen : null;
  const anheben = mastersProteinZiel({ ziel, gewichtKg: a.gewicht, masters: a.masters, gesetzt: a.gesetzt }) != null;
  if (ziel != null && !anheben) return { proteinZielG: Math.round(ziel), proteinHerkunft: "aus deinen Ernährungszielen" };
  if (a.gewicht == null) return { proteinZielG: null, proteinHerkunft: "ohne Gewicht nicht berechenbar" };
  const jeKg = a.masters ? PROTEIN_G_PRO_KG.max : PROTEIN_MITTE;
  return {
    proteinZielG: Math.round((a.gewicht * jeKg) / 5) * 5,
    proteinHerkunft: a.masters
      ? `${PROTEIN_G_PRO_KG.max.toFixed(1)} g je kg Körpergewicht (${a.gewicht} kg), ab 45 am oberen Ende, verteilt auf 3–4 Mahlzeiten mit Protein`
      : `${PROTEIN_MITTE} g je kg Körpergewicht (${a.gewicht} kg)`,
  };
}

export async function ladeEssplanGrundlage(userId: string, profile: AthleteProfile, start: string): Promise<EssplanGrundlage> {
  const [sicht, gewichtZeile, gesundheitsTage, aufzeichnungen] = await Promise.all([
    ladePlanSicht(userId, profile),
    getLatestWeight(userId),
    getHealthMetrics(userId, 30),
    getActivities(userId, 30),
  ]);
  const gewicht = gewichtZeile?.weightKg ?? null;
  // Frisch gemessen am ersten Plantag — fuer alle sieben Tage dieselbe
  // fettfreie Masse, sie aendert sich in einer Woche nicht messbar.
  const ffm = fettfreieMasse(gesundheitsTage, start, gewicht);
  const fehlend = new Set<string>();

  const tage = planZeitraum(start).map((datum) => {
    const eintraege = sicht.tage.filter((t) => t.date === datum);
    const einheiten = eintraege.filter((t) => !istRuhe(t));
    const wettkaempfe = eintraege.flatMap((t) => t.wettkaempfe.filter((w) => !w.abgesagt));

    const mitDauer = einheiten.map((u) => ({ u, minuten: u.durationMin ?? dauerAusText(u.title, u.detail) }));
    // Mit der Uhrzeit oder Tageshaelfte (24.12.2026): eine Schwelle um 17:30 bekam das Fruehstueck «1–2 h vor dem Lauf».
    const teile = mitDauer.map(({ u, minuten }) => {
      const zusatz = [minuten ? `${minuten} Min.` : "", u.startTime ? `${u.startTime} Uhr` : slotLabel(u.slot)].filter(Boolean).join(", ");
      return zusatz ? `${u.title} (${zusatz})` : u.title;
    });
    // Ist eine Einheit des Tages der Wettkampf selbst, steht er nur einmal da
    // (lib/essplan.ts, stehtFuerWettkampf). Hat der Coach eine Einheit als
    // "wettkampf" markiert und gibt es genau einen, ist sie es auch ohne
    // gemeinsamen Namen ("Rennen" neben dem "Gippinger Lauf").
    const rennen = wettkaempfe.filter((w) => w.kind !== "trainingslager");
    for (const w of wettkaempfe) {
      const gedeckt =
        einheiten.some((u) => stehtFuerWettkampf(u.title, w.name)) ||
        (w.kind !== "trainingslager" && rennen.length === 1 && einheiten.some((u) => u.sessionTyp === "wettkampf"));
      if (!gedeckt) teile.push(`${w.kind === "trainingslager" ? "Trainingslager" : "Wettkampf"}: ${w.name}`);
    }
    const training = teile.length > 0 ? teile.join(" + ") : eintraege.length > 0 ? "Ruhetag" : "nichts geplant";

    const tdeeEinheiten: TdeeEinheit[] = mitDauer
      .filter((x): x is { u: (typeof mitDauer)[number]["u"]; minuten: number } => typeof x.minuten === "number" && x.minuten > 0)
      .map(({ u, minuten }) => ({ titel: u.title, minuten, typ: u.watchSport ?? u.title }));
    const tdee = berechneTdee({
      gewichtKg: gewicht,
      groesseCm: profile.heightCm,
      geburtsjahr: profile.birthYear,
      geschlecht: profile.sex,
      fettfreieMasse: ffm,
      schritte: null,
      einheiten: tdeeEinheiten,
    });
    if (tdee.kcal == null) for (const f of tdee.fehlend) fehlend.add(f);

    const trinken = tagesFluessigkeit({
      gewichtKg: gewicht,
      maxTempC: null,
      sessions: tdeeEinheiten.map((x) => ({
        dauerMin: x.minuten,
        bedingung: { tempC: null, feuchtePct: null, quelle: "unbekannt" as const, indoor: false },
      })),
    });
    if (!trinken) fehlend.add("Gewicht");

    return {
      datum,
      training,
      kcal: tdee.kcal,
      trinkenMinMl: trinken?.minMl ?? null,
      trinkenMaxMl: trinken?.maxMl ?? null,
    };
  });

  const masters =
    mastersRahmenAusProfil({ birthYear: profile.birthYear, sport: profile.sport as Sport, level: profile.level as Level, weeklyGoalHours: profile.weeklyGoalHours }) != null;
  const { proteinZielG, proteinHerkunft } = proteinZielAus({
    ausZielen: profile.nutritionTargets?.protein,
    gewicht,
    masters,
    gesetzt: profile.nutritionTargets?.proteinGesetzt === true,
  });
  if (proteinZielG == null) fehlend.add("Gewicht");

  // Wie viele mitessen, so wie es JETZT eingestellt ist — mit dem Plan
  // gespeichert, damit Seite und PDF spaeter die Zahl zeigen, fuer die er
  // gerechnet wurde, auch wenn die Einstellung sich inzwischen aendert.
  const personen = lesePersonen(profile.ernaehrungVorlieben?.personen) ?? 1;
  // Aus denselben Gruenden mitgespeichert: woher Gewicht, Naechte und Einheiten
  // kamen, aus denen Rechnung und Modell den Plan machen.
  const quellen = vereineQuellen(
    quellenAusNamen([gewichtZeile?.quelle]),
    quellenDerTage(gesundheitsTage, ["bodyFatPct", "sleepHours", "hrv", "restingHr"]),
    quellenDerEinheiten(aufzeichnungen),
  );
  return { proteinZielG, proteinHerkunft, tage, fehlend: [...fehlend], ...(personen > 1 ? { personen } : {}), ...(quellen.garmin.length > 0 ? { quellen } : {}) };
}
