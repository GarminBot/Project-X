"use client";

// «Deine Strava-Einheiten» auf /analytics — der einzige Ort, an dem die App
// Strava-Daten zeigt (lib/stravaGrenze.ts, 23.12.2026). Nur der Athlet selbst
// sieht sie: die letzten sieben Tage, je Einheit ein Link zurueck zu Strava und
// die Zeile, die Sniixx in die Beschreibung schreibt.
//
// ── WARUM GETRENNT VON «DIE EINHEITEN» ─────────────────────────────────────
//
// Stravas Policy 5.4 verbietet, Strava-Daten mit anderen zusammenzufuehren.
// Darum steht hier auch nichts Gerechnetes (keine Summe, keine Last) und kein
// Feld «Frage an den Coach»: es haette den Titel und die Werte in den Chat
// getragen. Statt dessen steht, wie man trotzdem eine Rueckmeldung bekommt
// (Auftrag Fynn, 23.12.2026) — vom Code geschrieben, nicht vom Modell.

import Link from "next/link";
import { useState } from "react";
import StravaBeschreibungBlock from "@/components/StravaBeschreibungBlock";
import { formatTempo } from "@/lib/analyticsShaping";
import { STRAVA_GRAFIK, STRAVA_ORANGE, VIEW_ON_STRAVA, stravaAktivitaetUrl } from "@/lib/stravaMarke";
import { datumPunkt } from "@/lib/svgChart";

export type StravaEinheit = {
  id: string;
  date: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  source: string;
  externalId: string | null;
};

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const tagText = (iso: string) => `${WOCHENTAG[new Date(iso + "T12:00:00Z").getUTCDay()]} ${datumPunkt(iso)}`;

export default function StravaEinheiten({ einheiten, uhrVerbunden }: { einheiten: StravaEinheit[]; uhrVerbunden: boolean }) {
  const [offen, setOffen] = useState<string | null>(null);

  return (
    <section aria-labelledby="strava-titel" className="abschnitt">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="strava-titel" className="abschnitt-titel scroll-mt-28">
          Deine Strava-Einheiten
        </h2>
        <span className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- Stravas SVG unveraendert aus public/strava, ohne Bildoptimierung */}
          <img src={STRAVA_GRAFIK.poweredHell.src} alt={STRAVA_GRAFIK.poweredHell.alt} width={138} height={14} className="block h-3.5 w-auto dark:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element -- dito, weisse Fassung */}
          <img src={STRAVA_GRAFIK.poweredDunkel.src} alt={STRAVA_GRAFIK.poweredDunkel.alt} width={138} height={14} className="hidden h-3.5 w-auto dark:block" />
        </span>
      </div>
      <p className="mb-3 max-w-[80ch] text-[13px] leading-snug text-muted">
        Die letzten sieben Tage. Nur du siehst sie: Dein Coach bekommt sie nicht, und in Plan und Auswertung zählen sie nicht mit.
      </p>

      {einheiten.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
          In den letzten sieben Tagen kam nichts von Strava.
        </p>
      ) : (
        <ol>
          {einheiten.map((a) => {
            const url = stravaAktivitaetUrl(a);
            const tempo = a.avgPaceMinPerKm != null && a.avgPaceMinPerKm > 0 ? formatTempo(a.avgPaceMinPerKm, a.type) : null;
            return (
              <li key={a.id} className="border-t border-hairline py-2 first:border-t-0">
                <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3">
                  <span className="tnum text-[11px] text-faint">{tagText(a.date)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-ink">{a.title}</span>
                    <span className="tnum block text-[12px] text-muted">
                      {a.durationMin} Min
                      {a.distanceKm > 0 ? ` · ${a.distanceKm.toFixed(1)} km` : ""}
                      {a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
                      {tempo ? ` · ${tempo}` : ""}
                    </span>
                    <button
                      type="button"
                      aria-expanded={offen === a.id}
                      onClick={() => setOffen(offen === a.id ? null : a.id)}
                      className="mt-1 text-[12px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
                    >
                      Zeile in der Beschreibung
                    </button>
                  </span>
                  {url && (
                    // Stravas Markenrichtlinien: genau dieser Text, als Link
                    // erkennbar (fett, unterstrichen, Strava-Orange).
                    <a href={url} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-[12px] font-semibold underline" style={{ color: STRAVA_ORANGE }}>
                      {VIEW_ON_STRAVA}
                    </a>
                  )}
                </div>
                {offen === a.id && <StravaBeschreibungBlock activityId={a.id} />}
              </li>
            );
          })}
        </ol>
      )}

      <div className="mt-4 rounded-[10px] bg-surface-2 px-4 py-3 text-[13px] leading-snug text-muted">
        <p className="font-medium text-ink">So bekommst du trotzdem eine Rückmeldung vom Coach</p>
        <ul className="mt-1.5 max-w-[80ch] list-disc space-y-1 pl-4">
          <li>
            {uhrVerbunden ? (
              <>Kommt die Einheit auch über deine verbundene Uhr, hat er sie schon. Fehlt sie dort, verbinde das Gerät, das sie aufzeichnet, </>
            ) : (
              <>Verbinde die Uhr, die deine Einheiten aufzeichnet, oder Apple Health </>
            )}
            <Link href="/verbindungen" className="text-brand underline underline-offset-2">
              unter Verbindungen
            </Link>
            .
          </li>
          <li>Fahrten auf dem Peloton: Füge in der Peloton-App Garmin Connect als verbundene App hinzu und erlaube das Senden. Dann kommen sie über Garmin.</li>
          <li>
            Oder sag ihm im{" "}
            <Link href="/coach" className="text-brand underline underline-offset-2">
              Chat
            </Link>
            , was du gemacht hast: Sportart, Dauer und wie anstrengend es war.
          </li>
        </ul>
      </div>
    </section>
  );
}
