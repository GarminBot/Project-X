/**
 * Eine Kette von Schritten als Treppe aus dem Schwarz ins Weiss, im Winkel der
 * Website (globals.css, .treppe) — dieselbe Form wie die Schritte auf der
 * Startseite. Grundform fuer Datenfluss und Regelkette. Text bleibt Text und
 * ist in jeder Breite lesbar. Bis zum 30.12.2026 waren es Kaesten mit Pfeilen.
 *
 * Die Reihenfolge IST die Aussage: Quelle, Tresor, Regeln, Coach, du.
 */
export type Schritt = { name: string; titel: string; zeilen: string[] };

/** Helligkeit je Stufe: nur Grautoene, auf denen Weiss oder Schwarz mindestens 4.5:1 hat. */
const STUFEN: Record<number, string[]> = {
  3: ["#1c1c1c", "#5c5c5c", "#ffffff"],
  5: ["#161616", "#3a3a3a", "#5c5c5c", "#c4c4c4", "#ffffff"],
};

export default function Kette({ schritte, unterschrift }: { schritte: Schritt[]; unterschrift?: string }) {
  const stufen = STUFEN[schritte.length];
  if (!stufen) throw new Error(`Kette: keine Stufen für ${schritte.length} Schritte.`);
  return (
    <figure>
      <ol className="treppe">
        {schritte.map((s, i) => (
          <li
            key={s.name}
            style={{ "--stufe": stufen[i], "--auf": i >= 3 || stufen[i] === "#ffffff" ? "#050505" : "#ffffff", "--ein": schritte.length - 1 - i } as React.CSSProperties}
          >
            <p>{s.name}</p>
            <div>
              <strong>{s.titel}.</strong> {s.zeilen.map((z) => (/[.:]$/.test(z) ? z : `${z}.`)).join(" ")}
            </div>
          </li>
        ))}
      </ol>
      {unterschrift && <figcaption className="breit hell py-5 text-[14px] text-grau">{unterschrift}</figcaption>}
    </figure>
  );
}
