/**
 * „Was du nachprüfen kannst“ auf /ueber (content/belege.md): je Aussage
 * Titel, Satz und der Beleg — ein Link auf die Stelle, an der sie steht.
 *
 * Nur eigene Seiten als Beleg (Pfad mit „/“, auch mit #Anker): ein Beleg,
 * der die Website verlässt, kann sich ändern, ohne dass wir es merken.
 * Fehlt der Beleg oder zeigt er nach draussen, bricht der Bau laut ab.
 *
 * Ohne Laufzeit-Importe (wie lib/usp.ts), damit tests/belege.test.mjs die
 * Regel direkt ausfuehrt — die Funktion bekommt die zerlegten Abschnitte.
 */
export type Beleg = { titel: string; text: string; ziel: string; linkText: string };

/** `teile`: abschnitte(text).teile aus lib/kopf.ts. */
export function belegeAus(teile: { titel: string; text: string }[]): Beleg[] {
  return teile.map((t) => {
    const [erste, ...rest] = t.text.split("\n");
    const m = /^link:\s*(\S+)\s*\|\s*(.+)$/.exec(erste?.trim() ?? "");
    if (!m) throw new Error(`content/belege.md, „${t.titel}“: erste Zeile muss „link: /pfad | Linktext“ sein`);
    const [, ziel, linkText] = m;
    if (!/^\/(?![/\\])/.test(ziel!)) throw new Error(`content/belege.md, „${t.titel}“: Beleg „${ziel}“ ist keine eigene Seite`);
    const text = rest.join("\n").trim();
    if (!text) throw new Error(`content/belege.md, „${t.titel}“: kein Satz`);
    return { titel: t.titel, text, ziel: ziel!, linkText: linkText!.trim() };
  });
}
