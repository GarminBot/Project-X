import Foto from "@/components/Foto";
import { inhalt } from "@/lib/inhalte";
import { abschnitte } from "@/lib/kopf";
import type { FotoName } from "@/lib/fotos";

/**
 * Vier Schritte als schraeg geschnittene Felder, die ineinandergreifen
 * (globals.css, .schritt). Das erste und das letzte tragen ein Foto, das
 * dritte — der Moment, in dem Sniixx uebernimmt — ist rot.
 */
const FOTO: (FotoName | null)[] = ["schluss", null, null, "ueber"];

export default function Schritte() {
  const { kopf, text } = inhalt("start/schritte.md");
  return (
    <section id="so-funktioniert-es" className="mx-auto max-w-[1600px] pt-20 lg:pt-28">
      <header className="hebe px-[var(--rand)] pb-8 lg:pb-10">
        {kopf.kicker && <p className="kicker mb-4">{kopf.kicker}</p>}
        <h2 className="titel-gross max-w-[22ch]">{kopf.titel}</h2>
      </header>
      <ol className="schritte">
        {abschnitte(text).teile.map((s, i) => {
          const foto = FOTO[i];
          return (
            <li key={s.titel} className="schritt">
              {foto && <Foto name={foto} bisBreite={1400} schleier="unten" sizes="(min-width: 1024px) 28vw, 100vw" />}
              <div className="schritt-text">
                <h3 className="titel-gross">{s.titel}</h3>
                <p>{s.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
