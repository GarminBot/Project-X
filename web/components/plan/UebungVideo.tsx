"use client";

/**
 * Das Video zu einer Uebung — erst nach einem Tippen, nie vorher.
 *
 * ZWEI KLICKS, BEWUSST. Ein eingebettetes YouTube-Video schickt beim Laden die
 * IP-Adresse und Geraetedaten an Google, auch im erweiterten Datenschutzmodus
 * (youtube-nocookie.com setzt nur keine Cookies, bevor abgespielt wird). Das
 * darf erst passieren, wenn der Athlet es will. Deshalb steht bis zur
 * Einwilligung eine eigene Kachel statt eines Vorschaubilds (auch das kaeme
 * von Google), und der erste Tipp zeigt, was passiert, statt es zu tun.
 *
 * "Künftig ohne Nachfrage" merkt sich der Browser (localStorage, nur dieses
 * Geraet) — eine Bequemlichkeit, keine Einstellung des Kontos. Zuruecknehmen
 * geht unter dem Aufbau.
 */

import Link from "next/link";
import { einbettAdresse, sucheAdresse, vorschauAdresse, type UebungVideo } from "@/lib/uebungVideos";

export const YOUTUBE_ERLAUBT_SCHLUESSEL = "sniixx.youtube.ohneNachfrage";

export function leseYoutubeErlaubt(): boolean {
  try {
    return window.localStorage.getItem(YOUTUBE_ERLAUBT_SCHLUESSEL) === "1";
  } catch {
    return false;
  }
}

const YOUTUBE_EREIGNIS = "sniixx-youtube";

export function setzeYoutubeErlaubt(an: boolean): void {
  try {
    if (an) window.localStorage.setItem(YOUTUBE_ERLAUBT_SCHLUESSEL, "1");
    else window.localStorage.removeItem(YOUTUBE_ERLAUBT_SCHLUESSEL);
  } catch {
    // Privater Modus oder gesperrter Speicher: dann wird eben jedes Mal gefragt.
  }
  // "storage" feuert nur in ANDEREN Fenstern — dieses erfaehrt es hierueber.
  window.dispatchEvent(new Event(YOUTUBE_EREIGNIS));
}

/**
 * Fuer useSyncExternalStore: der Browser-Speicher als Quelle, ohne ihn
 * waehrend des Renderns auf dem Server zu lesen (dort gilt "nicht erlaubt").
 */
export function abonniereYoutubeErlaubt(melde: () => void): () => void {
  window.addEventListener("storage", melde);
  window.addEventListener(YOUTUBE_EREIGNIS, melde);
  return () => {
    window.removeEventListener("storage", melde);
    window.removeEventListener(YOUTUBE_EREIGNIS, melde);
  };
}

/** Die Kachel rechts neben der Uebung — Knopf, der Spieler oder Hinweis oeffnet. */
export function VideoKachel({
  video,
  erlaubt,
  offen,
  umschalten,
  name,
}: {
  video: UebungVideo;
  erlaubt: boolean;
  offen: boolean;
  umschalten: () => void;
  name: string;
}) {
  return (
    <button
      type="button"
      onClick={umschalten}
      aria-expanded={offen}
      aria-label={`${offen ? "Video schliessen" : "Video ansehen"}: ${name}`}
      className={[
        "relative grid h-[54px] w-[96px] shrink-0 place-items-center overflow-hidden rounded-[6px] border border-hairline bg-surface-2 text-muted transition-colors hover:text-ink",
        offen ? "ring-2 ring-ink ring-offset-1 ring-offset-[color:var(--background)]" : "",
      ].join(" ")}
    >
      {erlaubt ? (
        // Erst nach der Einwilligung: das Vorschaubild kommt von Google.
        // eslint-disable-next-line @next/next/no-img-element -- fremde Adresse, bewusst ohne Next-Bildoptimierung (die wuerde es ueber unseren Server holen)
        <img src={vorschauAdresse(video.id)} alt="" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
      <span
        aria-hidden="true"
        className={[
          "relative grid h-7 w-7 place-items-center rounded-full",
          erlaubt ? "bg-black/60 text-white" : "bg-surface text-ink ring-1 ring-inset ring-hairline",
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
      {!erlaubt ? <span className="sr-only">Video</span> : null}
    </button>
  );
}

/** Unter der Uebung: vor der Einwilligung der Hinweis, danach der Spieler. */
export function VideoFlaeche({
  video,
  erlaubt,
  erlauben,
}: {
  video: UebungVideo;
  erlaubt: boolean;
  /** `merken`: künftig ohne Nachfrage (nur dieses Geraet). */
  erlauben: (merken: boolean) => void;
}) {
  if (!erlaubt) {
    return (
      <div className="mt-2 rounded-[6px] border border-hairline bg-surface-2 px-3 py-2.5 text-[12.5px] leading-snug text-muted">
        <p>
          Das Video kommt von YouTube{video.kanal ? ` (${video.kanal})` : ""}. Beim Abspielen verbindet sich dein Gerät mit Google —{" "}
          <Link href="/datenschutz#uebungsvideos" className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
            mehr dazu
          </Link>
          .
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <button
            type="button"
            onClick={() => erlauben(false)}
            className="inline-flex items-center rounded-full bg-brand px-3.5 py-1.5 text-[12.5px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97]"
          >
            Video laden
          </button>
          <button
            type="button"
            onClick={() => erlauben(true)}
            className="text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
          >
            Laden und künftig nicht mehr fragen
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2 aspect-video w-full overflow-hidden rounded-[6px] bg-black">
      <iframe
        src={einbettAdresse(video.id)}
        title={video.titel}
        className="h-full w-full"
        loading="lazy"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        // YouTube verweigert eingebettete Wiedergabe ohne Herkunft (Fehler 153).
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

/** Fuer Uebungen ohne ausgesuchtes Video: ehrlich als Suche beschriftet. */
export function VideoSuche({ begriff }: { begriff: string }) {
  return (
    <a
      href={sucheAdresse(begriff)}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[12px] text-faint underline decoration-hairline underline-offset-[3px] hover:text-ink"
    >
      Auf YouTube suchen ↗
    </a>
  );
}
