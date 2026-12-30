import Link from "next/link";
import Knopf from "./Knopf";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl, registrierenUrl } from "@/lib/app";
import { SPORT_SEITE } from "@/lib/navigation";
import { menueSeiten } from "@/lib/wissen";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Kopfzeile: 64 px, klebt oben, links schwarz, rechts weiss, geschnitten wie
 * der Seitenkopf darunter (globals.css, .kopf). Links das Logo, rechts der Weg
 * ins Konto und das Menue. Beide Wege zeigen auf die App-Adresse aus
 * lib/app.ts, die Zahl kommt aus lib/zahlen.ts. Die Seiten liefert
 * `menueSeiten()` (lib/wissen.ts) — dieselbe Liste wie in der Fusszeile;
 * davor die Sportarten.
 *
 * Das Menue ist auf jeder Breite ein nativer Aufklapper ueber die ganze
 * Flaeche — kein Skript, kein Zustand, per Tastatur bedienbar. Bis zum
 * 30.12.2026 standen die Punkte ab 1240 px in der Zeile; auf der Startseite
 * schon seit dem 22.12.2026 nicht mehr, seither nirgends.
 */
export default function Kopf() {
  const seiten = [SPORT_SEITE, ...menueSeiten()];
  return (
    <header className="kopf">
      <div className="kopf-zeile">
        <Link href="/" className="kopf-reiter" aria-label="Sniixx, zur Startseite">
          <Wortmarke mitZeichen={false} groesse={25} />
        </Link>
        <div className="ml-auto flex shrink-0 items-center gap-3 sm:gap-6">
          <a href={anmeldenUrl()} className="kopf-konto link-nav">
            Anmelden
          </a>
          <Knopf href={registrierenUrl()} klein className="hidden sm:inline-flex">
            Kostenlos testen
          </Knopf>
          <details className="kopf-menue">
            <summary>
              <span>Menü</span>
              <span aria-hidden="true" className="kopf-striche" />
            </summary>
            <nav aria-label="Hauptnavigation" className="kopf-tafel staffel staffel-auf">
              {seiten.map((s) => (
                <Link key={s.pfad} href={s.pfad}>
                  {s.titel}
                </Link>
              ))}
              <div className="pl-2 pt-6">
                <Knopf href={registrierenUrl()}>{ZAHLEN.probezeit_tage} Tage kostenlos testen</Knopf>
              </div>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
