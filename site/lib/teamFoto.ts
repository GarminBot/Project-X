/**
 * Die Fotodateien der Menschen hinter Sniixx (lib/teamFotos.ts, erzeugt von
 * werkzeug/team/verarbeite.cjs): welche Datei zu welcher Variante und Breite
 * gehoert, und ob beim Bauen ALLE da sind.
 *
 * Zwei Varianten: `quadrat` (rund auf der Startseite und im Impressum) und
 * `gross` (Hochformat auf /ueber). Ein Foto zaehlt nur, wenn jede Breite
 * beider Varianten als AVIF und WebP vorliegt — sonst Initialen, nie ein
 * halbes <picture> mit einer Quelle, die 404 liefert.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { TEAM_FOTOS, type TeamFotoEintrag } from "./teamFotos";

export type TeamVarianteName = "quadrat" | "gross";

export function teamDatei(name: string, variante: TeamVarianteName, breite: number, endung: "avif" | "webp"): string {
  return `/team/${name}-${variante}-${breite}.${endung}`;
}

export function teamFotoEintrag(name: string): TeamFotoEintrag | null {
  return Object.hasOwn(TEAM_FOTOS, name) ? TEAM_FOTOS[name]! : null;
}

/** Beim Bauen: liegt das Foto vollstaendig unter public/team/? */
export function teamFotoDa(name: string): boolean {
  const e = teamFotoEintrag(name);
  if (!e) return false;
  const oeffentlich = path.join(process.cwd(), "public");
  return (["quadrat", "gross"] as const).every((v) =>
    e[v].breiten.every((b) => (["avif", "webp"] as const).every((x) => existsSync(path.join(oeffentlich, teamDatei(name, v, b, x))))),
  );
}
