// Was die Website an einem Wissensartikel nicht nimmt — geprueft beim
// Vorschlag (Katalog „website.artikel“, lib/marketing/aktionen.ts) und noch
// einmal, bevor plattformen/github.ts die Datei nach main schreibt.
//
// Seit dem 13.10.2026 fuellt die Website auch die Artikel mit ihren
// Platzhaltern (site/lib/wissen.ts → fuelle aus site/lib/zahlen.ts). fuelle
// bricht bei einem unbekannten {{name}} den GANZEN Build ab: `alleArtikel()`
// laeuft in der Fusszeile jeder Seite und in der Sitemap. Ein Tippfehler des
// Modells ({{probezeit}}) haette sniixx.com eingefroren, bis jemand die Datei
// auf main von Hand repariert — kein Deploy mehr, auch kein anderer.
//
// Und eine getippte Probezeit („14 Tage kostenlos“) oder ein getippter Preis
// („29 CHF“) laesst Marke & Recht zu Recht durch (die Zahl stimmt ja heute),
// macht aber site/tests/zusagen.test.mjs rot: auf der Website stehen Preise
// und Probezeit nur als Platzhalter, damit sie mit dem Code mitgehen.
//
// Rein: keine Datenbank, kein Netz — der Katalog laedt das im Browser.

/**
 * Die Platzhalter, die ein Artikel benutzen darf. Jeder steht auch in
 * site/lib/zahlen.ts (PLATZHALTER) — tests/marketingWissenBilder.test.mjs
 * prueft das gegen die echte Liste der Website. Bewusst nur die Probezeit:
 * ein Artikel nennt keinen Preis (marketing-arbeiter/rollen/seo.md).
 */
export const ARTIKEL_PLATZHALTER = ["probezeit_tage"] as const;

/** Der Satz, den das Modell schreiben soll — in Werkzeug, Auftrag und Anleitung derselbe. */
export const PROBEZEIT_SATZ = "{{probezeit_tage}} Tage kostenlos";

// Was die Probezeit meint: ein Satz mit einem dieser Woerter und einer Zahl
// vor „Tage“/„tägig“ nennt sie als Zahl. „Probezeit“, „Probetage“ … als
// Wortanfang, damit auch „Probezeitende“ zaehlt.
const PROBEZEIT_WORT = /kostenlos|gratis|unverbindlich|probezeit|probetag|probephase|testphase|testzeitraum|ausprobier/i;
const TAGESZAHL = /\d+\s*(?:-\s*)?(?:tag|tägig)/i;

/** Eine Stelle fuer die Fehlermeldung — kurz, auf einer Zeile, um `bei` herum. */
const stelle = (s: string, bei = 0) => {
  const von = Math.max(0, bei - 40);
  const t = s.slice(von, von + 90).replace(/\s+/g, " ").trim();
  return `${von > 0 ? "…" : ""}${t}${von + 90 < s.length ? "…" : ""}`;
};

/**
 * Die Probleme eines Artikeltexts (Titel, Beschreibung oder Markdown) als
 * Saetze fuer das Modell — leer, wenn die Website ihn nimmt.
 */
export function artikelTextFehler(text: string): string[] {
  const fehler: string[] = [];
  const erlaubt = new Set<string>(ARTIKEL_PLATZHALTER);

  // 1. Platzhalter: nur die bekannten, genau so geschrieben. Was fuelle()
  //    nicht kennt, bricht den Build; was sie nicht als Platzhalter erkennt
  //    ({{ probezeit_tage }} mit Leerzeichen), bleibt sichtbar stehen.
  for (const m of text.matchAll(/\{\{([^{}]*)\}\}/g)) {
    if (!erlaubt.has(m[1])) {
      fehler.push(`„${stelle(m[0])}“ ist kein Platzhalter der Website — erlaubt ist nur ${[...erlaubt].map((n) => `{{${n}}}`).join(", ")}, genau so geschrieben.`);
    }
  }
  if (/\{\{|\}\}/.test(text.replace(/\{\{[^{}]*\}\}/g, ""))) {
    fehler.push("Einzelne „{{“ oder „}}“ im Text — geschweifte Klammern nur im Platzhalter {{probezeit_tage}}.");
  }

  // 2. Preise nie im Artikel, auch nicht der richtige.
  const preis = /\d+(?:[.,]\d+)?\s*(?:CHF|Fr\.|Franken)|\b(?:CHF|Fr\.)\s*\d/i.exec(text);
  if (preis) fehler.push(`Kein Preis im Artikel („${preis[0].trim()}“) — die Preise stehen auf sniixx.com/preise.`);

  // 3. Die Probezeit nur als Platzhalter.
  for (const satz of text.split(/(?<=[.!?])\s+|\n+/)) {
    const tage = TAGESZAHL.exec(satz);
    if (tage && PROBEZEIT_WORT.test(satz)) {
      fehler.push(`Die Probezeit nie als Zahl („${stelle(satz, tage.index)}“) — schreibe „${PROBEZEIT_SATZ}“, die Website setzt die Zahl aus dem Code ein.`);
      break;
    }
  }
  const bonus = /\d+\s*(?:zusätzliche|extra)?\s*Probetage/i.exec(text);
  if (bonus && !fehler.some((f) => f.startsWith("Die Probezeit"))) {
    fehler.push(`Keine Probetage als Zahl („${bonus[0].trim()}“) — ein Artikel nennt nur die Probezeit, und die als „${PROBEZEIT_SATZ}“.`);
  }
  return fehler;
}
