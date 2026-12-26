// Die Inhalte je Sportart: was ein Slot der Woche traegt (Feld «Bausteine» in lib/sportProfil.ts).
//
// Nur Daten, damit eine Sportart ihre Einheiten mitbringt, ohne dass jemand einen Prompt anfasst.
// Rechnung und Rotation bleiben, wo sie waren: lib/framework.ts (getCocktail),
// lib/einheitenFamilien.ts, lib/schwellenFormat.ts, lib/mxBibliothek.ts.

import type { Level, Sport } from "./framework";
import type { SchwellenFormat } from "./schwellenFormat";

/** Die Disziplinen mit eigener Bibliothek von Einheitenfamilien. */
export type FamilienDisziplin = "lauf" | "rad";

/** Eine Form einer Familie. `hart`: zaehlt als Qualitaetsreiz und harter Tag. */
export type FamilienForm = { id: string; name: string; format: string; zweck: string; hart: boolean };

/** Trainingsgrundlagen, Abschnitt 4: Grundlage, harter Reiz und Kennzahl je Level. */
export type Cocktail = { lit: string; hit: string; kpi: string };

export const COCKTAILS: Record<Sport, Record<Level, Cocktail>> = {
  radsport: {
    elite: {
      lit: "Lange Zone-2-Rides",
      hit: "Qualitätsreize nach Wochenstunden: Schwelle jede Woche (z. B. 4×8 Min FTP), dazu VO2max oder Rennsimulation im Wechsel",
      kpi: "FTP-Test",
    },
    amateur: {
      lit: "1 langer Ride + Pendel-Zone2",
      hit: "Qualitätsreize nach Wochenstunden: Schwelle jede Woche, dazu VO2max oder Rennsimulation im Wechsel",
      kpi: "Pace/Power @ RPE",
    },
    einsteiger: {
      lit: "Reine Zone-1/2-Gewöhnung, 1 moderate Tempo-Einheit alle 2–3 Wochen",
      hit: "Kein Block — stattdessen langsame lineare Steigerung",
      kpi: "Feldtest 20 Min @ RPE 6",
    },
  },
  mtb: {
    elite: { lit: "Gelände-Grundlage + Technik", hit: "Anstiegsintervalle und Kraftausdauer, Anzahl nach Wochenstunden", kpi: "Segment-Zeiten" },
    amateur: { lit: "1 lange Fahrt, Technikfokus", hit: "Intervall- und Anstiegseinheiten nach Wochenstunden (Schwelle und VO2max im Wechsel)", kpi: "Standardstrecke-Zeit" },
    einsteiger: {
      lit: "Balance/Technik in Zone 1–2",
      hit: "Keine echten HIT-Blöcke — stattdessen Techniksteigerung",
      kpi: "Technik-Checkliste",
    },
  },
  laufsport: {
    elite: {
      lit: "Hohes Volumen, Double-Threshold-Vorbereitung",
      hit: "Schwelle jede Woche, dazu VO2max oder Wettkampftempo; Double-Threshold-Tage (Bakken) nur ueber 10 h/Woche, mit mindestens drei Jahren Trainingsalter und sicherer Steuerung",
      kpi: "VDOT, LT2-Pace",
    },
    amateur: { lit: "80/20-Grundlage mit langem Lauf", hit: "Schwelle jede Woche, dazu VO2max oder Wettkampftempo im Wechsel — Anzahl nach Wochenstunden", kpi: "VDOT-Feldtest" },
    einsteiger: {
      lit: "Maffetone/MAF (HF-gesteuert)",
      hit: "1 sanfte Tempo-Steigerung, kein LT2-Training",
      kpi: "5-km-Zeit @ fixer HF",
    },
  },
  triathlon: {
    elite: {
      lit: "Hohe Stundenzahl über 3 Disziplinen",
      hit: "Qualitätsreize nach Wochenstunden, über die Disziplinen verteilt (Bu-Modell; Double-Threshold nur mit sicherer Steuerung)",
      kpi: "Laktat/HRV pro Disziplin",
    },
    amateur: {
      lit: "Grundlage je Disziplin, 1 Brick",
      hit: "Qualitätsreize nach Wochenstunden, über die Disziplinen verteilt (nie zwei am selben Tag)",
      kpi: "CSS, Pace, Power",
    },
    einsteiger: { lit: "Getrennte Basis je Disziplin", hit: "1 leichte Kopplungseinheit", kpi: "Disziplin-Einzelzeiten" },
  },
  hyrox: {
    elite: {
      lit: "Aerobe Basis + Grundkraft",
      hit: "Hybrid-Sessions (Kraft+Schwelle kombiniert)",
      kpi: "Simulations-Zeit",
    },
    amateur: { lit: "Kraft/Ausdauer getrennt", hit: "1–2 kombinierte Sessions", kpi: "Station-Splits" },
    einsteiger: {
      lit: "GPP: Kraft & Ausdauer getrennt",
      hit: "Hyrox-Stationen nur technisch, nicht maximal",
      kpi: "Bewegungsqualität + Zeit",
    },
  },
  fitness: {
    elite: {
      lit: "Volumenblock (Hypertrophie/Grundlage)",
      hit: "Intensitätsblock (Kraft/Leistung)",
      kpi: "1RM-Proxy, Wdh.-Reserve",
    },
    amateur: { lit: "Ganzkörper, moderate Last", hit: "1 intensivere Session/Woche", kpi: "Wiederholungen @ fixer Last" },
    einsteiger: {
      lit: "Technikaufbau, geringe Last",
      hit: "Leichte Progression, kein echtes HIT",
      kpi: "Bewegungsqualität-Score",
    },
  },
  fussball: {
    elite: {
      lit: "Technik + aerobe Spielformen",
      hit: "Small-sided Games hoher Intensität",
      kpi: "Distanz/Sprints (GPS)",
    },
    amateur: {
      lit: "1 lockere Ausdauer-/Technikeinheit",
      hit: "1 intensive Spielform",
      kpi: "Wiederholbare Sprintzeit",
    },
    einsteiger: {
      lit: "Grundlagenausdauer + Koordination",
      hit: "Keine isolierten HIT-Blöcke",
      kpi: "Ausdauer-Feldtest",
    },
  },
  mx: {
    elite: {
      lit: "Rad/Lauf-Grundlage",
      hit: "Kraftausdauer/Griff-/Nackentraining intensiv",
      kpi: "Haltezeiten, Feldtest",
    },
    amateur: { lit: "1 Grundlageneinheit", hit: "1 Kraftausdauereinheit", kpi: "Wiederholungen" },
    einsteiger: { lit: "Allgemeine Fitness", hit: "Keine spezifischen HIT-Blöcke", kpi: "Grundfitness-Test" },
  },
  ski: {
    elite: { lit: "80/20-Basis", hit: "Schwelle jede Woche, saisonal Double-Threshold-Blöcke", kpi: "Laktatkurve" },
    amateur: { lit: "1 lange Zone-1/2-Einheit", hit: "Schwelle jede Woche, dazu VO2max oder Wettkampftempo im Wechsel — Anzahl nach Wochenstunden", kpi: "Pace @ RPE" },
    einsteiger: {
      lit: "MAF/RPE-Basis, Technikfokus",
      hit: "Leichte Tempo-Steigerung",
      kpi: "Technik + Zeit über Strecke",
    },
  },
};

/**
 * Laufen: Tempodauerlauf und Cruise-Intervalle (Daniels). Rad: Sweet Spot und Over-Unders. Gleich
 * aufgebaut wie die drei Formate in lib/schwellenFormat.ts, damit die Rotation sie nimmt wie diese.
 */
export const SCHWELLE_ZUSATZ: Readonly<Record<FamilienDisziplin, readonly SchwellenFormat[]>> = {
  lauf: [
    {
      name: "Tempodauerlauf",
      struktur: "20-30 min am Stück",
      band: "an der Schwelle (95-100 % LT2)",
      pause: "keine",
      zweck: "Tempohärte über eine zusammenhängende Strecke — der Reiz ist die Dauer an der Schwelle",
    },
    {
      name: "Cruise-Intervalle",
      struktur: "3-5×6-10 min",
      band: "an der Schwelle (100 % LT2)",
      pause: "1 min je 5 min Belastung",
      zweck: "viel Zeit an der Schwelle mit kurzen Pausen — trainiert den Abbau von Laktat",
    },
  ],
  rad: [
    {
      name: "Sweet Spot",
      struktur: "2-3×15-20 min",
      band: "knapp unter der Schwelle (88-94 % FTP)",
      pause: "5 min",
      zweck: "lange Arbeitszeit knapp unter der Schwelle bei gut verkraftbarer Ermüdung",
    },
    {
      name: "Over-Unders",
      struktur: "3-4 Blöcke à 3×(2 min 95 % / 1 min 105 %)",
      band: "um die Schwelle (95 und 105 % FTP im Wechsel)",
      pause: "4-5 min zwischen den Blöcken",
      zweck: "Laktat abbauen, während die Belastung weiterläuft — für Rennen mit Tempowechseln",
    },
  ],
};

/** Familie 4: Antritt und Sprint. */
export const ANTRITT_FORMEN: Readonly<Record<FamilienDisziplin, readonly FamilienForm[]>> = {
  lauf: [
    { id: "steigerung", name: "Steigerungsläufe", format: "6-8×20 s locker-schnell am Ende einer lockeren Einheit, volle Erholung dazwischen", zweck: "Antritt und Laufökonomie", hart: false },
    { id: "huegelsprint", name: "Hügelsprints", format: "6-10×8-10 s steil bergauf, 2 min Gehpause", zweck: "Kraft im Antritt, schonend für die Sehnen", hart: false },
    { id: "200m", name: "200-m-Wiederholungen", format: "6-8×200 m locker-schnell, 200 m Trabpause", zweck: "schnelle Schritte ohne Übersäuerung", hart: false },
  ],
  rad: [
    { id: "sprint", name: "Sprints", format: "6-10×10-15 s maximal, 3-5 min locker dazwischen", zweck: "Spitzenleistung und Antritt", hart: false },
    { id: "attacke", name: "Antritte aus dem Tempo", format: "6-8×15-20 s aus dem Tempo heraus, danach zurück ins Tempo", zweck: "auf eine Attacke reagieren können", hart: false },
    { id: "anaerob", name: "Anaerobe Kapazität", format: "6-8×30-60 s hart, 4-5 min Pause", zweck: "Leistung über eine bis zwei Minuten (Antritte am Berg, Finale)", hart: true },
  ],
};

/** Familie 5: Wettkampfspezifisch. */
export const SPEZIFISCH_FORMEN: Readonly<Record<FamilienDisziplin, readonly FamilienForm[]>> = {
  lauf: [
    { id: "zieltempo", name: "Intervalle im Wettkampftempo", format: "z. B. 5-8×1 km im Zieltempo des Rennens, 1-2 min Trabpause", zweck: "das Tempo des Rennens einüben", hart: true },
    { id: "progression", name: "Progressionslauf", format: "40-60 min, das letzte Drittel bis ans Wettkampftempo steigern", zweck: "schnell werden, wenn die Beine schon müde sind", hart: true },
    { id: "lang-tempo", name: "Langer Lauf mit Blöcken im Wettkampftempo", format: "im letzten Drittel 2-3 Blöcke à 10-15 min im Zieltempo", zweck: "das Renntempo unter Vorermüdung halten", hart: true },
  ],
  rad: [
    { id: "zeitfahr", name: "Zeitfahr-Tempo-Blöcke", format: "2-3×15-20 min im Renntempo, 5 min locker", zweck: "das Tempo des Rennens gleichmässig halten", hart: true },
    { id: "rennsim", name: "Rennsimulation", format: "Grundlage mit 4-6 Attacken und einem Sprint im Finale", zweck: "der Ablauf eines Rennens", hart: true },
    { id: "kriterium", name: "Kriterium-Simulation", format: "10-15 Antritte aus der Kurve à 20-30 s, dazwischen Tempo", zweck: "wiederholte Antritte unter Last", hart: true },
  ],
};
