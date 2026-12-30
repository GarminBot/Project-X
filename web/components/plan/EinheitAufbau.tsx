"use client";

/**
 * Die Einheit zum Nachmachen — statt des ganzen Coach-Textes.
 *
 * Gemeldet am 23.09.2026, mit einem TrainingPeaks-Screenshot daneben: die
 * Beschreibung sei "zwar gut, aber viel zu lange, und gerade bei
 * Krafttrainings verstehe ich teils nicht, was ich machen muss". Hier steht
 * deshalb zuerst ein Satz, worum es geht, dann der Aufbau Block fuer Block —
 * Buchstabe, Uebung, Wiederholungen, Pause, Video — und der Text des Coachs
 * daneben bzw. eine Ebene tiefer, vollstaendig und unveraendert.
 *
 * Der Aufbau ist die Schrittfolge, die auch auf die Uhr geht
 * (lib/uhr/aufbau.ts). Fehlt sie noch, wird sie beim Oeffnen erzeugt und
 * gespeichert (lib/aufbauActions.ts) — derselbe Weg wie beim Push, also liegt
 * spaeter auf der Uhr, was hier stand.
 *
 * HANDY UND LAPTOP ZEIGEN DASSELBE, NUR ANDERS ANGEORDNET. Zuerst nur auf dem
 * Handy gebaut (Regel seit dem 04.09.2026: auf /plan nur die Handy-Fassung
 * aendern); am 24.09. vom Betreiber fuer beide gewollt ("gleich wie auf dem
 * handy"). Danach, am selben Tag: auf dem Laptop sei "alles noch sehr
 * linkslastig" — der Aufbau stand in einer schmalen Spalte, rechts gut 60 %
 * der Karte leer. Seither ab lg (1024 px) zwei Spalten: links der Aufbau,
 * rechts das geoeffnete Video und der Text des Coachs. Auf dem Handy oeffnet
 * das Video unter der Uebung, der Text steht eingeklappt darunter.
 *
 * Die Videos waehlen die Athleten gemeinsam (components/plan/VideoWahl.tsx,
 * lib/uebungVideoWahl.ts).
 */

import { Fragment, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import type { BandEinheit } from "@/lib/planKlartext";
import type { AufbauBlock, AufbauZeile } from "@/lib/uhr/aufbau";
import { aufbauAction } from "@/lib/aufbauActions";
import { VideoKachel, abonniereYoutubeErlaubt, leseYoutubeErlaubt, setzeYoutubeErlaubt } from "./UebungVideo";
import { VideoBereich } from "./VideoWahl";
import { useBreit } from "./breite";

/** Was eine Zeile zum Video wissen muss — einmal gebaut, an alle Zeilen gereicht. */
type VideoKontext = {
  /** Auf dem Laptop steht das Video rechts, nicht unter der Zeile. */
  breit: boolean;
  gemerkt: boolean;
  einmal: ReadonlySet<string>;
  offenesVideo: string | null;
  setOffenesVideo: (s: string | null) => void;
  erlauben: (videoId: string, merken: boolean) => void;
  sucheIntern: boolean;
};

/** Einwilligung fuer GENAU dieses Video: gemerkt, oder einmalig fuer seine ID. */
function darfSpielen(z: AufbauZeile, v: Pick<VideoKontext, "gemerkt" | "einmal">): boolean {
  const video = z.video;
  return video ? v.gemerkt || v.einmal.has(video.id) : false;
}

export default function EinheitAufbau({
  e,
  vergangen,
  videoSucheIntern = false,
}: {
  e: BandEinheit;
  vergangen: boolean;
  /** Suche in der App eingerichtet (YOUTUBE_API_KEY) — sonst nur "Link einfügen". */
  videoSucheIntern?: boolean;
}) {
  const aufbau = e.aufbau ?? null;
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const [offenesVideo, setOffenesVideo] = useState<string | null>(null);
  const breit = useBreit();

  // Gemerkt (Browser-Speicher) gilt fuer alle Videos und bringt die
  // Vorschaubilder mit. "Video laden" ohne Merken gilt fuer GENAU DIESES
  // Video — an seiner ID, nicht an der Position: seit Videos gemeinsam
  // ersetzt werden, steht an derselben Stelle nach einer Wahl ein ANDERES
  // Video, und die Einwilligung fuer das alte darf es nicht mitladen. Der
  // Server kennt den Speicher des Browsers nicht und rendert "nicht gemerkt";
  // useSyncExternalStore statt eines Lesens waehrend des Renderns, sonst waere
  // es ein Hydrierungsfehler.
  const gemerkt = useSyncExternalStore(abonniereYoutubeErlaubt, leseYoutubeErlaubt, () => false);
  const [einmal, setEinmal] = useState<ReadonlySet<string>>(() => new Set());

  const erzeugbar = Boolean(e.id) && e.watchEligible && !e.grob && !vergangen && e.outcome !== "ausgefallen";

  useEffect(() => {
    if (aufbau || !erzeugbar || !e.id) return;
    const id = e.id;
    starte(async () => {
      const r = await aufbauAction(id);
      if (!r.ok) setFehler(r.error);
    });
    // Nur beim Oeffnen einer anderen Einheit erneut — nicht bei jedem Rendern.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.id]);

  const neuBauen = () => {
    if (!e.id) return;
    const id = e.id;
    setFehler(null);
    starte(async () => {
      const r = await aufbauAction(id, true);
      if (!r.ok) setFehler(r.error);
    });
  };

  const erlauben = (videoId: string, merken: boolean) => {
    if (merken) setzeYoutubeErlaubt(true);
    setEinmal((alt) => new Set(alt).add(videoId));
  };

  const video: VideoKontext = { breit, gemerkt, einmal, offenesVideo, setOffenesVideo, erlauben, sucheIntern: videoSucheIntern };

  const textOffen = !aufbau || Boolean(e.uhrStrukturHinweis) || Boolean(aufbau.nurRahmen);
  const coachText = e.detail ? (
    <p className="max-w-[75ch] text-[13.5px] leading-relaxed text-muted">
      {e.outcome === "ausgefallen" ? "Geplant war: " : ""}
      {e.detail}
    </p>
  ) : null;

  // Wartet auf die Erzeugung — ab dem ersten Rendern, nicht erst, wenn der
  // Effekt angelaufen ist; sonst blitzte der ganze Text kurz auf.
  const wartet = !aufbau && erzeugbar && !fehler;

  // Keine Schrittfolge und keine in Aussicht: der Text, wie bisher.
  if (!aufbau && !wartet) {
    return (
      <div className="mt-2 max-w-[42rem] space-y-2">
        {coachText}
        {e.grob && e.watchEligible ? (
          <p className="text-[12px] text-faint">Grobe Vorschau — den genauen Aufbau gibt es mit der Wochenplanung am Sonntagabend davor.</p>
        ) : null}
        {fehler ? <p className="text-[12.5px] text-muted">{fehler}</p> : null}
      </div>
    );
  }

  // Die Zeile hinter dem geoeffneten Video — fuer die rechte Spalte.
  // "vorne" wie in Block: bei einer einzelnen Uebung stehen die Saetze davor.
  const zeilen = new Map<string, { z: AufbauZeile; vorne: string | null }>();
  for (const b of aufbau?.bloecke ?? []) {
    const einzeln = b.zeilen.length === 1 && b.titel === b.zeilen[0].name;
    b.zeilen.forEach((z, i) => zeilen.set(`${b.buchstabe}-${i}`, { z, vorne: einzeln ? b.runden : null }));
  }
  const offen = offenesVideo ? (zeilen.get(offenesVideo) ?? null) : null;
  const offeneZeile = offen?.z ?? null;
  const mitVideos = [...zeilen.values()].some(({ z }) => z.schluessel);

  return (
    <div className="mt-3 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-x-10">
      {/* ── Links (Handy: alles) ─────────────────────────────────────── */}
      <div className="min-w-0 max-w-[42rem] lg:max-w-none">
        {aufbau?.kurz ? <p className="mb-3 text-[14px] leading-relaxed text-ink">{aufbau.kurz}</p> : null}

        {aufbau ? (
          <ol className="space-y-3.5" aria-label="Aufbau der Einheit">
            {aufbau.bloecke.map((b) => (
              <Fragment key={b.buchstabe}>
                {b.teil ? <li className="pt-2 text-[11.5px] uppercase tracking-[0.06em] text-faint first:pt-0">{b.teil}</li> : null}
                <Block b={b} v={video} />
              </Fragment>
            ))}
          </ol>
        ) : (
          <p className="text-[12.5px] text-muted motion-safe:animate-pulse" role="status">
            Aufbau wird vorbereitet … das dauert ein paar Sekunden.
          </p>
        )}

        {e.uhrStrukturHinweis && aufbau ? (
          <div className="mt-3 border-l-2 border-amber-500 pl-3 text-[12.5px] leading-snug text-amber-700 dark:text-amber-400">
            <p>⚠ {e.uhrStrukturHinweis}</p>
            <button
              type="button"
              onClick={neuBauen}
              disabled={laeuft}
              className="mt-1.5 text-[12.5px] text-ink underline decoration-hairline underline-offset-[3px] hover:decoration-ink disabled:opacity-60"
            >
              {laeuft ? "Wird neu erstellt …" : "Aufbau neu erstellen"}
            </button>
          </div>
        ) : null}
        {fehler ? <p className="mt-2 text-[12.5px] text-rose-600 dark:text-rose-400">{fehler}</p> : null}

        {/* Handy: der Text eine Ebene tiefer. Auf dem Laptop steht er rechts. */}
        {coachText ? (
          <details className="group mt-4 border-t border-hairline pt-2.5 lg:hidden" open={textOffen}>
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12.5px] text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90">
                ›
              </span>
              Ausführlich vom Coach
            </summary>
            <div className="mt-2">{coachText}</div>
          </details>
        ) : null}

        {gemerkt && aufbau?.uebungen ? (
          <p className="mt-3 text-[11.5px] text-faint">
            Videos laden ohne Nachfrage (YouTube) ·{" "}
            <button
              type="button"
              onClick={() => {
                setzeYoutubeErlaubt(false);
                setEinmal(new Set());
                setOffenesVideo(null);
              }}
              className="underline decoration-hairline underline-offset-[3px] hover:text-ink"
            >
              wieder nachfragen
            </button>
          </p>
        ) : null}
      </div>

      {/* ── Rechts, nur ab lg: das geoeffnete Video und der Text ─────── */}
      <aside className="hidden min-w-0 lg:block" aria-label="Video und Beschreibung">
        <div className="space-y-5 lg:sticky lg:top-20">
          {breit && offeneZeile ? (
            <div className="rounded-[10px] border border-hairline px-4 py-3.5">
              <VideoBereich
                key={offenesVideo}
                z={offeneZeile}
                darfSpielen={darfSpielen(offeneZeile, video)}
                erlauben={erlauben}
                sucheIntern={videoSucheIntern}
                gemerkt={gemerkt}
                kopf
                vorne={offen?.vorne ?? null}
              />
              <button
                type="button"
                onClick={() => setOffenesVideo(null)}
                className="mt-3 text-[12px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
              >
                Video schliessen
              </button>
            </div>
          ) : mitVideos ? (
            <p className="rounded-[10px] border border-dashed border-hairline px-4 py-3 text-[12.5px] text-faint">
              ▶ Tipp bei einer Übung auf das Video — es erscheint hier.
            </p>
          ) : null}
          {coachText ? (
            <section aria-label="Ausführlich vom Coach">
              <p className="text-[11.5px] uppercase tracking-[0.06em] text-faint">Vom Coach</p>
              <div className="mt-1.5">{coachText}</div>
            </section>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function Block({ b, v }: { b: AufbauBlock; v: VideoKontext }) {
  // Eine einzelne Uebung (Saetze) steht kompakt in EINER Zeile mit dem
  // Buchstaben — wie in TrainingPeaks. Ein Zirkel oder Intervalle bekommen
  // eine Kopfzeile und darunter je eine Zeile.
  const einzeln = b.zeilen.length === 1 && b.titel === b.zeilen[0].name;
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="mt-[1px] grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-fill text-[12.5px] font-semibold text-[color:var(--brand-foreground)]"
      >
        {b.buchstabe}
      </span>
      <div className="min-w-0 flex-1">
        {einzeln ? (
          <Zeile z={b.zeilen[0]} vorne={b.runden} position={`${b.buchstabe}-0`} v={v} />
        ) : (
          <>
            <p className="pt-[3px] text-[14px] font-medium leading-snug text-ink">
              {b.titel}
              {b.runden ? <span className="font-normal text-muted"> · {b.runden}</span> : null}
              {b.vorgabe ? <span className="tnum font-normal text-muted"> · {b.vorgabe}</span> : null}
            </p>
            {b.text ? <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{b.text}</p> : null}
            {b.zeilen.length > 0 ? (
              <ul className="mt-1.5 space-y-2.5">
                {b.zeilen.map((z, i) => (
                  <li key={i}>
                    <Zeile z={z} vorne={null} position={`${b.buchstabe}-${i}`} v={v} />
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
        {b.pause ? <p className="tnum mt-1 text-[12px] text-faint">{b.pause}</p> : null}
      </div>
    </li>
  );
}

function Zeile({
  z,
  vorne,
  position,
  v,
}: {
  z: AufbauZeile;
  /** "5 Sätze" — nur bei einer einzelnen Uebung, vor der Vorgabe. */
  vorne: string | null;
  /** "B-0" — welche Zeile das geoeffnete Video traegt. */
  position: string;
  v: VideoKontext;
}) {
  const offen = v.offenesVideo === position;
  const umschalten = () => v.setOffenesVideo(offen ? null : position);
  return (
    <div>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 pt-[3px]">
          <p className="text-[14px] font-medium leading-snug text-ink">{z.name}</p>
          <p className="tnum mt-0.5 text-[13px] leading-snug text-ink">
            {vorne ? <span>{vorne} · </span> : null}
            {z.vorgabe}
          </p>
          {z.hinweis ? <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{z.hinweis}</p> : null}
          {!z.video && z.schluessel ? (
            <p className="mt-1">
              <button
                type="button"
                onClick={umschalten}
                aria-expanded={offen}
                className="text-[12px] text-faint underline decoration-hairline underline-offset-[3px] hover:text-ink"
              >
                {offen ? "Schliessen" : "Video vorschlagen"}
              </button>
            </p>
          ) : null}
        </div>
        {z.video ? <VideoKachel video={z.video} erlaubt={v.gemerkt} offen={offen} name={z.name} umschalten={umschalten} /> : null}
      </div>
      {/* Handy: unter der Uebung. Auf dem Laptop rechts (EinheitAufbau) — nie beides. */}
      {offen && !v.breit ? (
        <VideoBereich z={z} darfSpielen={darfSpielen(z, v)} erlauben={v.erlauben} sucheIntern={v.sucheIntern} gemerkt={v.gemerkt} />
      ) : null}
    </div>
  );
}
