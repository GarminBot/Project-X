/**
 * Die Menschen hinter Sniixx aus content/team.md: je Person ein Abschnitt
 * (## Vorname Nachname), darunter Felder und der Text.
 *
 * Felder (bis zur ersten Leerzeile):
 * - rolle      Pflicht, z. B. „Gründer“.
 * - foto       der Name unter public/team/ (lib/teamFotos.ts). Ob die Dateien
 *              da sind, entscheidet der Bau — fehlen sie, zeigt die Seite die
 *              Initialen. So wird ein vergessenes Foto nie zu einem kaputten Bild.
 * - rechtlich  die Rolle laut Impressum, nur beim Inhaber („Inhaber“). Das
 *              Impressum zeigt sie vor der Rolle; tests/team.test.mjs haelt
 *              sie gleich mit content/impressum.md der App.
 * - zeile      beliebig oft, „Titel | Wert“: der Steckbrief auf /ueber. Der
 *              Wert darf einen Link tragen ([info@sniixx.com](mailto:…)).
 *
 * Eine Person ohne Rolle oder Text, oder eine Zeile ohne beide Haelften,
 * bricht den Bau laut ab.
 *
 * Ohne Laufzeit-Importe ausser node:, damit tests/team.test.mjs die Regel
 * direkt ausfuehrt (der Test-Lader kennt keine Importe ohne Endung). Die
 * Pruefung auf die Fotodateien steht deshalb in lib/teamFoto.ts.
 */
export type Zeile = { titel: string; wert: string };

export type Mitglied = {
  name: string;
  rolle: string;
  rechtlich: string | null;
  text: string;
  initialen: string;
  foto: string | null;
  zeilen: Zeile[];
};

/** Die Felder am Anfang eines Abschnitts (bis zur ersten Leerzeile), dann der Text. */
export function mitgliedAus(titel: string, text: string, fotoDa: (name: string) => boolean): Mitglied {
  const zeilen = text.split("\n");
  const felder: Record<string, string> = {};
  const steckbrief: Zeile[] = [];
  let i = 0;
  for (; i < zeilen.length; i++) {
    const m = /^([a-z]+):\s*(.*)$/.exec(zeilen[i].trim());
    if (!m) break;
    if (m[1] === "zeile") {
      const [k, ...rest] = m[2].split("|");
      const wert = rest.join("|").trim();
      if (!k?.trim() || !wert) throw new Error(`content/team.md, „${titel}“: Zeile „${m[2]}“ braucht „Titel | Wert“`);
      steckbrief.push({ titel: k.trim(), wert });
    } else felder[m[1]] = m[2].trim();
  }
  const rest = zeilen.slice(i).join("\n").trim();
  if (!felder.rolle) throw new Error(`content/team.md, „${titel}“: Feld „rolle“ fehlt`);
  if (!rest) throw new Error(`content/team.md, „${titel}“: kein Text`);
  const initialen = titel
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 2);
  const foto = felder.foto && /^[a-z0-9-]+$/.test(felder.foto) && fotoDa(felder.foto) ? felder.foto : null;
  return { name: titel, rolle: felder.rolle, rechtlich: felder.rechtlich || null, text: rest, initialen, foto, zeilen: steckbrief };
}

/** Die Abschnitte schon zerlegt (lib/kopf.ts, abschnitte) — so bleibt die Datei ohne eigene Importe prüfbar. */
export function teamAus(teile: { titel: string; text: string }[], fotoDa: (name: string) => boolean): Mitglied[] {
  return teile.map((t) => mitgliedAus(t.titel, t.text, fotoDa));
}
