// Eine lockere Einheit kuerzer machen, samt Titel und Beschreibung (R-128).
//
// Traegt eine Woche zu viel, weicht zuerst der Umfang. Bis zum 24.12.2026 kuerzte der Code nie
// selbst: «die Texte der Einheiten nennen ihre Dauer, eine gekuerzte Zeile widerspraeche ihnen».
// Hier geht der Text mit:
//   - Nennt er nur die ganze Dauer («ca. 50 Min locker im Grundlagenband, rund 8 km»), wird sie
//     ersetzt und eine geschaetzte Strecke im selben Verhaeltnis kleiner. Eine Obergrenze («hoechstens
//     12 km») stimmt weiter und bleibt.
//   - Nennt er Abschnitte («10 Min einlaufen, dann 3×6 Min …»), geht keine Rechnung sicher auf: die
//     Einheit wird zur gleichmaessigen lockeren, Steigerungen am Ende bleiben. Die Form ist
//     Abwechslung (Stufe 5), der Umfang Lastbegrenzung (Stufe 4).
//   - Steht in den Abschnitten etwas, das den Athleten schuetzt (Gehpausen, eine Stelle, die
//     schmerzt), bleibt die Einheit, wie sie ist: `null`.
// Rein, ohne Datenbank.

type Zeile = { title: string; detail: string; durationMin?: number | null };

/** «50 Min», «78–80 Min», «65 Minuten» — nicht «5:30 min/km». */
const ZEIT = /(?<!\d|\d[.,:])(\d{1,3})(?:\s*(?:–|-|bis)\s*(\d{1,3}))?(\s*min(?:uten?)?(?![a-zäöü]))(?!\s*\/)/gi;
/** Alles, was sonst noch eine Dauer oder eine Form sagt und sich nicht mitrechnen laesst; «6×20 s» am Ende stoert nicht. */
const ANDERE_ZEIT = /\d\s?[×x*]\s?\d+(?:\s*[–-]\s*\d+)?[\s-]*(?:min|m\b|km)|\bminute\s*\d|\d(?:[.,:]\d+)?\s*(?:h|std\.?|stunden?)(?![a-zäöü])|\d\s?['′](?!\d)|h(?:ä|ae)lfte|drittel/i;
/** Jede Minutenangabe, auch eine, die ZEIT nicht liest («7.5 Min»). */
const JEDE_ZEIT = /\d\s*min(?:uten?)?(?![a-zäöü])(?!\s*\/)/gi;
const STRECKE = /(?<![\d.,])(\d{1,2}(?:[.,]\d{1,2})?)(?:(\s*[–-]\s*)(\d{1,2}(?:[.,]\d{1,2})?))?(\s?km)(?![\/a-z])/gi;
const OBERGRENZE = /(?:h(?:ö|oe)chstens|maximal|max\.?|unter|bis|grenze(?:\s+von)?|nicht\s+(?:ü|ue)ber|l(?:ä|ae)ngster[^.;]*)\s*(?:zu|der|rund|ca\.?|~)?\s*$/i;
const SCHUTZ = /\bgeh(?:en|pause|minute|-)|\bwalk|schmerz|\bzieh(?:t|en)\b|abbrech|wade|knie|achill|schienbein|h(?:ü|ue)ft|ferse|r(?:ü|ue)cken/i;
const STEIGERUNG = /steigerung|strides?\b|antritt|\bsprint/i;

const runde = (km: number) => Math.round(km * 2) / 2;

/** Der Text mit der neuen Dauer, oder null, wenn er noch andere Zeiten nennt. */
function mitDauer(text: string, alt: number, neu: number): string | null {
  if (ANDERE_ZEIT.test(text)) return null;
  let ersetzt = 0;
  const zeit = text.replace(ZEIT, (ganz, a: string, b: string | undefined, wort: string) => {
    const [von, bis] = [Number(a), Number(b ?? a)];
    if (von > alt + 2 || bis < alt - 2 || bis - von > 10) return ganz;
    ersetzt++;
    return `${neu}${wort}`;
  });
  if (ersetzt !== (text.match(JEDE_ZEIT)?.length ?? 0)) return null;
  return zeit.replace(STRECKE, (ganz, a: string, strich: string | undefined, b: string | undefined, einheit: string, ...rest: unknown[]) => {
    const stelle = rest.find((r): r is number => typeof r === "number") ?? 0;
    if (OBERGRENZE.test(zeit.slice(0, stelle))) return ganz;
    const komma = a.includes(",") || b?.includes(",") === true;
    const km = (s: string) => String(runde((Number(s.replace(",", ".")) * neu) / alt)).replace(".", komma ? "," : ".");
    return b != null && km(a) !== km(b) ? `${km(a)}${strich}${km(b)}${einheit}` : `${km(a)}${einheit}`;
  });
}

/** Was die Einheit ist, ohne ihre Form: «Lockerer Dauerlauf: Kadenz-Bloecke» ist ein lockerer Dauerlauf. */
const kopf = (titel: string) => titel.split(/\s*(?::|\(|—|–|\s-\s|,|\smit\s)/)[0].trim() || titel;

/** Dieselbe lockere Einheit mit `neu` Minuten, oder null, wenn ihr Text das nicht sicher mitmacht. */
export function aufDauer<T extends Zeile>(z: T, neu: number): T | null {
  const alt = z.durationMin ?? 0;
  if (alt <= 0 || neu >= alt) return null;
  const title = mitDauer(z.title, alt, neu);
  const detail = mitDauer(z.detail, alt, neu);
  if (title != null && detail != null) return { ...z, title, detail, durationMin: neu };
  if (SCHUTZ.test(`${z.title} ${z.detail}`)) return null;
  return {
    ...z,
    title: kopf(z.title),
    detail: `${neu} Min locker im Grundlagenbereich, gleichmässig und im Gesprächstempo.${STEIGERUNG.test(`${z.title} ${z.detail}`) ? " Am Ende 4 bis 6 Steigerungen über 15 bis 20 Sekunden, dazwischen voll erholen." : ""}`,
    durationMin: neu,
  };
}
