// Ein Urteil stuetzt sich auf seine Erholung, nie auf einen Wert seines Geraets (R-142, 24.12.2026).
//
// Gemessen an 3553 Nachrichten des Coachs seit Oktober: 83 nannten Readiness, Body Battery oder die
// Erholungszeit der Uhr, ohne dass jemand danach gefragt hatte. Seither stehen diese Werte in keinem
// Kontext mehr (lib/uhrwerte.ts). Was hier geprueft wird, ist der fertige Satz:
//   - ein Geraetewert, nach dem er nicht gefragt hat
//   - ein Geraetewert als Grund, am Training etwas zu aendern, auch wenn er gefragt hat
//   - «Erholung NN/100» mit einer anderen Zahl als der gerechneten, oder unter einem frueheren Namen
//
// Rein, ohne Datenbank. Der Stand kommt aus lib/aussagenPruefung.ts, die Tests aus geraeteUrteil.test.mjs.

import type { ErholungHeute } from "../erholungLaden";
import { erholungText } from "../readiness";
import { fragtNachUhrwert, istGekennzeichnet, nenntUhrurteil, uhrwertIm, uhrwertNachsatz } from "../uhrwerte";
import { kurzZitat, saetzeMitStelle, type Falschaussage } from "./aussagen";
import { klar, ohneMarker } from "./fragen";

export type GeraeteStand = ErholungHeute & {
  /** Die letzte Nachricht des Coachs vor der seinen: «Warum so tief?» fragt nach dem Wert darin. */
  vorher: string;
};

/** Seine Erholung mit einer Zahl von hundert, auch unter den Namen, die sie bis zum 24.12.2026 trug. */
const EIGENE_ZAHL =
  /\b(erholung|erholungsstand|erholungswert|tagesform|belastbarkeit|tagesbereitschaft)\b[^.!?;\n\d]{0,40}\b(\d{1,3}) ?(?:\/ ?100|von 100)\b|\b(erholungsstand|erholungswert) (?:(?:liegt|steht|ist|war|heute|bei|von|auf) )+(\d{1,3})\b(?![.,:]\d)|\b(\d{1,3}) ?\/ ?100 (erholung|tagesform|belastbarkeit)\b/;
/** Von einem anderen Tag die Rede: dann sagt der Wert von heute nichts darueber. */
const ANDERER_TAG = /\b(?:gestern|vorgestern|war|waren|lag|lagen|stand|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|woche|wochen|schnitt|zuletzt|damals|vom|am \d)\b/;
/** Was am Training anders wird, oder dass etwas trotzdem geht. */
const FOLGE =
  /\b(?:locker\w*|ruhetag\w*|pause\w*|pausier\w*|kuerz\w*|verkuerz\w*|gekuerzt|streich\w*|gestrichen|verschieb\w*|verschoben|umstell\w*|umgestellt|tausch\w*|reduzier\w*|leichter\w*|ruhiger\w*|weniger|zurueck\w*|runter\w*|rausnehm\w*|weglass\w*|schieb\w*|entscheid\w*|zieh\w* .{0,40}\b(?:an|hoch)|kein\w* (?:\w+ )?(?:hart\w*|intensiv\w*|intervall\w*|tempo\w*|training\w*|einheit\w*|zusatz)|nicht (?:hart|trainieren|laufen|fahren|spielen)|unteren? (?:teil|rand|haelfte|deckel)|gruenes licht|darfst|solltest|brauchst|lieber|gas geben)\b/;

const eigenerStand = (s: ErholungHeute): string | null => erholungText(s.erholung, s.heute);

/** Was gilt, fuer das Modell. */
function gilt(s: ErholungHeute): string {
  const eigen = eigenerStand(s);
  if (eigen) return `Es zaehlt nur seine eigene, gerechnete: ${eigen}.`;
  return s.erholung.wartet ? "Seine eigene hat heute noch keinen Wert, die Messwerte der Nacht fehlen: urteile nicht ueber seine Erholung." : "Er misst nichts, woraus sie sich rechnen liesse: urteile nicht ueber seine Erholung.";
}

/** Was gilt, fuer ihn. */
function giltFuerIhn(s: ErholungHeute): string {
  const eigen = eigenerStand(s);
  if (eigen) return `Deine ${eigen.replace(/^Erholung /, "Erholung liegt bei ")}.`;
  return s.erholung.wartet ? "Zu deiner Erholung heute kann ich noch nichts sagen, die Messwerte der Nacht fehlen." : "Zu deiner Erholung heute habe ich keinen Wert.";
}

export async function pruefeGeraeteUrteile(text: string, athletenText: string, bild: boolean, lade: () => Promise<GeraeteStand>): Promise<Falschaussage[] | null> {
  const saetze = saetzeMitStelle(text).map(({ satz }) => ({ satz: satz.trim(), n: klar(ohneMarker(satz)), wert: uhrwertIm(satz) }));
  if (!saetze.some((s) => s.wert || EIGENE_ZAHL.test(s.n) || (nenntUhrurteil(s.satz) && FOLGE.test(s.n)))) return null;
  const stand = await lade();
  const gefragt = fragtNachUhrwert(athletenText, stand.vorher, bild);
  const out: Falschaussage[] = [];
  const melde = (satz: string, was: string): void => void out.push({ art: "geraet", satz, hinweis: `«${kurzZitat(satz)}»: ${was} ${gilt(stand)}`, ersatz: giltFuerIhn(stand) });
  for (const { satz, n, wert } of saetze) {
    if (wert && !gefragt) {
      melde(satz, "Das ist ein Wert seines Geraets, und danach hat er nicht gefragt. Lass ihn weg.");
      continue;
    }
    // Ohne Zahl nur, wenn er nicht danach gefragt hat: «dafuer brauchst du keine volle Readiness» beantwortet ihn.
    if ((wert || (!gefragt && nenntUhrurteil(satz))) && FOLGE.test(n)) {
      melde(satz, "Ein Wert seines Geraets begruendet nie, was er trainiert.");
      continue;
    }
    const m = EIGENE_ZAHL.exec(n);
    if (!m || ANDERER_TAG.test(n)) continue;
    const name = m[1] ?? m[3] ?? m[6];
    const zahl = Number(m[2] ?? m[4] ?? m[5]);
    if (!name.startsWith("erholung")) melde(satz, "Der Wert heisst «Erholung», nicht anders.");
    else if (!stand.erholung.hasData || zahl !== Math.round(stand.erholung.score)) melde(satz, "Diese Zahl ist nicht gerechnet.");
  }
  return out.length > 0 ? out : null;
}

/** Nennt die Antwort auf seine Frage einen Geraetewert, ohne zu sagen, was er ist? Dann der Satz, der fehlt. */
export async function kennzeichnungFehlt(text: string, lade: () => Promise<GeraeteStand>): Promise<string | null> {
  if (!saetzeMitStelle(text).some((s) => uhrwertIm(s.satz))) return null;
  const stand = await lade();
  const eigen = eigenerStand(stand);
  const zahl = Math.round(stand.erholung.score);
  const nenntEigene = !eigen || new RegExp(String.raw`\berholung\b[^.!?;\n]{0,40}\b${zahl}\b|\b${zahl} ?(?:/ ?|von )100\b`).test(klar(ohneMarker(text)));
  return istGekennzeichnet(text) && nenntEigene ? null : uhrwertNachsatz(stand.geraet, eigen);
}

/** Dieselbe Antwort mit diesem Satz, vor dem, was als Marker am Ende steht. */
export async function mitKennzeichnung(text: string, lade: () => Promise<GeraeteStand>): Promise<string> {
  const satz = await kennzeichnungFehlt(text, lade);
  if (!satz) return text;
  const ende = /(?:\s*\[\[[\s\S]*?\]\])*\s*$/.exec(text)!;
  return [text.slice(0, ende.index), satz, ende[0].trim()].filter(Boolean).join("\n\n");
}
