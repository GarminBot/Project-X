import Link from "next/link";
import type { Beleg } from "@/lib/belege";

/**
 * Die Aussagen mit ihrem Beleg als Kacheln (content/belege.md) — auf /ueber
 * im dunklen Band. Gleiche Bauart wie die USP-Leiste der Startseite: ein
 * Raster mit Haarlinien statt einzelner Karten; der Link sitzt unten, damit
 * er in jeder Zeile auf derselben Höhe steht.
 */
export default function Belege({ belege }: { belege: Beleg[] }) {
  return (
    <ul className="staffel grid gap-px overflow-clip rounded-[16px] border border-linie bg-linie sm:grid-cols-2 lg:grid-cols-3">
      {belege.map((b) => (
        <li key={b.titel} className="hebe flex flex-col bg-papier p-6 sm:p-7">
          <h3 className="text-[20px] font-extrabold leading-[1.15] tracking-[-0.015em] text-tinte">{b.titel}</h3>
          <p className="mt-2 max-w-[40ch] flex-1 text-[15px] leading-[1.5] text-grau">{b.text}</p>
          <Link href={b.ziel} className="link mt-5 self-start text-[15px] font-semibold text-akzent">
            {b.linkText}
          </Link>
        </li>
      ))}
    </ul>
  );
}
