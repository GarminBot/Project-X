// Wann auf einen anderen Anbieter gewechselt wird — und wann eben nicht.
//
// ── DER BEFUND, DER DIESE DATEI PRAEGT ──────────────────────────────────────
// Gemessen am 17.08. gegen die echten Anbieter, 5 Laeufe je Variante:
//
//   allow_fallbacks:false (bis dahin)   ok 3/5, immer Fireworks
//   allow_fallbacks:true                ok 5/5, verteilt auf Together, Cloudflare
//
// Der Rueckfall, den wir brauchten, war nie Claude — es war der NAECHSTE
// OpenRouter-Anbieter derselben Liste, und der war abgeschaltet. Ein
// rate-limitierter Erstanbieter riss den Aufruf, obwohl drei gleich teure
// Alternativen danebenstanden. Deshalb ist der erste und wichtigste Schritt
// kein Retry-Mechanismus, sondern eine Zeile in der Anfrage.
//
// ── UND WAS KEIN GRUND FUER EINEN RUECKFALL IST ─────────────────────────────
// Der Auftrag verlangte ausdruecklich zu pruefen, ob DeepSeek bei Werkzeugen
// oder Streaming systematisch unzuverlaessig ist — dann waere das eine
// Eigenschaft fuer die Modell-Registry, kein Rueckfall bei jedem Request.
// Gemessen (je 6 Laeufe):
//
//   Flash  Werkzeuge             6/6, Werkzeug getroffen 6/6, Median  243 ms
//   Flash  Streaming             6/6,                          Median  251 ms
//   Flash  Werkzeuge+Streaming   6/6, Werkzeug getroffen 6/6, Median  231 ms
//   Pro    Werkzeuge             6/6, Werkzeug getroffen 6/6, Median  922 ms
//   Pro    Werkzeuge+Streaming   6/6, Werkzeug getroffen 6/6, Median 1277 ms
//
// 18 von 18 bei Flash, 12 von 12 bei Pro, Werkzeuge immer getroffen. Es gibt
// KEINE Faehigkeits-Schwaeche, die in die Registry gehoert — die Ausfaelle
// waren durchweg 429 vom geteilten Schluessel. Deshalb steht hier auch kein
// Flag, das Werkzeuge oder Streaming fuer DeepSeek sperrt.

/** Warum gewechselt wurde. Genau drei erlaubte Auslöser. */
export type RueckfallGrund =
  /** Bild an ein Modell ohne Bildverstaendnis. Streng genommen eine SPERRE, kein Rueckfall — wird auch so protokolliert. */
  | "sperre"
  /** Der Anbieter hat einen Fehler geliefert, und ein Wiederholungsversuch hat nicht geholfen. */
  | "provider_fehler"
  /** Die eigene Frist ist abgelaufen. */
  | "timeout";

/**
 * Lohnt sich ein zweiter Versuch?
 *
 * 429 und 5xx heilen von selbst, ein Netzwerkabbruch auch. 401/403 (Schluessel)
 * und 400 (Anfrage kaputt) heilen NICHT — dort waere ein Retry nur die doppelte
 * Wartezeit vor demselben Fehler.
 */
export function istVoruebergehend(err: unknown): boolean {
  const t = String(err);
  if (/\b(401|403|400|404)\b/.test(t)) return false;
  return /\b(408|409|429|5\d\d)\b/.test(t) || /fetch failed|network|ECONN|socket|terminated/i.test(t);
}

/** Frist abgelaufen (eigener Controller, AbortSignal.timeout oder unser Zeitbudget). */
export function istZeitueberschreitung(err: unknown): boolean {
  // Ueber den NAMEN statt ueber die Klasse: ein Import aus kontext.ts waere
  // hier eine Abhaengigkeit in die falsche Richtung (kontext.ts kennt
  // rueckfall.ts nicht, und das soll so bleiben).
  if (err instanceof Error && err.name === "ZeitbudgetErschoepft") return true;
  const t = String(err);
  return /abort|timeout|timed out|\b408\b/i.test(t);
}

/**
 * GENAU EIN Wiederholungsversuch mit kurzer Wartezeit — mehr nicht.
 *
 * Ein Chat-Aufruf laeuft in einer Vercel-Function mit hartem Zeitdeckel; jede
 * weitere Runde frisst Budget, das die Antwort selbst braucht. Und bei einem
 * Anbieterausfall hilft die dritte Runde ohnehin nicht, sondern der Wechsel.
 */
export const BACKOFF_MS = Number(process.env.LLM_BACKOFF_MS || "600");

export async function mitWiederholung<T>(
  fn: () => Promise<T>,
  opts: { label: string; model: string } ,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!istVoruebergehend(err)) throw err;
    console.warn(
      `[llm] ${opts.label}/${opts.model}: voruebergehender Fehler, EIN Wiederholungsversuch in ${BACKOFF_MS} ms — ${String(err).slice(0, 140)}`,
    );
    await new Promise((r) => setTimeout(r, BACKOFF_MS));
    return fn();
  }
}

// ── SICHERUNG GEGEN DAUERAUSFALL ───────────────────────────────────────────
//
// Faellt ein Anbieter laenger aus, soll nicht JEDER Request erst 20 Sekunden
// warten und dann Claude bezahlen. Nach N Fehlschlaegen in Folge wird der
// Umweg fuer eine Weile uebersprungen.
//
// BEWUSST IM PROZESSSPEICHER, und das ist eine ehrlich begrenzte Loesung: auf
// Vercel hat jede Invocation ihren eigenen Speicher, die Sicherung greift also
// nur innerhalb einer warmen Instanz. Genau dort richtet sie aber den Schaden
// an, um den es geht — mehrere Aufrufe kurz hintereinander (Werkzeug-Runde
// plus Abschluss, oder eine Post-Workout-Schleife). Eine datenbankgestuetzte
// Variante waere ein Schreibzugriff pro Fehlschlag, und dieselbe Wirkung.
const AUSLOESER = Number(process.env.LLM_BREAKER_FEHLER || "3");
const SPERRE_MS = Number(process.env.LLM_BREAKER_MS || String(2 * 60 * 1000));

type Zustand = { fehler: number; offenBis: number };
const zustand = new Map<string, Zustand>();

/** Wird der Umweg ueber den fremden Anbieter gerade uebersprungen? */
export function sicherungOffen(model: string): boolean {
  const z = zustand.get(model);
  if (!z) return false;
  if (z.offenBis > Date.now()) return true;
  if (z.offenBis > 0) zustand.set(model, { fehler: 0, offenBis: 0 }); // Frist um: neu versuchen
  return false;
}

export function meldeFehlschlag(model: string): void {
  const z = zustand.get(model) ?? { fehler: 0, offenBis: 0 };
  z.fehler++;
  if (z.fehler >= AUSLOESER) {
    z.offenBis = Date.now() + SPERRE_MS;
    console.warn(
      `[llm] Sicherung fuer ${model} ausgeloest: ${z.fehler} Fehlschlaege in Folge, ` +
        `naechste ${Math.round(SPERRE_MS / 1000)} s wird der Umweg uebersprungen — der Aufrufer entscheidet ueber den Ersatz (Kreuz-Rueckfall oder Fehler).`,
    );
  }
  zustand.set(model, z);
}

export function meldeErfolg(model: string): void {
  if (zustand.has(model)) zustand.set(model, { fehler: 0, offenBis: 0 });
}

/** Nur fuer Tests — sonst gibt es keinen Grund, den Zustand von aussen zu leeren. */
export function _sicherungZuruecksetzen(): void {
  zustand.clear();
}

/**
 * Der Anbieter hat keine Antwort geliefert — und es gibt keinen Ersatz.
 *
 * Bewusst eine eigene Klasse: seit Phase 4 kreuzt der Chat zwar automatisch
 * auf das OpenRouter-Gegenmodell — aber NIE auf Anthropic, und diese Klasse
 * fliegt genau dann, wenn auch das Gegenmodell nicht geht (Ausfall, Sicherung
 * offen, Bild-Gate). Der Aufrufer muss den Fall erkennen koennen, um dem
 * Athleten etwas Ehrliches zu sagen; ein roher fetch-Fehler waere dafuer zu
 * unspezifisch.
 */
export class AnbieterNichtErreichbar extends Error {
  model: string;
  grund: RueckfallGrund;
  constructor(model: string, grund: RueckfallGrund, opts?: { cause?: unknown }) {
    super(
      grund === "timeout"
        ? `${model} hat innerhalb der Frist nicht geantwortet.`
        : `${model} ist gerade nicht erreichbar.`,
    );
    this.name = "AnbieterNichtErreichbar";
    this.model = model;
    this.grund = grund;
    if (opts?.cause !== undefined) this.cause = opts.cause;
  }
}

/**
 * Was der Athlet liest, wenn gar nichts kam.
 *
 * Seit dem Wegfall des stillen Modellwechsels im Chat ist das der sichtbare
 * Fall — vorher bekam er eine schwaechere Antwort und merkte nur, dass der
 * Coach "duemmer" geworden war. Ein roher API-Fehlertext waere die andere
 * schlechte Variante: er nennt Modellnamen und Statuscodes, mit denen niemand
 * etwas anfangen kann. Die technische Meldung steht weiterhin im Log und in
 * der Turn-Spur.
 *
 * Seit dem 23.12.2026 ohne das Wort «Modell» (R-154): der Athlet schreibt mit
 * seinem Coach, nicht mit einem Modell (tests/ausfalltexte.test.mjs). Wer hier
 * einen Satz aendert, traegt ihn in FEHLER_SAETZE nach (lib/gleicheNachricht.ts).
 */
export function athletenFehlertext(err: unknown): string {
  if (err instanceof AnbieterNichtErreichbar) {
    return err.grund === "timeout"
      ? "Das hat gerade zu lange gedauert. Schick die Frage nochmal — beim zweiten Versuch klappt es meistens."
      : "Ich kann dir gerade nicht antworten. Versuch es in ein paar Minuten nochmal.";
  }
  return "Da ist bei mir gerade etwas schiefgelaufen. Versuch es nochmal.";
}
