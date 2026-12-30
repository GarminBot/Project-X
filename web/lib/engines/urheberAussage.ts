// «Das hast du selbst festgelegt» nur, wenn es von ihm stammt (R-133 b, 26.12.2026).
//
// Der Coach berief sich auf den Athleten fuer Grenzen, die er selbst vorgeschlagen hatte («die
// Fundamentphase hast du selbst an Markern festgemacht»). Beim Speichern schreibt der Code den
// Urheber seit dem 25.12.2026 dazu (lib/memoryTool.ts). Hier geht es um die Antwort: beruft sie sich
// auf ihn, muss etwas von ihm denselben Gegenstand nennen, mit derselben Zahl, falls eine dasteht.
//
// «Auf deinen Wunsch» und «wie du es wolltest» zaehlen nicht: das ist fast immer die Antwort auf
// seine letzte Nachricht. Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";
import { gemeinsameThemen, themen } from "./themen";

const TAT = String.raw`(?:festgelegt|festgesetzt|festgemacht|gesetzt|entschieden|bestimmt|vorgegeben|definiert|beschlossen|so gewollt|so gewaehlt|zur regel gemacht)`;
const BERUFT_SICH = new RegExp(
  [
    String.raw`\b(?:hast|hattest) du\b[^.!?]{0,80}\bselb(?:st|er)\b[^.!?]{0,60}\b${TAT}\b`,
    String.raw`\bdu (?:hast|hattest)\b[^.!?]{0,80}\bselb(?:st|er)\b[^.!?]{0,60}\b${TAT}\b`,
    String.raw`\bvon dir selb(?:st|er)\b[^.!?]{0,30}\b${TAT}\b`,
    String.raw`\bdeine eigene\w* (?:regel|vorgabe|festlegung|grenze|entscheidung|bedingung)\b`,
  ].join("|"),
);

export type UrheberStand = {
  /** Seine Nachrichten der letzten Wochen und die Eintraege, die von ihm stammen. */
  vonIhm: readonly string[];
};

const WORTZAHL: Record<string, string> = { ein: "1", eine: "1", einen: "1", einmal: "1", zwei: "2", zweimal: "2", drei: "3", dreimal: "3", vier: "4", viermal: "4", fuenf: "5", sechs: "6", sieben: "7", acht: "8", neun: "9", zehn: "10" };
/** Die Zahlen im Text, auch als Wort. «Eine» zaehlt nur beim Beleg: im Satz des Coachs ist es ein Artikel. */
const zahlen = (s: string, artikel = false): string[] => {
  const t = normalisiere(s);
  const worte = t.split(/[^a-z]+/).filter((w) => WORTZAHL[w] && (artikel || WORTZAHL[w] !== "1"));
  return [...(t.match(/(?<![a-z\d])\d+(?:[:.,]\d+)?/g) ?? []), ...worte.map((w) => WORTZAHL[w])];
};

/** Steht in einem Text von ihm derselbe Gegenstand? */
function belegt(aussage: string, vonIhm: readonly string[]): boolean {
  const n = themen(aussage).size;
  if (n === 0) return true;
  const soll = zahlen(aussage);
  // Mit derselben Zahl genuegt ein gemeinsames Wort («zwei Laeufe pro Woche»), ohne braucht es zwei.
  return vonIhm.some((t) => {
    const gemeinsam = gemeinsameThemen(aussage, t);
    return soll.length > 0 ? gemeinsam >= 1 && zahlen(t, true).some((z) => soll.includes(z)) : gemeinsam >= Math.min(2, n);
  });
}

export async function pruefeUrheberAussagen(text: string, athletenText: string, ladeStand: () => Promise<UrheberStand>): Promise<Falschaussage[] | null> {
  const saetze = saetzeMitStelle(text).map((s) => s.satz);
  const treffer = saetze.flatMap((satz, i) => {
    const t = normalisiere(satz.replace(/[*_]+/g, ""));
    if (!BERUFT_SICH.test(t) || /\?\W*$/.test(t)) return [];
    // «Das hast du selbst so festgelegt.»: worum es geht, steht im Satz davor.
    const kern = t.replace(new RegExp(String.raw`\b(?:${TAT}|selb(?:st|er)|eigene\w*)\b`, "g"), " ");
    return [{ satz, aussage: themen(kern).size >= 2 ? kern : `${saetze[i - 1] ?? ""} ${kern}` }];
  });
  if (treffer.length === 0) return null;
  const { vonIhm } = await ladeStand();
  const falsch = treffer.filter((x) => !belegt(x.aussage, [athletenText, ...vonIhm]));
  return falsch.length === 0
    ? null
    : falsch.map(({ satz }) => ({
        art: "urheber" as const,
        satz: satz.trim(),
        hinweis: `${kurzZitat(satz)}: In seinen Nachrichten und Einträgen steht das nicht. Beruf dich nicht auf ihn. Sag, woher es kommt (dein Vorschlag, der Plan, eine Regel), oder lass es weg.`,
        ersatz: "Eine Vorgabe von dir dazu finde ich nicht.",
      }));
}
