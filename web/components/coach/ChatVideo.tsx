"use client";

/**
 * Ein Video, das der Coach an seine Antwort gehaengt hat (23.11.2026,
 * find_exercise_video in lib/uebungVideoTool.ts).
 *
 * DIESELBE ZUSAGE WIE AUF /plan (components/plan/UebungVideo.tsx): bis zum
 * Tippen auf "Video laden" geht keine Anfrage an YouTube, auch kein
 * Vorschaubild. Die Einwilligung gilt je Video-ID; "künftig nicht mehr
 * fragen" ist dieselbe Einstellung wie auf dem Plan (nur dieser Browser) und
 * bringt die Vorschaubilder mit. Den Zustand haelt der Chat
 * (components/CoachChat.tsx) — so spielt immer hoechstens ein Video.
 */

import { VideoFlaeche } from "@/components/plan/UebungVideo";
import type { ChatVideo as ChatVideoDaten } from "@/lib/chatMarker";
import { videoAdresse, vorschauAdresse } from "@/lib/uebungVideos";

const LINK = "underline decoration-hairline underline-offset-[3px] hover:text-ink";

export default function ChatVideo({
  video,
  offen,
  umschalten,
  gemerkt,
  darfSpielen,
  erlauben,
  nachfragen,
}: {
  video: ChatVideoDaten;
  offen: boolean;
  umschalten: () => void;
  /** "Künftig nicht mehr fragen" — dann duerfen die Vorschaubilder laden. */
  gemerkt: boolean;
  /** Einwilligung fuer GENAU dieses Video (einmalig oder gemerkt). */
  darfSpielen: boolean;
  /** `merken`: künftig ohne Nachfrage (nur dieser Browser). */
  erlauben: (merken: boolean) => void;
  /** Die gemerkte Einwilligung zuruecknehmen. */
  nachfragen: () => void;
}) {
  return (
    <div className="w-full rounded-[16px] border border-hairline bg-surface-2 p-2">
      <button
        type="button"
        onClick={umschalten}
        aria-expanded={offen}
        aria-label={`${offen ? "Video schliessen" : "Video ansehen"}: ${video.titel}`}
        className="flex w-full items-center gap-3 rounded-[10px] text-left transition-colors hover:text-ink"
      >
        <span className="relative grid h-[54px] w-[96px] shrink-0 place-items-center overflow-hidden rounded-[10px] border border-hairline bg-surface text-muted">
          {gemerkt ? (
            // Erst nach der Einwilligung: das Vorschaubild kommt von Google.
            // eslint-disable-next-line @next/next/no-img-element -- fremde Adresse, bewusst ohne Next-Bildoptimierung (die wuerde es ueber unseren Server holen)
            <img src={vorschauAdresse(video.id)} alt="" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="absolute inset-0 h-full w-full object-cover" />
          ) : null}
          <span
            aria-hidden="true"
            className={[
              "relative grid h-7 w-7 place-items-center rounded-full",
              gemerkt ? "bg-black/60 text-white" : "bg-surface-2 text-ink ring-1 ring-inset ring-hairline",
            ].join(" ")}
          >
            {offen ? (
              <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M2 2l6 6M8 2l-6 6" />
              </svg>
            ) : (
              <svg viewBox="0 0 10 10" className="ml-[2px] h-2.5 w-2.5" fill="currentColor">
                <path d="M2 1.2v7.6L8.6 5z" />
              </svg>
            )}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink">{video.titel}</span>
          <span className="mt-0.5 flex min-w-0 gap-1 text-[11.5px] text-muted">
            {/* Ehrlich wie auf /plan: ein Suchtreffer ist kein ausgesuchtes
                Video. Vorne und nie gekuerzt — gekuerzt wird der Kanal. */}
            {video.quelle === "suche" ? <span className="shrink-0">Suchtreffer ·</span> : null}
            <span className="truncate">YouTube{video.kanal ? ` · ${video.kanal}` : ""}</span>
          </span>
        </span>
      </button>
      {offen ? (
        <div className="px-0.5 pb-0.5">
          <VideoFlaeche video={{ id: video.id, titel: video.titel, kanal: video.kanal, sprache: null }} erlaubt={darfSpielen} erlauben={erlauben} />
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-faint">
            {/* Ein Link oeffnet YouTube selbst — vorher geht nichts dorthin. */}
            <a href={videoAdresse(video.id)} target="_blank" rel="noopener noreferrer" className={LINK}>
              Auf YouTube öffnen ↗
            </a>
            {gemerkt ? (
              <span>
                Videos laden ohne Nachfrage ·{" "}
                <button type="button" onClick={nachfragen} className={LINK}>
                  wieder nachfragen
                </button>
              </span>
            ) : null}
          </p>
        </div>
      ) : null}
    </div>
  );
}
