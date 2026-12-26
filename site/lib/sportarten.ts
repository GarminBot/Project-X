/**
 * Die Seiten je Sportart unter /trainingsplan/<adresse> — eine Markdown-Datei
 * je Sportart in content/sportarten/ (seit dem 12.11.2026). Der Dateiname ist
 * die Adresse, das Kopffeld `sportart` der Name aus der App
 * (web/lib/sportProfil.ts, gelesen in lib/zahlen.ts).
 *
 * WARUM EIGENE SEITEN: bis dahin stand jede Sportart nur als Kachel auf der
 * Startseite. Wer „Trainingsplan Rennrad“ oder „Hyrox Trainingsplan“ sucht,
 * fand keine Seite, die die Frage beantwortet (Messung in ANLEITUNG-SEO.md).
 *
 * Fehlt eine Sportart, steht eine doppelt oder ist ein Kopf unvollständig,
 * bricht der Bau — mit allen Befunden auf einmal (lib/sportRegeln.ts). Eine
 * Sportart der App ohne Seite wäre eine Kachel, die ins Leere zeigt.
 *
 * Wie jeder Text der Website: Zahlen stehen als Platzhalter und kommen aus
 * dem Code der App (lib/zahlen.ts).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { extraPlatzhalter } from "./inhalte";
import { trenneKopf } from "./kopf";
import { SPORT_SEITE } from "./navigation";
import { artikelAdressen, inAppReihenfolge, sportFehler, type SportKopf, type SportStand } from "./sportRegeln";
import { fuelle, ZAHLEN } from "./zahlen";

export const SPORT_ORDNER = path.join(process.cwd(), "content", "sportarten");

/** Unter dieser Adresse liegen die Übersicht und die Seiten je Sportart (lib/navigation.ts). */
export const SPORT_PFAD = SPORT_SEITE.pfad;

export type SportSeite = Omit<SportKopf, "stand"> & {
  stand: SportStand;
  /** Ein zweiter ehrlicher Satz, z. B. zur Studienlage (Kopffeld `hinweis`, freiwillig). */
  hinweis: string | null;
  /** Wissensartikel zum Weiterlesen (Kopffeld `artikel`, Adressen unter /wissen/). */
  artikel: string[];
  text: string;
};

export function sportSeiten(): SportSeite[] {
  if (!existsSync(SPORT_ORDNER)) throw new Error("content/sportarten/ fehlt — jede Sportart der App braucht eine Seite");
  const extra = extraPlatzhalter();
  const seiten: SportSeite[] = [];
  for (const datei of readdirSync(SPORT_ORDNER)) {
    if (!datei.endsWith(".md")) continue;
    const { kopf, text } = trenneKopf(readFileSync(path.join(SPORT_ORDNER, datei), "utf8"));
    const f = (name: string) => fuelle(kopf[name] ?? "", extra).trim();
    seiten.push({
      slug: datei.slice(0, -3),
      sportart: f("sportart"),
      titel: f("titel"),
      seitentitel: f("seitentitel"),
      beschreibung: f("beschreibung"),
      untertitel: f("untertitel"),
      kachel: f("kachel"),
      // Geprüft gleich unten: ein anderer Wert als „erprobt“ oder „gebaut“ bricht den Bau.
      stand: f("stand") as SportStand,
      hinweis: f("hinweis") || null,
      artikel: artikelAdressen(kopf.artikel),
      text: fuelle(text, extra),
    });
  }
  const fehler = sportFehler(seiten, ZAHLEN.sportarten);
  if (fehler.length > 0) throw new Error(`Seiten je Sportart:\n- ${fehler.join("\n- ")}`);
  return inAppReihenfolge(seiten, ZAHLEN.sportarten);
}

export function sportSeite(slug: string): SportSeite | null {
  return sportSeiten().find((s) => s.slug === slug) ?? null;
}

/** Die Seite einer Sportart der App — es gibt sie immer, sonst wäre der Bau schon gebrochen. */
export function sportSeiteFuer(sportart: string): SportSeite {
  const s = sportSeiten().find((x) => x.sportart === sportart);
  if (!s) throw new Error(`Sportart ohne Seite: ${sportart}`);
  return s;
}

export function sportAdresse(s: Pick<SportSeite, "slug">): string {
  return `${SPORT_PFAD}/${s.slug}`;
}
