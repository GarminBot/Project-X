"use client";

/**
 * Die Einheiten des Zeitraums als Liste — Haarlinien statt Karten, die
 * Quelle als Wort statt als Symbol. Ein Duplikat zweier Geraete steht als
 * eine Zeile mit beiden Quellen und laesst sich trennen (nur Anzeige, kein
 * Schreibzugriff).
 */

import { useState } from "react";
import { formatTempo, type ActivityLogGroup } from "@/lib/analyticsShaping";
import { datumPunkt } from "@/lib/svgChart";
import { quelleDerEinheit, quelleDerGruppe } from "@/lib/garminNennung";

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function tagText(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  return `${WOCHENTAG[d.getUTCDay()]} ${datumPunkt(iso)}`;
}

function tempoText(type: string, pace: number | null): string | null {
  if (pace == null || pace <= 0) return null;
  return formatTempo(pace, type);
}

export default function ActivityLogPanel({ groups, quelleImKopf = false }: { groups: ActivityLogGroup[]; /** Der Titel darueber nennt die Quelle schon fuer alle Zeilen (gemeinsameNennung). */ quelleImKopf?: boolean }) {
  const [getrennt, setGetrennt] = useState<Set<string>>(new Set());
  const [alle, setAlle] = useState(false);
  const sichtbar = alle ? groups : groups.slice(0, 20);

  if (groups.length === 0) return <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">Noch keine Einheiten.</p>;

  return (
    <div>
      <ol>
        {sichtbar.map((group) => {
          const key = group.activities.map((a) => a.id).join("-");
          const zusammen = group.sources.length > 1 && !getrennt.has(key);
          const zeilen = zusammen ? [group.activities[0]] : group.activities;
          return zeilen.map((a, i) => {
            const quelle = quelleImKopf ? null : zusammen ? quelleDerGruppe(group.activities) : quelleDerEinheit(a);
            return (
            <li key={`${key}-${a.id}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-hairline py-2 first:border-t-0">
              <span className="tnum text-[11px] text-faint">{i === 0 ? tagText(a.date) : ""}</span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium text-ink">{a.title}</span>
                <span className="tnum block text-[12px] text-muted">
                  {a.durationMin} Min
                  {a.distanceKm > 0 ? ` · ${a.distanceKm.toFixed(1)} km` : ""}
                  {a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
                  {tempoText(a.type, a.avgPaceMinPerKm) ? ` · ${tempoText(a.type, a.avgPaceMinPerKm)}` : ""}
                  {/* Auf dem Handy in der Zeile: rechts daneben liesse der
                      Geraetename dem Titel keinen Platz. */}
                  {quelle ? <span className="sm:hidden"> · {quelle}</span> : null}
                </span>
              </span>
              <span className="flex items-center gap-2 text-[11px] text-muted">
                {quelle ? <span className="hidden whitespace-nowrap sm:inline">{quelle}</span> : null}
                {group.sources.length > 1 && i === 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setGetrennt((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      })
                    }
                    className="rounded-full border border-hairline px-2 py-[2px] text-[10.5px] text-muted transition-colors hover:border-tick hover:text-ink"
                  >
                    {zusammen ? "trennen" : "zusammenführen"}
                  </button>
                ) : null}
              </span>
            </li>
            );
          });
        })}
      </ol>
      {groups.length > 20 ? (
        <button type="button" onClick={() => setAlle((v) => !v)} className="mt-3 text-[12.5px] text-brand underline underline-offset-2">
          {alle ? "Nur die letzten 20 zeigen" : `Alle ${groups.length} Einheiten zeigen`}
        </button>
      ) : null}
    </div>
  );
}
