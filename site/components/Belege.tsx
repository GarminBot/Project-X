import Link from "next/link";
import type { Beleg } from "@/lib/belege";

/**
 * Die Aussagen mit ihrem Beleg (content/belege.md) auf /ueber: zwei Spalten,
 * je Aussage eine kraeftige Linie, der Titel gross, darunter der Link auf
 * den Beleg (globals.css, .paare).
 */
export default function Belege({ belege }: { belege: Beleg[] }) {
  return (
    <ul className="paare">
      {belege.map((b) => (
        <li key={b.titel} className="hebe">
          <h3 className="titel-reihe">{b.titel}</h3>
          <p className="mt-3 max-w-[34rem] text-[17px] leading-[1.5] text-grau">{b.text}</p>
          <Link href={b.ziel} className="link mt-4 inline-block text-[16px] font-semibold text-akzent">
            {b.linkText}
          </Link>
        </li>
      ))}
    </ul>
  );
}
