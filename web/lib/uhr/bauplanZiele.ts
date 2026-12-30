// Welche Zielwerte gehoeren zusammen? (R-135, 29.12.2026)
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «20 Min progressiv von 5:30/km auf 5:00/km» stand mit 5:25–5:35/km auf der Uhr: der erste Wert galt fuer die ganze
// Zeit. Bei «3×10 Min steigernd: 5:00, 4:50, 4:40/km» war es der letzte, von der ersten Wiederholung an. Beides piepst
// den Athleten von seinem Plan weg.
//
//  1. Verlauf:       «von 5:30 auf 5:00/km», «vom ruhigen (5:25/km) bis zum oberen Bereich (4:50/km) steigern». Die Uhr
//                    kennt je Schritt nur einen Bereich, also bekommt sie den ganzen. Wo er darin sein soll, sagt der Text.
//  2. Folge:         «4:30, 4:25, 4:20 und 4:15/km», «150 W, 165 W, 180 W»: ein Wert je Wiederholung
//                    (lib/uhr/bauplanFormen.ts teilt sie zu).
//  3. Nur das Ende:  «steigern bis 5:00/km». Wo er anfaengt, steht nicht da: lieber kein Ziel als ein falsches.
//                    Ebenso nur der Anfang: «Start bei 6:30/km, dann nach Gefühl».
//  4. Zeit je Stueck: «6×800 m in 3:20», «12×200 m in 47–49 s», «5×1 km in 4:20» sind ein Tempo.
//
// Alles hier liest den gleich langen Text (lib/uhr/bauplanLesen.ts, gleichLang): klein, ohne Umlaute.
// Rein, ohne Datenbank.

import type { ZielAngabe } from "../fuehrendeVorgabe";

export type Gruppiert = {
  ziele: ZielAngabe[];
  /** Werte direkt hintereinander, je einer fuer eine Wiederholung. Jeder steht auch in `ziele`. */
  folgen: ZielAngabe[][];
  /** Dieselbe Zeit nochmals genannt: «(Ziel 48 Sek)». Keine Menge und kein Ziel. */
  verdeckt: [number, number][];
};

const UM = String.raw`(?:(?:ca\.?|etwa|rund|ungefa(?:e)?hr|knapp|gut|um|~)\s*)*`;
const WERT: Record<ZielAngabe["groesse"], string> = { tempo: String.raw`\d{1,2}:[0-5]\d`, watt: String.raw`\d{2,4}`, puls: String.raw`\d{2,3}` };
const alsZahl = (s: string): number => (s.includes(":") ? Number(s.split(":")[0]) * 60 + Number(s.split(":")[1]) : Number(s));
const mitte = (z: ZielAngabe): number => ((z.von ?? z.bis ?? 0) + (z.bis ?? z.von ?? 0)) / 2;
/** Zwei Zahlen derselben Groesse: 95 neben 250 W ist eine Trittfrequenz. */
const verwandt = (a: number, b: number): boolean => a >= b * 0.55 && a <= b / 0.55;
/** Belastung und Erholung: «280 W / 130 W» ist keine Folge. */
const weitAuseinander = (a: ZielAngabe, b: ZielAngabe): boolean => {
  const [x, y] = [mitte(a), mitte(b)].sort((p, q) => p - q);
  return a.groesse === "tempo" ? y >= x * 1.2 : a.groesse === "watt" ? x <= y * 0.7 : x <= y * 0.85;
};

/** «steigern», «progressiv», «beschleunigen». «6 Steigerungen à 20 s» sind dagegen Stuecke der Einheit. */
const STEIGERN = String.raw`(?<![a-z])(?:(?:zu)?steigern?|steigernd[a-z]*|steiger(?:e|st|t)|gesteigert|steigerung(?!en|s)|progressi(?:v[a-z]*|on)|(?:end)?beschleunig(?:en|end|e|st|t|ung)|hoch(?:zu)?(?:ziehen|fahren|schrauben)|hochgezogen|erhoe?h[a-z]*|schneller\s+(?:werden|werdend|enden)|zulegen|zuzulegen)(?![a-z])`;
const NUR_AM_ENDE = /(?<![a-z])(?:am|gegen|zum)\s+(?:ende|schluss)\s*(?:(?:hin|bei|mit|auf|in|von|ca\.?|etwa|rund|~|:)\s*)*\(?\s*$/;
/** «Start bei 6:30/km, dann nach Gefühl», «Beginn bei 4:50/km und dann schneller werden»: der Wert gilt nur am Anfang. */
const NUR_AM_ANFANG = /(?<![a-z])(?:start[a-z]*|anfangs|beginn(?:e|en)?|(?:zu|am)\s+(?:beginn|anfang)|los(?:laufen|fahren|gehen)?)\s*(?:(?:bei|mit|auf|in|im|tempo|puls|ca\.?|etwa|rund|~|:)\s*)*\(?\s*$/;
const DANN_ANDERS = /^[\s),]*(?:und\s+)?(?:dann|danach|anschliessend|spa(?:e)?ter)(?![a-z])[^.;\d]*(?<![a-z])(?:gefu(?:e)?hl|frei|schneller|langsamer|locker[a-z]*|ruhiger|steiger[a-z]*|zulegen|anziehen|hochziehen)(?![a-z])[^.;\d]*(?:[.;]|$)/;
export const istVerlauf = (klar: string): boolean => new RegExp(STEIGERN).test(klar);
/** Dahinter kommt wieder die Erholung: «5×3 Min bei 270 W, dazwischen auf 150 W zurück». */
const ERHOLUNG = /(?<![a-z])(?:dazwischen|zwischen|pausen?|trab[a-z]*|erholung|zuru(?:e)?ck[a-z]*|drosseln|runter|hinunter|auslauf[a-z]*|ausroll[a-z]*|ausfahr[a-z]*)(?![a-z])/;
const PFEIL = /→|->|=>|⇒/;

/** Von wo bis wo der Satz um eine Stelle geht. «ca.» und «max.» beenden ihn nicht. */
function satzUm(klar: string, ab: number, bis: number): string {
  const enden = [...klar.matchAll(/[.!?;\n](?=\s|$)/g)].map((m) => m.index).filter((i) => !/(?:^|[^a-z])(?:ca|max|min|mind|inkl|bzw|evtl|ggf|sek|std|nr|wdh|z|b)$/.test(klar.slice(Math.max(0, i - 5), i)));
  const von = enden.filter((i) => i < ab).at(-1) ?? -1;
  return klar.slice(von + 1, enden.find((i) => i >= bis) ?? klar.length);
}

/** Was ein Bereich braucht: beide Grenzen. «max. 260 W» hat nur eine. */
const begrenzt = (z: ZielAngabe): boolean => z.von != null && z.bis != null && !z.abbruch;

// ── 4. Zeit je Stueck ───────────────────────────────────────────────────────

const STUECK = String.raw`(?<=x\s*)(?:(\d{2,4})\s*m(?:eter)?|(\d{1,2}(?:[.,]\d)?)\s*km)\s*(?:\(\s*)?(@|in|bei|a|je|zu)\s*(?:je\s*|jeweils\s*)?${UM}`;
const PAUSE_DAHINTER = String.raw`(?:trab|geh|steh|pause|locker|erholung|serienpause)`;
const MINUTEN = new RegExp(String.raw`${STUECK}(\d{1,2}):([0-5]\d)(?:\s*(?:-|bis)\s*(\d{1,2}):([0-5]\d))?(?!\d|\s*(?:-|bis)\s*\d{1,2}:|\s*(?:min(?:uten)?\s*)?(?:\/|pro|je)\s*k|\s*(?:min(?:uten)?\s*)?${PAUSE_DAHINTER})(?:\s*min(?:uten)?(?![a-z]))?(?:\s*(?:\/|pro|je|auf)\s*(?:\1\s*m(?:eter)?|wiederholung|intervall|wdh)(?![a-z]))?`, "g");
const SEKUNDEN = new RegExp(String.raw`${STUECK}(\d{2,3})(?:\s*(?:-|bis)\s*(\d{2,3}))?\s*(?:s|sek(?:unden)?|")(?![a-z])(?!\s*${PAUSE_DAHINTER})`, "g");
/** «…, 4:15, 4:10»: die Zeiten der naechsten Wiederholungen. */
const NOCH_EINE = /^\s*(?:,(?:\s*(?:und|dann))?|\/|und|dann|-)\s*(\d{1,2}):([0-5]\d)(?!\d|\s*(?:min(?:uten)?\s*)?(?:\/|pro|je)\s*k|\s*(?:min(?:uten)?\s*)?(?:trab|geh|steh|pause|locker|erholung))/;
const NOCHMALS = /^\s*\(\s*(?:(?:das\s+)?ziel|zielzeit|also|entspricht|=)?\s*:?\s*(?:ca\.?\s*|~\s*|rund\s*|etwa\s*)?\d{1,3}(?::[0-5]\d)?(?:\s*(?:-|bis)\s*\d{1,3}(?::[0-5]\d)?)?\s*(?:s|sek(?:unden)?|min(?:uten)?|")?\s*\)/;
/** So schnell laeuft jemand: 2:30 bis 15:00 je Kilometer. */
const laufbar = (sek: number): boolean => sek >= 150 && sek <= 900;

function zeitJeStueck(klar: string, original: string): Gruppiert {
  const aus: Gruppiert = { ziele: [], folgen: [], verdeckt: [] };
  const ziel = (a: number, b: number, ab: number, bisStelle: number): ZielAngabe => ({ groesse: "tempo", von: Math.min(a, b), bis: Math.max(a, b), roh: original.slice(ab, bisStelle), ab, bisStelle, kontrolle: false, nebenteil: false, abbruch: false });
  for (const m of [...klar.matchAll(MINUTEN), ...klar.matchAll(SEKUNDEN)]) {
    const minuten = m[0].includes(":");
    const km = m[1] ? Number(m[1]) / 1000 : Number(m[2].replace(",", "."));
    const a = minuten ? Number(m[4]) * 60 + Number(m[5]) : Number(m[4]);
    const b = minuten ? (m[6] ? Number(m[6]) * 60 + Number(m[7]) : a) : m[5] ? Number(m[5]) : a;
    // «3×2 km bei 4:30» ist das Tempo je Kilometer, «3×2 km in 9:00» die Zeit fuer beide.
    const jeKm = m[2] != null && m[3] !== "in" ? 1 : km;
    const tempo = (sek: number) => Math.round(sek / jeKm);
    if (!laufbar(tempo(a)) || !laufbar(tempo(b))) continue;
    const ab = m.index + m[0].search(minuten ? /\d{1,2}:/ : /\d{2,3}(?:\s*(?:-|bis)\s*\d{2,3})?\s*(?:s|")[a-z]*$/);
    let ende = m.index + m[0].length;
    const folge = [ziel(tempo(a), tempo(b), ab, ende)];
    for (let n = minuten && !m[6] ? NOCH_EINE.exec(klar.slice(ende)) : null; n; n = NOCH_EINE.exec(klar.slice(ende))) {
      const sek = tempo(Number(n[1]) * 60 + Number(n[2]));
      if (!laufbar(sek)) break;
      const von = ende + n[0].search(/\d{1,2}:/);
      ende += n[0].length;
      folge.push(ziel(sek, sek, von, ende));
    }
    aus.ziele.push(...folge);
    if (folge.length > 1) aus.folgen.push(folge);
    const nochmals = NOCHMALS.exec(klar.slice(ende));
    if (nochmals) aus.verdeckt.push([ende, ende + nochmals[0].length]);
  }
  return aus;
}

// ── 1. bis 3. ───────────────────────────────────────────────────────────────

/** Zahlen ohne Einheit vor dem Wert: «5:00, 4:50, 4:40/km», «150, 165 und 180 W», «5:00-4:50-4:40/km». */
function davorAufgezaehlt(z: ZielAngabe, zahlAb: number, klar: string, belegt: (ab: number, bis: number) => boolean): ZielAngabe[] | null {
  const w = WERT[z.groesse];
  const links = klar.slice(0, zahlAb).replace(new RegExp(`${UM}$`), (s) => " ".repeat(s.length));
  const striche = new RegExp(String.raw`(?<![\d:.,x/-]|x\s)((?:${w}\s*-\s*)+)$`).exec(links);
  const liste = striche ? null : new RegExp(String.raw`(?<![\d:.,x/-]|x\s)((?:${w}(?:\s*-\s*${w})?\s*(?:,(?:\s*(?:und|dann))?|\/|und|dann|\+)\s*)+)$`).exec(links);
  const m = striche ?? liste;
  if (!m) return null;
  const ab = m.index;
  if (belegt(ab, zahlAb)) return null;
  const einzeln = new RegExp(striche ? w : `${w}(?:\\s*-\\s*${w})?`, "g");
  const eigene = klar.slice(zahlAb, z.bisStelle);
  const stellen = [...m[1].matchAll(einzeln)].map((x) => ({ ab: ab + x.index, text: x[0] }));
  // «5:00-4:50-4:40/km»: die letzten beiden hielt der Leser fuer einen Bereich.
  const letzte = striche ? [...eigene.matchAll(new RegExp(w, "g"))].map((x) => ({ ab: zahlAb + x.index, text: x[0] })) : null;
  const wert = (x: { ab: number; text: string }, bisStelle: number): ZielAngabe => {
    const [a, b] = x.text.split(/\s*-\s*/).map(alsZahl);
    return { ...z, von: Math.min(a, b ?? a), bis: Math.max(a, b ?? a), roh: x.text, ab: x.ab, bisStelle };
  };
  const alle = [...stellen.map((x) => wert(x, x.ab + x.text.length)), ...(letzte ? letzte.map((x, i) => wert(x, i === letzte.length - 1 ? z.bisStelle : x.ab + x.text.length)) : [z])];
  if (!alle.every((x, i) => !i || verwandt(mitte(x), mitte(alle[i - 1])))) return null;
  // Ein Tempo ohne «/km» davor kann nichts anderes sein. Eine blosse Zahl vor «250 W» schon: die braucht mehr Halt.
  if (z.groesse !== "tempo" && stellen.length < 2 && !/(?:und|\/)\s*$/.test(m[1])) return null;
  return alle;
}

/** Aus zwei Werten einen Bereich, der beide umfasst. */
const umfasst = (a: ZielAngabe, b: ZielAngabe, original: string): ZielAngabe => ({
  ...a,
  von: Math.min(a.von!, b.von!),
  bis: Math.max(a.bis!, b.bis!),
  ab: Math.min(a.ab, b.ab),
  bisStelle: Math.max(a.bisStelle, b.bisStelle),
  roh: original.slice(Math.min(a.ab, b.ab), Math.max(a.bisStelle, b.bisStelle)),
});

/** Verlaeufe zu einem Bereich, Aufzaehlungen zu Folgen. `kadenz`: Stellen, die schon eine Trittfrequenz sind. */
export function gruppiereZiele(roh: ZielAngabe[], klar: string, original: string, laufen: boolean, kadenz: { von: number; bis: number }[]): Gruppiert {
  const je: Gruppiert = laufen ? zeitJeStueck(klar, original) : { ziele: [], folgen: [], verdeckt: [] };
  const alle = [...roh, ...je.ziele].sort((a, b) => a.ab - b.ab);
  const belegt = (ab: number, bis: number) => alle.some((z) => z.ab < bis && z.bisStelle > ab) || kadenz.some((k) => k.von < bis && k.bis > ab) || je.verdeckt.some(([x, y]) => x < bis && y > ab);
  const folgen: ZielAngabe[][] = [...je.folgen];
  /** Wo die erste Ziffer steht: «bis 210 W» und «Puls von 140» beginnen mit einem Wort. */
  const zahlAb = (z: ZielAngabe) => z.ab + Math.max(0, klar.slice(z.ab, z.bisStelle).search(/\d/));

  // «von 5:30 auf 5:00/km», «zwischen 240 und 260 W», «Puls von 140 auf 160»: der zweite Wert steht ohne Einheit da.
  let ziele = alle.map((z) => {
    if (!begrenzt(z)) return z;
    const w = WERT[z.groesse];
    const [ab, links] = [zahlAb(z), klar.slice(0, zahlAb(z))];
    const vorn = new RegExp(String.raw`(?<![a-z])(?:(?:von|vom|ab)\s+${UM}(${w})\s*(?:auf|bis\s+(?:auf|zu)|bis|nach|zu)\s+${UM}|zwischen\s+${UM}(${w})\s*(?:und|bis)\s+${UM})$`).exec(links);
    const pfeil = /(\d{1,2}:[0-5]\d|\d{2,4})\s*(?:→|->|=>|⇒)\s*(?:ca\.?|etwa|rund|~)?\s*$/.exec(original.slice(0, ab));
    const x = vorn ? (vorn[1] ?? vorn[2]) : pfeil && new RegExp(`^${w}$`).test(pfeil[1]) ? pfeil[1] : null;
    if (x && verwandt(alsZahl(x), mitte(z))) {
      const von = vorn ? vorn.index + vorn[0].indexOf(x) : pfeil!.index;
      if (!belegt(von, ab)) return umfasst({ ...z, von: alsZahl(x), bis: alsZahl(x), ab: von }, z, original);
    }
    if (/(?<![a-z])(?:von|vom)\s*(?:ca\.?|etwa|rund|~)?\s*$/.test(links) || /(?<![a-z])von(?![a-z])/.test(klar.slice(z.ab, ab))) {
      const hinten = new RegExp(String.raw`^\s*(?:auf|bis\s+(?:auf|zu)|bis|nach)\s+${UM}(${w})(?!\d|[:.,]\d|\s*(?:x|%|min(?!\s*\/)|s(?![a-z])|sek|km|m(?![a-z])|h(?![a-z])))`).exec(klar.slice(z.bisStelle));
      if (hinten && verwandt(alsZahl(hinten[1]), mitte(z)) && !belegt(z.bisStelle, z.bisStelle + hinten[0].length)) {
        const y = alsZahl(hinten[1]);
        return umfasst(z, { ...z, von: y, bis: y, bisStelle: z.bisStelle + hinten[0].length }, original);
      }
    }
    return z;
  });

  // Aufzaehlungen, bei denen nur der letzte Wert eine Einheit hat.
  ziele = ziele.flatMap((z) => {
    if (!begrenzt(z) || z.kontrolle || je.ziele.includes(z)) return [z];
    const reihe = davorAufgezaehlt(z, zahlAb(z), klar, belegt);
    if (!reihe) return [z];
    folgen.push(reihe);
    return reihe;
  });

  // Zwei Werte mit eigener Einheit: ein Verlauf («von 5:30/km auf 5:00/km») oder eine Folge («150 W, 165 W, 180 W»).
  // Was in einer anderen Groesse dazwischensteht («5:30/km (Puls 140) bis 5:00/km»), trennt sie nicht.
  const aus: ZielAngabe[] = [];
  for (const z of ziele) {
    const vor = aus.findLast((x) => x.groesse === z.groesse);
    if (!vor || !begrenzt(vor) || !begrenzt(z) || vor.kontrolle || z.kontrolle || folgen.some((f) => f.includes(vor) && f.includes(z))) {
      aus.push(z);
      continue;
    }
    const zwischen = (text: string) => {
      const zeichen = text.slice(vor.bisStelle, zahlAb(z)).split("");
      for (const y of ziele) if (y.groesse !== z.groesse) for (let i = Math.max(0, y.ab - vor.bisStelle); i < y.bisStelle - vor.bisStelle && i < zeichen.length; i++) zeichen[i] = " ";
      return zeichen.join("");
    };
    const zwOriginal = zwischen(original);
    // «5:30/km → 5:00/km»: der Leser macht aus dem Pfeil einen Strichpunkt, hier trennt er nichts.
    const zw = PFEIL.test(zwOriginal) ? zwischen(klar).replace(/;/g, " ") : zwischen(klar);
    const satz = satzUm(klar, vor.ab, z.bisStelle);
    const imSatz = satz.length > 0 && !/\d/.test(zw) && !/[.;!?](?=\s)/.test(zw.replace(/(?<![a-z])ca\./g, "ca "));
    const zwischenWort = /(?<![a-z])zwischen\s*(?:ca\.?|etwa|rund|~)?\s*$/.test(klar.slice(0, zahlAb(vor))) && /^[\s()]*(?:und|bis)\s*(?:ca\.?|etwa|rund|~)?[\s(]*$/.test(zw);
    const bisWort = /(?<![a-z])(?:auf|bis|nach|hin\s+zu)(?![a-z])/.test(zw);
    const nurBis = /^[\s()]*bis\s*(?:ca\.?|etwa|rund|~)?[\s(]*$/.test(zw);
    const vonWort = /(?<![a-z])(?:von|vom|ab)(?![a-z])[^,.;\d]*$/.test(klar.slice(0, zahlAb(vor)));
    const anfang = /(?<![a-z])(?:anfangs|(?:zu|zum|am)\s+(?:beginn|anfang)|start[a-z]*|beginn[a-z]*|loslauf[a-z]*|losfahr[a-z]*)(?![a-z])/;
    const ende = /(?<![a-z])(?:(?:am|zum|gegen)\s+(?:ende|schluss)|ende|zuletzt|schluss|finish)(?![a-z])/;
    const vonAnfangBisEnde = ende.test(zw) && (anfang.test(klar.slice(Math.max(0, vor.ab - 40), vor.ab).replace(/^.*[.;,]/, "")) || anfang.test(zw));
    if (imSatz && !ERHOLUNG.test(zw) && (zwischenWort || nurBis || (bisWort && (vonWort || istVerlauf(satz))) || PFEIL.test(zwOriginal) || vonAnfangBisEnde)) {
      const kette = folgen.find((f) => f.includes(vor));
      aus[aus.indexOf(vor)] = umfasst(vor, z, original);
      if (kette) folgen.splice(folgen.indexOf(kette), 1);
      continue;
    }
    aus.push(z);
    const nebeneinander = new RegExp(String.raw`^\s*(?:,(?:\s*(?:und|dann|danach|zuletzt))?|\/|und|dann|\+)\s*(?:(?:mit|bei|auf|in|um)\s+)?${UM}$`).test(zw.replace(/[()]/g, " ").replace(/(?<![a-z])(?:puls|hf|herzfrequenz|tempo|pace|watt|leistung)\s*(?:bei|um|von)?\s*$/, ""));
    const eineImAndern = (vor.von! <= z.von! && vor.bis! >= z.bis!) || (z.von! <= vor.von! && z.bis! >= vor.bis!);
    if (!nebeneinander || eineImAndern) continue;
    const kette = folgen.find((f) => f.at(-1) === vor);
    if (kette) kette.push(z);
    else folgen.push([vor, z]);
  }

  // «280 W / 130 W»: Belastung und Erholung. Drei Werte in einer Richtung sind dagegen eine Rampe.
  const echte = folgen.filter((f) => {
    const w = f.map(mitte);
    const rampe = f.length >= 3 && (w.every((x, i) => !i || x >= w[i - 1]) || w.every((x, i) => !i || x <= w[i - 1]));
    return f.length >= 2 && (rampe || f.every((x, i) => !i || !weitAuseinander(f[i - 1], x)));
  });

  // «steigern bis 5:00/km»: das ist nur, wo es aufhoert.
  const fertig = aus.map((z) => {
    // «40 Min locker, am Ende bei 5:00/km»: auch ohne das Wort «steigern» gilt es erst dort.
    if (!z.kontrolle && !z.abbruch && !echte.some((f) => f.includes(z)) && NUR_AM_ENDE.test(klar.slice(0, zahlAb(z)))) return { ...z, kontrolle: true };
    if (!z.kontrolle && !z.abbruch && !echte.some((f) => f.includes(z)) && NUR_AM_ANFANG.test(klar.slice(0, zahlAb(z))) && DANN_ANDERS.test(klar.slice(z.bisStelle))) return { ...z, kontrolle: true };
    if (z.kontrolle || z.abbruch || (z.von != null && z.von !== z.bis) || z.bis == null || echte.some((f) => f.includes(z))) return z;
    const links = klar.slice(0, zahlAb(z));
    if (!new RegExp(String.raw`(?<![a-z])(?:bis|auf|nach|richtung|hin\s+zu[mr]?)\s+(?:(?:zu|zum|zur|auf|an)\s+)?(?:(?:die|den|das|der|dem|etwa|rund|ca\.?|knapp|~|ein|einen|puls|tempo|pace)\s*){0,3}\(?\s*$`).test(links)) return z;
    const vorher = new RegExp(`${STEIGERN}[^.;\\d]*$`).test(links);
    const nachher = new RegExp(`^[^.,;:()\\d]*${STEIGERN}`).test(klar.slice(z.bisStelle));
    return vorher || nachher ? { ...z, kontrolle: true } : z;
  });
  const stelle = (z: ZielAngabe) => fertig[aus.indexOf(z)];
  return { ziele: fertig, folgen: echte.map((f) => f.map(stelle)).filter((f) => f.every(Boolean)), verdeckt: je.verdeckt };
}
