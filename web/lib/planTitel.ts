// Dieselbe Einheit am Titel erkennen, und die Tageszeit im Titel, wenn die Einheit den Tagesabschnitt wechselt.
//
// ── DER ANLASS (26.12.2026) ─────────────────────────────────────────────────
// Eine feste Regel («Rolle erst ab 17 Uhr») tauscht zwei Einheiten eines Tages. «Kraft — Maximalkraft
// abends» stand danach am Vormittag, und die Nachricht haette gelautet: «Kraft — Maximalkraft abends»
// neu am Morgen. Wann eine Einheit liegt, sagt der Tagesabschnitt; ein Titel darf ihm nicht widersprechen.
//
// Rein, ohne Datenbank.

import { falte } from "./falte";

const ABENDS = "(?:abends|nachmittags|am\\s+(?:abend|nachmittag))";
const MORGENS = "(?:morgens|vormittags|am\\s+(?:morgen|vormittag))";
const imTitel = (wort: string) => `\\s*\\(${wort}\\)|\\s*[,—–-]?\\s+${wort}(?![a-zäöüß])`;

/** Je Tageshaelfte, was im Titel dort nicht stimmt. Dasselbe Muster gilt in Postgres (lib/repo.ts) und hier. */
export const FALSCHE_TAGESZEIT: Readonly<Record<string, string | undefined>> = { am: imTitel(ABENDS), pm: imTitel(MORGENS) };
const JEDE_TAGESZEIT = new RegExp(imTitel(`(?:${ABENDS}|${MORGENS})`), "gi");

// Die Markierung des Planers sagt, was nicht gestrichen wird, nicht, was zu tun ist. Faellt sie beim
// Neuaufbau weg, stand sonst in der Nachricht: «Schwelle» statt «Schwelle (Ankereinheit)».
const MARKIERUNG = /\s*\(ankereinheit\)|\s+[—–-]\s+ankereinheit\s*$|^\s*ankereinheit\s*[:—–-]\s*/gi;

const kern = (titel: string) => falte(titel.replace(MARKIERUNG, "").replace(JEDE_TAGESZEIT, ""));

/** «Huefte» und «Hüfte» sind dieselbe Einheit (lib/umlaute.ts), «Kraft abends» und «Kraft (Ankereinheit)» sind beide «Kraft». */
export const gleicherTitel = (a: { title: string }, b: { title: string }): boolean => kern(a.title) === kern(b.title);
