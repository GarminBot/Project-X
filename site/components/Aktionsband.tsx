import { aktiveAktionen } from "@/lib/aktion";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Das Angebot eines Flyers (01.12.2026): ein schmales Band ganz oben, je
 * gültigem Aktionscode eines, verborgen. /bewegung.js zeigt das Band, dessen
 * Code in der Adresse steht (?einladung=…), solange er noch gilt, und setzt
 * dessen Tage auf die Probezeit-Knöpfe. Ohne Skript oder ohne Code bleibt
 * alles wie immer.
 *
 * Das Band nennt den Code beim Namen: so stimmt es auch nach „Nicht merken“,
 * wenn der Code nicht mehr von selbst in die App geht und man ihn abtippt.
 * Tönung mit Tinte, nicht Signalrot — die eine rote Aktion bleibt der Knopf.
 * `data-nosnippet`: das Band steht verborgen im HTML jeder Seite; keine
 * Suchmaschine soll «Mit Code …» als Ausschnitt zeigen.
 */
export default function Aktionsband() {
  return (
    <>
      {aktiveAktionen().map((a) => (
        <div key={a.code} data-nosnippet data-aktion={a.code} data-bis={a.bis} data-tage={a.tage} data-probe={ZAHLEN.probezeit_tage} hidden className="border-b border-linie bg-toenung">
          <p className="mx-auto w-full max-w-[1280px] px-5 py-2.5 text-[14px] leading-[1.45] text-tinte sm:px-8">
            <strong className="font-bold">Mit Code {a.code}:</strong> {a.tage} Tage kostenlos.
          </p>
        </div>
      ))}
    </>
  );
}
