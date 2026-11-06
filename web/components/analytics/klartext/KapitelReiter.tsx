"use client";

/**
 * Die Kapitel der Analyse-Seite als Reiter — immer eines sichtbar.
 *
 * Seit dem 06.11.2026 (Fynn: „sehr sehr unübersichtlich … dass sich leute
 * auch getrauen dort zu schauen“; aus drei Entwuerfen C gewaehlt). Vorher
 * standen 15 Abschnitte untereinander, rund 11'600 px auf dem Laptop. Oben
 * bleibt der Stand von heute stehen, darunter waehlt man das Kapitel.
 *
 * Was dabei zugesagt ist:
 *   - NICHTS FAELLT WEG. Alle Kapitel bleiben im DOM (hidden statt entfernt),
 *     wie bei Reiter.tsx: ein Vorleser liest alle, ein Wechsel zeichnet nichts
 *     neu, und die versteckten Tabellen hinter den Bildern sind alle da.
 *   - DAS KAPITEL STEHT IN DER ADRESSE (?teil=). Ein Neuladen und der
 *     Zeitraum-Schalter landen wieder im selben Kapitel.
 *   - DER ZEITRAUM STEHT BEI DEN KAPITELN, NICHT IM KOPF. Er wirkt auf die
 *     Bilder in den Kapiteln, nicht auf die Zahlen von heute darueber
 *     (gemeldet am 20.09.2026: „was aendert sich, wenn ich dort die zeit
 *     aendere?“). Er gilt fuer alle Reiter, deshalb einmal ueber allen.
 *   - Ein Anker in der Adresse (#prognose-titel) oeffnet das Kapitel, in dem
 *     er steht.
 *
 * `frage` ist eine Zeile in Alltagssprache am Anfang des Kapitels („Wirst du
 * schneller?“) — die Seite gibt sie nur Einsteigern mit (Entscheid vom
 * 06.11.2026: „Nur bei leuten mit einsteiger level“).
 */

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Erklaerung, { type ErklaerungText } from "@/components/Erklaerung";
import { KAPITEL_ANKER, kapitelHref, ZEITRAEUME } from "@/lib/analyseKapitel";

export type ReiterKapitel = { id: string; name: string; frage?: string; inhalt: ReactNode };

export default function KapitelReiter({
  kapitel,
  start,
  wochen,
  zeitraumInfo,
}: {
  kapitel: ReiterKapitel[];
  /** Das Kapitel aus der Adresse (?teil=), sonst das erste. */
  start?: string | null;
  /** Der gewaehlte Zeitraum in Wochen (lib/analyseKapitel.ts, ZEITRAEUME). */
  wochen: number;
  zeitraumInfo: ErklaerungText;
}) {
  const [aktiv, setAktiv] = useState(() => Math.max(0, kapitel.findIndex((k) => k.id === start)));
  const leiste = useRef<HTMLDivElement>(null);
  // Auf dem Handy passen die sieben Reiter nicht in eine Zeile. Solange rechts
  // noch einer verborgen ist, laeuft die Zeile dort aus — sonst sieht man
  // nicht, dass es weitergeht.
  const [mehrRechts, setMehrRechts] = useState(false);

  useEffect(() => {
    const l = leiste.current;
    if (!l) return;
    const pruefe = () => setMehrRechts(l.scrollLeft + l.clientWidth < l.scrollWidth - 2);
    // Der ResizeObserver meldet sich auch gleich beim Beobachten — damit
    // stimmt der Zustand ab dem ersten Bild.
    const ro = new ResizeObserver(pruefe);
    ro.observe(l);
    l.addEventListener("scroll", pruefe, { passive: true });
    return () => {
      ro.disconnect();
      l.removeEventListener("scroll", pruefe);
    };
  }, []);

  // Den gewaehlten Reiter in den sichtbaren Teil der Zeile schieben — nur
  // waagrecht (scrollIntoView liesse die Seite springen, wenn die Reiter beim
  // Laden unter dem Bildrand liegen). Gerechnet aus der Lage IN der Zeile
  // (sie ist position: relative), nicht als Verschiebung: beim ersten Mal
  // stehen die Breiten erst nach dem Laden der Schrift fest, und eine vorher
  // gerechnete Verschiebung liess "Einheiten" halb im Auslauf stehen.
  const erstesMal = useRef(true);
  useEffect(() => {
    const zeige = (sanft: boolean) => {
      const l = leiste.current;
      const k = l?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!l || !k) return;
      const links = k.offsetLeft;
      const rechts = links + k.offsetWidth;
      // Rechts 3rem Luft: dort laeuft die Zeile aus.
      if (links >= l.scrollLeft && rechts <= l.scrollLeft + l.clientWidth - 48) return;
      l.scrollTo({ left: Math.max(0, links - (l.clientWidth - k.offsetWidth) / 2), behavior: sanft ? "smooth" : "auto" });
    };
    if (!erstesMal.current) return zeige(true);
    erstesMal.current = false;
    let aus = false;
    void document.fonts.ready.then(() => {
      if (!aus) zeige(false);
    });
    return () => {
      aus = true;
    };
  }, [aktiv]);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash || hash === KAPITEL_ANKER) return;
    const ziel = document.getElementById(hash);
    if (!ziel) return;
    const i = kapitel.findIndex((k) => document.getElementById(`teil-${k.id}`)?.contains(ziel));
    if (i < 0) return;
    // Im naechsten Frame aufdecken und erst danach springen — im versteckten
    // Kapitel hat das Ziel keine Lage, der Browser ist beim Laden daran
    // vorbeigesprungen.
    let zweiter = 0;
    const erster = requestAnimationFrame(() => {
      setAktiv(i);
      zweiter = requestAnimationFrame(() => ziel.scrollIntoView());
    });
    return () => {
      cancelAnimationFrame(erster);
      cancelAnimationFrame(zweiter);
    };
  }, [kapitel]);

  const waehle = (i: number) => {
    setAktiv(i);
    const url = new URL(window.location.href);
    url.searchParams.set("teil", kapitel[i].id);
    url.hash = "";
    window.history.replaceState(null, "", url);
  };

  const teil = kapitel[aktiv]?.id ?? kapitel[0]?.id ?? "";

  return (
    <div id={KAPITEL_ANKER} className="scroll-mt-14">
      {/* Klebt unter der Kopfzeile der App (h-14). Die negativen Raender
          ziehen den Grund bis an den Rand von <main>, sonst schimmerte der
          Inhalt links und rechts an der Leiste vorbei. Auf dem Handy rollt sie
          waagrecht. */}
      <div className="sticky top-14 z-10 -mx-4 border-b border-hairline bg-background/90 px-4 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div
          ref={leiste}
          role="tablist"
          aria-label="Kapitel der Analyse"
          className={[
            "relative -mx-1 flex gap-1 overflow-x-auto px-1 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            mehrRechts ? "[mask-image:linear-gradient(to_right,#000_calc(100%-3rem),transparent)]" : "",
          ].join(" ")}
        >
          {kapitel.map((k, i) => (
            <button
              key={k.id}
              id={`reiter-${k.id}`}
              role="tab"
              type="button"
              aria-selected={i === aktiv}
              aria-controls={`teil-${k.id}`}
              onClick={() => waehle(i)}
              className={[
                "shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors duration-150",
                i === aktiv ? "bg-ink text-[color:var(--background)]" : "text-muted hover:bg-surface-2 hover:text-ink",
              ].join(" ")}
            >
              {k.name}
            </button>
          ))}
        </div>
      </div>

      <nav aria-label="Zeitraum" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="inline-flex items-center text-[12px] text-muted">
          Zeitraum
          <Erklaerung zu="Zeitraum" titel={zeitraumInfo.titel} text={zeitraumInfo.text} quelle={zeitraumInfo.quelle} />
        </span>
        <span className="inline-flex flex-wrap gap-1 rounded-full border border-hairline p-0.5">
          {ZEITRAEUME.map((z) => (
            <Link
              key={z.wochen}
              href={kapitelHref({ wochen: z.wochen, teil })}
              aria-current={z.wochen === wochen ? "page" : undefined}
              className={["rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150", z.wochen === wochen ? "bg-ink text-[color:var(--background)]" : "text-muted hover:text-ink"].join(" ")}
            >
              {z.label}
            </Link>
          ))}
        </span>
      </nav>

      {kapitel.map((k, i) => (
        <div key={k.id} id={`teil-${k.id}`} role="tabpanel" aria-labelledby={`reiter-${k.id}`} hidden={i !== aktiv} className="space-y-8 pt-6">
          {k.frage ? <p className="text-[15px] text-muted">{k.frage}</p> : null}
          {k.inhalt}
        </div>
      ))}
    </div>
  );
}
