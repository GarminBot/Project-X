/**
 * Eine nachgestellte Messenger-Unterhaltung: der Coach schreibt von sich
 * aus, der Athlet antwortet. Als HTML gesetzt, nicht als Screenshot — so
 * folgt sie dem Thema, bleibt scharf und kostet keine Datei. Das Aussehen
 * ist ein Messenger im Allgemeinen, keine Kopie einer bestimmten App.
 *
 * Die Nachrichten kommen nacheinander herein (.staffel), wie sie im
 * Messenger ankommen — das ist die eine Bewegung, die hier etwas erzaehlt.
 * Die Texte stehen in lib/nachrichten.ts; was aus dem Demo-Konto stammt und
 * was nachgestellt ist, sagt die Zeile unter dem Rahmen.
 */
export type Nachricht = { von: "coach" | "du"; text: string; zeit: string };

export default function Telegram({
  nachrichten,
  name = "Ruben",
  hinweis,
  className = "",
}: {
  nachrichten: Nachricht[];
  name?: string;
  hinweis?: string;
  className?: string;
}) {
  return (
    <figure className={`w-full max-w-[420px] ${className}`}>
      <div className="schwebt rounded-[16px] border border-linie bg-papier">
        <div className="flex items-center gap-3 border-b border-linie px-4 py-3">
          <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-akzent-flaeche text-[15px] font-extrabold text-akzent-text">
            {name.slice(0, 1)}
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-bold text-tinte">{name}</span>
            <span className="block text-[12px] text-grau">dein Coach · Sniixx</span>
          </span>
        </div>
        <ol className="staffel space-y-3 px-3 py-4">
          {nachrichten.map((n, i) => (
            <li key={i} className={["hebe", n.von === "du" ? "flex justify-end" : "flex"].join(" ")}>
              <div
                className={[
                  "max-w-[88%] px-3.5 py-2.5 text-[15px] leading-[1.45] text-tinte",
                  n.von === "du" ? "rounded-[16px] rounded-tr-[4px] bg-toenung" : "rounded-[16px] rounded-tl-[4px] border border-linie",
                ].join(" ")}
              >
                <p className="whitespace-pre-line">{n.text}</p>
                <p className="ziffern mt-1 text-right text-[11px] text-grau">
                  <span className="sr-only">{n.von === "du" ? "Du, " : `${name}, `}</span>
                  {n.zeit}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      {hinweis && <figcaption className="mt-2.5 text-[13px] text-grau">{hinweis}</figcaption>}
    </figure>
  );
}
