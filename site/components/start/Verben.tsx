import Foto from "@/components/Foto";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import type { FotoName } from "@/lib/fotos";

/**
 * Drei Verben auf drei Fotos (content/start/verben.md): das ganze Feld ist der
 * Weg auf die Unterseite. Ein Titel ohne Eintrag bricht den Bau, statt als
 * Feld ohne Foto und Ziel dazustehen.
 */
const FELDER: Record<string, { foto: FotoName; hoch?: FotoName; href: string }> = {
  Trainieren: { foto: "hero", hoch: "hero-hoch", href: "/funktionen" },
  Verbinden: { foto: "geraete", href: "/geraete" },
  Nachrechnen: { foto: "wissenschaft", href: "/wissenschaft" },
};

export default function Verben() {
  const { kopf, text } = inhalt("start/verben.md");
  return (
    <section aria-label={kopf.titel} className="mx-auto max-w-[1600px] pt-16 lg:pt-24">
      <h2 className="sr-only">{kopf.titel}</h2>
      <div className="verben">
        {abschnitte(text).teile.map((t) => {
          const f = FELDER[t.titel];
          if (!f) throw new Error(`Verb ohne Foto und Ziel: ${t.titel} — in FELDER (components/start/Verben.tsx) eintragen.`);
          return (
            <a key={t.titel} href={f.href} className="verb">
              <Foto name={f.foto} hoch={f.hoch} bisBreite={1400} schleier="unten" sizes="(min-width: 768px) 56vw, 100vw" />
              <div className="verb-text">
                <h3 className="titel-gross">{t.titel}</h3>
                <p>{t.text}</p>
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
}
