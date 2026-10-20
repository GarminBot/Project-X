import { inhalt } from "@/lib/inhalte";
import { BILD_BREITEN, bildPfad, monatText, type Beitrag, type Instagram } from "@/lib/instagram";

/**
 * Die Instagram-Beitraege als Reihe quadratischer Bilder (site/lib/instagram.ts):
 * im Bewertungs-Abschnitt der Startseite die neusten `hoechstens`, auf
 * /bewertungen alle. Jedes Bild fuehrt auf den Beitrag bei Instagram — das
 * Bild selbst liegt hier, damit beim Besuch nichts von Instagram laedt.
 *
 * `allein`: ohne Trennlinie und ohne eigene Ueberschrift, wenn die Reihe als
 * eigener Abschnitt steht (die Ueberschrift traegt dann der Abschnitt).
 */
export default function InstagramReihe({ stand, hoechstens, allein = false }: { stand: Instagram; hoechstens?: number; allein?: boolean }) {
  const { kopf } = inhalt("instagram.md");
  const beitraege = hoechstens ? stand.beitraege.slice(0, hoechstens) : stand.beitraege;
  const folgen = stand.konto ? (
    <a href={`https://www.instagram.com/${stand.konto}/`} className="link text-[15px] font-bold text-tinte">
      @{stand.konto} {kopf.folgen || "folgen"}
    </a>
  ) : null;
  return (
    <div id={allein ? undefined : "instagram"} className={allein ? "" : "mt-16 scroll-mt-24 border-t border-linie pt-10 sm:mt-20"}>
      {allein ? (
        folgen && <div className="hebe mb-6">{folgen}</div>
      ) : (
        <div className="hebe mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h3 className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-tinte sm:text-[28px]">{kopf.titel || "Und auf Instagram"}</h3>
          {folgen}
        </div>
      )}
      <ul className="staffel grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:gap-x-4">
        {beitraege.map((b) => (
          <Kachel key={b.id} b={b} />
        ))}
      </ul>
      {kopf.hinweis && <p className="hebe mt-6 max-w-[62ch] text-[14px] leading-[1.5] text-grau">{kopf.hinweis}</p>}
    </div>
  );
}

const ART: Record<Beitrag["art"], string | null> = { bild: null, video: "Video", album: "Album" };

function Kachel({ b }: { b: Beitrag }) {
  const art = ART[b.art];
  return (
    <li className="hebe">
      <a href={b.link} className="group block">
        <div className="kachel relative aspect-square overflow-hidden rounded-[10px] bg-linie">
          {/* Leerer Alternativtext: der Link nennt den Beitrag darunter in Worten, ein Vorleser hoerte ihn sonst zweimal. */}
          <img
            src={bildPfad(b.id, BILD_BREITEN[0])}
            srcSet={BILD_BREITEN.map((w) => `${bildPfad(b.id, w)} ${w}w`).join(", ")}
            sizes="(min-width: 1280px) 300px, (min-width: 640px) 24vw, 50vw"
            width={b.breite}
            height={b.hoehe}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {art && <span className="absolute right-3 top-3 z-[2] rounded-full bg-tinte/80 px-2.5 py-1 text-[12px] font-semibold text-papier">{art}</span>}
        </div>
        {/* Name und Monat je auf einer Zeile: in einer Kachel von 170 px hing der Trennpunkt sonst am Zeilenende.
            Ein Instagram-Name hat bis 30 Zeichen ohne Leerzeichen — er bricht um, statt die Kachel zu sprengen. */}
        <p className="mt-2.5 text-[14px] leading-tight">
          <span className="sr-only">Beitrag auf Instagram von </span>
          <span className="block font-bold text-tinte [overflow-wrap:anywhere] group-hover:underline">@{b.nutzer}</span>
          <span className="mt-1 block text-[13px] text-grau">{monatText(b.monat)}</span>
        </p>
      </a>
    </li>
  );
}
