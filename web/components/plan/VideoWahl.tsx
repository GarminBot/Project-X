"use client";

/**
 * Das Video EINER Uebung, samt der gemeinsamen Wahl (24.09.2026).
 *
 * Gemeldet: beim Nordic Hamstring Curl kam ein Rugby-Video. Hier kann der
 * Athlet es als unpassend markieren — dann zeigt diese Uebung es niemandem
 * mehr — und ein anderes waehlen, per Suche in der App (wenn eingerichtet)
 * oder als eingefuegter Link. Was er waehlt, sehen alle bei dieser Uebung.
 * Die Regel dahinter: lib/uebungVideoWahl.ts.
 *
 * Auf dem Handy steht der Bereich unter der Uebung, auf dem Laptop in der
 * rechten Spalte (`kopf` nennt dort die Uebung). Gerendert wird er genau
 * einmal (components/plan/breite.ts).
 */

import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { AufbauZeile } from "@/lib/uhr/aufbau";
import { sucheAdresse, vorschauAdresse, type UebungVideo } from "@/lib/uebungVideos";
import {
  ablehnungZuruecknehmenAction,
  videoAblehnenAction,
  videoGesehenAction,
  videoSuchenAction,
  videoWaehlenAction,
} from "@/lib/uebungVideoActions";
import type { YoutubeTreffer } from "@/lib/youtube";
import { VideoFlaeche } from "./UebungVideo";

const GRUENDE: readonly [string, string][] = [
  ["andere_uebung", "Zeigt eine andere Übung"],
  ["schlecht_erklaert", "Schlecht erklärt"],
  ["anderes", "Anderer Grund"],
];

const LINK = "underline decoration-hairline underline-offset-[3px] hover:text-ink hover:decoration-ink disabled:opacity-60";
const KNOPF =
  "inline-flex items-center rounded-full bg-brand px-3.5 py-1.5 text-[12.5px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const FELD =
  "min-w-0 flex-1 rounded-[6px] border border-hairline bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";

export function VideoBereich({
  z,
  darfSpielen,
  erlauben,
  sucheIntern,
  gemerkt,
  kopf = false,
  vorne = null,
}: {
  z: AufbauZeile;
  /** Einwilligung fuer GENAU dieses Video (einmalig oder gemerkt). */
  darfSpielen: boolean;
  erlauben: (videoId: string, merken: boolean) => void;
  sucheIntern: boolean;
  /** "Künftig nicht mehr fragen" — dann duerfen Vorschaubilder laden. */
  gemerkt: boolean;
  /** Auf dem Laptop: die Uebung ueber dem Spieler nennen. */
  kopf?: boolean;
  /** "3 Sätze" — im Kopf vor der Vorgabe, wie links in der Zeile. */
  vorne?: string | null;
}) {
  const [modus, setModus] = useState<"normal" | "fragen" | "suchen">("normal");
  const [ausgeblendet, setAusgeblendet] = useState<{ id: string; titel: string } | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();
  const schluessel = z.schluessel;
  // Das eben ausgeblendete Video verschwindet SOFORT — nicht erst, wenn der
  // Server die neue Wahl geliefert hat. Im Browser gesehen: sonst lief es
  // unter dem Hinweis "ist ausgeblendet" noch eine Sekunde weiter.
  const video = z.video && z.video.id !== ausgeblendet?.id ? z.video : null;
  const videoId = video?.id ?? null;

  // Abgespielt → zaehlt fuer "geprueft". Einmal je Video und Oeffnen.
  const gemeldet = useRef<string | null>(null);
  useEffect(() => {
    if (!schluessel || !videoId || !darfSpielen) return;
    const k = `${schluessel}|${videoId}`;
    if (gemeldet.current === k) return;
    gemeldet.current = k;
    videoGesehenAction(schluessel, videoId).catch(() => {});
  }, [schluessel, videoId, darfSpielen]);

  if (!schluessel) return null;

  const ablehnen = (grund: string) => {
    if (!video) return;
    const alt = { id: video.id, titel: video.titel };
    setFehler(null);
    starte(async () => {
      const r = await videoAblehnenAction(schluessel, alt.id, grund);
      if (!r.ok) {
        setFehler(r.error);
        return;
      }
      setAusgeblendet(alt);
      setModus("normal");
    });
  };

  const zuruecknehmen = () => {
    if (!ausgeblendet) return;
    const alt = ausgeblendet;
    setFehler(null);
    starte(async () => {
      const r = await ablehnungZuruecknehmenAction(schluessel, alt.id);
      if (!r.ok) {
        setFehler(r.error);
        return;
      }
      setAusgeblendet(null);
    });
  };

  const gewaehlt = (id: string) => {
    // Wer ein Video waehlt, will es sehen — das ist die Einwilligung dafuer.
    erlauben(id, false);
    setAusgeblendet(null);
    setModus("normal");
  };

  const zeigeSuche = !video || modus === "suchen";

  return (
    <div className="mt-2 space-y-2">
      {kopf ? (
        <div>
          <p className="text-[11.5px] uppercase tracking-[0.08em] text-faint">Video zur Übung</p>
          <p className="mt-0.5 text-[15px] font-medium leading-snug text-ink">{z.name}</p>
          <p className="tnum text-[12.5px] text-muted">
            {vorne ? `${vorne} · ` : ""}
            {z.vorgabe}
          </p>
        </div>
      ) : null}

      {ausgeblendet ? (
        <p className="rounded-[6px] bg-surface-2 px-3 py-2 text-[12.5px] leading-snug text-muted" role="status">
          „{ausgeblendet.titel}“ ist ausgeblendet — bei dieser Übung zeigt es niemandem mehr.{" "}
          <button type="button" onClick={zuruecknehmen} disabled={laeuft} className={LINK}>
            Rückgängig
          </button>
          {video && modus !== "suchen" ? (
            <>
              {" · "}
              <button type="button" onClick={() => setModus("suchen")} className={LINK}>
                Anderes Video wählen
              </button>
            </>
          ) : null}
        </p>
      ) : null}

      {video ? (
        <>
          <VideoFlaeche key={video.id} video={video} erlaubt={darfSpielen} erlauben={(merken) => erlauben(video.id, merken)} />
          {darfSpielen ? (
            <VideoMeta
              video={video}
              name={z.name}
              modus={modus}
              laeuft={laeuft}
              fragen={() => setModus("fragen")}
              abbrechen={() => setModus("normal")}
              ablehnen={ablehnen}
            />
          ) : null}
        </>
      ) : null}

      {zeigeSuche ? (
        <VideoSuchen
          key={`${schluessel}|${videoId ?? "-"}`}
          z={z}
          schluessel={schluessel}
          ersetzt={video ? { id: video.id, titel: video.titel } : null}
          nachAblehnung={Boolean(ausgeblendet)}
          sucheIntern={sucheIntern}
          gemerkt={gemerkt}
          gewaehlt={gewaehlt}
          abbrechen={video ? () => setModus("normal") : null}
        />
      ) : null}

      {fehler ? <p className="text-[12.5px] text-rose-600 dark:text-rose-400">{fehler}</p> : null}
    </div>
  );
}

function VideoMeta({
  video,
  name,
  modus,
  laeuft,
  fragen,
  abbrechen,
  ablehnen,
}: {
  video: UebungVideo;
  name: string;
  modus: "normal" | "fragen" | "suchen";
  laeuft: boolean;
  fragen: () => void;
  abbrechen: () => void;
  ablehnen: (grund: string) => void;
}) {
  return (
    <div className="space-y-2 text-[12px] leading-snug">
      <p className="text-faint">
        {video.titel}
        {video.kanal ? ` · ${video.kanal}` : ""}
        {video.geprueft ? (
          <span className="mt-0.5 block text-brand">
            ✓ geprüft — {video.gesehenVon} Athleten haben es angesehen, keiner hat es ersetzt
          </span>
        ) : null}
      </p>
      {modus === "fragen" ? (
        <div className="rounded-[6px] border border-hairline px-3 py-2.5 text-[12.5px]">
          <p className="text-ink">Dieses Video bei „{name}“ für alle ausblenden?</p>
          <p className="mt-0.5 text-muted">Danach zeigt diese Übung es niemandem mehr, und du kannst ein anderes wählen.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {GRUENDE.map(([grund, text]) => (
              <button
                key={grund}
                type="button"
                onClick={() => ablehnen(grund)}
                disabled={laeuft}
                className="rounded-full border border-hairline px-3 py-1 text-[12.5px] text-ink hover:border-ink disabled:opacity-60"
              >
                {text}
              </button>
            ))}
            <button type="button" onClick={abbrechen} className={`text-[12.5px] text-muted ${LINK}`}>
              Abbrechen
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted">
          <button type="button" onClick={fragen} className={LINK}>
            Passt nicht
          </button>
        </div>
      )}
    </div>
  );
}

function VideoSuchen({
  z,
  schluessel,
  ersetzt,
  nachAblehnung,
  sucheIntern,
  gemerkt,
  gewaehlt,
  abbrechen,
}: {
  z: AufbauZeile;
  schluessel: string;
  ersetzt: { id: string; titel: string } | null;
  nachAblehnung: boolean;
  sucheIntern: boolean;
  gemerkt: boolean;
  gewaehlt: (id: string) => void;
  abbrechen: (() => void) | null;
}) {
  const [begriff, setBegriff] = useState(`${z.name} richtige Ausführung`);
  const [treffer, setTreffer] = useState<YoutubeTreffer[] | null>(null);
  const [vorschau, setVorschau] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, starte] = useTransition();

  const suchen = (ev: FormEvent) => {
    ev.preventDefault();
    setFehler(null);
    starte(async () => {
      const r = await videoSuchenAction(schluessel, begriff);
      if (!r.ok) {
        setFehler(r.error);
        return;
      }
      setTreffer(r.treffer);
      setVorschau(null);
    });
  };

  const waehlen = (eingabe: string) => {
    setFehler(null);
    starte(async () => {
      const r = await videoWaehlenAction(schluessel, eingabe, ersetzt?.id ?? null);
      if (!r.ok) {
        setFehler(r.error);
        return;
      }
      gewaehlt(r.video.id);
    });
  };

  return (
    <div className="rounded-[6px] border border-hairline px-3 py-3 text-[12.5px] leading-snug">
      <p className="font-medium text-ink">{ersetzt ? "Anderes Video wählen" : "Video vorschlagen"}</p>
      <p className="mt-0.5 text-muted">
        {ersetzt
          ? `Was du wählst, ersetzt „${ersetzt.titel}“ bei „${z.name}“ — für alle.`
          : nachAblehnung
            ? `Wähle ein passendes Video für „${z.name}“ — das sehen danach alle bei dieser Übung.`
            : `Für „${z.name}“ gibt es noch kein Video. Was du wählst, sehen danach alle bei dieser Übung.`}
      </p>

      {sucheIntern ? (
        <form onSubmit={suchen} className="mt-2.5 flex gap-2" role="search">
          <input value={begriff} onChange={(e) => setBegriff(e.target.value)} aria-label="Suchbegriff für YouTube" className={FELD} />
          <button type="submit" disabled={laeuft} className={KNOPF}>
            {laeuft && !treffer ? "Sucht …" : "Suchen"}
          </button>
        </form>
      ) : null}

      {treffer ? (
        treffer.length === 0 ? (
          <p className="mt-2 text-muted">Nichts Passendes gefunden — versuch einen anderen Begriff oder füge einen Link ein.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline" aria-label="Treffer auf YouTube">
            {treffer.map((t) => (
              <li key={t.id} className="py-2">
                <div className="flex items-start gap-3">
                  {gemerkt ? (
                    // Nur mit gemerkter Einwilligung: das Vorschaubild kommt von Google.
                    // eslint-disable-next-line @next/next/no-img-element -- fremde Adresse, bewusst ohne Next-Bildoptimierung
                    <img
                      src={vorschauAdresse(t.id)}
                      alt=""
                      loading="lazy"
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="h-[45px] w-[80px] shrink-0 rounded-[4px] object-cover"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="text-ink">{t.titel}</p>
                    {t.kanal ? <p className="text-faint">{t.kanal}</p> : null}
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted">
                      <button type="button" onClick={() => setVorschau(vorschau === t.id ? null : t.id)} className={LINK}>
                        {vorschau === t.id ? "Vorschau schliessen" : "Ansehen"}
                      </button>
                      <button type="button" onClick={() => waehlen(t.id)} disabled={laeuft} className={`font-medium text-ink ${LINK}`}>
                        Übernehmen
                      </button>
                    </div>
                  </div>
                </div>
                {vorschau === t.id ? (
                  <VideoFlaeche video={{ id: t.id, titel: t.titel, kanal: t.kanal, sprache: null }} erlaubt erlauben={() => {}} />
                ) : null}
              </li>
            ))}
          </ul>
        )
      ) : null}

      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          waehlen(link);
        }}
        className="mt-3"
      >
        <label className="text-muted" htmlFor={`link-${schluessel}`}>
          {sucheIntern ? "Oder einen Link von YouTube einfügen" : "Link von YouTube einfügen"}
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id={`link-${schluessel}`}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            inputMode="url"
            autoComplete="off"
            placeholder="https://youtu.be/…"
            className={FELD}
          />
          <button type="submit" disabled={laeuft || !link.trim()} className={KNOPF}>
            Übernehmen
          </button>
        </div>
      </form>

      {!sucheIntern ? (
        <p className="mt-2 text-muted">
          <a href={sucheAdresse(z.suche ?? `${z.name} richtige Ausführung`)} target="_blank" rel="noopener noreferrer" className={LINK}>
            Auf YouTube suchen ↗
          </a>{" "}
          — dort ein Video öffnen, den Link kopieren und hier einfügen.
        </p>
      ) : null}

      <p className="mt-2 text-[11.5px] text-faint">
        {sucheIntern ? "Die Suche läuft über unseren Server. „Ansehen“ und das gewählte Video laden von YouTube" : "Das gewählte Video lädt von YouTube"} —{" "}
        <Link href="/datenschutz#uebungsvideos" className={LINK}>
          mehr dazu
        </Link>
        .
      </p>

      {fehler ? <p className="mt-2 text-rose-600 dark:text-rose-400">{fehler}</p> : null}
      {abbrechen ? (
        <button type="button" onClick={abbrechen} className={`mt-2 text-muted ${LINK}`}>
          Abbrechen
        </button>
      ) : null}
    </div>
  );
}
