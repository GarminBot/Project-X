import type { Metadata } from "next";
import Knopf from "@/components/Knopf";
import { anmeldenUrl } from "@/lib/app";

/**
 * Die 404-Seite bleibt aus dem Index. Next setzt hier selbst ein "noindex";
 * ohne diesen Eintrag stuende daneben das robots des Layouts ("index, follow,
 * max-image-preview:large"), zwei Angaben, die sich widersprechen.
 */
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function NichtGefunden() {
  return (
    <section className="mx-auto w-full max-w-[1280px] px-5 py-24 sm:px-8 sm:py-32">
      <p className="auftritt ziffern text-[13px] font-semibold text-akzent">404</p>
      <h1 className="auftritt mt-3 max-w-[20ch] hyphens-auto text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-tinte sm:text-[60px]" style={{ "--verzug": "80ms" } as React.CSSProperties}>
        Diese Seite gibt es nicht.
      </h1>
      <p className="auftritt mt-5 max-w-[52ch] text-[17px] leading-[1.55] text-grau" style={{ "--verzug": "160ms" } as React.CSSProperties}>
        Vielleicht ist der Link alt, oder du suchst die App: die läuft unter einer eigenen Adresse.
      </p>
      <div className="auftritt mt-8 flex flex-wrap gap-3" style={{ "--verzug": "240ms" } as React.CSSProperties}>
        <Knopf href="/">Zur Startseite</Knopf>
        <Knopf href={anmeldenUrl()} art="leise">
          Zur App
        </Knopf>
      </div>
    </section>
  );
}
