// Ziel und Kalender in der Hauptsportart, wenn sie keine reine Ausdauersportart ist (Fynns Delta
// vom 14.11.2026, Gegenprobe eines MX-Kontos; die Nummer kommt mit dem Register).
//
// Anlass: das einzige Ziel eines MX-Athleten war ein Wert der FTP auf dem Rad, ohne Rennserie, ohne
// A-Rennen, ohne eine Kennzahl auf dem Motorrad. Der Plan richtete sich damit nach dem Rad, und
// niemand fragte nach dem, worum es dem Athleten geht. Regel: jedes Profil mit MX, Fussball oder
// Hyrox braucht ein Ziel und eine Kennzahl IN der Hauptsportart; ein Ziel im Support (FTP) ist
// erlaubt, aber nie das einzige. Fehlt bei MX der Rennkalender, fragt der Coach nach Rennserie
// und A-Rennen, bevor er Phasen ableitet.
//
// Was der Code weiss: ob das Ziel die Hauptsportart nennt (am Wortlaut), und ob ein Rennen der
// Sportart oder eine Rennserie eingetragen ist. Was er nicht weiss, ist die Kennzahl selbst
// (Rundenzeit, Sprintzeit): die misst der Athlet, der Coach fragt danach und haelt sie fest.
//
// Reine Rechnung.

import type { Sport } from "./framework";

/** Hauptsportarten ohne Ausdauerkern, fuer die die Regel gilt. */
export const HAUPTSPORT_ZIEL_SPORTARTEN: ReadonlySet<string> = new Set(["mx", "fussball", "hyrox"]);

/** Woran ein Ziel in der Hauptsportart zu erkennen ist. */
const ZIEL_WORTE: Record<string, RegExp> = {
  mx: /\b(?:mx|motocross|supercross|sx|enduro|moto|motos|rennen|rennserie|meisterschaft|lauf\s+der\s+meisterschaft|runde|rundenzeit|lap|start|podest|platz|klassement|top\s*-?\s*\d+|punkte|lizenz|kader|nationalteam)\w*/i,
  fussball: /\b(?:fussball|fußball|match|spiel|saison|liga|meisterschaft|aufstieg|stamm|einsatz|sprint|antritt|tor|tore|mannschaft|team|kader|90\s*min)\w*/i,
  hyrox: /\b(?:hyrox|station|wall\s*-?\s*ball|sled|schlitten|roxzone|burpee|lunges?|gesamtzeit|zielzeit|pro\s+division|doubles|wettkampf|rennen|unter\s+\d|sub\s*-?\s*\d)\w*/i,
};

/** Die Kennzahl, nach der der Coach fragt — je Sportart. */
const KENNZAHL: Record<string, string> = {
  mx: "eine Rundenzeit auf seiner Strecke, wie stark die Rundenzeiten über ein Moto abfallen, oder ein Rennresultat",
  fussball: "eine wiederholte Sprintzeit (zum Beispiel 6×30 m) oder Einsatzminuten",
  hyrox: "die Gesamtzeit oder die Zeiten der Stationen",
};

const NAME: Record<string, string> = { mx: "Motocross", fussball: "Fussball", hyrox: "Hyrox" };

export type HauptsportZielLage = {
  sport: string;
  /** Nennt das Ziel die Hauptsportart? */
  zielInHauptsport: boolean;
  /** Nur MX: ist ein kommendes MX-Rennen oder eine Rennserie eingetragen? null = gilt nicht. */
  kalender: boolean | null;
};

export function hauptsportZielLage(a: {
  sport: Sport | string | null | undefined;
  goal: string | null | undefined;
  heute: string;
  races: readonly { date: string; endDate?: string | null; kind?: string | null; sport?: string | null }[];
  /** Die Marker der MX-Rennserien (getRennserien) — sie stehen nicht in `races`. */
  serien?: readonly { bis: string }[];
}): HauptsportZielLage | null {
  const sport = a.sport ?? "";
  if (!HAUPTSPORT_ZIEL_SPORTARTEN.has(sport)) return null;
  const goal = (a.goal ?? "").trim();
  const zielInHauptsport = goal.length > 0 && ZIEL_WORTE[sport].test(goal);
  const kalender =
    sport === "mx"
      ? (a.serien ?? []).some((s) => s.bis >= a.heute) ||
        a.races.some((r) => (r.endDate ?? r.date) >= a.heute && (r.kind ?? "wettkampf") === "wettkampf" && (r.sport == null || r.sport === "mx"))
      : null;
  return { sport, zielInHauptsport, kalender };
}

/**
 * Der Block im Kontext (Chat und Planung) — nur, wenn etwas fehlt. Er sagt dem Coach, wonach er
 * fragt, einmal und bei Gelegenheit, nicht in jeder Antwort.
 */
export function hauptsportZielBlock(l: HauptsportZielLage | null): string {
  if (!l) return "";
  const teile: string[] = [];
  if (!l.zielInHauptsport) {
    teile.push(
      `Sein Ziel nennt ${NAME[l.sport]} nicht. Frag bei Gelegenheit nach einem Ziel IN ${NAME[l.sport]} und nach einer Kennzahl, die er selbst misst (${KENNZAHL[l.sport]}), ` +
        "und halte beides fest (Ziel über update_athlete_settings, die Kennzahl im Gedächtnis). Ein Ziel auf dem Rad oder beim Laufen darf bleiben, aber nie als einziges.",
    );
  }
  if (l.kalender === false) {
    teile.push("Es ist kein MX-Rennen und keine Rennserie eingetragen. Frag nach seiner Rennserie und seinem wichtigsten Rennen (A-Rennen), bevor du Phasen ableitest, und trag sie mit manage_races ein.");
  }
  if (teile.length === 0) return "";
  return `## Ziel in der Hauptsportart\n${teile.join("\n")}\nFrag einmal, nicht in jeder Antwort.`;
}
