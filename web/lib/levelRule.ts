// Einstufung Einsteiger / Amateur / Elite — als Regel, nicht als Bauchgefuehl.
//
// WARUM ES DAS BRAUCHT: ein Athlet mit 10 Jahren Fussball (mind. 2x/Woche),
// jahrelanger Laufpraxis und "20 km gehen locker" wurde im Kennenlernen als
// EINSTEIGER gefuehrt und musste sich selbst korrigieren. Das Referenz-
// dokument definiert genau, was die drei Stufen BEDEUTEN (R-03: kein
// 3:1-Block fuer Einsteiger; 3.2: eigene Testfrequenz je Stufe; 4: RPE statt
// Pace/Laktat als Steuergroesse) — aber nirgends, wie man jemanden einstuft.
// Diese Luecke hat das Modell frei gefuellt.
//
// Die Stufe ist folgenreich: sie entscheidet ueber Periodisierung, Test-
// frequenz, die Steuergroesse und ob ueberhaupt zwei Einheiten an einem Tag
// geplant werden duerfen (8.4 verbietet das fuer Einsteiger). Eine zu
// vorsichtige Einstufung nimmt einem erfahrenen Athleten genau die Struktur,
// die ihn weiterbringt.
//
// DIE ENTSCHEIDENDE UMKEHRUNG: Amateur ist die VORGABE. "Einsteiger" braucht
// einen positiven Beleg, nicht das Fehlen eines Belegs. Vorher lief es
// andersherum — wer nichts Gegenteiliges sagte, galt als Anfaenger.
import type { Level } from "./framework";
import { classifySport } from "./trainingLoad";
import { FUNDAMENT_PAUSE_WOCHEN } from "./fundamentGrenzen";
import { zaehltZumUmfang } from "./pistentag";

export type LevelEingaben = {
  /** Jahre regelmaessiges Training in IRGENDEINER Ausdauer-/Mannschaftssportart. */
  jahre?: number | null;
  /** Laengste Distanz, die er sicher schafft (km) — genannt oder aus der Historie. */
  longestKm?: number | null;
  /** Einheiten pro Woche im Schnitt (genannt oder aus der Historie). */
  einheitenProWoche?: number | null;
  /** Wochenstunden im Schnitt. */
  wochenStunden?: number | null;
  /** Misst er Laktat / trainiert nach Schwellenwerten aus einem echten Test? */
  laktatGesteuert?: boolean;
  /** Hat er das ausdruecklich selbst gesagt? Dann gilt seine Aussage. */
  selbstEingestuft?: Level | null;
  /** Wie lange die Pause war, nach der er gerade wieder einsteigt (Wochen, 0 = keine). */
  pauseWochen?: number | null;
};

export type LevelVorschlag = {
  level: Level;
  /** Ein Satz, den der Coach woertlich verwenden kann. */
  begruendung: string;
  /** Welche Angabe wuerde die Einstufung sicherer machen? Leer = ausreichend belegt. */
  fehlend: string[];
  /**
   * Ein Wiedereinstieg statt eines Einsteigers (Fynns Trainingsdokument 11.4): wer
   * schon mindestens ein Jahr trainiert hat und HEUTE wenig macht, ist Amateur mit
   * einer Fundamentphase der Art "wiedereinstieg", kein Neuling. true heisst: die
   * Einstufung kommt aus diesem Grund (wenig Training oder eine genannte Pause).
   */
  wiedereinstieg?: boolean;
};

/**
 * ELITE wird NIE automatisch vergeben.
 *
 * Das Dokument koppelt Elite durchgehend an Laborsteuerung ("Elite mit vollem
 * Laktat-Stufentest", "Elite: Laktat 2,5-4 mmol"). Wer danach trainiert, weiss
 * es und sagt es. Automatisch vergeben wuerde es eine Testfrequenz und ein
 * Steuerungsmodell erzwingen, fuer das die Messmittel fehlen.
 */
export function schlageLevelVor(e: LevelEingaben): LevelVorschlag {
  const fehlend: string[] = [];
  if (e.jahre == null) fehlend.push("wie lange er schon regelmaessig trainiert");
  if (e.longestKm == null && e.einheitenProWoche == null && e.wochenStunden == null) {
    fehlend.push("wie viel er aktuell pro Woche macht");
  }

  // Eigene Aussage gewinnt — aber Elite nur mit Laktatsteuerung, sonst waere
  // es eine Selbsteinschaetzung, die das Trainingsmodell nicht traegt.
  if (e.selbstEingestuft) {
    if (e.selbstEingestuft !== "elite" || e.laktatGesteuert) {
      return {
        level: e.selbstEingestuft,
        begruendung: `Du hast dich selbst als ${label(e.selbstEingestuft)} eingeordnet — dabei bleibt es.`,
        fehlend: [],
      };
    }
    return {
      level: "amateur",
      begruendung:
        "Elite steuert ueber Laktatwerte aus einem Stufentest. Ohne die " +
        "Messung fuehre ich dich als Amateur — das aendert nichts an deinem Volumen, nur an der Steuergroesse.",
      fehlend: ["ob du nach Laktatwerten aus einem Stufentest trainierst"],
    };
  }

  if (e.laktatGesteuert && (e.wochenStunden ?? 0) >= 10) {
    return {
      level: "elite",
      begruendung: "Du trainierst nach Laktatwerten aus einem Stufentest und mit hohem Volumen — das ist die Elite-Steuerung.",
      fehlend,
    };
  }

  // Einsteiger braucht einen POSITIVEN Beleg. Jeder einzelne dieser Punkte
  // reicht; keiner davon ist bei einem erfahrenen Athleten je erfuellt.
  //
  // ── WENIG TRAINING HEUTE IST BEI TRAININGSJAHREN EIN WIEDEREINSTIEG ─────
  //
  // Gemessen am 11.11.2026: ein Konto mit ZWOELF Trainingsjahren stand als
  // Einsteiger, weil es gerade unter zwei Einheiten pro Woche machte. Damit
  // verwechselte die Regel die Leistungsklasse mit der Vorsichtsphase. Das
  // Trainingsdokument (11.4) trennt beides: wer Trainingsjahre hat, ist Amateur
  // mit einer Fundamentphase der Art "wiedereinstieg". Unter zwei Einheiten und
  // kurze Strecken sind deshalb nur OHNE Trainingsjahre ein Beleg fuer Einsteiger.
  const erfahren = e.jahre != null && e.jahre >= 1;
  const gruende: string[] = [];
  if (e.jahre != null && e.jahre < 1) gruende.push("du trainierst seit weniger als einem Jahr regelmaessig");
  if (!erfahren && e.einheitenProWoche != null && e.einheitenProWoche < 2) gruende.push("du kommst auf unter zwei Einheiten pro Woche");
  if (!erfahren && e.longestKm != null && e.longestKm < 5) gruende.push("laengere Strecken als 5 km sind noch neu fuer dich");
  const wenigHeute = (e.einheitenProWoche != null && e.einheitenProWoche < 2) || (e.longestKm != null && e.longestKm < 5);
  const langePause = (e.pauseWochen ?? 0) >= FUNDAMENT_PAUSE_WOCHEN;
  if (erfahren && (langePause || wenigHeute)) {
    return {
      level: "amateur",
      begruendung:
        `Ich fuehre dich als Amateur — ${e.jahre} Jahre regelmaessiges Training zaehlen. ` +
        (langePause
          ? `Nach ${e.pauseWochen} Wochen Pause beginnst du mit einer Fundamentphase: vorsichtig aufbauen, eine Schwelleneinheit pro Woche, bis die Kriterien erfuellt sind.`
          : "Dass du gerade wenig machst, ist ein Wiedereinstieg, kein Neuanfang."),
      fehlend,
      wiedereinstieg: true,
    };
  }

  if (gruende.length > 0) {
    return {
      level: "einsteiger",
      begruendung: `Ich fuehre dich als Einsteiger, weil ${gruende.join(" und ")}. Das heisst: gleichmaessige Steigerung mit lockeren Einheiten und ab und zu einem Tempo, und Steuerung nach Gefuehl statt nach Pace.`,
      fehlend,
    };
  }

  return {
    level: "amateur",
    begruendung: begruendungAmateur(e),
    fehlend,
  };
}

function begruendungAmateur(e: LevelEingaben): string {
  const belege: string[] = [];
  if (e.jahre != null && e.jahre >= 1) belege.push(`${e.jahre} Jahre regelmaessiges Training`);
  if (e.longestKm != null && e.longestKm >= 5) belege.push(`${e.longestKm} km schaffst du sicher`);
  if (e.einheitenProWoche != null && e.einheitenProWoche >= 2) belege.push(`rund ${e.einheitenProWoche} Einheiten pro Woche`);
  return belege.length > 0
    ? `Ich fuehre dich als Amateur — ${belege.join(", ")}. Damit bekommst du gezielte harte Einheiten und Steuerung nach Puls/Pace statt nur nach Gefuehl.`
    : "Ich fuehre dich vorlaeufig als Amateur. Das ist die Vorgabe, solange nichts fuer Einsteiger spricht — sag mir, wenn du gerade erst anfaengst.";
}

function label(l: Level): string {
  return l === "einsteiger" ? "Einsteiger" : l === "elite" ? "Elite" : "Amateur";
}

/**
 * Was sich aus der TRAININGSHISTORIE ablesen laesst — ohne den Athleten zu
 * fragen. Ersetzt seine Aussagen nicht, sondern stuetzt sie: wer seit Monaten
 * viermal pro Woche laeuft, ist kein Anfaenger, egal wie bescheiden er es
 * formuliert.
 */
/**
 * `distanzSportart` (hauptSportBucket, lib/sportreihe.ts): die laengste Strecke
 * nur aus DIESER Sportart. Vorher ueber alle Einheiten — eine Laeuferin mit
 * einer 80-km-Radtour bekam "Mehr als 25 km" als Laufdistanz vorbelegt.
 * Einheiten pro Woche und Stunden bleiben ueber alle Sportarten.
 */
export function eingabenAusHistorie(
  activities: { date: string; distanceKm: number | null; durationMin: number | null; type?: string | null; title: string | null | undefined }[],
  heute: string,
  distanzSportart?: "run" | "ride",
): Pick<LevelEingaben, "longestKm" | "einheitenProWoche" | "wochenStunden"> {
  if (activities.length === 0) return {};
  const grenze = new Date(`${heute}T00:00:00Z`).getTime() - 56 * 86_400_000; // 8 Wochen
  const jung = activities.filter((a) => new Date(`${a.date}T00:00:00Z`).getTime() >= grenze && zaehltZumUmfang(a));
  if (jung.length === 0) return {};

  // Ueber die tatsaechlich abgedeckte Spanne rechnen, nicht stur durch 8: ein
  // Konto, das erst seit zwei Wochen synchronisiert, saehe sonst aus wie
  // jemand, der kaum trainiert.
  const daten = jung.map((a) => new Date(`${a.date}T00:00:00Z`).getTime());
  const spanneTage = Math.max(7, (Math.max(...daten) - Math.min(...daten)) / 86_400_000 + 1);
  const wochen = spanneTage / 7;

  const fuerDistanz = distanzSportart ? jung.filter((a) => a.type != null && classifySport(a.type) === distanzSportart) : jung;
  const longestKm = Math.max(0, ...fuerDistanz.map((a) => a.distanceKm ?? 0));
  const minuten = jung.reduce((s, a) => s + (a.durationMin ?? 0), 0);
  return {
    longestKm: longestKm > 0 ? Math.round(longestKm * 10) / 10 : null,
    einheitenProWoche: Math.round((jung.length / wochen) * 10) / 10,
    wochenStunden: Math.round((minuten / 60 / wochen) * 10) / 10,
  };
}
