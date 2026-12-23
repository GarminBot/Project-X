/**
 * Die Bauteile der Analyse-Seite in der Klartext-Sprache des Dashboards:
 * Haarlinien statt Karten, eine Ueberschrift in Kapitaelchen, rechts die
 * Herkunft und der Zeitraum, darunter ein Satz, der sagt, was das Bild
 * zeigt. Zahlen gross in der Display-Schrift, Beschriftungen leise.
 *
 * Alles hier ist Server-tauglich: keine Zustaende, keine Effekte. Was
 * angetippt werden soll, liegt in eigenen Client-Komponenten daneben.
 */

import type { CSSProperties, ReactNode } from "react";
import { MitErklaerung, type ErklaerungText } from "@/components/Erklaerung";
import GarminNennung from "@/components/GarminNennung";
import { spaltenAufteilung } from "@/lib/belegAuswahl";

export function Abschnitt({
  id,
  titel,
  meta,
  satz,
  info,
  nennung,
  kopfNurVorleser,
  children,
}: {
  id: string;
  titel: string;
  /**
   * Garmin als Quelle der Werte in diesem Abschnitt, direkt unter dem Titel
   * (lib/garminNennung.ts). Nicht ins `info` und nicht in `meta` stecken: sie
   * muss offen beim Titel stehen. Mit `kopfNurVorleser` nennt sie der Inhalt.
   */
  nennung?: string | null;
  /**
   * Titel und Meta nur fuer Vorleser, ohne Satz und ohne die Linie darueber.
   * Fuer den Plan auf /plan, der direkt unter der Saison-Leiste beginnt und
   * seinen Titel ("Diese Woche") selbst mitbringt.
   */
  kopfNurVorleser?: boolean;
  /** Das "i" neben dem Titel: wie die Zahlen dieses Abschnitts entstehen. */
  info?: ErklaerungText | null;
  /** Rechts in der Kopfzeile: Quellen, Zeitraum, Stand. */
  meta?: ReactNode;
  /** Ein Satz unter der Kopfzeile: was das Bild zeigt, woran es gemessen ist. */
  satz?: ReactNode;
  children: ReactNode;
}) {
  if (kopfNurVorleser)
    return (
      <section aria-labelledby={id}>
        <div className="sr-only">
          <h2 id={id}>{titel}</h2>
          {meta ? <p>{meta}</p> : null}
        </div>
        {children}
      </section>
    );
  return (
    <section aria-labelledby={id} className="abschnitt">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {/* scroll-mt: ein Sprung auf den Titel (#prognose-titel in der
            Adresse) landet unter der klebenden Kopfzeile und den Reitern der
            Analyse statt dahinter. */}
        <div className="min-w-0">
          <h2 id={id} className="abschnitt-titel scroll-mt-28">
            <MitErklaerung info={info} zu={titel}>
              {titel}
            </MitErklaerung>
          </h2>
          <GarminNennung text={nennung} className="mt-0.5" />
        </div>
        {meta ? <p className="text-[11px] text-faint">{meta}</p> : null}
      </div>
      {satz ? <p className="mb-3 max-w-[80ch] text-[13px] leading-snug text-muted">{satz}</p> : null}
      {children}
    </section>
  );
}

export type Ton = "gut" | "warn" | "schlecht";

export function tonKlasse(ton?: Ton | null): string {
  return ton === "gut"
    ? "text-emerald-700 dark:text-emerald-400"
    : ton === "warn"
      ? "text-amber-700 dark:text-amber-400"
      : ton === "schlecht"
        ? "text-rose-600 dark:text-rose-400"
        : "text-ink";
}

export type Kennzahl = {
  label: string;
  /** null heisst: gibt es nicht, und das wird gesagt. */
  wert: string | null;
  einheit?: string;
  notiz?: string | null;
  leerGrund?: string;
  /** Wort statt Zahl (kleiner gesetzt). */
  art?: "wort";
  ton?: Ton | null;
  /** Das "i" neben der Beschriftung — nur fuer hergeleitete Zahlen. */
  info?: ErklaerungText | null;
};

/** Mehr als sechs Zahlen nebeneinander sind keine Reihe mehr, sondern eine Tabelle. */
const MAX_SPALTEN = 6;

/**
 * Wo die Trennlinien einsetzen: genau ab der Breite, ab der alle n Zellen in
 * EINER Reihe stehen (n mal die Mindestbreite). Eine Linie am Anfang einer
 * zweiten Reihe zeigt eine Grenze, die es nicht gibt.
 *
 * Geschaltet wird ueber CSS-Variablen, nicht ueber Klassen: die Stufe haengt
 * von der Zellenzahl ab, und ein per Template gebautes `${stufe}border-l`
 * findet Tailwinds Scanner nie — die Regel entstuende gar nicht, und die
 * Linien fehlten lautlos. Deshalb steht hier jede Stufe ausgeschrieben.
 */
const LINIEN = {
  klein: [
    "",
    "@[15rem]/kz:[--kzl:1px] @[15rem]/kz:[--kzp:1rem] @[15rem]/kz:[--kzg:0px]",
    "@[22.5rem]/kz:[--kzl:1px] @[22.5rem]/kz:[--kzp:1rem] @[22.5rem]/kz:[--kzg:0px]",
    "@[30rem]/kz:[--kzl:1px] @[30rem]/kz:[--kzp:1rem] @[30rem]/kz:[--kzg:0px]",
    "@[37.5rem]/kz:[--kzl:1px] @[37.5rem]/kz:[--kzp:1rem] @[37.5rem]/kz:[--kzg:0px]",
    "@[45rem]/kz:[--kzl:1px] @[45rem]/kz:[--kzp:1rem] @[45rem]/kz:[--kzg:0px]",
  ],
  normal: [
    "",
    "@[18rem]/kz:[--kzl:1px] @[18rem]/kz:[--kzp:1.25rem] @[18rem]/kz:[--kzg:0px]",
    "@[27rem]/kz:[--kzl:1px] @[27rem]/kz:[--kzp:1.25rem] @[27rem]/kz:[--kzg:0px]",
    "@[36rem]/kz:[--kzl:1px] @[36rem]/kz:[--kzp:1.25rem] @[36rem]/kz:[--kzg:0px]",
    "@[45rem]/kz:[--kzl:1px] @[45rem]/kz:[--kzp:1.25rem] @[45rem]/kz:[--kzg:0px]",
    "@[54rem]/kz:[--kzl:1px] @[54rem]/kz:[--kzp:1.25rem] @[54rem]/kz:[--kzg:0px]",
  ],
} as const;

/**
 * Die Container-Stufen: ab welcher Breite wie viele Spalten hoechstens passen.
 * Abgeleitet aus der Mindestbreite einer Zelle (7.5rem klein, 9rem normal) —
 * dieselben Werte, die vorher in `minmax()` standen.
 *
 * Gemessen wird der CONTAINER, nicht das Fenster. Derselbe Block steht mal
 * ueber die volle Breite (Ernaehrung), mal in einer Drittel-Spalte (Heute);
 * an der Fensterbreite ist das nicht zu unterscheiden, und genau daran lag
 * der Fehler: bei 1024 px stand "Heute" mit 299 px Container trotzdem unter
 * derselben Regel wie ein 945 px breiter Block.
 */
const STUFEN = {
  klein:
    "[grid-template-columns:var(--kz-1)] [--kzb:var(--kzb-1)]" +
    " @[15rem]/kz:[grid-template-columns:var(--kz-2)] @[15rem]/kz:[--kzb:var(--kzb-2)]" +
    " @[22.5rem]/kz:[grid-template-columns:var(--kz-3)] @[22.5rem]/kz:[--kzb:var(--kzb-3)]" +
    " @[30rem]/kz:[grid-template-columns:var(--kz-4)] @[30rem]/kz:[--kzb:var(--kzb-4)]" +
    " @[37.5rem]/kz:[grid-template-columns:var(--kz-5)] @[37.5rem]/kz:[--kzb:var(--kzb-5)]" +
    " @[45rem]/kz:[grid-template-columns:var(--kz-6)] @[45rem]/kz:[--kzb:var(--kzb-6)]",
  normal:
    "[grid-template-columns:var(--kz-1)] [--kzb:var(--kzb-1)]" +
    " @[18rem]/kz:[grid-template-columns:var(--kz-2)] @[18rem]/kz:[--kzb:var(--kzb-2)]" +
    " @[27rem]/kz:[grid-template-columns:var(--kz-3)] @[27rem]/kz:[--kzb:var(--kzb-3)]" +
    " @[36rem]/kz:[grid-template-columns:var(--kz-4)] @[36rem]/kz:[--kzb:var(--kzb-4)]" +
    " @[45rem]/kz:[grid-template-columns:var(--kz-5)] @[45rem]/kz:[--kzb:var(--kzb-5)]" +
    " @[54rem]/kz:[grid-template-columns:var(--kz-6)] @[54rem]/kz:[--kzb:var(--kzb-6)]",
} as const;

/**
 * Eine Reihe von Kennzahlen — dieselbe Zelle wie in der Belegzeile des
 * Dashboards: Beschriftung, grosse Zahl mit Einheit, eine Notiz.
 *
 * Wie viele Spalten es werden, entscheidet die Zellenzahl zusammen mit der
 * Breite des Containers: so viele, wie ohne Rest aufgehen. Sobald alle in
 * eine Reihe passen, kommen die Trennlinien dazu.
 */
export function Kennzahlen({ zellen, klein = false }: { zellen: Kennzahl[]; klein?: boolean }) {
  const n = zellen.length;
  // Je Stufe die Spaltenzahl, die OHNE REST aufgeht. Das ist der Unterschied
  // zu `auto-fit`: das rechnet nur aus der Breite und weiss nichts von der
  // Zellenzahl — so entstand unter 1280 px auf jeder Breite mindestens eine
  // Zelle, die allein in einer neuen Reihe stand (gemeldet am 17.09.2026).
  const stufen = Array.from({ length: MAX_SPALTEN }, (_, i) => spaltenAufteilung(n, i + 1));
  const spalten = Object.fromEntries(
    stufen.flatMap((s, i) => [
      [`--kz-${i + 1}`, `repeat(${s.spalten}, minmax(0,1fr))`],
      // "1 / -1" heisst: ueber alle Spalten. Die Variable wird je Stufe
      // umgeschaltet, damit dieselbe Zelle nur dort spannt, wo es noetig ist.
      [`--kzb-${i + 1}`, s.ersteBreit ? "1 / -1" : "auto"],
    ]),
  ) as CSSProperties;
  // Linien nur, solange alle Zellen ueberhaupt in EINE Reihe passen.
  const linien = n > 1 && n <= MAX_SPALTEN ? LINIEN[klein ? "klein" : "normal"][n - 1] : "";

  return (
    // Der Container ist die Bezugsgroesse der Stufen oben — ohne ihn messen
    // die Regeln das Fenster, und dann trifft dieselbe Regel einen 945 px
    // breiten Block und eine 299 px schmale Drittel-Spalte.
    <div className="@container/kz">
      <dl
        style={spalten}
        className={[
          // Der Spaltenabstand weicht dort, wo die Trennlinie mit ihrem
          // Innenabstand seine Aufgabe uebernimmt.
          "grid gap-y-5 [column-gap:var(--kzg,1.25rem)]",
          klein ? STUFEN.klein : STUFEN.normal,
          linien,
        ].join(" ")}
      >
        {zellen.map((z, i) => (
          <div
            key={z.label}
            className={
              i === 0
                ? "[grid-column:var(--kzb,auto)] [padding-right:var(--kzp,0px)]"
                : "border-hairline [border-left-width:var(--kzl,0px)] [padding-left:var(--kzp,0px)]"
            }
          >
            <dt className="mb-1 text-[12.5px] text-muted">
              <MitErklaerung info={z.info} zu={z.label}>
                {z.label}
              </MitErklaerung>
            </dt>
            <dd>
              {z.wert != null ? (
                <span className="flex items-baseline gap-1">
                  <span
                    className={[
                      "font-[family-name:var(--font-display)] font-bold",
                      z.art === "wort" ? "text-[19px] leading-tight" : klein ? "tnum text-[22px] leading-none" : "tnum text-[26px] leading-none",
                      tonKlasse(z.ton),
                    ].join(" ")}
                  >
                    {z.wert}
                  </span>
                  {z.einheit ? <span className="text-[12.5px] text-muted">{z.einheit}</span> : null}
                </span>
              ) : (
                <span className="inline-block rounded-full border border-hairline px-2.5 py-1 text-[12px] text-muted">
                  {z.leerGrund ?? "Keine Daten"}
                </span>
              )}
              {z.notiz ? <span className="mt-1.5 block text-[12px] leading-snug text-muted">{z.notiz}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export type Farbe = "brand" | "brandLeicht" | "brandBlass" | "ink" | "muted" | "tick" | "amber" | "rose" | "sky";

/** Text-/Strichfarbe eines Diagramm-Elements — ueber currentColor, damit hell und dunkel aus den Tokens kommen. */
export function farbKlasse(f: Farbe | undefined): string {
  switch (f) {
    case "ink":
      return "text-ink";
    case "muted":
      return "text-muted";
    case "tick":
      return "text-tick";
    case "amber":
      return "text-amber-700 dark:text-amber-400";
    case "rose":
      return "text-rose-600 dark:text-rose-400";
    case "sky":
      return "text-sky-600 dark:text-sky-400";
    case "brandLeicht":
      return "text-brand opacity-50";
    // Die dritte Stufe derselben Akzentfarbe — fuer die dritte Sportart im
    // Wochenbalken (lib/sportreihe.ts), statt einer zweiten Farbe.
    case "brandBlass":
      return "text-brand opacity-25";
    default:
      return "text-brand";
  }
}

/** Legende: ein Farbtupfer und ein Wort, so oft wie noetig. */
export function Legende({ eintraege }: { eintraege: { farbe: Farbe; label: string; art?: "linie" | "punkt" | "balken" | "gestrichelt" }[] }) {
  return (
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
      {eintraege.map((e) => (
        <span key={e.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`inline-flex h-2.5 w-4 items-center ${farbKlasse(e.farbe)}`}>
            {e.art === "punkt" ? (
              <span className="mx-auto inline-block h-2 w-2 rounded-full bg-current" />
            ) : e.art === "balken" ? (
              <span className="inline-block h-2.5 w-full rounded-[2px] bg-current opacity-60" />
            ) : e.art === "gestrichelt" ? (
              <span className="inline-block w-full border-t-2 border-dashed border-current" />
            ) : (
              <span className="inline-block w-full border-t-2 border-current" />
            )}
          </span>
          {e.label}
        </span>
      ))}
    </p>
  );
}

/** Der ehrliche Leerzustand: sagt, was fehlt und woher es kaeme. */
export function Leer({ text }: { text: string }) {
  return <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">{text}</p>;
}
