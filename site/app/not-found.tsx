import Link from "next/link";
import { anmeldenUrl } from "@/lib/app";

export default function NichtGefunden() {
  return (
    <section className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8">
      <p className="text-[13px] font-medium uppercase tracking-[0.08em] text-grau">404</p>
      <h1 className="mt-3 max-w-[20ch] hyphens-auto text-[36px] font-extrabold leading-[1.02] tracking-[-0.03em] text-tinte sm:text-[48px]">
        Diese Seite gibt es nicht.
      </h1>
      <p className="mt-5 max-w-[52ch] text-[17px] leading-[1.55] text-grau">
        Vielleicht ist der Link alt, oder du suchst die App: die läuft unter einer eigenen Adresse.
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link href="/" className="rounded-full bg-akzent px-5 py-2.5 text-[15px] font-bold text-akzent-text hover:opacity-90">
          Zur Startseite
        </Link>
        <a href={anmeldenUrl()} className="rounded-full border border-linie px-5 py-2.5 text-[15px] font-medium text-tinte hover:border-grau">
          Zur App
        </a>
      </div>
    </section>
  );
}
