"use client";

import { useState, useTransition } from "react";
import { StreckeAufUhr } from "@/components/StreckeAufUhr";
import SubmitButton from "@/components/SubmitButton";
import { deleteRaceCourseAction, sendeRennstreckeAction, uploadRaceCourseAction } from "@/lib/actions";
import { MAX_ZEICHEN, parseGpxPunkte, verdichte, type Streckenprofil } from "@/lib/gpx";
import type { WettkampfEckdaten } from "@/db/schema";

function hostVon(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Eckdaten der Strecke mit Herkunft (AUFTRAG-STRECKE-UND-HOEHENMETER.md,
 * Phase 2). Die offizielle Zahl steht vorn: sie ist die, die der Athlet vom
 * Veranstalter kennt — die aus der Datei gerechneten Hoehenmeter liegen
 * absichtlich etwas darunter.
 */
function EckdatenZeile({ e }: { e: WettkampfEckdaten }) {
  const zahl = (n: number) => n.toLocaleString("de-CH", { maximumFractionDigits: 1 });
  const teile = [
    e.distanzKm != null ? `${zahl(e.distanzKm)} km` : null,
    e.hmAuf != null ? `${zahl(e.hmAuf)} Hm auf` : null,
    e.hmAb != null ? `${zahl(e.hmAb)} Hm ab` : null,
    e.hoechsterPunktM != null ? `höchster Punkt ${zahl(e.hoechsterPunktM)} m` : null,
  ].filter(Boolean);
  if (teile.length === 0) return null;
  const herkunft = e.herkunft === "athlet" ? "deine Angabe" : e.url ? `laut ${hostVon(e.url)}` : "laut Veranstalter";
  return (
    <p className="mt-1 text-muted">
      {e.herkunft === "athlet" ? "Eckdaten" : "Offiziell"}: {teile.join(" · ")} <span className="text-faint">({herkunft})</span>
    </p>
  );
}

/** Wie die letzte Suche ausging — nur, wenn es dem Athleten etwas sagt. */
function SuchStand({ e }: { e: WettkampfEckdaten }) {
  const s = e.suche;
  if (!s || s.ergebnis === "gespeichert") return null;
  if (s.ergebnis === "laeuft") return <p className="mt-1 text-faint">Ich suche gerade die offizielle Strecke …</p>;
  if (s.ergebnis === "nur_eckdaten") {
    return <p className="mt-1 text-faint">Keine Streckendatei gefunden, die ich prüfen kann — nur die Eckdaten.</p>;
  }
  return <p className="mt-1 text-amber-700 dark:text-amber-400">Streckensuche: {s.hinweis ?? "nichts Passendes gefunden."}</p>;
}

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
export function CourseUpload({
  raceId,
  profil,
  eckdaten,
  aufUhr = false,
}: {
  raceId: string;
  profil?: Streckenprofil | null;
  eckdaten?: WettkampfEckdaten | null;
  /** «Strecke auf die Uhr» anbieten (streckenMoeglich, lib/garminWeg.ts). */
  aufUhr?: boolean;
}) {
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
      <div className="mt-2 rounded-[10px] border border-hairline bg-surface-2 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            📈 Strecke hinterlegt: <strong>{(profil.distanzM / 1000).toFixed(2)} km</strong>
            {profil.hatHoehen ? (
              <>
                {" "}
                · {profil.hmAuf} Hm auf / {profil.hmAb} Hm ab{" "}
                <span className="text-faint">(Schwelle {profil.schwelleM} m, Raster {profil.rasterM} m)</span>
              </>
            ) : (
              <span className="text-amber-700 dark:text-amber-400"> · ohne Hoehendaten</span>
            )}
          </span>
          <form
            action={async () => {
              const hinweis = await deleteRaceCourseAction(raceId);
              setMeldung(hinweis ? { ok: false, text: hinweis } : null);
            }}
          >
            <SubmitButton className="text-faint underline hover:text-rose-500" pendingText="Wird entfernt…">
              Strecke entfernen
            </SubmitButton>
          </form>
        </div>
        {profil.fundort ? (
          <p className="mt-1 text-muted">
            Selbst geholt von{" "}
            <a href={profil.fundort.seite} target="_blank" rel="noopener noreferrer" className="underline decoration-hairline underline-offset-[3px] hover:text-brand">
              {hostVon(profil.fundort.seite)}
            </a>
            {profil.fundort.jahr != null ? ` · Datei von ${profil.fundort.jahr}` : ""}
            {profil.fundort.variante ? ` · ${profil.fundort.variante}-Variante` : ""}
          </p>
        ) : null}
        {eckdaten ? <EckdatenZeile e={eckdaten} /> : null}
        {profil.hatHoehen && profil.segmente.length > 1 && (
          <p className="mt-1 text-muted">
            {profil.segmente.filter((s) => s.klasse === "anstieg").length} Anstieg(e),{" "}
            {profil.essFenster.length} Ess-Fenster für die Verpflegung.
          </p>
        )}
        {profil.unsicher && (
          <p className="mt-1 text-amber-700 dark:text-amber-400">
            ⚠️ Das Höhenprofil ist verrauscht — die Abschnittsangaben sind grobe Richtwerte.
          </p>
        )}
        {aufUhr && <StreckeAufUhr senden={() => sendeRennstreckeAction(raceId)} />}
      </div>
    );
  }

  return (
    <div className="mt-2 text-xs">
      {eckdaten ? <EckdatenZeile e={eckdaten} /> : null}
      {eckdaten ? <SuchStand e={eckdaten} /> : null}
      <label className="inline-flex cursor-pointer items-center gap-2 text-faint underline hover:text-brand">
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
      <p className="mt-1 text-faint">
        Damit plane ich Verpflegung <em>vor</em> den Anstiegen statt mittendrin und gebe dir Zielpaces je Abschnitt.
      </p>
      {meldung && (
        <p className={`mt-1 ${meldung.ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
          {meldung.text}
        </p>
      )}
    </div>
  );
}
