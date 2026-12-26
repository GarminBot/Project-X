// Hyrox — Abschnitt 16.5 (R-61 Kontingent, R-62 Compromised/Roxzone, R-63
// Kraft-Block, R-64 Renntaktik).
//
// ── WAS AUS DEM DOKUMENT KOMMT UND WAS UNSERE OPERATIONALISIERUNG IST ───────
// Aus dem Dokument: die Reihenfolge der Compromised-Progression (Technikblock
// -> 4 -> 6 -> Halbsim -> 8 Runden -> Vollsimulation -> scharf/kurz), "12-
// Wochen-Progression", die Roxzone-Beispielwerte 75/70/60 s "ab Planmitte",
// die Kraft-Blockfolge samt Wiederholungszahlen, "letzte Lasteinheit ~Tag
// -5", der Deload als "Saetze halbieren, Gewichte halten", zwei harte Tage,
// die vier Renntaktik-Entscheidungen und "nichts Neues in der Wettkampfwoche".
//
// Unsere Operationalisierung (das Dokument nennt keine Tagesgrenzen): die
// 12 Wochen werden in Fenster geteilt, die Fenstergrenzen unten sind in
// Tagen bis zum Rennen. Sie stehen als Konstanten, damit sie an EINER Stelle
// korrigiert werden koennen.
//
// ── RENNGEWICHTE ────────────────────────────────────────────────────────────
// 16.5.4: "Renngewichte sind fixe Referenzdaten je Division (Open/Pro,
// Maenner/Frauen) und im Profil hinterlegt." Das Dokument nennt als Referenz
// den Sled Push mit 152 kg (Maenner Open). Die uebrige Tabelle ist die
// offizielle Hyrox-Vorgabe, keine Wissenschaft — und sie aendert sich
// saisonweise: der Stand steht dabei, damit ein Wechsel auffaellt.
// Gewichte und Strecken am 26.12.2026 mit hyrox.com/en/the-fitness-race verglichen: stimmen ueberein.

import type { Level, Sport } from "./framework";
import { leseGeschlecht } from "./geschlecht";

/** 16.5.2: "Zwei harte Tage pro Woche, mehr nicht." Nur fuer Hyrox — Abschnitt 1 erlaubt in der Blockwoche mehr. */
export const HYROX_HARTE_TAGE_MAX = 2;

export type HyroxDivision = "open" | "pro";

export const HYROX_RENNGEWICHTE = {
  stand: "Saison 2025/26",
  /** [Frauen Open, Maenner Open, Frauen Pro, Maenner Pro] */
  stationen: [
    { name: "SkiErg", umfang: "1000 m", einheit: "m", wo: 1000, mo: 1000, wp: 1000, mp: 1000 },
    { name: "Sled Push", umfang: "50 m", einheit: "kg (inkl. Schlitten)", wo: 102, mo: 152, wp: 152, mp: 202 },
    { name: "Sled Pull", umfang: "50 m", einheit: "kg (inkl. Schlitten)", wo: 78, mo: 103, wp: 103, mp: 153 },
    { name: "Burpee Broad Jumps", umfang: "80 m", einheit: "m", wo: 80, mo: 80, wp: 80, mp: 80 },
    { name: "Rowing", umfang: "1000 m", einheit: "m", wo: 1000, mo: 1000, wp: 1000, mp: 1000 },
    { name: "Farmers Carry", umfang: "200 m", einheit: "kg je Hand", wo: 16, mo: 24, wp: 24, mp: 32 },
    { name: "Sandbag Lunges", umfang: "100 m", einheit: "kg", wo: 10, mo: 20, wp: 20, mp: 30 },
    { name: "Wall Balls", umfang: "100 Wdh.", einheit: "kg", wo: 4, mo: 6, wp: 6, mp: 9 },
  ],
} as const;

/** Die Spalte der Tabelle, oder null ohne Geschlecht: dann wird kein Gewicht abgeleitet (RF-16). */
function spalte(a: { sex: string | null | undefined; division: HyroxDivision | undefined }): "wo" | "mo" | "wp" | "mp" | null {
  const g = leseGeschlecht(a.sex);
  if (g !== "w" && g !== "m") return null;
  return `${g}${a.division === "pro" ? "p" : "o"}`;
}

/** Die acht Stationen in Rennreihenfolge, kurz genug fuer die Uhr: «Sled Push», «50 m, 152 kg». */
export function hyroxStationen(a: { sex?: string | null; division?: HyroxDivision }): { name: string; menge: string }[] {
  const key = spalte({ sex: a.sex, division: a.division });
  return HYROX_RENNGEWICHTE.stationen.map((s) => {
    const kg = key && s.einheit !== "m" ? `, ${s.name === "Farmers Carry" ? "2x" : ""}${s[key]} kg` : "";
    return { name: s.name, menge: `${s.umfang}${kg}` };
  });
}

export function renngewichte(a: { sex: string | null | undefined; division: HyroxDivision | undefined }): { division: string; zeilen: string[] } {
  const g = leseGeschlecht(a.sex);
  const pro = a.division === "pro";
  // Ohne Geschlecht keine Ableitung (RF-16): beide Spalten nennen.
  const key = spalte(a);
  const division = `${pro ? "Pro" : "Open"}${g === "w" ? " Frauen" : g === "m" ? " Maenner" : " (Geschlecht nicht hinterlegt: beide Werte)"}`;
  const zeilen = HYROX_RENNGEWICHTE.stationen.map((s) =>
    key
      ? `${s.name} ${s[key]} ${s.einheit}`
      : `${s.name} ${pro ? s.wp : s.wo}/${pro ? s.mp : s.mo} ${s.einheit} (F/M)`,
  );
  return { division, zeilen };
}

// ── FENSTER IN TAGEN BIS ZUM RENNEN (Operationalisierung der 12 Wochen) ─────
export const HYROX_FENSTER = {
  technikblockAb: 85, // > 12 Wochen
  vierRundenAb: 71,
  sechsRundenAb: 57,
  halbsimAb: 43,
  grosserBlockAb: 29,
  vollsimAb: 15,
  scharfKurzAb: 8,
  planmitteTage: 42, // "ab Planmitte" Roxzone mit der Uhr
} as const;

export type HyroxLage = {
  tageBisRennen: number;
  compromised: string;
  roxzoneZielSek: number | null;
  kraftBlock: string;
  /** Ab der Vollsimulation: die vier Entscheidungen fixieren. */
  renntaktikFixieren: boolean;
  wettkampfwoche: boolean;
};

export function istHyroxKontext(a: { sport: Sport; raceSport?: Sport | null; kind?: string | null }): boolean {
  if (a.kind === "trainingslager") return false;
  return a.raceSport ? a.raceSport === "hyrox" : a.sport === "hyrox";
}

/**
 * Wo der Athlet in der Hyrox-Vorbereitung steht — allein aus dem Abstand zum
 * Rennen gerechnet (dasselbe Muster wie mxWochenprofil: kein Zaehler, der
 * steckenbleiben kann).
 */
export function hyroxLage(a: { sport: Sport; raceSport?: Sport | null; kind?: string | null; daysUntilRace: number; level: Level }): HyroxLage | null {
  if (!istHyroxKontext(a)) return null;
  const t = a.daysUntilRace;
  if (t < 0) return null;
  const F = HYROX_FENSTER;
  const einsteiger = a.level === "einsteiger";

  let compromised: string;
  if (t >= F.technikblockAb) compromised = "Technikblock: alle 8 Stationen, halbe Distanz, volle Pause — Ablauf lernen, nicht Tempo.";
  else if (t >= F.vierRundenAb) compromised = "Compromised Running, 4 Runden (Lauf + Station im Wechsel), Pace im Renntempo-Korridor, nicht schneller.";
  else if (t >= F.sechsRundenAb) compromised = "Compromised Running, 6 Runden, Pace im Renntempo-Korridor.";
  else if (t >= F.halbsimAb) compromised = "Halbsimulation: volle Stationsdistanz, Pace im Renntempo-Korridor.";
  else if (t >= F.grosserBlockAb)
    compromised = einsteiger
      ? "Halbsimulation wiederholen (Einsteiger: Stationen technisch, nicht maximal — kein 8-Runden-Block)."
      : "GROSSER BLOCK, 8 Runden — die haerteste Einheit der Vorbereitung (Spitzenwoche), Pace im Renntempo-Korridor.";
  else if (t >= F.vollsimAb)
    compromised =
      "VOLLSIMULATION als Generalprobe (inkl. Verpflegung, Schuhe, Transitionen), Run 1 bewusst im Zielkorridor — kein Wettkampf, das Ergebnis definiert die Renntaktik (R-64).";
  else if (t >= F.scharfKurzAb) compromised = "Scharf und kurz: letzte schwere Woche, Umfang runter, Renntempo kurz antippen.";
  else compromised = "Wettkampfwoche: nichts Neues — keine neue Uebung, kein neues Gel, keine neuen Schuhe. Nur kurze Aktivierung.";

  // Roxzone "ab Planmitte mit der Uhr", progressiv 75 -> 70 -> 60 s (Beispielwerte des Dokuments).
  const roxzoneZielSek = t > F.planmitteTage ? null : t >= F.grosserBlockAb ? 75 : t >= F.vollsimAb ? 70 : 60;

  let kraftBlock: string;
  if (t >= F.technikblockAb) kraftBlock = "Kraft-Block BASIS: Technik, 6-8 Wdh., neue Uebungen lernen — Bewegung zaehlt, nicht Gewicht.";
  else if (t >= F.halbsimAb)
    kraftBlock =
      "Kraft-Block MAXIMALKRAFT: 4-5 Wdh., volle Pausen 2-3 Min — die Einheiten duerfen sich langsam anfuehlen; wer nach der Krafteinheit ausser Atem ist, hat die falsche Einheit gemacht.";
  else if (t >= F.vollsimAb) kraftBlock = "Kraft-Block SPEZIFIK/KRAFTAUSDAUER: Pausen verkuerzen, Last halten; Stationslasten regelmaessig UEBER Renngewicht.";
  else kraftBlock = "Kraft-Block TAPER: Saetze halbieren, Gewichte halten (nicht senken); letzte Lasteinheit etwa Tag -5. Kraft-Slot bleibt (R-66).";

  return {
    tageBisRennen: t,
    compromised,
    roxzoneZielSek,
    kraftBlock,
    renntaktikFixieren: t < F.grosserBlockAb,
    wettkampfwoche: t < F.scharfKurzAb,
  };
}

/** Der Satz fuer den Framework-Block (neben Taper-/MX-Satz). */
export function renderHyroxLage(l: HyroxLage): string {
  const teile = [
    `HYROX-VORBEREITUNG (16.5, ${l.tageBisRennen} Tage): ${l.compromised}`,
    l.roxzoneZielSek != null
      ? `Roxzone/Transition mit der Uhr: Zielwert ${l.roxzoneZielSek} s je Wechsel (durchlaufen statt gehen, Ausruestung am Platz, keine Trinkpause an der Station).`
      : "Roxzone: ab Planmitte (6 Wochen vor dem Rennen) mit der Uhr trainieren.",
    l.kraftBlock,
    `Hoechstens ${HYROX_HARTE_TAGE_MAX} harte Tage pro Woche (z. B. Kraft schwer + Compromised/Block), alles dazwischen Technik oder locker; Masters konservativer.`,
    l.renntaktikFixieren
      ? "RENNTAKTIK jetzt final fixieren und in jeder Compromised-Einheit ueben (R-64): 1. Pacing-Korridor fuer alle 8 Laufrunden, Run 1 gedeckelt (Ziel-Spreizung <= 7 s); 2. Satzplaene fuer Schwaechen-Stationen ab Rep 1 (z. B. Wall Balls 10x10 mit 10 s Pause); 3. Penalty-Technikregeln (Technik schlaegt Tempo); 4. Transition-Prozess als Checkliste."
      : "Renntaktik wird nach der Vollsimulation fixiert (R-64).",
  ];
  return teile.join(" ");
}

/**
 * Der Rahmen, der unabhaengig vom Rennabstand gilt: Renngewichte je Division,
 * Ueber-Renngewicht, Autoregulation im Athleten-Wortlaut, Testbatterie.
 */
export function renderHyroxRahmen(a: { sex: string | null | undefined; division: HyroxDivision | undefined }): string {
  const g = renngewichte(a);
  return [
    `## Hyrox-Rahmen (16.5.4, R-63)`,
    `Renngewichte ${g.division} (Stand ${HYROX_RENNGEWICHTE.stand}${a.division ? "" : "; Division nicht hinterlegt, Open angenommen — per update_performance_settings hyroxDivision setzen"}): ${g.zeilen.join("; ")}.`,
    "UEBER-RENNGEWICHT: Stationsgewichte im Training regelmaessig UEBER dem Renngewicht (Referenz Sled Push 170-180 kg bei 152 kg Renngewicht), damit das Renngewicht am Wettkampftag submaximal ist.",
    'AUTOREGULATION (so dem Athleten sagen): "Alle Zahlen sind Planwerte. Geht der letzte Satz nicht mit sauberer Technik durch, bleibt das Gewicht eine Woche stehen; der Plan bricht dadurch nicht."',
    "TESTBATTERIE in der Deload-Woche: 5RM-Grunduebungen + Stations-Zeittests (100 Wall Balls, Sled Push auf Zeit) unter IDENTISCHEN Bedingungen wie beim Ausgangstest (gleiche Tageszeit, Reihenfolge, Aufwaermroutine) — sonst sind die Zahlen nicht vergleichbar.",
    `Wochenstruktur: hoechstens ${HYROX_HARTE_TAGE_MAX} harte Tage; Ankereinheiten und Streichreihenfolge vorab (R-61).`,
  ].join("\n");
}
