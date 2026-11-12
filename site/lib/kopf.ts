/**
 * Trennt den Kopf einer Inhaltsdatei vom Fliesstext.
 *
 * Dieselbe Form wie in der App (web/lib/landingDoc.ts, trenneKopf): ein Kopf
 * zaehlt nur, wenn die Datei mit einer Strichzeile BEGINNT, Felder sind
 * `name: wert`, Zeilen mit # sind Kommentare, Anfuehrungszeichen um den Wert
 * sind erlaubt und werden entfernt. Damit lesen Website und App die drei
 * Rechtstexte in web/content identisch — eine Datei, zwei Leser, keine
 * zweite Wahrheit.
 *
 * Anders als in der App sind die Feldnamen hier nicht festgelegt: die
 * Website hat viele kleine Abschnittsdateien (Hero, Fakten, Kontakt), jede
 * mit eigenen Feldern. Ein unbekanntes Feld ist deshalb kein Tippfehler,
 * sondern der Normalfall; die Seite, die es liest, entscheidet, was sie
 * braucht.
 *
 * Reine Funktion, ohne Dateizugriff — pruefbar mit node:test.
 */
export type Kopf = Record<string, string>;

export function trenneKopf(roh: string): { kopf: Kopf; text: string } {
  const normiert = roh.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const treffer = /^---\n([\s\S]*?)\n---\n?/.exec(normiert);
  if (!treffer) return { kopf: {}, text: normiert.trim() };

  const kopf: Kopf = {};
  for (const zeile of treffer[1].split("\n")) {
    const feld = /^\s*([a-z0-9_]+)\s*:\s*(.*)$/i.exec(zeile);
    if (!feld) continue;
    kopf[feld[1].trim().toLowerCase()] = feld[2].trim().replace(/^["'](.*)["']$/, "$1");
  }
  return { kopf, text: normiert.slice(treffer[0].length).trim() };
}

/**
 * Ein Datumsfeld des Kopfs: der Wert, wenn er die Form JJJJ-MM-TT hat, sonst
 * null. EINE Pruefung fuer `datum` und `geaendert` der Wissensartikel
 * (lib/wissen.ts). Bis zum 12.11.2026 stand sie dort zweimal, und der zweiten
 * fehlten die Backslashes (`/^d{4}-d{2}-d{2}$/`): sie suchte den Text
 * "dddd-dd-dd", `geaendert` war immer null, und kein Test merkte es, weil
 * noch kein Artikel das Feld trug.
 */
export function datumFeld(wert: string | undefined | null): string | null {
  return typeof wert === "string" && /^\d{4}-\d{2}-\d{2}$/.test(wert) ? wert : null;
}

/**
 * Zerlegt einen Fliesstext an seinen Zwischenueberschriften (## …) in
 * Abschnitte — fuer Listen gleichartiger Dinge (Funktionen, Fragen, Geraete),
 * die als Markdown geschrieben und als Karten oder Aufklapper gesetzt werden.
 * Text vor der ersten Ueberschrift landet in `einleitung`.
 */
export function abschnitte(text: string): { einleitung: string; teile: { titel: string; text: string }[] } {
  const zeilen = text.replace(/\r\n?/g, "\n").split("\n");
  const teile: { titel: string; text: string }[] = [];
  const einleitung: string[] = [];
  let aktuell: { titel: string; zeilen: string[] } | null = null;
  for (const z of zeilen) {
    const m = /^##\s+(.*)$/.exec(z);
    if (m) {
      if (aktuell) teile.push({ titel: aktuell.titel, text: aktuell.zeilen.join("\n").trim() });
      aktuell = { titel: m[1].trim(), zeilen: [] };
      continue;
    }
    if (aktuell) aktuell.zeilen.push(z);
    else einleitung.push(z);
  }
  if (aktuell) teile.push({ titel: aktuell.titel, text: aktuell.zeilen.join("\n").trim() });
  return { einleitung: einleitung.join("\n").trim(), teile };
}
