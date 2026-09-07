// Kostenmessung pro Athlet. DIE DROSSELUNG IST AUSGEBAUT (22.08.2026).
//
// Was hier bleibt: die MESSUNG. anteil, monatUsd, tagUsd und chatHeute werden
// weiter gerechnet und auf /admin angezeigt — der Betreiber sieht die Kosten
// also unveraendert. Was weg ist: dass diese Zahlen das Verhalten aendern.
//
// WARUM. Der Auftrag lautet woertlich "nimm die kostendrosselung komplett
// raus" und "lieber mehr kosten dafuer ist das ergebniss klasse". Die
// Messung am echten Betrieb stuetzt das:
//
//   - Die max_tokens-Stufe sparte per Konstruktion NICHTS (abgerechnet werden
//     erzeugte Tokens, nicht die Obergrenze) und schnitt nur ab. Das stand
//     sogar als Kommentar daneben, waehrend die Stufe an vier Stellen lief.
//   - Das Tageslimit von 20 Nachrichten wurde nie erreicht (gemessen 8.4 je
//     Athlet und Tag) — es sparte nichts und haette ausgerechnet an den
//     interessanten Tagen zugeschlagen (Wettkampf, Schmerz, Wochenumbau).
//   - Die Sonnet-Sperre traf drei Pfade gleichzeitig, darunter die
//     14-Tage-Planung. Der Code nannte das selbst "vereinfachte Version",
//     eine Zeile unter der Begruendung, dass ein schlechter Plan den Athleten
//     zwei Wochen kostet.
//   - Die Kurzfassungs-Stufe holte genau die Laengendeckelung zurueck, die
//     Session 32 bewusst abgeschafft hatte.
//
// WAS BLEIBT: eine NOTBREMSE gegen ein Weglaufen (siehe NOTBREMSE_FAKTOR).
// Sie ist keine Sparstufe — sie faengt einen Programmfehler ab, etwa eine
// Schleife, die denselben Aufruf hundertfach wiederholt. Genau das ist in
// diesem Projekt schon passiert (Session 19: ein haengender Datensatz liess
// denselben Kontext bis zu 190 Mal neu abrechnen).
//
// Der Gesundheitsalarm bleibt zusaetzlich geschuetzt (`istGeschuetzt`).

import { leseOhneBudgetlimit } from "./repo";
import { PROBEZEIT_SPERRTEXT, probezeitSperre } from "./probezeit";
import { leseGesamtkosten, leseKostenlage, type Kostenlage } from "./usage";

/** Monatsbudget pro Athlet in US-Dollar. Ueber Umgebungsvariable aenderbar. */
export const BUDGET_USD = Number(process.env.COACH_BUDGET_USD || "5");
/** Tages-Soft-Limit: so viele Athleten-Nachrichten werden pro Tag verarbeitet. */
export const TAGES_LIMIT_NACHRICHTEN = Number(process.env.COACH_TAGES_LIMIT || "20");

/**
 * Obergrenze fuer die GESAMTE Installation im Monat, in US-Dollar.
 *
 * Das Budget pro Athlet deckelt den Einzelnen, nicht die Summe: zweihundert
 * Konten unter je 5 $ ergeben 1000 $, und bis hierher gab es keine Zahl, die
 * dabei rot geworden waere.
 *
 * ANGEHOBEN AUF 100 $ (22.08.2026). 25 $ waren zum Zeitpunkt des Setzens
 * grosszuegig (Installation damals 7.73 $/Monat), sind es nach dem Ausbau der
 * Drosselung aber nicht mehr: die letzten sieben Tage kosteten allein 6.40 $,
 * hochgerechnet 27 $ — die Grenze waere im laufenden Monat gerissen worden,
 * und dann liefen ALLE Konten gleichzeitig auf dem guenstigsten Modell, ohne
 * dass jemand etwas geaendert haette. Genau die stille Verschlechterung, die
 * dieses Projekt mehrfach beschaeftigt hat.
 *
 * 100 $ liegt klar ueber dem erwarteten Betrieb (vier Konten, nach den
 * Aufwertungen 8-12 $ je Konto und Monat) und faengt trotzdem ein Weglaufen.
 *
 * WAS BEIM ERREICHEN PASSIERT: alles laeuft auf dem guenstigsten Modell weiter
 * und die ungefragten Nachrichten pausieren. Niemand wird ausgesperrt — eine
 * harte Abschaltung traefe genau die Athleten, die nichts dafuer koennen.
 */
export const GESAMT_BUDGET_USD = Number(process.env.COACH_GESAMT_BUDGET_USD || "100");

/**
 * Ist die Installation als GANZES ueber der Grenze?
 *
 * Bewusst mit einem kurzen Zwischenspeicher: die Abfrage laeuft sonst bei
 * jeder einzelnen Modellwahl ueber die komplette Abrechnungstabelle, und die
 * Antwort aendert sich in einer Minute nicht nennenswert.
 */
let gesamtStand: { wert: number; bis: number } | null = null;
const GESAMT_CACHE_MS = 60_000;

export async function gesamtbudgetUeberschritten(): Promise<boolean> {
  if (GESAMT_BUDGET_USD <= 0) return false;
  try {
    if (!gesamtStand || Date.now() > gesamtStand.bis) {
      gesamtStand = { wert: await leseGesamtkosten(), bis: Date.now() + GESAMT_CACHE_MS };
    }
    if (gesamtStand.wert >= GESAMT_BUDGET_USD) {
      console.warn(
        `[Kosten] Gesamtbudget erreicht: ${gesamtStand.wert.toFixed(2)} von ${GESAMT_BUDGET_USD} $ — alles laeuft auf dem guenstigsten Modell.`,
      );
      return true;
    }
    return false;
  } catch (err) {
    // Im Zweifel NICHT drosseln: ein Datenbankproblem darf den Coach nicht
    // stillschweigend verschlechtern.
    console.error("gesamtbudgetUeberschritten fehlgeschlagen:", err);
    return false;
  }
}

/** Nur fuer die Anzeige auf /admin — ohne Zwischenspeicher, immer frisch. */
export async function gesamtlage(): Promise<{ ausgegebenUsd: number; grenzeUsd: number; anteil: number }> {
  const ausgegebenUsd = await leseGesamtkosten();
  return {
    ausgegebenUsd,
    grenzeUsd: GESAMT_BUDGET_USD,
    anteil: GESAMT_BUDGET_USD > 0 ? ausgegebenUsd / GESAMT_BUDGET_USD : 0,
  };
}

// ENTFERNT AM 31.08.2026 auf Entscheid des Betreibers. Hier standen drei
// Sparstufen (0.8 / 0.85 / 1.0), die seit dem 22.08. ausser Betrieb waren und
// die niemand mehr gelesen hat. Der Grund fuer ihre Abschaltung ist inzwischen
// entfallen: sie waren eine Antwort auf Anthropic-Preise, und der Betrieb
// laeuft laengst ueber OpenRouter. Sie "fuer ein Zurueckholen in einem Zug"
// stehen zu lassen war eine Wette auf eine Rueckkehr, die nicht kommt — und
// toter Code, der wie lebender aussieht, ist genau die Sorte Behauptung, die
// in diesem Projekt sonst nirgends stehen bleibt.
//
// WAS BLEIBT UND WARUM: `kurzfassen` und `sonnetGesperrt` sind NICHT tot. Die
// installationsweite Notbremse setzt beide (lib/llm/modellWahl.ts, ausgeloest
// von COACH_GESAMT_BUDGET_USD), und dort sind sie der erprobte Hebel. Weg ist
// nur der ATHLETENBEZOGENE Ausloeser.

/**
 * Ab dem Wievielfachen des Monatsbudgets die Notbremse greift.
 *
 * NICHT als Sparstufe gedacht. Bei vier Konten und einem gemessenen
 * Verbrauch von 1.6 bis 3.4 $ im Monat ist das Zehnfache (50 $ je Athlet)
 * im Normalbetrieb unerreichbar — es greift nur, wenn etwas kaputt ist.
 *
 * Ein Fehler skaliert nicht mit der Zahl der Konten: eine Schleife auf EINEM
 * Konto reicht. Deshalb bleibt die Grenze athletenbezogen und nicht nur als
 * Installationssumme (die faengt erst, wenn das Geld schon weg ist).
 */
export const NOTBREMSE_FAKTOR = Number(process.env.COACH_NOTBREMSE_FAKTOR || "10");

/**
 * max_tokens fuer Haiku, wenn die Drossel greift (installationsweite
 * Notbremse, lib/llm/modellWahl.ts). Die frueher hier genannte 85-%-Stufe je
 * Athlet gibt es seit dem 31.08.2026 nicht mehr.
 *
 * WAR 400 UND HAT DAMIT DAS GEGENTEIL BEWIRKT. An den echten Chat-Aufrufen der
 * letzten sieben Tage gemessen: Median 615 Output-Tokens, p90 1358, Maximum
 * 2051 — **44 von 60 Antworten (73 %) liegen ueber 400**. Die Stufe haette also
 * nicht "gekuerzt", sondern fast jede Antwort mitten im Satz abgeschnitten.
 *
 * Schlimmer bei Werkzeugen: ein `tool_use`-Block ist Teil der Modellantwort und
 * zaehlt gegen max_tokens. Wird er abgeschnitten, kommt WEDER Text NOCH eine
 * Aenderung — genau das Fehlerbild, das dieses Projekt fuenf Sessions lang
 * beschaeftigt hat, hier absichtlich herbeigefuehrt, und zwar bei den
 * aktivsten Testern mit dem wertvollsten Feedback.
 *
 * 2500 deckt das beobachtete Maximum mit Reserve ab. Das kostet nichts: bezahlt
 * werden die tatsaechlich erzeugten Tokens, nicht die Obergrenze.
 */
export const HAIKU_MAX_TOKENS_GEDROSSELT = 2500;

/**
 * Und DAS ist der Teil, der tatsaechlich spart.
 *
 * Eine niedrige Obergrenze spart kein Geld — sie schneidet nur ab. Gespart wird
 * erst, wenn das Modell WEISS, dass es sich kurz fassen soll. Genau diese
 * Anweisung fehlte: `kurzfassen` senkte ausschliesslich max_tokens und wurde
 * sonst nirgends gelesen.
 */
export const KURZFASSEN_SUFFIX = `

## Kurzfassung
Der Athlet ist nah an seinem Monatsbudget. Fass dich ab jetzt spuerbar kuerzer:
komm ohne Vorrede zum Punkt, hoechstens drei bis vier Saetze, keine
Aufzaehlungen von Zahlen, die er nicht gefragt hat. Werkzeug-Aufrufe machst du
trotzdem vollstaendig und ohne Abkuerzung — daran wird nicht gespart.`;

/**
 * Etiketten, die das Budget NIE blockiert.
 *
 * "alert" ist der Gesundheitsalarm (HRV/Ruhepuls/Schlaf ausserhalb der Norm).
 * Den zurueckzuhalten, weil ein Dollar-Budget erschoepft ist, waere die
 * falsche Abwaegung — es ist die einzige Nachricht, bei der Schweigen dem
 * Athleten schaden kann.
 */
const GESCHUETZT = new Set(["alert"]);

export function istGeschuetzt(label: string): boolean {
  return GESCHUETZT.has(label);
}

export type BudgetLage = {
  /** 0.0 bis (offen nach oben) — Anteil des Monatsbudgets. */
  anteil: number;
  monatUsd: number;
  tagUsd: number;
  chatHeute: number;
  /** Antworten kuerzen. Gesetzt NUR von der installationsweiten Notbremse. */
  kurzfassen: boolean;
  /** Sonnet gesperrt, alles laeuft auf Haiku (ab 80 %). */
  sonnetGesperrt: boolean;
  /** Budget aufgebraucht (ab 100 %) — nur noch 1 Antwort pro Tag. */
  erschoepft: boolean;
  /** Tages-Soft-Limit erreicht. */
  tageslimitErreicht: boolean;
};

export async function leseBudget(userId: string): Promise<BudgetLage> {
  const lage = bewerte(await leseKostenlage(userId));
  return (await istOhneLimit(userId)) ? ohneEinschraenkung(lage) : lage;
}

/**
 * Die Flags, die eine Einschraenkung bedeuten — alle aus.
 *
 * Bewusst als Teilobjekt und nicht als ganze Lage: anteil, monatUsd, tagUsd
 * und chatHeute bleiben ECHT, damit /admin die Kosten weiterhin richtig
 * anzeigt. Befreit wird von der WIRKUNG, nicht von der Messung.
 */
export function ohneEinschraenkung(lage: BudgetLage): BudgetLage {
  return { ...lage, kurzfassen: false, sonnetGesperrt: false, erschoepft: false, tageslimitErreicht: false };
}

/**
 * Gilt fuer dieses Konto keine budgetbedingte Einschraenkung?
 *
 * Zwischengespeichert wie die Engine-Einstellungen (60 s): die Frage kommt bei
 * JEDER Chat-Nachricht und jedem proaktiven Lauf, und die Antwort aendert sich
 * praktisch nie. Bei einem Datenbankfehler gilt bewusst FALSE — dann greifen
 * die normalen Regeln, statt dass ein Fehler still alle Grenzen aufhebt.
 */
const limitCache = new Map<string, { wert: boolean; bis: number }>();
const LIMIT_CACHE_MS = 60_000;

export async function istOhneLimit(userId: string): Promise<boolean> {
  const jetzt = Date.now();
  const c = limitCache.get(userId);
  if (c && c.bis > jetzt) return c.wert;
  let wert = false;
  try {
    wert = await leseOhneBudgetlimit(userId);
  } catch (err) {
    console.error("[Kosten] ohne_budgetlimit nicht lesbar, normale Grenzen gelten:", err);
  }
  limitCache.set(userId, { wert, bis: jetzt + LIMIT_CACHE_MS });
  return wert;
}

/**
 * Kostenlage in Flags uebersetzen.
 *
 * HIER SITZT DER AUSBAU DER DROSSELUNG, und zwar bewusst an EINER Stelle:
 * die achtzehn Aufrufer lesen weiterhin dieselben Felder, es gibt keinen
 * halb entfernten Mechanismus, und der Weg zurueck ist eine Zeile.
 *
 * anteil/monatUsd/tagUsd/chatHeute bleiben ECHT — /admin zeigt die Kosten
 * unveraendert an. Nur die drei Qualitaetsstufen sind aus.
 */
export function bewerte(k: Kostenlage): BudgetLage {
  const anteil = BUDGET_USD > 0 ? k.monatUsd / BUDGET_USD : 0;
  return {
    anteil,
    monatUsd: k.monatUsd,
    tagUsd: k.tagUsd,
    chatHeute: k.chatHeute,
    // Aus. Die Stufe holte die Laengendeckelung zurueck, die Session 32
    // abgeschafft hatte, und verbot dem Coach ungefragte Zahlen — also
    // genau das proaktive Einordnen, das ihn ausmacht.
    kurzfassen: false,
    // Aus. Traf Plan-Erstellung, Bildanalyse und Morgengruss gleichzeitig.
    sonnetGesperrt: false,
    // KEINE Sparstufe mehr, sondern die Notbremse: erst beim Zehnfachen.
    // Was bei true passiert, bleibt unveraendert (eine Antwort pro Tag,
    // ungefragte Nachrichten pausieren) — nur der Ausloeser ist jetzt ein
    // Programmfehler statt eines normalen Monats.
    erschoepft: anteil >= NOTBREMSE_FAKTOR,
    // Aus. Wurde nie erreicht (gemessen 8.4 Nachrichten je Athlet und Tag)
    // und haette an den interessanten Tagen zugeschlagen.
    tageslimitErreicht: false,
  };
}

/**
 * Eine Lage ohne Athletenbezug — Ausgangspunkt, wenn nur die GESAMTGRENZE
 * greift und der Aufrufer keine Einzelwerte mitgegeben hat. Bewusst statt
 * einer Abfrage mit leerer Nutzer-Kennung: die haette null geliefert und dafuer
 * eine Datenbankrunde gekostet.
 */
export const NEUTRALE_BUDGETLAGE: BudgetLage = {
  anteil: 0,
  monatUsd: 0,
  tagUsd: 0,
  chatHeute: 0,
  kurzfassen: false,
  sonnetGesperrt: false,
  erschoepft: false,
  tageslimitErreicht: false,
};

export type Entscheid =
  | { erlaubt: true; budget: BudgetLage }
  | { erlaubt: false; budget: BudgetLage; nachricht: string };

/**
 * Darf eine Athleten-Nachricht verarbeitet werden?
 *
 * Bei 100 % bleibt bewusst EINE Antwort pro Tag uebrig, statt komplett
 * abzuschalten: der Athlet soll den Coach noch erreichen koennen, nur nicht
 * mehr in Gespraechslaenge.
 */
export async function darfChatten(userId: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  // D3a (Probezeit): nach Tag 30 ohne Abo ruhen die Modellaufrufe. Hinter
  // COACH_PROBEZEIT_AKTIV, standardmaessig AUS — ohne den Schalter kostet die
  // Zeile nichts, nicht einmal eine Abfrage (lib/probezeit.ts).
  if (await probezeitSperre(userId)) {
    return { erlaubt: false, budget, nachricht: PROBEZEIT_SPERRTEXT };
  }
  if (budget.erschoepft && budget.chatHeute >= 1) {
    return {
      erlaubt: false,
      budget,
      nachricht:
        "Dein Monatsbudget für den Coach ist aufgebraucht — ab morgen antworte ich wieder (eine Nachricht pro Tag), " +
        "und mit dem neuen Monat läuft alles wieder normal. Dein Plan, deine Daten und die Auswertungen bleiben unverändert verfügbar.",
    };
  }
  if (budget.tageslimitErreicht) {
    return {
      erlaubt: false,
      budget,
      nachricht: `Für heute haben wir das Nachrichtenlimit erreicht (${TAGES_LIMIT_NACHRICHTEN}). Morgen bin ich wieder da — dein Plan und deine Daten stehen wie gewohnt bereit.`,
    };
  }
  return { erlaubt: true, budget };
}

/**
 * Darf eine PROAKTIVE Nachricht raus?
 *
 * Sie zaehlt nicht gegen das Tages-Nachrichtenlimit (das gilt fuer das, was
 * der Athlet selbst ausloest), wohl aber gegen das Monatsbudget — ausser bei
 * geschuetzten Etiketten.
 */
export async function darfProaktiv(userId: string, label: string): Promise<Entscheid> {
  const budget = await leseBudget(userId);
  // Der Gesundheitsalarm bleibt IMMER erlaubt — auch wenn die Installation als
  // Ganzes ueber der Grenze liegt. Ein aufgebrauchtes Budget darf keine
  // Warnung verschlucken; dieselbe Ausnahme wie beim Einzelbudget.
  if (istGeschuetzt(label)) return { erlaubt: true, budget };
  // D3a (Probezeit): auch die ungefragten Nachrichten ruhen — der geschuetzte
  // Gesundheitsalarm eine Zeile drueber bleibt, wie beim Budget.
  if (await probezeitSperre(userId)) {
    return { erlaubt: false, budget, nachricht: `Probezeit abgelaufen — ${label} ausgesetzt.` };
  }
  if (await gesamtbudgetUeberschritten()) {
    return { erlaubt: false, budget, nachricht: `Gesamtbudget der Installation erreicht — ${label} ausgesetzt.` };
  }
  if (budget.erschoepft) {
    return { erlaubt: false, budget, nachricht: `Budget aufgebraucht — ${label} ausgesetzt.` };
  }
  return { erlaubt: true, budget };
}
