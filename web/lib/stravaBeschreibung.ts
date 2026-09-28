// Die Zeile, die Sniixx nach dem Training in die Strava-Beschreibung schreibt —
// was drinsteht und wie sie hineinkommt, ohne etwas anderes anzufassen.
//
// ── WAS DRINSTEHT (entschieden am 28.09.2026) ────────────────────────────────
//
// Gefragt war, was Athlete Data tat: nach dem Training steht auf Strava, womit
// trainiert wurde. Zur Wahl standen drei Entwuerfe mit echten Zahlen — eine
// Plan-Karte (Soll-Ist, Kernblock, Countdown zum Rennen), ein Satz vom Modell
// und die blosse Signatur. Gewaehlt wurde die Signatur:
//
//     Longrun Zone 1-2 · Trainingsplan von Sniixx Coach
//     sniixx.com
//
// Ohne passende geplante Einheit (ungeplant, Ruhetag, andere Sportart) nur
// "Trainiert mit Sniixx Coach". Was der Athlet im Chat oder in der
// Aktivitaets-Ansicht dazuschreibt, steht ueber der Signatur.
//
// NIE: Puls, Kalorien, Schlaf, HRV, Krankheit. Die Beschreibung ist
// oeffentlich, soweit die Aktivitaet es ist, und Strava laesst den Athleten
// den Puls vor anderen verbergen — eine Zahl hier umginge genau diese
// Einstellung. Deshalb traegt der Block nur den NAMEN der Einheit, und auch
// den nur, wenn er nichts Privates verraet (oeffentlicherPlanTitel).
//
// ── WAS WIR ANFASSEN ─────────────────────────────────────────────────────────
//
// Die Beschreibung gehoert dem Athleten. Andere Apps (Wetter, Hoehenprofil)
// schreiben ihre Zeile ebenfalls dazu, und der Athlet schreibt selbst. Wir
// ersetzen deshalb nur, was wir SELBST geschrieben haben, und zwar Zeichen fuer
// Zeichen — der genaue Text steht in activities.strava_beschreibung. Hat der
// Athlet unseren Block auf Strava umgeschrieben, ist es seiner; dann bleibt er.
//
// REINE FUNKTIONEN: keine Datenbank, kein Netz.

/** Der Name in der Signatur — derselbe wie BOT_NAME (lib/telegramProfil.ts), ein Test haelt beide gleich. */
export const SIGNATUR_NAME = "Sniixx Coach";
/** Ohne https://: so steht es auch auf der Website und im Telegram-Profil. */
export const SIGNATUR_LINK = "sniixx.com";

/** Laengster Plan-Titel, der ungekuerzt uebernommen wird (Produktion 28.09.: max 64, 95 % bis 42). */
export const MAX_TITEL = 60;
/** Laengster Zusatz des Athleten. Eine Beschreibung ist kein Tagebuch; mehr schreibt er direkt in Strava. */
export const MAX_ZUSATZ = 300;

// ── DER TITEL ────────────────────────────────────────────────────────────────

/**
 * Woerter, die einen Plan-Titel privat machen. Gemessen am 28.09.2026: von 104
 * verschiedenen Titeln in Produktion trugen zwei so etwas ("Ruhetag (Infekt)"),
 * beides Ruhetage, die ohnehin nie auf Strava landen. Aber der Coach benennt
 * Einheiten frei, und "Lockerer Lauf nach Infekt" ist genau so ein Titel.
 *
 * Bewusst NICHT drin, weil es Trainingswoerter sind: Knie (Kniebeuge), Fuss
 * (Fussball), Gewicht (Gewichte), Zyklus (Mesozyklus), Periode
 * (Wettkampfperiode). Verglichen wird auf der Schreibweise mit ae/oe/ue/ss.
 */
const PRIVAT = [
  /infekt/,
  /krank/,
  /verletz/,
  /(^|[^a-z])reha/,
  /schmerz/,
  /erkaelt/,
  /fieber/,
  /grippe/,
  /covid/,
  /corona/,
  /physio/,
  /therapie/,
  /arzt/,
  /medikament/,
  /menstru/,
  /luteal/,
  /schwanger/,
  /postpartum/,
  /entzuend/,
  /zerrung/,
  /prellung/,
  /fraktur/,
  /ermuedungsbruch/,
  /asthma/,
  /allergi/,
  /(^|[^a-z])operation/,
  /abnehm/,
  /diaet/,
  /burnout/,
];

function ohneUmlaute(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/**
 * Der Name der geplanten Einheit, so wie er auf Strava stehen darf — oder null.
 *
 * null heisst: nur die allgemeine Signatur. Das gilt fuer einen leeren Titel
 * und fuer jeden, der etwas Privates verraet.
 *
 * Aufgeraeumt wird nur, was intern ist: "(fix)" markiert im Plan einen festen
 * Termin aus dem Wochenskelett und sagt auf Strava niemandem etwas.
 */
export function oeffentlicherPlanTitel(titel: string | null | undefined): string | null {
  if (!titel) return null;
  const sauber = titel
    .replace(/\s*\(fix\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!sauber) return null;
  const vergleich = ohneUmlaute(sauber);
  if (PRIVAT.some((r) => r.test(vergleich))) return null;
  if (sauber.length <= MAX_TITEL) return sauber;
  // An einer Wortgrenze kuerzen, nie mitten im Wort.
  const schnitt = sauber.slice(0, MAX_TITEL - 1);
  const leer = schnitt.lastIndexOf(" ");
  return `${(leer > 20 ? schnitt.slice(0, leer) : schnitt).replace(/[\s,;:·–-]+$/, "")}…`;
}

// ── DER BLOCK ────────────────────────────────────────────────────────────────

/**
 * Der Block, den wir schreiben: der Zusatz des Athleten (falls einer), dann
 * die Signatur.
 *
 *     Mit Robin gelaufen.
 *
 *     Longrun Zone 1-2 · Trainingsplan von Sniixx Coach
 *     sniixx.com
 */
export function baueBlock(planTitel: string | null, zusatz?: string | null): string {
  const kopf = planTitel ? `${planTitel} · Trainingsplan von ${SIGNATUR_NAME}` : `Trainiert mit ${SIGNATUR_NAME}`;
  const signatur = `${kopf}\n${SIGNATUR_LINK}`;
  const z = zusatz?.trim();
  return z ? `${z}\n\n${signatur}` : signatur;
}

/**
 * Was der Athlet dazuschreiben will — aufgeraeumt, oder ein Grund, warum nicht.
 *
 * Steuerzeichen raus, Zeilenenden vereinheitlicht, hoechstens eine Leerzeile
 * am Stueck. Zu lang wird abgelehnt statt still gekuerzt: ein abgeschnittener
 * Satz auf einem oeffentlichen Profil ist schlimmer als eine Rueckfrage.
 */
export function pruefeZusatz(roh: string | null | undefined): { ok: true; text: string | null } | { ok: false; grund: string } {
  const text = (roh ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) return { ok: true, text: null };
  if (text.length > MAX_ZUSATZ) {
    return { ok: false, grund: `Der Text ist ${text.length} Zeichen lang, höchstens ${MAX_ZUSATZ} gehen in die Beschreibung.` };
  }
  return { ok: true, text };
}

// ── EINFUEGEN, OHNE ANDERES ANZUFASSEN ──────────────────────────────────────

function lf(s: string): string {
  return s.replace(/\r\n?/g, "\n");
}

/**
 * Die neue Beschreibung: unser Block ersetzt, eingefuegt oder entfernt — der
 * Rest bleibt, wie er ist.
 *
 * @param bisher  was jetzt auf Strava steht
 * @param alt     unser zuletzt geschriebener Block (activities.strava_beschreibung.text)
 * @param neu     der Block, der stehen soll; null = unseren entfernen
 *
 * Regeln:
 *  - Steht `alt` Zeichen fuer Zeichen in `bisher`, wird genau diese Stelle
 *    ersetzt (bzw. entfernt). Das letzte Vorkommen: angehaengt haben wir immer
 *    hinten.
 *  - Steht `alt` NICHT drin, hat der Athlet unseren Block umgeschrieben oder
 *    geloescht. Dann fassen wir nichts an, was dasteht: `neu` kommt hinten dazu,
 *    und "entfernen" hat nichts zu entfernen.
 *  - Steht `neu` schon drin (ein Lauf brach nach dem Schreiben ab, bevor er es
 *    vermerken konnte), bleibt alles, wie es ist — kein zweiter Block.
 *  - Geaendert wird nur die Naht: der Leerraum, mit dem wir unseren Block
 *    abgesetzt haben.
 */
export function setzeBlock(
  bisher: string | null | undefined,
  alt: string | null | undefined,
  neu: string | null,
): { text: string; gefunden: boolean; geaendert: boolean } {
  const vorher = lf(bisher ?? "");
  const altN = alt ? lf(alt).trim() : "";
  const neuN = neu ? lf(neu).trim() : "";

  const naht = (vorn: string, hinten: string, mitte: string): string => {
    const v = vorn.replace(/\s+$/, "");
    const h = hinten.replace(/^\s+/, "");
    return [v, mitte, h].filter((t) => t.length > 0).join("\n\n");
  };

  let text: string;
  let gefunden = false;
  const stelle = altN ? vorher.lastIndexOf(altN) : -1;
  if (stelle >= 0) {
    gefunden = true;
    text = naht(vorher.slice(0, stelle), vorher.slice(stelle + altN.length), neuN);
  } else if (neuN && vorher.includes(neuN)) {
    gefunden = true;
    text = vorher;
  } else if (neuN) {
    text = naht(vorher, "", neuN);
  } else {
    text = vorher;
  }
  return { text, gefunden, geaendert: text !== vorher };
}

// ── DAS SCHREIBRECHT ─────────────────────────────────────────────────────────

/**
 * Hat der Athlet Strava das Schreiben erlaubt?
 *
 * Gelesen aus connections.meta: `scope` schreibt der Callback beim Verbinden
 * (was Strava tatsaechlich erteilt hat — der Athlet kann den Haken abwaehlen),
 * `schreibrechtFehlt` der Ablauf, wenn Strava trotzdem ablehnt.
 *
 * Ohne `scope` gilt: kein Schreibrecht. Das ist keine Vorsicht, sondern
 * sicher: vor dem 28.09.2026 haben wir activity:write nie angefragt, jede
 * aeltere Verbindung hat es also nicht.
 */
export function hatSchreibrecht(meta: Record<string, unknown> | null | undefined): boolean {
  if (!meta || meta.schreibrechtFehlt) return false;
  const scope = meta.scope;
  return typeof scope === "string" && scope.split(/[,\s]+/).includes("activity:write");
}

/** Der `scope`-Parameter aus Stravas Rueckleitung, auf erlaubte Zeichen beschnitten. */
export function scopeAusRueckleitung(roh: string | null | undefined): string | null {
  const s = (roh ?? "").replace(/[^a-z_:,]/gi, "").slice(0, 200);
  return s || null;
}
