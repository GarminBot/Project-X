// Jedes Foto nur einmal — die Seite der App (Fynn, 09.11.2026: „bau eine
// sperre ein, dass jedes foto nur 1mal verwendet werden darf. Wenn du keine
// guten fotos mehr findest dann sag es mir dann suche ich nach geeigneten
// fotos“).
//
// Das Register (fotoVerwendung.json) fuehren render.mjs und werkzeug/fotos.mjs
// im Werkzeugkasten der Routinen (marketing-arbeiter/werkzeug/fotoSperre.mjs);
// hier wird es nur gelesen. Ein Vorschlag mit Foto (Vorlage foto: bild; eigene
// Folie: fotos) geht nur durch, wenn das Foto weder im Register noch in einem
// anderen Vorschlag steht, der es haelt, und im Vorschlag selbst nur einmal
// vorkommt. Die Datenbank fragt aktionenRepo.ts (fotosInVorschlaegen); diese
// Datei ist rein. Was ein Vorschlag haelt, zaehlt auch bei „frei“ — die
// Routinen koennen das Register nicht zurueckschreiben, die App schreibt es nie.
//
// Ein Wissensartikel (website.artikel, Kopffoto) zaehlt nicht: die Website
// zeigt ihre Fotos ohnehin auf ihren Seiten. Gesperrt ist die Wiederholung in
// Beitraegen und Anzeigen.

import register from "./fotoVerwendung.json" with { type: "json" };

export type FotoVerwendung = { beitrag: string; folie: string; datum: string; stand: "gepostet" | "geplant"; notiz?: string };
export type RegisterFoto = { id: string; bibliothek: boolean; motiv: string; quelle?: string; verwendet: FotoVerwendung[] };
export type FotoRegister = { stichtag: string; alias: Record<string, string>; fotos: RegisterFoto[] };
/** Fotos, die Vorschlaege in der Datenbank halten: Name → Titel des Vorschlags. */
export type Gehalten = Map<string, string>;

export const FOTO_REGISTER = register as unknown as FotoRegister;

/**
 * Nur diese Status geben ein Foto wieder frei: der Vorschlag ging nie hinaus.
 * Alles andere haelt es, auch „rueckgaengig“ (eine Anzeige ist dann nur
 * pausiert und laeuft mit „einschalten“ wieder) und „fehlgeschlagen“ (nach
 * einer haengenden Ausfuehrung ist unbekannt, ob der Beitrag online steht).
 * Lieber ein Foto zu viel sperren als eines zweimal posten.
 */
export const FOTO_FREIGEBENDE_STATUS = ["blockiert", "abgelehnt", "verfallen"] as const;
/** Die Typen, deren Folien Fotos tragen. */
export const FOTO_TYPEN = ["instagram.beitrag", "meta.anzeige"] as const;

const normal = (name: string, reg: FotoRegister) => reg.alias[name] ?? name;

/** Wo ein Foto schon steht (leer = frei oder unbekannt). */
export function verwendungVon(name: string, reg: FotoRegister = FOTO_REGISTER): FotoVerwendung[] {
  return reg.fotos.find((f) => f.id === normal(name, reg))?.verwendet ?? [];
}

/** Freie Fotos der Bibliothek: nicht im Register verwendet und von keinem Vorschlag gehalten. */
export function freieFotos(gehalten: Gehalten = new Map(), reg: FotoRegister = FOTO_REGISTER): RegisterFoto[] {
  return reg.fotos.filter((f) => f.bibliothek && !f.verwendet.length && !gehalten.has(f.id));
}

const wo = (v: FotoVerwendung) => `${v.beitrag}${v.folie ? (/^\d/.test(v.folie) ? ` Folie ${v.folie}` : `, ${v.folie}`) : ""} (${v.datum})`;

export function keinFotoFreiText(gehalten: Gehalten = new Map(), reg: FotoRegister = FOTO_REGISTER): string {
  const frei = freieFotos(gehalten, reg);
  return frei.length
    ? `Noch frei: ${frei.map((f) => `${f.id} (${f.motiv})`).join(", ")}.`
    : "In der Bibliothek ist KEIN Foto mehr frei. Bau die Folie ohne Foto (App-Ansicht oder reine Fläche) oder sag dem Inhaber, dass neue Fotos fehlen — er sucht sie selbst.";
}

type Folie = { vorlage?: unknown; bild?: unknown; fotos?: unknown };

/** Die Fotos eines Vorschlags, in der Reihenfolge der Folien (mehrfach, wenn mehrfach). */
export function fotosImVorschlag(typ: string, nutzlast: Record<string, unknown>, reg: FotoRegister = FOTO_REGISTER): string[] {
  const folien: Folie[] =
    typ === "instagram.beitrag" ? (Array.isArray(nutzlast.folien) ? (nutzlast.folien as Folie[]) : []) : typ === "meta.anzeige" && nutzlast.bild ? [nutzlast.bild as Folie] : [];
  const aus: string[] = [];
  for (const f of folien) {
    if (f.vorlage === "foto" && typeof f.bild === "string" && f.bild.trim()) aus.push(normal(f.bild.trim(), reg));
    if (f.vorlage === "eigen" && Array.isArray(f.fotos)) for (const n of f.fotos) if (typeof n === "string" && n.trim()) aus.push(normal(n.trim(), reg));
  }
  return aus;
}

/**
 * Der Grund, warum der Vorschlag ein Foto nicht nehmen darf — oder null.
 * andere: die Fotos der Vorschlaege, die sie halten (fotosInVorschlaegen), mit ihrem Titel.
 */
export function fotoFehler(typ: string, nutzlast: Record<string, unknown>, andere: { foto: string; titel: string }[] = [], reg: FotoRegister = FOTO_REGISTER): string | null {
  const fotos = fotosImVorschlag(typ, nutzlast, reg);
  const gesehen = new Set<string>();
  const gruende: string[] = [];
  for (const n of fotos) {
    if (gesehen.has(n)) {
      gruende.push(`${n} steht mehrmals in diesem Vorschlag — jedes Foto auf genau einer Folie.`);
      continue;
    }
    gesehen.add(n);
    const v = verwendungVon(n, reg);
    if (v.length) gruende.push(`${n} ist schon verwendet: ${v.map(wo).join("; ")}.`);
    const a = andere.filter((x) => normal(x.foto, reg) === n);
    if (a.length) gruende.push(`${n} steht schon in einem anderen Vorschlag: ${a.map((x) => `„${x.titel}“`).join(", ")}.`);
  }
  if (!gruende.length) return null;
  // „Noch frei“ ohne die Fotos dieses Vorschlags und ohne die der anderen Vorschlaege
  const belegt: Gehalten = new Map(andere.map((x) => [normal(x.foto, reg), x.titel]));
  for (const n of gesehen) belegt.set(n, "dieser Vorschlag");
  return [`Jedes Foto nur einmal (Fynn, 09.11.2026).`, ...gruende.map((g) => `- ${g}`), keinFotoFreiText(belegt, reg)].join("\n");
}

/** Die Zeile je Foto fuer bild_vorlagen_lesen: frei oder wo es steht. */
export function fotoStandText(name: string, gehalten: Gehalten = new Map(), reg: FotoRegister = FOTO_REGISTER): string {
  const v = verwendungVon(name, reg);
  if (v.length) return `SCHON VERWENDET (${v.map(wo).join("; ")}) — nicht nehmen`;
  const titel = gehalten.get(normal(name, reg));
  return titel ? `SCHON IN EINEM VORSCHLAG („${titel}“) — nicht nehmen` : "frei";
}
