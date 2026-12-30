/**
 * Eine nachgestellte Messenger-Unterhaltung: der Coach schreibt von sich
 * aus, der Athlet antwortet. Als HTML gesetzt, nicht als Screenshot — so
 * bleibt sie scharf und kostet keine Datei. Gesetzt wie die Nachrichten der
 * Startseite (globals.css, .nachricht), ohne nachgebautes Fenster darum.
 *
 * Die Nachrichten kommen nacheinander herein (.staffel), wie sie im
 * Messenger ankommen — das ist die eine Bewegung, die hier etwas erzaehlt.
 * Die Texte stehen in lib/nachrichten.ts; was aus dem Demo-Konto stammt und
 * was nachgestellt ist, sagt die Zeile darunter.
 */
export type Nachricht = { von: "coach" | "du"; text: string; zeit: string };

export default function Telegram({ nachrichten, name = "Ruben", hinweis }: { nachrichten: Nachricht[]; name?: string; hinweis?: string }) {
  return (
    <figure>
      <ol className="staffel nachrichten">
        {nachrichten.map((n, i) => (
          <li key={i} className={n.von === "du" ? "hebe nachricht nachricht-du" : "hebe nachricht"}>
            {n.text}
            <time className="ziffern" dateTime={n.zeit}>
              {n.von === "du" ? "Du" : name}, {n.zeit}
            </time>
          </li>
        ))}
      </ol>
      {hinweis && <figcaption className="mt-5 text-[14px] text-grau">{hinweis}</figcaption>}
    </figure>
  );
}
