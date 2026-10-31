"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { connectHealthConnectAction } from "@/lib/actions";
import { SYNC_APP_NAME } from "@/lib/syncAppLink";
import { type SyncAppStand } from "@/lib/syncAppStand";
import { hcLage } from "@/lib/healthConnect/stand";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { tonKlasse } from "@/components/analytics/klartext/Rahmen";

// Android (Health Connect) — dieselbe Sync-App wie auf dem iPhone, gekoppelt
// mit einem EIGENEN Code (lib/actions.ts connectHealthConnectAction). Der
// Aufbau folgt AppleHealthConnect: drei Schritte, Code nur einmal sichtbar,
// "einrichtung" solange die App sich nie gemeldet hat.

const KNOPF_VOLL = "knopf";
const KNOPF_LEISE = "knopf-zweit";
const AKTIONEN = "mt-2 flex flex-wrap items-center gap-x-3 gap-y-2";

export type HcZustand = "neu" | "einrichtung" | "verbunden";

function Stand({ syncApp }: { syncApp: SyncAppStand }) {
  const lage = hcLage(syncApp);
  if (lage.ton === "gut") return <p className={`text-[13px] ${tonKlasse("gut")}`}>{lage.satz}</p>;
  return <Hinweis art={lage.ton === "schlecht" ? "gefahr" : "warnung"}>{lage.satz}</Hinweis>;
}

export default function HealthConnectConnect({ zustand, syncApp = null }: { zustand: HcZustand; syncApp?: SyncAppStand }) {
  const connected = zustand === "verbunden";
  const [result, formAction, pending] = useActionState(connectHealthConnectAction, null);
  const [kopiert, setKopiert] = useState(false);

  // Geraeteerkennung ohne Effekt, mit `false` als Server-Antwort (wie bei
  // Apple Health): auf dem Android-Telefon selbst ist der Knopf der Weg, am
  // Laptop der QR-Code.
  const istAndroid = useSyncExternalStore(
    () => () => {},
    () => /Android/i.test(navigator.userAgent),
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
        <p className={`font-medium ${tonKlasse("gut")}`}>
          {zustand === "neu" ? "Drei Schritte — danach läuft es von selbst." : "Neuer Kopplungs-Code — der vorherige gilt nicht mehr."}
        </p>
        <ol className="list-decimal space-y-3 pl-5 marker:text-faint">
          <li>
            <strong className="text-ink">{SYNC_APP_NAME} für Android installieren</strong>
            {result.installUrl ? (
              <div className={AKTIONEN}>
                <a href={result.installUrl} className={KNOPF_VOLL}>
                  App installieren
                </a>
              </div>
            ) : (
              <span> — die Android-App folgt, sobald sie bereitsteht.</span>
            )}
          </li>
          <li>
            <strong className="text-ink">Koppeln</strong>
            {istAndroid ? (
              <div className={AKTIONEN}>
                <a href={result.pairLink} className={KNOPF_VOLL}>
                  Auf diesem Handy koppeln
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
                  <p>
                    Am einfachsten öffnest du diese Seite auf dem Android-Handy und tippst dort auf „Auf diesem Handy
                    koppeln“. Oder den Link kopieren und in der App bei „Link einfügen“ eintragen.
                  </p>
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
            In der App <strong className="text-ink">Alle freigeben</strong> antippen und in Health Connect bestätigen. Ab
            dann liefert sie von selbst — was Samsung Health, Zepp, Mi Fitness oder Fitbit dort ablegen.
          </li>
        </ol>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {connected && <Stand syncApp={syncApp} />}
      {zustand === "einrichtung" && (
        <p className="text-[13px] leading-snug text-muted">
          Ein Kopplungs-Code ist ausgestellt, die App hat sich aber noch nie gemeldet. Der Code lässt sich aus
          Sicherheitsgründen nicht erneut anzeigen — hol dir einen neuen, der alte wird dabei ungültig.
        </p>
      )}
      <form action={formAction} className={zustand === "neu" ? undefined : "mt-2"}>
        <button type="submit" disabled={pending} className={KNOPF_LEISE}>
          {pending ? "…" : zustand === "neu" ? "Einrichten" : zustand === "einrichtung" ? "Neuen Code anzeigen" : "Neu koppeln"}
        </button>
      </form>
    </div>
  );
}
