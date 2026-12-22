import Link from "next/link";
import KiBild from "@/components/KiBild";
import Knopf from "@/components/Knopf";
import Sportarten from "@/components/grafik/Sportarten";
import { registrierenUrl } from "@/lib/app";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import { SPORT_SEITE } from "@/lib/navigation";

/**
 * Fuer wen Sniixx ist: zuerst die drei Stufen in der Sprache der Leute, auf
 * Weiss, bei Tageslicht und mit einem Lachen (sonst ist auf der Seite Nacht), darunter die Sportarten als schwarze Lamellen.
 *
 * Die Stufen stehen seit dem 22.12.2026 ausgeschrieben da. Vorher sprach die
 * Seite nur von Zonen und Tapering, und wer gerade anfaengt, fand sich nicht
 * wieder. Es sind die drei der App (LEVELS in web/lib/framework.ts), in
 * derselben Reihenfolge: Einsteiger, Amateur, Elite.
 */
export default function FuerWen({ knopf }: { knopf: string }) {
  const { kopf, text } = inhalt("start/sportarten.md");
  const { einleitung, teile } = abschnitte(text);
  return (
    <section id="fuer-wen">
      <div className="hell raum wen">
        <header className="breit raum-kopf">
          <h2 className="hebe titel-riese">{kopf.titel}</h2>
          <div className="hebe">
            <p>{einleitung}</p>
            <Link href={SPORT_SEITE.pfad} className="weg">
              {kopf.link || "Alle Sportarten ansehen"}
            </Link>
          </div>
        </header>
        <div className="wen-stufen">
          <div className="lamelle">
            <KiBild name="seeweg" sizes="(min-width: 768px) 60vw, 110vw" />
          </div>
          <ul>
            {teile.map((t) => (
              <li key={t.titel}>
                <h3>{t.titel}</h3>
                <p>{t.text}</p>
              </li>
            ))}
          </ul>
        </div>
        <div className="breit wen-start">
          <p>{kopf.start}</p>
          <Knopf href={registrierenUrl()}>{knopf}</Knopf>
        </div>
      </div>
      <Sportarten kopf={kopf} />
    </section>
  );
}
