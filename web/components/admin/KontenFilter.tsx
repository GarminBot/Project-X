"use client";

// Der Filter über der Kontenliste auf /admin (Fynn, 25.11.2026: „wenn es mehr
// werden verlier ich irgend wann den überblick … nur probezeit, nur abo,
// einrichtung nicht abgeschlossen etc, standart soll es auf probezeit sein“).
//
// Gerechnet wird auf dem Server (lib/adminUebersicht.ts: kontoGruppe,
// zaehleGruppen, startFilter). Die Zeilen kommen fertig gerendert, mit ihren
// Formularen; hier wird nur gewählt, welche davon dastehen. Ein Klick fragt
// den Server nicht, sonst lüde die Seite Kosten, Clubs und Einladungen bei
// jedem Knopf neu.
//
// Die Wahl steht in der Adresse (?zeige=abo), gesetzt mit
// history.replaceState: Next.js gleicht das mit useSearchParams ab, ohne die
// Seite neu zu laden, und legt keinen Schritt für „Zurück“ an. So bleibt die
// Wahl auch beim Neuladen stehen. Nach einer Aktion leitet der Server auf
// /admin?u=… um, ohne `zeige`; dann gilt der Start, den er mitgibt, also die
// Gruppe der eben geänderten Zeile.

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { KontoFilter, KontoGruppe } from "@/lib/adminUebersicht";

const PARAMETER = "zeige";

export default function KontenFilter({
  start,
  knoepfe,
  zeilen,
}: {
  /** Ohne Wahl in der Adresse: die Probezeit, oder die Gruppe der Zeile, die nach einer Änderung offen ist. */
  start: KontoFilter;
  knoepfe: readonly { wert: KontoFilter; label: string; leer: string; anzahl: number }[];
  zeilen: readonly { id: string; gruppe: KontoGruppe; inhalt: ReactNode }[];
}) {
  const inAdresse = useSearchParams().get(PARAMETER);
  const filter = knoepfe.find((k) => k.wert === inAdresse)?.wert ?? start;
  const sichtbar = filter === "alle" ? zeilen : zeilen.filter((z) => z.gruppe === filter);
  const leer = knoepfe.find((k) => k.wert === filter)?.leer;

  // Nur der Filter bleibt in der Adresse: eine Rückmeldung von vorhin
  // (?u=…&gespeichert=1) stünde sonst nach dem Neuladen wieder oben.
  const waehle = (wert: KontoFilter) => window.history.replaceState(null, "", `?${PARAMETER}=${wert}`);

  return (
    <>
      <div role="group" aria-label="Konten filtern" className="mb-1.5 flex flex-wrap gap-1.5">
        {knoepfe.map((k) => {
          const aktiv = k.wert === filter;
          return (
            <button
              key={k.wert}
              type="button"
              aria-pressed={aktiv}
              onClick={() => waehle(k.wert)}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                aktiv ? "border-[color:var(--brand-line)] bg-brand-tint font-semibold text-ink" : "border-hairline text-muted hover:border-rule hover:text-ink"
              }`}
            >
              {k.label}
              <span className={`tnum ${aktiv ? "text-ink" : "text-faint"}`}>{k.anzahl}</span>
            </button>
          );
        })}
      </div>
      {sichtbar.length === 0 ? (
        <p className="py-5 text-center text-[13px] text-muted">{leer}</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {sichtbar.map((z) => (
            <li key={z.id}>{z.inhalt}</li>
          ))}
        </ul>
      )}
    </>
  );
}
