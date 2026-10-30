// Sagt der Coach, ein Wochentag sei aus dem Wochenskelett raus (oder drin)?
//
// ── DER VORFALL (29.10.2026, Fynn) ──────────────────────────────────────────
// "Nurnoch das mittwochmätchlu" — der Coach antwortete "Umgesetzt: Di und Do
// sind aus dem Wochenskelett raus". Gespeichert war etwas anderes: der Aufruf
// von update_athlete_settings trug Mi als festen Termin, aber kein
// trainingSkeletonEntfernen, und seine Begruendung lautete "Di und Do fliegen
// aus dem Wochenskelett". Die Neuplanung zwei Minuten spaeter erzwang deshalb
// das Fussballtraining am Do 12.11. (Vercel-Log: "3 fixe Termine ergänzt
// (2026-11-04, 2026-11-11, 2026-11-12)"). Am naechsten Morgen musste Fynn
// selbst schreiben: "Nimm das fussballtraining von di und do aus dem skelett".
//
// Eine Prompt-Regel dazu gab es seit dem 26.10. ("Faellt ein fester Termin
// dauerhaft weg, nimm ihn mit trainingSkeletonEntfernen aus dem Skelett"). Sie
// hat nicht gereicht — dieselbe Lehre wie bei den Mahlzeiten
// (lib/engines/essAbsicht.ts): die Behauptung im Text ist pruefbar, also
// prueft sie der Code. Zwei Stellen lesen dieselbe Funktion:
//   - das Werkzeug (lib/settingsTool.ts) haelt die eigene Begruendung gegen
//     das Ergebnis und warnt im selben Zug;
//   - die beiden Chat-Schleifen halten die Endantwort gegen das gespeicherte
//     Skelett und fassen einmal nach (lib/engines/nachfassen.ts,
//     pruefeSkelettBehauptung).
//
// Bewusst eng: lieber eine falsche Behauptung uebersehen als eine richtige
// Antwort mit einer Extrarunde bestrafen. Erkannt werden nur Teilsaetze, die
// das Skelett ausdruecklich nennen.

import { WOCHENTAGE, type TrainingSkeleton, type Wochentag } from "@/db/schema";

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

const NAME: Record<Wochentag, string> = {
  Mo: "montag",
  Di: "dienstag",
  Mi: "mittwoch",
  Do: "donnerstag",
  Fr: "freitag",
  Sa: "samstag",
  So: "sonntag",
};

const BUCHSTABE = "A-Za-zÄÖÜäöüß";
/** Kuerzel nur gross geschrieben — "so" und "do" sind sonst Woerter. */
const KUERZEL = new RegExp(`(?<![${BUCHSTABE}])(Mo|Di|Mi|Do|Fr|Sa|So)(?![${BUCHSTABE}])`, "g");

/**
 * Die Wochentage eines Teilsatzes — ohne die, von denen er sagt, dass sie
 * BLEIBEN ("Di und Do sind raus aus dem Skelett, Mi bleibt").
 */
function tageIn(teil: string): Wochentag[] {
  const tage = new Set<Wochentag>();
  const klein = teil.toLowerCase();
  for (const tag of WOCHENTAGE) if (new RegExp(`\\b${NAME[tag]}`).test(klein)) tage.add(tag);
  // Wo der Teilsatz nach Aufzaehlungszeichen und Sternchen wirklich beginnt.
  const anfang = teil.length - teil.replace(/^[^A-Za-zÄÖÜäöüß]+/, "").length;
  for (const m of teil.matchAll(KUERZEL)) {
    const tag = m[1] as Wochentag;
    // "So bleibt der Mittwoch frei": am Anfang vor einem klein geschriebenen
    // Wort ist "So" das Adverb, nicht der Sonntag.
    if (tag === "So" && m.index === anfang && /^So\s+[a-zäöü]/.test(teil.slice(anfang))) continue;
    // "Di 03.11." ist ein Datum, nicht der Wochentag im Skelett — dafuer gibt
    // es den Ausfall, und das Skelett bleibt zu Recht stehen.
    if (/^\s*\d{1,2}\.\d{1,2}\./.test(teil.slice(m.index + m[0].length))) continue;
    tage.add(tag);
  }
  const bleibt = (tag: Wochentag) =>
    new RegExp(
      `(?:(?<![${BUCHSTABE}])${tag}(?![${BUCHSTABE}])|\\b${NAME[tag]}\\w*)\\s+(?:\\S+\\s+){0,2}(?:bleibt|bleiben|steht|stehen)\\b`,
      "i",
    ).test(teil);
  return WOCHENTAGE.filter((t) => tage.has(t) && !bleibt(t));
}

/**
 * Teilsaetze: an Satzende (nicht in "03.11."), Zeilen, Gedankenstrich,
 * Semikolon, Doppelpunkt — und vor ", und"/", aber", wo ein zweiter Satz
 * beginnt. Ein Komma allein trennt nicht: "Mo, Di und Do" ist eine Liste.
 */
function teilsaetze(text: string): string[] {
  return text
    .split(/(?<!\d)[.!?]+(?=\s|$)|\n+|\s[—–]\s|;|:\s|,\s+(?=(?:und|aber|sowie|waehrend|während)\s)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const SKELETT = "(?:wochen)?skelett\\w*";
const RAUS = [
  new RegExp(`\\baus dem ${SKELETT}`),
  new RegExp(`\\bnicht mehr (?:im|in deinem|in dem) ${SKELETT}`),
  new RegExp(`\\b${SKELETT}[^.]{0,30}\\b(?:entfernt|gestrichen|geloescht|rausgenommen)\\b`),
];
/** "Ich habe Di NICHT aus dem Skelett genommen." */
const RAUS_VERNEINT = new RegExp(`\\b(?:nicht|nie|keinen?)\\b(?! mehr)[^.]{0,20}\\baus dem ${SKELETT}`);
const DRIN = new RegExp(`\\b(?:ins|im|in dein\\w*) ${SKELETT}`);
const DRIN_VERB = /\b(?:eingetragen|aufgenommen|ergaenzt|gesetzt|drin|steht|stehen|ist|sind)\b/;

export type SkelettBehauptungen = {
  /** Tage, die laut Text aus dem Skelett raus sind. */
  raus: Wochentag[];
  /** Tage, die laut Text (jetzt) im Skelett stehen. */
  drin: Wochentag[];
};

/** Was ein Text ueber das Wochenskelett behauptet — nur ausdrueckliche Teilsaetze. */
export function skelettBehauptungen(text: string): SkelettBehauptungen {
  if (!/skelett/i.test(text)) return { raus: [], drin: [] };
  const raus = new Set<Wochentag>();
  const drin = new Set<Wochentag>();
  for (const teil of teilsaetze(text)) {
    const n = normalisiere(teil);
    if (!n.includes("skelett")) continue;
    if (RAUS.some((r) => r.test(n))) {
      if (!RAUS_VERNEINT.test(n)) for (const t of tageIn(teil)) raus.add(t);
      continue;
    }
    if (DRIN.test(n) && DRIN_VERB.test(n) && !/\bnicht\b/.test(n)) {
      for (const t of tageIn(teil)) drin.add(t);
    }
  }
  return { raus: WOCHENTAGE.filter((t) => raus.has(t)), drin: WOCHENTAGE.filter((t) => drin.has(t) && !raus.has(t)) };
}

export type SkelettWiderspruch = {
  /** Laut Text raus, im Skelett aber noch da — mit dem, was dort steht. */
  nochDrin: { tag: Wochentag; was: string }[];
  /** Laut Text drin, im Skelett aber nicht da. */
  fehlt: Wochentag[];
};

/** Widerspricht der Text dem gespeicherten Skelett? null = nein (oder er sagt nichts darueber). */
export function skelettWiderspruch(text: string, skelett: TrainingSkeleton | null | undefined): SkelettWiderspruch | null {
  const b = skelettBehauptungen(text);
  if (b.raus.length === 0 && b.drin.length === 0) return null;
  const eintraege = skelett?.eintraege ?? [];
  const nochDrin = b.raus.flatMap((tag) =>
    eintraege
      .filter((e) => e.tag === tag)
      .map((e) => ({ tag, was: `${e.tag}${e.slot ? ` ${e.slot}` : ""} ${e.rolle}${e.hinweis ? ` (${e.hinweis})` : ""}` })),
  );
  const fehlt = b.drin.filter((tag) => !eintraege.some((e) => e.tag === tag));
  if (nochDrin.length === 0 && fehlt.length === 0) return null;
  return { nochDrin, fehlt };
}

/**
 * Was am Widerspruch zu tun ist — ohne Anrede, damit Werkzeug ("deine
 * Begruendung") und Chat ("deine Antwort") denselben Satz benutzen.
 */
export function skelettWiderspruchText(w: SkelettWiderspruch, wer: string): string {
  const teile: string[] = [];
  if (w.nochDrin.length > 0) {
    const tage = [...new Set(w.nochDrin.map((x) => x.tag))];
    teile.push(
      `${wer} sagt, ${tage.join(" und ")} ${tage.length === 1 ? "sei" : "seien"} aus dem Wochenskelett raus — gespeichert ist dort aber weiterhin: ` +
        `${w.nochDrin.map((x) => x.was).join(", ")}. Das Skelett aendert sich nur ueber update_athlete_settings: sollen sie weg, ` +
        `ruf es mit trainingSkeletonEntfernen: [${tage.map((t) => `"${t}"`).join(", ")}] auf.`,
    );
  }
  if (w.fehlt.length > 0) {
    teile.push(
      `${wer} sagt, ${w.fehlt.join(" und ")} ${w.fehlt.length === 1 ? "stehe" : "stuenden"} im Wochenskelett — gespeichert ist dort aber nichts ` +
        `fuer ${w.fehlt.join(" und ")}. Soll es hinein, ruf update_athlete_settings mit trainingSkeleton auf.`,
    );
  }
  return teile.join(" ");
}

/**
 * Der Teil des Nachsatzes fuer die Chat-Schleifen. Was gilt, wenn nichts zu
 * tun ist, haengt lib/engines/nachfassen.ts an (NACHFASS_SCHLUSS).
 */
export function skelettNachfassHinweis(w: SkelettWiderspruch): string {
  return `[System] ${skelettWiderspruchText(w, "Deine Antwort")}`;
}
