// Die Vorschau einer Aktion — so, wie sie hinausginge: Bilder aus denselben
// signierten Adressen, die Instagram und Meta abholen, Texte wortgleich.
//
// Die Bildadresse ist hier RELATIV (gleicher Pfad, gleiche Signatur, nur ohne
// Host): die Seite laeuft auf demselben Server wie die Bild-Route. Mit
// APP_URL davor zeigte jede Vorschau, die nicht unter genau dieser Adresse
// geoeffnet wird (Vercel-Vorschau, lokaler Port), nur kaputte Bilder.

import { artikelAnsichtUrl, artikelFotoUrl } from "@/lib/marketing/artikelBilder";
import { bildUrl, type Folie } from "@/lib/marketing/bilder";

const KASTEN = "rounded-[10px] border border-hairline bg-surface-2 px-3 py-2.5 text-[13px] leading-relaxed text-ink";

function Bilder({ folien, format }: { folien: Folie[]; format: "hoch" | "quadrat" }) {
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto pb-1">
      {folien.map((f, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- signierte, dynamische Vorschau aus unserem eigenen Endpunkt
        <img
          key={i}
          src={bildUrl("", f, format)}
          alt={`Folie ${i + 1}: ${f.titel}`}
          loading="lazy"
          className={`shrink-0 rounded-[10px] border border-hairline ${format === "hoch" ? "h-[240px] w-[192px]" : "h-[200px] w-[200px]"}`}
        />
      ))}
    </div>
  );
}

/**
 * Kopffoto und App-Ansicht eines Wissensartikels, so wie sie auf sniixx.com
 * liegen. Ohne bild (eine Aktion von vor dem 13.10.2026) sagt die Zeile, dass
 * die Website nach dem Thema waehlt — einen Artikel ohne Foto gibt es nicht.
 */
function ArtikelBilder({ bild, appBild }: { bild: string; appBild: string }) {
  const foto = artikelFotoUrl(bild);
  const ansicht = artikelAnsichtUrl(appBild);
  return (
    <div className="flex flex-wrap items-start gap-3">
      {foto ? (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- Foto der Website, feste Liste */}
          <img src={foto} alt={`Kopffoto ${bild}`} loading="lazy" className="h-[96px] w-[160px] rounded-[10px] border border-hairline object-cover" />
          <figcaption className="mt-1 text-[12px] text-muted">Kopffoto: {bild}</figcaption>
        </figure>
      ) : (
        <p className="text-[12.5px] text-muted">Kein Kopffoto genannt — die Website wählt es nach dem Thema.</p>
      )}
      {ansicht && (
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- App-Ansicht der Website, feste Liste */}
          <img src={ansicht} alt={`App-Ansicht ${appBild}`} loading="lazy" className="h-[96px] w-[128px] rounded-[10px] border border-hairline object-cover object-top" />
          <figcaption className="mt-1 text-[12px] text-muted">Nach dem ersten Absatz: {appBild}</figcaption>
        </figure>
      )}
    </div>
  );
}

export default function Vorschau({ typ, nutzlast }: { typ: string; nutzlast: Record<string, unknown> }) {
  const n = nutzlast;
  switch (typ) {
    case "instagram.beitrag":
      return (
        <div className="space-y-2">
          <Bilder folien={n.folien as Folie[]} format="hoch" />
          <p className={`${KASTEN} whitespace-pre-wrap`}>{String(n.beschriftung ?? "")}</p>
        </div>
      );
    case "meta.anzeige":
      return (
        <div className="space-y-2">
          <Bilder folien={[n.bild as Folie]} format="quadrat" />
          <p className={`${KASTEN} whitespace-pre-wrap`}>{String(n.haupttext ?? "")}</p>
          <p className="text-[13px] text-ink">
            <span className="font-semibold">{String(n.titel ?? "")}</span> → <span className="text-muted">{String(n.url ?? "")}</span>
          </p>
        </div>
      );
    case "google.kampagne":
    case "google.anzeige":
      return (
        <div className="space-y-2 text-[13px]">
          <div className={KASTEN}>
            <p className="text-[12px] text-muted">Titel (je max. 30 Zeichen)</p>
            <ul className="mt-1 list-disc pl-5">{(n.titel as string[]).map((t, i) => <li key={i}>{t}</li>)}</ul>
            <p className="mt-2 text-[12px] text-muted">Beschreibungen (je max. 90 Zeichen)</p>
            <ul className="mt-1 list-disc pl-5">{(n.beschreibungen as string[]).map((t, i) => <li key={i}>{t}</li>)}</ul>
            <p className="mt-2 text-[12px] text-muted">Ziel: {String(n.url ?? "")}</p>
          </div>
          {typ === "google.kampagne" && (
            <p className="text-muted">
              Suchbegriffe: {(n.suchbegriffe as { text: string; art: string }[]).map((s) => `${s.art === "genau" ? `[${s.text}]` : `"${s.text}"`}`).join(", ")}
              {Array.isArray(n.ausschluesse) && n.ausschluesse.length ? ` · Ausschlüsse: ${(n.ausschluesse as string[]).join(", ")}` : ""}
            </p>
          )}
        </div>
      );
    case "website.artikel":
      return (
        <div className="space-y-2 text-[13px]">
          <p className="text-ink">
            <span className="font-semibold">{String(n.titel ?? "")}</span> · <span className="text-muted">sniixx.com/wissen/{String(n.slug ?? "")}</span>
          </p>
          <p className="text-muted">{String(n.beschreibung ?? "")}</p>
          <ArtikelBilder bild={String(n.bild ?? "")} appBild={String(n.appBild ?? "")} />
          <details>
            <summary className="cursor-pointer text-[12.5px] text-muted hover:text-ink">Ganzen Text lesen</summary>
            <pre className={`${KASTEN} mt-2 max-h-[28rem] overflow-auto whitespace-pre-wrap font-[family-name:var(--font-display)]`}>{String(n.markdown ?? "")}</pre>
          </details>
        </div>
      );
    case "aufgabe.nachricht":
      return (
        <div className="space-y-1 text-[13px]">
          <p className="text-muted">
            An {String(n.an ?? "")} · {String(n.kanal ?? "")}
            {n.betreff ? ` · Betreff: ${String(n.betreff)}` : ""}
          </p>
          <pre className={`${KASTEN} whitespace-pre-wrap font-[family-name:var(--font-display)]`}>{String(n.text ?? "")}</pre>
          <p className="text-[12px] text-faint">Warum: {String(n.warum ?? "")}</p>
        </div>
      );
    case "aufgabe.produkt":
      return (
        <div className="space-y-1 text-[13px]">
          <p className="text-ink">{String(n.was ?? "")}</p>
          <p className="text-muted">{String(n.warum ?? "")}</p>
          {n.entwurf ? <pre className={`${KASTEN} whitespace-pre-wrap font-[family-name:var(--font-display)]`}>{String(n.entwurf)}</pre> : null}
        </div>
      );
    case "aufgabe.tiktok":
      return (
        <div className="space-y-1 text-[13px]">
          <pre className={`${KASTEN} whitespace-pre-wrap font-[family-name:var(--font-display)]`}>{String(n.drehbuch ?? "")}</pre>
          <p className={`${KASTEN} whitespace-pre-wrap`}>{String(n.beschriftung ?? "")}</p>
        </div>
      );
    default:
      return <pre className={`${KASTEN} overflow-x-auto whitespace-pre-wrap font-mono text-[12px]`}>{JSON.stringify(n, null, 2)}</pre>;
  }
}
