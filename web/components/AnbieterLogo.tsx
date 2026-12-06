import { logoFuer } from "@/lib/anbieterLogos";

/**
 * Das Logo eines Anbieters als Kachel links neben seinem Namen (/verbindungen).
 *
 * Schmuck, keine Information: der Name steht immer daneben. Deshalb alt=""
 * und aria-hidden — ein Vorleser nennte sonst jeden Anbieter zweimal.
 *
 * DIE KACHEL IST IN BEIDEN THEMEN WEISS. Die Logos sind für helle Flächen
 * gezeichnet (Health Connect verlangt ausdrücklich Weiss oder sehr helles
 * Grau), und umfärben dürfen wir keines. Eine dunkle Fassung bietet nicht
 * jeder Anbieter an; eine weisse Kachel zeigt jedes Logo so, wie sein
 * Inhaber es vorsieht.
 *
 * Ohne erlaubtes Logo (lib/anbieterLogos.ts, OHNE_LOGO) bleibt die Kachel
 * leer, mit gestrichelter Linie — die Zeilen bleiben bündig, und nichts
 * täuscht ein Logo vor.
 *
 * Plain <img> wie bei Stravas Grafiken: die Dateien sind klein und sollen
 * unverändert ankommen, ohne Bildoptimierung dazwischen.
 */
export default function AnbieterLogo({ anbieter, klein = false }: { anbieter: string; klein?: boolean }) {
  const logo = logoFuer(anbieter);
  // 36 px neben einer Zeile mit Namen und Satz, 24 px in der Bald-Liste.
  // Radius 10 wie jeder Kasten (REGELN.md, Signalrot); die kleine Kachel
  // bekommt den verhaeltnisgleichen Radius.
  const masse = klein ? "h-6 w-6 rounded-[7px]" : "h-9 w-9 rounded-[10px]";

  if (!logo) {
    return <span aria-hidden="true" className={`${masse} block shrink-0 border border-dashed border-rule`} />;
  }

  if (logo.art === "flaeche") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Datei des Anbieters unveraendert aus public/anbieter, ohne Bildoptimierung
      <img
        src={`/anbieter/${logo.datei}`}
        alt=""
        aria-hidden="true"
        width={logo.breite}
        height={logo.hoehe}
        decoding="async"
        className={`${masse} block shrink-0 object-cover`}
      />
    );
  }

  // Der Innenabstand gleicht den Rand aus, den eine Datei selbst mitbringt —
  // so stehen alle Logos etwa gleich gross in ihrer Kachel. Bei der kleinen
  // Kachel im selben Verhaeltnis.
  const innen = Math.round(((logo.innen ?? 5) * (klein ? 24 : 36)) / 36);
  return (
    <span
      aria-hidden="true"
      className={`${masse} flex shrink-0 items-center justify-center bg-white ring-1 ring-inset ring-hairline dark:ring-0`}
      style={{ padding: innen }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Datei des Anbieters unveraendert aus public/anbieter, ohne Bildoptimierung */}
      <img
        src={`/anbieter/${logo.datei}`}
        alt=""
        width={logo.breite}
        height={logo.hoehe}
        decoding="async"
        className="block h-full w-full object-contain"
      />
    </span>
  );
}
