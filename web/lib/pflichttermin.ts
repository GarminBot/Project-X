// Ein externer Pflichttermin (Fynns Delta vom 14.11.2026, "Termin von Dritten, nicht verschiebbar";
// die Nummer kommt mit dem Register): Kader- oder Nationalteam-Testtage, Selektionen,
// Pflichttrainings, Schul- oder Vereinstermine mit Praesenzpflicht.
//
// Anlass aus seiner Gegenprobe eines MX-Kontos: ein Testtag des Nationalteams, den der Athlet nicht
// auslassen oder verschieben kann. Der Coach schlug wegen einer Atemnot vor, ihn «auf morgen frueh»
// zu legen, ohne nach der Art des Termins zu fragen, und plante «Stretching nach dem Test» am Morgen
// vor dem ganztaegigen Termin.
//
// Gespeichert als Eintrag in `races` mit kind "pflichttermin" und Prioritaet C. So zaehlt er wie ein
// C-Wettkampf: ohne Taper (computeTaper), und seine Woche hat keine Pflicht-Qualitaet
// (lib/planPruefKontext.ts ausnahmenAus). Als harter Tag zaehlt er ueber die Renntage (Abstand harter
// Tage, kein Kraft-Netz am Tag davor, Erholung danach). Dazu kommt, was ein C-Rennen nicht hat: die
// zwei Tage davor ohne harte Einheit, und der Coach schlaegt nie vor, ihn zu verschieben oder
// auszulassen.
//
// Reine Rechnung.

import { istFahrtagTitel } from "./rennserie";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export const PFLICHTTERMIN_KIND = "pflichttermin";

/** Ist dieser Eintrag in `races` ein Pflichttermin? */
export function istPflichttermin(r: { kind?: string | null }): boolean {
  return r.kind === PFLICHTTERMIN_KIND;
}

/** Wie viele Tage vor dem Termin keine harte Einheit steht ("kein Qualitaetsreiz in den 48 h davor"). */
export const FREI_DAVOR_TAGE = 2;

/** Die Regel fuer den Kontext — steht nur, wenn ein Pflichttermin eingetragen ist. */
export const PFLICHTTERMIN_REGEL =
  "PFLICHTTERMINE (von Dritten vorgegeben, nicht verschiebbar): schlag nie vor, einen zu verschieben oder auszulassen, plane darum herum — " +
  `in den ${FREI_DAVOR_TAGE} Tagen davor keine harte Einheit, am Tag danach locker oder Ruhe; er zaehlt als harter Tag der Woche. ` +
  "Ist bei einem Termin unklar, ob er Pflicht ist, frag nach, bevor du umplanst. " +
  "Bei einem Warnzeichen (Atemnot, Brustschmerz, Herzstolpern, Schwindel, Ohnmacht) streichst du ihn nicht selbst: der Athlet meldet es VOR der Belastung der medizinischen Betreuung bzw. dem verantwortlichen Trainer vor Ort, dort wird ueber die Teilnahme entschieden. " +
  "Testresultate des Termins nimmst du auf (Zonen und Kennzahlen), soweit das Protokoll vergleichbar ist.";

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export type PflichtZeile = { date: string; title: string; sessionTyp?: string | null; outcome?: string | null };
export type PflichtTermin = { date: string; name: string };

/** Eine harte Zeile im Sinne der Regel: Schwelle, HIT, ein Wettkampf oder ein Fahrtag. */
function istHart(z: PflichtZeile): boolean {
  if (z.outcome === "ausgefallen" || z.sessionTyp === "ruhe") return false;
  return z.sessionTyp === "hit" || z.sessionTyp === "schwelle" || z.sessionTyp === "wettkampf" || istFahrtagTitel(z.title);
}

/**
 * Harte Einheiten in den zwei Tagen vor einem Pflichttermin (ab `ab`) — je Zeile ein Befund, fuer
 * den Coach (`text`) und in den Worten des Athleten (`athletenText`).
 */
export function pflichtterminBefunde(
  zeilen: readonly PflichtZeile[],
  termine: readonly PflichtTermin[],
  opts: { ab: string },
): { datum: string; text: string; athletenText: string }[] {
  const out: { datum: string; text: string; athletenText: string }[] = [];
  for (const t of termine) {
    for (let i = 1; i <= FREI_DAVOR_TAGE; i++) {
      const d = shiftIsoDate(t.date, -i);
      if (d < opts.ab) continue;
      for (const z of zeilen.filter((x) => x.date === d && istHart(x))) {
        out.push({
          datum: d,
          text:
            `${kurz(d)} «${z.title}»: harte Einheit ${i === 1 ? "am Tag" : `${i} Tage`} vor dem Pflichttermin «${t.name}» (${kurz(t.date)}). ` +
            `Die ${FREI_DAVOR_TAGE} Tage davor bleiben ohne harte Einheit — der Termin ist nicht verschiebbar, also weicht die Einheit.`,
          athletenText: `Die harte Einheit am ${kurz(d)} liegt direkt vor deinem Pflichttermin «${t.name}». Sag es dem Coach im Chat, er legt sie anders.`,
        });
      }
    }
  }
  return out;
}

/** Der Auftrag am Kontextende des Neuaufbaus: die Pflichttermine im Fenster, je mit dem, was um sie gilt. */
export function pflichtterminAuftrag(termine: readonly PflichtTermin[], von: string, bis: string): string {
  const imFenster = termine.filter((t) => t.date >= shiftIsoDate(von, -1) && shiftIsoDate(t.date, -FREI_DAVOR_TAGE) <= bis);
  if (imFenster.length === 0) return "";
  return (
    `\n\nPFLICHTTERMINE (nicht verschiebbar): ${imFenster.map((t) => `${kurz(t.date)} ${t.name}`).join("; ")}. ` +
    `Plane darum herum: in den ${FREI_DAVOR_TAGE} Tagen davor keine harte Einheit, am Tag danach locker oder Ruhe, und der Termin zaehlt als harter Tag der Woche. Leg an seinen Tag keine eigene Einheit.`
  );
}
