/**
 * Der Hinweis beim ersten Besuch (Entscheid des Inhabers, 18.10.2026: ein
 * Banner, „wenn jemand unsere seite öffnet“ — Entwurf A, „Hinweis“).
 *
 * Kein „Wir verwenden Cookies“: die Seite setzt keins. Er sagt, was sie
 * tatsaechlich tut — sie zaehlt Besuche (Punkt 8 in public/bewegung.js, seit
 * 22.12.2026) und merkt sich fuer den Tab, ueber welchen Link jemand kommt
 * (Punkt 4) — und laesst beides abschalten. Das ist, was Art. 45c FMG verlangt: ueber die Bearbeitung informieren und
 * darauf hinweisen, dass man sie ablehnen kann. „Nicht merken“ ist deshalb
 * kein Schmuck, sondern die Ablehnung.
 *
 * Steht als festes HTML im Export, `hidden`. /bewegung.js zeigt ihn, solange
 * der Browser keine Antwort kennt, und merkt sich die Antwort im Local
 * Storage (`sx_hinweis`: "ok" oder "nein"). Ohne Skript bleibt er verborgen —
 * dann merkt sich die Seite aber auch nichts. Beide Knoepfe leise: Signalrot
 * gehoert dem einen Weg ins Konto, nicht einem Hinweis.
 */
export default function Hinweis() {
  return (
    <section id="hinweis" aria-label="Hinweis zum Datenschutz" className="hinweis schwebt" hidden>
      <div className="min-w-0 flex-[1_1_18rem]">
        <p className="text-[15px] leading-[1.5] text-tinte">
          <strong className="font-extrabold">Diese Seite setzt keine Cookies</strong> und keine Werbe-Tracker.
        </p>
        <p className="mt-1 text-[14px] leading-[1.5] text-grau">
          Sie zählt Besuche und merkt sich bis zum Schliessen des Tabs, über welchen Link du kommst — damit wir nur Werbung bezahlen, die etwas bringt.
          „Nicht merken“ schaltet beides ab.{" "}
          <a href="/datenschutz" className="link text-tinte">
            Datenschutz
          </a>
        </p>
      </div>
      <div className="flex items-center gap-5">
        <button type="button" data-hinweis="nein" className="link cursor-pointer py-3 text-[14px] text-tinte">
          Nicht merken
        </button>
        <button type="button" data-hinweis="ok" className="knopf knopf-leise cursor-pointer px-5 text-[15px]">
          Verstanden
        </button>
      </div>
    </section>
  );
}
