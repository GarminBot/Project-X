// Was der Coach ueber den Athleten behauptet und der Code nachrechnen kann (R-146, R-153).
//
// Gemeinsam fuer alle Pruefungen dieser Art (zitatPruefung.ts, einheitAussage.ts): der Satz wird
// gefunden, das Modell schreibt einmal neu, und bleibt die Behauptung stehen, faellt der Satz weg.
// Zusammengefuehrt in lib/aussagenPruefung.ts. Rein, ohne Datenbank.

export type Falschaussage = {
  art: "zitat" | "serie" | "einheit" | "zusage" | "plan" | "geraet" | "tadel" | "ton" | "norm" | "ziel" | "gewicht" | "urheber" | "form" | "umfang";
  /** Der Satz, wie er in der Antwort steht. */
  satz: string;
  /** Fuer das Modell: was daran nicht stimmt und was stattdessen gilt. */
  hinweis: string;
  /** Fuer den Athleten, falls nach dem Streichen nichts uebrig bleibt. */
  ersatz: string;
  /** Was vom Satz stehen bleibt, wenn nur ein Teil davon nicht stimmt. */
  rest?: string;
};

export function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/** "am 20.12. Longrun", "der 2. Lauf", "ca. 16 km": der Punkt beendet keinen Satz. */
const PUNKT_IM_SATZ = [
  /\d{1,2}\.\d{1,2}\.$/,
  /(?:^|\s)(?:am|der|die|das|den|dem|des|im|vom|zum|zur|beim|dein\w*|jede[rnms]?)\s+\d{1,2}\.$/i,
  /(?:^|[\s(])(?:ca|z\.\s?b|d\.\s?h|u\.\s?a|bzw|inkl|evtl|ggf|max|vgl|nr)\.$/i,
];

/** «Am Samstag, 20. März»: der Monat wird gross geschrieben und beginnt trotzdem keinen Satz. */
const MONAT = /^(?:januar|februar|m(?:ä|ae)rz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|apr|jun|jul|aug|sept?|okt|nov|dez)(?![a-zäöü])/i;

/** Die Saetze eines Texts mit ihrer Stelle — damit sich einer davon wieder herausnehmen laesst. */
export function saetzeMitStelle(text: string): { satz: string; von: number; bis: number }[] {
  const out: { satz: string; von: number; bis: number }[] = [];
  let von = 0;
  const nimm = (bis: number): void => {
    const satz = text.slice(von, bis);
    if (satz.trim()) out.push({ satz, von, bis });
  };
  for (const m of text.matchAll(/(?<=[.!?…][»"“”)*_]*)[ \t]+(?=\S)|\n+/g)) {
    if (!m[0].includes("\n")) {
      const davor = text.slice(Math.max(von, m.index - 24), m.index);
      const danach = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
      // Klein weiter geht kein neuer Satz an.
      if (davor.endsWith(".") && (/^[a-zäöü]/.test(danach) || (/\d\.$/.test(davor) && MONAT.test(danach)) || PUNKT_IM_SATZ.some((r) => r.test(davor)))) continue;
    }
    nimm(m.index);
    von = m.index + m[0].length;
  }
  nimm(text.length);
  return out;
}

/** Ein Zitat fuer den Hinweis: eine Zeile, ohne Auszeichnung, gekuerzt. */
export const kurzZitat = (s: string): string => {
  const t = s.replace(/\s+/g, " ").replace(/\*\*/g, "").trim();
  return t.length > 160 ? `${t.slice(0, 157)}…` : t;
};

/** Der Hinweis fuer die Nachfass-Runde. */
export function aussagenHinweis(falsch: readonly Falschaussage[]): string {
  // Eine Zusage darf bleiben, sobald sie gespeichert ist; eine Aussage zum Plan, sobald sie stimmt; eine Summe,
  // sobald sie gerechnet ist; der Ton, sobald er fragt.
  const behauptet = falsch.some((f) => f.art !== "zusage" && f.art !== "plan" && f.art !== "umfang" && f.art !== "ton");
  return `${[...new Set(falsch.map((f) => f.hinweis))].join(" ")} ${behauptet ? "Schreib die Antwort neu, ohne diese Behauptung." : "Schreib die Antwort danach neu."}`;
}

const ersatzText = (falsch: readonly Falschaussage[]): string => [...new Set(falsch.map((f) => f.ersatz))].join(" ");

/**
 * Bleibt die Behauptung auch in der zweiten Fassung stehen, faellt der Satz weg. Lieber ein Satz
 * weniger als eine Angabe, die nicht stimmt.
 */
export function ohneAussagen(text: string, falsch: readonly Falschaussage[]): string {
  const weg = new Map(falsch.map((f) => [f.satz, f.rest]));
  let aus = text;
  for (const s of saetzeMitStelle(text).reverse()) {
    if (!weg.has(s.satz.trim())) continue;
    const rest = weg.get(s.satz.trim());
    const danach = rest ? 0 : (/^[ \t]+/.exec(aus.slice(s.bis))?.[0].length ?? 0);
    aus = aus.slice(0, s.von) + (rest ?? "") + aus.slice(s.bis + danach);
  }
  aus = aus.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  // Nur noch Knoepfe oder Satzzeichen uebrig? Dann fehlt die Nachricht.
  const lesbar = /[a-zäöü]{3}/i.test(aus.replace(/\[\[[\s\S]*?\]\]/g, ""));
  return lesbar ? aus : [ersatzText(falsch), aus].filter(Boolean).join("\n\n");
}

/** Fuer einen Text, den der Athlet schon gelesen hat (gestreamt): der Satz bleibt, die Korrektur folgt. */
export const richtigstellung = (falsch: readonly Falschaussage[]): string => `\n\nKorrektur: ${ersatzText(falsch)}`;
