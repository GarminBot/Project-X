// Wann eine Nachricht, die der Coach von sich aus schreibt, Essen und Trinken
// anspricht — EINE Regel fuer den Morgengruss (lib/briefing.ts) und die
// Nachricht nach dem Training (lib/sync.ts).
//
// ── DER ANLASS, 30.10.2026 ──────────────────────────────────────────────────
// Fynn: "essensvorschläge sollten nicht jeden tag und schon gar nicht jede
// nachricht kommen, das stört nur". Gemessen seit dem Modellwechsel am
// 25.10.: JEDE Morgennachricht JEDES Kontos hatte einen Essensvorschlag (37
// von 37), und fast jede Nachricht nach dem Training sagte, was und wie viel
// er jetzt trinken und essen soll. Der Grund stand in den Anweisungen: der
// Morgengruss machte den Vorschlag, sobald ein Tagesbedarf gerechnet war —
// das ist er bei jedem mit Koerperdaten —, und die Nachricht nach dem Training
// verlangte "genau einen praktischen Hinweis (Essen, Trinken, Dehnen, Schlaf)".
//
// Ein Hinweis lohnt sich, wenn das Essen HEUTE etwas aendert: eine lange oder
// harte Einheit, ein Spiel oder Wettkampf, zwei Einheiten am Tag. An einem
// lockeren Tag ist er Rauschen, und wer ihn jeden Tag liest, liest ihn an dem
// Tag nicht mehr, an dem er zaehlt.
//
// ── UND SEIT DEM 01.11.2026 ENTSCHEIDET ER SELBST ───────────────────────────
// Fynn: "dies soll anschaltbar und abschaltbar sein auf der /coach seite.
// oder auch nur teils (nur in der morgennachricht)". Aus drei Entwuerfen
// gewaehlt: EINE Wahl mit drei Stufen (ESSEN_HINWEISE), kein Mittag, und auch
// mit eingeschaltetem Moment nur an Tagen, an denen es zaehlt. Die Stufe
// entscheidet hier, nicht beim Aufrufer — Morgengruss, Rueckmeldung und
// Abend-Hinweis fragen dieselben drei Funktionen.
//
// Eine Warnung bei zu wenig Energie (## Energieverfuegbarkeit, MASSNAHME)
// gehoert NICHT dazu: sie ist ein Gesundheitshinweis wie der Alarm, kein
// Essensvorschlag, und kommt in jeder Stufe.
//
// Importiert nur gating.ts (sessionTypAusText), damit briefing.ts und sync.ts
// ihn ohne neue Kanten laden.

import { sessionTypAusText } from "./gating";

/**
 * Wann der Coach Essen und Trinken von sich aus anspricht — die Einstellung
 * auf /coach (`athlete_profiles.essen_hinweise`). Fragen kann der Athlet in
 * jeder Stufe; im Chat gilt ohnehin "nur auf Frage" (lib/coach.ts).
 *
 * - "zaehlt": Morgengruss, Rueckmeldung nach dem Training und Abend-Hinweis,
 *   je an Tagen, an denen Essen etwas aendert. Das Verhalten vom 30.10. und
 *   deshalb der Standard: wer nie umstellt, merkt nichts.
 * - "morgens": nur der Morgengruss, an denselben Tagen.
 * - "aus": nie von sich aus.
 */
export const ESSEN_HINWEISE = ["aus", "morgens", "zaehlt"] as const;
export type EssenHinweise = (typeof ESSEN_HINWEISE)[number];
/** Gleich dem Default der Spalte in db/schema.ts (tests/essenHinweise.test.mjs haelt beide gleich). */
export const ESSEN_HINWEISE_STANDARD: EssenHinweise = "zaehlt";

export function istEssenHinweise(v: unknown): v is EssenHinweise {
  return typeof v === "string" && (ESSEN_HINWEISE as readonly string[]).includes(v);
}

/** Aufloesen statt casten (wie loeseReplyLength): ein falscher Wert in der Spalte faellt auf den Standard. */
export function loeseEssenHinweise(v: unknown): EssenHinweise {
  return istEssenHinweise(v) ? v : ESSEN_HINWEISE_STANDARD;
}

/** Was /coach anzeigt, in der Reihenfolge der Auswahl. */
export const ESSEN_HINWEISE_ANZEIGE: { id: EssenHinweise; name: string; beschreibung: string }[] = [
  { id: "aus", name: "Nur wenn ich frage", beschreibung: "Kein Esstipp von sich aus" },
  { id: "morgens", name: "Nur am Morgen", beschreibung: "In der Morgennachricht" },
  { id: "zaehlt", name: "Wenn es zählt", beschreibung: "Morgens, nach dem Training, abends" },
];

/** Die Stufe in einem Satz — fuer das Werkzeug und den Kontext des Coachs. */
export function essenHinweiseText(stufe: EssenHinweise): string {
  return stufe === "aus"
    ? "nur, wenn er fragt — von sich aus kein Wort zu Essen und Trinken"
    : stufe === "morgens"
      ? "nur in der Morgennachricht, an Tagen, an denen es zaehlt — nach dem Training und abends nicht"
      : "morgens, nach dem Training und abends, je an Tagen, an denen es zaehlt";
}

/** Ab dieser geplanten Tagesdauer ist es ein langer Tag. */
export const LANGER_TAG_MIN = 90;
/** Ab dieser Dauer einer Einheit lohnt sich danach ein Hinweis zum Auffuellen. */
export const LANGE_EINHEIT_MIN = 75;

export type GeplanteEinheit = {
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
};

const typVon = (e: GeplanteEinheit) => e.sessionTyp ?? sessionTypAusText(e.title, e.detail ?? "");

/** Die Einheiten, die zaehlen — ein Ruhetag ist keine. */
function echte(einheiten: readonly GeplanteEinheit[]): GeplanteEinheit[] {
  return einheiten.filter((e) => typVon(e) !== "ruhe");
}

/**
 * Lohnt sich heute ein Essensvorschlag fuer den Tag (Morgengruss)? Mit dem
 * Grund, der in die Zeile fuer das Modell kommt.
 */
export function essensvorschlagHeute(
  heute: readonly GeplanteEinheit[],
  /**
   * Ein Wettkampf oder Match heute. Er steht NICHT als Planzeile, sondern
   * kommt aus `races` (CLAUDE.md: "Wettkämpfe werden aufgelöst, nicht
   * kopiert") — ohne diesen Schalter bekaeme ausgerechnet der Spieltag keinen
   * Vorschlag.
   */
  wettkampfHeute = false,
  /** Seine Einstellung auf /coach. Fehlt sie, gilt der Standard. */
  stufe: EssenHinweise = ESSEN_HINWEISE_STANDARD,
): { ja: boolean; grund: string } {
  if (stufe === "aus") return { ja: false, grund: "er will von sich aus keine Hinweise zu Essen und Trinken (Einstellung)" };
  if (wettkampfHeute) return { ja: true, grund: "Wettkampf oder Spiel heute" };
  const e = echte(heute);
  if (e.length === 0) return { ja: false, grund: "Ruhetag" };
  if (e.length >= 2) return { ja: true, grund: "zwei Einheiten heute" };
  const typ = typVon(e[0]);
  const dauer = e[0].durationMin ?? 0;
  if (typ === "wettkampf") return { ja: true, grund: "Wettkampf heute" };
  if (typ === "hit" || typ === "schwelle") return { ja: true, grund: "harte Einheit heute" };
  if (typ === "fix" && dauer >= 60) return { ja: true, grund: "Spiel oder Vereinstraining heute" };
  if (dauer >= LANGER_TAG_MIN) return { ja: true, grund: `lange Einheit heute (${dauer} Min)` };
  return { ja: false, grund: "lockerer Tag" };
}

/**
 * Lohnt sich in der Nachricht nach dem Training ein Hinweis zu Essen und
 * Trinken? Nach einer langen Einheit, oder wenn heute noch etwas kommt (der
 * zweite Teil eines Doppeltags, ein Spiel am Abend — dann zaehlt das
 * Auffuellen jetzt).
 */
export function ernaehrungNachEinheit(p: {
  dauerMin: number | null | undefined;
  /** Alle geplanten Einheiten von heute, inklusive der gerade gemachten. */
  heute: readonly GeplanteEinheit[];
  /** Ein Wettkampf oder Match heute (aus `races`, siehe essensvorschlagHeute). */
  wettkampfHeute?: boolean;
  /** Seine Einstellung auf /coach. Nur "zaehlt" spricht hier Essen an. */
  stufe?: EssenHinweise;
  /**
   * Ist die Einheit gerade erst vorbei (lib/nachEinheitZeitpunkt.ts)? Fehlt
   * die Angabe, gilt sie als frisch, wie vor dem 20.12.2026.
   */
  zeitpunkt?: { frisch: boolean; minutenSeitEnde: number | null };
  /** Ging es in den letzten Stunden schon darum (R-141, essenBesprochen in lib/engines/besprochen.ts)? */
  besprochen?: boolean;
}): { ja: boolean; grund: string } {
  const stufe = p.stufe ?? ESSEN_HINWEISE_STANDARD;
  if (stufe !== "zaehlt") {
    return {
      ja: false,
      grund: stufe === "aus" ? "er will von sich aus keine Hinweise zu Essen und Trinken (Einstellung)" : "er will Essen nur in der Morgennachricht (Einstellung)",
    };
  }
  // Seit dem 20.12.2026 kommt die Rueckmeldung auch nachts, also auch fuer
  // einen Morgenlauf, der erst um 23:40 ankommt. "Jetzt auffuellen" ist dann
  // falsch (der Fehler, fuer den es bis dahin die Nachtruhe gab). Vor der
  // Dauer geprueft: auch nach einer langen Einheit ist der Moment vorbei.
  if (p.zeitpunkt && !p.zeitpunkt.frisch) {
    const her = p.zeitpunkt.minutenSeitEnde != null ? `${Math.round(p.zeitpunkt.minutenSeitEnde / 60)} Std` : "mehr als einen Tag";
    return { ja: false, grund: `die Einheit ist schon ${her} vorbei, "jetzt" passt nicht mehr` };
  }
  if (p.besprochen) return { ja: false, grund: "ueber Essen habt ihr in den letzten Stunden schon geschrieben" };
  const dauer = p.dauerMin ?? 0;
  if (dauer >= LANGE_EINHEIT_MIN) return { ja: true, grund: `lange Einheit (${Math.round(dauer)} Min)` };
  if (echte(p.heute).length >= 2) return { ja: true, grund: "heute steht noch etwas an" };
  if (p.wettkampfHeute) return { ja: true, grund: "heute steht noch ein Wettkampf oder Spiel an" };
  return { ja: false, grund: `kurze Einheit (${Math.round(dauer)} Min), heute nichts mehr geplant` };
}

/**
 * Darf der Abend-Hinweis (lib/nutrition.ts, ab 18 Uhr) laufen? Nur in der
 * Stufe "zaehlt" — er sagt, was heute noch fehlt, und ist damit genau die
 * Nachricht "durch den Tag", die man abschalten koennen soll.
 */
export function abendHinweisErlaubt(stufe: EssenHinweise | null | undefined): boolean {
  return (stufe ?? ESSEN_HINWEISE_STANDARD) === "zaehlt";
}

// ── STEHT ESSEN IM FERTIGEN TEXT? ───────────────────────────────────────────
//
// Die Anweisung allein haelt es nicht. Am 31.10.2026 stand in Fynns Plan ein
// Ruhetag, die Regel oben sagte "ohne Essen", die Anweisung verbot "auch einen
// einzelnen Satz zum Essen oder Trinken" — und der Morgengruss schrieb
// trotzdem "iss und trink ordentlich, damit die Speicher fuer den
// 42-Minuten-Lauf morgen stehen". Mit diesem Modell waere "Nur wenn ich frage"
// eine Bitte, keine Einstellung. Deshalb liest der Code den fertigen Text.
//
// Gesucht wird nur, was Essen oder Trinken MEINT. Mehrdeutiges fehlt bewusst:
// "Energie" (sparen), "Wasser" (auf der Strasse), "Speicher", "Riegel"
// (vorschieben), "Daumen" (druecken), "Faust" ohne Menge (auf eigene Faust),
// "Hunger" und "Kaffee". Ein Fehlalarm kostet einen Satz oder einen zweiten
// Versuch, ein verpasster Treffer die Einstellung.

const B = "(?<![a-zäöüß])"; // Wortanfang — \b kennt keine Umlaute
const E = "(?![a-zäöüß])"; // Wortende
const L = "[a-zäöüß]*"; // Endung
// Am Wortanfang: "Reis" nicht in "Preis" oder "Reise", "essen" nicht in
// "vergessen", "Linsen" nicht in "Kontaktlinsen", "Milch" nicht in
// "Sonnenmilch".
const ESSEN_WOERTER = [
  `kohlenhydrat${L}`, `kh`, `carbs?`, `protein${L}`, `eiweiss${L}`, `kalorien`, `kcal`,
  `fr(?:ü|ue)hst(?:ü|ue)ck${L}`, `mittagessen`, `abendessen`, `morgenessen`, `nachtessen`,
  `zmittag`, `znacht`, `zmorge${L}`, `zvieri`, `zn(?:ü|ue)ni`, `hand-?mass`,
  `haferflocken`, `haferbrei`, `porridge`, `m(?:ü|ue)e?sli`, `granola`, `bananen?`, `reis`, `pasta`, `nudeln`, `teigwaren`,
  `couscous`, `kartoffel${L}`, `br(?:ö|oe)tchen`, `vollkorn${L}`, `skyr`, `eier?`, `linsen`, `h(?:ü|ue)lsenfr(?:ü|ue)cht${L}`,
  `poulet`, `h(?:ä|ae)hnchen${L}`, `lachs`, `rind`, `omelett${L}`, `milch`, `obst`, `honig`, `datteln`, `smoothie${L}`,
  `gels?`, `elektrolyt${L}`, `isotonisch${L}`, `fl(?:ü|ue)ssigkeit${L}`, `rehydr${L}`,
  `glykogen${L}`, `verpflegung${L}`, `flaschen?`, `bidons?`,
  `iss`, `isst`, `esse`, `essen`, `gegessen`, `trink${L}`, `getrunken`,
];
// Auch am Ende eines Worts — "Naturjoghurt", "Rindfleisch", "Hüttenkäse",
// "Zwischenmahlzeit", "Sportgetränk", "Proteinshake", "Haselnüsse". Mit
// festen Endungen statt einer beliebigen, sonst waere "Fischer" ein Fisch.
const ESSEN_ENDUNGEN = [
  `joghurts?`, `quark`, `k(?:ä|ae)se`, `fleisch(?:es)?`, `fisch(?:e|es)?`, `brot(?:e|es)?`, `gem(?:ü|ue)se`, `salat(?:e|s)?`,
  `tofu`, `beeren`, `n(?:ü|ue)sse(?:n)?`, `snacks?`, `mahlzeit(?:en)?`, `getr(?:ä|ae)nke?`, `shakes?`,
];
const ESSEN_MUSTER = new RegExp(
  `${B}(?:${ESSEN_WOERTER.join("|")})${E}` +
    `|${B}${L}(?:${ESSEN_ENDUNGEN.join("|")})${E}` +
    // Mengen, die nur beim Essen und Trinken vorkommen
    `|\\d+\\s?ml${E}|\\d+(?:[.,]\\d+)?\\s?liter${E}` +
    `|${B}(?:eine?|1|zwei|2|drei|3|halbe?)\\s+(?:faust|f(?:ä|ae)uste|handfl(?:ä|ae)che${L}|handvoll)${E}`,
  "i",
);

// Satzende mit Leerzeichen, oder ohne, wenn ein Wort direkt in den naechsten
// Satz laeuft ("…mit Qualitaet laeuft.Jetzt an den Abend denken: KH +
// Protein", Noe 22.10.) — sonst fiele der Satz davor mit weg. Zwei Buchstaben
// vor dem Punkt, damit "z.B. Haferflocken" nicht zerfaellt.
function zerlegeZeile(zeile: string): string[] {
  return zeile.split(/(?<=[.!?…])\s+(?=\S)|(?<=[a-zäöüß]{2}[.!?])(?=[A-ZÄÖÜ])/).filter((s) => s.trim().length > 0);
}

/** Spricht dieser Satz Essen oder Trinken an? */
export function istEssensSatz(satz: string): boolean {
  return ESSEN_MUSTER.test(satz);
}

/** Die Saetze eines Texts, die Essen oder Trinken ansprechen — leer heisst: keiner. */
export function essenImText(text: string): string[] {
  return text
    .split("\n")
    .flatMap(zerlegeZeile)
    .map((s) => s.trim())
    .filter(istEssensSatz);
}

/**
 * Der Text ohne die Saetze zu Essen und Trinken. Handelt ein Absatz zur
 * Haelfte oder mehr davon, faellt er ganz weg: sonst bliebe nach "iss und
 * trink ordentlich, damit die Speicher stehen." ein verwaister "Nicht
 * uebertreiben, aber auch nicht den Tag ueber vergessen." stehen.
 */
export function ohneEssen(text: string): string {
  const behalten: string[] = [];
  for (const absatz of text.split(/\n\s*\n/)) {
    const zeilen = absatz.split("\n");
    const saetze = zeilen.flatMap(zerlegeZeile);
    const essen = saetze.filter(istEssensSatz).length;
    if (essen === 0) {
      behalten.push(absatz);
      continue;
    }
    if (essen * 2 >= saetze.length) continue;
    const rest = zeilen.map((z) => zerlegeZeile(z).filter((s) => !istEssensSatz(s)).join(" ")).filter((z) => z.trim().length > 0);
    if (rest.length > 0) behalten.push(rest.join("\n"));
  }
  return behalten.join("\n\n").trim();
}
