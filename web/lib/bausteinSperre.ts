// Einzelne Bausteine einer Einheit sperren: Sprünge, Sprints und Antritte, Bergab-Tempo, schwere Kraft.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026, R-122 und R-123) ─
// Eine Beschwerde sperrte bisher ganze Sportarten und Stufen. War sie abgeschlossen, war alles wieder
// erlaubt: im Kraftblock standen Sprünge, obwohl dieselbe Wade innert weniger Wochen zum zweiten Mal
// zurueckgekommen war. Und eine lockere Einheit mit Antritten am Ende galt als locker, auch am
// ersten Tag nach einem Infekt. Beides sind einzelne Bausteine IN einer erlaubten Einheit.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Der gesperrte Baustein faellt aus der Beschreibung, der Rest der Einheit bleibt. Bleibt nichts
// Brauchbares uebrig, tritt die lockere Einheit oder die leichte Kraft an ihre Stelle. Erkannt wird
// am Text, denn die Planzeile kennt keine Uebungen; ein verneintes Wort («ohne Sprünge») zaehlt nicht.
//
// Rein, ohne Datenbank.

import { ersatzArt } from "./ersatzTitel";
import { istBeinOrt } from "./koerperRegion";
import { istSchwereBeinkraft } from "./kraftAbstand";

export type Baustein = "sprung" | "sprint" | "bergab" | "schwereKraft";

export const BAUSTEIN_NAME: Record<Baustein, string> = {
  sprung: "Sprünge",
  sprint: "Sprints und Antritte",
  bergab: "Tempo bergab",
  schwereKraft: "schwere Kraft",
};

const VOR = "(?<![a-zäöüß])";

// «Sprunggelenk» ist keiner, «Sprungkraft» schon. «Hop» und «Jump» stehen in den englischen Uebungsnamen.
const SPRUNG = new RegExp(
  `${VOR}(?:[a-zäöüß-]*sprünge[a-zäöüß]*|[a-zäöüß-]*spruenge[a-zäöüß]*|[a-zäöüß-]*sprung(?!gelenk|schanze|brett)[a-zäöüß]*|[a-z-]*\\s?jumps?(?![a-zäöüß])|[a-z-]*\\s?hops?(?![a-zäöüß])|hüpf[a-zäöüß]*|huepf[a-zäöüß]*|seilspringen|springen|plyo[a-zäöüß]*|skippings?|burpees?|bounds?|bounding|pogos?|umwandlungskraft|reaktiv[a-zäöüß]*|counter.?movements?|landungen|landings?|bodenkontakte?n?)`,
  "gi",
);
const SPRINT = new RegExp(`${VOR}(?:[a-zäöüß-]*sprints?(?![a-zäöüß])|sprinten|antritte?n?(?![a-zäöüß])|steigerung(?:en|s(?:lauf|läufe|läufen|laeufe|laeufen))(?![a-zäöüß])|strides?(?![a-zäöüß])|attacken?(?![a-zäöüß]))`, "gi");
const SPRINT_DISTANZ = /sprint-?\s*(?:distanz|triathlon)|sprinttriathlon/gi;
const BERGAB = new RegExp(
  `${VOR}(?:bergab-?\\s?(?:tempo|intervall[a-zäöüß]*|läufe?n?|laeufe?n?|wiederholung[a-zäöüß]*|sprints?)|downhill-?\\s?(?:tempo|intervall[a-zäöüß]*|repeats?)|(?:schnell|zügig|zuegig|hart|tempo|flott)[^.;,]{0,25}bergab|bergab[^.;,]{0,25}(?:schnell|zügig|zuegig|hart|tempo|flott))`,
  "gi",
);
const SCHWER = new RegExp(`${VOR}(?:maximalkraft|schwere[nrs]?\\s+(?:kraft|lasten?|gewichte?n?|kniebeugen?|kreuzheben)|(?:8[0-9]|9[0-9]|100)\\s*%\\s*(?:1\\s?rm|der maximallast))`, "gi");

const VERNEINUNG = /(?:kein(?:e|en|er|em)?|ohne|nicht|keinerlei|statt|anstelle(?:\s+von)?|weder|noch|verzichte\s+auf)\s+(?:[a-zäöüß-]+,?\s+){0,3}$/i;

/** Steht das Muster im Text, ohne dass es verneint ist? Auch in «ohne Sprünge und Sprints» sind beide verneint. */
function nennt(text: string, muster: RegExp): boolean {
  for (const m of text.matchAll(muster)) {
    const davor = text.slice(0, m.index).split(/[.;!?\n]/).pop() ?? "";
    if (!VERNEINUNG.test(davor)) return true;
  }
  return false;
}

type BausteinZeile = { title: string; detail?: string | null; sessionTyp?: string | null };

/** Welche Bausteine enthaelt diese Einheit? */
export function bausteineIn(z: BausteinZeile): Set<Baustein> {
  // «Locker statt «Lauf mit Sprints»» zitiert, was NICHT stattfindet (lib/ersatzTitel.ts).
  const titel = ersatzArt(z.title) ? "" : z.title;
  const text = `${titel}. ${z.detail ?? ""}`.replace(SPRINT_DISTANZ, " ");
  const out = new Set<Baustein>();
  if (nennt(text, SPRUNG)) out.add("sprung");
  if (nennt(text, SPRINT)) out.add("sprint");
  if (nennt(text, BERGAB)) out.add("bergab");
  if (nennt(text, SCHWER) || istSchwereBeinkraft({ title: titel, detail: z.detail ?? "", sessionTyp: z.sessionTyp ?? null })) out.add("schwereKraft");
  return out;
}

export function gesperrteIn(z: BausteinZeile, gesperrt: ReadonlySet<Baustein>): Baustein[] {
  return gesperrt.size === 0 ? [] : [...bausteineIn(z)].filter((b) => gesperrt.has(b));
}

const MUSTER: Record<Baustein, RegExp> = { sprung: SPRUNG, sprint: SPRINT, bergab: BERGAB, schwereKraft: SCHWER };

/** Der Text ohne die Teile, die einen gesperrten Baustein nennen. */
function ohneTeile(text: string, gesperrt: readonly Baustein[]): string {
  const trifft = (t: string) => gesperrt.some((b) => nennt(t.replace(SPRINT_DISTANZ, " "), MUSTER[b]));
  const saetze = text.split(/(?<=[.;!?])\s+|\n+/);
  const bleibt = saetze.flatMap((satz) => {
    if (!trifft(satz)) return [satz.trim()];
    // Eine Aufzaehlung behaelt ihre uebrigen Teile: «Kniebeugen 3x8, Box Jumps 3x5, Rumpf» → «Kniebeugen 3x8, Rumpf».
    const teile = satz.replace(/[.;!?]\s*$/, "").split(/\s*(?:,|·|\+|;)\s*|\s+(?:und|sowie|dazu|danach|dann|anschliessend)\s+/);
    const rest = teile.filter((t) => t.trim() && !trifft(t));
    return rest.length > 0 && rest.length < teile.length ? [`${rest.join(", ").trim()}.`] : [];
  });
  return bleibt
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ")
    .trim();
}

/** Ein Titel ohne den Baustein: «Lockerer Lauf mit Steigerungen» → «Lockerer Lauf». Null, wenn nichts bleibt. */
function titelOhne(titel: string, gesperrt: readonly Baustein[]): string | null {
  const trifft = (t: string) => gesperrt.some((b) => nennt(t, MUSTER[b]));
  if (!trifft(titel)) return titel;
  const teile = titel.split(/\s*(?:\+|:|,|·|\/|\(|\)|–|—)\s*|\s+(?:mit|und|inkl\.?|plus)\s+/).filter((t) => t.trim());
  const rest = teile.filter((t) => !trifft(t));
  return rest.length > 0 && rest[0].trim().length >= 4 ? rest.join(", ").trim() : null;
}

/** So kurz ist keine Beschreibung mehr, die man ausfuehren kann. */
const DETAIL_MINDESTENS = 12;

/**
 * Die Einheit ohne ihre gesperrten Bausteine. `ersatz` liefert die ganze Einheit, wenn vom Text zu
 * wenig uebrig bleibt oder die schwere Kraft selbst der Inhalt ist. Unveraendert zurueck, wenn nichts
 * Gesperrtes darin steht (dieselbe Referenz).
 */
export function ohneBausteine<T extends BausteinZeile>(z: T, gesperrt: ReadonlySet<Baustein>, ersatz: (z: T, b: Baustein[]) => T): T {
  const treffer = gesperrteIn(z, gesperrt);
  if (treffer.length === 0) return z;
  if (treffer.includes("schwereKraft")) return ersatz(z, treffer);
  const title = titelOhne(z.title, treffer);
  const detail = ohneTeile(z.detail ?? "", treffer);
  if (!title || detail.length < DETAIL_MINDESTENS) return ersatz(z, treffer);
  const neu = { ...z, title, detail } as T;
  return gesperrteIn(neu, gesperrt).length > 0 ? ersatz(z, treffer) : neu;
}

// ── JE REGION ───────────────────────────────────────────────────────────────

/**
 * Was nach einer Beschwerde in dieser Region gesperrt bleibt (STARTWERTE.beschwerde.sperrlisteTage nach
 * «frei»). Der Auftrag nennt Wade, Achillessehne und Fuss; die uebrigen Regionen sind Startwerte zur
 * Bestaetigung durch Fynn (23.12.2026).
 */
const JE_REGION: readonly { muster: RegExp; bausteine: readonly Baustein[] }[] = [
  { muster: /wade|soleus|unterschenkel|perone|achill|fuss|fuß|ferse|sprunggelenk|knöchel|knoechel|schienbein|tibialis|plantar|zeh|sohle/i, bausteine: ["sprung", "sprint", "bergab"] },
  { muster: /knie|patella|menisk|kreuzband|innenband|aussenband|außenband|quadri[cz]eps|oberschenkel\s*vorne|it-?band|tractus/i, bausteine: ["sprung", "bergab"] },
  { muster: /hamstring|ischiocrur|oberschenkel|leiste|schambein|adduktor|hüft|hueft|psoas|gesäss|gesäß|gesaess|glute|sitzbein|piriformis/i, bausteine: ["sprung", "sprint"] },
];

/** An den Beinen ohne eigene Zeile («linkes Bein»): mindestens keine Spruenge. */
const BEIN_OHNE_ZEILE: readonly Baustein[] = ["sprung"];

export function bausteineDerRegion(ort: string): ReadonlySet<Baustein> {
  if (!istBeinOrt(ort)) return new Set();
  return new Set(JE_REGION.find((r) => r.muster.test(ort))?.bausteine ?? BEIN_OHNE_ZEILE);
}

// ── AUFGEFUELLT MIT GEHEN ───────────────────────────────────────────────────

/**
 * «30 Min laufen, den Rest auf 60 Min gehen»: im Wiederaufbau zaehlt nur, was er laeuft (R-124).
 * Gehpausen zwischen Wiederholungen sind gemeint, wenn sie als Auffuellen dastehen.
 */
const MIT_GEHEN_AUFGEFUELLT =
  /(?:rest(?:liche\s+zeit)?|danach|anschliessend|dazu|dann|plus|\+)[^.;]{0,30}(?:gehen|spazier[a-zäöüß]*|walken|marschieren)|(?:gehen|spazier[a-zäöüß]*|walken)[^.;]{0,20}(?:bis\s+(?:auf\s+)?(?:insgesamt\s+)?\d+\s*min|auffüllen|auffuellen)|(?:mit\s+gehen|gehend)[^.;]{0,15}(?:auf|er)?(?:füll|fuell|gänz|gaenz)[a-zäöüß]*/i;

export function mitGehenAufgefuellt(text: string): boolean {
  return MIT_GEHEN_AUFGEFUELLT.test(text);
}
