/**
 * Wann endete die Einheit, zu der die Rueckmeldung nach dem Training gerade
 * geschrieben wird?
 *
 * ── WARUM DAS EINE EIGENE REGEL IST ──────────────────────────────────────
 *
 * Bis zum 20.12.2026 ruhte die Rueckmeldung von 22 bis 6 Uhr (Ortszeit). Der
 * Grund war inhaltlich: ein Sync um 23:40 (Uhr spaet aufgeladen,
 * Strava-Upload verzoegert) ergab "stark gelaufen gerade — trink jetzt was"
 * fuer einen Lauf von morgens um sieben. Die Nachtruhe verdeckte den Fehler nur
 * fuer die Nacht; am Morgen kam dieselbe Nachricht mit "gerade".
 *
 * Fynn, 20.12.2026: "Rückmeldung zum Training soll eigentlich immer durch,
 * aber nur das" — eine Einheit um 22:30 bekam ihre Rueckmeldung erst um 6 Uhr.
 * Seither gibt es fuer diese eine Nachricht keine Nachtruhe mehr, und der
 * Fehler von damals wird hier behoben statt verdeckt: das Modell erfaehrt, wann
 * die Einheit endete, und liegt sie laenger zurueck, faellt der Hinweis zu
 * Essen und Trinken "jetzt" weg (lib/essensvorschlag.ts, vom Code gestrichen,
 * nicht nur erbeten).
 *
 * Gelesen wird die Startzeit TEXTLICH (`ortszeitAusStempel`, lib/time.ts):
 * activities.startedAt traegt die Ortszeit in den Ziffern, bei Strava mit
 * einem "Z", das keines ist.
 */
import { ortszeitAusStempel, shiftIsoDate, zonenTeile } from "./time";

/**
 * Bis so viele Minuten nach dem Ende gilt eine Einheit als "gerade vorbei".
 *
 * Zwei Stunden: die ueblichen Verzoegerungen (Uhr synchronisiert, Strava
 * leitet weiter, der naechste Hintergrund-Lauf in 10 Min) liegen weit
 * darunter. Danach ist "jetzt auffuellen" nicht mehr der Moment, und "gerade
 * trainiert" stimmt nicht mehr.
 */
export const NACH_EINHEIT_FRISCH_MIN = 120;

export type EinheitFuerZeitpunkt = {
  /** Ortstag der Einheit, "YYYY-MM-DD". */
  date: string;
  /** Ortszeit in den Ziffern ("2026-12-20 22:31:05", Strava mit falschem "Z"). */
  startedAt: string | null;
  durationMin: number;
};

export type ZeitpunktNachEinheit = {
  /** Gilt die Einheit noch als gerade vorbei? Ohne Startzeit am selben Tag: ja (wie bisher). */
  frisch: boolean;
  /** Minuten seit dem Ende, wenn eine Startzeit da ist. */
  minutenSeitEnde: number | null;
  /** Der Satz fuer das Modell, nur wenn die Einheit NICHT frisch ist. */
  satz: string | null;
};

function tageZwischen(vonIso: string, bisIso: string): number | null {
  const von = Date.parse(`${vonIso}T00:00:00Z`);
  const bis = Date.parse(`${bisIso}T00:00:00Z`);
  if (!Number.isFinite(von) || !Number.isFinite(bis)) return null;
  return Math.round((bis - von) / 86_400_000);
}

function tagWort(tage: number, dateIso: string): string {
  if (tage <= 0) return "heute";
  if (tage === 1) return "gestern";
  const [, m, d] = dateIso.split("-");
  return `am ${d}.${m}.`;
}

function dauerText(minuten: number): string {
  if (minuten < 90) return `${minuten} Min`;
  const stunden = Math.round(minuten / 60);
  return `rund ${stunden} Std`;
}

function uhr(minuteDesTages: number): string {
  const m = ((minuteDesTages % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const NICHT_GERADE =
  "Sie ist NICHT gerade vorbei: schreib nicht 'gerade', 'eben' oder 'soeben', und gib keinen Hinweis, der nur direkt nach einer Einheit passt (Auslaufen, Dehnen, Essen oder Trinken jetzt).";

/**
 * Wie lange ist die Einheit her, und muss das Modell es wissen?
 *
 * Reine Funktion, damit der Test sie mit festen Zeiten ausfuehrt.
 */
export function zeitpunktNachEinheit(a: EinheitFuerZeitpunkt, jetzt: Date, zone: string): ZeitpunktNachEinheit {
  const heute = zonenTeile(jetzt, zone);
  const tage = tageZwischen(a.date, heute.iso);
  if (tage == null) return { frisch: true, minutenSeitEnde: null, satz: null };

  const start = ortszeitAusStempel(a.startedAt);
  if (!start) {
    // Ohne Startzeit (von Hand, manche Anbieter) laesst sich nur der Tag
    // vergleichen. Heute: wie bisher als gerade vorbei behandeln — die
    // Einheit kam eben an, und es gibt nichts, was dagegen spricht.
    if (tage <= 0) return { frisch: true, minutenSeitEnde: null, satz: null };
    return {
      frisch: false,
      minutenSeitEnde: null,
      satz: `ZEITPUNKT: Die Einheit war ${tagWort(tage, a.date)}, nicht heute, und kam erst jetzt an. ${NICHT_GERADE}`,
    };
  }

  const [h, m] = start.split(":").map(Number);
  const dauer = Math.max(0, Math.round(a.durationMin || 0));
  // Ende als Minute ab Mitternacht des Einheitstags; ueber Mitternacht hinaus
  // darf sie groesser als 1440 werden.
  const ende = h * 60 + m + dauer;
  const minuten = tage * 1440 + heute.minuten - ende;

  // Liegt das Ende in der Zukunft, stimmt etwas mit Zone oder Stempel nicht
  // (Einheit in einer anderen Zeitzone aufgezeichnet). Dann nichts behaupten.
  if (minuten <= NACH_EINHEIT_FRISCH_MIN) return { frisch: true, minutenSeitEnde: Math.max(0, minuten), satz: null };

  // Der Tag, an dem sie ENDETE — ein Lauf von 23:30 bis 00:40 endete am Tag danach.
  const endTagIso = shiftIsoDate(a.date, Math.floor(ende / 1440));
  const endTage = tageZwischen(endTagIso, heute.iso) ?? tage;
  return {
    frisch: false,
    minutenSeitEnde: minuten,
    satz: `ZEITPUNKT: Die Einheit endete ${tagWort(endTage, endTagIso)} um ${uhr(ende)} Uhr, vor ${dauerText(minuten)}, und kam erst jetzt an. ${NICHT_GERADE}`,
  };
}
