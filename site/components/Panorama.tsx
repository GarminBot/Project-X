import Foto from "./Foto";
import type { FotoName } from "@/lib/fotos";

/**
 * Eine Atempause zwischen zwei dichten Abschnitten: ein Foto ueber die volle
 * Breite, das beim Hereinrollen vom gerahmten Bild zur vollen Breite
 * aufzieht (.aufziehen, reines CSS hinter @supports; ohne Unterstuetzung
 * steht es gleich voll da). Ein Satz darauf, nicht mehr — ein Absatz ueber
 * einem Foto waere ein Abschnitt, keine Pause.
 */
export default function Panorama({ name, satz }: { name: FotoName; satz?: string }) {
  return (
    <section aria-label="Bildpause" className="overflow-clip">
      <div className="aufziehen relative h-[min(78svh,760px)] min-h-[420px]">
        <Foto name={name} schleier="unten" sizes="100vw" className="absolute inset-0" bildKlasse="parallax" />
        {satz && (
          <div className="nacht-text ueber-foto mx-auto flex h-full w-full max-w-[1280px] flex-col justify-end px-5 pb-12 sm:px-8 sm:pb-16">
            <p className="hebe max-w-[18ch] text-[34px] font-extrabold leading-[1.0] tracking-[-0.035em] text-tinte sm:text-[52px] lg:text-[64px]">{satz}</p>
          </div>
        )}
      </div>
    </section>
  );
}
