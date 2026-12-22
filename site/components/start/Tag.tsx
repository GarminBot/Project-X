import Link from "next/link";
import KiBild from "@/components/KiBild";
import AppBlick from "@/components/start/AppBlick";
import { MORGENLAUF, TURNIER_ANTWORT, type Wert } from "@/lib/demoTag";
import { inhalt } from "@/lib/inhalte";
import type { KiBildName } from "@/lib/kiBilder";
import { abschnitte } from "@/lib/kopf";
import { MORGEN } from "@/lib/nachrichten";
import { saetze } from "@/lib/saetze";
import { slug } from "@/lib/slug";

/**
 * Ein Tag in zwei Haelften: links schwarz, was du tust, rechts weiss, was der
 * Coach daraus macht. Dazwischen steht die Uhrzeit auf der Achse und kehrt
 * sich dort um (globals.css, .stunde).
 *
 * Unter 1024 px ist jede Uhrzeit eine Karte in einer Reihe zum Wischen: das
 * Bild oben, der Coach darunter, die Uhrzeit auf der Kante. Untereinander war
 * der Tag am Handy sieben Bildschirme lang, ein Drittel der Seite (22.12.2026).
 *
 * Mittags, abends und nachts steht rechts die App selbst (AppBlick): bis dahin
 * zeigte die Startseite kein einziges Bild von ihr.
 *
 * Die schwarzen Zeilen stehen in content/start/tag.md. Die weisse Haelfte hat
 * fast keinen eigenen Text: sie nimmt ihn, wo er schon steht (funktionen.md,
 * usp.md, umbau.md), die Zahlen aus lib/demoTag.ts. Nur der Lauftreff um 19:00
 * steht sonst nirgends, sein Text ist im Kopf von tag.md. Eine Uhrzeit ohne Eintrag
 * hier bricht den Bau — und umgekehrt.
 *
 * Die Schleife um 07:05 laeuft stumm und laesst sich anhalten (WCAG 2.2.2);
 * den Knopf zeigt /bewegung.js. Wer weniger Bewegung will, laedt sie nicht.
 */
type Stunde = {
  bild: KiBildName;
  film?: string;
  /** Das Bild ist dort hell, wo ab 1024 px die Uhrzeit steht: ein Schatten in die Ecke. */
  ecke?: boolean;
  /** Du schreibst dem Coach: die Zeile steht als Nachricht da. */
  frage?: boolean;
  /** Woher Titel, Text und Weg der weissen Haelfte kommen. */
  coach: { funktion: string } | { usp: string; href: string } | { umbau: true; href: string } | { treff: true; href: string };
  werte?: Wert[];
  antwort?: string[];
  /** Die App selbst, als Ausschnitt. */
  app?: React.ComponentProps<typeof AppBlick>;
};

const STUNDEN: Record<string, Stunde> = {
  "06:52": { bild: "schnuersenkel", coach: { funktion: "Morgennachricht" }, antwort: MORGEN[0].text.split("\n\n") },
  "07:05": { bild: "unterfuehrung", film: "/ki/unterfuehrung.mp4", coach: { usp: "Training auf der Uhr", href: "/geraete" }, werte: MORGENLAUF },
  "12:10": { bild: "fussballschuhe", frage: true, coach: { umbau: true, href: "/funktionen#der-coach" }, antwort: TURNIER_ANTWORT },
  "12:35": { bild: "teller", coach: { funktion: "Ernährung" }, app: { name: "ernaehrung-heute", quer: [6, 150, 598, 338], hoch: [8, 361, 356, 124], alt: "Die Ernährung in der App: 1460 von 2650 Kilokalorien, 194 von 340 Gramm Kohlenhydrate, darunter Haferflocken, Linsen-Curry mit Reis und Banane mit Nüssen, erfasst per Foto und Chat." } },
  "19:00": { bild: "crew", ecke: true, coach: { treff: true, href: "/funktionen#trainingsplan" }, app: { name: "plan-woche", quer: [172, 52, 512, 282], hoch: [172, 52, 342, 282], alt: "Der Wochenplan in der App: am Dienstag der lockere Dauerlauf mit Haken und der Lauftreff um 19:00 als vereinbarter Termin, am Mittwoch Ruhetag, am Donnerstag Intervalle." } },
  "21:30": { bild: "bordstein", coach: { funktion: "Überlastung" }, app: { name: "analyse-heute", quer: [796, 128, 404, 205], alt: "Die Belastungs-Balance in der App: 0.84, im sicheren Bereich." } },
};

function coachText(c: Stunde["coach"]): { titel: string; text: string; href: string; name: string } {
  if ("umbau" in c) {
    const { kopf, text } = inhalt("start/umbau.md");
    return { titel: kopf.titel, text, href: c.href, name: "Der Coach" };
  }
  if ("treff" in c) {
    const { kopf } = inhalt("start/tag.md");
    if (!kopf.treff_titel || !kopf.treff_text) throw new Error("content/start/tag.md: treff_titel oder treff_text fehlt.");
    return { titel: kopf.treff_titel, text: kopf.treff_text, href: c.href, name: "Trainingsplan" };
  }
  const datei = "usp" in c ? "start/usp.md" : "start/funktionen.md";
  const name = "usp" in c ? c.usp : c.funktion;
  const { kopf, text } = inhalt(datei);
  const teil = abschnitte(text).teile.find((t) => t.titel === name);
  if (!teil) throw new Error(`content/${datei}: der Abschnitt „${name}“ fehlt — der Tag auf der Startseite zeigt ihn.`);
  if ("usp" in c) return { titel: teil.titel, text: teil.text, href: c.href, name };
  const titel = kopf[`titel_${slug(name)}`];
  if (!titel) throw new Error(`content/start/funktionen.md: titel_${slug(name)} fehlt.`);
  return { titel, text: teil.text, href: `/funktionen#${slug(name)}`, name };
}

export default function Tag() {
  const { kopf, text } = inhalt("start/tag.md");
  const { teile } = abschnitte(text);
  const fehlt = Object.keys(STUNDEN).filter((z) => !teile.some((t) => t.titel === z));
  if (fehlt.length > 0) throw new Error(`content/start/tag.md: ohne Zeile für ${fehlt.join(", ")}.`);
  const [links, rechts] = saetze(kopf.titel);
  return (
    <section id="funktionen" className="tag">
      <header className="tag-kopf">
        <h2>
          <span>{links} </span>
          <span>{rechts}</span>
        </h2>
        <p>{kopf.links}</p>
        <p>{kopf.rechts}</p>
      </header>
      <p className="tag-wischen">{kopf.wischen}</p>
      <ol className="tage">
        {teile.map((t) => {
          const s = STUNDEN[t.titel];
          if (!s) throw new Error(`content/start/tag.md: ${t.titel} hat keinen Eintrag in components/start/Tag.tsx (STUNDEN).`);
          const c = coachText(s.coach);
          return (
            <li key={t.titel} className="stunde">
              <p className="stunde-uhr">
                <time dateTime={t.titel}>{t.titel}</time>
              </p>
              <div className={s.ecke ? "stunde-du stunde-ecke" : "stunde-du"}>
                <KiBild name={s.bild} schleier="unten" sizes="(min-width: 1024px) 50vw, 86vw" className="absolute inset-0" bildKlasse={s.film ? "" : "parallax"} />
                {s.film && (
                  <>
                    <video className="held-film" autoPlay muted loop playsInline disablePictureInPicture aria-hidden="true" tabIndex={-1}>
                      <source src={s.film} type="video/mp4" media="(prefers-reduced-motion: no-preference) and (min-width: 1px)" />
                    </video>
                    <div className="schleier absolute inset-0" />
                    <button type="button" className="held-halt" aria-pressed="false" aria-label="Video anhalten" hidden>
                      <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true">
                        <path className="halt" d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />
                        <path className="weiter" d="M4 2.2 13.5 8 4 13.8z" />
                      </svg>
                    </button>
                  </>
                )}
                <p className={s.frage ? "spruch stunde-frage" : "stunde-tat"}>{t.text}</p>
              </div>
              <div className="stunde-coach hell">
                <h3 className="hebe">{c.titel}</h3>
                <p className="hebe stunde-text">{c.text}</p>
                {s.antwort && (
                  <div className="hebe spruch">
                    {s.antwort.map((a) => (
                      <p key={a}>{a}</p>
                    ))}
                  </div>
                )}
                {s.app && (
                  <div className="hebe">
                    <AppBlick {...s.app} />
                  </div>
                )}
                {s.werte && (
                  <dl className="hebe werte">
                    {s.werte.map((w) => (
                      <div key={w.was}>
                        <dt>{w.was}</dt>
                        <dd>{w.zahl}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <Link href={c.href} className="weg">
                  {kopf.mehr}
                  <span className="sr-only">: {c.name}</span>
                </Link>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="tag-hinweis hell">{kopf.hinweis}</p>
    </section>
  );
}
