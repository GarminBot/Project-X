import type { Metadata } from "next";
import Markdown from "./Markdown";
import { Brotkrumen } from "./Strukturdaten";
import { kanonisch } from "@/lib/app";
import { rechtstext, type Rechtstext as Name } from "@/lib/inhalte";
import { vorschau } from "@/lib/metadaten";

/**
 * Datenschutz, Impressum, AGB — dieselbe Datei wie in der App, hier nur
 * anders gesetzt. Kopf mit Titel und Untertitel, darunter der Text in
 * Leseweite. Die drei Seiten unterscheiden sich nur im Namen der Datei —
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
    <article className="mx-auto w-full max-w-[1200px] px-5 py-12 sm:px-8 sm:py-16">
      <Brotkrumen pfad={`/${name}`} />
      <header className="max-w-[62ch] space-y-4 border-b border-linie pb-8">
        <h1 className="hyphens-auto text-[36px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[48px]">
          {kopf.titel}
        </h1>
        {kopf.untertitel && <p className="text-[18px] leading-[1.5] text-grau">{kopf.untertitel}</p>}
      </header>
      {nachKopf}
      <div className="pt-4">
        <Markdown text={text} />
      </div>
    </article>
  );
}
