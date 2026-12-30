// Sitzt jeder Zielwert am richtigen Schritt? Der zweite Blick auf Puls, Watt und Tempo (R-135, 29.12.2026).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «5×3 Min hart mit 2 Min Trab, Zieltempo 4:20/km»: in einer Probe stand das Tempo am Trab, und die Belastung hatte
// keines. Jede Zahl aus dem Text war auf der Uhr, auch die Dauer stimmte, also fiel es keiner Pruefung auf. Die Uhr
// haette in jeder Pause «zu langsam» gemeldet.
//
// Gemeldet wird nur, was dem Text widerspricht: ein anderer Wert, als bei diesem Teil steht, der Wert der Belastung in
// der Pause, beim Einlaufen oder in einer Steigerung, eine Pause, die haerter ist als die Belastung. Ein Ziel, das aus
// einer Zone oder einer Zeile fuer die ganze Einheit kommt, laesst sich hier nicht nachrechnen und bleibt. Der Schritt
// verliert dann sein Ziel (lib/uhr/zielPlausibilitaet.ts): lieber keines als ein falsches.
//
// Wie die Gegenprobe kennt diese Datei den Erbauer nicht. Rein, ohne Datenbank.

import type { WatchRepeatStep, WatchSingleStep, WatchStep, WatchStepTarget } from "@/db/schema";
import { zielAngaben, type ZielAngabe } from "../fuehrendeVorgabe";
import { mitUmlauten } from "../umlaute";
import type { Schwellen } from "./abbildung";
import { gleichLang } from "./bauplanLesen";
import { geebnet, massVon, mengeText, mengenImText, nurLocker, trifft, type Menge } from "./gegenprobe";
import { zuLang } from "./schreibweisen";

const TYP: Record<ZielAngabe["groesse"], WatchStepTarget["type"]> = { puls: "heart_rate", tempo: "pace", watt: "power" };

/** Weit unter der tiefsten bekannten Schwelle: so arbeitet niemand in einem Intervall. */
function istErholung(z: ZielAngabe, s: Schwellen | null | undefined): boolean {
  if (/%/.test(z.roh)) return false;
  const tiefste = (...w: (number | undefined)[]) => Math.min(...w.filter((x): x is number => !!x));
  if (z.groesse === "tempo") return !!s?.thresholdPaceMinPerKm && (z.von ?? z.bis ?? 0) >= s.thresholdPaceMinPerKm * 60 * 1.3;
  const [grenze, anteil] = z.groesse === "watt" ? [tiefste(s?.ftpWatts, s?.strydCpWatts), 0.65] : [tiefste(s?.lthrRide, s?.lthrRun), 0.8];
  return Number.isFinite(grenze) && (z.bis ?? z.von ?? Infinity) <= grenze * anteil;
}

/** Ein Teil aus dem Text und die Zielwerte bei ihm, von sicher bis vielleicht. */
type Teil = {
  m: Menge;
  /** «5×4 Min bei 4:10/km»: ohne Komma dazwischen, also sicher seiner. */
  direkt: ZielAngabe[];
  /** «40 Min locker traben, 6:10–6:30/km»: hinter einem Komma, aber eine Vorgabe und kein Vergleich. */
  wohl: ZielAngabe[];
  /** Alles, was seiner sein koennte: bis zur naechsten Zahl, oder direkt davor («bei 200 W 3×10 Min»). */
  moeglich: ZielAngabe[];
  /** «4×5 Min bei 95–105 U/min im Grundlagenband (110–150 W)»: ein Band fuer alles Lockere, auch fuer das Einrollen. */
  ruhig: boolean;
  /** «4×6 Min mit 4:30, 4:25, 4:20 und 4:15/km»: ein Wert je Wiederholung, in dieser Reihenfolge. */
  folge: ZielAngabe[] | null;
  /** «30 Min locker, dabei steigern bis 5:00/km», «Start bei 6:30/km, dann nach Gefühl»: gilt nicht fuer den ganzen Teil. */
  schluss: ZielAngabe[];
  /** «4×8 Min an der Schwelle, die letzten 2 Min bei 4:05/km»: ein Stueck des Ganzen, sein Wert gilt nur dort. */
  stueck: "erste" | "letzte" | null;
};
type Schritt = { s: WatchSingleStep; block: WatchRepeatStep | null; nr: number };

/** Dahinter steht ein Vergleich und keine Vorgabe: «dein Median liegt bei 5:58/km», «nicht schneller als 4:10/km». */
const VERGLEICH = /(?<![a-z])(?:dein[a-z]*|median|schnitt|statt|anstatt|nicht|nie|kein[a-z]*|letzte[a-z]*|zuletzt|bisher|war|lief[a-z]*|fuhr[a-z]*|lag|liegt|von|gegenuber|kurz|toleriert|darf|durfen)(?![a-z])/;
const SATZENDE = /[.;!?](?:\s|$)/;
const ERSTES_LETZTES = /(?<![a-z])(erste|letzte)n?\s*(?:(?:ca\.?|rund|etwa|gut|knapp|~)\s*)?$/;
const GRUNDLAGE = /(?<![a-z])(?:z(?:one\s*)?[12](?!\d)|ga\s*1|grundlage|locker|ruhig|easy|regenerativ|entspannt)/;
/** «15 Min einlaufen mit 3 Steigerungen auf 4:10/km»: der Wert gehoert dem, was dazwischen steht. */
const KURZ = /steigerung|stride|antritt|sprint|surge|beschleunig|(?:lauf-?)?abc(?![a-z])|technik|drill/;
/** «mit 2 Min Trab, Zieltempo 4:20/km»: hinter der Pause steht der Wert der Belastung. */
const ZIELWORT = /(?<![a-z])(?:ziel|vorgabe|belastung|intervall|arbeit|hart(?![a-z])|erste[nrs]?(?![a-z])|letzte[nrs]?(?![a-z]))/;
/** «400 m in 1:32–1:36»: die Zeit fuer die Strecke, also ein Tempo. */
const ZEIT = /^\s*\(?\s*(?:in|je|a|bei|:|@)?\s*(?:je\s+|ca\.?\s*|~\s*|rund\s+|etwa\s+)*(\d{1,2}):([0-5]\d)(?:\s*(?:-|bis)\s*(\d{1,2}):([0-5]\d))?(?!\s*(?:min[a-z]*\s*)?(?:\/|pro|:|\d|-\s*\d|bis\s+\d))/;

// ── WERTE, DIE ZUSAMMENGEHOEREN ─────────────────────────────────────────────

/**
 * «Von 5:30 auf 5:00/km» stand bis zum 29.12.2026 mit 5:30 fuer die ganze Zeit auf der Uhr, «5:00, 4:50, 4:40/km» mit
 * 4:40 von der ersten Wiederholung an. Ein Band gilt ganz, eine Folge der Reihe nach, ein Endwert fuer keinen Teil ganz.
 */
type Verlauf = { art: "band" | "folge" | "schluss"; werte: ZielAngabe[]; ab: number; bis: number; /** «5×1 km in 4:20, 4:15, …»: Zeiten fuer die Strecke, keine Tempi. */ zeiten?: true };
type Zahl = { ab: number; bis: number; groesse: ZielAngabe["groesse"] | null; von: number; ende: number };

const EIN_WERT = new RegExp(
  String.raw`(?<![\d:.,])(\d{1,2}):([0-5]\d)(?:\s*-\s*(\d{1,2}):([0-5]\d))?(?![\d:])(\s*(?:min[a-z]*\s*)?(?:\/|pro|je)\s*k(?:m|ilometer)(?![a-z]))?` +
    String.raw`|(?<![\d:.,/x-]|x\s)(\d{2,3})(?:\s*-\s*(\d{2,3}))?(?![\d:]|[.,]\d)(?!\s*-?\s*(?:min|s(?![a-z])|sek|m(?![a-z])|km|k(?![a-z])|x|h(?![a-z])|std|stund|%|u\/|rpm|umdreh|schritt|mal|grad|hm|jahr|tag|woche|prozent))(?:\s*(w(?:att)?|bpm)(?![a-z]))?`,
  "g",
);
const UND = /^\s*(?:,(?:\s*(?:und|dann|danach|zuletzt))?|und|dann|\+)\s*(?:(?:mit|bei|auf|in)\s+)?$/;
const SCHRAEG = /^\s*\/\s*$/;
/** «Stufe 1 150–170 W, Stufe 2 180–200 W»: die Nummer sagt, dass jede ihren eigenen Wert hat. */
const NUMMER = String.raw`(?:(?:stufe|block|teil|runde|intervall|wiederholung|wdh|serie|satz|abschnitt|nr\.?|nummer)\s+)`;
const NAECHSTE_NUMMER = new RegExp(String.raw`^[\sa-z-]{0,40}[.,;)]?\s*(?:(?:und|dann|danach|zuletzt)\s+)?(?:${NUMMER}\d{1,2}\s*[:.)]?|\d{1,2}\s*[:.)])\s*(?:(?:mit|bei|auf|in|je)\s+)?$`);
const AUF = /^\s*(?:(?:hinauf\s+|hoch\s+)?auf|bis(?:\s+(?:auf|zu[mr]?|hin|in|ins))*|hin\s+zu[mr]?|→|->|=>)(?![a-z])[^.;,]{0,60}$/;
const NUR_BIS = /^\s*(?:bis|→|->|=>)\s*$/;
const VON = /(?<![a-z])(?:von|vom|ab)(?![a-z])[^.;,\d]{0,60}$/;
const ZWISCHEN = /(?<![a-z])zwischen(?![a-z])[^.;,\d]{0,20}$/;
const STEIGERT = String.raw`(?<![a-z])(?:(?:zu)?steiger(?:n|nd[a-z]*|e|st|t)|gesteigert|progressiv[a-z]*|(?:end)?beschleunig(?:en|end|e|st|t)|hoch(?:zu)?ziehen|schneller\s+werden[a-z]*|zu(?:zu)?legen)(?![a-z])`;
const ENDET_BEI = new RegExp(String.raw`${STEIGERT}[^.;\d]{0,40}(?<![a-z])(?:bis|auf|richtung)(?![a-z])[^.;,\d]{0,25}$|(?<![a-z])(?:am|gegen|zum|erst am)\s+(?:ende|schluss)\s*(?:(?:bei|mit|auf|in|ca\.?|etwa|rund|:)\s*)*$`);
/** «Am Ende von 5:30 auf 5:00/km»: auch ein ganzes Band kann erst dort gelten. */
const NUR_ZULETZT = /(?<![a-z])(?:am|gegen|zum)\s+(?:ende|schluss)\s*(?:(?:hin|bei|mit|von|ca\.?|etwa|rund|:)\s*)*$/;
const BIS_DAVOR = /(?<![a-z])(?:bis|auf)\s+(?:(?:auf|zu|ca\.?|etwa|rund|knapp|~)\s*)*$/;
const STEIGERT_DANACH = new RegExp(String.raw`^[^.;,\d]{0,25}${STEIGERT}`);
/** «Anfangs 5:30/km und am Ende 5:00/km»: dazwischen geht es von einem zum anderen. */
const ANFANGS = /(?<![a-z])(?:anfangs|(?:zu )?beginn(?:e|en)?|am anfang|zuerst|start[a-z]*|los)(?![a-z])[^.;\d]{0,40}$/;
/** «Start bei 6:30/km, dann nach Gefühl»: danach gilt der Wert nicht mehr. */
const DANN_FREI = /^[\s),]*(?:und\s+)?(?:dann|danach|anschliessend|spater)(?![a-z])[^.;\d]*(?<![a-z])(?:gefuhl|frei|schneller|langsamer|locker[a-z]*|ruhiger|steiger[a-z]*|zulegen|anziehen|hochziehen)(?![a-z])[^.;\d]*(?:[.;]|$)/;
const AM_ENDE = /^\s*,?\s*(?:(?:und|dann|danach|bis)\s+)*(?:am|zum|gegen)\s+(?:ende|schluss)\s*(?:(?:hin|bei|mit|auf|in|dann|noch|ca\.?|etwa|rund)\s*)*$/;
/** «Jede 20 W mehr», «die letzte 10 Watt schwerer»: so viel Unterschied, kein Ziel. Mit «jede» davor gilt der Wert von eben nur am Anfang. */
const MEHR_ALS = /^\s*(?:(?:pro|je)\s+[a-z]+\s+)?(?:schwerer|mehr|hoher|hoeher|weniger|tiefer|leichter|starker|staerker|drauf|dr(?:u|ue)ber|dar(?:u|ue)ber|drunter|darunter)(?=\s*(?:$|[.,;:)]|(?:als|und|oder|dann|pro|je|wie|beim?|in|im|am|an|auf|zu[mr]|nach|sein|treten|fahren|laufen)(?![a-z])))/;
const JEDE_MEHR = /^[^.;]*(?<![a-z])(?:jede[nrsm]?|jeweils|immer|pro|je)(?![a-z])[^.;]*?\d{1,3}\s*(?:w(?:att)?|bpm|schlage|schlaege)\s+(?:(?:pro|je)\s+[a-z]+\s+)?(?:schwerer|mehr|hoher|hoeher|starker|staerker|drauf|weniger|leichter|steigern|erhohen|zulegen|anheben)/;
/** «Pro Stufe um 20 W steigern». */
const UM_SO_VIEL = /(?<![a-z])um\s+(?:(?:je|jeweils|ca\.?|rund|etwa)\s+)*\d{1,3}\s*(?:w(?:att)?|bpm|schlage|schlaege)?\s*$/;
const ZULEGEN = /^\s*(?:steigern|erhohen|zulegen|anheben|senken|reduzieren)(?![a-z])/;
const nurUnterschied = (t: string, bis: number): boolean => MEHR_ALS.test(t.slice(bis)) || (UM_SO_VIEL.test(t.slice(Math.max(0, bis - 40), bis)) && ZULEGEN.test(t.slice(bis)));
/** «5:30/km → 5:00/km»: `gleichLang` macht aus dem Pfeil einen Strichpunkt, hier heisst er «bis». */
const PFEIL = /(\d(?:\s*(?:(?:min\s*)?\/\s*km|w(?:att)?|bpm))?)\s*(?:→|->|=>)\s*(?=\d)/gi;

function verlaeufe(t: string, mengen: Menge[]): Verlauf[] {
  const zahlen = [...t.matchAll(EIN_WERT)].map((m): Zahl & { tempo: boolean } => {
    const tempo = m[1] != null;
    const [a, b] = tempo ? [Number(m[1]) * 60 + Number(m[2]), m[3] ? Number(m[3]) * 60 + Number(m[4]) : null] : [Number(m[6]), m[7] ? Number(m[7]) : null];
    const puls = !tempo && (m[8] === "bpm" || (!m[8] && /(?<![a-z])(?:puls|hf|herzfrequenz)(?![a-z])[^.;,\d]{0,15}$/.test(t.slice(Math.max(0, m.index - 40), m.index))));
    return { ab: m.index, bis: m.index + m[0].length, tempo, groesse: tempo ? (m[5] ? "tempo" : null) : puls ? "puls" : m[8] ? "watt" : null, von: Math.min(a, b ?? a), ende: Math.max(a, b ?? a) };
  });
  const aus: Verlauf[] = [];
  for (const art of [true, false]) {
    const reihe = zahlen.filter((x) => x.tempo === art && !(x.groesse && !art && nurUnterschied(t, x.bis)));
    for (let i = 0; i < reihe.length; i++) {
      const links = t.slice(Math.max(0, reihe[i].ab - 90), reihe[i].ab).replace(/[()]/g, " ");
      const kette = [reihe[i]];
      let form: "band" | "folge" | null = null;
      for (let k = i + 1; k < reihe.length; k++) {
        const [a, b] = [reihe[k - 1], reihe[k]];
        // «15 Min bei 250 W, dann 10 Min bei 230 W»: dazwischen steht ein neuer Teil.
        if ((a.groesse && b.groesse && a.groesse !== b.groesse) || b.ab - a.bis > 90 || mengen.some((m) => m.ab >= a.bis - 1 && m.bis <= b.ab)) break;
        const andere = zahlen.filter((x) => x.tempo !== art && x.ab >= a.bis && x.bis <= b.ab);
        const zw = andere.reduceRight((s, x) => s.slice(0, x.ab - a.bis) + s.slice(x.bis - a.bis), t.slice(a.bis, b.ab)).replace(/[()]|(?<![a-z])(?:puls|hf|herzfrequenz|tempo|pace|watt|ca\.?|etwa|rund|knapp)(?![a-z])|~/g, " ");
        const band = (ANFANGS.test(links) && AM_ENDE.test(zw)) || (AUF.test(zw) && (VON.test(links) || NUR_BIS.test(zw) || new RegExp(STEIGERT).test(t.slice(a.ab - 90, b.bis + 40)))) || (ZWISCHEN.test(links) && /^\s*(?:und|bis)\s*$/.test(zw));
        const jetzt = band ? "band" : UND.test(zw) || SCHRAEG.test(zw) || NAECHSTE_NUMMER.test(zw) ? "folge" : null;
        const verwandt = Math.min(a.von, b.von) >= Math.max(a.ende, b.ende) * 0.55;
        if (!jetzt || (form && jetzt !== form) || !verwandt) break;
        // «280 W / 130 W», «250 W und 150 W»: Belastung und Erholung.
        if (jetzt === "folge" && kette.length === 1 && !reihe[k + 1] && (SCHRAEG.test(zw) || Math.min(a.von, b.von) < Math.max(a.ende, b.ende) * (art ? 0.83 : 0.8))) break;
        form = jetzt;
        kette.push(b);
      }
      // Nur Zeiten ohne Einheit: das koennen die Zeiten fuer eine Strecke sein, das entscheidet der Teil davor.
      const zeiten = art && form === "folge" && !kette.some((x) => x.groesse);
      const groesse = zeiten ? "tempo" : kette.find((x) => x.groesse)?.groesse;
      if (!groesse) continue;
      const [ab, bis] = [kette[0].ab, kette.at(-1)!.bis];
      const wert = (von: number, ende: number): ZielAngabe => ({ groesse, von, bis: ende, roh: t.slice(ab, bis), ab, bisStelle: bis, kontrolle: false, nebenteil: false, abbruch: false });
      if (form === "band") aus.push({ art: NUR_ZULETZT.test(links) ? "schluss" : "band", ab, bis, werte: [wert(Math.min(...kette.map((x) => x.von)), Math.max(...kette.map((x) => x.ende)))] });
      else if (form === "folge") aus.push({ art: "folge", ab, bis, werte: kette.map((x) => wert(x.von, x.ende)), ...(zeiten ? { zeiten } : {}) });
      else if (ENDET_BEI.test(links) || (BIS_DAVOR.test(links) && STEIGERT_DANACH.test(t.slice(bis, bis + 60))) || (ANFANGS.test(links) && DANN_FREI.test(t.slice(bis))) || JEDE_MEHR.test(t.slice(bis))) aus.push({ art: "schluss", ab, bis, werte: [wert(kette[0].von, kette[0].ende)] });
      i += kette.length - 1;
    }
  }
  return aus.sort((a, b) => a.ab - b.ab);
}

function teileImText(text: string, schwellen?: Schwellen | null): { teile: Teil[]; frei: ZielAngabe[]; alle: ZielAngabe[] } {
  const detail = text.replace(PFEIL, "$1 bis ");
  const t = geebnet(detail);
  const mengen = mengenImText(detail);
  const zusammen = verlaeufe(t, mengen);
  // Beide Leser zaehlen in ihrem eigenen Text: die Stelle kommt der Reihe nach aus dem gemeinsamen.
  let ab = 0;
  const gelesen = zielAngaben(mitUmlauten(detail)).flatMap((z) => {
    const roh = gleichLang(z.roh);
    const i = t.indexOf(roh, ab);
    if (i < 0) return [];
    ab = i + roh.length;
    return z.groesse !== "tempo" && nurUnterschied(t, ab) ? [] : [{ z, ab: i, bis: ab }];
  });
  // «110 % FTP (275 W)»: die Watt daneben sind dieselbe Vorgabe, und nur sie lassen sich vergleichen.
  const werte = gelesen.filter((x) => !(/%/.test(x.z.roh) && gelesen.some((y) => y !== x && y.z.groesse === x.z.groesse && !/%/.test(y.z.roh) && y.z.von != null && Math.min(Math.abs(y.ab - x.bis), Math.abs(x.ab - y.bis)) <= 14)));
  const vergeben = new Set<ZielAngabe>();
  const teile: Teil[] = [];
  for (const [i, m] of mengen.entries()) {
    const stueck = m.frei && !m.n && !m.pause && !m.gesamt ? ((ERSTES_LETZTES.exec(t.slice(Math.max(0, m.ab - 24), m.ab))?.[1] as "erste" | "letzte" | undefined) ?? null) : null;
    // «Alle 15 Min trinken» ist kein Teil, aber eine Grenze fuer den Wert davor.
    if ((m.frei && !stueck) || m.rand === "nie") continue;
    const bis = mengen[i + 1]?.ab ?? t.length;
    const teil: Teil = { m, direkt: [], wohl: [], moeglich: [], ruhig: false, folge: null, schluss: [], stueck };
    const erholt = m.pause || m.eigen === "leicht";
    // Ein Verlauf gehoert zur Belastung, auch hinter der Pause und im naechsten Satz: «3×15 Min, dazwischen 3 Min
    // locker. Von 5:25/km bis 4:50/km steigern.»
    const inMetern = (x: Teil): boolean => x.m.art === "strecke" && !x.m.pause;
    // «40 Min locker, dabei steigern bis 5:00/km»: ohne einen Block davor ist das Lockere selbst gemeint.
    const [davorBlock, davorStrecke] = [erholt && (m.pause || teile.some((x) => x.m.n && !x.m.pause)), teile.findLast(inMetern)];
    const traeger = davorBlock ? teile.findLast((x) => !x.m.pause && x.m.eigen !== "leicht" && x.m.lage !== "beginn") : teil;
    const eigene = zusammen
      .filter((x) => x.ab >= m.bis && x.ab < bis && (!x.zeiten || (!!traeger && inMetern(traeger) && (traeger === teil || traeger === davorStrecke))))
      .map((x): Verlauf => (x.zeiten ? { ...x, werte: x.werte.map((z) => ({ ...z, von: (z.von! * 1000) / traeger!.m.w[0], bis: (z.bis! * 1000) / traeger!.m.w[0] })) } : x));
    for (const v of eigene) {
      if (!traeger) continue;
      if (v.art === "schluss") {
        traeger.schluss.push(...v.werte);
        continue;
      }
      for (const l of [traeger.direkt, traeger.wohl, traeger.moeglich]) l.push(...v.werte);
      if (v.art === "folge") traeger.folge = v.werte;
    }
    let stand = m.bis;
    for (const w of werte.filter((x) => x.ab >= m.bis && x.ab < bis)) {
      if (eigene.some((v) => v.ab < w.bis && v.bis > w.ab)) {
        vergeben.add(w.z);
        stand = w.bis;
        continue;
      }
      const zwischen = t.slice(m.bis, w.ab);
      // «…, auslaufen 10 Min. Zielband für die harten Minuten 3:55–4:05/km»: der Punkt gehoert schon zur Zahl davor.
      if (w.ab > m.satzBis || SATZENDE.test(zwischen)) break;
      // «4×3 Min schnelle Beine, dazwischen ohne Vorgabe, Puls 110–130»: gilt fuer alles.
      if (!/dazwischen|pause/.test(zwischen)) vergeben.add(w.z);
      const vorgabe = !w.z.kontrolle && !w.z.abbruch && !VERGLEICH.test(t.slice(stand, w.ab));
      stand = w.bis;
      // «3×10/5 Min bei 240–250 W»: die Watt gelten den zehn Minuten.
      const last = m.kurzform || (erholt && ZIELWORT.test(zwischen)) ? teile.findLast((x) => x.m.n && !x.m.pause) : undefined;
      // «10×40/20 s bei 300/120 W»: der erste Wert gilt der Belastung, der zweite der Pause.
      const paar = m.kurzform && last && vorgabe && w.z.groesse !== "tempo" ? /(?<![\d.,:/])(\d{2,3})\s*\/\s*$/.exec(zwischen) : null;
      if (paar) {
        const erster: ZielAngabe = { ...w.z, von: Number(paar[1]), bis: Number(paar[1]), roh: `${paar[1]} ${w.z.groesse === "watt" ? "W" : "bpm"}` };
        for (const l of [last!.direkt, last!.wohl, last!.moeglich]) l.push(erster);
        for (const l of [teil.direkt, teil.moeglich]) l.push(w.z);
        continue;
      }
      // «4×8 Min / 3 Min bei 120 W»: so weit unter der Schwelle ist es der Wert der Pause.
      if (last && m.kurzform && vorgabe && istErholung(w.z, schwellen)) {
        for (const l of [teil.direkt, teil.moeglich]) l.push(w.z);
        continue;
      }
      if (last) {
        for (const l of vorgabe ? [last.direkt, last.wohl, last.moeglich] : [last.moeglich]) l.push(w.z);
        continue;
      }
      // «4×(3 Min im Sitzen, 1 Min im Stehen) bei 220 W»: hinter der Klammer gilt der Wert fuer jede Belastung darin.
      const zu = vorgabe && /^[^()]*\)[^()\d.;:]*$/.test(zwischen) ? t.lastIndexOf("(", m.ab) : -1;
      if (zu >= 0 && !t.slice(zu, m.bis).includes(")")) {
        for (const y of teile) if (y.m.bis > zu && !y.m.pause && y.m.eigen !== "leicht" && !y.direkt.some((z) => z.groesse === w.z.groesse)) for (const l of [y.direkt, y.wohl, y.moeglich]) l.push(w.z);
      }
      teil.moeglich.push(w.z);
      teil.ruhig ||= GRUNDLAGE.test(zwischen);
      // Gleich hinter der Zahl steht, was es ist: «3×20 s Steigerungen». Mit einer Zahl davor ist es etwas anderes.
      if (!vorgabe || KURZ.test(zwischen.replace(/^[^\d,;()]*/, ""))) continue;
      // Hinter einer Pause kann auch der Wert der Belastung davor stehen: «Pause je 2 Min (4:50–5:00/km)».
      if (!erholt) teil.wohl.push(w.z);
      if (/[,;]|dazwischen|pause/.test(zwischen.replace(/\([^()]*\)/g, "")) || (erholt && zwischen.includes("("))) continue;
      teil.direkt.push(w.z);
    }
    // «5×6 Min bei 4:40/km mit je 1 Min Trab»: der Wert davor ist schon vergeben.
    const davor = werte.filter((x) => x.bis <= m.ab && x.ab >= (mengen[i - 1]?.bis ?? 0) && !SATZENDE.test(t.slice(x.bis, m.ab)) && !teile.slice(-2).some((y) => y.direkt.includes(x.z)));
    teil.moeglich.push(...davor.map((x) => x.z));
    const zeit = m.art === "strecke" && !m.pause ? ZEIT.exec(t.slice(m.bis)) : null;
    if (zeit) {
      const jeKm = (min: string, s: string) => ((Number(min) * 60 + Number(s)) * 1000) / m.w[0];
      const [a, b] = [jeKm(zeit[1], zeit[2]), jeKm(zeit[3] ?? zeit[1], zeit[4] ?? zeit[2])];
      const z: ZielAngabe = { groesse: "tempo", von: Math.min(a, b), bis: Math.max(a, b), roh: zeit[0].trim(), ab: m.bis, bisStelle: m.bis + zeit[0].length, kontrolle: false, nebenteil: false, abbruch: false };
      for (const l of [teil.direkt, teil.wohl, teil.moeglich]) l.push(z);
    }
    teile.push(teil);
  }
  return { teile, frei: werte.map((w) => w.z).filter((z) => !vergeben.has(z)), alle: [...werte.map((w) => w.z), ...teile.flatMap((x) => x.moeglich)] };
}

const grenzen = (t: WatchStepTarget): [number, number] => {
  const mal = t.type === "pace" ? 60 : 1;
  return [Math.min(t.min, t.max) * mal, Math.max(t.min, t.max) * mal];
};

/** Genau dieser Wert: «200–210 W» als 200 bis 210. */
function genau(t: WatchStepTarget, z: ZielAngabe): boolean {
  if (t.type !== TYP[z.groesse] || z.von == null || z.bis == null || z.von === z.bis) return false;
  const [a, b] = grenzen(t);
  return Math.abs(a - z.von) <= 1.5 && Math.abs(b - z.bis) <= 1.5;
}

/** Dieser Wert, vielleicht als Band darum herum: «4:45/km» als 4:40 bis 4:50. Ein Anteil der Schwelle laesst sich hier nicht pruefen. */
function passtZu(t: WatchStepTarget, z: ZielAngabe): boolean {
  if (t.type !== TYP[z.groesse]) return false;
  if (/%/.test(z.roh)) return true;
  const [a, b] = grenzen(t);
  const nah = (x: number, y: number) => Math.abs(x - y) <= y * 0.03;
  if (z.von != null && z.bis != null) return nah((a + b) / 2, (z.von + z.bis) / 2);
  return z.bis != null ? nah(b, z.bis) : nah(a, z.von!);
}

const huelle = (folge: ZielAngabe[]): ZielAngabe => ({ ...folge[0], von: Math.min(...folge.map((z) => z.von!)), bis: Math.max(...folge.map((z) => z.bis!)) });

/** Wie streng ein Ziel ist, groesser heisst haerter: beim Tempo zaehlt die kleinere Zahl. */
const haerte = (t: WatchStepTarget): number => ((t.min + t.max) / 2) * (t.type === "pace" ? -1 : 1);
const istPause = (s: WatchSingleStep) => s.stepType === "recovery" || s.stepType === "rest";

/**
 * Jeder Schritt mit einem Ziel, das dem Text widerspricht, samt Grund. Scheitert die Prüfung an einem Text, ist es jeder
 * Schritt mit einem Ziel: lieber keines als ein ungeprüftes, und die übrigen Einheiten laufen weiter (gegenprobe).
 */
export function falscheZiele(detail: string, steps: WatchStep[], schwellen?: Schwellen | null): Map<WatchSingleStep, string> {
  try {
    return widerspruecheIn(detail, steps, schwellen);
  } catch (err) {
    console.error("[uhr] Die Zielwerte liessen sich nicht prüfen:", err);
    const einzeln = steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s]));
    return new Map(einzeln.filter((s) => s.target).map((s) => [s, "der Text liess sich nicht prüfen"]));
  }
}

function widerspruecheIn(detail: string, steps: WatchStep[], schwellen?: Schwellen | null): Map<WatchSingleStep, string> {
  const aus = new Map<WatchSingleStep, string>();
  // Mit der Nummer des Blocks: der Erbauer setzt denselben Block auch mehrmals ein, als ein und dasselbe Objekt.
  const schritte = steps.flatMap((s, nr): Schritt[] => (s.kind === "repeat" ? s.steps.map((k) => ({ s: k, block: s, nr })) : [{ s, block: null, nr }]));
  if (!schritte.some((x) => x.s.target) || zuLang(detail)) return aus;
  const { teile, frei, alle } = teileImText(detail, schwellen);

  /** Welche Teile aus dem Text koennte dieser Schritt sein? */
  const teileVon = (x: Schritt): Teil[] => {
    const { s, block } = x;
    // «40 Min ruhig, die letzten 20 Min zügig»: zwei Schritte zu 20 Minuten, und nur der zweite ist «die letzten 20».
    const haelfte = block || istPause(s) ? undefined : teile.find((y) => y.stueck && trifft(massVon(s), y.m));
    const ganzes = haelfte && teile.slice(0, teile.indexOf(haelfte)).findLast((y) => !y.stueck && !y.m.pause && y.m.art === haelfte.m.art);
    if (haelfte && ganzes && !ganzes.m.n && trifft({ art: haelfte.m.art, mass: haelfte.m.w[0] * 2 }, ganzes.m)) {
      const gleiche = schritte.filter((k) => !k.block && k.s.stepType === "interval" && trifft(massVon(k.s), haelfte.m));
      if (gleiche.length === 2 && gleiche.includes(x)) return [x === gleiche[haelfte.stueck === "erste" ? 0 : 1] ? haelfte : ganzes];
    }
    const passend = teile.filter((x) => trifft(massVon(s), x.m) && (istPause(s) ? x.m.pause || x.m.eigen === "leicht" || x.m.amBlock || x.direkt.some((z) => istErholung(z, schwellen)) : !x.m.pause));
    // In einem Block und in einem Laufschritt steht nie das Einlaufen, und ein einzelner Schritt ist selten ein Block.
    // Haben die Wiederholungen eigene Werte, stehen sie auch einzeln da.
    const amRand = (x: Teil) => x.m.lage === "beginn" || x.m.lage === "ende";
    const einzeln = (x: Teil) => !x.m.n || !!x.folge;
    const passtDorthin = (x: Teil) => (s.stepType === "warmup" ? x.m.lage === "beginn" : s.stepType === "cooldown" ? x.m.lage === "ende" : !amRand(x));
    const genauer = block ? [] : passend.filter((x) => einzeln(x) && passtDorthin(x));
    const eher = genauer.length ? genauer : passend.filter((x) => (block ? !amRand(x) : einzeln(x)));
    if (passend.length || !block || istPause(s)) return eher.length ? eher : passend;
    // Der ganze Block ist dieser Teil: «5×5 Min bei 200 W, darin 3×30 s bei 240 W» sind mehrere Schritte.
    return teile.filter((y) => y.m.n && !y.m.pause && y.m.art === "zeit" && block.iterations >= y.m.n[0] && block.iterations <= y.m.n[1] && !schritte.some((k) => !istPause(k.s) && trifft(massVon(k.s), y.m)));
  };
  const text = (x: Teil) => `Bei ${mengeText(x.m)} steht im Plan ${[...new Set([...x.direkt, ...x.wohl].map((z) => z.roh.trim()))].join(" und ")}`;

  const widerspruch = (x: Schritt, t: WatchStepTarget): string | null => {
    const { s, block } = x;
    const eigene = teileVon(x);
    // «4 Min bei 230 W / 4 Min bei 150 W»: dass das zweite die Pause ist, sagt nur sein Wert.
    if (istPause(s) && block && teile.some((y) => !y.m.n && !y.stueck && trifft(massVon(s), y.m) && y.direkt.some((z) => genau(t, z) || passtZu(t, z))) && block.steps.every((k) => istPause(k) || k.target?.type !== t.type || haerte(k.target) > haerte(t) + Math.abs(haerte(t)) * 0.1)) return null;
    const hat = (werte: (y: Teil) => ZielAngabe[]) => eigene.length > 0 && eigene.every((y) => werte(y).some((z) => TYP[z.groesse] === t.type));
    const seine = eigene.flatMap((y) => y.moeglich);
    // «Steigern bis 5:00/km» als Ziel fuer den ganzen Teil.
    // Der erste von fuenf einzelnen Schritten darf ihn tragen.
    if (eigene.length && !istPause(s) && (block || !eigene.every((y) => y.m.n)) && eigene.every((y) => y.schluss.some((z) => passtZu(t, z))) && !seine.some((z) => passtZu(t, z))) return `Bei ${mengeText(eigene[0].m)} gilt ${eigene[0].schluss[0].roh.trim()} nicht für den ganzen Teil`;
    // «4:30, 4:25, 4:20/km» als ein Bereich ueber alle.
    if (eigene.some((y) => y.folge && genau(t, huelle(y.folge)))) return null;
    // Ein anderer Wert, als bei diesem Teil steht.
    if (hat((y) => y.direkt)) {
      const woanders = teile.some((y) => !eigene.includes(y) && y.direkt.some((z) => genau(t, z)));
      if (!seine.some((z) => genau(t, z) || (!woanders && passtZu(t, z)))) return text(eigene[0]);
    } else if (hat((y) => y.wohl) && !alle.some((z) => passtZu(t, z))) return text(eigene[0]);
    // Der Wert steht im Plan nur bei einem anderen Teil: dort fehlt er auf der Uhr, oder es ist der einer Belastung,
    // und dieser Schritt ist eine Pause, das Einlaufen oder eine Steigerung.
    if (!seine.some((z) => passtZu(t, z)) && !frei.some((z) => passtZu(t, z))) {
      const quelle = (werte: (y: Teil) => ZielAngabe[]) => teile.filter((y) => !eigene.includes(y) && werte(y).some((z) => genau(t, z) || (z.von === z.bis && passtZu(t, z))));
      const [quellen, irgendwo] = [quelle((y) => y.direkt), quelle((y) => y.moeglich)];
      const was = gleichLang(s.description ?? "");
      const leicht = istPause(s) || s.stepType === "warmup" || s.stepType === "cooldown" || nurLocker(s.description) || KURZ.test(was);
      const fehltDort = (y: Teil) => {
        const dort = schritte.filter((k) => k.s !== s && teileVon(k).includes(y));
        return dort.length > 0 && dort.every((k) => !k.s.target);
      };
      // «60 Min bei 120–140 W: 10 Min einrollen, …»: der Wert eines Teils ohne eigenen Schritt gilt fuer alles darin.
      const istLast = (y: Teil) => !y.ruhig && !y.m.pause && (y.m.hart || !!y.m.n || (y.m.lage === "fordernd" && schritte.some((k) => teileVon(k).includes(y))));
      if (leicht && irgendwo.length && irgendwo.every(istLast)) return text(irgendwo[0]);
      // «Die letzten 2 Min bei 4:05/km» auf der ganzen Wiederholung, oder auf dem Teil davor.
      if (quellen.length && quellen.every((y) => y.stueck || fehltDort(y))) return text(quellen[0]);
    }
    // Eine Pause ist nie haerter als die Belastung daneben.
    const lasten = block && istPause(s) ? block.steps.filter((k) => !istPause(k) && k.target?.type === t.type) : [];
    if (lasten.length && lasten.every((k) => haerte(t) > haerte(k.target!) + Math.abs(haerte(k.target!)) * 0.03)) return "Die Pause wäre härter als die Belastung";
    return null;
  };
  for (const x of schritte) {
    const grund = x.s.target && widerspruch(x, x.s.target);
    if (grund) aus.set(x.s, grund);
  }

  // «4×6 Min mit 4:30, 4:25, 4:20 und 4:15/km»: jede Wiederholung hat ihren eigenen Wert.
  for (const y of teile) {
    if (!y.folge) continue;
    const ihre = schritte.filter((x) => x.s.stepType === "interval" && teileVon(x).includes(y)).flatMap((x) => Array.from({ length: x.block?.iterations ?? 1 }, () => x.s));
    if (ihre.length !== y.folge.length) continue;
    ihre.forEach((s, i) => {
      const [t, z] = [s.target, y.folge![i]];
      if (t && t.type === TYP[z.groesse] && !passtZu(t, z) && !genau(t, huelle(y.folge!)) && !aus.has(s)) aus.set(s, text(y));
    });
  }

  // «14 Min bei 5:45/km, dann 14 Min bei 5:30/km», «4×(1 Min bei 4:05/km, 1 Min bei 4:30/km)»: gleich lange Teile in
  // der Reihenfolge des Texts.
  for (const erster of teile) {
    const gleich = teile.filter((y) => !y.m.pause && y.m.art === erster.m.art && y.m.w[0] === erster.m.w[0] && y.m.w[1] === erster.m.w[1]);
    if (gleich[0] !== erster || gleich.length < 2 || !gleich.every((y) => y.direkt.length)) continue;
    const reihen = [schritte.filter((x) => !x.block), ...steps.map((_, nr) => schritte.filter((x) => x.block && x.nr === nr))];
    for (const reihe of reihen) {
      const passend = reihe.filter((x) => !istPause(x.s) && trifft(massVon(x.s), erster.m));
      if (passend.length !== gleich.length) continue;
      passend.forEach(({ s }, i) => {
        const [t, y] = [s.target, gleich[i]];
        if (t && y.direkt.some((z) => TYP[z.groesse] === t.type) && !y.moeglich.some((z) => passtZu(t, z)) && !aus.has(s)) aus.set(s, text(y));
      });
    }
  }
  return aus;
}
