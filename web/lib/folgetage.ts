// Folgetage (Validator 28): wie viele Fahrtage oder harte Tage hoechstens hintereinander stehen.
//
// Der Abstand harter Tage (lib/harteTage.ts) laesst Paare aus, an denen nur beteiligt ist, was der
// Athlet selbst so hat: zwei Fahrtage am Wochenende, zwei Vereinstrainings. Damit war auch eine Reihe
// von vier Fahrtagen kein Befund. Hier zaehlt die LAENGE der Reihe aus solchen Tagen; ein Reiz der
// Planung daneben bleibt Sache des Abstands.
//
// Zwei Fahrtage hintereinander sind im Motocross normal, der dritte ist eine Entscheidung (Startwert,
// lib/startwerte.ts folgetage, je Sportart im Sportprofil). Hat er selbst eine Regel dazu (lib/festeRegeln.ts, art "folge", auch
// aus dem Plan seines Trainers), gilt nur sie.
//
// Ein Renntag unterbricht die Reihe: mehrere Renntage sind EIN Wettkampf, und die Tage darum haben
// ihre eigenen Regeln. Lager, Rennserie und Blockwoche sind ebenso ausgenommen. Rein, ohne Datenbank.

import { harteTage, type AbstandKontext, type HartZeile } from "./harteTage";
import { hoechstensInFolge } from "./sportProfil";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export type Folge = {
  was: "mx" | "hart";
  /** Alle Tage der Reihe, in Folge. */
  tage: string[];
  hoechstens: number;
};

/**
 * Die Reihen, die laenger sind als vorgesehen und bis heute oder weiter reichen. `fahrtage`: gefahren,
 * ohne dass es im Plan stand. `eigene`: dafuer hat er selbst eine Regel, der Standard gilt nicht.
 * `sport`: seine Hauptsportart, fuer die Zahl der harten Tage.
 */
export function langeFolgen(zeilen: readonly HartZeile[], k: AbstandKontext, a: { fahrtage?: ReadonlySet<string>; eigene?: ReadonlySet<Folge["was"]>; sport?: string | null } = {}): Folge[] {
  const tage = harteTage(zeilen, k);
  const istFahrtag = (d: string) => tage.get(d)?.grund === "Fahrtag" || a.fahrtage?.has(d) === true;
  const zaehlt = (d: string) =>
    (tage.get(d)?.gegeben === true || istFahrtag(d)) && tage.get(d)?.grund !== "Wettkampf" && k.renntage?.has(d) !== true && k.ausgenommenAm?.(d) !== true && k.blockwocheAm?.(d) !== true;
  const out: Folge[] = [];
  let reihe: string[] = [];
  const schliesse = () => {
    const was = reihe.every(istFahrtag) ? "mx" : "hart";
    const hoechstens = hoechstensInFolge(a.sport, was);
    if (reihe.length > hoechstens && a.eigene?.has(was) !== true && reihe[reihe.length - 1] >= k.heute) out.push({ was, tage: reihe, hoechstens });
    reihe = [];
  };
  for (const d of [...new Set([...tage.keys(), ...(a.fahrtage ?? [])])].filter(zaehlt).sort()) {
    if (reihe.length > 0 && shiftIsoDate(reihe[reihe.length - 1], 1) !== d) schliesse();
    reihe.push(d);
  }
  if (reihe.length > 0) schliesse();
  return out;
}

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Der Befund fuer den Coach. */
export const folgeText = (f: Folge): string =>
  `${f.tage.length} ${f.was === "mx" ? "Fahrtage" : "harte Tage"} hintereinander: ${f.tage.map(kurz).join(", ")}. Vorgesehen sind hoechstens ${f.hoechstens} am Stueck, danach ein Tag zum Erholen.`;
