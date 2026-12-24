// Was sein Geraet selbst ueber seine Erholung urteilt: nur auf seine Frage (R-142, 24.12.2026).
//
// WARUM: der Morgenbericht meldete um 06:41 Erholungssignale «klar auf gruen», zwoelf Minuten spaeter
// stand im Chat «Bei Readiness 10 und gut 50 Stunden Erholungsbedarf». Beide Zahlen stimmten, sie kamen
// nur aus zwei Rechnungen. Fuer Urteile und Planaenderungen zaehlt seine Erholung (lib/readiness.ts).
// Bereitschaft, Koerper-Akku, Erholungszeit, HRV-Status und Trainingsstatus der Uhr hoert er, wenn er
// danach fragt: gekennzeichnet, neben dem eigenen Stand, mit dem Grund, warum beide auseinanderliegen.
//
// Darum stehen sie in keinem Kontext mehr, sondern nur im Block hier, und nur in dem Zug, in dem er
// fragt. Den fertigen Text prueft lib/engines/geraeteUrteil.ts. Rein, ohne Datenbank.

import { saetzeMitStelle } from "./engines/aussagen";
import { klar, ohneMarker } from "./engines/fragen";
import type { GarminSnapshot } from "./garminMetrics";
import { statusText } from "./garminStatus";

export type Geraet = "uhr" | "ring" | "band";
export const VON_DEINEM: Record<Geraet, string> = { uhr: "deiner Uhr", ring: "deines Rings", band: "deines Bands" };

type GeraeteTag = { date: string; source?: string; bodyBattery: number | null; herkunft?: { bodyBattery?: { quelle: string } } };

const quelleVon = (t: GeraeteTag | undefined): string => (t?.herkunft?.bodyBattery?.quelle ?? t?.source ?? "").toLowerCase();

/** Von welchem Geraet sein Energiewert stammt. */
export function geraetAus(tage: readonly GeraeteTag[]): Geraet {
  const q = quelleVon(tage.find((t) => t.bodyBattery != null));
  return q.includes("oura") ? "ring" : q.includes("whoop") ? "band" : "uhr";
}

// ── FRAGT ER DANACH? ────────────────────────────────────────────────────────

/** Worte, die nur das Urteil eines Geraets meinen. Er tippt «readyness», «readybess» und «body batterie». */
const NAME = String.raw`(?:(?:trainings?[ -]?)?rea?d[iy]\w{0,2}es{1,2}|trainingsbereitschaft|body[ -]?bat+er(?:y|ie?)|koerper-?(?:akku|batterie)|nightly[ -]?recharge|ans-?(?:ladung|charge)|recovery[ -]?(?:score|wert|time)|cardio[ -]?load)`;
/** «Ich hab heute Bereitschaft» ist ein Dienst. */
const BEREITSCHAFT_VON_IHM = String.raw`(?:(?:meine|deine|die|welche|hohe|tiefe|niedrige)r? bereitschaft|bereitschaft (?:von|bei|ist|liegt|steht|\d))(?!s?dienst)`;
const ER_NENNT = new RegExp(String.raw`\b(?:${NAME}|${BEREITSCHAFT_VON_IHM}|erholungs(?:zeit|bedarf|stunden|empfehlung)|(?:hrv|training|trainings)[ -]?status)\b`);
const GERAETE = String.raw`(?:uhr|garmin|whoop|oura|polar|coros|suunto|apple watch|ring|band)`;
const GERAET_SAGT = new RegExp(
  String.raw`\b(?:was|wie|wieso|warum)\b[^?]{0,30}\b(?:sagt|sagen|meint|zeigt|denkt|schaetzt|findet)\b[^?]{0,20}\b${GERAETE}\b|\blaut (?:meine[rm] |der |dem )?${GERAETE}\b|\b${GERAETE} (?:sagt|zeigt|meint|meldet|gibt|empfiehlt|schreibt|behauptet|findet)\b`,
);
const UM_ERHOLUNG = /\berhol|bereit|belast|\blast\b|ausgeruht|ueberlast|unproduktiv|produktiv|pause\b|ruhetag|training|\bfit\b|muede/;

/** Eine Nachfrage zu dieser Zahl, nicht die naechste Frage: «Was steht heute an?» ist keine. */
const NACHFRAGE =
  /\b(?:warum|wieso|weshalb|woher|wert|werte|zahl|zahlen|tief\w*|hoch|hoeher\w*|niedrig\w*|abweich\w*|unterschied\w*|formel|stimmt|glaub\w*|vertrau\w*|verlass\w*)\b|\b(?:heisst|bedeutet|ist|sagt) das\b|\bdas (?:heisst|bedeutet|ist (?:gut|schlecht|schlimm|normal|viel|wenig))\b|^(?:und )?(?:gestern|vorgestern|morgen)\b/;
const NACHFRAGE_ZEICHEN = 120;

/**
 * Fragt oder redet er in dieser Nachricht von einem solchen Wert? `vorher`: die letzte Nachricht des
 * Coachs. `bild`: er schickt ein Bild mit, und auf dem Bildschirm seiner Uhr steht die Zahl.
 */
export function fragtNachUhrwert(text: string, vorher = "", bild = false): boolean {
  if (bild) return true;
  const n = klar(ohneMarker(text));
  if (ER_NENNT.test(n)) return true;
  if (GERAET_SAGT.test(n) && (UM_ERHOLUNG.test(n) || /^(?:und )?was (?:sagt|meint|zeigt)\b.{0,40}$/.test(n))) return true;
  return n.includes("?") && n.length <= NACHFRAGE_ZEICHEN && NACHFRAGE.test(n) && istGekennzeichnet(vorher);
}

// ── NENNT DER COACH EINEN? ──────────────────────────────────────────────────

const STUFE = String.raw`(?:tief\w*|niedrig\w*|hoch|hohe[rn]?|gering\w*|leer|voll|am boden|im keller|gruen\w*|gelb\w*|rot|roten?|schlecht\w*|schwach\w*|duenn|low|poor|high|prime)`;
/** Eine Zahl auf der Skala, keine Uhrzeit und keine Strecke. */
const PUNKTE = String.raw`\d{1,3}\b(?![.,:]\d)(?! ?(?:uhr|h|std|stunden|min\w*|sek\w*|bpm|ms|km|m|mal|x|tage?|wochen?|w|g|kg|kcal|ml)\b)`;
const STUNDEN = String.raw`\d{1,3}(?:[.,]\d+)? ?(?:h|std|stunden?)\b`;
/** «die Bereitschaft steht bei 76»: zwischen Wort und Zahl steht nur, was zur Zahl gehoert. */
const BIS_ZUR_ZAHL = String.raw`(?:[ :=(]+(?:steht|stand|liegt|lag|ist|war|heute|aktuell|gerade|noch|nur|bei|von|mit|auf|laut|deiner|der|uhr|dort|tatsaechlich|immer|morgen|frueh|nach|nacht))*[ :=(]+`;
const STATUSWORT = String.raw`(?:unproduktiv|produktiv|formerhalt|formverlust|formhoch|ueberlast\w*|unproductive|productive|maintaining|overreaching|detraining|peaking|strained)`;

const NENNUNG: readonly RegExp[] = [
  new RegExp(String.raw`\b${NAME}\b[^.!?;\n\d]{0,34}\b${PUNKTE}`),
  new RegExp(String.raw`\b\d{1,3}(?:er| ?\/ ?100| ?%| von 100)? ${NAME}\b`),
  new RegExp(String.raw`\b${NAME}\b[^.!?;\n]{0,30}\b${STUFE}\b|\b${STUFE} ${NAME}\b`),
  new RegExp(String.raw`\bbereitschaft\b(?!s?dienst)${BIS_ZUR_ZAHL}${PUNKTE}|\b\d{1,3} ?(?:\/ ?100|%) bereitschaft\b|\bbereitschaft\b[^.!?;\n]{0,40}\b\d{1,3} ?\/ ?100\b`),
  // Der Erholungsbedarf in Stunden kommt immer von der Uhr. «48 Stunden Erholung nach einem harten Reiz» nicht.
  new RegExp(String.raw`\b${STUNDEN}[^.!?;\n]{0,20}\berholungs(?:bedarf|rest|stunden)\b|\berholungs(?:bedarf|rest|stunden)\b[^.!?;\n]{0,30}\b${STUNDEN}`),
  new RegExp(String.raw`\b${STUNDEN} (?:noch )?offene\w* erholung\b|\berholung\b[^.!?;\n]{0,30}\b${STUNDEN} (?:noch )?(?:offen|uebrig)\b|(?:^|[,:;(–—-] ?)erholung noch ${STUNDEN}`),
  /\b\w+ stunden erholungs(?:bedarf|rest)\b/,
  new RegExp(String.raw`\b(?:uhr|garmin)\b[^.!?;\n]{0,60}\b${STUNDEN} [«"„]?(?:erholung(?:szeit)?|pause)\b|\b${STUNDEN} [«"„]?erholung(?:szeit)?\b[^.!?;\n]{0,50}\b(?:uhr|garmin)\b`),
  new RegExp(String.raw`\btrainings?[ -]?status\b[^.!?;\n]{0,30}\b${STATUSWORT}\b|\bhrv[ -]?status\b[^.!?;\n]{0,30}\b(?:${STUFE}|un)?(?:ausgeglichen|balanced?|unbalanced?|${STUFE})\b`),
  /\b(?:uhr|garmin)\b[^.!?;\n]{0,40}\bunausgeglichen\b|\bunausgeglichen\w* hrv\b|\bhrv\w*\b[^.!?;\n]{0,25}\bun(?:ausgeglichen\w*|balanced?)\b|\b(?:low|poor)_hrv\w*/,
  new RegExp(String.raw`\b(?:uhr|garmin|whoop|oura)\b[^.!?;\n]{0,20}\b(?:sieht dich|haelt dich|stuft dich|raet dir|empfiehlt)\b[^.!?;\n]{0,40}\b(?:bereit|erhol\w*|pause|ruhe|ruhetag|unproduktiv|ueberlast\w*)\b`),
];

/** Nennt der Satz ein solches Urteil beim Namen, mit oder ohne Zahl? */
export const nenntUhrurteil = (satz: string): boolean => NUR_NAME.test(klar(ohneMarker(satz)));
const NUR_NAME = new RegExp(String.raw`\b(?:${NAME}|erholungs(?:bedarf|rest)|hrv[ -]?status|trainings?[ -]?status)\b`);

/** Der Geraetewert, den dieser Satz nennt, oder null. */
export function uhrwertIm(satz: string): string | null {
  const n = klar(ohneMarker(satz));
  for (const re of NENNUNG) {
    const m = re.exec(n);
    if (m) return m[0].trim();
  }
  return null;
}

const GEKENNZEICHNET = /\bwert deine[rs] (?:uhr|rings?|bands?)\b/;
/** «Deine Uhr sagt 34», «laut Garmin 34 von 100»: im Satz mit der Zahl steht, woher sie kommt. */
const GERAET_GENANNT = /\b(?:deine[rmn]?|dein|die|der|das|dem) (?:uhr|ring|band|geraet)\b|\b(?:garmin|whoop|oura|polar)\b/;
/** Und warum seine eigene Erholung davon abweichen darf. */
const WARUM_ANDERS =
  /\beigene[nrm]? (?:formel|rechnung|berechnung|methode|skala)\b|\brechne[nt] (?:\w+ ){0,2}anders\b|\bandere[nrm]? (?:formel|rechnung|berechnung|methode|grundlage)\b|\b(?:zwei|verschiedene) (?:\w+ )?rechnungen\b/;

/** Ist gesagt, dass die Zahl vom Geraet kommt? Mit den Worten «Wert deiner Uhr», oder gleichwertig samt dem Grund. */
export const istGekennzeichnet = (text: string): boolean => {
  if (GEKENNZEICHNET.test(klar(text))) return true;
  const herkunft = saetzeMitStelle(text).map((s) => klar(ohneMarker(s.satz))).some((n) => GERAET_GENANNT.test(n) && /\d/.test(n));
  return herkunft && WARUM_ANDERS.test(klar(ohneMarker(text)));
};

/** Was ein Live-Werkzeug sagt, wenn das Modell ein solches Urteil holt, ohne dass er danach fragte. */
export const NUR_AUF_FRAGE =
  "Das ist ein Urteil seines Geraets, und danach hat er nicht gefragt: nenn es nicht und stuetz nichts darauf. Fuer Urteile und Planaenderungen zaehlt seine Erholung, sie steht in deinem Kontext unter \"## Gesundheitsdaten\".";

// ── WAS GESPEICHERT IST ─────────────────────────────────────────────────────

const LEVEL: Record<string, string> = { LOW: "niedrig", MODERATE: "mittel", HIGH: "hoch", POOR: "sehr niedrig", PRIME: "sehr hoch", GOOD: "gut" };
const punkte = (v: number): string => `${Math.round(v)}/100`;
const stufe = (level: string | null | undefined): string | null => (level ? (LEVEL[level.toUpperCase()] ?? level.toLowerCase()) : null);

/** Garmins eigene Bereitschaft von heute, fuer die Zeile unter seiner Erholung (Startseite). null ohne Wert. */
export function uhrBereitschaft(garmin: GarminSnapshot | null | undefined, heute: string): string | null {
  if (!garmin || garmin.date !== heute || garmin.readinessScore == null) return null;
  return [`Bereitschaft ${punkte(garmin.readinessScore)}`, stufe(garmin.readinessLevel), garmin.recoveryTimeHours != null ? `noch ${Math.round(garmin.recoveryTimeHours)} h Erholungszeit` : null].filter(Boolean).join(", ");
}

/** Die Urteile seines Geraets, fertig fuer den Satz. `heute`: ein Wert von gestern traegt sein Datum. */
export function uhrwerteListe(garmin: GarminSnapshot | null | undefined, tage: readonly GeraeteTag[], heute: string): string[] {
  const out: string[] = [];
  const wann = (datum: string): string => (datum === heute ? "" : ` (Stand ${datum})`);
  if (garmin) {
    const d = wann(garmin.date);
    if (garmin.readinessScore != null) {
      const s = stufe(garmin.readinessLevel);
      out.push(`Bereitschaft ${punkte(garmin.readinessScore)}${s ? `, Stufe ${s}` : ""}${d}`);
    }
    // Ein Countdown von gestern ist abgelaufen.
    if (garmin.recoveryTimeHours != null && garmin.date === heute) out.push(`noch ${garmin.recoveryTimeHours} h Erholungszeit`);
    if (garmin.trainingStatus) out.push(`Trainingsstatus ${statusText(garmin.trainingStatus).text}${d}`);
    if (garmin.tag?.batterieJetzt && garmin.date === heute) out.push(`Körper-Akku ${punkte(garmin.tag.batterieJetzt.wert)} um ${garmin.tag.batterieJetzt.um}`);
  }
  const tag = tage.find((t) => t.date <= heute && t.bodyBattery != null);
  if (tag?.bodyBattery != null) {
    const name = { uhr: "Körper-Akku nach der Nacht", ring: "Bereitschaft", band: "Erholungswert" }[geraetAus([tag])];
    out.push(`${name} ${punkte(tag.bodyBattery)}${wann(tag.date)}`);
  }
  return out;
}

/** Warum die zwei Zahlen auseinanderliegen koennen. Stimmt fuer jedes Geraet. */
const EIGENE_FORMEL: Record<Geraet, string> = {
  uhr: "Sie rechnet nach einer eigenen Formel",
  ring: "Er rechnet nach einer eigenen Formel",
  band: "Es rechnet nach einer eigenen Formel",
};

/** Der Satz, den der Code anhaengt, wenn die Antwort die Zahl nennt und nicht sagt, was sie ist. */
export function uhrwertNachsatz(geraet: Geraet, erholung: string | null): string {
  const kopf = `Das ist der Wert ${VON_DEINEM[geraet]}.`;
  return erholung
    ? `${kopf} ${EIGENE_FORMEL[geraet]}, darum kann er von deiner ${erholung} abweichen. Für deinen Plan zählt deine Erholung.`
    : `${kopf} ${EIGENE_FORMEL[geraet]}. Für deinen Plan zählt deine Erholung, und die hat heute noch keinen Wert.`;
}

/** Fuer das Modell, nur in dem Zug, in dem er fragt. Leer, wenn er nicht fragt. */
export function uhrwerteBlock(frage: string, vorher: string, q: { garmin?: GarminSnapshot | null; tage: readonly GeraeteTag[]; heute: string }): string {
  if (!fragtNachUhrwert(frage, vorher)) return "";
  const geraet = q.garmin ? "uhr" : geraetAus(q.tage);
  const liste = uhrwerteListe(q.garmin, q.tage, q.heute);
  const kopf = `## Werte ${VON_DEINEM[geraet]} (nur, weil er danach fragt)`;
  if (liste.length === 0) return `${kopf}\nDazu ist nichts gespeichert. Sag das so, und nenn ihm seine Erholung aus "## Gesundheitsdaten".`;
  return `${kopf}
${liste.join(", ")}.
Nenn sie als «Wert ${VON_DEINEM[geraet]}», daneben seine Erholung aus "## Gesundheitsdaten", und in einem Satz, warum beide auseinanderliegen koennen (${EIGENE_FORMEL[geraet].replace(/^\w+ /, "das Geraet ")}). Sie begruenden keine Planaenderung.`;
}
