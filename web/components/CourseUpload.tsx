"use client";

import { useState, useTransition } from "react";
import { deleteRaceCourseAction, uploadRaceCourseAction } from "@/lib/actions";
import { MAX_ZEICHEN, parseGpxPunkte, verdichte, type Streckenprofil } from "@/lib/gpx";

/**
 * Streckenprofil zu einem Wettkampf hinterlegen (Abschnitt 13.5 / 7.3).
 *
 * WARUM DIE DATEI HIER GELESEN WIRD und nicht auf dem Server: eine
 * Marathon-Aufzeichnung mit 40'000 Trackpoints ist rund 3.5 MB. Vercel deckelt
 * den Anfragekoerper bei etwa 4.5 MB, und diese Grenze laesst sich nicht
 * konfigurieren — ein Upload waere damit ein Gluecksspiel mit einem
 * unverstaendlichen Plattformfehler als Verlierer. lib/gpx.ts ist deshalb
 * bewusst abhaengigkeitsfrei und laeuft auf beiden Seiten: der Browser liest
 * die Datei und schickt nur die ausgeduennte Punktfolge (rund 5'000 statt
 * 40'000 Punkte), der Server rechnet daraus das Profil und prueft die Punkte
 * dabei selbst nach.
 */
export function CourseUpload({ raceId, profil }: { raceId: string; profil?: Streckenprofil | null }) {
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [pending, startTransition] = useTransition();

  async function verarbeite(datei: File) {
    setMeldung(null);
    setLaeuft(true);
    try {
      if (datei.size > MAX_ZEICHEN) {
        setMeldung({ ok: false, text: `Die Datei ist groesser als ${Math.round(MAX_ZEICHEN / 1_000_000)} MB.` });
        return;
      }
      const text = await datei.text();
      const gelesen = parseGpxPunkte(text);
      if (!gelesen.ok) {
        setMeldung({ ok: false, text: gelesen.text });
        return;
      }
      // 8 m Abstand: das Gelaende ist um Groessenordnungen groeber, es geht
      // nichts verloren — aber die Uebertragung schrumpft um Faktor 8.
      const schlank = verdichte(gelesen.punkte, 8).map((p) => ({
        lat: Math.round(p.lat * 1e6) / 1e6,
        lon: Math.round(p.lon * 1e6) / 1e6,
        ele: p.ele === null ? null : Math.round(p.ele * 10) / 10,
      }));
      const ergebnis = await uploadRaceCourseAction(raceId, datei.name, schlank);
      setMeldung(ergebnis);
    } catch (err) {
      setMeldung({ ok: false, text: `Die Datei konnte nicht gelesen werden: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setLaeuft(false);
    }
  }

  if (profil) {
    return (
      <div className="mt-2 rounded-xl border border-surface-border bg-surface-muted px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            📈 Strecke hinterlegt: <strong>{(profil.distanzM / 1000).toFixed(2)} km</strong>
            {profil.hatHoehen ? (
              <>
                {" "}
                · {profil.hmAuf} Hm auf / {profil.hmAb} Hm ab{" "}
                <span className="text-zinc-500">(Schwelle {profil.schwelleM} m, Raster {profil.rasterM} m)</span>
              </>
            ) : (
              <span className="text-amber-700 dark:text-amber-400"> · ohne Hoehendaten</span>
            )}
          </span>
          <form action={deleteRaceCourseAction.bind(null, raceId)}>
            <button type="submit" className="text-zinc-400 underline hover:text-rose-500">
              Strecke entfernen
            </button>
          </form>
        </div>
        {profil.hatHoehen && profil.segmente.length > 1 && (
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">
            {profil.segmente.filter((s) => s.klasse === "anstieg").length} Anstieg(e),{" "}
            {profil.essFenster.length} Ess-Fenster für die Verpflegung.
          </p>
        )}
        {profil.unsicher && (
          <p className="mt-1 text-amber-700 dark:text-amber-400">
            ⚠️ Das Höhenprofil ist verrauscht — die Abschnittsangaben sind grobe Richtwerte.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2 text-xs">
      <label className="inline-flex cursor-pointer items-center gap-2 text-zinc-500 underline hover:text-brand">
        <input
          type="file"
          accept=".gpx,application/gpx+xml,application/xml,text/xml"
          className="hidden"
          disabled={laeuft || pending}
          onChange={(e) => {
            const datei = e.target.files?.[0];
            e.target.value = "";
            if (datei) startTransition(() => void verarbeite(datei));
          }}
        />
        {laeuft || pending ? "Strecke wird gelesen…" : "📈 Streckendatei (GPX) hinterlegen"}
      </label>
      <p className="mt-1 text-zinc-500">
        Damit plane ich Verpflegung <em>vor</em> den Anstiegen statt mittendrin und gebe dir Zielpaces je Abschnitt.
      </p>
      {meldung && (
        <p className={`mt-1 ${meldung.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
          {meldung.text}
        </p>
      )}
    </div>
  );
}
