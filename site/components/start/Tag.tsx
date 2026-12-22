import Link from "next/link";
import KiBild from "@/components/KiBild";
import { BELASTUNG, LONGRUN, MITTAGESSEN, MORGENLAUF, TURNIER_ANTWORT, type Wert } from "@/lib/demoTag";
import { inhalt } from "@/lib/inhalte";
import type { KiBildName } from "@/lib/kiBilder";
import { abschnitte } from "@/lib/kopf";
import { MORGEN } from "@/lib/nachrichten";
import { saetze } from "@/lib/saetze";
import { slug } from "@/lib/slug";

/**
 * Ein Tag in zwei Haelften: links schwarz, was du tust, rechts weiss, was der
 * Coach daraus macht. Dazwischen steht die Uhrzeit auf der Achse und kehrt
 * sich dort um (globals.css, .stunde). Am Handy liegen die Haelften
 * uebereinander, die Uhrzeit sitzt auf der Kante.
 *
 * Die schwarzen Zeilen stehen in content/start/tag.md. Die weisse Haelfte hat
 * keinen eigenen Text: sie nimmt ihn, wo er schon steht (funktionen.md,
 * usp.md, umbau.md), die Zahlen aus lib/demoTag.ts. Eine Uhrzeit ohne Eintrag
 * hier bricht den Bau — und umgekehrt.
 *
 * Die Schleife um 07:05 laeuft stumm und laesst sich anhalten (WCAG 2.2.2);
 * den Knopf zeigt /bewegung.js. Wer weniger Bewegung will, laedt sie nicht.
 */
type Stunde = {
  bild: KiBildName;
  film?: string;
  /** Das Bild ist oben hell: dort steht die Uhrzeit, sie braucht mehr Schwarz. */
  dunkler?: boolean;
  /** Du schreibst dem Coach: die Zeile steht als Nachricht da. */
  frage?: boolean;
  /** Woher Titel, Text und Weg der weissen Haelfte kommen. */
  coach: { funktion: string } | { usp: string; href: string } | { umbau: true; href: string };
  werte?: Wert[];
  antwort?: string[];
};

const STUNDEN: Record<string, Stunde> = {
  "06:52": { bild: "schnuersenkel", coach: { funktion: "Morgennachricht" }, antwort: MORGEN[0].text.split("\n\n") },
  "07:05": { bild: "unterfuehrung", film: "/ki/unterfuehrung.mp4", coach: { usp: "Training auf der Uhr", href: "/geraete" }, werte: MORGENLAUF },
  "12:10": { bild: "fussballschuhe", frage: true, coach: { umbau: true, href: "/funktionen#der-coach" }, antwort: TURNIER_ANTWORT },
  "12:35": { bild: "teller", coach: { funktion: "Ernährung" }, werte: MITTAGESSEN },
  "19:00": { bild: "crew", dunkler: true, coach: { funktion: "Analyse" }, werte: LONGRUN },
  "21:30": { bild: "bordstein", coach: { funktion: "Überlastung" }, werte: BELASTUNG },
};

function coachText(c: Stunde["coach"]): { titel: string; text: string; href: string; name: string } {
  if ("umbau" in c) {
    const { kopf, text } = inhalt("start/umbau.md");
    return { titel: kopf.titel, text, href: c.href, name: "Der Coach" };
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
      <ol>
        {teile.map((t) => {
          const s = STUNDEN[t.titel];
          if (!s) throw new Error(`content/start/tag.md: ${t.titel} hat keinen Eintrag in components/start/Tag.tsx (STUNDEN).`);
          const c = coachText(s.coach);
          return (
            <li key={t.titel} className="stunde">
              <p className="stunde-uhr">
                <time dateTime={t.titel}>{t.titel}</time>
              </p>
              <div className="stunde-du">
                <KiBild name={s.bild} schleier={s.dunkler ? "stark" : "unten"} sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0" bildKlasse={s.film ? "" : "parallax"} />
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
