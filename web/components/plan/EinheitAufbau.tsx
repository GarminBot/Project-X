"use client";

/**
 * Die Einheit zum Nachmachen — statt des ganzen Coach-Textes.
 *
 * Gemeldet am 23.09.2026, mit einem TrainingPeaks-Screenshot daneben: die
 * Beschreibung sei "zwar gut, aber viel zu lange, und gerade bei
 * Krafttrainings verstehe ich teils nicht, was ich machen muss". Hier steht
 * deshalb zuerst ein Satz, worum es geht, dann der Aufbau Block fuer Block —
 * Buchstabe, Uebung, Wiederholungen, Pause, Video — und der Text des Coachs
 * eine Ebene tiefer, vollstaendig und unveraendert.
 *
 * Der Aufbau ist die Schrittfolge, die auch auf die Uhr geht
 * (lib/uhr/aufbau.ts). Fehlt sie noch, wird sie beim Oeffnen erzeugt und
 * gespeichert (lib/aufbauActions.ts) — derselbe Weg wie beim Push, also liegt
 * spaeter auf der Uhr, was hier stand.
 *
 * HANDY UND LAPTOP GLEICH. Zuerst nur auf dem Handy gebaut (Regel seit dem
 * 04.09.2026: auf /plan nur die Handy-Fassung aendern); am selben Tag vom
 * Betreiber fuer beide gewollt: "auf dem laptop soll natuerlich auch die
 * youtube videos sein, gleich wie auf dem handy". Die Karte ist fuer Band und
 * Agenda dieselbe, also gibt es genau einen Aufbau. Auf dem Laptop ist die
 * Karte bis zu 1800 px breit — die Hoechstbreite haelt Uebung und
 * Videokachel beieinander und den Spieler in einer Groesse, die man ansieht.
 */

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import type { BandEinheit } from "@/lib/planKlartext";
import type { AufbauBlock, AufbauZeile } from "@/lib/uhr/aufbau";
import { aufbauAction } from "@/lib/aufbauActions";
import { VideoFlaeche, VideoKachel, VideoSuche, abonniereYoutubeErlaubt, leseYoutubeErlaubt, setzeYoutubeErlaubt } from "./UebungVideo";

/** Lesbare Breite auf dem Laptop; auf dem Handy greift sie nie. */
const BREITE = "max-w-[42rem]";

export default function EinheitAufbau({ e, vergangen }: { e: BandEinheit; vergangen: boolean }) {
  const aufbau = e.aufbau ?? null;
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const [offenesVideo, setOffenesVideo] = useState<string | null>(null);

  // Gemerkt (Browser-Speicher) gilt fuer alle Videos und bringt die
  // Vorschaubilder mit. "Video laden" ohne Merken gilt fuer GENAU DIESES Video
  // — im Browser gemessen: eine kartenweite Zustimmung lud danach die
  // Vorschaubilder aller anderen Uebungen von Google, und das verspricht der
  // Hinweis nicht. Der Server kennt den Speicher des Browsers nicht und
  // rendert "nicht gemerkt"; useSyncExternalStore statt eines Lesens waehrend
  // des Renderns, sonst waere es ein Hydrierungsfehler.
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

  const erlauben = (schluessel: string, merken: boolean) => {
    if (merken) setzeYoutubeErlaubt(true);
    setEinmal((alt) => new Set(alt).add(schluessel));
  };

  const textOffen = !aufbau || Boolean(e.uhrStrukturHinweis);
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
      <div className={`mt-2 space-y-2 ${BREITE}`}>
        {coachText}
        {e.grob && e.watchEligible ? (
          <p className="text-[12px] text-faint">Grobe Vorschau — den genauen Aufbau gibt es, sobald der Tag in die nächsten sieben Tage rückt.</p>
        ) : null}
        {fehler ? <p className="text-[12.5px] text-muted">{fehler}</p> : null}
      </div>
    );
  }

  return (
    <div className={`mt-3 ${BREITE}`}>
      {aufbau?.kurz ? <p className="mb-3 text-[14px] leading-relaxed text-ink">{aufbau.kurz}</p> : null}

      {aufbau ? (
        <ol className="space-y-3.5" aria-label="Aufbau der Einheit">
          {aufbau.bloecke.map((b) => (
            <Block
              key={b.buchstabe}
              b={b}
              gemerkt={gemerkt}
              einmal={einmal}
              offenesVideo={offenesVideo}
              setOffenesVideo={setOffenesVideo}
              erlauben={erlauben}
            />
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

      {coachText ? (
        <details className="group mt-4 border-t border-hairline pt-2.5" open={textOffen}>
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
  );
}

function Block({
  b,
  gemerkt,
  einmal,
  offenesVideo,
  setOffenesVideo,
  erlauben,
}: {
  b: AufbauBlock;
  gemerkt: boolean;
  einmal: ReadonlySet<string>;
  offenesVideo: string | null;
  setOffenesVideo: (s: string | null) => void;
  erlauben: (schluessel: string, merken: boolean) => void;
}) {
  // Eine einzelne Uebung (Saetze) steht kompakt in EINER Zeile mit dem
  // Buchstaben — wie in TrainingPeaks. Ein Zirkel oder Intervalle bekommen
  // eine Kopfzeile und darunter je eine Zeile.
  const einzeln = b.zeilen.length === 1 && b.titel === b.zeilen[0].name;
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="mt-[1px] grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-[12.5px] font-medium text-[color:var(--brand-foreground)]"
      >
        {b.buchstabe}
      </span>
      <div className="min-w-0 flex-1">
        {einzeln ? (
          <Zeile
            z={b.zeilen[0]}
            vorne={b.runden}
            schluessel={`${b.buchstabe}-0`}
            gemerkt={gemerkt}
            einmal={einmal}
            offenesVideo={offenesVideo}
            setOffenesVideo={setOffenesVideo}
            erlauben={erlauben}
          />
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
                    <Zeile
                      z={z}
                      vorne={null}
                      schluessel={`${b.buchstabe}-${i}`}
                      gemerkt={gemerkt}
                      einmal={einmal}
                      offenesVideo={offenesVideo}
                      setOffenesVideo={setOffenesVideo}
                      erlauben={erlauben}
                    />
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
  schluessel,
  gemerkt,
  einmal,
  offenesVideo,
  setOffenesVideo,
  erlauben,
}: {
  z: AufbauZeile;
  /** "5 Sätze" — nur bei einer einzelnen Uebung, vor der Vorgabe. */
  vorne: string | null;
  schluessel: string;
  gemerkt: boolean;
  einmal: ReadonlySet<string>;
  offenesVideo: string | null;
  setOffenesVideo: (s: string | null) => void;
  erlauben: (schluessel: string, merken: boolean) => void;
}) {
  const offen = offenesVideo === schluessel;
  const darfSpielen = gemerkt || einmal.has(schluessel);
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
          {!z.video && z.suche ? (
            <p className="mt-1">
              <VideoSuche begriff={z.suche} />
            </p>
          ) : null}
        </div>
        {z.video ? (
          <VideoKachel
            video={z.video}
            erlaubt={gemerkt}
            offen={offen}
            name={z.name}
            umschalten={() => setOffenesVideo(offen ? null : schluessel)}
          />
        ) : null}
      </div>
      {z.video && offen ? <VideoFlaeche video={z.video} erlaubt={darfSpielen} erlauben={(merken) => erlauben(schluessel, merken)} /> : null}
    </div>
  );
}
