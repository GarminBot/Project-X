// Jedes Foto nur einmal — die Seite der App (Fynn, 09.11.2026: „bau eine
// sperre ein, dass jedes foto nur 1mal verwendet werden darf. Wenn du keine
// guten fotos mehr findest dann sag es mir dann suche ich nach geeigneten
// fotos“).
//
// Das Register (fotoVerwendung.json) fuehren render.mjs und werkzeug/fotos.mjs
// im Werkzeugkasten der Routinen (marketing-arbeiter/werkzeug/fotoSperre.mjs);
// hier wird es nur gelesen. Ein Vorschlag mit Foto (Vorlage foto: bild; eigene
// Folie: fotos) geht nur durch, wenn das Foto weder im Register noch in einem
// anderen lebenden Vorschlag steht und im Vorschlag selbst nur einmal vorkommt.
// Die Datenbank fragt schlageVor (aktionenRepo.ts); diese Datei ist rein.
//
// Ein Wissensartikel (website.artikel, Kopffoto) zaehlt nicht: die Website
// zeigt ihre Fotos ohnehin auf ihren Seiten. Gesperrt ist die Wiederholung in
// Beitraegen und Anzeigen.

import register from "./fotoVerwendung.json" with { type: "json" };

export type FotoVerwendung = { beitrag: string; folie: string; datum: string; stand: "gepostet" | "geplant" };
export type RegisterFoto = { id: string; bibliothek: boolean; motiv: string; quelle?: string; verwendet: FotoVerwendung[] };

export const FOTO_REGISTER = register as unknown as { stichtag: string; alias: Record<string, string>; fotos: RegisterFoto[] };

/** Diese Vorschlaege halten ihr Foto fest; abgelehnt, blockiert, verfallen oder gescheitert gibt es frei. */
export const FOTO_HALTENDE_STATUS = ["pruefung", "wartet", "freigegeben", "ausfuehrung", "ausgefuehrt"] as const;
/** Die Typen, deren Folien Fotos tragen. */
export const FOTO_TYPEN = ["instagram.beitrag", "meta.anzeige"] as const;

const normal = (name: string) => FOTO_REGISTER.alias[name] ?? name;

/** Wo ein Foto schon steht (leer = frei oder unbekannt). */
export function verwendungVon(name: string): FotoVerwendung[] {
  return FOTO_REGISTER.fotos.find((f) => f.id === normal(name))?.verwendet ?? [];
}

export function freieFotos(): RegisterFoto[] {
  return FOTO_REGISTER.fotos.filter((f) => f.bibliothek && !f.verwendet.length);
}

const wo = (v: FotoVerwendung) => `${v.beitrag}${v.folie ? (/^\d/.test(v.folie) ? ` Folie ${v.folie}` : `, ${v.folie}`) : ""} (${v.datum})`;

export function keinFotoFreiText(): string {
  const frei = freieFotos();
  return frei.length
    ? `Noch frei: ${frei.map((f) => `${f.id} (${f.motiv})`).join(", ")}.`
    : "In der Bibliothek ist KEIN Foto mehr frei. Bau die Folie ohne Foto (App-Ansicht oder reine Fläche) oder sag dem Inhaber, dass neue Fotos fehlen — er sucht sie selbst.";
}

type Folie = { vorlage?: unknown; bild?: unknown; fotos?: unknown };

/** Die Fotos eines Vorschlags, in der Reihenfolge der Folien (mehrfach, wenn mehrfach). */
export function fotosImVorschlag(typ: string, nutzlast: Record<string, unknown>): string[] {
  const folien: Folie[] =
    typ === "instagram.beitrag" ? (Array.isArray(nutzlast.folien) ? (nutzlast.folien as Folie[]) : []) : typ === "meta.anzeige" && nutzlast.bild ? [nutzlast.bild as Folie] : [];
  const aus: string[] = [];
  for (const f of folien) {
    if (f.vorlage === "foto" && typeof f.bild === "string" && f.bild.trim()) aus.push(normal(f.bild.trim()));
    if (f.vorlage === "eigen" && Array.isArray(f.fotos)) for (const n of f.fotos) if (typeof n === "string" && n.trim()) aus.push(normal(n.trim()));
  }
  return aus;
}

/**
 * Der Grund, warum der Vorschlag ein Foto nicht nehmen darf — oder null.
 * andere: die Fotos der lebenden Vorschlaege (FOTO_HALTENDE_STATUS) mit ihrem Titel.
 */
export function fotoFehler(typ: string, nutzlast: Record<string, unknown>, andere: { foto: string; titel: string }[] = []): string | null {
  const fotos = fotosImVorschlag(typ, nutzlast);
  const gesehen = new Set<string>();
  const gruende: string[] = [];
  for (const n of fotos) {
    if (gesehen.has(n)) {
      gruende.push(`${n} steht mehrmals in diesem Vorschlag — jedes Foto auf genau einer Folie.`);
      continue;
    }
    gesehen.add(n);
    const v = verwendungVon(n);
    if (v.length) gruende.push(`${n} ist schon verwendet: ${v.map(wo).join("; ")}.`);
    const a = andere.filter((x) => normal(x.foto) === n);
    if (a.length) gruende.push(`${n} steht schon in einem anderen Vorschlag: ${a.map((x) => `„${x.titel}“`).join(", ")}.`);
  }
  if (!gruende.length) return null;
  return [`Jedes Foto nur einmal (Fynn, 09.11.2026).`, ...gruende.map((g) => `- ${g}`), keinFotoFreiText()].join("\n");
}

/** Die Zeile je Foto fuer bild_vorlagen_lesen: frei oder wo es steht. */
export function fotoStandText(name: string): string {
  const v = verwendungVon(name);
  return v.length ? `SCHON VERWENDET (${v.map(wo).join("; ")}) — nicht nehmen` : "frei";
}
