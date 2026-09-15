/**
 * Die FAQ liegt als eine Datei je Gruppe unter content/faq/, jede Frage als
 * Zwischenueberschrift (## Frage), die Antwort darunter. Eine Frage, die auch
 * auf der Startseite stehen soll, traegt am Ende der Ueberschrift die Marke
 * [start] — so lebt die Auswahl bei der Frage statt in einer zweiten Liste,
 * die auseinanderlaufen koennte.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { inhalt, SITE_CONTENT } from "./inhalte";
import { abschnitte } from "./kopf";

export type Frage = { frage: string; antwort: string; start: boolean };
export type Gruppe = { titel: string; datei: string; fragen: Frage[] };

/** Reihenfolge der Gruppen — wie in AUFTRAG-MARKETING-SEITE.md, Abschnitt 3. */
const REIHENFOLGE = ["geraete", "coach", "daten", "abo", "gesundheit"];

export function faqGruppen(): Gruppe[] {
  const dateien = readdirSync(path.join(SITE_CONTENT, "faq")).filter((n) => n.endsWith(".md"));
  const rang = (n: string) => {
    const i = REIHENFOLGE.indexOf(n.replace(/\.md$/, ""));
    return i === -1 ? REIHENFOLGE.length : i;
  };
  dateien.sort((a, b) => rang(a) - rang(b) || a.localeCompare(b));
  return dateien.map((datei) => {
    const { kopf, text } = inhalt(`faq/${datei}`);
    const fragen = abschnitte(text).teile.map((t) => {
      const start = /\[start\]\s*$/.test(t.titel);
      return { frage: t.titel.replace(/\s*\[start\]\s*$/, ""), antwort: t.text, start };
    });
    return { titel: kopf.titel || datei, datei, fragen };
  });
}

/** Die Fragen fuer die Startseite, in der Reihenfolge der Gruppen. */
export function startFragen(): Frage[] {
  return faqGruppen().flatMap((g) => g.fragen.filter((f) => f.start));
}
