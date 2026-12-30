/**
 * Die letzten sieben Tage gegen die sieben davor.
 *
 * Oben der RHYTHMUS: ein Balken je Tag, so hoch wie die Minuten, gefaerbt
 * nach Sportart — und dahinter, als Umriss, derselbe Wochentag der Woche
 * davor. So sieht man auf einen Blick, ob die Woche voller oder leerer war,
 * und WO. Darunter die Verteilung auf die Sportarten als ein Band, dann die
 * fuenf Zahlen wie in der Belegzeile: gross, mit dem Vorwert und der
 * Differenz daneben. Haarlinien statt Karten, eine Akzentfarbe in Stufen.
 *
 * Reine Server-Komponente: die Einheiten stehen als title an den Balken und
 * als versteckte Liste — die Liste "Letzte Aktivitaeten" daneben nennt sie
 * ohnehin ausfuehrlich.
 */

import type { Wochenvergleich, VergleichTag } from "@/lib/wochenvergleich";
import { MitErklaerung } from "@/components/Erklaerung";
import GarminNennung from "@/components/GarminNennung";
import { dauerText } from "@/lib/zeitformat";

function kurzDatum(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

const WOCHENTAG = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
function wochentagKurz(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return WOCHENTAG[(d + 6) % 7];
}

/**
 * Eine Akzentfarbe in Stufen statt einer Palette: die eigene Sportart voll,
 * die zwei naechsten der Folge des Athleten (lib/sportreihe.ts) mittel, alles
 * andere leicht. Drei Stufen reichen, weil die Legende die Zuordnung nennt —
 * und weil die Seite nur EINE Farbe hat, die sie fuer Bedeutung ausgibt.
 * Bis zum 25.10.2026 war Laufen fest die volle Farbe, auch fuer Radfahrer.
 */
function familieFarbe(f: string | null, reihenfolge: readonly string[]): string {
  const rang = f ? reihenfolge.indexOf(f) : -1;
  if (rang === 0) return "var(--brand)";
  if (rang === 1 || rang === 2) return "color-mix(in srgb, var(--brand) 55%, transparent)";
  return "color-mix(in srgb, var(--brand) 28%, var(--tick))";
}

// Std/Min statt Dezimalstunde: "1.9 h" rechnet niemand im Kopf um.
const stunden = dauerText;

function tagText(t: VergleichTag): string {
  if (t.einheiten.length === 0) return `${wochentagKurz(t.date)} ${kurzDatum(t.date)}: keine Einheit`;
  return `${wochentagKurz(t.date)} ${kurzDatum(t.date)}: ${t.einheiten.map((e) => `${e.titel}, ${e.minuten} Min`).join("; ")}`;
}

export default function WochenvergleichZeile({ vergleich, nennung }: { vergleich: Wochenvergleich; /** Garmin als Quelle der Einheiten dahinter (lib/garminNennung.ts). */ nennung?: string | null }) {
  const maxMin = Math.max(30, ...vergleich.tage.map((t) => t.minuten), ...vergleich.vorherTage.map((t) => t.minuten));
  const gesamt = vergleich.sportAnteile.reduce((s, a) => s + a.minuten, 0);
  const gesamtVorher = vergleich.sportAnteileVorher.reduce((s, a) => s + a.minuten, 0);
  const H = 72;

  return (
    <section aria-labelledby="wochen-titel" className="rise rise-3 abschnitt">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="wochen-titel" className="abschnitt-titel">
            Letzte 7 Tage
          </h2>
          <GarminNennung text={nennung} className="mt-0.5" />
        </div>
        <p className="text-[11px] text-faint">
          {kurzDatum(vergleich.von)} bis {kurzDatum(vergleich.bis)} · gegen die 7 Tage davor
        </p>
      </div>

      {/* Der Rhythmus: ein Balken je Tag, der Umriss dahinter ist die Woche davor. */}
      <div className="grid grid-cols-7 gap-x-1.5" aria-hidden="true">
        {vergleich.tage.map((t, i) => {
          const vorher = vergleich.vorherTage[i];
          const istHeute = t.date === vergleich.bis;
          return (
            <div key={t.date} className="min-w-0" title={`${tagText(t)}\nWoche davor: ${tagText(vorher).replace(/^.*?: /, "")}`}>
              <div className="relative" style={{ height: H }}>
                {/* Woche davor als Umriss */}
                {vorher.minuten > 0 && (
                  <div
                    className="absolute inset-x-[10%] bottom-0 rounded-t-[3px] border border-b-0 border-dashed border-tick"
                    style={{ height: `${Math.max(2, (vorher.minuten / maxMin) * H)}px` }}
                  />
                )}
                {/* Diese Woche, nach Sportart gestapelt (laengste zuunterst) */}
                {t.minuten > 0 && (
                  <div className="absolute inset-x-[18%] bottom-0 flex flex-col-reverse overflow-hidden rounded-t-[3px]" style={{ height: `${Math.max(3, (t.minuten / maxMin) * H)}px` }}>
                    {[...t.einheiten]
                      .sort((a, b) => b.minuten - a.minuten)
                      .map((e, j) => (
                        <div
                          key={j}
                          style={{ flex: `${e.minuten} 0 0`, background: familieFarbe(e.familie, vergleich.reihenfolge), borderTop: j > 0 ? "1px solid var(--surface)" : undefined }}
                        />
                      ))}
                  </div>
                )}
              </div>
              <p className={["mt-1.5 truncate text-center text-[10.5px] font-medium uppercase tracking-[0.06em]", istHeute ? "text-ink" : "text-faint"].join(" ")}>
                {wochentagKurz(t.date)}
                {/* "heute" nur, wo Platz ist — auf dem Handy traegt die Farbe die Aussage */}
                {istHeute ? <span className="hidden sm:inline"> · heute</span> : null}
              </p>
              <p className="tnum truncate text-center text-[11px] text-muted">{t.minuten > 0 ? `${t.minuten} Min` : "—"}</p>
            </div>
          );
        })}
      </div>

      {/* Die Verteilung: ein Band, so breit wie die Woche. */}
      {gesamt > 0 && (
        <div className="mt-4">
          <div className="flex h-2 overflow-hidden rounded-full" aria-hidden="true">
            {vergleich.sportAnteile.map((a) => (
              <div key={a.label} style={{ width: `${(a.minuten / gesamt) * 100}%`, background: familieFarbe(a.familie, vergleich.reihenfolge) }} title={`${a.label}: ${stunden(a.minuten)}`} />
            ))}
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
            {vergleich.sportAnteile.map((a) => {
              const alt = vergleich.sportAnteileVorher.find((v) => v.label === a.label);
              return (
                <span key={a.label} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[2px]" style={{ background: familieFarbe(a.familie, vergleich.reihenfolge) }} />
                  <span className="text-ink">{a.label}</span>
                  <span className="tnum">
                    {stunden(a.minuten)} · {a.einheiten}×
                  </span>
                  <span className="tnum text-faint">{alt ? `war ${stunden(alt.minuten)}` : gesamtVorher > 0 ? "neu" : ""}</span>
                </span>
              );
            })}
            <span className="ml-auto flex items-center gap-1.5 text-faint">
              <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[2px] border border-dashed border-tick" /> Umriss: Woche davor
            </span>
          </p>
        </div>
      )}

      {/* Die Zahlen — wie in der Belegzeile, mit dem Vorwert daneben. */}
      {/* Sieben Spalten erst ab xl: bei 1024px (lg) sind es rund 65px je
          Spalte, und "war 1" der Trainingstage stiess in die 92 Min der
          laengsten Einheit. Darunter vier Spalten in zwei Zeilen, ohne
          Trennlinien — eine Linie am Zeilenanfang saehe aus wie ein Fehler. */}
      <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-5 border-t border-hairline pt-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 xl:gap-x-0">
        {vergleich.kennzahlen.map((k, i) => (
          <div key={k.label} className={i > 0 ? "xl:border-l xl:border-hairline xl:pl-4" : "xl:pr-4"}>
            <dt className="mb-1 text-[12px] text-muted">
              <MitErklaerung info={k.info} zu={k.label}>
                {k.label}
              </MitErklaerung>
            </dt>
            <dd>
              {k.wert != null ? (
                <span className="flex items-baseline gap-1">
                  <span className="tnum font-[family-name:var(--font-display)] text-[24px] font-bold leading-none text-ink">{k.wert}</span>
                  {k.einheit ? <span className="text-[12px] text-muted">{k.einheit}</span> : null}
                </span>
              ) : (
                <span className="tnum font-[family-name:var(--font-display)] text-[24px] font-bold leading-none text-faint">—</span>
              )}
              <span className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-[11.5px] leading-snug">
                {k.vorher ? <span className="text-muted">{k.vorher}</span> : k.wert == null ? <span className="text-faint">{k.leer ?? "kein Wert"}</span> : null}
                {k.delta && <span className={`tnum ${k.deltaTon === "gut" ? "text-emerald-700 dark:text-emerald-400" : "text-faint"}`}>{k.delta}</span>}
              </span>
            </dd>
          </div>
        ))}
        <div className="xl:border-l xl:border-hairline xl:pl-4">
          <dt className="mb-1 text-[12px] text-muted">Trainingstage</dt>
          <dd>
            <span className="flex items-baseline gap-1">
              <span className="tnum font-[family-name:var(--font-display)] text-[24px] font-bold leading-none text-ink">{vergleich.trainingstage}</span>
              <span className="text-[12px] text-muted">von 7</span>
            </span>
            {/* Umbruch ZWISCHEN Punkten und "war 6", nie mitten im Wort: bei
                sieben Spalten auf 2000px brach "war 6" intern um ("war" /
                "6"), weil der Text als Flex-Kind schrumpfen durfte. */}
            <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted">
              <span className="flex shrink-0 gap-[3px]" aria-hidden="true">
                {vergleich.tage.map((t) => (
                  <span
                    key={t.date}
                    className={["inline-block h-2 w-2 rounded-full", t.einheiten.length > 0 ? "bg-brand" : "border border-hairline"].join(" ")}
                  />
                ))}
              </span>
              <span className="whitespace-nowrap">war {vergleich.trainingstageVorher}</span>
            </span>
          </dd>
        </div>
        <div className="col-span-2 sm:col-span-3 lg:col-span-1 xl:border-l xl:border-hairline xl:pl-4">
          <dt className="mb-1 text-[12px] text-muted">Längste Einheit</dt>
          <dd>
            {vergleich.laengste ? (
              <>
                <span className="flex items-baseline gap-1">
                  <span className="tnum font-[family-name:var(--font-display)] text-[24px] font-bold leading-none text-ink">{vergleich.laengste.minuten}</span>
                  <span className="text-[12px] text-muted">Min</span>
                </span>
                <span className="mt-1.5 block truncate text-[11.5px] text-muted" title={vergleich.laengste.titel}>
                  {vergleich.laengste.titel} · {wochentagKurz(vergleich.laengste.date)}
                </span>
              </>
            ) : (
              <span className="tnum font-[family-name:var(--font-display)] text-[24px] font-bold leading-none text-faint">—</span>
            )}
          </dd>
        </div>
      </dl>

      {/* Die Tage als Text — fuer Vorleser und andere Programme. */}
      <ul className="sr-only">
        {vergleich.tage.map((t) => (
          <li key={t.date}>{tagText(t)}</li>
        ))}
        {vergleich.sportAnteile.map((a) => (
          <li key={a.label}>
            {a.label}: {stunden(a.minuten)}, {a.einheiten} {a.einheiten === 1 ? "Einheit" : "Einheiten"}
          </li>
        ))}
      </ul>
    </section>
  );
}

