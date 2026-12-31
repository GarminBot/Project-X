// Die Ziellage eines Athleten (R-133, R-134): die Leiter zu seinem Ziel, je kommendem Laufwettkampf
// Strecke, Zielzeit und Einteilung, und ob gerade die Tage vor einem Wettkampf laufen.
//
// EINE RECHNUNG FUER ALLE. Der Coach-Kontext (lib/coach.ts), die Antworten der Werkzeuge, die
// Pruefung der Antworten (lib/engines/zielurteil.ts) und die Karte in der App lesen dieses Ergebnis.
// Vorher stand der Standort nur in der Planung, und nur ohne Wettkampf: im Chat hat der Coach frei
// gerechnet, und die Seite zeigte eine andere Zahl.
//
// Rein, ohne Datenbank. Geladen wird in lib/ziellageLaden.ts.

import type { PerformanceSettings } from "@/db/schema";
import type { EigenePrognoseLage } from "./eigenePrognose";
import { distanzAus, leistungszielAus, testPfad, testPfadSaetze, type TestEintrag } from "./fortschrittspfad";
import { STARTWERTE } from "./startwerte";
import {
  einteilungSatz,
  leiterSaetze,
  angeglichen,
  renneinteilung,
  rennspanneSatz,
  rennstrecke,
  renntagSatz,
  rennzielSek,
  standortSatz,
  tageBis,
  wettkampftempoZeile,
  zielleiter,
  zielwertText,
  zielwertVon,
  type Renneinteilung,
  type Rennstrecke,
  type Zielleiter,
  type Zielmass,
  type Zielrennen,
} from "./zielleiter";
import { zielzeitText } from "./prognoseSpanne";
import type { Rennzeit } from "./rennzeit";

const Z = STARTWERTE.zielleiter;
const datum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/**
 * Was sein Zieltext hergibt:
 * zahl       Strecke mit Zeit, oder FTP in Watt
 * strecke    nur die Strecke («Bestzeit über 10 km»)
 * massstab   nichts davon; gemessen wird an einer ueblichen Strecke seiner Sportart
 * gewicht    ein Koerpergewicht: dafuer gibt es keine Leiter (lib/engines/gewichtAussage.ts)
 * ohne       nichts Messbares, und die Sportart hat keinen Test, der eine Zahl liefert
 * leer       kein Zieltext
 */
export type ZielArt = "zahl" | "strecke" | "massstab" | "gewicht" | "ohne" | "leer";

export type Rennlage = {
  name: string;
  date: string;
  tage: number;
  priority: string | null;
  strecke: Rennstrecke | null;
  zielSek: number | null;
  /** Nur mit bekannter Strecke, auf der eine flach gerechnete Zeit gilt. */
  leiter: Zielleiter | null;
  einteilung: Renneinteilung | null;
};

export type Ziellage = {
  heute: string;
  zielArt: ZielArt;
  /** Ein Datum im Zieltext, das vorbei ist: dann gibt es dazu keine Leiter. */
  zielVorbei: string | null;
  leiter: Zielleiter | null;
  /** Je Test seit dem zweiten: im Pfad oder darunter (R-91). Leer ohne Leiter. */
  testSaetze: string[];
  /** Die kommenden Laufwettkaempfe, der naechste zuerst. */
  rennen: Rennlage[];
  /** Der naechste Wettkampf innerhalb der Sperrfrist (lib/startwerte.ts sperrfensterTage), gleich welcher Sportart. */
  sperrfenster: { name: string; date: string; tage: number } | null;
  /** Die gelaufenen Rennen der letzten Wochen mit Zeit und Ziel (null: ohne Zeit): ein Satz darueber schaut zurueck. */
  vorbei?: readonly (Rennzeit | null)[];
};

/** Ein Datum im Zieltext («Halbmarathon am 16.11.26»), als ISO-Tag. */
export function zieldatum(text: string | null | undefined): string | null {
  const m = /(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d{2}|\d{2})(?!\d)/.exec(text ?? "");
  if (!m) return null;
  const [tag, monat, jahr] = [Number(m[1]), Number(m[2]), Number(m[3].length === 2 ? `20${m[3]}` : m[3])];
  if (monat < 1 || monat > 12 || tag < 1 || tag > 31) return null;
  return `${jahr}-${String(monat).padStart(2, "0")}-${String(tag).padStart(2, "0")}`;
}

const GEWICHTSZIEL = /(?<![a-zäöüß])(?:zielgewicht|gewicht|abnehmen|abzunehmen|zunehmen|zuzunehmen)(?![a-zäöüß])|\d\s*(?:kg|kilo)(?![a-zäöüß])/i;

/** Woran sein Ziel gemessen wird. Ohne Zahl und Strecke die uebliche Strecke seiner Sportart. */
export function zielmassAus(goal: string | null | undefined, sport: string | null | undefined): { art: ZielArt; mass: Zielmass | null } {
  const text = (goal ?? "").trim();
  if (!text) return { art: "leer", mass: null };
  const zahl = leistungszielAus(text);
  if (zahl) return { art: "zahl", mass: zahl };
  const strecke = distanzAus(text);
  if (strecke) return { art: "strecke", mass: { art: "strecke", km: strecke.km, label: strecke.label } };
  if (GEWICHTSZIEL.test(text)) return { art: "gewicht", mass: null };
  if (sport === "laufsport") return { art: "massstab", mass: { art: "strecke", km: 10, label: "10 km" } };
  if (sport === "radsport") return { art: "massstab", mass: { art: "ftp", label: "FTP" } };
  return { art: "ohne", mass: null };
}

export type ZiellageEingabe = {
  heute: string;
  goal: string | null | undefined;
  /** Die Hauptsportart. */
  sport: string | null | undefined;
  races: readonly Zielrennen[];
  prognose: EigenePrognoseLage | null | undefined;
  /** Die SICHTBAREN Schwellen (lib/thresholds.ts), mit dem Testverlauf. */
  schwellen: PerformanceSettings | null | undefined;
  /** Felder, deren Wert offen ist oder den Aufzeichnungen widerspricht. */
  ungeklaert?: readonly string[];
  trainingAgeYears: number | null | undefined;
  wiedereinstieg: boolean;
};

export function ziellageAus(a: ZiellageEingabe): Ziellage {
  const basis = { heute: a.heute, prognose: a.prognose, schwellen: a.schwellen, ungeklaert: a.ungeklaert, trainingAgeYears: a.trainingAgeYears, wiedereinstieg: a.wiedereinstieg };
  const { art, mass } = zielmassAus(a.goal, a.sport);
  const zielTag = zieldatum(a.goal);
  const zielVorbei = zielTag != null && zielTag < a.heute ? zielTag : null;
  const eigene = mass && !zielVorbei ? zielleiter({ ...basis, ziel: mass, renntag: zielTag ? { datum: zielTag, name: null } : null }) : null;

  // Ohne eigene Sportart gilt die Hauptsportart, wie ueberall sonst.
  const kommend = a.races
    .filter((r) => r.date >= a.heute && (r.kind == null || r.kind === "wettkampf"))
    .map((r) => ({ ...r, sport: r.sport ?? a.sport }))
    .sort((x, y) => x.date.localeCompare(y.date));
  const einzeln = kommend.flatMap((r): Rennlage[] => {
    const strecke = rennstrecke(r);
    if (!strecke && r.sport !== "laufsport") return [];
    const zielSek = strecke ? rennzielSek(r, strecke, a.goal) : null;
    const flach = strecke != null && (strecke.hoehenmeterJeKm ?? 0) <= Z.maxHoehenmeterJeKm;
    const mitZiel: Zielmass | null = !strecke || !flach ? null : zielSek != null ? { art: "lauf", km: strecke.km, zeitSek: zielSek, label: `${strecke.label} in ${zielzeitText(zielSek)}` } : { art: "strecke", km: strecke.km, label: strecke.label };
    return [
      {
        name: r.name,
        date: r.date,
        tage: tageBis(a.heute, r.date),
        priority: r.priority ?? null,
        strecke,
        zielSek,
        leiter: mitZiel ? zielleiter({ ...basis, ziel: mitZiel, renntag: { datum: r.date, name: r.name } }) : null,
        einteilung: strecke ? renneinteilung({ strecke, zielSek, prognose: a.prognose, schwellen: a.schwellen, ungeklaert: a.ungeklaert }) : null,
      },
    ];
  });

  // Zwei Leitern ueber dieselbe Strecke nennen fuer dasselbe Tempo keine verschiedenen Fristen.
  const alleRennen = einzeln.map((r) => r.leiter);
  const leiter = eigene && angeglichen(eigene, [eigene, ...alleRennen]);
  const rennen = einzeln.map((r) => ({ ...r, leiter: r.leiter && angeglichen(r.leiter, [eigene, ...alleRennen]) }));

  // Ein C-Wettkampf ohne Strecke (ein Meisterschaftsspiel, ein Trainingsrennen) loest nichts aus:
  // im Mannschaftssport waere sonst die ganze Saison Sperrfrist.
  const naechster = kommend.find((r) => tageBis(a.heute, r.date) <= Z.sperrfensterTage && (r.priority !== "C" || rennstrecke(r) != null));

  // Die Tests gegen den Pfad: nur, solange der Wert gilt und noch etwas fehlt.
  const feld: TestEintrag["feld"] = mass?.art === "rad" || mass?.art === "ftp" ? "ftpWatts" : "thresholdPaceMinPerKm";
  const verlauf = (a.schwellen as { testVerlauf?: TestEintrag[] } | null | undefined)?.testVerlauf ?? [];
  const pfad = leiter && !(a.ungeklaert ?? []).includes(feld) ? testPfad({ feld, verlauf, spanne: leiter.jeZyklus }) : null;
  return {
    heute: a.heute,
    zielArt: art,
    zielVorbei,
    leiter,
    testSaetze: pfad ? testPfadSaetze(pfad, { erreicht: leiter?.lage === "erreicht" }) : [],
    rennen,
    sperrfenster: naechster ? { name: naechster.name, date: naechster.date, tage: tageBis(a.heute, naechster.date) } : null,
  };
}

// ── DIE BLOECKE FUER DEN COACH ───────────────────────────────────────────────

const inTagen = (t: number) => (t === 0 ? "heute" : t === 1 ? "morgen" : `in ${t} Tagen`);

/** So viele Wettkaempfe stehen mit Standort im Kontext. */
export const RENNEN_IM_KONTEXT = 2;

/**
 * Hat der Wettkampf dasselbe Ziel wie der Zieltext, dieselbe Strecke und dieselbe Zeit? Dann stehen Standort,
 * Abstand und Stufen schon beim Ziel, und zum Wettkampf fehlt nur, was am Renntag zu erwarten ist.
 */
export const gleichesZiel = (z: Ziellage, r: Rennlage): boolean => z.leiter != null && r.leiter?.ziel.label === z.leiter.ziel.label;

/**
 * Der Block «Zielleiter (gerechnet)». Die Regeln dazu stehen in lib/blockRegeln.ts. Er steht in jeder
 * Nachricht im Kontext: darum keine Aufforderung, von sich aus etwas zu fragen oder vorzuschlagen.
 * Das tut die Antwort des Werkzeugs, einmal, wenn das Ziel entsteht (zielantwort).
 */
export function zielleiterBlock(z: Ziellage, o: { mitWettkampftempo?: boolean } = {}): string {
  const zeilen: string[] = [];
  const l = z.leiter;
  if (z.zielVorbei) {
    zeilen.push(`Sein Zieltext nennt ein Datum, das vorbei ist (${datum(z.zielVorbei)}). Geht es um sein Ziel, frag ihn, was als Nächstes kommt.`);
  } else if (l) {
    const ziel = z.zielArt === "massstab" ? `Sein Ziel hat keine Zahl. Massstab bis dahin: ${l.ziel.label}.` : `Ziel: ${l.ziel.label}${z.zielArt === "strecke" ? " (ohne Zeit)" : ""}, ${l.renntag ? `am ${datum(l.renntag.datum)}` : "ohne Datum."}`;
    zeilen.push([ziel, ...leiterSaetze(l)].join(" "));
    zeilen.push(...z.testSaetze);
    if (z.zielArt === "strecke" || z.zielArt === "massstab") zeilen.push("Ob er es erreicht, lässt sich ohne Zahl nicht sagen. Fragt er danach, schlag ihm die nächste Stufe als messbares Zwischenziel vor.");
    if (o.mitWettkampftempo) zeilen.push(wettkampftempoZeile(l));
  } else if (z.zielArt === "ohne") {
    zeilen.push("Zu seinem Ziel gibt es keinen Test, der eine Zahl liefert: sag nie, ob es erreichbar ist. Fragt er danach, klär mit ihm, woran er den Fortschritt messen will.");
  }
  // Das Rennen, dessen Datum schon im Zieltext steht, nicht ein zweites Mal.
  for (const r of z.rennen.filter((x) => x.leiter && x.tage > Z.sperrfensterTage && x.date !== l?.renntag?.datum).slice(0, RENNEN_IM_KONTEXT)) {
    const rl = r.leiter as Zielleiter;
    const ziel = r.zielSek != null ? `Ziel ${zielzeitText(r.zielSek)}` : "ohne Zielzeit";
    const gleich = gleichesZiel(z, r);
    const saetze = gleich ? ["Dasselbe Ziel wie oben.", renntagSatz(rl)].filter(Boolean) : leiterSaetze(rl);
    zeilen.push([`${r.name} am ${datum(r.date)} (${rl.ziel.label.replace(/ in .*$/, "")}, ${ziel}):`, ...saetze].join(" "));
    if (o.mitWettkampftempo && !gleich) zeilen.push(wettkampftempoZeile(rl));
  }
  const text = zeilen.filter(Boolean);
  return text.length > 0 ? ["## Zielleiter (gerechnet)", ...text].join("\n") : "";
}

/** Der Block fuer die Tage vor einem Wettkampf: Spanne und Einteilung statt eines Urteils. */
export function renneinteilungBlock(z: Ziellage): string {
  const s = z.sperrfenster;
  if (!s) return "";
  const kopf = `## Renneinteilung ${s.name} (${datum(s.date)}, ${inTagen(s.tage)}, gerechnet)`;
  const r = z.rennen.find((x) => x.date === s.date && x.name === s.name);
  if (!r) return `${kopf}\nKeine gerechnete Zeit für diesen Wettkampf. Sprich über Ablauf, Einteilung nach Anstrengung und Verpflegung, nicht darüber, ob das Ziel erreichbar ist.`;
  // Der Block steht in jeder Nachricht: «frag nach …» ohne Bedingung waere jeden Tag dieselbe Frage.
  if (!r.strecke) return `${kopf}\nDie Strecke steht nicht fest: nenn keine Zeit. Geht es im Gespräch um dieses Rennen, frag nach Distanz und Zielzeit und trag beides mit manage_races ein, dann gibt es eine Einteilung.`;
  if (!r.einteilung) {
    const hoch = (r.strecke.hoehenmeterJeKm ?? 0) > Z.maxHoehenmeterJeKm;
    return `${kopf}\n${hoch ? "Zu viele Höhenmeter für eine flach gerechnete Zeit: nenn keine." : "Es fehlt eine Grundlage für eine Zeit: nenn keine."} Einteilung nach Anstrengung: verhalten anlaufen, gleichmässige Anstrengung, erst im letzten Drittel zulegen.`;
  }
  const e = r.einteilung;
  const ziel =
    e.ziel == null || r.zielSek == null
      ? ""
      : e.ziel === "in"
        ? ` Sein Ziel ${zielzeitText(r.zielSek)} liegt in dieser Spanne.`
        : e.ziel === "langsamer"
          ? ` Sein Ziel ${zielzeitText(r.zielSek)} ist langsamer als diese Spanne.`
          : ` Sein Ziel ${zielzeitText(r.zielSek)} liegt vor dem schnellen Ende: sprich das nicht von dir aus an. Fragt er, nenn die Spanne, und dass die Einteilung mit ihrem schnellen Ende rechnet.`;
  return `${kopf}\n${r.strecke.label}, flache Strecke angenommen: ${rennspanneSatz(e)}.${ziel}\nEinteilung: ${einteilungSatz(e)}`;
}

/** Beide Bloecke, in dieser Reihenfolge; "" ohne Ziel und ohne Wettkampf. */
export function ziellageBloecke(z: Ziellage, o: { mitWettkampftempo?: boolean } = {}): string {
  return [renneinteilungBlock(z), zielleiterBlock(z, o)].filter(Boolean).join("\n\n");
}

// ── DIE ANTWORT DER WERKZEUGE ────────────────────────────────────────────────

/**
 * Was der Coach nach dem Anlegen oder Aendern eines Ziels und nach einem Test zurueckbekommt. Beim
 * Anlegen, und nur dann, spricht er einen grossen Abstand von sich aus an: einmal, mit Stufen.
 */
export function zielantwort(l: Zielleiter | null, anlass: "ziel" | "test" = "ziel"): string {
  if (!l) return "";
  const saetze = leiterSaetze(l).join(" ");
  const wert = zielwertVon(l.ziel);
  if (l.lage === "offen") return anlass === "test" ? "" : " Standort offen: Es fehlt ein Test. Sag nicht, ob das Ziel erreichbar ist, und schlag den Test vor.";
  if (l.lage === "weit" && wert != null && anlass === "ziel") {
    const erste = l.stufen[0];
    const stufe = erste && l.stufen.length > 1 ? ` und schlag ${zielwertText(l.ziel, erste.wert)} als erste Stufe vor` : "";
    return ` Gerechnet: ${saetze} Der Abstand ist gross: Sag es ihm jetzt einmal offen${stufe}, ohne ihm das Ziel auszureden. Danach bringst du es nicht mehr von dir aus auf.`;
  }
  if (l.lage === "ohneZahl") return ` Gerechnet: ${saetze} ${anlass === "test" ? "Nenn ihm Standort und nächste Stufe in einem Satz." : "Das Ziel hat keine Zahl: Schlag ihm diese Stufe als messbares Zwischenziel vor."}`;
  // Ein erreichtes Ziel zieht den Plan nicht mehr: er entscheidet, was als Naechstes kommt.
  if (l.lage === "erreicht") return ` Gerechnet: ${saetze} Sag es ihm, und frag ihn einmal, ob er das Ziel höher setzen will.`;
  return ` Gerechnet: ${saetze} Nenn ihm ${l.lage === "spanne" ? "den Standort" : "Standort und nächste Stufe"} in einem Satz.`;
}

/** Nach dem Speichern des Zieltexts. */
export function antwortAufZiel(z: Ziellage): string {
  if (z.zielVorbei) return ` Im Zieltext steht ein Datum, das vorbei ist (${datum(z.zielVorbei)}): Frag ihn, was gemeint ist.`;
  if (z.leiter) return zielantwort(z.leiter);
  return z.zielArt === "ohne" ? " Zu diesem Ziel gibt es keinen Test, der eine Zahl liefert: Klär mit ihm einmal, woran er den Fortschritt messen will, und sag nicht, ob es erreichbar ist." : "";
}

/** Nach einem Test: Standort und naechste Stufe zu seinem Ziel, sonst zum naechsten Wettkampf mit Strecke. */
export function antwortAufTest(z: Ziellage): string {
  const l = z.leiter ?? z.rennen.find((r) => r.leiter)?.leiter ?? null;
  const text = zielantwort(l, "test");
  return text && z.leiter ? [text, ...z.testSaetze].join(" ") : text;
}

/**
 * Nach dem Eintragen oder Aendern eines Laufrennens: was Strecke und Zielzeit ergeben, und was in der
 * Notiz nicht zu lesen war. "" fuer andere Sportarten.
 */
export function rennantwort(z: Ziellage, gesucht: { name: string; date: string }, o: { suchtStrecke?: boolean } = {}): string {
  const r = z.rennen.find((x) => x.date === gesucht.date && x.name === gesucht.name);
  if (!r) return "";
  const nachZiel = r.zielSek == null ? " Eine Zielzeit habe ich nicht erkannt: Frag ihn einmal danach und schreib sie mit update in die Notiz («Zielzeit 30:00»)." : "";
  if (!r.strecke) {
    return o.suchtStrecke ? nachZiel : " Die Distanz habe ich nicht erkannt: Frag ihn einmal nach Distanz und Zielzeit und schreib beides mit update in die Notiz («7.5 km, Zielzeit 30:00»). Dann rechne ich Standort und Einteilung.";
  }
  if (!r.leiter) return ` So viele Höhenmeter lassen sich nicht flach rechnen: nenn keine Zeit.${nachZiel}`;
  const e = r.einteilung;
  if (r.tage <= Z.sperrfensterTage) return e ? ` Gerechnet: ${r.strecke.label}, flache Strecke angenommen: ${rennspanneSatz(e)}. Einteilung: ${einteilungSatz(e)}${nachZiel}` : nachZiel;
  if (r.zielSek != null) return zielantwort(r.leiter);
  return r.leiter.standort ? ` Gerechnet: ${[standortSatz(r.leiter), renntagSatz(r.leiter)].filter(Boolean).join(" ")}${nachZiel}` : nachZiel;
}
