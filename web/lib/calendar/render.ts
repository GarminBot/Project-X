// Kalender fuer den Coach-Kontext — Struktur, keine Inhalte.
//
// Fuer den erklaerten Zweck (freie Fenster finden, mehrtaegige Abwesenheit
// erkennen) braucht das Modell keinen Titel. Der Unterschied ist konkret:
//   "Mi 13.08. 14:00-15:00 belegt"
// statt
//   "Mi 13.08. 14:00-15:00 Onkologie Kontrolle Dr. Meier".
//
// Titel erscheinen nur, wenn der Athlet sie ZWEIFACH freigegeben hat
// (calendars.includeTitles) UND er den Termin selbst angelegt hat — das
// entscheidet schon lib/calendar/normalize.ts, hier kommt dann einfach ein
// Titel an oder nicht.
//
// PLATZIERUNG: dieser Block gehoert in den FLUECHTIGEN Teil des Kontexts
// (jetztBlock), nicht in den gecachten Prefix. Er spiegelt FREMDE Handlungen —
// jeder Kollege, der ein Meeting verschiebt, entwertet ihn. Im gecachten Teil
// wuerde jede solche Aenderung eine Neuschreibung von rund 8'500 Tokens
// ausloesen; im fluechtigen kostet er ein paar Dutzend und kann nichts
// entwerten.

import { shiftIsoDate } from "../time";

export type RenderTermin = {
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
  allDay: boolean;
  busy: boolean;
  title: string | null;
};

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function tagLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  const [, m, t] = iso.split("-");
  return `${WOCHENTAG[d.getUTCDay()]} ${t}.${m}.`;
}

/**
 * Termine zu Tageszeilen verdichten.
 *
 * Mehrtaegige Ganztages-Bloecke werden als Spanne gezeigt ("Mi 13.08. - Fr
 * 15.08.: ganztaegig belegt") statt als drei Zeilen — das ist genau das
 * Muster, an dem eine Abwesenheit erkennbar ist, und es spart Tokens.
 */
export function renderKalender(
  termine: RenderTermin[],
  opts: {
    heute: string;
    tage: number;
    freigegeben: number;
    gesamt: number;
    /** Bereits gefiltert auf belastbare Funde (lib/engines/travel.ts). */
    abwesenheiten?: { vonTag: string; bisTag: string; art: string; titel: string; ort: string | null; grund: string }[];
  },
): string {
  if (opts.gesamt === 0) return "";
  if (opts.freigegeben === 0) {
    return `## Kalender\nVerbunden, aber kein Kalender freigegeben — der Athlet entscheidet das auf /verbindungen. Frag nicht danach, es ist Absicht.`;
  }

  const belegt = termine.filter((t) => t.busy);
  const bis = shiftIsoDate(opts.heute, opts.tage);
  const kopf = `## Kalender (${opts.freigegeben} von ${opts.gesamt} Kalendern freigegeben, ${tagLabel(opts.heute)} bis ${tagLabel(bis)})`;
  if (belegt.length === 0) return `${kopf}\nKeine belegten Termine im Zeitraum.`;

  // Mehrtaegige Ganztages-Bloecke zuerst — sie sind die Kernaussage.
  const zeilen: string[] = [];
  const mehrtaegig = belegt.filter((t) => t.allDay && t.endDate > t.startDate);
  for (const t of mehrtaegig) {
    zeilen.push(`${tagLabel(t.startDate)} - ${tagLabel(t.endDate)}: ganztägig belegt${t.title ? ` (${t.title})` : ""}`);
  }

  // Der Rest je Tag zusammengefasst.
  const proTag = new Map<string, string[]>();
  for (const t of belegt) {
    if (t.allDay && t.endDate > t.startDate) continue;
    const eintrag = t.allDay
      ? `ganztägig${t.title ? ` (${t.title})` : ""}`
      : `${t.startTime ?? "?"}-${t.endTime ?? "?"}${t.title ? ` (${t.title})` : ""}`;
    const liste = proTag.get(t.startDate) ?? [];
    liste.push(eintrag);
    proTag.set(t.startDate, liste);
  }
  for (const [tag, eintraege] of [...proTag.entries()].sort()) {
    // Deckel pro Tag: ein voller Arbeitstag hat zehn Termine, und fuer
    // "wann ist Zeit" reichen die ersten.
    const sichtbar = eintraege.slice(0, 6);
    const rest = eintraege.length - sichtbar.length;
    zeilen.push(`${tagLabel(tag)}: ${sichtbar.join(", ")}${rest > 0 ? ` (+${rest} weitere)` : ""} belegt`);
  }

  // Freie Tage nennen — das ist die eigentlich nuetzliche Information beim
  // Planen, und sie kostet fast nichts.
  const belegteTage = new Set<string>();
  for (const t of belegt) {
    for (let d = t.startDate; d <= t.endDate; d = shiftIsoDate(d, 1)) belegteTage.add(d);
  }
  const frei: string[] = [];
  for (let d = opts.heute, i = 0; i <= opts.tage; d = shiftIsoDate(d, 1), i++) {
    if (!belegteTage.has(d)) frei.push(tagLabel(d));
  }
  if (frei.length > 0) zeilen.push(`Ganz frei: ${frei.slice(0, 12).join(", ")}`);

  // Abwesenheiten zuletzt und ausdruecklich benannt. Sie stehen zwar auch
  // schon als mehrtaegiger Block oben — aber als reine Belegung, aus der das
  // Modell selbst schliessen muesste, dass der Athlet verreist ist. Diese
  // Zeilen sind ein REGEL-Ergebnis (kein Modellschluss) und sagen, worauf es
  // trainingsseitig hinauslaeuft.
  const abw = opts.abwesenheiten ?? [];
  if (abw.length > 0) {
    zeilen.push(
      "Erkannte Abwesenheiten (Regel, kein Rateschluss) — Training an diese Tage anpassen und an Ausrüstung erinnern:",
    );
    for (const a of abw.slice(0, 5)) {
      const spanne = a.vonTag === a.bisTag ? tagLabel(a.vonTag) : `${tagLabel(a.vonTag)} - ${tagLabel(a.bisTag)}`;
      zeilen.push(`- ${spanne}: ${a.art} — ${a.titel}${a.ort ? `, ${a.ort}` : ""} (${a.grund})`);
    }
  }

  return `${kopf}\n${zeilen.join("\n")}`;
}
