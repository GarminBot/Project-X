// Was der Coach zugesagt hat und noch gilt (R-144, 24.12.2026) — fuer den Gespraechsfaden (R-138).
//
// Eine Zusage hat keine eigene Tabelle. Sie steht dort, wo sie wirkt: eine Vorliebe oder Planregel
// als feste Regel (lib/festeRegeln.ts), eine Erinnerung oder Folgeaufgabe als geplante Nachricht,
// «die Einheit bleibt so» als festgehaltene Planzeile. Hier kommen sie wieder zusammen, damit der
// Coach vor einer Antwort sieht, was er schon versprochen hat.
//
// Rein, ohne Datenbank.

import type { SkelettRegel } from "@/db/schema";
import { regelText } from "./festeRegeln";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, weekdayShortZurich, zeitzoneOderZurich } from "./time";

type Quelle = {
  regeln: readonly SkelettRegel[] | null | undefined;
  /** Offene geplante Nachrichten (getOffeneNachrichten). */
  nachrichten: readonly { sendAt: Date; anlass: string | null; text: string; wiederholung?: unknown }[];
  /** Der Plan ab heute. */
  einheiten: readonly { date: string; title: string; pinned?: boolean | null }[];
};

const tagText = (iso: string): string => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const kurz = (t: string): string => {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > 90 ? `${s.slice(0, 87)}…` : s;
};

/** Eine Zeile je Zusage. Alte Regeln ohne Ablauf stehen im Wochenskelett, hier nur die frischen. */
export function offeneZusagen(q: Quelle, tz: string | null | undefined, jetzt: Date = new Date()): string[] {
  const tagVon = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zeitzoneOderZurich(tz) }).format(d);
  const heute = tagVon(jetzt);
  const { frischTage, zeilen } = STARTWERTE.zusagen;
  const seit = shiftIsoDate(heute, -frischTage);
  return [
    ...(q.regeln ?? []).filter((r) => r.ausgesetzt == null && (r.bis != null ? r.bis >= heute : r.am != null && r.am >= seit)).map((r) => regelText(r)),
    ...q.einheiten.filter((e) => e.pinned && e.date >= heute && e.date <= shiftIsoDate(heute, frischTage)).map((e) => `${tagText(e.date)} «${e.title}» bleibt, wie es ist`),
    // Eine Serie laeuft von selbst weiter, sie steht im Block der geplanten Nachrichten.
    ...q.nachrichten.filter((n) => !n.wiederholung).map((n) => `Nachricht am ${tagText(tagVon(n.sendAt))}: ${kurz(n.anlass ? `${n.anlass}, «${n.text}»` : `«${n.text}»`)}`),
  ].slice(0, zeilen);
}
