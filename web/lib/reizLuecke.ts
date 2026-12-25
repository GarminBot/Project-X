// Eine Aenderung im Chat nimmt einer Woche eine harte Einheit (Validator 30).
//
// Der Mindestreiz ist Stufe 3 der Rangfolge (R-120): er geht vor Lastbegrenzung und Optimierung, aber
// nicht vor das, was ER will. Darum zwei Antworten:
//
//   Der Coach von sich aus   nichts wird geschrieben, solange die Einheit in der Woche Platz hat. Er
//                            verschiebt sie, macht sie kleiner oder fragt ihn.
//   Der Athlet will es so    es gilt. Der Coach erfaehrt, was der Woche jetzt fehlt und welcher Tag
//                            Platz haette, und bietet ihn einmal an.
//
// Ohne Platz verfaellt der Reiz in beiden Faellen (R-102) und wird nicht nachgeholt. Rein.

import type { PlanZeile } from "./planAenderung";
import type { PruefKontext } from "./planSanity";
import { MINDESTDOSIS_MIN } from "./reiz";
import { istWochenReiz, ohnePartner } from "./reizVerfall";
import { freieReizTage, stehtRichtig, verlegeReiz, type VerlegbareZeile } from "./reizVerlegen";
import { weekdayShortZurich } from "./time";
import type { WochenBilanz } from "./wochenvertrag";

export type ReizLuecke = {
  montag: string;
  /** Die harten Einheiten, die der Woche danach fehlen. */
  weg: { date: string; title: string }[];
  ist: number;
  min: number;
  /** Tage, an denen sie nach der Aenderung noch Platz haette, ohne die Tage dieser Aenderung. */
  platz: string[];
};

const tag = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const liste = (tage: readonly string[]) => tage.map(tag).join(" oder ");
const einheiten = (l: ReizLuecke) => l.weg.map((w) => `«${w.title}» (${tag(w.date)})`).join(" und ");

/** Die ausgeplanten Wochen, die durch die Aenderung unter ihre Mindestzahl an Reizen fallen. */
export function reizLuecken(a: {
  vorher: readonly WochenBilanz[];
  nachher: readonly WochenBilanz[];
  zeilenVorher: readonly PlanZeile[];
  zeilenNachher: readonly VerlegbareZeile[];
  /** Die Tage, die diese Aenderung nennt. */
  beruehrt: ReadonlySet<string>;
  heute: string;
  ctx: PruefKontext;
}): ReizLuecke[] {
  const davor = new Map(a.vorher.map((b) => [b.montag, b.qualitaet]));
  return a.nachher.flatMap((b) => {
    const [q, alt] = [b.qualitaet, davor.get(b.montag)];
    if (!q || !alt || q.ausgenommen || !q.minBeurteilbar || q.ist >= q.min || q.ist >= alt.ist) return [];
    const inDerWoche = (d: string) => d >= b.montag && d <= b.sonntag;
    const derWoche = <T extends PlanZeile>(zeilen: readonly T[]) => zeilen.filter((z) => inDerWoche(z.date));
    // Ein Rennen ist der Reiz seiner Woche, drumherum stehen Taper und Erholung. Es steht in `races`, selten als Zeile.
    if ([...(a.ctx.wochen?.renntage ?? [])].some(inDerWoche) || derWoche(a.zeilenNachher).some((z) => z.sessionTyp === "wettkampf")) return [];
    const reize = (zeilen: readonly PlanZeile[]) => derWoche(zeilen).filter((z) => z.date >= a.heute && istWochenReiz(z));
    const weg = ohnePartner(reize(a.zeilenVorher), reize(a.zeilenNachher)).map(({ date, title }) => ({ date, title }));
    if (weg.length === 0) return [];
    return [{ montag: b.montag, weg, ist: q.ist, min: q.min, platz: freieReizTage(a.zeilenNachher, b.montag, a.ctx).filter((d) => !a.beruehrt.has(d)) }];
  });
}

/**
 * Die Antwort des Werkzeugs, wenn der Coach von sich aus eine harte Einheit wegnimmt, die Platz hat.
 * null: sie hat keinen, dann darf er. `zeilen` und `ctx` sind der Stand VOR der Aenderung.
 */
export function reizSperre(luecken: readonly ReizLuecke[], zeilen: readonly VerlegbareZeile[], heute: string, ctx: PruefKontext): string | null {
  for (const l of luecken) {
    for (const w of l.weg) {
      const v = verlegeReiz(zeilen, w.date, ctx, () => true);
      // An ihrem eigenen Tag bleibt sie nur, wenn er noch kommt: heute hat er vielleicht einen Grund.
      const bleibt = w.date > heute && stehtRichtig(zeilen, w, ctx);
      if (!v && !bleibt) continue;
      return (
        `NICHT geaendert: damit fiele ${einheiten(l)} weg, und die Woche ab ${tag(l.montag)} haette ${l.ist} von mindestens ${l.min} harten Einheiten. ` +
        "Von dir aus faellt keine weg, solange sie Platz hat: " +
        [v ? `leg sie auf ${tag(v.auf)} (swap), dort haelt sie den Abstand` : null, bleibt ? "lass sie stehen" : null].filter(Boolean).join(", oder ") +
        `. Kleiner geht auch, aber nicht unter die Mindestdosis (arbeitMin: Schwelle ${MINDESTDOSIS_MIN.schwelle}, darueber ${MINDESTDOSIS_MIN.vo2max}). ` +
        "Will ER sie weglassen, ruf das Werkzeug noch einmal mit vereinbart: true auf. Ist er krank oder schmerzt etwas, trag das mit dem Werkzeug dafuer ein: der Plan folgt dann."
      );
    }
  }
  return null;
}

/** Der Hinweis im Werkzeug-Ergebnis, wenn die Aenderung gilt und der Woche danach ein Reiz fehlt. */
export function reizHinweis(luecken: readonly ReizLuecke[]): string {
  return luecken
    .map(
      (l) =>
        `HINWEIS, der Woche ab ${tag(l.montag)} fehlt jetzt eine harte Einheit: ${einheiten(l)}. ` +
        (l.platz.length > 0
          ? `Platz mit Abstand haette eine harte Einheit am ${liste(l.platz.slice(0, 2))}. Biete ihm das einmal an und trag sie nach seinem Ja ein. Will er nicht, bleibt es so.`
          : "Kein anderer Tag dieser Woche haelt den Abstand, der Reiz verfaellt. Sag ihm das in einem Satz und hol ihn nicht in der naechsten Woche nach."),
    )
    .join("\n");
}

/**
 * Welche Luecken nach dem Schreiben wirklich da sind: gerechnet wurde vorher, und eine Operation kann
 * gescheitert sein. Verglichen wird mit dem gerechneten Stand, nicht mit der Mindestzahl: war die Woche
 * schon davor darunter, fehlte sonst auch dann eine, wenn gar nichts geschrieben wurde.
 */
export const nochOffen = (luecken: readonly ReizLuecke[], bilanzen: readonly WochenBilanz[]): ReizLuecke[] =>
  luecken.filter((l) => {
    const ist = bilanzen.find((b) => b.montag === l.montag)?.qualitaet?.ist;
    return ist != null && ist <= l.ist;
  });
