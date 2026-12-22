import Link from "next/link";
import Knopf from "./Knopf";
import Wortmarke from "./Wortmarke";
import { anmeldenUrl, registrierenUrl } from "@/lib/app";
import { SPORT_SEITE } from "@/lib/navigation";
import { menueSeiten } from "@/lib/wissen";
import { ZAHLEN } from "@/lib/zahlen";

/**
 * Kopfzeile: schwarz, 64 px, klebt oben (globals.css, .kopf). Links das Logo
 * auf dem schraeg geschnittenen Reiter der Vorlage, in der Mitte die Seiten,
 * rechts der Weg ins Konto. Beide Wege zeigen auf die App-Adresse aus
 * lib/app.ts, die Zahl kommt aus lib/zahlen.ts. Die Seiten liefert
 * `menueSeiten()` (lib/wissen.ts) — dieselbe Liste wie in der Fusszeile;
 * davor die Sportarten, wie in der Vorlage: in der schmalen Teko passen acht
 * Punkte ab 1240 px in die Zeile.
 *
 * Darunter ein nativer Aufklapper in derselben Zeile — kein Skript, kein
 * Zustand, per Tastatur bedienbar. Die Tafel haengt an der Kopfzeile und
 * rollt fuer sich, wenn sie laenger ist als der Bildschirm.
 */
export default function Kopf() {
  const seiten = [SPORT_SEITE, ...menueSeiten()];
  return (
    <header className="kopf">
      <div className="kopf-zeile">
        <Link href="/" className="kopf-reiter" aria-label="Sniixx, zur Startseite">
          <Wortmarke mitZeichen={false} groesse={25} />
        </Link>
        <nav aria-label="Hauptnavigation" className="kopf-links">
          {seiten.map((s) => (
            <Link key={s.pfad} href={s.pfad} className="link-nav">
              {s.titel}
            </Link>
          ))}
        </nav>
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
