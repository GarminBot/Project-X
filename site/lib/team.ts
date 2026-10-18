/**
 * Die Menschen hinter Sniixx aus content/team.md: je Person ein Abschnitt
 * (## Vorname Nachname), darunter Felder (rolle, foto) und der Text.
 *
 * Das Foto ist eine Datei unter public/team/ (<foto>-480.webp und .avif).
 * Ob sie da ist, entscheidet der Build — fehlt sie, zeigt die Karte die
 * Initialen. So kann der Abschnitt live gehen, bevor die Fotos da sind, und
 * ein vergessenes Foto wird nie zu einem kaputten Bild.
 *
 * Eine Person ohne Rolle oder ohne Text bricht den Build laut ab.
 */
import { existsSync } from "node:fs";
import path from "node:path";

export type Mitglied = { name: string; rolle: string; text: string; initialen: string; foto: string | null };

/** Die Felder am Anfang eines Abschnitts (bis zur ersten Leerzeile), dann der Text. */
export function mitgliedAus(titel: string, text: string, fotoDa: (name: string) => boolean): Mitglied {
  const zeilen = text.split("\n");
  const felder: Record<string, string> = {};
  let i = 0;
  for (; i < zeilen.length; i++) {
    const m = /^([a-z]+):\s*(.*)$/.exec(zeilen[i].trim());
    if (!m) break;
    felder[m[1]] = m[2].trim();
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
  return { name: titel, rolle: felder.rolle, text: rest, initialen, foto };
}

/** Die Abschnitte schon zerlegt (lib/kopf.ts, abschnitte) — so bleibt die Datei ohne eigene Importe prüfbar. */
export function teamAus(teile: { titel: string; text: string }[], fotoDa: (name: string) => boolean): Mitglied[] {
  return teile.map((t) => mitgliedAus(t.titel, t.text, fotoDa));
}

/** Beim Bauen: liegt das Foto unter public/team/? Beide Formate, sonst zaehlt es nicht. */
export function teamFotoDa(name: string): boolean {
  const dir = path.join(process.cwd(), "public", "team");
  return existsSync(path.join(dir, `${name}-480.webp`)) && existsSync(path.join(dir, `${name}-480.avif`));
}
