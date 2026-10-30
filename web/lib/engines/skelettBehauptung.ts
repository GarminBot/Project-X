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

/** Die Wochentage eines Teilsatzes. */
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
  return WOCHENTAGE.filter((t) => tage.has(t));
}

/**
 * Teilsaetze: nach dem Satzende (nicht in "03.11."; das Zeichen bleibt am Satz,
 * damit eine Frage eine Frage bleibt), an Zeilen, Gedankenstrich, Semikolon,
 * Doppelpunkt — und vor ", und"/", aber", wo ein zweiter Satz beginnt. Ein
 * Komma allein trennt nicht: "Mo, Di und Do" ist eine Liste.
 */
function teilsaetze(text: string): string[] {
  return text
    .split(/(?<=(?<!\d)[.!?])(?=\s)|\n+|\s[—–]\s|;|:\s|,\s+(?=(?:und|aber|sowie|waehrend|während)\s)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const SKELETT = "(?:wochen)?skelett\\w*";
/**
 * Eine ENTFERNUNG, nicht nur "aus dem Skelett": "stammt aus dem Wochenskelett"
 * oder "aus dem Skelett übernommen" sagt nichts ueber einen Wegfall.
 */
const RAUS = [
  new RegExp(`\\baus dem ${SKELETT}\\s+(?:raus|entfernt|gestrichen|geloescht|genommen|rausgenommen)\\b`),
  new RegExp(`\\b(?:raus|entfernt|gestrichen|geloescht|genommen|fliegen|fliegt|fallen|faellt)\\b[^.]{0,20}\\baus dem ${SKELETT}`),
  new RegExp(`\\bnicht mehr (?:im|in deinem|in dem) ${SKELETT}`),
  new RegExp(`\\b${SKELETT}[^.]{0,30}\\b(?:entfernt|gestrichen|geloescht|rausgenommen)\\b`),
];
/** "Ich habe Di NICHT aus dem Skelett genommen." */
const RAUS_VERNEINT = new RegExp(`\\b(?:nicht|nie|keinen?)\\b(?! mehr)[^.]{0,20}\\baus dem ${SKELETT}`);
/**
 * Frage, Angebot, Bedingung: "Soll ich Di und Do aus dem Skelett nehmen?",
 * "Wenn du willst, nehme ich …", "Sobald die Saison vorbei ist, …". Das ist
 * keine Behauptung — und ein Nachfassen darauf draengte das Modell, ohne sein
 * Ja zu entfernen (Pruefer-Befund 30.10.2026).
 */
const KEINE_AUSSAGE = /\?|\b(?:soll|sollen|sollte|willst|moechtest|magst|wenn|falls|sobald|koennte|koennten|wuerde|wuerden|kann ich|koennen wir|lass uns|vorschlag|alternativ)\b/;
/**
 * Ein Teilsatz, der zugleich etwas als BLEIBEND oder NEU nennt ("Di und Do
 * entfernt, Mi als fixer Termin eingetragen", "nur noch Mi", "übrig bleibt das
 * Matchli am Mittwoch"), laesst nicht sicher sagen, welcher Tag raus ist. Er
 * zaehlt nicht: lieber eine falsche Behauptung uebersehen als dem Modell
 * nahelegen, den Mittwoch zu entfernen, den es gerade richtig eingetragen hat.
 */
const AUCH_BLEIBEND = /\b(?:drin|rein|eingetragen|aufgenommen|ergaenzt|uebrig|nur noch|bleibt|bleiben|neu|fix\w*|fest\w*)\b/;

/**
 * Welche Tage ein Text als aus dem Wochenskelett ENTFERNT ausgibt — nur
 * ausdrueckliche, eindeutige Teilsaetze.
 *
 * Bewusst nur die Entfernung: das ist die Behauptung vom 29.10. Eine Pruefung
 * "steht im Skelett" schlug in der Messung an 28 echten Antworten mit
 * "Skelett" bei Saetzen ueber Arbeitszeiten und Profile an (30.10.2026) —
 * und ein Fehlalarm dort draengte das Modell, einen Tag ungefragt hinzuzufuegen.
 */
export function skelettEntferntLaut(text: string): Wochentag[] {
  if (!/skelett/i.test(text)) return [];
  const raus = new Set<Wochentag>();
  for (const teil of teilsaetze(text)) {
    const n = normalisiere(teil);
    if (!n.includes("skelett")) continue;
    if (!RAUS.some((r) => r.test(n))) continue;
    if (RAUS_VERNEINT.test(n) || KEINE_AUSSAGE.test(n) || AUCH_BLEIBEND.test(n)) continue;
    for (const t of tageIn(teil)) raus.add(t);
  }
  return WOCHENTAGE.filter((t) => raus.has(t));
}

export type SkelettWiderspruch = {
  /** Laut Text raus, im Skelett aber noch da — mit dem, was dort steht. */
  nochDrin: { tag: Wochentag; was: string }[];
};

/** Widerspricht der Text dem gespeicherten Skelett? null = nein (oder er sagt nichts darueber). */
export function skelettWiderspruch(text: string, skelett: TrainingSkeleton | null | undefined): SkelettWiderspruch | null {
  const raus = skelettEntferntLaut(text);
  if (raus.length === 0) return null;
  const eintraege = skelett?.eintraege ?? [];
  const nochDrin = raus.flatMap((tag) =>
    eintraege
      .filter((e) => e.tag === tag)
      .map((e) => ({ tag, was: `${e.tag}${e.slot ? ` ${e.slot}` : ""} ${e.rolle}${e.hinweis ? ` (${e.hinweis})` : ""}` })),
  );
  return nochDrin.length > 0 ? { nochDrin } : null;
}

/**
 * Was am Widerspruch zu tun ist — ohne Anrede, damit Werkzeug ("deine
 * Begruendung") und Chat ("deine Antwort") denselben Satz benutzen.
 */
export function skelettWiderspruchText(w: SkelettWiderspruch, wer: string): string {
  const tage = [...new Set(w.nochDrin.map((x) => x.tag))];
  return (
    `${wer} sagt, ${tage.join(" und ")} ${tage.length === 1 ? "sei" : "seien"} aus dem Wochenskelett raus — gespeichert ist dort aber weiterhin: ` +
    `${w.nochDrin.map((x) => x.was).join(", ")}. Das Skelett aendert sich nur ueber update_athlete_settings: sollen sie weg, ` +
    `ruf es mit trainingSkeletonEntfernen: [${tage.map((t) => `"${t}"`).join(", ")}] auf.`
  );
}

/**
 * Der Teil des Nachsatzes fuer die Chat-Schleifen. Was gilt, wenn nichts zu
 * tun ist, haengt lib/engines/nachfassen.ts an (NACHFASS_SCHLUSS).
 */
export function skelettNachfassHinweis(w: SkelettWiderspruch): string {
  return `[System] ${skelettWiderspruchText(w, "Deine Antwort")}`;
}
