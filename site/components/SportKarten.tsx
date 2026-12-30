import Link from "next/link";
import Foto from "./Foto";
import { sportFoto } from "./grafik/Sportarten";
import { sportAdresse, type SportSeite } from "@/lib/sportarten";

/**
 * Die Sportarten auf der Übersicht /trainingsplan als Wand (globals.css,
 * .wand): am Laptop drei schräge Streifen je Reihe, am Handy Bänder über die
 * ganze Breite. Das Foto ist dasselbe wie auf der Startseite, darauf der Titel
 * der Seite und ein Satz dazu; der ganze Streifen ist der Link. Die Fotos sind
 * höchstens 800 px breit, für einen Drittel der Breite reicht das.
 */
export default function SportKarten({ liste }: { liste: SportSeite[] }) {
  return (
    <ul className="wand">
      {liste.map((s) => (
        <li key={s.slug} className="kachel">
          <div className="wand-innen">
            <Foto name={sportFoto(s.sportart)} schleier="unten" sizes="(min-width: 768px) 44vw, 100vw" />
            <div className="ueber-foto">
              <h2 className="titel-reihe">
                <Link href={sportAdresse(s)}>{s.titel}</Link>
              </h2>
              <p>{s.kachel}</p>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Die anderen Sportarten als ein Satz aus Links, am Ende jeder Sportseite —
 * gesetzt wie die sechs Punkte der Startseite (globals.css, .saetze).
 */
export function SportVerweise({ liste }: { liste: SportSeite[] }) {
  return (
    <nav aria-label="Weitere Sportarten">
      <ul className="saetze px-0">
        {liste.map((s) => (
          <li key={s.slug}>
            <Link href={sportAdresse(s)}>{s.titel}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
