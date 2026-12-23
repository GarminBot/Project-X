/**
 * Die wiederkehrenden Bauteile der Klartext-Sprache.
 *
 * Zwei Regeln halten sie zusammen:
 *  1. Eine Messung sieht IMMER gleich aus — Ziffern gleicher Breite, ein
 *     Balken mit beschrifteten Enden, die Zahl gross daneben. Wer eine Zahl
 *     sieht, weiss sofort, woran sie gemessen ist.
 *  2. Was fehlt, bleibt sichtbar leer und sagt WARUM. Ein geschaetzter Wert an
 *     der Stelle einer Messung waere die teuerste Luege, die diese App
 *     erzaehlen koennte.
 */

import type { CSSProperties, ReactNode } from "react";
import { MitErklaerung, type ErklaerungText } from "@/components/Erklaerung";
import GarminNennung from "@/components/GarminNennung";
import { lgSpalten } from "@/lib/belegAuswahl";

/**
 * Ein waagrechter Messbalken mit beschrifteten Enden und der Zahl daneben.
 *
 * Nur die ENDEN tragen Zahlen. Ein voll beschriftetes Raster wuerde die eine
 * Zahl, um die es geht, in Rauschen ertraenken.
 */
export function Skala({
  wert,
  min,
  max,
  anzeige,
  linksLabel,
  rechtsLabel,
  titel,
  hinweis,
  info,
}: {
  wert: number | null;
  min: number;
  max: number;
  /** Was als grosse Zahl links steht. Ohne Angabe der gerundete Wert. */
  anzeige?: string;
  linksLabel: string;
  rechtsLabel: string;
  titel: string;
  hinweis?: ReactNode;
  /** Das "i" neben dem Titel: wie der Wert entsteht. */
  info?: ErklaerungText | null;
}) {
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-[13px] font-medium text-ink">
          <MitErklaerung info={info} zu={titel}>
            {titel}
          </MitErklaerung>
        </span>
        {hinweis ? <span className="text-[13px] text-muted">{hinweis}</span> : null}
      </div>
      <SkalaBalken wert={wert} min={min} max={max} anzeige={anzeige} linksLabel={linksLabel} rechtsLabel={rechtsLabel} titel={titel} />
    </div>
  );
}

/**
 * Der Balken der Skala OHNE Titelzeile — fuer Stellen, die Titel und Balken
 * in getrennte Zeilen eines geteilten Rasters legen (die drei Urteile auf
 * /analytics stehen so auf einer Hoehe). Skala oben ist nur Titel + dieser
 * Balken; es gibt ihn genau einmal.
 */
export function SkalaBalken({
  wert,
  min,
  max,
  anzeige,
  linksLabel,
  rechtsLabel,
  titel,
  leerText = "Kein Wert",
}: {
  wert: number | null;
  min: number;
  max: number;
  anzeige?: string;
  linksLabel: string;
  rechtsLabel: string;
  /** Fuer Vorleser (aria-label des Messbalkens). */
  titel: string;
  /** Was ohne Wert dasteht (Vorgabe "Kein Wert"; die Load Ratio ohne tragfaehige Grundlast: "—"). */
  leerText?: string;
}) {
  const spanne = Math.max(1e-9, max - min);
  const anteil = wert == null ? null : Math.min(1, Math.max(0, (wert - min) / spanne));

  return (
    <div>

      {/* ── DER BALKEN ────────────────────────────────────────────────────
          Vorher stand hier nur eine Haarlinie mit einer 2px-Marke — richtig
          fuer eine Messkante, aber zu leise fuer die Zahl, die die Seite
          traegt. Jetzt eine Spur mit Fuellung: derselbe Messcharakter (die
          Teilstriche bleiben, die Enden tragen weiterhin die einzigen Zahlen),
          nur sichtbar.

          Die Zahl steht LINKS und gross, nicht ueber der Marke: sie ist der
          Wert, nicht eine Beschriftung der Position. */}
      <div className="flex items-center gap-3">
        {anteil != null ? (
          <span className="tnum shrink-0 font-[family-name:var(--font-display)] text-[30px] font-bold leading-none text-ink">
            {anzeige ?? Math.round(wert as number)}
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-hairline px-2.5 py-1 text-[12px] text-muted">
            {leerText}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {/* Der Balken traegt seinen Wert auch fuer Vorleser — vorher stand
              dort nur die nackte Zahl ohne Bezug zur Spanne. */}
          <div
            role={anteil == null ? undefined : "meter"}
            aria-label={titel}
            aria-valuenow={anteil == null ? undefined : Math.round(wert as number)}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuetext={anteil == null ? undefined : `${anzeige ?? Math.round(wert as number)} von ${max}`}
            className="relative h-[0.7rem] overflow-hidden rounded-full bg-surface-2"
          >
            {anteil != null && (
              // Keine Bewegung: Bausteine ist eine Server Component ohne
              // Zustand, die Breite steht beim ersten Rendern fest — eine
              // transition koennte hier nie feuern.
              <span
                style={{ width: `${Math.max(1.5, anteil * 100)}%` }}
                // Tinte statt Signalrot (25.09.2026): Rot heisst in der App
                // "Achtung" — ein roter Balken bei Bereitschaft 96 hiesse das
                // Gegenteil von dem, was er misst.
                className="absolute inset-y-0 left-0 rounded-full bg-ink"
              />
            )}
            {/* Teilstriche AUF dem Balken. Innerhalb der Fuellung hell, davor
                dunkel — sonst verschwaende die Skala im Akzent. */}
            {Array.from({ length: 9 }, (_, i) => {
              const p = ((i + 1) / 10) * 100;
              const drin = anteil != null && p < anteil * 100 - 1;
              return (
                <span
                  key={i}
                  style={{ left: `${p}%` }}
                  className={`absolute inset-y-0 w-px ${
                    drin ? "bg-[color:var(--background)] opacity-45" : "bg-tick"
                  }`}
                />
              );
            })}
          </div>
          <div className="mt-1 flex justify-between">
            <span className="tnum text-[10px] text-faint">{linksLabel}</span>
            <span className="tnum text-[10px] text-faint">{rechtsLabel}</span>
          </div>
        </div>
      </div>

      {anteil == null && (
        <p className="mt-1 text-[13px] text-muted">Sobald ein Wert vorliegt, steht er hier.</p>
      )}
    </div>
  );
}

export type BelegZelle = {
  label: string;
  /** Der Messwert. null heisst: es gibt ihn nicht, und das wird gesagt. */
  wert: string | null;
  einheit?: string;
  /** Woher der Wert kommt, wie alt er ist, welche Einheit — eine Zeile. */
  notiz?: string | null;
  /** Steht statt des Werts, wenn er fehlt. Sagt WARUM, nicht nur DASS. */
  leerGrund?: string;
  /**
   * "wort": der Wert ist ein Wort, keine Zahl ("Formerhalt"). Er wird kleiner
   * gesetzt — zehn Buchstaben in der Zahlen-Groesse sprengen die Zelle.
   */
  art?: "wort";
  /**
   * Faerbung fuer ein URTEIL (Trainingsstatus, die Einordnung der Load Ratio)
   * — nie fuer einen nackten Messwert wie Puls oder Schlaf: der hat kein
   * Gut oder Schlecht, erst der Vergleich mit einer Norm hat eines.
   */
  ton?: "gut" | "warn" | "schlecht";
  /** Das "i" neben der Beschriftung — nur fuer hergeleitete Zahlen, nie fuer Messwerte. */
  info?: ErklaerungText | null;
  /** Rang und Entbehrlichkeit fuer die Auswahl — siehe lib/belegAuswahl.ts. */
  rang?: number;
  entbehrlich?: boolean;
};

/**
 * Die Belegzeile: woraus das Urteil oben entstanden ist.
 *
 * Bewusst KEINE Karten mit Raendern. Haarlinien zwischen den Zellen tragen
 * dieselbe Gruppierung und lassen den Zahlen die Buehne.
 */
export function BelegZeile({ titel, zellen, nennung }: { titel: string; zellen: BelegZelle[]; /** Garmin als Quelle der Zahlen (lib/garminNennung.ts). */ nennung?: string | null }) {
  const spalten = Math.max(1, zellen.length);
  const spaltenLg = lgSpalten(zellen.length);
  return (
    <section aria-labelledby="belege-titel" className="rise rise-3 abschnitt">
      <div className="mb-3">
        <h2 id="belege-titel" className="abschnitt-titel">
          {titel}
        </h2>
        <GarminNennung text={nennung} className="mt-0.5" />
      </div>
      {/* DIE SPALTENZAHL FOLGT DER ZELLENZAHL, nicht der Fensterbreite.
          Vorher stand hier auto-fit mit einer Mindestbreite von 9rem: wie
          viele Spalten daraus wurden, entschied das Fenster — und bei neun
          Zellen und acht Spalten stand die neunte allein in einer zweiten
          Reihe (gemeldet am 17.09.2026). Eine einsame Zelle unter acht sieht
          aus wie ein Fehler, nicht wie eine Zahl.

          Ab xl (1280px) EINE Reihe. Darunter zwei AUSGEGLICHENE Reihen statt
          einer vollen und einem Rest: bei 1024px waeren acht Spalten 118px
          breit, und "Trainingsstatus" lief dort nachweislich aus der Zelle.
          Wie viele Zellen es ueberhaupt gibt, deckelt lib/belegAuswahl.ts.

          Die Variablen tragen den GANZEN Wert, nicht nur die Zahl: repeat()
          mit einer Variablen als Anzahl ist nicht ueberall zuverlaessig. */}
      <dl
        style={
          {
            "--beleg-spalten": `repeat(${spalten}, minmax(0,1fr))`,
            "--beleg-spalten-lg": `repeat(${spaltenLg}, minmax(0,1fr))`,
          } as CSSProperties
        }
        className="grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-3 lg:[grid-template-columns:var(--beleg-spalten-lg)] xl:gap-x-0 xl:[grid-template-columns:var(--beleg-spalten)]"
      >
        {zellen.map((z, i) => (
          <div
            key={z.label}
            // Trennlinien erst, wenn es EINE Reihe ist: in zwei Reihen saesse
            // sonst am Anfang der zweiten eine Linie mitten im Nichts.
            className={i > 0 ? "xl:border-l xl:border-hairline xl:pl-5" : "xl:pr-5"}
          >
            <dt className="mb-1 text-[12.5px] text-muted">
              <MitErklaerung info={z.info} zu={z.label}>
                {z.label}
              </MitErklaerung>
            </dt>
            <dd>
              {z.wert != null ? (
                <span className="flex flex-wrap items-baseline gap-x-1">
                  <span
                    className={[
                      "font-[family-name:var(--font-display)] font-bold",
                      z.art === "wort" ? "text-[19px] leading-tight" : "tnum text-[26px] leading-none",
                      z.ton === "gut"
                        ? "text-emerald-700 dark:text-emerald-400"
                        : z.ton === "warn"
                          ? "text-amber-700 dark:text-amber-400"
                          : z.ton === "schlecht"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-ink",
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
    </section>
  );
}

/**
 * Ein Hinweis, der etwas verlangt oder warnt. Kein Kasten mit Farbfläche:
 * ein Steg links, sonst nichts. Die Semantikfarben (Warnung, Gefahr) bleiben
 * strikt von der Personenfarbe getrennt.
 */
export function Hinweis({
  art = "info",
  children,
}: {
  art?: "info" | "warnung" | "gefahr";
  children: ReactNode;
}) {
  const steg =
    art === "gefahr"
      ? "border-rose-500/70"
      : art === "warnung"
        ? "border-amber-500/70"
        : "border-brand/60";
  return (
    <p className={`border-l-2 ${steg} py-0.5 pl-3 text-[13.5px] leading-relaxed text-muted`}>{children}</p>
  );
}
