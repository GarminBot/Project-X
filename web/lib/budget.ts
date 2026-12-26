// Kostenmessung und Notbremsen — pro Athlet und fuer die Installation.
//
// KEINE DROSSELUNG (Entscheid des Betreibers, 22.08. und 07.09.2026). Der
// Auftrag lautet woertlich: "ich brauche keine drosselung, einfach ein
// sicherheitsmechanismus, dass mein api key nicht ausgenutzt werden kann."
// EINE AUSNAHME ist gebaut, aber ausgeschaltet (R-137, Fynn 22.12.2026): ab 80 %
// des Monatsbudgets liefe der CHAT dieses Kontos auf einem guenstigeren Modell
// (chatAusweich in lib/modelRouting.ts, Schalter STARTWERTE.kosten.ausweichAn,
// nur mit Fynns Ja). Sonst gilt der Entscheid weiter: keine kuerzeren Antworten,
// keine weggelassenen Funktionen, keine gedrosselten Nachrichten, und Planung,
// Berichte und Alarm merken vom Budgetstand nichts.
//
// Deshalb gibt es hier nur zwei Sorten von Zahlen:
//
//   1. MESSUNG — anteil, monatUsd, tagUsd, chatHeute. Sie stehen auf /admin
//      und aendern das Verhalten nicht, ausser `anteil` im Chat (siehe oben).
//   2. NOTBREMSEN — harte Grenzen, die einen Missbrauch oder einen
//      Programmfehler in ihren Kosten begrenzen. Keine Sparstufe, keine
//      kuerzeren Antworten: entweder laeuft alles normal, oder es stoppt. (Die Stufen 60/80/85 % gab es bis zum 22.08.,
//      ihr Rest bis zum 07.09.; sie sparten per Konstruktion nichts — bezahlt
//      werden erzeugte Tokens, nicht Obergrenzen — und schnitten nur ab.)
//
// WAS DIE NOTBREMSEN NICHT KOENNEN: einen GESTOHLENEN Schluessel schuetzen.
// Wer OPENROUTER_API_KEY selbst besitzt, ruft OpenRouter direkt — an dieser
// Datei vorbei. Dagegen helfen drei Dinge, und keines davon ist Code hier:
// der Schluessel liegt ausschliesslich serverseitig (kein NEXT_PUBLIC_, kein
// Client-Bundle — Sicherheits-Audit vom 05.09.2026), beim Anbieter steht ein
// Ausgabenlimit (bei OpenRouter vom Betreiber gesetzt), und ein Verdacht
// heisst rotieren. Diese Datei begrenzt, was ueber die APP moeglich ist: mit
// einem gestohlenen Cookie, einem Skript, einem Fehler in unserem Code.
//
// DIE DREI STUFEN, die ein Missbrauch ueber die App durchlaufen muss:
//   1. lib/rateLimit.ts — 30 Chat-Nachrichten je 10 Minuten und Konto.
//   2. Notbremse je Athlet (NOTBREMSE_USD im Monat) — danach genau eine
//      Antwort am Tag, keine ungefragten Nachrichten. Ein Fehler skaliert
//      nicht mit der Zahl der Konten: eine Schleife auf EINEM Konto reicht
//      (Session 19: ein haengender Datensatz liess denselben Kontext bis zu
//      190 Mal neu abrechnen). Deshalb athletenbezogen.
//   3. Notbremse der Installation (GESAMT_BUDGET_USD im Monat) — danach KEIN
//      Modellaufruf mehr, auf keinem Weg: die drei Transporte in lib/llm
//      pruefen sie selbst (sperreBeiGesamtbudget), darfChatten und
//      darfProaktiv frueher und mit einem Satz fuer den Athleten.
//
// SIE GELTEN FUER ALLE KONTEN. Bis zum 07.09.2026 nahm
// athlete_profiles.ohne_budgetlimit drei Konten von BEIDEN Notbremsen aus —
// ausgerechnet die des Betreibers und seiner Familie, also die wertvollsten
// Ziele fuer ein gestohlenes Cookie. Das Flag hat keine Wirkung mehr; die
// Spalte faellt in einem eigenen Schritt (Regel: erst der Code, dann der Drop).
//
// Der Gesundheitsalarm bleibt von den BUDGET-Stoppen ausgenommen
// (`istGeschuetzt`): er ist auf eine Nachricht am Tag und Athlet gedeckelt
// (claimNotification) und kann per Konstruktion keine Kosten treiben — sein
// Ausbleiben kann aber schaden. Von der PROBEZEIT ist er NICHT ausgenommen
// (Entscheid 07.09.2026): nach Tag 30 ohne Abo gibt es keine Modell-Nachricht,
// auch die nicht.

import { probezeitFuer, probezeitSperre, probezeitSperrtext } from "./probezeit";
import { leseGesamtkosten, leseKostenlage, type Kostenlage } from "./usage";
import { leseGesamtgrenze, type GesamtgrenzeQuelle } from "./gesamtgrenze";
import { pauseAntwort, pauseHinweis } from "./aboPause";
import { datumText } from "./abo";

/** Monatsbudget pro Athlet in US-Dollar — die Bezugsgroesse fuer `anteil` auf /admin und fuer die Notbremse. */
export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5");

/**
 * Ab dem Wievielfachen des Monatsbudgets die Notbremse je Athlet greift.
 *
 * Bei vier Konten und einem gemessenen Verbrauch von 1.6 bis 3.4 $ im Monat
 * ist das Zehnfache (50 $ je Athlet) im Normalbetrieb unerreichbar — es greift
 * nur, wenn etwas kaputt ist oder jemand das Konto missbraucht.
 */
export const NOTBREMSE_FAKTOR = Number(process.env.COACH_NOTBREMSE_FAKTOR || "10");
/** Die Notbremse je Athlet in Dollar. Gerechnet wird ueber `anteil`, das hier ist die Zahl fuer Menschen. */
export const NOTBREMSE_USD = BUDGET_USD * NOTBREMSE_FAKTOR;

/**
 * Obergrenze fuer die GESAMTE Installation im Monat, in US-Dollar.
 *
 * Das Budget pro Athlet deckelt den Einzelnen, nicht die Summe: zweihundert
 * Konten unter je 50 $ ergeben 10 000 $. 100 $ liegt klar ueber dem erwarteten
 * Betrieb (vier Konten, gemessen rund 4 $ je Konto und Monat) und faengt
 * trotzdem ein Weglaufen.
 *
 * WAS BEIM ERREICHEN PASSIERT (seit 07.09.2026): KEIN Modellaufruf mehr, auf
 * keinem Weg. Vorher lief hier eine Drosselung (guenstigstes Modell, kurze
 * Antworten) weiter — genau die stille Verschlechterung, die der Betreiber
 * nicht will. Ein Stopp ist ehrlicher: /admin zeigt die Grenze rot.
 *
 * Seit dem 01.12.2026 ist das nur noch der Rueckfall: WAS GILT, sagt
 * leseGesamtgrenze (lib/gesamtgrenze.ts), umstellbar auf /admin/technik ohne
 * Deploy. Diese Konstante liest nur noch die Umgebung.
 */
export const GESAMT_BUDGET_USD = Number(process.env.COACH_GESAMT_BUDGET_USD || "100");

/**
 * Ist die Installation als GANZES ueber der Grenze?
 *
 * Bewusst mit einem kurzen Zwischenspeicher: die Abfrage laeuft sonst bei
 * jedem einzelnen Modellaufruf ueber die komplette Abrechnungstabelle, und die
 * Antwort aendert sich in einer Minute nicht nennenswert. Der Preis: eine
 * Ueberschreitung greift bis zu eine Minute spaeter — bei einem Skript sind
 * das ein paar Cent, kein Loch.
 */
let gesamtStand: { wert: number; grenze: number; bis: number } | null = null;
const GESAMT_CACHE_MS = 60_000;
// Zustand ausserhalb der Datenbank, begruendet: das ist die Test-Naht fuer die
// Kostenquelle (tests/notbremseFuerAlle.test.mjs) — im Betrieb zeigt sie immer
// auf leseGesamtkosten, je Invocation neu, und wird nie umgestellt.
let gesamtkostenQuelle: () => Promise<number> = leseGesamtkosten;
// Dieselbe Naht fuer die Grenze (tests/gesamtgrenze.test.mjs). Die Grenze steht
// im selben Zwischenspeicher wie die Kosten und mit derselben Begruendung:
// eine Umstellung auf /admin/technik greift damit nach hoechstens einer Minute.
let grenzeQuelle: () => Promise<number | { usd: number; lesefehler?: boolean }> = leseGesamtgrenze;
// ── WAS GILT, WENN DIE EINSTELLUNG NICHT LESBAR IST (01.12.2026) ─────────
// Der zuletzt erfolgreich gelesene Wert DIESER Instanz, sonst die Umgebung
// (leseGesamtgrenze faellt selbst auf sie zurueck). Die Umgebung allein waere
// falsch, sobald auf /admin/technik eine hoehere Grenze steht: bei Kosten
// dazwischen sperrte ein einzelner Lesefehler den Coach. Und ein Rueckfall wird
// NIE zwischengespeichert — der naechste Aufruf liest neu, statt 60 s mit dem
// Rueckfall zu leben. Zustand ausserhalb der Datenbank, begruendet: er ist nur
// ein besserer Rueckfall als die Umgebung, nie die Quelle der Wahrheit.
let letzteGeleseneGrenze: number | null = null;

/** Nur fuer Tests: die Kostenquelle ersetzen (null = zurueck zur Datenbank) und den Zwischenspeicher leeren. */
export function setzeGesamtkostenQuelle(fn: (() => Promise<number>) | null): void {
  gesamtkostenQuelle = fn ?? leseGesamtkosten;
  gesamtStand = null;
}

/** Nur fuer Tests: die Grenze ersetzen (null = zurueck zu leseGesamtgrenze) und den Zwischenspeicher leeren. */
export function setzeGesamtgrenzeQuelle(fn: (() => Promise<number | { usd: number; lesefehler?: boolean }>) | null): void {
  grenzeQuelle = fn ?? leseGesamtgrenze;
  gesamtStand = null;
  letzteGeleseneGrenze = null;
}

/** Nach einer Umstellung auf /admin/technik: in DIESER Invocation sofort neu lesen. */
export function vergissGesamtstand(): void {
  gesamtStand = null;
}

export async function gesamtbudgetUeberschritten(): Promise<boolean> {
  try {
    if (!gesamtStand || Date.now() > gesamtStand.bis) {
      const [wert, roh] = await Promise.all([gesamtkostenQuelle(), grenzeQuelle()]);
      const g = typeof roh === "number" ? { usd: roh } : roh;
      const lesefehler = typeof roh === "object" && roh.lesefehler === true;
      if (!lesefehler) letzteGeleseneGrenze = Number(g.usd);
      const grenze = lesefehler && letzteGeleseneGrenze != null ? letzteGeleseneGrenze : Number(g.usd);
      // Mit Lesefehler nicht zwischenspeichern (bis = 0): der naechste Aufruf liest neu.
      gesamtStand = { wert: Number(wert), grenze, bis: lesefehler ? 0 : Date.now() + GESAMT_CACHE_MS };
    }
    if (gesamtStand.grenze <= 0) return false;
    if (gesamtStand.wert >= gesamtStand.grenze) {
      console.warn(
        `[Kosten] Gesamtbudget erreicht: ${gesamtStand.wert.toFixed(2)} von ${gesamtStand.grenze} $ — kein Modellaufruf mehr.`,
      );
      return true;
    }
    return false;
  } catch (err) {
    // Im Zweifel NICHT sperren: ein Datenbankproblem darf den Coach nicht
    // stillschweigend abschalten. Die Notbremse faengt Kosten, keine Ausfaelle.
    console.error("gesamtbudgetUeberschritten fehlgeschlagen:", err);
    return false;
  }
}

/**
 * Ab welchem Anteil der Gesamtgrenze der Betreiber gewarnt wird.
 *
 * Bis zum 15.09.2026 gab es zwischen "alles normal" und "JEDER Modellaufruf
 * gestoppt" keine Stufe, die irgendjemand erfuhr — der Stopp selbst stand nur
 * als console.warn im Vercel-Log. Der Waechter (app/api/cron/watchdog) meldet
 * jetzt per Telegram: einmal bei 80 % (Zeit, die Grenze zu pruefen oder zu
 * heben), einmal beim Stopp. Beides einmal am Tag, ueber dieselbe Reservierung
 * wie die anderen Betriebsmeldungen.
 */
export const BUDGET_WARNSCHWELLE = 0.8;

export type BudgetAlarmStufe = "warnung" | "stopp";

/** Rein: welcher Alarm zum Anteil gehoert — null, wenn keiner. */
export function budgetAlarmStufe(anteil: number): BudgetAlarmStufe | null {
  if (!Number.isFinite(anteil)) return null;
  if (anteil >= 1) return "stopp";
  if (anteil >= BUDGET_WARNSCHWELLE) return "warnung";
  return null;
}

/** Nur fuer die Anzeige auf /admin — ohne Zwischenspeicher, immer frisch. */
export async function gesamtlage(): Promise<{ ausgegebenUsd: number; grenzeUsd: number; quelle: GesamtgrenzeQuelle; anteil: number }> {
  const [ausgegebenUsd, grenze] = await Promise.all([leseGesamtkosten(), leseGesamtgrenze()]);
  return {
    ausgegebenUsd,
    grenzeUsd: grenze.usd,
    quelle: grenze.quelle,
    anteil: grenze.usd > 0 ? ausgegebenUsd / grenze.usd : 0,
  };
}

export class GesamtbudgetErreicht extends Error {
  readonly label: string;
  constructor(label: string) {
    super(`Gesamtbudget der Installation erreicht — "${label}" nicht ausgefuehrt.`);
    this.name = "GesamtbudgetErreicht";
    this.label = label;
  }
}

/**
 * Die dritte Stufe, an der Stelle, an der JEDER Modellaufruf vorbeikommt.
 *
 * Die drei Transporte in lib/llm (frageModell, chatAufruf,
 * strukturierterAufruf) rufen das, bevor sie einen Request bauen. darfChatten
 * und darfProaktiv pruefen dieselbe Grenze frueher und geben dem Athleten
 * einen Satz — hier ist das Netz fuer alles andere (Bilder, Recherche,
 * Transkription, Plan, PDF), damit kein Weg an der Grenze vorbeifuehrt. Ein
 * Guard-Test haelt fest, dass es keinen vierten Weg zum Modell gibt.
 */
export async function sperreBeiGesamtbudget(label: string, userId?: string | null): Promise<void> {
  // Die Abo-Pause vor allem anderen, auch vor dem Alarm-Schutz: der Athlet hat
  // "keine KI-Aufrufe, die Geld kosten" gewaehlt (Fynn, 03.11.2026), und das
  // gilt fuer JEDEN Weg — Essensfoto, Sprachnachricht, PDF, Uhr, Planung.
  if (userId) await sperreBeiAboPause(label, userId);
  if (istGeschuetzt(label)) return;
  if (await gesamtbudgetUeberschritten()) throw new GesamtbudgetErreicht(label);
  if (userId && !NUR_UEBER_GATE.has(label) && (await notbremseGreift(userId))) {
    throw new NotbremseErreicht(label, userId);
  }
}

// ── DIE ABO-PAUSE IM TRANSPORT (03.11.2026, lib/aboPause.ts) ──────────────
//
// darfChatten und darfProaktiv antworten frueher und mit einem Satz. Hier ist
// das Netz fuer alles, was an beiden vorbeifuehrt. Gelesen wird derselbe Anker
// wie fuer die Probezeit (60 s zwischengespeichert, lib/probezeit.ts) — mit
// umgelegtem Schalter, wie jede andere Sperre der Bezahlschranke. Die
// abgelaufene Probezeit sperrt hier bewusst NICHT mit: das waere eine
// Verhaltensaenderung fuer andere Konten, um die niemand gebeten hat.

export class AboPausiert extends Error {
  readonly label: string;
  readonly userId: string;
  constructor(label: string, userId: string, bis: string) {
    // Der Text ist fuer den Athleten: die Aufrufer zeigen err.message an.
    super(pauseHinweis(bis));
    this.name = "AboPausiert";
    this.label = label;
    this.userId = userId;
  }
}

async function sperreBeiAboPause(label: string, userId: string): Promise<void> {
  const lage = await probezeitFuer(userId);
  if (lage?.status === "pausiert") throw new AboPausiert(label, userId, lage.bis);
}

/**
 * Die automatische Antwort, wenn das Abo gerade pausiert ist — sonst null.
 *
 * Fuer die Eingaenge, die VOR darfChatten ein Modell rufen wuerden: eine
 * Sprachnachricht wird zuerst transkribiert, ein PDF zuerst gelesen. Dort
 * soll der Athlet dieselbe Antwort mit demselben Knopf bekommen wie auf eine
 * getippte Nachricht — nicht "die Sprachnachricht konnte ich nicht verarbeiten".
 */
export async function aboPauseAntwort(userId: string): Promise<string | null> {
  const lage = await probezeitFuer(userId);
  return lage?.status === "pausiert" ? pauseAntwort(lage.bis) : null;
}

/** Derselbe Satz ohne Knopf (lib/aboPause.ts pauseHinweis) — fuer Wege ohne Chat. */
export async function aboPauseHinweis(userId: string): Promise<string | null> {
  const lage = await probezeitFuer(userId);
  return lage?.status === "pausiert" ? pauseHinweis(lage.bis) : null;
}

// ── DIE NOTBREMSE JE ATHLET IM TRANSPORT (15.09.2026) ─────────────────────
//
// Bis dahin sass sie nur in darfChatten und darfProaktiv. Jeder Modellweg, der
// keines der beiden Gates passiert — Essensfoto, Transkription, PDF-Auswertung,
// Naehrwert-Ableitung, Uhr-Struktur, Einrichtungs-Freitext — lief an ihr
// vorbei: gedeckelt nur durch die Frequenzdrossel, die rechnerisch 2'880
// Essensfotos am Tag zulaesst, und den Gesamtdeckel, der dann ALLE trifft.
//
// Ausgenommen bleibt "chat": dort entscheidet darfChatten, und das laesst bei
// erschoepftem Konto bewusst EINE Antwort am Tag zu — ein Stopp hier wuerde
// sie mitten in der Werkzeug-Runde abwuergen (der zweite Aufruf derselben
// Nachricht zaehlt schon als "heute geantwortet"). Der Alarm ist ueber
// istGeschuetzt ohnehin draussen.
const NUR_UEBER_GATE = new Set(["chat"]);

export class NotbremseErreicht extends Error {
  readonly label: string;
  readonly userId: string;
  constructor(label: string, userId: string) {
    // Der Text ist fuer den Athleten: die Aufrufer zeigen err.message an.
    super(NOTBREMSE_TEXT);
    this.name = "NotbremseErreicht";
    this.label = label;
    this.userId = userId;
  }
}

// Kurzer Zwischenspeicher je Athlet, aus demselben Grund wie gesamtStand:
// die Kostenlage ist zwei Abfragen, und sie aendert sich in einer Minute
// nicht nennenswert. Zustand ausserhalb der Datenbank, begruendet: je
// Invocation neu, nur eine Verzoegerung von hoechstens einer Minute.
const athletenStand = new Map<string, { erschoepft: boolean; bis: number }>();
// Test-Naht, kein Laufzeitzustand: ausserhalb von Tests zeigt sie immer auf
// leseKostenlage (Datenbank) und wird nur ueber setzeKostenlageQuelle ersetzt,
// damit die Notbremse ohne Datenbank pruefbar ist — je Invocation frisch.
let kostenlageQuelle: (userId: string) => Promise<Kostenlage> = leseKostenlage;

/** Nur fuer Tests: die Kostenlage-Quelle ersetzen (null = Datenbank) und den Speicher leeren. */
export function setzeKostenlageQuelle(fn: ((userId: string) => Promise<Kostenlage>) | null): void {
  kostenlageQuelle = fn ?? leseKostenlage;
  athletenStand.clear();
}

async function notbremseGreift(userId: string): Promise<boolean> {
  try {
    const s = athletenStand.get(userId);
    if (s && Date.now() < s.bis) return s.erschoepft;
    const lage = bewerte(await kostenlageQuelle(userId));
    athletenStand.set(userId, { erschoepft: lage.erschoepft, bis: Date.now() + GESAMT_CACHE_MS });
    return lage.erschoepft;
  } catch (err) {
    // Wie beim Gesamtbudget: im Zweifel nicht sperren.
    console.error("notbremseGreift fehlgeschlagen:", err);
    return false;
  }
}

/**
 * Etiketten, die die BUDGET-Notbremsen nie blockieren.
 *
 * "alert" ist der Gesundheitsalarm (HRV/Ruhepuls/Schlaf ausserhalb der Norm).
 * Den zurueckzuhalten, weil ein Dollar-Budget erschoepft ist, waere die
 * falsche Abwaegung — es ist die einzige Nachricht, bei der Schweigen dem
 * Athleten schaden kann, und sie ist auf eine am Tag gedeckelt.
 */
// "alert" fragt darfProaktiv, "alarm" heisst der Modellaufruf des Alarms (lib/healthAlert.ts,
// proaktiveWerkzeugRunde). Bis zum 16.11.2026 stand nur "alert" hier: sperreBeiGesamtbudget
// liess den Aufruf bei Notbremse oder Gesamtgrenze scheitern, obwohl der Alarm davon
// ausgenommen sein soll (Pruefer, 16.11.2026). Die Abo-Pause und die Probezeit sperren ihn weiter.
const GESCHUETZT = new Set(["alert", "alarm"]);

export function istGeschuetzt(label: string): boolean {
  return GESCHUETZT.has(label);
}

export type BudgetLage = {
  /** 0.0 bis (offen nach oben) — Anteil des Monatsbudgets. */
  anteil: number;
  monatUsd: number;
  tagUsd: number;
  chatHeute: number;
  /** Notbremse je Athlet greift (ab NOTBREMSE_FAKTOR x BUDGET_USD im Monat). */
  erschoepft: boolean;
};

export async function leseBudget(userId: string): Promise<BudgetLage> {
  return bewerte(await leseKostenlage(userId));
}

/**
 * Kostenlage in die Lage uebersetzen — fuer ALLE Konten gleich.
 *
 * anteil/monatUsd/tagUsd/chatHeute sind ECHT und stehen auf /admin. Das
 * einzige Flag ist die Notbremse. Davor gaebe es nur den Modellwechsel im Chat
 * ab 80 % (lib/modelRouting.ts chatAusweich, ausgeschaltet), der `anteil` liest.
 */
export function bewerte(k: Kostenlage): BudgetLage {
  const anteil = BUDGET_USD > 0 ? k.monatUsd / BUDGET_USD : 0;
  return {
    anteil,
    monatUsd: k.monatUsd,
    tagUsd: k.tagUsd,
    chatHeute: k.chatHeute,
    erschoepft: anteil >= NOTBREMSE_FAKTOR,
  };
}

export type Entscheid =
  | { erlaubt: true; budget: BudgetLage }
  | { erlaubt: false; budget: BudgetLage; nachricht: string };

/** Was der Athlet liest, wenn die Notbremse SEINES Kontos greift. */
export const NOTBREMSE_TEXT =
  "Die Sicherheitsgrenze für dieses Konto ist in diesem Monat erreicht — ab morgen antworte ich wieder (eine Nachricht pro Tag), " +
  "und mit dem neuen Monat läuft alles wieder normal. Dein Plan, deine Daten und die Auswertungen bleiben unverändert verfügbar.";

/** Was der Athlet liest, wenn die Notbremse der INSTALLATION greift. */
export const GESAMT_SPERRTEXT =
  "Der Coach ist gerade für alle pausiert — die monatliche Sicherheitsgrenze der App ist erreicht. " +
  "Dein Plan, deine Daten und die Auswertungen bleiben lesbar.";

/**
 * Darf eine Athleten-Nachricht verarbeitet werden?
 *
 * Reihenfolge: Probezeit (D3a), dann die Installation, dann das Konto. Bei
 * der Notbremse des Kontos bleibt bewusst EINE Antwort pro Tag uebrig, statt
 * komplett abzuschalten: der Athlet soll den Coach noch erreichen koennen,
 * nur nicht mehr in Gespraechslaenge.
 */
export async function darfChatten(userId: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  // D3a (Probezeit): nach dem letzten Probetag ohne Abo ruhen die Modellaufrufe. Hinter
  // COACH_PROBEZEIT_AKTIV, standardmaessig AUS — ohne den Schalter kostet die
  // Zeile nichts, nicht einmal eine Abfrage (lib/probezeit.ts).
  // In einer Abo-Pause kommt die automatische Antwort mit dem Knopf „Abo
  // wieder aktivieren“ (lib/aboPause.ts) — ohne Modell.
  const sperre = await probezeitSperre(userId);
  if (sperre) {
    return {
      erlaubt: false,
      budget,
      nachricht: sperre.status === "pausiert" ? pauseAntwort(sperre.bis) : probezeitSperrtext(sperre.status === "abgelaufen" ? sperre.laenge : null),
    };
  }
  if (await gesamtbudgetUeberschritten()) {
    return { erlaubt: false, budget, nachricht: GESAMT_SPERRTEXT };
  }
  if (budget.erschoepft && budget.chatHeute >= 1) {
    return { erlaubt: false, budget, nachricht: NOTBREMSE_TEXT };
  }
  return { erlaubt: true, budget };
}

/**
 * Darf eine PROAKTIVE Nachricht raus?
 *
 * Die Probezeit gilt fuer JEDES Etikett, auch den Gesundheitsalarm
 * (Entscheid 07.09.2026). Von den beiden Budget-Notbremsen bleibt der Alarm
 * ausgenommen — siehe istGeschuetzt.
 */
export async function darfProaktiv(userId: string, label: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  const sperre = await probezeitSperre(userId);
  if (sperre) {
    const grund = sperre.status === "pausiert" ? `Abo pausiert bis ${datumText(sperre.bis)}` : "Probezeit abgelaufen";
    return { erlaubt: false, budget, nachricht: `${grund} — ${label} ausgesetzt.` };
  }
  if (istGeschuetzt(label)) return { erlaubt: true, budget };
  if (await gesamtbudgetUeberschritten()) {
    return { erlaubt: false, budget, nachricht: `Gesamtbudget der Installation erreicht — ${label} ausgesetzt.` };
  }
  if (budget.erschoepft) {
    return { erlaubt: false, budget, nachricht: `Notbremse dieses Kontos greift — ${label} ausgesetzt.` };
  }
  return { erlaubt: true, budget };
}
