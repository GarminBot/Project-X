import { alsJsonLd, brotkrumenFuer } from "@/lib/metadaten";

/**
 * Ein Block strukturierter Daten (JSON-LD). Kein ausfuehrbares Skript:
 * scripts/ohne-js.mjs laesst genau diese Form stehen, solange sie gueltiges
 * JSON ist — auch mehrere je Seite.
 */
export function JsonLd({ daten }: { daten: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: alsJsonLd(daten) }} />;
}

/**
 * Die Brotkrumen einer Unterseite (lib/metadaten.ts, brotkrumenFuer). Jede
 * Unterseite setzt sie genau einmal; tests/strukturdaten.test.mjs prueft das
 * am Export. Der Name kommt aus dem Menue, bei Artikeln aus dem Titel.
 */
export function Brotkrumen({ pfad, titel }: { pfad: string; titel?: string }) {
  return <JsonLd daten={brotkrumenFuer(pfad, titel)} />;
}
