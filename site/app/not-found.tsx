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
    <>
      <div aria-hidden="true" className="seitenkopf seitenkopf-flach">
        <div className="seitenkopf-buehne" />
        <p className="auftritt seitenkopf-zahl">404</p>
      </div>
      <section className="raum">
        <div className="breit">
          <h1 className="auftritt titel-riese">Diese Seite gibt es nicht.</h1>
          <div className="auftritt achse mt-8" style={{ "--verzug": "100ms" } as React.CSSProperties}>
            <p className="max-w-[52ch] text-[18px] leading-[1.5]">Vielleicht ist der Link alt, oder du suchst die App: die läuft unter einer eigenen Adresse.</p>
            <div className="ml-[6px] mt-7 flex flex-wrap gap-4">
              <Knopf href="/">Zur Startseite</Knopf>
              <Knopf href={anmeldenUrl()} art="leise">
                Zur App
              </Knopf>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
