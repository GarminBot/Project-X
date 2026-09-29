// Der Geburtstagsgruss — die REGELN an einer Stelle: welcher Tag, wann, und
// welcher Text rausgehen darf. Der Ablauf (Reservierung, Modell, Zustellung)
// steht in lib/geburtstagsgruss.ts, aufgerufen vom proaktiven Lauf.
//
// GEFRAGT (29.09.2026): "eine kleine suesse Nachricht waehrend dem Tag,
// nachdem der Nutzer aufgestanden ist". ENTSCHIEDEN, nicht neu aufrollen:
//  - eine EIGENE Nachricht, rund zwei Stunden nach dem Aufstehen;
//  - NUR Glueckwuensche: kein Alter, keine Zahlen, kein Training.
//
// WARUM NICHT AN DER MORGENNACHRICHT: die wartet, bis die Uhr die Nacht fertig
// gewertet hat. In den zwei Wochen vor dem Bau kam sie bei den meisten ein bis
// vier Stunden nach dem Aufstehen (ein Konto: wach um 07:20, Morgennachricht
// gegen 10:15; eines ohne Schlafdaten jeden Tag um 11:00). Ein Glueckwunsch
// braucht keine fertige Schlafzahl, nur das Aufstehen — deshalb hier ein
// eigenes, leichteres Signal statt pruefeAufwachen (lib/engines/wake.ts).
//
// Bewusst ohne Datenbank und ohne Modell: alles hier ist eine reine Funktion,
// damit die Regeln ohne Konto und ohne Uhr pruefbar sind
// (tests/geburtstag.test.mjs). lib/coach.ts liest die Kontextzeile von hier —
// ein Import von repo oder llm wuerde dort einen Kreis schliessen.

import { zonenTeile } from "./time";
import { schlafGuete, teilscanVerdacht } from "./engines/schlafGuete";

/** Art in sent_notifications. */
export const GEBURTSTAG_ART = "geburtstag";

/** Ein Gruss je Geburtstag: der Schluessel ist das Jahr, in dem gefeiert wird. */
export function grussSchluessel(heuteIso: string): string {
  return heuteIso.slice(0, 4);
}

const ISO_TAG = /^(\d{4})-(\d{2})-(\d{2})$/;

function istSchaltjahr(jahr: number): boolean {
  return (jahr % 4 === 0 && jahr % 100 !== 0) || jahr % 400 === 0;
}

/**
 * Hat er heute Geburtstag?
 *
 * Wer am 29. Februar geboren ist, feiert in Jahren ohne diesen Tag am 28. —
 * am letzten Tag seines Geburtsmonats, nicht am 1. Maerz in einem fremden.
 */
export function istGeburtstag(birthDate: string | null | undefined, heuteIso: string): boolean {
  const g = ISO_TAG.exec(birthDate ?? "");
  const h = ISO_TAG.exec(heuteIso);
  if (!g || !h) return false;
  if (g[2] === h[2] && g[3] === h[3]) return true;
  return g[2] === "02" && g[3] === "29" && h[2] === "02" && h[3] === "28" && !istSchaltjahr(Number(h[1]));
}

/**
 * Derselbe Geburtstag in einem anderen Jahr — fuer eine Korrektur NUR des
 * Jahrgangs. Der 29. Februar wird in einem Jahr ohne ihn zum 28.
 */
export function datumImJahr(birthDate: string, jahr: number): string | null {
  const g = ISO_TAG.exec(birthDate);
  if (!g || !Number.isInteger(jahr)) return null;
  const tag = g[2] === "02" && g[3] === "29" && !istSchaltjahr(jahr) ? "28" : g[3];
  return `${String(jahr).padStart(4, "0")}-${g[2]}-${tag}`;
}

/** Zwischen diesen Altern gilt ein Datum als plausibel — dieselben Grenzen wie bisher in lib/koerperdaten.ts. */
export const ALTER_MIN = 10;
export const ALTER_MAX = 100;

/**
 * Ist das ein echtes Geburtsdatum?
 *
 * Bis hierher pruefte jeder Schreibweg nur das Muster JJJJ-MM-TT und das Jahr.
 * "2005-02-30" ging damit durch, und erst Postgres lehnte es ab — als Fehler
 * mitten im Speichern statt als Satz an den Athleten. Jetzt zaehlt der echte
 * Kalendertag, fuer /profil, die Einrichtung und den Coach gleich.
 */
export function pruefeGeburtsdatum(iso: string, heuteIso: string): { ok: true } | { ok: false; text: string } {
  const m = ISO_TAG.exec(iso.trim());
  if (!m) return { ok: false, text: "Geburtsdatum bitte als Datum angeben." };
  const [jahr, monat, tag] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(jahr, monat - 1, tag));
  if (d.getUTCFullYear() !== jahr || d.getUTCMonth() !== monat - 1 || d.getUTCDate() !== tag) {
    return { ok: false, text: "Dieses Datum gibt es nicht." };
  }
  const heuer = Number(heuteIso.slice(0, 4));
  if (jahr < heuer - ALTER_MAX || jahr > heuer - ALTER_MIN) {
    return { ok: false, text: "Das Geburtsdatum sieht nicht plausibel aus." };
  }
  return { ok: true };
}

// ── WANN ─────────────────────────────────────────────────────────────────────

/** Rund zwei Stunden nach dem Aufstehen — so entschieden. */
export const ABSTAND_NACH_AUFSTEHEN_MIN = 120;
/** Nie vor 07:00, und nie vor der Morgenzeit, die der Athlet selbst eingestellt hat. */
export const FRUEHESTENS_MIN = 7 * 60;
/**
 * Kommt bis dahin kein Signal (Uhr nicht synchronisiert, nichts geschrieben),
 * geht der Gruss trotzdem raus: um 13 Uhr ist jeder auf, und ohne diese Grenze
 * bekaeme ausgerechnet ein Athlet mit stummer Uhr keinen Gruss.
 */
export const SPAETESTENS_MIN = 13 * 60;
/** Danach nicht mehr — ein Glueckwunsch um 22 Uhr liest sich wie "fast vergessen". */
export const LETZTE_MIN = 21 * 60;
/** Vorher zaehlt kein Signal: ein Nachtende oder eine Nachricht um 02:40 ist kein Aufstehen. */
export const NACHT_BIS_MIN = 4 * 60;
/** Wer so lange keinen Schlaf geliefert hat, hat kein Schlaf-Tracking — dann gilt seine Morgenzeit. */
export const SCHLAF_TRACKING_TAGE = 7;

export type Aufstehen = {
  /** Woher die Zeit stammt — steht so auf /admin. */
  art: "nachtende" | "nachricht" | "morgenzeit";
  /** Ortszeit in Minuten seit Mitternacht. */
  minuten: number;
};

const ART_TEXT: Record<Aufstehen["art"], string> = {
  nachtende: "Nachtende laut Uhr",
  nachricht: "erste eigene Nachricht",
  morgenzeit: "kein Schlaf-Tracking, eingestellte Morgenzeit",
};

export function hhmm(minuten: number): string {
  return `${String(Math.floor(minuten / 60) % 24).padStart(2, "0")}:${String(minuten % 60).padStart(2, "0")}`;
}

/**
 * Wann ist er heute aufgestanden? Das frueheste belastbare Signal — oder null.
 *
 * Ein Nachtende zaehlt NICHT, wenn das Geraet die Nacht als vorlaeufig
 * markiert oder sie nach einem Teil-Scan aussieht: genau so ging am Anfang
 * dieses Projekts um 05:04 eine Nachricht an einen Athleten, der noch schlief
 * (lib/engines/wake.ts). Dann warten die anderen Signale oder die 13-Uhr-Grenze.
 */
export function aufgestandenUm(p: {
  heuteIso: string;
  zeitzone: string | null | undefined;
  sleepEndAt?: Date | string | null;
  sleepStatus?: string | null;
  sleepHours?: number | null;
  schlafNormStunden?: number | null;
  /** Erste eigene Nachricht heute — Chat oder Messenger, beides steht in coach_messages. */
  ersteNachricht?: Date | string | null;
  /** Hat er in den letzten SCHLAF_TRACKING_TAGE Tagen Schlaf geliefert? */
  schlafTracking: boolean;
  /** Eingestellte Morgenzeit in Minuten, null = keine. */
  morgenzeitMin: number | null;
}): Aufstehen | null {
  const kandidaten: Aufstehen[] = [];
  const heute = (wann: Date | string | null | undefined): number | null => {
    if (wann == null) return null;
    const ms = typeof wann === "string" ? Date.parse(wann) : wann.getTime();
    if (!Number.isFinite(ms)) return null;
    const z = zonenTeile(ms, p.zeitzone);
    return z.iso === p.heuteIso && z.minuten >= NACHT_BIS_MIN ? z.minuten : null;
  };

  const nachtende = heute(p.sleepEndAt);
  const nachtVertrauenswuerdig =
    schlafGuete(p.sleepStatus) !== "vorlaeufig" &&
    !teilscanVerdacht({ stunden: p.sleepHours ?? null, status: p.sleepStatus ?? null, norm: p.schlafNormStunden ?? null }).verdacht;
  if (nachtende != null && nachtVertrauenswuerdig) kandidaten.push({ art: "nachtende", minuten: nachtende });

  const nachricht = heute(p.ersteNachricht);
  if (nachricht != null) kandidaten.push({ art: "nachricht", minuten: nachricht });

  if (!p.schlafTracking) kandidaten.push({ art: "morgenzeit", minuten: p.morgenzeitMin ?? FRUEHESTENS_MIN });

  if (kandidaten.length === 0) return null;
  return kandidaten.reduce((a, b) => (b.minuten < a.minuten ? b : a));
}

export type GrussLage =
  | { faellig: true; grund: string }
  | {
      faellig: false;
      grund: string;
      /** true = heute kommt keiner mehr. Nicht "wartet" anzeigen — dieselbe Unterscheidung wie beim Morgengruss. */
      zu?: boolean;
    };

/** Ist der Gruss jetzt dran? */
export function grussLage(p: { jetztMin: number; aufgestanden: Aufstehen | null; morgenzeitMin: number | null }): GrussLage {
  if (p.jetztMin >= LETZTE_MIN) {
    return { faellig: false, zu: true, grund: `Nach ${hhmm(LETZTE_MIN)} — dieses Jahr kein Geburtstagsgruss mehr.` };
  }
  const untergrenze = Math.max(FRUEHESTENS_MIN, p.morgenzeitMin ?? 0);
  const ab = p.aufgestanden
    ? Math.max(untergrenze, p.aufgestanden.minuten + ABSTAND_NACH_AUFSTEHEN_MIN)
    : Math.max(untergrenze, SPAETESTENS_MIN);
  const signal = p.aufgestanden ? `Aufgestanden um ${hhmm(p.aufgestanden.minuten)} (${ART_TEXT[p.aufgestanden.art]})` : null;
  if (p.jetztMin < ab) {
    return {
      faellig: false,
      grund: signal
        ? `${signal} — der Gruss kommt ab ${hhmm(ab)}.`
        : `Noch kein Zeichen, dass er wach ist — der Gruss kommt spaetestens um ${hhmm(ab)}.`,
    };
  }
  return {
    faellig: true,
    grund: signal ? `${signal}, faellig seit ${hhmm(ab)}.` : `Bis ${hhmm(ab)} kein Zeichen, dass er wach ist — Gruss ohne Signal.`,
  };
}

/**
 * Was der Verlauf von heute verraet: die erste eigene Nachricht und ob der
 * Coach schon gratuliert hat.
 *
 * Aus EINER Abfrage der letzten 24 Stunden, gefiltert auf den Kalendertag in
 * SEINER Zone — "heute" auf dem Server (UTC) ist zwischen Mitternacht und
 * 02:00 Schweizer Zeit noch gestern.
 */
export function ausVerlauf(
  nachrichten: { role: string; content: string; createdAt: Date | string }[],
  heuteIso: string,
  zeitzone: string | null | undefined,
): { ersteNachricht: Date | null; schonGratuliert: boolean } {
  let ersteNachricht: Date | null = null;
  let schonGratuliert = false;
  for (const n of nachrichten) {
    const wann = typeof n.createdAt === "string" ? new Date(n.createdAt) : n.createdAt;
    if (!Number.isFinite(wann.getTime()) || zonenTeile(wann, zeitzone).iso !== heuteIso) continue;
    if (n.role === "user") {
      const min = zonenTeile(wann, zeitzone).minuten;
      if (min >= NACHT_BIS_MIN && (ersteNachricht == null || wann < ersteNachricht)) ersteNachricht = wann;
    } else if (n.role === "assistant" && enthaeltGlueckwunsch(n.content)) {
      schonGratuliert = true;
    }
  }
  return { ersteNachricht, schonGratuliert };
}

/**
 * Hat der Coach in diesem Text zum Geburtstag gratuliert?
 *
 * Streng mit Absicht: "Geburtstag" ALLEIN reicht nicht ("viel Spass am
 * Geburtstag deiner Freundin"). Ein faelschlich erkannter Glueckwunsch
 * kostet den Gruss ganz, ein uebersehener nur eine Wiederholung — das
 * Erste ist der schlimmere Fehler.
 */
export function enthaeltGlueckwunsch(text: string): boolean {
  const t = text.toLowerCase();
  if (/happy birthday/.test(t)) return true;
  return /geburtstag/.test(t) && /(alles gute|alles liebe|gratulier|glückwunsch|glueckwunsch|herzlichen)/.test(t);
}

// ── WAS ──────────────────────────────────────────────────────────────────────

/** Steht da, wenn das Modell ausfaellt oder sich nicht an die Regeln haelt. */
export function grussRueckfall(vorname: string | null): string {
  return `Alles Gute zum Geburtstag${vorname ? `, ${vorname}` : ""}! Ich wünsche dir einen wunderschönen Tag. 🎂`;
}

/**
 * Die Anweisung ans Modell. Es bekommt dazu NUR den Charakter (System-Bloecke)
 * und den Vornamen, keinen Athletenkontext: was es nicht sieht, kann es auch
 * nicht in einen Glueckwunsch tragen, der nur ein Glueckwunsch sein soll.
 *
 * MIT ECHTEN UMLAUTEN, anders als die uebrigen Anweisungen im Projekt: in der
 * ersten Probe mit dem echten Modell (29.09.2026, 9 Texte) schrieb es die
 * ae/oe/ue-Umschrift der Anweisung nach — "schoen", "Gruesse", "Zuegen". In
 * einer Nachricht, die nur aus Waerme besteht, liest sich das wie ein Fehler.
 * Die Verbote darunter stammen aus derselben Probe.
 */
export function grussAnweisung(vorname: string | null): string {
  return [
    "Heute hat die Person, die du betreust, Geburtstag. Schreib ihr jetzt deinen Geburtstagsgruss – du meldest dich von dir aus, sie hat nichts gefragt.",
    "",
    "REGELN:",
    vorname
      ? `- Sprich sie mit dem Vornamen an: »${vorname}« – genau so geschrieben, Buchstabe für Buchstabe.`
      : "- Der Vorname ist nicht bekannt: gratuliere ohne Namen.",
    "- Genau zwei kurze Sätze, warm und herzlich, im Ton deines Charakters.",
    "- NUR Glückwünsche: kein Alter, keine Zahlen, kein Training und kein Vergleich mit Sport (kein Ruhetag, kein »perfekter Lauf«, kein Plan), kein Essen, keine Ratschläge, keine Frage.",
    "- Behaupte nichts über eure gemeinsame Zeit, ihre Entwicklung oder ihr Jahr – darüber weisst du hier nichts.",
    "- Keine Wörter, die ein Geschlecht voraussetzen (Athlet, Sportler, »mein Freund«, »meine Liebe«), keine Unterschrift, kein »du hast es dir verdient« – ein Geburtstag ist kein Lohn.",
    "- Höchstens ein Emoji, am Ende.",
    "- Mit echten Umlauten (ä, ö, ü), nie ae, oe oder ue. Hochdeutsch, Schweizer Rechtschreibung: ss statt ß.",
  ].join("\n");
}

/** Hoechstlaenge in Zeichen — zwei kurze Saetze passen gut hinein, ein Absatz nicht. */
export const GRUSS_MAX_ZEICHEN = 220;

// Umschrift statt Umlaut — aus den Proben mit dem echten Modell: BEIDE Modelle
// schrieben sie (GLM 3 von 9, DeepSeek 4 von 15), weil die grossen
// System-Bloecke im ganzen Projekt ae/oe/ue schreiben. Nur Staemme, die es mit
// ae/oe/ue im Deutschen nicht gibt — "neue", "Feuer", "Steuer" oder "aktuell"
// stehen bewusst nicht darin. Ueberall im Wort gesucht, nicht nur am Anfang:
// "wunderschoenen" hat seinen Stamm in der Mitte.
const UMSCHRIFT_STAEMME: [string, string][] = [
  ["fuer", "für"], ["schoen", "schön"], ["gruess", "grüss"], ["wuensch", "wünsch"], ["zueg", "züg"],
  ["glueck", "glück"], ["froeh", "fröh"], ["laechel", "lächel"], ["gemuetlich", "gemütlich"], ["suess", "süss"],
  ["ueberrasch", "überrasch"], ["moeg", "mög"], ["moecht", "möcht"], ["naechst", "nächst"], ["traeum", "träum"],
  ["natuerlich", "natürlich"], ["koenn", "könn"], ["muess", "müss"], ["fuehl", "fühl"], ["frueh", "früh"],
  ["spaet", "spät"], ["waer", "wär"], ["haett", "hätt"], ["staerk", "stärk"],
];
const UMSCHRIFT = new RegExp(UMSCHRIFT_STAEMME.map(([aus]) => aus).join("|"), "i");

/**
 * Schreibt die bekannten Umschrift-Staemme zurueck in Umlaute ("wuensche" ->
 * "wünsche", "Zuegen" -> "Zügen"), gross wie klein.
 *
 * Reparieren statt verwerfen: in der Probe mit DeepSeek waren ALLE vier
 * verworfenen Texte sonst einwandfrei — nur die Umschrift fehlte. Der Inhalt
 * bleibt, wie das Modell ihn geschrieben hat; geprueft wird danach.
 */
export function repariereUmschrift(text: string): string {
  let t = text;
  for (const [aus, ein] of UMSCHRIFT_STAEMME) {
    t = t.replace(new RegExp(aus, "gi"), (treffer) =>
      treffer[0] === treffer[0].toUpperCase() ? ein[0].toUpperCase() + ein.slice(1) : ein,
    );
  }
  return t;
}
// "Lauf" nur als ganzes Wort: "im Laufe des Tages" und "alles läuft" sind
// kein Training, "wie ein perfekter Lauf" schon (dreimal in der zweiten Probe).
const TRAINING = /\b(trainings?|trainier\w*|einheit(en)?|ruhetag\w*|intervall\w*|kilometer\w*|km|puls\w*|plan\w*|zonen?|longrun\w*|wettkampf\w*|tempo\w*|pace|beine[n]?|lauf)\b/i;
// Setzt ein Geschlecht voraus (das Modell kennt es nicht) oder ist eine
// Unterschrift — beides stand in den Proben.
const ANREDE_ODER_GRUSSFORMEL = /\b(mein freund|meine freundin|meine liebe|mein lieber|mein bester|meine beste|buddy|champ|kumpel|athlet(in)?|sportler(in)?|grüsse|grüße|gruss|gruß|dein coach|deine coachin|dein trainer)\b/i;
// Eine gemeinsame Geschichte, die das Modell nicht kennen kann — es sieht nur
// den Vornamen. "Wie du Jahr fuer Jahr dranbleibst" an ein Konto von August.
const ERFUNDENE_GESCHICHTE = /(jahr für jahr|dieses jahr|in diesem jahr|im letzten jahr|wachsen sehen|wie du wächst|dranbleibst|seit wir)/i;

/**
 * Haelt sich der Text an die Entscheidung "nur Wuensche"?
 *
 * Gegen den Text geprueft, nicht gegen die Anweisung: eine Regel, die nur im
 * Prompt steht, haelt das Modell meistens — und am Geburtstag zaehlt der eine
 * Tag, an dem es das nicht tut. Faellt der Text durch, geht der feste Satz
 * raus (grussRueckfall), nie ein zweiter Modellaufruf.
 */
export function pruefeGrussText(text: string, vorname: string | null): { ok: true } | { ok: false; grund: string } {
  const t = text.trim();
  if (!t) return { ok: false, grund: "leer" };
  if (/\d/.test(t)) return { ok: false, grund: "enthaelt eine Zahl (Alter?)" };
  if (t.includes("?")) return { ok: false, grund: "enthaelt eine Frage" };
  if (t.includes("[[")) return { ok: false, grund: "enthaelt einen Steuermarker" };
  if (t.length > GRUSS_MAX_ZEICHEN) return { ok: false, grund: `zu lang (${t.length} Zeichen)` };
  const saetze = t.split(/(?<=[.!])\s+/).filter((s) => /\p{L}/u.test(s));
  if (saetze.length > 3) return { ok: false, grund: `${saetze.length} Saetze statt zwei` };
  if (vorname && !t.includes(vorname)) return { ok: false, grund: `Vorname »${vorname}« fehlt oder ist anders geschrieben` };
  const umschrift = UMSCHRIFT.exec(t);
  if (umschrift) return { ok: false, grund: `Umschrift statt Umlaut (»${umschrift[0]}«)` };
  const training = TRAINING.exec(t);
  if (training) return { ok: false, grund: `spricht vom Training (»${training[0]}«)` };
  const anrede = ANREDE_ODER_GRUSSFORMEL.exec(t);
  if (anrede) return { ok: false, grund: `Anrede oder Grussformel (»${anrede[0]}«)` };
  const geschichte = ERFUNDENE_GESCHICHTE.exec(t);
  if (geschichte) return { ok: false, grund: `behauptet eine gemeinsame Geschichte (»${geschichte[0]}«)` };
  // "einen Tag, der genau so gut anfühlt" — das "sich" fehlte in drei von
  // fünfzehn Texten der zweiten Probe. anfühlen gibt es nur reflexiv.
  if (/anfühlt/i.test(t) && !/\bsich\b/i.test(t)) return { ok: false, grund: "Grammatik (»anfühlt« ohne »sich«)" };
  // Drei gleiche Buchstaben in Folge gibt es in einem Glueckwunsch nicht —
  // wohl aber als Tippfehler des Modells ("lassst" in der ersten Probe).
  const dreifach = /(\p{L})\1\1/u.exec(t);
  if (dreifach) return { ok: false, grund: `Tippfehler (»${dreifach[0]}«)` };
  return { ok: true };
}

// ── IM KONTEXT ───────────────────────────────────────────────────────────────

/**
 * Die Zeile fuer den Athletenkontext — nur am Geburtstag, sonst leer.
 *
 * Ohne sie wuesste der Coach nicht einmal, dass heute der Tag ist: im Kontext
 * steht nur das Alter. Mit ihr gratuliert er nicht doppelt (Morgennachricht
 * UND eigener Gruss), und spricht der Athlet den Tag selbst an, ist er nicht
 * ueberrascht. Hat der Coach dabei im Chat gratuliert, entfaellt der eigene
 * Gruss (enthaeltGlueckwunsch).
 */
export function geburtstagsZeile(birthDate: string | null | undefined, heuteIso: string): string {
  if (!istGeburtstag(birthDate, heuteIso)) return "";
  return "Heute hat er Geburtstag. Den Glückwunsch schickst du als eigene kurze Nachricht, rund zwei Stunden nach dem Aufstehen — steht sie schon im Verlauf, hast du gratuliert. Gratuliere nicht zusätzlich von dir aus; spricht er den Geburtstag selbst an, gratuliere natürlich. Am Training ändert der Tag nichts, ausser er wünscht es.";
}
