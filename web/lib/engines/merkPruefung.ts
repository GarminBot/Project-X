// Der Merk-Lauf, der gerechnete Teil: was das Modell sieht, und was der Code davon gelten
// laesst (lib/merkLauf.ts haelt Datenbank und Modellaufruf). Rein, damit beide Richtungen
// ohne beides pruefbar sind.
//
// ── DER ANLASS (22.12.2026, Fynn: "er soll nie mehr etwas einfach so vergessen") ──
//
// Der Coach sieht vier Tage Gespraech. Was laenger gelten soll, musste er im selben Zug
// selbst ins Gedaechtnis schreiben, und das tat er mal und mal nicht: bei einem MX-Athleten
// stand "Nach mx kein Krafttraining" eine Minute spaeter als Regel da, "ein Ausfahren von 20 Min passt
// besser" nirgends, und die Notiz "Kein MX unter der Woche" vom Oktober galt neben dem
// Makroplan weiter, der das Gegenteil sagt. Deshalb liest einmal am Tag ein guenstiges
// Modell die neuen Nachrichten nach.
//
// ── WAS DER CODE DAVON GELTEN LAESST ─────────────────────────────────────────
//
// Das Modell schlaegt vor, gespeichert wird nur, was hier durchkommt. Der Kern ist das
// Zitat: es muss woertlich in einer NEUEN Nachricht des ATHLETEN stehen. Ohne die Regel
// stuende bald im Gedaechtnis, was der Coach nur vorgeschlagen hat. Sagt er bloss "passt",
// braucht es dazu das Zitat aus der Nachricht des Coachs, die er damit bestaetigt.
//
// Nur NEUE Nachrichten (seit dem letzten Lauf), die aelteren sind Zusammenhang: sonst
// schriebe der Lauf am naechsten Morgen wieder hin, was der Athlet am Abend geloescht hat.

import type { SkelettMakroWoche, SkelettRegel } from "@/db/schema";
import type { MemoryEntry } from "../repo";
import { istZyklusMemo } from "../zyklusMemo";
import { ERSETZBARE_QUELLEN, ersetztAm, findeDaten, giltBis, pruefeEpisodisch } from "./episodisch";
import { gehtVollstaendigAufIn, istDokumentEintrag, unterscheidendeWoerter } from "./memory";
import { stehtAlsRegel, stehtImMakroplan } from "./regelErkennung";

export type MerkNachricht = { role: string; content: string; createdAt: Date };

/** Hoechstens so viele neue Eintraege je Lauf — mehr waere ein Protokoll, kein Gedaechtnis. */
export const MERK_MAX = 8;
/** So lang darf ein Merksatz sein (ohne Ende und Wortlaut). */
export const MERKSATZ_MAX = 260;
/** Was in den naechsten Tagen endet, traegt der Chatverlauf selbst (vier Tage). */
export const MERK_MIN_TAGE = 3;
/** Ab dieser Laenge kann eine Nachricht eine Vorgabe im Wortlaut sein (ein eingefuegter Plan), wenn das Modell es sagt. */
export const DOKUMENT_AB = 800;
/** Ab hier (und mit so vielen Zeilen) ist sie es ohne Rueckfrage: so lang tippt niemand, das ist eingefuegt. */
const DOKUMENT_SICHER_AB = 1_500;
const DOKUMENT_SICHER_ZEILEN = 10;
/** Ein Plan spricht von Wochen, Tagen, Zielen. Ein Trainingsprotokoll ("Satz 1: 10 Wdh 12 kg") ist genauso lang und keine Vorgabe. */
const PLANWORT = /\b(?:kw\s?\d{1,2}|woche\w*|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|plan\w*|phase\w*|ziel\w*|regel\w*|block\w*|entlastung\w*)\b/gi;
const PROTOKOLL = /\bsatz\s?\d|\bwdh\b/gi;
/** Wie die Dokumente im Kontext (dokumentMaxZeichen in lib/coach.ts). */
export const DOKUMENT_MAX = 12_000;

const TAG_MS = 86_400_000;

// ── TEXT VERGLEICHEN ─────────────────────────────────────────────────────────

function flach(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Woerter, die in fast jedem Trainingssatz stehen: sie machen zwei Eintraege nicht verwandt. */
const ALLERWELT = new Set(
  (
    "aber alle allem alles auch beim bitte coach dann dass dein deine dem den der des die dies diese dieser dieses doch " +
    "durch eine einem einen einer eines einheit einheiten etwas fuer ganz gibt gilt haben heute immer jede jeden jeder " +
    "jetzt kann kein keine keinen mehr mein meine mich mir nach nicht noch nur oder ohne plan planen schon seine sich sind " +
    "soll sollen statt tag tage tagen training trainings trainiert ueber unter viel wenn werden will wird wieder woche " +
    "wochen wuenscht zwischen absprache abmachung dauerhaft athlet athleten bleibt bleiben stand macht machen geht vom von " +
    "also bald dafuer damit dazu denn dort drei ende erst etwa euch fall falls fast fuenf gern gerne gleich gross habe hast hier ihre " +
    "ihrem ihren ihrer kurz lang lange laut mach mache mehrere meinst moechte muss neue neuen oben passt sehr sein seinen seit sollte " +
    "sowie sowieso trotz unten vier vorher wann ware waere war waren warum weil weiter weniger wie wird wollte zudem zwei"
  ).split(" "),
);

/** Verschiedene Woerter fuer dasselbe: ein Eintrag sagt "Motocross", der Athlet "mx". */
const GLEICH: [RegExp, string][] = [
  [/^(?:mx|motocross|motos?|moto|fahrtage?n?|motorrad)$/, "mx"],
  [/^(?:kraft|krafttraining|krafteinheit(?:en)?|gym|athletik|gewichte)$/, "kraft"],
  [/^(?:lauf|laufen|laeufe|laufe|joggen|jogging|longrun|laufeinheit(?:en)?)$/, "lauf"],
  [/^(?:rad|velo|radfahren|rolle|bike|ausfahrt|ausfahrten|radeinheit(?:en)?)$/, "rad"],
  [/^(?:schwimm\w*|pool|hallenbad)$/, "schwimmen"],
  [/^(?:mo|montag\w*)$/, "montag"],
  [/^(?:di|dienstag\w*)$/, "dienstag"],
  [/^(?:mi|mittwoch\w*)$/, "mittwoch"],
  [/^(?:do|donnerstag\w*)$/, "donnerstag"],
  [/^(?:fr|freitag\w*)$/, "freitag"],
  [/^(?:sa|samstag\w*)$/, "samstag"],
  [/^(?:so|sonntag\w*)$/, "sonntag"],
  [/^(?:unterarm\w*|griff\w*|armpump)$/, "unterarm"],
  [/^(?:wdh|wiederholung\w*|reps?)$/, "wiederholung"],
];

/** Die Themenwoerter eines Satzes, auf eine gemeinsame Form gebracht. */
export function themen(text: string): Set<string> {
  const raus = new Set<string>();
  for (const w of flach(text).split(" ")) {
    const gleich = GLEICH.find(([r]) => r.test(w));
    if (gleich) raus.add(gleich[1]);
    // Der Wortstamm: "Intervalle" und "Intervallen" sind dasselbe Thema.
    else if (w.length >= 4 && !/^\d/.test(w) && !ALLERWELT.has(w)) raus.add(w.slice(0, 7));
  }
  return raus;
}

/** Wie viele Themen zwei Saetze teilen. */
export function gemeinsameThemen(a: string, b: string): number {
  const mengeB = themen(b);
  return [...themen(a)].filter((w) => mengeB.has(w)).length;
}

/**
 * Aeltere Eintraege zum selben Thema — damit das Werkzeug nachfragt, statt Widersprueche
 * nebeneinander stehen zu lassen. Nur ein Hinweis ans Modell: ob der alte wirklich nicht
 * mehr gilt, entscheidet es am Inhalt.
 */
export function aehnlicheEintraege(neu: string, alle: MemoryEntry[], hoechstens = 4, jetzt = Date.now()): MemoryEntry[] {
  const n = themen(neu).size;
  return alle
    .filter((e) => !istDokumentEintrag(e) && !pruefeEpisodisch(e.content, e.source, e.createdAt, jetzt).abgelaufen)
    .map((e) => ({ e, g: gemeinsameThemen(neu, e.content) }))
    // Zwei gemeinsame Themen — oder das einzige, von dem der neue Satz handelt.
    .filter((x) => x.g >= 2 || (x.g === 1 && n === 1))
    .sort((a, b) => b.g - a.g || b.e.createdAt.getTime() - a.e.createdAt.getTime())
    .slice(0, hoechstens)
    .map((x) => x.e);
}

const LAENGE_WOVON = /\b(?:antwort\w*|nachricht\w*|texte?n?|schreib\w*|formulier\w*|fass(?:e|en|t|st)?|melde\w*)\b/;
const LAENGE_WIE = /\b(?:kurz\w*|kuerzer\w*|knapp\w*|lang|lange[nrs]?|laenger\w*|ausfuehrlich\w*)\b/;
/** Mit einer Zeit oder Zahl ist es mehr als die Laenge ("um 7 Uhr eine kurze Nachricht"). */
const LAENGE_MEHR = /\d|\b(?:morgen\w*|mittag\w*|abend\w*|vor|nach|\w+tags?)\b/;

/**
 * Handelt der Satz nur davon, wie lang der Coach schreibt? Das ist die Einstellung
 * der Antwortlaenge (lib/laengenWunsch.ts setzt sie im Chat). Als Notiz bliebe der Wunsch stehen,
 * wenn er sie laengst wieder umgestellt hat. Steht noch etwas anderes im Satz, bleibt er.
 */
function nurAntwortlaenge(satz: string): boolean {
  const teile = satz.split(/[.;]\s+|,\s+|\s+(?:und|sowie|aber)\s+/).map(flach).filter(Boolean);
  const istLaenge = (t: string) => LAENGE_WIE.test(t) && !LAENGE_MEHR.test(t);
  return teile.some((t) => istLaenge(t) && LAENGE_WOVON.test(t)) && teile.every((t) => istLaenge(t) || themen(t).size === 0);
}

// ── WAS DAS MODELL SIEHT ─────────────────────────────────────────────────────

export const MERK_SYSTEM = `Du führst das Gedächtnis eines Trainingscoachs. Du bekommst den Chat der letzten Tage und die Einträge, die schon gespeichert sind. Der Coach sieht den Chat nach vier Tagen nicht mehr: was nirgends steht, hat er vergessen. Deine Sätze liest nur der Coach, nie der Athlet.

Geh die mit NEU markierten Nachrichten des Athleten EINZELN durch, jede für sich, und schreib auf, was auch in zwei Wochen noch zählt. Nachrichten ohne NEU sind nur Zusammenhang. Trag jede NEU-Nachricht mit ihrer Nummer in durchgang ein, mit höchstens sechs Wörtern: was will er, das auch beim nächsten Mal so sein soll? Sonst «nichts».

AUFSCHREIBEN
- Abmachungen und Vorgaben zum Training: was wann stattfindet oder nicht, was nach was kommt, welche Übungen oder Umfänge dazukommen oder wegfallen, unter welcher Bedingung gekürzt wird.
- Termine und Zeiträume ab dem vierten Tag von heute: Fahrtage, Ferien, Reisen, Prüfungen, Spiele. Mit gilt_bis.
- Vorschläge und Empfehlungen des Athleten selbst, auch vorsichtig gesagt («könnte besser passen», «ich würde …»): er sagt damit, wie er es haben will. Hat der Coach es für einen Tag gleich eingebaut, zählt es trotzdem: beim nächsten solchen Tag wüsste er es nicht mehr. Aus «ein paar Steigerungen nach dem Lauf wären gut» wird «Nach lockeren Läufen ein paar Steigerungen einplanen».
- Wünsche an den Coach: wann er sich meldet, was er schreiben oder lassen soll.
- Lebensumstände, Ausrüstung, Vorlieben, Abneigungen, Unverträglichkeiten, frühere Verletzungen.

NICHT AUFSCHREIBEN
- Was in einem Eintrag oder in den Einstellungen schon steht, auch sinngemäss.
- Wie lang der Coach antworten soll («fass dich kürzer»): das ist eine Einstellung und schon gespeichert.
- Tageswerte und Rückmeldungen zu einer Einheit (Schlaf, Puls, Gewicht, Empfinden, Mahlzeiten).
- Was heute, morgen oder übermorgen passiert und danach erledigt ist.
- Aktuelle Schmerzen, Verletzungen und Krankheitszeichen: dafür gibt es eigene Einträge. Nie eine Diagnose oder Vermutung.
- Fragen, Dank, Small Talk, und Vorschläge des Coachs, denen der Athlet nicht zugestimmt hat.
Bleibt nichts, sind die Listen leer.

JEDER EINTRAG
- merksatz: ein Satz, höchstens 200 Zeichen, für sich allein verständlich, in der dritten Person ohne Namen. Kalenderdaten statt «heute» oder «morgen». Mit ä, ö, ü und ss. Nur, was der Athlet gesagt oder bestätigt hat, ohne eigene Schlüsse.
- zitat: ein wörtliches Stück aus der NEU-Nachricht des Athleten, unverändert abgeschrieben, auch mit Tippfehlern.
- coach_zitat: nur wenn der Athlet bloss zustimmt («passt», «ja»): ein wörtliches Stück aus der Nachricht des Coachs direkt davor, der er zustimmt. Sonst null.
- gilt_bis: der letzte Tag (JJJJ-MM-TT), wenn die Abmachung ein Ende hat. Sonst null.
- ueberholt: die Einträge, die mit diesem Satz NICHT MEHR GELTEN, weil er ihnen widerspricht: Nummer, und in stueck das wörtliche Stück aus dem alten Eintrag, das jetzt falsch ist, und in widerspruch, warum nicht beide zugleich befolgt werden können. Können sie es, gehört er nicht hierher, auch bei gleichem Thema: zwei Regeln fürs Kürzen gelten nebeneinander. Eine befristete Ausnahme überholt keine dauerhafte Regel.

nur_ueberholt: Geh zum Schluss die gespeicherten Einträge durch. Verbietet oder verlangt einer etwas, das der Athlet in einer NEU-Nachricht anders macht oder anders will, gilt er nicht mehr (Eintrag «nie am Dienstag», und er trainiert jetzt dienstags). Mit dem falschen stueck aus dem alten Eintrag und dem wörtlichen zitat des Athleten, das ihm widerspricht. Im Zweifel weglassen.

dokumente: Nummern von NEU-Nachrichten, die selbst eine ausführliche Vorgabe sind (ein eingefügter Trainingsplan, eine Liste von Regeln), die der Coach im Wortlaut braucht. Aus so einer Nachricht machst du sonst höchstens zwei Einträge.`;

const EINTRAG_SCHEMA = {
  type: "object",
  properties: {
    merksatz: { type: "string" },
    zitat: { type: "string" },
    coach_zitat: { type: ["string", "null"] },
    gilt_bis: { type: ["string", "null"], description: "JJJJ-MM-TT oder null" },
    ueberholt: {
      type: "array",
      items: {
        type: "object",
        properties: { eintrag: { type: "string", description: "Nummer wie E3" }, stueck: { type: "string" }, widerspruch: { type: "string" } },
        required: ["eintrag", "stueck", "widerspruch"],
        additionalProperties: false,
      },
    },
  },
  required: ["merksatz", "zitat", "coach_zitat", "gilt_bis", "ueberholt"],
  additionalProperties: false,
} as const;

export const MERK_SCHEMA = {
  type: "object",
  properties: {
    // Zuerst der Gang durch jede Nachricht: ohne ihn uebersprang das Modell in der Probe vom
    // 22.12.2026 einzelne Saetze, je mehr davor gemerkt war. Gelesen wird er nirgends.
    durchgang: {
      type: "array",
      items: {
        type: "object",
        properties: { nachricht: { type: "string" }, bleibt: { type: "string" } },
        required: ["nachricht", "bleibt"],
        additionalProperties: false,
      },
    },
    eintraege: { type: "array", items: EINTRAG_SCHEMA },
    nur_ueberholt: {
      type: "array",
      items: {
        type: "object",
        properties: { eintrag: { type: "string", description: "Nummer wie E3" }, stueck: { type: "string" }, zitat: { type: "string" } },
        required: ["eintrag", "stueck", "zitat"],
        additionalProperties: false,
      },
    },
    dokumente: { type: "array", items: { type: "string", description: "Nummer wie A12" } },
  },
  required: ["durchgang", "eintraege", "nur_ueberholt", "dokumente"],
  additionalProperties: false,
} as const;

export type MerkKontext = {
  /** Aufsteigend, wie im Gespraech. */
  nachrichten: MerkNachricht[];
  /** Ab hier ist eine Nachricht neu (der letzte Lauf). */
  seit: Date;
  /** Neueste zuerst, wie getMemoryEntries. */
  eintraege: MemoryEntry[];
  heuteIso: string;
  /** Was als Einstellung gilt (Anweisungen, Rahmen, Vorlieben) — damit es nicht doppelt hineinkommt. */
  einstellungen?: string;
  /** Was im Wochenskelett schon als feste Regel oder als Makroplan steht: dort prueft es der Code, eine Notiz daneben waere die zweite Fassung. */
  regeln?: readonly SkelettRegel[] | null;
  makroplan?: { wochen: readonly SkelettMakroWoche[] } | null;
  zone?: string;
};

/** Der Verlauf fuer den Merk-Lauf; das Neueste bleibt. */
const VERLAUF_MAX = 45_000;
const ATHLET_MAX = 6_000;
const COACH_MAX = 900;

function kurz(s: string, max: number): string {
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max)} […]` : t;
}

export function zeitText(d: Date, zone = "Europe/Zurich"): string {
  return new Intl.DateTimeFormat("de-CH", { timeZone: zone, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
}

/** Die gueltigen Eintraege mit ihren Nummern — an EINER Stelle, damit Anfrage und Pruefung dieselben meinen. */
function nummeriert(k: MerkKontext): { nr: string; e: MemoryEntry }[] {
  return k.eintraege.filter((e) => !ersetztAm(e.content)).map((e, i) => ({ nr: `E${i + 1}`, e }));
}

export function merkAnfrage(k: MerkKontext): string {
  const eintraege = nummeriert(k)
    .map(({ nr, e }) => `${nr} [${e.source}, ${e.createdAt.toISOString().slice(0, 10)}] ${kurz(e.content.replace(/\s+/g, " "), istDokumentEintrag(e) ? 200 : 400)}`)
    .join("\n");
  const zeilen: string[] = [];
  let zeichen = 0;
  for (let i = k.nachrichten.length - 1; i >= 0; i--) {
    const m = k.nachrichten[i];
    const athlet = m.role === "user";
    const neu = athlet && m.createdAt > k.seit;
    const zeile = `[A${i + 1}, ${zeitText(m.createdAt, k.zone)}${neu ? ", NEU" : ""}] ${athlet ? "ATHLET" : "COACH"}: ${kurz(m.content, athlet ? ATHLET_MAX : COACH_MAX)}`;
    if (zeichen + zeile.length > VERLAUF_MAX) break;
    zeilen.unshift(zeile);
    zeichen += zeile.length;
  }
  const wochentag = new Intl.DateTimeFormat("de-CH", { weekday: "long", timeZone: "UTC" }).format(new Date(`${k.heuteIso}T12:00:00Z`));
  return [
    `Heute ist ${wochentag}, ${k.heuteIso}.`,
    `## Gespeicherte Einträge\n${eintraege || "(keine)"}`,
    k.einstellungen?.trim() ? `## Als Einstellung gespeichert\n${k.einstellungen.trim()}` : "",
    `## Chat\n${zeilen.join("\n\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ── WAS DER CODE GELTEN LAESST ───────────────────────────────────────────────

export type MerkNeu = { text: string; gesagtAm: Date; ueberholt: string[] };
export type MerkErgebnis = {
  neu: MerkNeu[];
  /** Eintraege, die ohne Nachfolger aus diesem Lauf ueberholt sind. */
  ueberholt: string[];
  dokumente: { text: string; tag: string; gesagtAm: Date }[];
  /** Was das Modell ersetzen wollte, der Code aber nicht darf: von Hand oder vom Arzt. */
  gemeldet: string[];
  verworfen: { satz: string; grund: string }[];
};

/**
 * Ohne den Vermerk, wann etwas abgemacht wurde ("(21.12.2026)", "Absprache vom 22.12.2026"):
 * das Datum traegt der Eintrag selbst, und hier hielte es jemand fuer ein Ende.
 */
function ohneVermerkDatum(satz: string): string {
  return satz
    .replace(/\s*\((?:laut |gemäss )?(?:Absprache|Abmachung|Stand|Wunsch)?\s*(?:vom |am )?\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?\)/gi, "")
    .replace(/,?\s*(?:laut |gemäss )?(?:Absprache|Abmachung|Stand|Wunsch)\s+(?:vom |am )?\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?:?/gi, "")
    .trim();
}

const SPORTTHEMEN = new Set(["mx", "kraft", "lauf", "rad", "schwimmen"]);

/**
 * Teilsaetze ueber eine Sportart, die er in dieser Nachricht gar nicht nennt, fallen weg.
 *
 * In der Probe vom 22.12.2026 hing das Modell an seinen Fahrplan "Kraft am Dienstagabend
 * bleibt stehen". Das hatte der COACH gesagt und zehn Minuten spaeter selbst gestrichen — als
 * gemerkte Abmachung haette es die Kraft auf den Fahrtag zurueckgeholt.
 */
function nurWasErSagte(satz: string, beleg: string): string {
  const gesagt = themen(beleg);
  const fremd = (teil: string) => {
    const t = [...themen(teil)].filter((w) => !/tag$|^mittwoch$/.test(w));
    return t.some((w) => SPORTTHEMEN.has(w)) && !t.some((w) => gesagt.has(w));
  };
  const ohneKlammern = satz.replace(/\s*\(([^)]*)\)/g, (ganz, innen: string) => (fremd(innen) ? "" : ganz)).trim();
  // Nie nach einer Ziffer mit Punkt ("am 26. und 27.12."), ausser nach einer Jahreszahl.
  const saetze = ohneKlammern.split(/(?<=[^\d\s]\.|;)\s+|(?<=\d{4}\.)\s+(?=[A-ZÄÖÜ])|\s+[—–]\s+/);
  let gekuerzt = false;
  const bleibt: string[] = [];
  for (const s of saetze) {
    const teile = s.split(/(?<=,)\s+/);
    const ab = teile.findIndex(fremd);
    if (ab < 0) {
      bleibt.push(s);
      continue;
    }
    gekuerzt = true;
    if (ab === 0) continue;
    // Abschneiden nur, wo ein eigener Gedanke beginnt. Mitten in einer Aufzaehlung bliebe ein
    // verstuemmelter Satz: dann gar keiner, und es gelten seine eigenen Worte.
    if (!/^(?:stattdessen|statt|dafür|danach|davor|dazu|dann|sonst|plus|mit|zusätzlich|und|aber|auch|an|am|ab|\d)(?![\p{L}])/iu.test(teile[ab])) return "";
    bleibt.push(teile.slice(0, ab).join(" "));
  }
  if (!gekuerzt) return ohneKlammern;
  return bleibt.map((t) => t.replace(/[\s,;:—–]+$/, "")).filter(Boolean).join("; ").trim();
}

/** "heute", "morgen" als Zeitangabe — nicht "jeden Morgen" und nicht "morgens". */
const RELATIVER_TAG = /(?<![\p{L}])(?:[Hh]eute|[Gg]estern|[Vv]orgestern|[ÜüUu]e?bermorgen|morgen)(?![\p{L}])/u;

/** Im Wortlaut ohne Zusammenhang gefaehrlich: "aendere noch nichts" gaelte als Dauerauftrag. */
const NUR_DAMALS = /(?<![\p{L}])(?:noch nichts?|jetzt|gerade|vorerst|heute|gestern|morgen)(?![\p{L}])/iu;

/** Krankheitszeichen haben ihren eigenen Ort (log_health_metric) und enden dort auch. */
const KRANKHEIT = /husten|halsweh|halsschmerz|schnupfen|fieber|erkaelt|grippe|infekt|durchfall|erbrech|gliederschmerz|schuettelfrost/;

/** "Die Wade ist ruhig": der Stand von heute, gefuehrt in den Beschwerden (lib/beschwerden.ts), nicht hier. */
const KOERPERSTAND = /(?:wade|knie|schulter|ruecken|huefte|fuss|ferse|achilles|sehne|schienbein|handgelenk(?! puls| messung)|ellbogen|becken|leiste|oberschenkel)\w* .*(?:\bruhig|schmerzfrei|beschwerdefrei|zwick|zieht|schmerz)/;

/** Worte einer Diagnose. Im Merksatz nur, wenn der Athlet genau dieses Wort gebraucht hat. */
const DIAGNOSE = /zerrung|entzuendung|bruch|fraktur|riss|syndrom|ueberlastung|uebertraining|tendin\w*|arthrose|bandscheibe\w*|laeuferknie|shin splints|anaemie|eisenmangel|asthma|myokard\w*|verletz\w*|schmerz\w*/g;

const TAGESWERT = /\brpe\b|\b(?:schlaf score|hrv heute|ruhepuls heute)\b/;

const ZAHLWORT: Record<string, string> = { "1": "ein", "2": "zwei", "3": "drei", "4": "vier", "5": "fuenf", "6": "sechs", "7": "sieben", "8": "acht", "9": "neun", "10": "zehn", "12": "zwoelf" };

/** Zahlen eines Satzes ohne Kalenderangaben — die rechnet das Modell aus "am Samstag" selbst aus. */
function zahlen(text: string): string[] {
  return [
    ...text
      .replace(/\d{4}-\d{2}-\d{2}/g, " ")
      .replace(/\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?/g, " ")
      // "26./27.12." und "am 30. und 31. Dezember": der Tag vor dem Punkt.
      .replace(/\d{1,2}\.(?=\s?(?:\/|–|-|und|bis|,|(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)))/g, " ")
      .replace(/\bKW\s?\d{1,2}\b/gi, " ")
      .replace(/\b20\d{2}\b/g, " ")
      .matchAll(/\d+(?:[.,]\d+)?/g),
  ].map((m) => m[0].replace(",", "."));
}

function enthaeltZahl(quelle: string, zahl: string): boolean {
  const alle = [...quelle.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", "."));
  if (alle.includes(zahl)) return true;
  const wort = ZAHLWORT[zahl];
  return Boolean(wort && new RegExp(`(?:^|[^a-z])${wort}`).test(flach(quelle)));
}

/** Steht das Zitat woertlich da? Auslassungen ("…") trennen Stuecke, die alle vorkommen muessen. */
function stehtIn(zitat: string, nachricht: string): boolean {
  const heu = ` ${flach(nachricht)} `;
  const stuecke = zitat.split(/\[?(?:…|\.\.\.)\]?/).map(flach).filter(Boolean);
  return stuecke.length > 0 && stuecke.every((s) => heu.includes(` ${s} `));
}

/** Hoechstens zwei Buchstaben anders: ein verbesserter Tippfehler. */
function fastGleich(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || a[0] !== b[0] || Math.abs(a.length - b.length) > 2 || /\d|^kein|^nicht/.test(a + " " + b)) return false;
  let zeile = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const neu = [i];
    for (let j = 1; j <= b.length; j++) neu[j] = Math.min(zeile[j] + 1, neu[j - 1] + 1, zeile[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    zeile = neu;
  }
  return zeile[b.length] <= 2;
}

/**
 * Die Worte des Athleten zu diesem Zitat, oder null. Das Modell verbessert beim Abschreiben
 * Tippfehler: in der Probe vom 22.12.2026 wurde aus "den athlet fragst" "den athleten fragst",
 * und daran scheiterte die ganze Kuerzungsregel. In einem langen Zitat darf deshalb eines von
 * acht Woertern um zwei Buchstaben abweichen, nie eine Zahl oder eine Verneinung. Zurueck kommt
 * immer, was in der Nachricht steht.
 */
function eigeneWorte(zitat: string, nachricht: string): string | null {
  if (stehtIn(zitat, nachricht)) return zitat;
  const gesucht = [...zitat.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => flach(m[0]));
  const da = [...nachricht.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: flach(m[0]), von: m.index, bis: m.index + m[0].length }));
  const frei = Math.min(3, Math.floor(gesucht.length / 8));
  if (frei < 1) return null;
  for (let i = 0; i + gesucht.length <= da.length; i++) {
    let anders = 0;
    const passt = gesucht.every((w, j) => w === da[i + j].w || (++anders <= frei && fastGleich(w, da[i + j].w)));
    if (passt) return nachricht.slice(da[i].von, da[i + gesucht.length - 1].bis);
  }
  return null;
}

/** Der Block der Coach-Nachrichten direkt vor dieser Nachricht des Athleten. */
function coachDavor(nachrichten: MerkNachricht[], index: number): string {
  const teile: string[] = [];
  for (let i = index - 1; i >= 0 && nachrichten[i].role !== "user"; i--) teile.unshift(nachrichten[i].content);
  return teile.join("\n");
}

function isoTag(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
function deTag(iso: string): string {
  const [j, m, t] = iso.split("-");
  return `${t}.${m}.${j}`;
}

/** Auf den letzten ganzen Satz kuerzen; ohne Satzende im Rahmen gibt es keinen brauchbaren Rest. */
function gekuerzt(satz: string): string | null {
  const s = satz.replace(/\s+/g, " ").trim();
  if (s.length <= MERKSATZ_MAX) return s;
  const ende = s.slice(0, MERKSATZ_MAX).search(/[.;](?=[^.;]*$)/);
  return ende >= 40 ? s.slice(0, ende + 1) : null;
}

const objekt = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
const liste = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const wort = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

export function pruefeMerkAntwort(roh: unknown, k: MerkKontext): MerkErgebnis {
  const r = objekt(roh);
  const heute = Date.parse(`${k.heuteIso}T00:00:00Z`);
  const nummern = new Map(nummeriert(k).map(({ nr, e }) => [nr, e]));
  const aus: MerkErgebnis = { neu: [], ueberholt: [], dokumente: [], gemeldet: [], verworfen: [] };
  const neueNachrichten = k.nachrichten.map((m, index) => ({ m, index })).filter(({ m }) => m.role === "user" && m.createdAt > k.seit);
  const finde = (zitat: string) => {
    if (!flach(zitat)) return undefined;
    for (const { m, index } of neueNachrichten) {
      const worte = eigeneWorte(zitat, m.content);
      if (worte) return { m, index, zitat: worte };
    }
    return undefined;
  };

  /**
   * Was darf ersetzt werden? Von Hand, aus der Einrichtung, vom Arzt: nie. Ein befristeter
   * Satz ersetzt nur Befristetes. Und das Stueck, das nicht mehr stimmt, muss woertlich im
   * alten Eintrag stehen und vom selben Thema handeln: ein zu Unrecht ersetzter Eintrag ist
   * genau das Vergessen, gegen das dieser Lauf gebaut ist. In der Probe wollte das Modell
   * "Wochenumfang nicht vorkuerzen" fuer eine zweite Kuerzungsregel streichen, die daneben gilt.
   */
  const ersetzbar = (xs: unknown[], neuerText: string, gesagtAm: Date, befristet: boolean): string[] => {
    const ids: string[] = [];
    for (const x of xs) {
      const e = nummern.get(wort(objekt(x).eintrag));
      const stueck = wort(objekt(x).stueck);
      if (!e || ids.includes(e.id)) continue;
      if (e.createdAt > gesagtAm) continue; // der Eintrag ist juenger als die Aussage
      if (!stehtIn(stueck, e.content) || gemeinsameThemen(neuerText, stueck) < 1) continue;
      if (befristet && giltBis(e.content) == null) continue;
      if (!ERSETZBARE_QUELLEN.includes(e.source)) {
        aus.gemeldet.push(e.id);
        continue;
      }
      ids.push(e.id);
    }
    return ids.slice(0, 4);
  };

  for (const x of liste(r.eintraege)) {
    const o = objekt(x);
    const roherSatz = wort(o.merksatz);
    const weg = (grund: string) => aus.verworfen.push({ satz: roherSatz.slice(0, 160), grund });
    if (aus.neu.length >= MERK_MAX) {
      weg("mehr als genug in einem Lauf");
      continue;
    }
    let satz = gekuerzt(ohneVermerkDatum(roherSatz));
    if (!satz || satz.length < 10) {
      weg("leer oder zu lang");
      continue;
    }
    let woertlich = false;

    // 1. Das Zitat: woertlich, vom Athleten, aus einer neuen Nachricht.
    const fund = finde(wort(o.zitat));
    if (!fund) {
      weg("das Zitat steht in keiner neuen Nachricht des Athleten");
      continue;
    }
    const zitat = fund.zitat;
    const davor = coachDavor(k.nachrichten, fund.index);
    const coachZitat = wort(o.coach_zitat);
    const bestaetigt = coachZitat.length > 0 && flach(coachZitat).split(" ").length >= 3 && stehtIn(coachZitat, davor);
    if (coachZitat && !bestaetigt) {
      weg("das Zitat des Coachs steht nicht in seiner Nachricht davor");
      continue;
    }
    // Der Merksatz handelt von dem, was gesagt wurde — nicht von etwas anderem.
    const beleg = `${fund.m.content}\n${bestaetigt ? davor : ""}`;
    if (gemeinsameThemen(satz, `${zitat}\n${coachZitat}`) < 1) {
      // Kurze Zitate tragen das Thema oft nicht ("lieber am Abend"): dann entscheidet die ganze Nachricht.
      if (gemeinsameThemen(satz, beleg) < 1) {
        weg("der Merksatz sagt etwas anderes als das Zitat");
        continue;
      }
    }
    satz = nurWasErSagte(satz, beleg);
    const alteTexte = liste(o.ueberholt).map((u) => nummern.get(wort(objekt(u).eintrag))?.content ?? "").join("\n");
    const erfunden = zahlen(satz).filter((z) => !enthaeltZahl(`${beleg}\n${alteTexte}`, z));
    if (erfunden.length > 0 || satz.length < 10) {
      // Meist steht die Zahl in der Antwort des Coachs danach ("26/27.12 kein mx" wurde zu
      // "am 27.12. Ausfahrt 90 Min"). Die Aussage deswegen zu verlieren waere das groessere
      // Uebel: dann gelten seine eigenen Worte, ohne Lesart.
      const eigen = zitat.replace(/\s+/g, " ");
      // "heute und morgen mx, dann wieder 28/29.12" traegt seinen Tag ueber das Datum davor.
      const nenntSpaeteres = findeDaten(eigen, fund.m.createdAt).some((d) => d >= heute + MERK_MIN_TAGE * TAG_MS);
      if (flach(eigen).split(" ").length < 4 || eigen.length > MERKSATZ_MAX || (NUR_DAMALS.test(eigen) && !nenntSpaeteres)) {
        weg(erfunden.length > 0 ? `nennt Zahlen, die er nicht genannt hat (${erfunden.join(", ")})` : "sagt nur, was der Coach gesagt hat");
        continue;
      }
      woertlich = true;
      satz = `Aussage des Athleten vom ${deTag(isoTag(fund.m.createdAt.getTime()))}, im Wortlaut: «${eigen}»`;
    }

    // 2. Was woanders hingehoert.
    const f = flach(satz);
    if (!woertlich && RELATIVER_TAG.test(satz)) {
      weg("gilt nur für einen Tag");
      continue;
    }
    if (KRANKHEIT.test(f)) {
      weg("Krankheitszeichen haben ihren eigenen Eintrag");
      continue;
    }
    if (KOERPERSTAND.test(f)) {
      weg("der Stand einer Beschwerde hat seinen eigenen Eintrag");
      continue;
    }
    if (TAGESWERT.test(f)) {
      weg("Tageswert");
      continue;
    }
    if (nurAntwortlaenge(woertlich ? zitat : satz)) {
      weg("die Länge der Antworten ist eine Einstellung");
      continue;
    }
    const gesagt = flach(fund.m.content);
    const fremdwort = (f.match(DIAGNOSE) ?? []).find((w) => !gesagt.includes(w.slice(0, 7)));
    if (fremdwort) {
      weg(`«${fremdwort}» hat er nicht gesagt — keine Diagnose`);
      continue;
    }
    if (istZyklusMemo(satz)) {
      weg("Zyklusdaten nur auf ausdrücklichen Wunsch");
      continue;
    }

    // 3. Das Ende. Ohne Angabe hilft das spaeteste Datum im Satz, wenn er kein "ab" sagt:
    // "Motocross am 31.12. und 1.1." ist am 2. Januar vorbei, "ab 05.01." nicht.
    let bis = /^\d{4}-\d{2}-\d{2}$/.test(wort(o.gilt_bis)) ? wort(o.gilt_bis) : null;
    if (!bis && !/(?:^| )(?:ab|seit|dauerhaft|immer|jeweils|jede[mnrs]?)(?: |$)/.test(f)) {
      const gesagtTag = Date.parse(`${isoTag(fund.m.createdAt.getTime())}T00:00:00Z`);
      const daten = findeDaten(satz, fund.m.createdAt).filter((d) => d >= heute && d !== gesagtTag);
      if (daten.length > 0) bis = isoTag(Math.max(...daten));
    }
    if (bis && Date.parse(`${bis}T00:00:00Z`) < heute + MERK_MIN_TAGE * TAG_MS) {
      weg("endet, bevor der Chatverlauf es vergisst");
      continue;
    }

    // 4. Nichts doppelt. Als feste Regel oder im Makroplan prueft es der Code: eine Notiz
    // daneben gaelte weiter, wenn die Regel laengst geaendert ist. Was er damit im Gedaechtnis
    // fuer ueberholt erklaert, ist es trotzdem.
    const alsRegel = stehtAlsRegel(satz, k.regeln, k.heuteIso, bis);
    if (alsRegel || stehtImMakroplan(satz, k.makroplan)) {
      aus.ueberholt.push(...ersetzbar(liste(o.ueberholt), satz, fund.m.createdAt, bis != null));
      weg(alsRegel ? "steht schon als feste Regel im Wochenskelett" : "steht schon im Makroplan");
      continue;
    }
    // Und geht der Satz in einem gueltigen Eintrag auf, steht er schon da.
    const worte = unterscheidendeWoerter(satz);
    const schonDa = [...k.eintraege.filter((e) => !ersetztAm(e.content)).map((e) => e.content), ...aus.neu.map((n) => n.text)];
    if (schonDa.some((t) => gehtVollstaendigAufIn(worte, unterscheidendeWoerter(t)))) {
      weg("steht schon da");
      continue;
    }
    // Derselbe Fahrplan in zwei Fassungen: beide befristet, dasselbe Thema, und die zweite
    // nennt keinen Tag, den die erste nicht schon hat.
    const tage = new Set(findeDaten(satz, fund.m.createdAt));
    if (bis && tage.size > 0 && aus.neu.some((n) => giltBis(n.text) != null && gemeinsameThemen(satz, n.text) >= 1 && [...tage].every((t) => findeDaten(n.text, n.gesagtAm).includes(t)))) {
      weg("derselbe Zeitplan steht schon in diesem Lauf");
      continue;
    }

    // Umgekehrt genauso: nennt der neue Fahrplan alle Tage eines frueheren, traegt er ihn.
    if (bis && tage.size > 0) {
      aus.neu = aus.neu.filter((n) => {
        const frueher = findeDaten(n.text, n.gesagtAm);
        const drin = giltBis(n.text) != null && gemeinsameThemen(satz, n.text) >= 1 && n.gesagtAm <= fund.m.createdAt && frueher.every((t) => tage.has(t));
        if (drin) aus.verworfen.push({ satz: n.text.slice(0, 160), grund: "ein späterer Zeitplan in diesem Lauf enthält ihn" });
        return !drin;
      });
    }

    // Der Wortlaut geht mit: der Coach soll sehen, was er gesagt hat, nicht nur unsere Lesart.
    const wortlaut = zitat.replace(/\s+/g, " ");
    const text =
      satz.replace(/[.\s]+$/, "") +
      "." +
      (bis && giltBis(satz) == null ? ` Gilt bis ${deTag(bis)}.` : "") +
      (wortlaut.length <= 160 && flach(wortlaut).split(" ").length >= 3 && !satz.includes(wortlaut) && flach(wortlaut) !== f ? ` Wörtlich: «${wortlaut}»` : "");
    aus.neu.push({ text, gesagtAm: fund.m.createdAt, ueberholt: ersetzbar(liste(o.ueberholt), satz, fund.m.createdAt, bis != null) });
  }

  for (const x of liste(r.nur_ueberholt)) {
    const o = objekt(x);
    const fund = finde(wort(o.zitat));
    if (!fund) continue;
    // Ein "ok" widerspricht nichts: das Zitat selbst muss vom Thema des alten Eintrags handeln.
    aus.ueberholt.push(...ersetzbar([o], fund.zitat, fund.m.createdAt, false));
  }
  aus.ueberholt = [...new Set(aus.ueberholt)].slice(0, 4);

  const genannt = new Set(liste(r.dokumente).map((x) => Number(/^A(\d+)$/.exec(wort(x))?.[1] ?? 0) - 1));
  for (const fund of neueNachrichten) {
    // Der Makroplan eines MX-Athleten kam am 20.12.2026 als Nachricht; geblieben war eine gekuerzte Notiz davon.
    const lang = fund.m.content.trim();
    const sicher =
      lang.length >= DOKUMENT_SICHER_AB &&
      lang.split("\n").filter((z) => z.trim()).length >= DOKUMENT_SICHER_ZEILEN &&
      new Set((lang.match(PLANWORT) ?? []).map((w) => w.toLowerCase())).size >= 3 &&
      (lang.match(PROTOKOLL) ?? []).length < 6;
    if (!sicher && !(genannt.has(fund.index) && lang.length >= DOKUMENT_AB)) continue;
    const inhalt = fund.m.content.trim().slice(0, DOKUMENT_MAX);
    const tag = deTag(isoTag(fund.m.createdAt.getTime()));
    if (aus.dokumente.some((d) => d.text.includes(inhalt)) || k.eintraege.some((e) => e.content.includes(inhalt.slice(0, 400)))) continue;
    aus.dokumente.push({ text: `Vorgabe des Athleten aus dem Chat vom ${tag}, im Wortlaut:\n${inhalt}`, tag, gesagtAm: fund.m.createdAt });
  }
  aus.gemeldet = [...new Set(aus.gemeldet)];
  return aus;
}
