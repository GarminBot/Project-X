// Erkennt einen gemerkten Satz, der eigentlich eine REGEL ist ("nach MX kein Kraft", "keine
// Unterarm-Isolation") oder ein Wochenplan ueber Monate (Makroplan).
//
// Seit dem 22.12.2026 gibt es dafuer im Wochenskelett `festeRegeln` und `makroplan`: dort prueft
// der Code jede Aenderung, im Gedaechtnis liest den Satz nur das Modell, oder es liest ihn nicht.
// Dieses Modul verweist bloss darauf. Setzen kann beides nur der Coach im Gespraech
// (update_athlete_settings): aus einem Satz eine Sperre zu machen, die den Plan umbaut, soll der
// Athlet mitbekommen. Rein, ohne Datenbank.
//
// Im Zweifel lieber ein Hinweis zu viel: er kostet einen Satz, eine verpasste Regel einen Tag
// mit Krafttraining nach dem Motocross.

import type { RegelEinheit, SkelettMakroWoche, SkelettRegel } from "@/db/schema";
import { flach, geraetFehlt } from "./geraetFehlt";

export type RegelArt = "festeRegeln" | "makroplan";

/** Das Geraet, von dem der Satz sagt, dass es laenger fehlt («hat gerade kein Rad da», lib/engines/geraetFehlt.ts). */
function fehlendes(text: string) {
  const g = geraetFehlt(text);
  return g?.art === "fehlt" && !g.kurz ? g : null;
}

/** Wie eine Einheit im Satz heisst — dieselben Arten wie REGEL_EINHEITEN (lib/festeRegeln.ts). */
const EINHEIT: Record<Exclude<RegelEinheit, "training">, RegExp> = {
  mx: /\b(?:mx|motocross|motos?|fahrtage?n?)\b/,
  kraft: /\b(?:maximal)?kraft(?!ausdauer|wert)\w*|\bgym\b/,
  beinkraft: /\bbein(?:kraft|training|tag)\w*/,
  lauf: /\b(?:lauf|laeufe\w*|laufen|lauf(?:einheit|training)\w*|longruns?|joggen)\b/,
  rad: /\b(?:rad|velo|rolle|radfahren|rad(?:einheit|training)\w*|ausfahrt\w*)\b/,
  schwimmen: /\bschwimm\w*/,
  fussball: /\b(?:fussball\w*|match\w*|spieltag\w*)\b/,
  hart: /\b(?:harte?[nrs]?|intervall\w*|schwellen(?:lauf|einheit|training)\w*|vo2max\w*)\b/,
  lang: /\b(?:lange[nrs]? (?:lauf|einheit|ausfahrt)\w*|longruns?)\b/,
};

const NEIN = /\b(?:nie|niemals|kein\w*|nicht|ohne|gestrichen|streichen|raus|weglassen)\b/;
/** Ein Verbot — ohne das blosse "nicht", das in fast jedem zweiten Satz steht. */
const VERBOT = /\b(?:nie|niemals|kein\w*|ohne|gestrichen|streichen|raus|weglassen)\b/;
const LAGE = /\b(?:(?:am )?(?:selben|gleichen) tag|tags? (?:davor|danach|zuvor|vor|nach)|(?:direkt |gleich |unmittelbar )?(?:vor|nach)|an (?:\w+[- ])?\w*tagen?|an tagen mit)\b/;
const UEBUNG =
  /uebung|isolation|\w*curls?\b|\w*pulls?\b|\w*press(?:es)?\b|carry|gripper|farmers|kreuzheben|kniebeuge|\bdips\b|klimmzu|liegestuetz|unterarm|griffkraft|plyo|spruenge|sprungtraining|surges|burpee/;

const GROESSE = /\b(?:puls\w*|herzfrequenz\w*|hf|gefuehl|rpe|watt\w*|tempo\w*|pace\w*)\b/;
/** "nur noch nach Puls", "ohne Tempovorgabe", "keine Pace mehr": er steuert nach einer Groesse. */
const VORGABE = /\bnur (?:noch |mehr )?(?:nach|mit|ueber|per|auf) (?:dem |einem |einen |der )?(?:puls\w*|herzfrequenz\w*|hf|gefuehl|rpe|watt\w*|tempo\w*|pace\w*)\b|\b(?:kein\w*|ohne|nie) (?:\w+ )?(?:pace|tempo|watt|puls)-?(?:vorgabe|ziel|angabe|wert|bereich)?\w*\b/;

/** "nach zwei Fahrtagen ein Ruhetag", "hoechstens zwei harte Tage hintereinander". */
const FOLGE = /\b(?:hintereinander|nacheinander|in folge|am stueck)\b|\bnach (?:zwei|drei|vier|fuenf|\d) [a-z]*\s?[a-z]*tagen\b/;
/** "nicht ohne Ruecksprache kuerzen", "nichts streichen, ohne mich zu fragen". */
const OHNE_FRAGE = /\b(?:nicht|nichts|nie)\b.{0,40}\b(?:ge)?(?:kuerz|streich|strich)\w*|\b(?:ge)?(?:kuerz|streich|strich)\w*.{0,40}\b(?:ruecksprache|rueckfrage|frag\w*)\b/;

/** Eine Tageszeit oder ein Teil der Woche. "morgen" allein ist der naechste Tag, "so" allein kein Sonntag. */
const ZEIT =
  "(?:morgens|vormittags?|mittags?|nachmittags?|abends|(?:am|an) (?:morgen|vormittag|mittag|nachmittag|abend|wochenende)|ueber mittag|feierabend|werktags|unter der woche|(?:morgen|mittag|abend)-?slot" +
  "|(?:ab|bis|vor|nach|um) \\d{1,2}(?:[:.]\\d{2})? ?uhr|(?:am|an) (?:mo|di|mi|do|fr|sa|so|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag))";
const NICHT = "(?:nicht|nie|niemals|kein\\w*)";
/**
 * "Rad nur abends", "morgens und mittags nicht auf die Rolle", "Hallenbad bis Ende Januar geschlossen":
 * wann er etwas kann. Die Verneinung steht nahe bei der Zeit, sonst traefe es jeden Satz ueber einen
 * Doppeltag. Wo er trainiert ("Kraft zu Hause", "kein Rad am Arbeitsplatz"), ist ohne Zeit nur eine Angabe.
 */
const FENSTER = new RegExp(
  `\\b(?:nur|immer|erst) (?:noch |mehr )?${ZEIT}\\b|\\b${NICHT} (?:\\w+ ){0,2}${ZEIT}\\b|\\b${ZEIT}(?: \\w+){0,5} ${NICHT}\\b`,
);
const GESCHLOSSEN = /\b(?:hallenbad|schwimmbad|freibad|gym|fitness\w*|studio|halle)\b.{0,60}\b(?:geschlossen|(?:ist|hat|bleibt)\b.{0,30}\bzu(?=$|[.,;)]| bis| ab| wegen))/;

/** Ist das ein Satz, den der Code pruefen koennte? */
export function regelArt(text: string): RegelArt | null {
  const f = flach(text);
  const wochen = new Set([...f.matchAll(/\bkw\s?(\d{1,2})\b/g)].map((m) => m[1]));
  if (wochen.size >= 3 || (/makroplan/.test(f) && /wochenstunden|stunden|\d\s?h\b/.test(f))) return "makroplan";
  const einheiten = Object.values(EINHEIT).filter((r) => r.test(f)).length;
  if (NEIN.test(f) && LAGE.test(f) && einheiten >= 2) return "festeRegeln";
  if (VERBOT.test(f) && UEBUNG.test(f)) return "festeRegeln";
  if (/\b(?:ruecksprache|rueckfrage|frag\w*)\b/.test(f) && OHNE_FRAGE.test(f)) return "festeRegeln";
  if (FOLGE.test(f) && einheiten >= 1 && /\b(?:hoechstens|maximal|nie|nicht|kein\w*|ruhetag|pause|frei)\b/.test(f)) return "festeRegeln";
  if (GESCHLOSSEN.test(f) || (FENSTER.test(f) && (einheiten >= 1 || /\btrain(?:ing|iert)\w*/.test(f)))) return "festeRegeln";
  if (VORGABE.test(f) && [EINHEIT.lauf, EINHEIT.rad, EINHEIT.schwimmen, EINHEIT.lang, EINHEIT.hart, /\beinheit\w*|\btraining\w*/].some((r) => r.test(f))) return "festeRegeln";
  if (fehlendes(text)) return "festeRegeln";
  return null;
}

/** Steht der Satz schon als feste Regel im Skelett? Dann braucht es den Verweis nicht mehr. */
export function schonAlsRegel(text: string, regeln: readonly SkelettRegel[] | null | undefined): boolean {
  const f = flach(text);
  const handeltVon = (e: RegelEinheit) => e === "training" || EINHEIT[e].test(f);
  return (regeln ?? []).some((r) =>
    r.art === "paar"
      ? handeltVon(r.einheit) && handeltVon(r.bezug)
      : r.art === "vorgabe"
        ? handeltVon(r.einheit) && GROESSE.test(f)
        : r.art === "folge"
          ? handeltVon(r.einheit) && FOLGE.test(f)
          : r.art === "rueckfrage"
            ? OHNE_FRAGE.test(f)
            : r.art === "fenster"
              ? ((handeltVon(r.einheit) || r.mit?.some((w) => f.includes(flach(w))) === true) && (FENSTER.test(f) || GESCHLOSSEN.test(f))) ||
                (r.wann.length === 0 && fehlendes(text)?.einheiten.includes(r.einheit) === true)
              : r.begriffe.some((b) => f.includes(flach(b))),
  );
}

// ── STEHT ER SCHON GANZ DORT? ────────────────────────────────────────────────
//
// Fuer den Merk-Lauf: hier wird ein Satz WEGGELASSEN, nicht bloss ein Hinweis gespart. Deshalb
// strenger als schonAlsRegel: sagt der Satz irgendetwas, das die Regel oder die Woche nicht
// traegt ("..., dafuer 20 Minuten ausfahren"), bleibt er. Doppelt ist hier das kleinere Uebel.

/** Woerter, die einer Regel nichts hinzufuegen. */
const FUELL = new Set(
  (
    "am an auf im in der die das den dem des ein eine einem einen einer er es ist sind wird werden soll sollen will moechte wuenscht sich " +
    "mehr dauerhaft immer generell grundsaetzlich dass wenn mit und oder tag tage tagen selben gleichen plan training trainings einheit einheiten " +
    "uebung uebungen planen einplanen eingeplant geplant machen stattfinden findet statt gibt wochenplan wie"
  ).split(" "),
);
const rest = (f: string) => f.split(/[^a-z0-9-]+/).map((w) => w.replace(/^-+|-+$/g, "")).filter((w) => w.length > 0 && !w.split("-").every((t) => FUELL.has(t)));
const einheitMuster = (e: RegelEinheit) => (e === "training" ? /\b(?:training\w*|einheit\w*)\b/ : EINHEIT[e]);
const ueberall = (r: RegExp) => new RegExp(r.source, "g");

/** Sagt der Satz genau das, was als feste Regel schon gilt? `bis` ist sein eigenes Ende (JJJJ-MM-TT). */
export function stehtAlsRegel(text: string, regeln: readonly SkelettRegel[] | null | undefined, heute: string, bis: string | null = null): boolean {
  if (regelArt(text) !== "festeRegeln") return false; // "Kraft am MX-Tag geht wieder" hebt sie auf
  const f = flach(text);
  // Eine Regel mit Ende traegt keinen Satz, der laenger gilt.
  const gueltig = (regeln ?? []).filter((r) => (r.ab == null || r.ab <= heute) && (r.bis == null || (bis != null && bis <= r.bis)));
  const paar = gueltig.some((r) => {
    if (r.art !== "paar") return false;
    const e = einheitMuster(r.einheit);
    const b = einheitMuster(r.bezug);
    if (!e.test(f) || !b.test(f)) return false;
    const lage = LAGE.exec(f)?.[0] ?? "";
    if (/tags? (?:vor|davor|zuvor)/.test(lage) ? r.lage !== "tagDavor" : /tags? (?:nach|danach)/.test(lage) ? r.lage !== "tagDanach" : /selben|gleichen|tagen/.test(lage) && r.lage !== "selberTag") return false;
    if (r.lage !== "selberTag" || /nach|vor/.test(lage)) {
      // "Kraft nie nach MX" ist nicht "MX nie nach Kraft": nach der Lage kommt der Bezug.
      const dahinter = f.slice(f.indexOf(lage) + lage.length);
      const ortB = dahinter.search(b);
      const ortE = dahinter.search(e);
      if (ortB < 0 || (ortE >= 0 && ortE < ortB)) return false;
    }
    return rest(f.replace(ueberall(LAGE), " ").replace(ueberall(NEIN), " ").replace(ueberall(e), " ").replace(ueberall(b), " ")).length === 0;
  });
  if (paar) return true;
  const begriffe = gueltig.flatMap((r) => (r.art === "ohne" && (!r.in || einheitMuster(r.in).test(f)) ? r.begriffe.map(flach) : []));
  if (begriffe.length === 0) return false;
  const worte = rest(f.replace(ueberall(VERBOT), " ").replace(ueberall(EINHEIT.kraft), " "));
  return worte.length > 0 && worte.every((w) => begriffe.some((b) => w.includes(b)));
}

/** Die ISO-Kalenderwoche eines Montags. */
function kalenderwoche(montag: string): number {
  const donnerstag = new Date(Date.parse(`${montag}T00:00:00Z`) + 3 * 86_400_000);
  return 1 + Math.floor((donnerstag.getTime() - Date.UTC(donnerstag.getUTCFullYear(), 0, 1)) / (7 * 86_400_000));
}

/** Nennt der Satz nur Wochen, die im Makroplan genau so stehen? */
export function stehtImMakroplan(text: string, plan: { wochen: readonly SkelettMakroWoche[] } | null | undefined): boolean {
  const [vor, ...stuecke] = flach(text).split(/(?=\bkw\s?\d)/);
  const teile = /^kw/.test(vor) ? [vor, ...stuecke] : stuecke;
  if (teile.length === 0 || !plan) return false;
  const rahmen = (w: string) => /^(?:makroplan|abgemacht|vereinbart|woche\w*|umfang|total|stunden|h|gemaess|laut)$/.test(w);
  if (teile[0] !== vor && !rest(vor).every(rahmen)) return false;
  return teile.every((teil) => {
    const nummer = Number(/^kw\s?(\d+)/.exec(teil)?.[1]);
    const w = plan.wochen.find((x) => kalenderwoche(x.montag) === nummer);
    if (!w) return false;
    let passt = true;
    // Andere Stunden als im Plan heissen: hier wurde etwas Neues abgemacht.
    const ohneZahlen = teil
      .replace(/^kw\s?\d+/, " ")
      .replace(/(\d+(?:[.,]\d+)?)\s?(?:h|std|stunden)\b/g, (_, z: string) => ((passt &&= Number(z.replace(",", ".")) === w.stunden), " "))
      .replace(/\b(\d+|ein(?:en)?|zwei|drei|vier)\s?x?\s?(?:fahrtage?|mx|motocross)\b/g, (_, z: string) => ((passt &&= (/^ein/.test(z) ? 1 : ({ zwei: 2, drei: 3, vier: 4 }[z] ?? Number(z))) === w.fahrtage), " "));
    const inhalt = rest(flach(`${w.schwerpunkt ?? ""} ${w.notiz ?? ""}`));
    return passt && rest(ohneZahlen).every((x) => rahmen(x) || inhalt.includes(x));
  });
}
