// Limiter-Profil und Limiter-Gespraech (Fynns Delta vom 14.11.2026, Teil H; die Nummer kommt mit
// dem Register).
//
// Anlass: eine systematische Schwaechen-Erkennung gab es nur fuer Triathlon, Hyrox und MX, und
// nirgends fragte der Coach den Athleten nach seiner eigenen Einschaetzung. In den Testprofilen
// nannte er eine «Schwaeche» beilaeufig, abgeleitet aus der Verteilung der Zonen — das zeigt, was
// wenig trainiert wurde, nicht, was die Leistung begrenzt.
//
// Ablauf nach jedem Test:
//   1. Daten, als HYPOTHESE (gerechnet, hier): beim Laufen, wie nah die Schwelle an der VO2max
//      liegt — die Geschwindigkeit an der Schwelle gegen die Geschwindigkeit an der VO2max der Uhr
//      (Daniels). Nah an der Decke (ab 90 %; trainierte Laeufer liegen meist bei 80 bis 88 %): eher die VO2max ist der Hebel. Deutlich darunter
//      (unter 80 %): die Schwelle. Beim Rad die FTP gegen die beste Leistung ueber 5 Minuten der
//      letzten 90 Tage (lib/leistungskurve.ts, seit dem 17.11.2026; vorher fehlte sie immer). Fehlt
//      ein Wert, plant der Coach einen kurzen Zusatztest in der naechsten Testwoche.
//   2. Selbsteinschaetzung erfragen (das Modell): wo er Zeit verliert, was am haertesten ist, was
//      er selbst als Schwaeche sieht, was frueher funktioniert hat.
//   3. Beides gegenueberstellen, Widersprueche nennen, EINEN Fokus vorschlagen.
//   4. Festhalten: im Gedaechtnis mit dem festen Anfang «Fokus dieses Blocks: …, weil …». Der
//      Kontext liest den neuesten so beginnenden Eintrag und gibt ihn jeder Planung mit.
// Das Gespraech ist faellig, wenn in den letzten sieben Tagen ein Test mit Protokoll gespeichert
// wurde (lib/fortschrittspfad.ts testVerlauf) und seither kein Fokus festgehalten ist.
//
// Eine Heuristik (Evidenz C), mit Athletendaten zu kalibrieren; keine Diagnose.
//
// Reine Rechnung.

import type { TestEintrag } from "./fortschrittspfad";

export const FOKUS_PRAEFIX = "Fokus dieses Blocks:";
export const GESPRAECH_NACH_TEST_TAGE = 7;
export const DECKE_AB = 0.9;
export const SCHWELLE_UNTER = 0.8;

/** Die Geschwindigkeit an der VO2max (m/min) nach Daniels: VO2 = -4.60 + 0.182258 v + 0.000104 v². */
export function vVo2maxMProMin(vo2max: number): number | null {
  if (!(vo2max > 20 && vo2max < 95)) return null;
  const a = 0.000104;
  const b = 0.182258;
  const c = -(4.6 + vo2max);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

export type LimiterHypothese = { art: "decke" | "schwelle" | "ausgeglichen" | "fehlt"; text: string };

// Beim Rad: die FTP gegen die beste Leistung ueber 5 Minuten der letzten 90 Tage
// (lib/leistungskurve.ts). Ueblich sind grob 78 bis 85 %; ab 88 % liegt die Schwelle nah an der
// Decke, unter 75 % weit darunter — dieselbe Heuristik wie beim Laufen, mit Athletendaten zu
// kalibrieren. Ab 95 % war in den Daten kein maximaler 5-Min-Einsatz: der Wert stammt aus
// Trainingsfahrten und taugt dann nicht.
export const RAD_DECKE_AB = 0.88;
export const RAD_SCHWELLE_UNTER = 0.75;
export const RAD_KEIN_MAXIMUM_AB = 0.95;

const RAD_ZUSATZTEST =
  "plan ihn als kurzen Zusatztest in der nächsten Testwoche ein (5–6 Min so hart wie gleichmässig möglich), er ersetzt dort eine Qualitätseinheit.";

export function limiterHypothese(a: {
  disziplin: "lauf" | "rad" | null;
  schwellePaceMinPerKm?: number | null;
  vo2maxLauf?: number | null;
  /** Rad: die FTP und die beste Leistung ueber 5 Minuten der letzten 90 Tage. */
  ftpWatts?: number | null;
  p5Watts?: number | null;
}): LimiterHypothese | null {
  if (a.disziplin === "rad") {
    if (!(a.ftpWatts && a.ftpWatts > 0) || !(a.p5Watts && a.p5Watts > 0)) {
      return { art: "fehlt", text: `Für das Rad fehlt ein Bestwert über 5 Minuten aus den letzten 90 Tagen: ${RAD_ZUSATZTEST}` };
    }
    const anteil = a.ftpWatts / a.p5Watts;
    const prozent = Math.round(anteil * 100);
    if (anteil >= RAD_KEIN_MAXIMUM_AB) {
      return {
        art: "fehlt",
        text: `Die FTP liegt bei ${prozent} % der besten 5 Minuten der letzten 90 Tage (${a.p5Watts} W): in den Fahrten war kein maximaler 5-Min-Einsatz dabei, der Wert taugt nicht für eine Hypothese — ${RAD_ZUSATZTEST}`,
      };
    }
    const basis = `Die FTP liegt bei ${prozent} % der besten 5 Minuten der letzten 90 Tage (${a.p5Watts} W, aus Trainingsfahrten — war keine davon ein maximaler Einsatz, ist der echte Wert höher und das Verhältnis kleiner).`;
    if (anteil >= RAD_DECKE_AB) return { art: "decke", text: `${basis} Das ist nah an der Decke: eher die VO2max begrenzt — ein Entwicklungsblock für die VO2max wäre der Hebel.` };
    if (anteil < RAD_SCHWELLE_UNTER) return { art: "schwelle", text: `${basis} Das ist deutlich darunter: Schwellenarbeit ist der grössere Hebel.` };
    return { art: "ausgeglichen", text: `${basis} Schwelle und 5-Min-Leistung liegen im üblichen Verhältnis: die Daten zeigen keinen klaren Engpass, hier entscheidet seine Einschätzung.` };
  }
  if (a.disziplin !== "lauf") return null;
  const v = a.vo2maxLauf != null ? vVo2maxMProMin(a.vo2maxLauf) : null;
  if (!v || !(a.schwellePaceMinPerKm && a.schwellePaceMinPerKm > 2)) {
    return {
      art: "fehlt",
      text: "Für eine Hypothese fehlt die Schwellenpace oder der VO2max-Wert der Uhr: plan einen kurzen Zusatztest in der nächsten Testwoche ein (5–6 Min so schnell wie gleichmässig möglich), er ersetzt dort eine Qualitätseinheit.",
    };
  }
  const anteil = 1000 / a.schwellePaceMinPerKm / v;
  const prozent = Math.round(anteil * 100);
  const basis = `Die Schwelle liegt bei ${prozent} % der Geschwindigkeit an der VO2max (aus der Schwellenpace und dem VO2max-Wert der Uhr).`;
  if (anteil >= DECKE_AB) return { art: "decke", text: `${basis} Das ist nah an der Decke: eher die VO2max begrenzt — ein Entwicklungsblock für die VO2max wäre der Hebel.` };
  if (anteil < SCHWELLE_UNTER) return { art: "schwelle", text: `${basis} Das ist deutlich darunter: Schwellenarbeit ist der grössere Hebel.` };
  return { art: "ausgeglichen", text: `${basis} Schwelle und VO2max liegen im üblichen Verhältnis: die Daten zeigen keinen klaren Engpass, hier entscheidet seine Einschätzung.` };
}

/** Der neueste festgehaltene Fokus im Gedaechtnis (Eintrag mit dem festen Anfang). */
export function vereinbarterFokus(memory: readonly { content: string; createdAt: Date | string }[]): { text: string; am: string } | null {
  const treffer = memory
    .filter((m) => m.content.trim().startsWith(FOKUS_PRAEFIX))
    .map((m) => ({ text: m.content.trim().slice(FOKUS_PRAEFIX.length).trim(), am: new Date(m.createdAt).toISOString().slice(0, 10) }))
    .sort((x, y) => y.am.localeCompare(x.am));
  return treffer[0] ?? null;
}

const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
const datumKurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Faellig: ein Test in den letzten sieben Tagen und seither kein Fokus. */
export function limiterGespraechFaellig(a: { testVerlauf: readonly TestEintrag[] | null | undefined; heute: string; fokus: { am: string } | null }): TestEintrag | null {
  const letzter = [...(a.testVerlauf ?? [])].sort((x, y) => x.datum.localeCompare(y.datum)).pop();
  if (!letzter) return null;
  const alter = tageZwischen(letzter.datum, a.heute);
  if (alter < 0 || alter > GESPRAECH_NACH_TEST_TAGE) return null;
  if (a.fokus && a.fokus.am >= letzter.datum) return null;
  return letzter;
}

/** Die Zeile mit dem vereinbarten Fokus — fuer Chat und Planung. */
export function fokusZeile(fokus: { text: string; am: string } | null): string {
  return fokus ? `Fokus dieses Blocks (vereinbart am ${datumKurz(fokus.am)}): ${fokus.text} Stärken bleiben auf Erhalt.` : "";
}

/** Der Block fuer das Gespraech — nur im Chat, nur wenn faellig. */
export function limiterGespraechBlock(test: TestEintrag | null, hypothese: LimiterHypothese | null): string {
  if (!test) return "";
  return [
    `## Limiter-Gespräch (nach dem Test vom ${datumKurz(test.datum)})`,
    hypothese ? `Daten, als Hypothese und keine Diagnose: ${hypothese.text}` : "",
    "Frag ihn zuerst selbst: wo verliert er im Wettkampf oder Training Zeit, was fühlt sich am härtesten an, was sieht er als seine Schwäche, was hat in früheren Jahren funktioniert? Technik, Taktik, Kopf und Material siehst du nicht in den Daten — dort zählt seine Einschätzung.",
    "Leg den Befund als Hypothese daneben, nenn Widersprüche, und schlag EINEN Fokus für den nächsten Block vor. Eine geringe Zeit in einer Zone ist allein kein Beleg für eine Schwäche.",
    `Stimmt er zu, halte ihn mit manage_memory fest, genau so beginnend: «${FOKUS_PRAEFIX} <was>, weil <warum>». Stärken bleiben auf Erhalt. Frag einmal, nicht in jeder Antwort.`,
  ]
    .filter(Boolean)
    .join("\n");
}
