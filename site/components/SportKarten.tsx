import Link from "next/link";
import Foto from "./Foto";
import { sportFoto } from "./grafik/Sportarten";
import { sportAdresse, type SportSeite } from "@/lib/sportarten";

/**
 * Die Sportarten als Karten auf der Übersicht /trainingsplan: das Foto der
 * Sportart (dasselbe wie auf der Kachel der Startseite), der Titel der Seite
 * und ein Satz dazu. Die ganze Karte ist der Link.
 *
 * Drei je Zeile am Laptop, zwei darunter. Unter 1024 px liegt die erste Karte
 * quer über beide Spalten, wie die grosse Kachel der Startseite: neun Karten
 * in zwei Spalten liessen sonst die letzte allein stehen (9 = 1×2 + 8×1).
 * Die Fotos liegen im Hochformat vor und sind höchstens 800 px breit (das
 * erste 1200) — das reicht für jede dieser Breiten, auch bei doppelter
 * Pixeldichte.
 */
export default function SportKarten({ liste }: { liste: SportSeite[] }) {
  return (
    <ul className="staffel grid grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-6 lg:grid-cols-3 lg:gap-x-8">
      {liste.map((s, i) => (
        <li key={s.slug} className={["hebe", i === 0 ? "col-span-2 lg:col-span-1" : ""].join(" ")}>
          <Link href={sportAdresse(s)} className="kachel group block">
            <Foto
              name={sportFoto(s.sportart)}
              sizes={i === 0 ? "(min-width: 1280px) 400px, (min-width: 1024px) 31vw, 100vw" : "(min-width: 1280px) 400px, (min-width: 1024px) 31vw, 48vw"}
              className={["rounded-[16px]", i === 0 ? "aspect-[3/2] lg:aspect-[4/5]" : "aspect-[4/5]"].join(" ")}
            />
            <h2 className="mt-4 text-[19px] font-extrabold leading-[1.15] tracking-[-0.02em] text-tinte group-hover:text-akzent sm:text-[24px]">{s.titel}</h2>
            <p className="mt-1.5 max-w-[36ch] text-[15px] leading-[1.5] text-grau sm:text-[16px]">{s.kachel}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Die anderen Sportarten als Zeile von Verweisen — unter jeder Seite einer
 * Sportart, damit keine in einer Sackgasse endet. Der Linktext ist der Titel
 * der Zielseite („Trainingsplan Rennrad“).
 */
export function SportVerweise({ liste }: { liste: SportSeite[] }) {
  return (
    <nav aria-label="Weitere Sportarten" className="flex flex-wrap gap-x-7 gap-y-3 text-[16px] font-semibold text-tinte">
      {liste.map((s) => (
        <Link key={s.slug} href={sportAdresse(s)} className="link-nav">
          {s.titel}
        </Link>
      ))}
    </nav>
  );
}
