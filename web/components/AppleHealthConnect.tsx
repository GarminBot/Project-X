"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { connectAppleHealthAction } from "@/lib/actions";
import { SYNC_APP_NAME } from "@/lib/syncAppLink";
import { syncAppLage, type SyncAppAblauf, type SyncAppStand } from "@/lib/syncAppStand";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { tonKlasse } from "@/components/analytics/klartext/Rahmen";

// Apple Health — EIN Weg: die eigene iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md).
//
// Bis zum 08.09.2026 standen hier drei Wege nebeneinander (Kurzbefehl, eine
// Drittanbieter-App, Sync-App), je mit Anleitung, Deep-Links und einer
// Selbstbau-Variante — rund 700 Zeilen, die der Athlet lesen musste, um den
// richtigen zu finden. Die App laeuft ("dies funktioniert perfekt"), also
// bleibt nur sie. Apple bietet fuer HealthKit keine Web-Schnittstelle; die
// App auf dem Geraet ist der einzige Weg, und dieser hier ist der gebaute.
//
// Der alte Ingest-Endpunkt bleibt serverseitig bestehen (eine noch laufende
// Kurzbefehl-Automation eines Bestandsathleten kommt weiter an), angeboten
// wird er nicht mehr. Kommt ueber ihn noch etwas, sagt die Karte das.

const KNOPF_VOLL =
  "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const KNOPF_LEISE =
  "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-60";
const AKTIONEN = "mt-2 flex flex-wrap items-center gap-x-3 gap-y-2";

/** Letzter Eingang am ALTEN Endpunkt (Kurzbefehl) — nur als Rueckfall, wenn die App nichts geliefert hat. */
export type AlterEingang = { wann: string; gespeichert?: number } | null;

/**
 * Drei Zustaende statt eines Schalters (11.09.2026).
 *
 * "einrichtung" ist der Zustand, den es vorher nicht gab und der den
 * gemeldeten Fehler ausgemacht hat: ein Kopplungs-Token ist ausgestellt, aber
 * die App hat sich nie gemeldet. Das ist NICHT verbunden — die Zeile bleibt
 * unten bei den weiteren Geraeten (siehe lib/verbindungsLage.ts).
 */
export type AppleZustand = "neu" | "einrichtung" | "verbunden";

/**
 * Die Frist des Beta-Builds — leise, solange sie fern ist, als Hinweis ab
 * zwei Wochen, als Gefahr, wenn sie um ist. Vorher stand das nur auf /admin.
 */
function Ablauf({ ablauf }: { ablauf: SyncAppAblauf | null }) {
  if (!ablauf) return null;
  if (ablauf.ton === "gut") return <p className="mt-1 text-[12px] text-faint">{ablauf.satz}</p>;
  return (
    <div className="mt-2">
      <Hinweis art={ablauf.ton === "schlecht" ? "gefahr" : "warnung"}>{ablauf.satz}</Hinweis>
    </div>
  );
}

function Stand({ syncApp, alterEingang }: { syncApp: SyncAppStand; alterEingang: AlterEingang }) {
  const lage = syncAppLage(syncApp);
  if (lage.ton === "gut") return <p className={`text-[13px] ${tonKlasse("gut")}`}>{lage.satz}</p>;
  if (lage.ton === "leer" && alterEingang) {
    // Ein Bestandsathlet, dessen Kurzbefehl noch laeuft: das ist kein
    // Defekt, aber auch nicht der Weg, der hier angeboten wird.
    return (
      <p className="text-[13px] text-muted">
        Daten kommen noch über den früheren Weg (Kurzbefehl) an — zuletzt {alterEingang.wann}
        {alterEingang.gespeichert != null ? ` (${alterEingang.gespeichert})` : ""}. Die Sync-App ersetzt ihn.
      </p>
    );
  }
  return <Hinweis art={lage.ton === "schlecht" ? "gefahr" : "warnung"}>{lage.satz}</Hinweis>;
}

export default function AppleHealthConnect({
  zustand,
  syncApp = null,
  alterEingang = null,
  ablauf = null,
}: {
  zustand: AppleZustand;
  /** Letzter Lauf der Sync-App, vom Server fertig gerechnet (lib/syncAppStand.ts). */
  syncApp?: SyncAppStand;
  alterEingang?: AlterEingang;
  /** Frist des laufenden Beta-Builds, vom Server gerechnet (lib/syncAppStand.ts syncAppAblauf). */
  ablauf?: SyncAppAblauf | null;
}) {
  const connected = zustand === "verbunden";
  const [result, formAction, pending] = useActionState(connectAppleHealthAction, null);
  const [kopiert, setKopiert] = useState(false);

  // Geraeteerkennung ohne Effekt (useSyncExternalStore mit `false` als
  // Server-Antwort, damit die erste Ausgabe beidseits gleich ist). iPadOS
  // meldet sich seit Version 13 als "Macintosh" — deshalb die Touch-Pruefung.
  const istApple = useSyncExternalStore(
    () => () => {},
    () => /iPhone|iPod|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
    () => false,
  );

  async function kopieren(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 2000);
    } catch {
      /* Zwischenablage gesperrt — der QR-Code steht ohnehin da. */
    }
  }

  if (result) {
    return (
      <div className="min-w-0 space-y-3 text-[13.5px] leading-snug text-muted">
        {/* KEIN "Verbunden" mehr an dieser Stelle: hier ist erst ein Schluessel
            ausgestellt. Verbunden ist Apple Health, sobald die App das erste
            Datenpaket schickt — bis dahin bleibt die Zeile unten stehen. */}
        <p className={`font-medium ${tonKlasse("gut")}`}>
          {zustand === "neu"
            ? "Drei Schritte — danach läuft es von selbst."
            : "Neuer Kopplungs-Code — der vorherige gilt nicht mehr."}
        </p>
        <ol className="list-decimal space-y-3 pl-5 marker:text-faint">
          <li>
            <strong className="text-ink">{SYNC_APP_NAME} installieren</strong>
            {result.testflightUrl ? (
              <div className={AKTIONEN}>
                <a href={result.testflightUrl} className={KNOPF_VOLL}>
                  Über TestFlight installieren
                </a>
              </div>
            ) : (
              <span> — der TestFlight-Link folgt, sobald die App bereitsteht.</span>
            )}
          </li>
          <li>
            <strong className="text-ink">Koppeln</strong>
            {istApple ? (
              <div className={AKTIONEN}>
                <a href={result.pairLink} className={KNOPF_VOLL}>
                  Auf diesem iPhone koppeln
                </a>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-3">
                {/* Das SVG stammt aus lib/syncAppQr.ts, nicht aus Nutzereingaben. */}
                <div
                  role="img"
                  aria-label="QR-Code zum Koppeln der Sync-App"
                  className="shrink-0 [&>svg]:h-[140px] [&>svg]:w-[140px]"
                  dangerouslySetInnerHTML={{ __html: result.qrSvg }}
                />
                <div className="min-w-0 flex-1 basis-[12rem]">
                  <p>Mit der iPhone-Kamera scannen — die App öffnet sich gekoppelt.</p>
                  <div className={AKTIONEN}>
                    <button type="button" onClick={() => kopieren(result.pairLink)} className={KNOPF_LEISE}>
                      {kopiert ? "Kopiert ✓" : "Kopplungs-Link kopieren"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </li>
          <li>
            In der App <strong className="text-ink">Alle aktivieren</strong> antippen. Ab dann liefert sie von
            selbst — auch Cronometer, wenn es in Apple Health schreibt.
          </li>
        </ol>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {connected && <Stand syncApp={syncApp} alterEingang={alterEingang} />}
      {connected && <Ablauf ablauf={ablauf} />}
      {zustand === "einrichtung" && (
        // Der Kopplungs-Code laesst sich nicht noch einmal zeigen — gespeichert
        // ist nur sein Hash, wie bei einem API-Schluessel. Wer die Seite
        // zwischendurch neu geladen hat, braucht deshalb einen neuen. Das
        // gehoert hingeschrieben, sonst sucht man den alten.
        <p className="text-[13px] leading-snug text-muted">
          Ein Kopplungs-Code ist ausgestellt, die App hat sich aber noch nie gemeldet. Der Code lässt sich aus
          Sicherheitsgründen nicht erneut anzeigen — hol dir einen neuen, der alte wird dabei ungültig.
        </p>
      )}
      <form action={formAction} className={zustand === "neu" ? undefined : "mt-2"}>
        <button type="submit" disabled={pending} className={zustand === "neu" ? KNOPF_VOLL : KNOPF_LEISE}>
          {/* "Einrichten" wie bei den anderen Wegen, die auf DIESER Seite
              weitergehen — im Unterschied zu "Anmelden ↗", das wegspringt. */}
          {pending ? "…" : zustand === "neu" ? "Einrichten" : zustand === "einrichtung" ? "Neuen Code anzeigen" : "Neu koppeln"}
        </button>
      </form>
    </div>
  );
}
