import type { Metadata } from "next";
import Markdown from "./Markdown";
import { Brotkrumen } from "./Strukturdaten";
import { LESESPALTE, UnterseiteKopf } from "./Unterseite";
import { kanonisch } from "@/lib/app";
import { rechtstext, type Rechtstext as Name } from "@/lib/inhalte";
import { vorschau } from "@/lib/metadaten";

/**
 * Datenschutz, Impressum, AGB — dieselbe Datei wie in der App, hier nur
 * anders gesetzt. Der Kopf wie auf jeder Unterseite, darunter der Text auf
 * Weiss in der Lesespalte der Artikel. Die drei Seiten unterscheiden sich nur im Namen der Datei —
 * und im Impressum stehen unter dem Titel die Menschen mit Foto
 * (`nachKopf`, components/TeamImpressum.tsx, seit 18.10.2026).
 */
export function rechtstextMetadata(name: Name): Metadata {
  const { kopf } = rechtstext(name);
  return {
    title: kopf.titel || name,
    description: kopf.beschreibung || kopf.untertitel || undefined,
    alternates: { canonical: kanonisch(`/${name}`) },
    openGraph: vorschau(`/${name}`),
  };
}

export default function Rechtstext({ name, nachKopf }: { name: Name; nachKopf?: React.ReactNode }) {
  const { kopf, text } = rechtstext(name);
  return (
    <article>
      <Brotkrumen pfad={`/${name}`} />
      <UnterseiteKopf kopf={kopf} />
      <div className="raum hell">
        <div className={LESESPALTE}>
          {nachKopf}
          <Markdown text={text} />
        </div>
      </div>
    </article>
  );
}
