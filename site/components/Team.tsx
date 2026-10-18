import Markdown from "./Markdown";
import type { Mitglied } from "@/lib/team";

/**
 * Die Menschen hinter Sniixx als Karten: Foto (oder, solange keines da ist,
 * die Initialen), Name, Rolle, ein paar Sätze. Auf dem Handy untereinander,
 * ab sm nebeneinander.
 *
 * Das Foto ist quadratisch, gezeigt in 112 px (Handy) bzw. 128 px — die
 * Datei hat 480 px, genug für dreifache Pixeldichte.
 */
export default function Team({ mitglieder }: { mitglieder: Mitglied[] }) {
  return (
    <ul className="staffel grid gap-4 sm:grid-cols-2 lg:gap-6">
      {mitglieder.map((m) => (
        <li key={m.name} className="hebe flex flex-col gap-6 rounded-[16px] border border-linie bg-papier p-5 min-[360px]:p-7">
          {m.foto ? (
            <picture className="block h-28 w-28 shrink-0 overflow-hidden rounded-full bg-toenung sm:h-32 sm:w-32">
              <source type="image/avif" srcSet={`/team/${m.foto}-480.avif`} />
              <img src={`/team/${m.foto}-480.webp`} alt={`${m.name}, ${m.rolle}`} width={480} height={480} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            </picture>
          ) : (
            <div aria-hidden className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full bg-toenung text-[38px] font-extrabold tracking-[-0.03em] text-tinte sm:h-32 sm:w-32 sm:text-[44px]">
              {m.initialen}
            </div>
          )}
          <div>
            <h3 className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{m.name}</h3>
            <p className="mt-1.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-akzent">{m.rolle}</p>
            <div className="mt-4">
              <Markdown text={m.text} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
