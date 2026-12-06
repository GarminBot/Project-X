import { anfangsbuchstabe, logoFuer } from "@/lib/anbieterLogos";

/**
 * Das Logo eines Anbieters als Kachel links neben seinem Namen (/verbindungen).
 *
 * Schmuck, keine Information: der Name steht immer daneben. Deshalb alt=""
 * und aria-hidden — ein Vorleser nennte sonst jeden Anbieter zweimal.
 *
 * Zwei Arten (lib/anbieterLogos.ts): ein App-Symbol bringt seine Fläche mit
 * und füllt die Kachel ("flaeche"); ein Logo ohne eigene Fläche (Googles
 * Zeichen) steht auf der weissen Kachel ("kachel").
 *
 * DIE WEISSE KACHEL IST IN BEIDEN THEMEN WEISS. Diese Logos sind für helle
 * Flächen gezeichnet (Health Connect verlangt ausdrücklich Weiss oder sehr
 * helles Grau), und umfärben dürfen wir keines.
 *
 * Steht ein Anbieter in OHNE_LOGO (seit dem 06.12.2026 keiner; dorthin kommt
 * er, wenn er sein Logo zurückzieht), zeigt die Kachel den ersten Buchstaben
 * des Namens in UNSERER Schrift und UNSEREN Farben — erkennbar ein
 * Platzhalter, kein Zeichen des Anbieters, und die Zeilen bleiben bündig.
 * Eine leere, gestrichelte Kachel sah aus wie ein Bild, das nicht lädt.
 *
 * Plain <img> wie bei Stravas Grafiken: die Dateien sind klein und sollen
 * unverändert ankommen, ohne Bildoptimierung dazwischen.
 */
export default function AnbieterLogo({ anbieter, name, klein = false }: { anbieter: string; name: string; klein?: boolean }) {
  const logo = logoFuer(anbieter);
  // 36 px neben einer Zeile mit Namen und Satz, 24 px in der Bald-Liste.
  // Radius 10 wie jeder Kasten (REGELN.md, Signalrot); die kleine Kachel
  // bekommt den verhaeltnisgleichen Radius.
  const masse = klein ? "h-6 w-6 rounded-[7px]" : "h-9 w-9 rounded-[10px]";

  if (!logo) {
    // Fläche und Schrift aus den Farben des Themas: dunkel im dunklen Modus,
    // anders als die weisse Kachel eines echten Logos.
    return (
      <span
        aria-hidden="true"
        className={`${masse} flex shrink-0 select-none items-center justify-center bg-background-alt font-semibold text-muted ring-1 ring-inset ring-hairline ${klein ? "text-[11px]" : "text-[15px]"}`}
      >
        {anfangsbuchstabe(name)}
      </span>
    );
  }

  if (logo.art === "flaeche") {
    // Ein App-Symbol füllt die Kachel und bekommt nur ihre Ecken. Hat es eine
    // weisse Fläche (Polar, Apple Health, Outlook), zieht ein feiner Rand im
    // hellen Modus die Kante — er liegt ÜBER dem Bild, denn ein Rand am <img>
    // selbst verschwände darunter. Im dunklen Modus hebt sich Weiss von selbst ab.
    return (
      <span aria-hidden="true" className={`${masse} relative block shrink-0 overflow-hidden`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Datei des Anbieters unveraendert aus public/anbieter, ohne Bildoptimierung */}
        <img
          src={`/anbieter/${logo.datei}`}
          alt=""
          width={logo.breite}
          height={logo.hoehe}
          decoding="async"
          className="block h-full w-full object-cover"
        />
        {logo.weiss && <span className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-hairline dark:ring-0" />}
      </span>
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
