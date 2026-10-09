// Die Leitplanken der Marketing-Zentrale — rein, im Code, nicht im Prompt.
//
// ── WARUM HIER UND NICHT IM AUFTRAG DER ROLLEN ─────────────────────────────
//
// Ein Satz im Prompt ist eine Bitte, keine Grenze. Andere sind genau daran
// gescheitert (AUFTRAG-MARKETING-AGENTUR.md, Abschnitt 3: ein Agent erfand
// Gratis-Tickets fuer 2'000 $, ein anderer gab ueber Nacht 1'768 $ aus,
// obwohl der Prompt den Schluessel verbot). Deshalb entscheidet diese Datei:
//
//   - wie viel Werbegeld es diesen Monat ueberhaupt gibt (werbebudget),
//   - ob eine Budgetaenderung im erlaubten Tempo liegt (tempoErlaubt),
//   - wann eine Kampagne oder alles angehalten wird (notbremsen),
//   - ob die App weiteres Wachstum ueberhaupt tragen kann (kapazitaet).
//
// Die Rollen sehen das Ergebnis in ihrer Lage und koennen es nicht aendern.

import type { Kohorte, KostenZeile, RegZeile } from "./kennzahlen";
import { PLATTFORM_KANAL } from "./kennzahlen";
import type { MarketingEinstellungen } from "./einstellungen";

const TAG_MS = 86_400_000;

export type Budget = { budgetRappen: number; grund: string; stufe: "aus" | "lernen" | "wachsen" | "halten" | "senken" };

/**
 * Das Werbebudget fuer den laufenden Monat — die Selbstfinanzierungs-Regel:
 *
 *   ohne Freigabe              → 0
 *   noch keine reife Kohorte   → Startbudget (lernen: erst beweisen, dann wachsen)
 *   letzte reife Kohorte hat in der Frist zurueckgezahlt
 *                              → Startbudget + Quote × Rohertrag aus Werbung (90 Tage)
 *   nicht zurueckgezahlt       → Startbudget (halten)
 *   30 Tage ueber der Frist    → halbes Startbudget (senken)
 *
 * Und immer hoechstens der Deckel. „Reif“ ist eine Kohorte, wenn seit ihrem
 * Monatsende die Rueckzahlfrist vergangen ist — vorher waere ein „noch nicht
 * zurueckgezahlt“ ungerecht.
 */
export function werbebudget(a: {
  e: Pick<MarketingEinstellungen, "werbungFreigegeben" | "startbudgetChf" | "reinvestQuote" | "deckelMonatChf" | "rueckzahlTage">;
  kohorten: Kohorte[];
  rohertragBezahlt90Rappen: number;
  jetzt: Date;
}): Budget {
  const { e } = a;
  const deckel = Math.round(e.deckelMonatChf * 100);
  const start = Math.min(deckel, Math.round(e.startbudgetChf * 100));
  if (!e.werbungFreigegeben) return { budgetRappen: 0, grund: "bezahlte Werbung ist nicht freigegeben", stufe: "aus" };

  // kohorten muss mit { zusammen: true } gerechnet sein: eine Kohorte ist ein
  // Monat der Werbung als Ganzes, nicht ein Kanal.
  const reif = a.kohorten
    .filter((k) => k.kostenRappen > 0)
    .filter((k) => {
      const [y, mo] = k.monat.split("-").map(Number);
      return a.jetzt.getTime() - Date.UTC(y, mo, 1) >= e.rueckzahlTage * TAG_MS;
    })
    .sort((x, y) => y.monat.localeCompare(x.monat));
  if (reif.length === 0) {
    return { budgetRappen: start, grund: "noch keine Kohorte, deren Rückzahlfrist abgelaufen ist — Startbudget, bis die Zahlen tragen", stufe: "lernen" };
  }
  const { monat, rueckzahlTage: rueck } = reif[0];
  if (rueck !== null && rueck <= e.rueckzahlTage) {
    const wachsen = Math.round(start + e.reinvestQuote * Math.max(0, a.rohertragBezahlt90Rappen));
    const budget = Math.min(deckel, wachsen);
    return {
      budgetRappen: budget,
      grund: `Kohorte ${monat} hat nach ${rueck} Tagen zurückgezahlt (Frist ${e.rueckzahlTage}) — Startbudget plus ${Math.round(e.reinvestQuote * 100)} % des Rohertrags aus Werbung${budget === deckel ? ", begrenzt durch den Deckel" : ""}`,
      stufe: "wachsen",
    };
  }
  const [y, mo] = monat.split("-").map(Number);
  const ueberFrist = (a.jetzt.getTime() - Date.UTC(y, mo, 1)) / TAG_MS - e.rueckzahlTage;
  if (ueberFrist >= 30) {
    return { budgetRappen: Math.round(start / 2), grund: `Kohorte ${monat} hat ihre Kosten auch 30 Tage nach der Frist nicht zurückgezahlt — halbes Startbudget`, stufe: "senken" };
  }
  return { budgetRappen: start, grund: `Kohorte ${monat} hat ihre Kosten in der Frist nicht zurückgezahlt — kein Wachstum, Startbudget`, stufe: "halten" };
}

/** Darf ein Tagesbudget von alt auf neu? Hoechstens ±tagesAenderungMax, und nie ueber das, was der Monat hergibt. */
export function tempoErlaubt(a: { altRappen: number; neuRappen: number; maxAenderung: number }): { ok: boolean; grund?: string } {
  if (a.neuRappen < 0) return { ok: false, grund: "ein Budget kann nicht negativ sein" };
  if (a.altRappen <= 0) return { ok: true };
  const aenderung = Math.abs(a.neuRappen - a.altRappen) / a.altRappen;
  if (aenderung > a.maxAenderung + 1e-9) {
    return { ok: false, grund: `${Math.round(aenderung * 100)} % Änderung an einem Tag — erlaubt sind höchstens ${Math.round(a.maxAenderung * 100)} %` };
  }
  return { ok: true };
}

export type Notbremse = { art: "kampagne"; plattform: string; kampagneId: string; grund: string } | { art: "alles"; grund: string };

/**
 * Die automatischen Notbremsen — ohne Modell, im Takt geprueft:
 *
 *   1. Gestern mehr als 150 % des Tagesplans ausgegeben → alles anhalten.
 *   2. Eine Kampagne hat in den letzten 3 vollen Tagen mehr gekostet als
 *      notbremseFaktor × (Ziel-CAC × angenommene Abo-Quote) je Einrichtung —
 *      bei 0 Einrichtungen zaehlt sie wie 1 → diese Kampagne pausieren.
 *
 * Die angenommene Abo-Quote ist 15 % (Probezeit ohne Karte, Abschnitt 2 des
 * Auftrags) — sobald genug Abos gemessen sind, ersetzt die Messung sie.
 */
export const ANGENOMMENE_ABO_QUOTE = 0.15;

export function notbremsen(a: {
  kosten: KostenZeile[];
  regs: RegZeile[];
  e: Pick<MarketingEinstellungen, "zielCacChf" | "notbremseFaktor">;
  budgetRappen: number;
  aboQuote?: number | null;
  jetzt: Date;
}): Notbremse[] {
  const raus: Notbremse[] = [];
  const heute = a.jetzt.toISOString().slice(0, 10);
  const tag = (n: number) => new Date(Date.parse(`${heute}T12:00:00Z`) - n * TAG_MS).toISOString().slice(0, 10);
  const gestern = tag(1);
  const tagesplan = a.budgetRappen / 30;
  const gesternSumme = a.kosten.filter((k) => k.datum === gestern).reduce((s, k) => s + k.kostenRappen, 0);
  if (gesternSumme > 0 && (tagesplan <= 0 || gesternSumme > tagesplan * 1.5)) {
    raus.push({
      art: "alles",
      grund: tagesplan <= 0 ? `gestern ${(gesternSumme / 100).toFixed(2)} CHF ausgegeben, obwohl kein Werbebudget besteht` : `gestern ${(gesternSumme / 100).toFixed(2)} CHF statt höchstens ${((tagesplan * 1.5) / 100).toFixed(2)} CHF (150 % des Tagesplans)`,
    });
  }
  const fenster = new Set([tag(1), tag(2), tag(3)]);
  const von = Date.parse(`${tag(3)}T00:00:00Z`);
  const quote = a.aboQuote && a.aboQuote > 0 ? a.aboQuote : ANGENOMMENE_ABO_QUOTE;
  const zielJeEinrichtung = a.e.zielCacChf * 100 * quote;
  const jeKampagne = new Map<string, { plattform: string; kampagneId: string; kosten: number }>();
  for (const k of a.kosten) {
    if (!fenster.has(k.datum) || !k.kampagneId) continue;
    const s = `${k.plattform}|${k.kampagneId}`;
    const z = jeKampagne.get(s) ?? { plattform: k.plattform, kampagneId: k.kampagneId, kosten: 0 };
    z.kosten += k.kostenRappen;
    jeKampagne.set(s, z);
  }
  for (const z of jeKampagne.values()) {
    const kanal = PLATTFORM_KANAL[z.plattform];
    const einrichtungen = a.regs.filter(
      (r) => r.kanal === kanal && r.kampagne === z.kampagneId && r.eingerichtetAm && r.eingerichtetAm.getTime() >= von,
    ).length;
    const grenze = a.e.notbremseFaktor * zielJeEinrichtung * Math.max(1, einrichtungen);
    if (z.kosten > grenze) {
      raus.push({
        art: "kampagne",
        plattform: z.plattform,
        kampagneId: z.kampagneId,
        grund: `${(z.kosten / 100).toFixed(2)} CHF in 3 Tagen bei ${einrichtungen} Einrichtungen — Grenze ${(grenze / 100).toFixed(2)} CHF (${a.e.notbremseFaktor}× Ziel je Einrichtung)`,
      });
    }
  }
  return raus;
}

export type Kapazitaet = { stravaFrei: number | null; modellAnteil: number };

/**
 * Kann die App mehr Athleten tragen? Erfolg, der die App lahmlegt, ist kein
 * Erfolg: Strava ohne Review nimmt nur eine feste Zahl Athleten, und das
 * Modell-Gesamtbudget stoppt bei 100 % den Coach ALLER Athleten.
 */
export function kapazitaetErlaubtWachstum(k: Kapazitaet): { ok: boolean; grund: string } {
  if (k.modellAnteil >= 0.8) return { ok: false, grund: `das Modell-Gesamtbudget ist zu ${Math.round(k.modellAnteil * 100)} % verbraucht — erst anheben` };
  if (k.stravaFrei !== null && k.stravaFrei < 3) return { ok: false, grund: `bei Strava sind nur noch ${k.stravaFrei} Plätze frei — erst die Strava-Review` };
  return { ok: true, grund: "Kapazität reicht" };
}
