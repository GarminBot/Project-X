// Lebenszeichen des Hintergrund-Takts.
//
// Warum das ueberhaupt noetig ist: der 10-Minuten-Takt existiert NUR ausserhalb
// dieses Repos. Vercel Hobby erlaubte hoechstens einen Lauf pro Tag und Job
// (haeufigere Ausdruecke liessen das DEPLOYMENT scheitern, nicht nur den Job),
// deshalb kam der eigentliche Takt von einem externen Cron-Dienst — und der
// bleibt auch auf Pro das erste Bein; Vercels eigener Cron (alle 30 Minuten,
// activity-check-vercel) ist das Netz darunter. Faellt der externe Dienst
// aus, laeuft die App weiter — nur eben ohne Rueckmeldung nach dem Training,
// ohne geplante Erinnerungen, ohne Alarme, ohne Uhr-Push und ohne das Abholen
// fertiger Plan-Batches. Von aussen sieht das aus wie ein ruhiger Tag.
//
// Diese Fehlerklasse ist hier zweimal eingetreten und beide Male erst durch eine
// Beschwerde aufgefallen (46 Minuten und einmal vier Stunden Luecke; am 08.08.
// bekamen zwei von drei Athleten tagelang keine Morgennachricht).
//
// Schreiben darf NIE werfen: ein Diagnose-Eintrag, der den Sync mitreisst, waere
// schlimmer als gar keiner.
import { eq, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { systemPulse } from "@/db/schema";
import { todayIsoIn, wochenMontag } from "./time";

// "watchdog-erwartet-seit" ist KEIN Lebenszeichen, sondern der Startpunkt der
// Verfallsuhr (WATCHDOG_GRENZE_MIN): der externe Tick setzt sie einmalig, wenn
// es noch gar keine Watchdog-Zeile gibt. Ohne sie waere "nie gelaufen" von "die Tabelle ist neu"
// nicht zu unterscheiden — und genau daraus entstand am 19.08. um 09:21 der
// erste, falsche ops-Alarm, keine zwoelf Stunden nach dem Deploy der Tabelle.
// Bewusst eine EIGENE Zeile: in die Watchdog-Zeile zu schreiben wuerde einen
// Lauf vortaeuschen, den es nie gab, und damit einen echten Ausfall verdecken.
// "lauf-*" ist das ENDE eines Cron-Laufs mit seinen Zahlen — das Gegenstueck
// zu "tick-*", das den ANFANG festhaelt. Zusammen beantworten sie zwei Fragen,
// die einzeln nicht zu beantworten waren:
//
//   1. "Werden Athleten vertagt?" — checked und deferred standen bisher NUR im
//      HTTP-Antwortkoerper, und den wirft der externe Cron-Dienst weg. Damit war
//      "reicht die Schleife noch?" eine Meinung, keine Messung.
//   2. "Wurde der Lauf abgeschnitten?" — ist der lauf-Eintrag deutlich AELTER
//      als der zugehoerige tick-Eintrag, hat Vercel die Function bei maxDuration
//      hart beendet. Das umgeht jedes catch und jedes finally, es gibt also
//      keinen anderen Weg, es zu sehen.
//
// EHRLICHE GRENZE: das ist der LETZTE Lauf, kein Maximum und kein Verlauf. Eine
// gelegentliche Vertagung bleibt damit unsichtbar; eine systematische nicht,
// denn bei sechs Ticks pro Stunde trifft man sie fast immer an. Fuer die Frage,
// die hier ansteht ("traegt die Schleife noch?"), reicht das — fuer eine
// Kapazitaetsplanung braeuchte es einen Verlauf.
// "kontingent-*" haelt fest, wie voll das Kontingent eines Anbieters ist.
//
// Warum das hierher gehoert: Stravas Limit gilt fuer die GANZE Anwendung, nicht
// pro Athlet (lib/strava.ts limitAus). Strava liefert den Stand bei jeder
// Antwort mit, und der Code liest ihn seit jeher — aber nur in ein
// console.warn, und Vercels Logs sind von hier aus nicht einsehbar. Damit war
// "wie nah sind wir am Limit?" eine Rechnung, keine Messung; und der
// Sync-Takt (lib/sync.ts MIN_AUTO_SYNC_INTERVAL_MS) haengt genau daran.
//
// Gemessen am 25.08. ueber einen Einzelabruf: 164/2000 im Tag bei vier
// Athleten und HALBEM Durchsatz (zwei von vier pro Tick). Bei vollem
// Durchsatz waeren es rund 520/Tag — die Decke laege also bei etwa 15
// Athleten, nicht bei 100. Diese Zeile macht die Zahl laufend sichtbar,
// statt sie einmal von Hand zu holen.
export type PulsId =
  // Welcher Commit gerade bedient — geschrieben bei jedem Hintergrund-Lauf.
  | "version"
  | "tick-extern"
  | "tick-vercel"
  | "watchdog"
  | "watchdog-erwartet-seit"
  | "lauf-activity-check"
  | "lauf-morning-briefing"
  | "lauf-nutrition-check"
  | "lauf-plan-review"
  | "lauf-wochenplanung"
  | "lauf-healthkit-compact"
  | "kontingent-strava"
  // Wie die letzte "Passwort vergessen"-Anfrage ausgegangen ist — OHNE die
  // Adresse. Das Formular antwortet aus Prinzip immer dasselbe; ohne diese
  // Zeile ist "kein Konto zu dieser Adresse" von "Mail unterwegs, schau im
  // Spam" nicht zu unterscheiden, auch nicht fuer den Betreiber.
  | "reset-anfrage"
  // Anwendungsweite Pause nach einem 429. Anwendungsweit ist hier richtig und
  // steht so im Code: ein Strava-429 heisst nicht "bei diesem Athleten stimmt
  // etwas nicht", sondern "alle warten bis zum naechsten Fenster"
  // (lib/strava.ts StravaLimitError). Bewusst KEINE Analogie zu Garmin — dort
  // ist die Sperre an den Athleten gebunden, weil dort das KONTO gesperrt wird.
  | "sperre-strava"
  // Je Kalenderwoche (Montag), was die Pruefung vor dem Senden gefunden hat (AussagenZahlen).
  | `aussagen-${string}`;
export type Puls = { at: Date; note: string | null };

export async function merkePuls(id: PulsId, note?: string): Promise<void> {
  try {
    await db
      .insert(systemPulse)
      .values({ id, at: new Date(), note: note ?? null })
      .onConflictDoUpdate({ target: systemPulse.id, set: { at: new Date(), note: note ?? null } });
  } catch (err) {
    console.error(`merkePuls(${id}) fehlgeschlagen:`, err);
  }
}

/**
 * Was die Pruefung vor dem Senden (lib/aussagenPruefung.ts) in einer Woche fand, fuer die Messgroessen auf
 * /admin/technik: im Entwurf erkannt und aufgehalten, und ungeprueft hinaus, weil der Stand nicht lesbar
 * war. Aus den gesendeten Texten laesst sich beides nicht mehr ablesen.
 */
export type AussagenZahlen = Partial<Record<"zusage" | "plan" | "zusageUngeprueft" | "planUngeprueft" | "eingabeGekuerzt" | "eingabeAbgewiesen", number>>;

/** Zaehlt zur Woche dazu, in EINER Anweisung: zwei Antworten zugleich ueberschreiben sich nicht. */
export async function zaehleAussagen(zahlen: AussagenZahlen, montag = wochenMontag(todayIsoIn(null))): Promise<void> {
  const id: PulsId = `aussagen-${montag}`;
  try {
    await db
      .insert(systemPulse)
      .values({ id, at: new Date(), note: JSON.stringify(zahlen) })
      .onConflictDoUpdate({
        target: systemPulse.id,
        set: {
          at: new Date(),
          note: sql`(select jsonb_object_agg(z.k, z.n)::text from (
            select x.key as k, sum(x.value::int) as n from (
              select * from jsonb_each_text(system_pulse.note::jsonb)
              union all
              select * from jsonb_each_text(excluded.note::jsonb)
            ) x group by x.key
          ) z)`,
        },
      });
  } catch (err) {
    console.error(`zaehleAussagen(${montag}) fehlgeschlagen:`, err);
  }
}

/** Montag zu Zahlen, alle Wochen seit dem Einbau. */
export async function leseAussagen(): Promise<Map<string, AussagenZahlen>> {
  const zeilen = await db.select({ id: systemPulse.id, note: systemPulse.note }).from(systemPulse).where(like(systemPulse.id, "aussagen-%"));
  return new Map(zeilen.map((z) => [z.id.slice("aussagen-".length), JSON.parse(z.note ?? "{}") as AussagenZahlen]));
}

/**
 * Festhalten, welcher Commit gerade bedient.
 *
 * ── WOFUER, UND WARUM ES DAS BRAUCHT ───────────────────────────────────────
 *
 * Von aussen war nicht feststellbar, welche Code-Version live ist. Fuer die
 * meisten Aenderungen ist das folgenlos; fuer eine geht es nicht ohne.
 *
 * Beim ENTFERNEN einer Spalte ist die Reihenfolge zwingend: erst den Code
 * deployen, der sie nicht mehr kennt, DANN droppen. Laeuft beim Drop noch der
 * alte Code, faellt jede Seite mit 42703 aus — er selektiert eine Spalte, die
 * es nicht mehr gibt. Ohne Versionsangabe bleibt nur Warten und Hoffen, und
 * genau das ist am 26.08. schiefgegangen: die drei chat_summary-Spalten
 * wurden rund 15 Minuten nach dem Push gedroppt, fuenf Minuten spaeter
 * scheiterte der plan-review-Lauf fuer alle vier Athleten, und der Drop
 * musste zurueckgerollt werden.
 *
 * Vercel setzt VERCEL_GIT_COMMIT_SHA in jeder Bereitstellung. Diese Zeile
 * macht daraus eine Frage, die sich mit einer Abfrage beantworten laesst:
 * bedient die Bereitstellung schon den Commit, der die Spalte nicht mehr
 * kennt? Erst dann darf gedroppt werden.
 *
 * Lokal ist die Variable leer — dann wird nichts geschrieben, statt "unknown"
 * einzutragen und die Zeile wertlos zu machen.
 */
export async function merkeVersion(): Promise<void> {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (!sha) return;
  const zweig = process.env.VERCEL_GIT_COMMIT_REF ?? "?";
  await merkePuls("version", `${sha.slice(0, 7)} (${zweig})`);
}

export async function lesePuls(id: PulsId): Promise<Puls | null> {
  try {
    const [row] = await db.select().from(systemPulse).where(eq(systemPulse.id, id)).limit(1);
    return row ? { at: row.at, note: row.note } : null;
  } catch (err) {
    console.error(`lesePuls(${id}) fehlgeschlagen:`, err);
    return null;
  }
}

/**
 * Ab wann der externe Takt als tot gilt.
 *
 * Der Takt ist auf 10 Minuten ausgelegt. 60 Minuten lassen also fuenf
 * ausgelassene Laeufe zu, bevor Alarm ausgeloest wird — genug Luft fuer die
 * ueblichen Aussetzer eines Gratis-Cron-Dienstes, kurz genug, dass ein echter
 * Ausfall noch am selben Tag auffaellt.
 */
export const TAKT_GRENZE_MIN = 60;

/**
 * Ab wann der Watchdog selbst als tot gilt (geprueft vom externen Tick).
 *
 * ── DIE ALTE SCHWELLE WAR ARITHMETISCH UNMOEGLICH ──────────────────────────
 *
 * Hier standen 36 Stunden, mit der Begruendung, das lasse "einen ausgelassenen
 * Tageslauf zu". Das kann nicht stimmen. Bei einem TAEGLICHEN Lauf mit bis zu
 * 59 Minuten Streuung sind die groessten zulaessigen Luecken:
 *
 *   kein Lauf ausgelassen  ->  bis  25 h
 *   EIN Lauf ausgelassen   ->  bis  49 h     <- 36 h liegt darunter
 *   zwei ausgelassen       ->  bis  73 h
 *
 * Ein einziger verpasster Lauf erzeugt also eine Luecke von bis zu 49 Stunden,
 * und der Alarm faellt bei 36 — rund zwoelf Stunden BEVOR der naechste Lauf
 * ueberhaupt faellig waere. Die Schwelle tolerierte damit gar nichts.
 *
 * Belegt: drei Alarme in acht Tagen (19.08., 21.08. 02:41, 26.08. 02:20),
 * jeder exakt 36 h nach dem letzten Lauf um 14:14 — und jedes Mal war der
 * 10-Minuten-Takt nachweislich gesund. Ein Alarm, der alle paar Tage ohne
 * Handlungsbedarf eintrifft, bringt einem bei, Alarme zu ignorieren; damit
 * beschaedigt er genau den einen, auf den es ankommt.
 *
 * ── DIE NEUE (bis 07.09.2026: 52 h bei zwei Tageslaeufen) ────────────────
 *
 * Seit dem Pro-Tarif laeuft der Watchdog STUENDLICH (vercel.json, ein
 * Eintrag statt zweier Attrappen). Dieselbe Regel, neu gerechnet: die Schwelle
 * muss ueber der groessten legitimen Luecke bei den tolerierten Aussetzern
 * liegen und unter der naechsten. Toleriert werden fuenf ausgelassene
 * Stundenlaeufe — dasselbe Mass wie TAKT_GRENZE_MIN fuer den 10-Minuten-Takt:
 *
 *   fuenf ausgelassen  ->  Luecke bis 6 h (+ Streuung)
 *   sechs ausgelassen  ->  Luecke bis 7 h
 *
 * 6 h 30 min liegt dazwischen. Ein Alarm heisst damit: seit ueber sechs
 * Stunden ist keiner von sechs Versuchen durchgekommen — ein Befund, und er
 * kommt am selben Tag statt nach zwei.
 *
 * WENN DER ZEITPLAN GEAENDERT WIRD, MUSS DIESE ZAHL MIT. Die Regel lautet:
 * Schwelle > (tolerierte ausgelassene Laeufe + 1) × Intervall + Streuung.
 * tests/watchdogSchwelle.test.mjs rechnet das aus vercel.json nach.
 */
export const WATCHDOG_GRENZE_MIN = 6 * 60 + 30;

export function alterMinuten(puls: Puls | null, jetzt = Date.now()): number | null {
  return puls ? Math.round((jetzt - puls.at.getTime()) / 60_000) : null;
}

/**
 * Die Zahlen eines abgeschlossenen Cron-Laufs festhalten.
 *
 * Bewusst als kurzer Text in `note` statt als eigene Tabelle: die Spalte gibt
 * es, es braucht keine Migration, und mehr als den letzten Lauf will hier
 * niemand lesen. Wirft nie — dieselbe Regel wie bei merkePuls.
 */
export type CronRoute = "activity-check" | "morning-briefing" | "nutrition-check" | "plan-review" | "wochenplanung" | "healthkit-compact";

export async function merkeLauf(
  route: CronRoute,
  zahlen: {
    checked?: number;
    deferred?: number;
    errors?: number;
    dauerMs?: number;
    reserveMs?: number;
    /** Angestossen, aber ohne Antwort — der dritte Zustand des Fan-outs. */
    offen?: number;
    /** Arbeiter-Route hat abgewiesen (401/404/400), im Verteiler nachgeholt. */
    abgelehnt?: number;
    /** Wie viele Bahnen gleichzeitig liefen. 1 = sequenziell wie frueher. */
    bahnen?: number;
    /**
     * Kurzer Klartext, wenn die Zahlen allein nicht reichen.
     *
     * Gebraucht fuer den Fall, in dem alle Bahnen unbeantwortet bleiben: die
     * Zahl "offen=4" sagt nicht, WARUM. Der Grund (falsche Ziel-Adresse, Route
     * nicht deployt, Frist abgelaufen) steht an der Stelle laengst zur
     * Verfuegung und wurde bisher verworfen.
     */
    hinweis?: string;
    /** Startmarke: der Lauf hat begonnen, das Ergebnis steht noch aus. */
    laeuft?: boolean;
  },
): Promise<void> {
  // Der Start ueberschreibt die Zahlen des Vorlaufs bewusst. Sonst waere nach
  // einem Abbruch nicht zu unterscheiden, ob die Zahlen von DIESEM Lauf
  // stammen oder vom letzten, der noch durchkam — und genau diese Verwechslung
  // wuerde einen Dauerausfall als gesunden Betrieb ausweisen.
  if (zahlen.laeuft) {
    await merkePuls(`lauf-${route}` as PulsId, "laeuft seit gerade eben");
    // Am START festhalten, welcher Commit bedient — nicht am Ende. Bricht der
    // Lauf ab, ist die Version trotzdem bekannt, und genau dann braucht man
    // sie.
    await merkeVersion();
    return;
  }
  const teile = [
    zahlen.checked !== undefined ? `angesehen=${zahlen.checked}` : null,
    zahlen.deferred !== undefined ? `vertagt=${zahlen.deferred}` : null,
    zahlen.errors !== undefined ? `fehler=${zahlen.errors}` : null,
    // Nur zeigen, wenn es sie gibt: eine Zeile voller Nullen liest sich
    // schlechter als eine kurze, und drei der vier Routen kennen sie gar nicht.
    zahlen.offen ? `offen=${zahlen.offen}` : null,
    zahlen.abgelehnt ? `abgelehnt=${zahlen.abgelehnt}` : null,
    zahlen.dauerMs !== undefined ? `dauer=${Math.round(zahlen.dauerMs / 1000)}s` : null,
    zahlen.reserveMs !== undefined ? `reserve=${Math.round(zahlen.reserveMs / 1000)}s` : null,
    zahlen.bahnen !== undefined ? `bahnen=${zahlen.bahnen}` : null,
    // Gekuerzt: die Notiz ist eine Zeile auf /admin, kein Protokoll. Der
    // vollstaendige Text steht in der Alarmnachricht.
    zahlen.hinweis ? `— ${zahlen.hinweis.slice(0, 160)}` : null,
  ].filter(Boolean);
  await merkePuls(`lauf-${route}` as PulsId, teile.join(" "));
}

/**
 * Wie voll das Kontingent eines Anbieters ist.
 *
 * Gedrosselt, weil der Aufrufer bei JEDER HTTP-Antwort des Anbieters
 * vorbeikommt: ein Sync macht mehrere externe Requests, und ohne Drossel waere
 * das ein Schreibvorgang pro Request.
 *
 * Die Drossel liegt im PROZESSSPEICHER und ist damit pro Invocation.
 *
 * ── WAS DER FAN-OUT DARAN GEAENDERT HAT ────────────────────────────────────
 *
 * Frueher lief die ganze Athleten-Schleife in EINER Invocation — die Drossel
 * buendelte also ueber alle Athleten hinweg, und es blieben ein bis zwei
 * Schreibvorgaenge pro Tick. Seit dem Fan-out ist jeder Athlet ein eigener
 * Prozess: die Buendelung wirkt nur noch INNERHALB eines Athleten, und k
 * Arbeiter schreiben dieselbe Zeile in unbestimmter Reihenfolge.
 *
 * Das ist hingenommen, nicht uebersehen. Der Wert waechst innerhalb eines
 * Kontingent-Fensters monoton, die Zeile traegt also ohnehin ungefaehr den
 * hoechsten Stand — und genau darauf kommt es an, weil sie eine BREMSE speist
 * (lib/fanout.ts stravaDeckel), keine Abrechnung. Ein zu niedrig gelesener
 * Stand bremst spaeter, nie frueher; die harte Obergrenze pro Tick wirkt
 * unabhaengig davon.
 *
 * Die Alternative waere eine bedingte Schreiboperation ("nur wenn groesser"),
 * also eine neue Reservierungsfunktion fuer einen Wert, den niemand exakt
 * braucht. Der Preis waere hoeher als der Gewinn.
 */
const KONTINGENT_DROSSEL_MS = 15_000;
const zuletztGemerkt = new Map<string, number>();

export async function merkeKontingent(
  anbieter: "strava",
  stand: { zaehler: string; usage: number; limit: number },
): Promise<void> {
  const jetzt = Date.now();
  const vorher = zuletztGemerkt.get(anbieter);
  if (vorher !== undefined && jetzt - vorher < KONTINGENT_DROSSEL_MS) return;
  zuletztGemerkt.set(anbieter, jetzt);
  const prozent = stand.limit > 0 ? Math.round((stand.usage / stand.limit) * 100) : 0;
  await merkePuls(
    `kontingent-${anbieter}` as PulsId,
    `${stand.zaehler} ${stand.usage}/${stand.limit} (${prozent} %)`,
  );
}
