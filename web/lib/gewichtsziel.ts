// In welche Richtung sein Koerpergewicht soll (R-133 d, 26.12.2026).
//
// Ein Feld dafuer gibt es nicht. Er schreibt es ins Ziel («Zielgewicht 60 kg», «5 kg zunehmen»), sagt
// es dem Coach, oder es steht seit der Einrichtung im Gedaechtnis. Gelesen wird in dieser
// Reihenfolge: was er gerade schreibt, sein Ziel, seine Eintraege, der neuste zuerst. Ein Zielgewicht
// ohne Richtung wird mit dem letzten Gewicht verglichen.
//
// «Muskelaufbau» allein ist keine Richtung: wer Muskeln aufbaut, kann schwerer werden oder nicht.
// Rein, ohne Datenbank.

import { normalisiere } from "./engines/aussagen";

export type Gewichtsrichtung = "zu" | "ab" | "halten";
export type Gewichtsziel = { richtung: Gewichtsrichtung; kg: number | null };

const KG = String.raw`(?:kg|kilos?|kilogramm)`;
/** Kein Buchstabe davor: in «15kg» steht das Wort direkt hinter der Zahl. */
const VORNE = String.raw`(?<![a-z])`;
/** «Mehr Gewicht auflegen» ist Krafttraining. */
const KRAFTRAUM = /\b(?:auflegen|aufgelegt|stange|hantel\w*|\w*hantel|kniebeuge\w*|kreuzheb\w*|bankdruecken|stemmen|heben|satz|saetze\w*|wiederholung\w*)\b/;
const HALTEN = new RegExp(
  String.raw`\b(?:gewicht|kg|kilos?) (?:halten|gehalten|stabil)\b|\b(?:nicht|nichts|kein\w*)\b(?:[^.!?;,]{0,20}\b(?:gewicht|${KG}))?[^.!?;,]{0,12}\b(?:abnehm\w*|abzunehm\w*|leichter werden|verlier\w*)\b`,
);
const AB = new RegExp(
  [
    String.raw`\b(?:abnehm(?:en|e)?|abzunehmen|gewichtsverlust|gewichtsabnahme|abspecken|leichter (?:werden|sein))\b`,
    String.raw`${VORNE}(?:gewicht|${KG}|(?:bauch|koerper)?fett) (?:zu )?(?:verlier\w*|reduzier\w*|abbau\w*|abzubau\w*|abnehm\w*|senken|runter|weg|weniger|loswerden|leichter)\b`,
    String.raw`\bweniger (?:gewicht|wiegen|${KG})\b`,
  ].join("|"),
);
const ZU = new RegExp(
  [
    String.raw`\b(?:zunehm(?:en|e)|zuzunehmen|gewichtszunahme|schwerer (?:werden|sein))\b(?! (?:die|der|das|an)\b)`,
    String.raw`${VORNE}(?:gewicht|${KG}|masse) (?:zu )?(?:zuleg\w*|zuzuleg\w*|aufbau\w*|aufzubau\w*|zunehm\w*|rauf|drauf|mehr|schwerer)\b`,
    String.raw`\bmehr (?:gewicht|wiegen|${KG})\b`,
  ].join("|"),
);
/** «Zielgewicht 60kg», «Gewicht Ziel 77 kg», «Ziel: 68 kg». */
const ZIELGEWICHT = new RegExp(String.raw`\b(?:zielgewicht|gewichtsziel|gewicht[^.!?;\d]{0,12}\bziel|ziel[^.!?;\d]{0,12}\bgewicht|wunschgewicht)\b[^.!?;\d]{0,24}(\d{2,3}(?:[.,]\d)?) ?${KG}`);
/** So viel darf das Gewicht am Ziel vorbei liegen und gilt trotzdem als erreicht. */
const GLEICH_KG = 0.7;

/** Die Richtung aus EINEM Text, oder null, wenn er nichts dazu sagt. */
export function gewichtszielImText(text: string, gewichtKg: number | null): Gewichtsziel | null {
  const t = normalisiere(text)
    .split(/[.!?;\n]+/)
    .filter((satz) => !KRAFTRAUM.test(satz))
    .join(". ");
  const m = ZIELGEWICHT.exec(t);
  const kg = m ? Number(m[1].replace(",", ".")) : null;
  if (HALTEN.test(t)) return { richtung: "halten", kg };
  const ab = AB.test(t);
  const zu = ZU.test(t);
  // Beides im selben Satz («5 kg Fett runter, danach Masse aufbauen»): das Zielgewicht entscheidet.
  if (ab !== zu) return { richtung: ab ? "ab" : "zu", kg };
  if (kg == null || gewichtKg == null) return null;
  const richtung = kg - gewichtKg > GLEICH_KG ? "zu" : gewichtKg - kg > GLEICH_KG ? "ab" : "halten";
  return { richtung, kg };
}

export function gewichtszielAus(a: {
  /** Seine Nachricht in diesem Zug, falls es eine gibt. */
  worte?: string;
  goal: string | null | undefined;
  /** Eintraege, die von ihm stammen (lib/engines/gedaechtnisStruktur.ts urheberVon), neuste zuerst. */
  eintraege?: readonly string[];
  gewichtKg: number | null;
}): Gewichtsziel | null {
  for (const text of [a.worte, a.goal, ...(a.eintraege ?? [])]) {
    const ziel = text?.trim() ? gewichtszielImText(text, a.gewichtKg) : null;
    if (ziel) return ziel;
  }
  return null;
}

/** Fuer die Gewichtszeile im Kontext und die Hinweise an das Modell. */
export const gewichtszielText = (z: Gewichtsziel): string =>
  `${z.richtung === "zu" ? "will zunehmen" : z.richtung === "ab" ? "will abnehmen" : "will das Gewicht halten"}${z.kg != null ? ` (Ziel ${String(z.kg).replace(".", ",")} kg)` : ""}`;
