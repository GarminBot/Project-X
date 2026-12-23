// Klartext fuer die Apple-Tageswerte ohne eigene Spalte (health_metrics.
// tages_detail) und fuer die Naehrwerte einer externen Tagesbilanz
// (meals.naehrstoffe). Importfrei, damit Coach-Kontext, /admin und Tests
// dieselben Saetze lesen — zwei Fassungen wuerden auseinanderlaufen, und die
// Zahl ginge dann in zwei verschiedenen Formen an das Modell und an den
// Athleten.

import type { Naehrstoffe, TagesDetail } from "@/db/schema";
import { STUFE_TEXT } from "./healthkit/typen";

function eine(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/**
 * Alle gesetzten Schluessel eines Tages als EINE Zeile, in fester Reihenfolge:
 * Kreislauf, Stoffwechsel, Koerper, Alltag, dann Symptome und Ereignisse.
 * Leer, wenn nichts gesetzt ist — der Aufrufer haengt dann nichts an.
 */
export function renderTagesDetail(td: TagesDetail | null | undefined): string {
  if (!td) return "";
  const t: string[] = [];
  if (td.blutdruck) t.push(`Blutdruck ${td.blutdruck.sys}/${td.blutdruck.dia}`);
  if (td.gehpuls != null) t.push(`Gehpuls ${Math.round(td.gehpuls)}`);
  if (td.pulsErholung1Min != null) t.push(`Pulserholung 1 Min ${Math.round(td.pulsErholung1Min)} bpm`);
  if (td.vorhofflimmernPct != null) t.push(`Vorhofflimmern-Anteil ${eine(td.vorhofflimmernPct)} %`);
  if (td.perfusionsindexPct != null) t.push(`Perfusionsindex ${eine(td.perfusionsindexPct)} %`);
  if (td.koerpertempC != null) t.push(`Koerpertemperatur ${td.koerpertempC.toFixed(1)} °C`);
  if (td.blutzuckerMgDl != null) t.push(`Blutzucker ${Math.round(td.blutzuckerMgDl)} mg/dl`);
  if (td.tailleCm != null) t.push(`Taille ${Math.round(td.tailleCm)} cm`);
  if (td.gehgeschwindigkeitMs != null) t.push(`Gehtempo ${(td.gehgeschwindigkeitMs * 3.6).toFixed(1)} km/h`);
  if (td.sechsMinGehtestM != null) t.push(`6-Min-Gehtest ${Math.round(td.sechsMinGehtestM)} m`);
  if (td.gehstabilitaetPct != null) t.push(`Gehstabilitaet ${Math.round(td.gehstabilitaetPct)} %`);
  if (td.stehstunden != null) t.push(`${td.stehstunden} Stehstunden`);
  if (td.achtsamkeitMin != null) t.push(`Achtsamkeit ${td.achtsamkeitMin} Min`);
  if (td.tageslichtMin != null) t.push(`Tageslicht ${td.tageslichtMin} Min`);
  if (td.inhalator != null) t.push(`Inhalator ${td.inhalator}x`);
  if (td.alkoholPromille != null) t.push(`Alkohol ${td.alkoholPromille.toFixed(2)} ‰`);
  if (td.stuerze != null) t.push(`${td.stuerze} ${td.stuerze === 1 ? "Sturz" : "Stuerze"}`);
  if (td.symptome && Object.keys(td.symptome).length > 0) {
    t.push(
      `Symptome: ${Object.entries(td.symptome)
        .map(([name, stufe]) => `${name} (${STUFE_TEXT[stufe] ?? stufe})`)
        .join(", ")}`,
    );
  }
  if (td.symptomfrei) t.push("gesund gemeldet");
  if (td.arztAbgeklaert) t.push("Beschwerden aerztlich abgeklaert");
  if (td.ereignisse && td.ereignisse.length > 0) t.push(`Ereignisse: ${td.ereignisse.join(", ")}`);
  return t.join(", ");
}

/** Schluessel -> Beschriftung mit Einheit; nur die, die ein Coach je anspricht. */
const NAEHRSTOFF_TEXT: ReadonlyArray<[keyof Naehrstoffe & string, string, string]> = [
  ["wasserMl", "Wasser", "ml"],
  ["natriumMg", "Natrium", "mg"],
  ["kaliumMg", "Kalium", "mg"],
  ["koffeinMg", "Koffein", "mg"],
  ["ballaststoffeG", "Ballaststoffe", "g"],
  ["zuckerG", "Zucker", "g"],
  ["gesaettigtG", "gesaettigte Fette", "g"],
  ["eisenMg", "Eisen", "mg"],
  ["calciumMg", "Calcium", "mg"],
  ["magnesiumMg", "Magnesium", "mg"],
  ["vitaminDMcg", "Vitamin D", "µg"],
];

/**
 * Die coaching-relevanten Naehrwerte einer Tagesbilanz als eine Zeile. Die
 * uebrigen (Vitamine, Spurenelemente) liegen im Tresor und sind ueber
 * get_health_samples erreichbar — im Kontext waeren 35 Schluessel Rauschen.
 */
export function renderNaehrstoffe(n: Naehrstoffe | null | undefined): string {
  if (!n) return "";
  const t: string[] = [];
  for (const [key, label, einheit] of NAEHRSTOFF_TEXT) {
    const v = n[key];
    if (v == null || !(v > 0)) continue;
    t.push(`${label} ${Math.round(v).toLocaleString("de-CH")} ${einheit}`);
  }
  return t.join(", ");
}
