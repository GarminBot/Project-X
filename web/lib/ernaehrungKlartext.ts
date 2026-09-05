/**
 * Die Schlagzeile der Ernaehrungsseite — als reine Funktion, damit sie ohne
 * Datenbank pruefbar ist (dasselbe Muster wie lib/planKlartext.ts und
 * lib/verbindungenKlartext.ts).
 *
 * Sie sagt in EINEM Satz, wo der Athlet heute steht: wie viel erfasst ist,
 * und gemessen am Bedarf, was daraus folgt — was fehlt, und zwar vor allem
 * WELCHER Naehrstoff. Ohne Bedarf gibt es nur die Summe, und der Satz sagt,
 * dass ein Ziel fehlt, statt so zu tun, als sei die Summe ein Urteil.
 */

export type Makros = { calories: number; carbs: number; protein: number; fat: number };

export type ErnaehrungLage = {
  heute: Makros & { entries: number };
  /** Der Bedarf fuer HEUTE (Tageswert), falls berechnet. */
  bedarf: Makros | null;
};

export type Schlagzeile = { kopf: string; rest: string };

/** 2600 -> "2'600", wie die Zahlen auf dem Dashboard. */
export function tausender(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

const MAKRO_NAME: Record<Exclude<keyof Makros, "calories">, string> = {
  carbs: "Kohlenhydrate",
  protein: "Protein",
  fat: "Fett",
};

/**
 * Welcher Makronaehrstoff am weitesten hinter seinem Ziel liegt — relativ,
 * nicht absolut: 60 g fehlendes Protein wiegen mehr als 60 g fehlende
 * Kohlenhydrate, weil das Proteinziel kleiner ist.
 */
export function groessterRest(heute: Makros, bedarf: Makros): keyof typeof MAKRO_NAME | null {
  let bester: keyof typeof MAKRO_NAME | null = null;
  let anteil = 0;
  for (const k of ["carbs", "protein", "fat"] as const) {
    if (bedarf[k] <= 0) continue;
    const rest = (bedarf[k] - heute[k]) / bedarf[k];
    if (rest > anteil) {
      anteil = rest;
      bester = k;
    }
  }
  // Unter einem Fuenftel Rest ist nichts "vor allem" — dann fehlt einfach
  // ein bisschen von allem.
  return anteil >= 0.2 ? bester : null;
}

export function ernaehrungSchlagzeile(l: ErnaehrungLage): Schlagzeile {
  const kcal = tausender(l.heute.calories);
  if (l.heute.entries === 0) {
    return l.bedarf
      ? { kopf: "Noch nichts erfasst", rest: `— heute brauchst du etwa ${tausender(l.bedarf.calories)} kcal.` }
      : { kopf: "Noch nichts erfasst", rest: "— fotografiere dein Essen oder sag es dem Coach, dann rechnet er mit." };
  }
  if (!l.bedarf || l.bedarf.calories <= 0) {
    return { kopf: `${kcal} kcal`, rest: "heute erfasst — ein Tagesziel fehlt noch, dein Coach kann eines ableiten." };
  }
  const anteil = l.heute.calories / l.bedarf.calories;
  if (anteil >= 1.15) {
    return { kopf: `${kcal} kcal`, rest: `heute — ${tausender(l.heute.calories - l.bedarf.calories)} kcal über deinem Bedarf.` };
  }
  if (anteil >= 0.95) {
    return { kopf: `${kcal} kcal`, rest: "heute — dein Bedarf ist gedeckt." };
  }
  const rest = l.bedarf.calories - l.heute.calories;
  const makro = groessterRest(l.heute, l.bedarf);
  return {
    kopf: `${kcal} kcal`,
    rest: makro
      ? `heute — ${tausender(rest)} kcal fehlen noch, vor allem ${MAKRO_NAME[makro]}.`
      : `heute — ${tausender(rest)} kcal fehlen noch bis zu deinem Bedarf.`,
  };
}
