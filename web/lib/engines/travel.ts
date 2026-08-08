// Erkennt aus Kalender-Terminen, wann der Athlet unterwegs oder abwesend ist —
// reine Rechnung, KEIN Modellaufruf.
//
// WOZU: Der Nutzer will, dass der Coach "geschaeftsreisen oder ferien erkennt
// und dran erinnert, die laufschuhe mitzunehmen". Das Wertvollere daran ist
// aber nicht die Erinnerung, sondern der KONTEXT: wer am Dienstag ganztaegig
// auf einer Messe steht, soll dort keinen Longrun im Plan haben.
//
// DIE ENTSCHEIDENDE ANFORDERUNG IST NICHT "ERKENNEN", SONDERN "NICHT DANEBEN
// LIEGEN". Eine Erinnerung, die zweimal falsch kommt, wird abgeschaltet — dann
// war der ganze Aufwand umsonst. Ein Termin "Ferienwohnung anschauen" ist
// keine Ferienreise, "Flughafen: Mama abholen" ist keine Reise. Deshalb:
//   - Es gewinnt IMMER das Anbieter-Signal (out of office, ganztaegig,
//     mehrtaegig) vor dem Stichwort im Titel. Ein Titel allein reicht nie.
//   - Eine Ausschlussliste kippt einen Treffer sofort ("planen", "buchen",
//     "anschauen", "abholen", ...).
//   - Es gibt drei Stufen; gehandelt wird nur bei den oberen beiden.
// Dieselbe Haltung wie im ganzen Projekt: lieber schweigen als eine unbelegte
// Behauptung aufstellen.

/** Was aus einem Kalender gebraucht wird — bewusst nicht mehr. */
export type TerminEingabe = {
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  location?: string | null;
  /** Verfuegbarkeit laut Anbieter: "busy" | "free" | "oof" | "tentative". */
  showAs?: string | null;
};

export type AbwesenheitsArt = "reise" | "ferien" | "ganztags";

export type Abwesenheit = {
  art: AbwesenheitsArt;
  /** ISO-Tag, an dem es losgeht (lokal). */
  vonTag: string;
  /** ISO-Tag, an dem es endet — bei eintaegig gleich vonTag. */
  bisTag: string;
  tage: number;
  titel: string;
  ort: string | null;
  /**
   * "sicher"      — Anbieter-Signal, kein Zweifel (out of office, mehrtaegig
   *                 ganztaegig). Danach darf gehandelt werden.
   * "wahrscheinlich" — starkes Signal plus passendes Stichwort.
   * "unsicher"    — nur ein Stichwort. Wird NICHT gemeldet, steht aber im
   *                 Ergebnis, damit die Admin-Ansicht zeigen kann, was
   *                 verworfen wurde.
   */
  sicherheit: "sicher" | "wahrscheinlich" | "unsicher";
  /** Warum es erkannt wurde — fuer /admin und fuer den Prompt. */
  grund: string;
};

// Stichworte, die FUER eine Abwesenheit sprechen. Bewusst deutsch UND englisch:
// in einem Schweizer Geschaeftskalender stehen beide.
const REISE_WORTE = [
  "geschäftsreise", "geschaeftsreise", "dienstreise", "business trip", "businesstrip",
  "konferenz", "conference", "messe", "kongress", "congress", "seminar", "tagung",
  "flug", "flight", "abflug", "hotel", "workshop auswärts", "offsite", "off-site",
  "retreat", "kundenbesuch", "site visit",
];
// "frei" stand hier und musste raus: es steckt in Freitag, Freibad, Freigabe,
// Freizeit. Ein Stichwort, das jeden zweiten Kalendereintrag trifft, ist
// schlimmer als keins. Die Absicht dahinter decken "abwesend", "out of office",
// "ooo" und "pto" praeziser ab.
const FERIEN_WORTE = [
  "ferien", "urlaub", "vacation", "holiday", "abwesend", "out of office",
  "ooo", "pto", "auszeit", "sabbatical",
];

// Kippt jeden Treffer. Das sind die realen Fehlalarme: der Termin HANDELT von
// einer Reise, ist aber selbst keine.
//
// "frei" steht bewusst in FERIEN_WORTE und ist hier gegengesichert — sonst
// wuerde jedes "Freitag", "Freibad" oder "Freigabe" anschlagen. Die Pruefung
// laeuft deshalb auf Wortgrenzen, nicht auf Teilstrings.
const AUSSCHLUSS_WORTE = [
  "planen", "planung", "buchen", "buchung", "anschauen", "besichtigung", "besichtigen",
  "vorbereitung", "vorbereiten", "abholen", "bringen", "abgeben", "besprechung",
  "meeting", "call", "termin vereinbaren", "angebot", "offerte", "rechnung",
  "nachbereitung", "debriefing", "review", "retro", "planning", "prep",
  // Der Klassiker: die Reise ist Thema, nicht Zustand.
  "über", "ueber", "wegen", "bezüglich", "bzgl",
];

const normalisiere = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Deutsche Zusammensetzungen erkennen, ohne Zufallstreffer zu produzieren.
 *
 * Der erste Entwurf verlangte auf BEIDEN Seiten eine Wortgrenze. Das ist im
 * Englischen richtig und im Deutschen falsch: Kalendereintraege heissen
 * "Urlaubstag", "Sommerferien", "Konferenztag", "Messebesuch". Damit wurde
 * praktisch nichts erkannt.
 *
 * Pauschal auf Teilstring umzustellen waere der andere Fehler: "messe" steckt
 * in "gemessen", "ooo" in mancher Abkuerzung. Deshalb entscheidet die LAENGE:
 *
 *   ab 6 Zeichen  -> Teilstring erlaubt. "ferien" findet "Sommerferien" und
 *                    "Betriebsferien"; dass diese sechs Buchstaben zufaellig
 *                    in einem harmlosen Wort stehen, ist unrealistisch.
 *   darunter      -> Grenze vorne noetig. "messe" findet "Messebesuch", aber
 *                    nicht "gemessen"; "flug" findet "Flughafen", aber nicht
 *                    "Zufluganfrage". Was dabei verloren geht (Frühjahrsmesse),
 *                    steht bei Bedarf als eigener Eintrag in der Liste — so
 *                    wie "abflug" schon.
 *
 * Beides ist vertretbar, weil ein Stichwort ALLEIN nie eine Meldung ausloest:
 * es braucht immer ein Anbieter-Signal (ganztaegig, mehrtaegig, abwesend).
 */
const LANG_GENUG_FUER_TEILSTRING = 6;

function enthaeltWort(text: string, wort: string): boolean {
  if (wort.includes(" ")) return text.includes(wort);
  if (wort.length >= LANG_GENUG_FUER_TEILSTRING) return text.includes(wort);
  return new RegExp(`(^|[^a-zäöüß])${wort}`, "i").test(text);
}

/** Lokaler ISO-Tag. Termine kommen als absolute Zeitpunkte, gemeldet wird der Tag. */
function tagIn(d: Date, zeitzone: string): string {
  const teile = new Intl.DateTimeFormat("en-CA", {
    timeZone: zeitzone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const hol = (t: string) => teile.find((p) => p.type === t)?.value ?? "";
  return `${hol("year")}-${hol("month")}-${hol("day")}`;
}

function tageDazwischen(vonTag: string, bisTag: string): number {
  const ms = Date.parse(`${bisTag}T00:00:00Z`) - Date.parse(`${vonTag}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

/**
 * Ganztagestermine enden beim Anbieter EXKLUSIV: ein eintaegiger Termin am
 * 10.08. hat Ende 11.08. 00:00. Ohne diese Korrektur waere jeder eintaegige
 * Ganztagestermin scheinbar zweitaegig — und damit faelschlich ein "starkes
 * Signal". Google und Microsoft verhalten sich hier gleich.
 */
function letzterTag(t: TerminEingabe, zeitzone: string): string {
  if (!t.allDay) return tagIn(t.endAt, zeitzone);
  const korrigiert = new Date(t.endAt.getTime() - 1000);
  const von = tagIn(t.startAt, zeitzone);
  const bis = tagIn(korrigiert, zeitzone);
  return bis < von ? von : bis;
}

export type TravelOptions = {
  zeitzone?: string;
  /** Ab wie vielen Tagen ein ganztaegiger Termin als Abwesenheit gilt. */
  minTageGanztags?: number;
};

/**
 * Findet Abwesenheiten. Reine Funktion — keine Datenbank, kein Modell.
 *
 * Die Reihenfolge der Pruefungen ist Absicht: erst das harte Anbieter-Signal,
 * dann das Stichwort. Ein Stichwort kann eine Erkennung VERSTAERKEN oder
 * EINORDNEN (Ferien statt Reise), aber allein nie ausloesen.
 */
export function erkenneAbwesenheiten(termine: TerminEingabe[], opts: TravelOptions = {}): Abwesenheit[] {
  const zeitzone = opts.zeitzone || "Europe/Zurich";
  const minTage = opts.minTageGanztags ?? 2;
  const gefunden: Abwesenheit[] = [];

  for (const t of termine) {
    const titel = (t.title ?? "").trim();
    // Ein Termin OHNE Titel ist der Normalfall, nicht die Ausnahme: die
    // Titel-Freigabe ist pro Kalender ein eigener, standardmaessig
    // ausgeschalteter Schalter. Wuerde hier uebersprungen, koennte die
    // Erkennung bei den allermeisten Athleten grundsaetzlich nichts finden.
    // Ein mehrtaegig ganztaegiger Block ist auch ohne Titel eine Aussage —
    // die Stichwort-Pruefungen unten laufen dann einfach ins Leere.
    const n = titel ? normalisiere(titel) : "";

    // 1. Ausschluss zuerst — er kippt alles Weitere.
    const ausschluss = n ? AUSSCHLUSS_WORTE.find((w) => enthaeltWort(n, w)) : undefined;
    if (ausschluss) continue;

    const vonTag = tagIn(t.startAt, zeitzone);
    const bisTag = letzterTag(t, zeitzone);
    const tage = tageDazwischen(vonTag, bisTag);

    const istOof = (t.showAs ?? "").toLowerCase() === "oof";
    const mehrtaegigGanztags = t.allDay && tage >= minTage;
    const reiseWort = REISE_WORTE.find((w) => enthaeltWort(n, w));
    const ferienWort = FERIEN_WORTE.find((w) => enthaeltWort(n, w));
    const hatWort = Boolean(reiseWort || ferienWort);

    // 2. Einordnen. Der Ort ist ein zusaetzliches Indiz fuer "Reise", aber
    //    allein keins — ein Meeting hat auch einen Ort.
    const art: AbwesenheitsArt = ferienWort ? "ferien" : reiseWort ? "reise" : mehrtaegigGanztags || istOof ? "ganztags" : "ganztags";

    // 3. Stufe bestimmen.
    let sicherheit: Abwesenheit["sicherheit"];
    let grund: string;
    if (istOof) {
      // Der Athlet hat es selbst so markiert. Verlaesslicher als jedes Wort.
      sicherheit = "sicher";
      grund = hatWort ? `als abwesend markiert („${reiseWort ?? ferienWort}“)` : "als abwesend markiert";
    } else if (mehrtaegigGanztags && hatWort) {
      sicherheit = "sicher";
      grund = `${tage} Tage ganztägig, Titel nennt „${reiseWort ?? ferienWort}“`;
    } else if (mehrtaegigGanztags) {
      sicherheit = "wahrscheinlich";
      grund = `${tage} Tage ganztägig`;
    } else if (t.allDay && hatWort) {
      sicherheit = "wahrscheinlich";
      grund = `ganztägig, Titel nennt „${reiseWort ?? ferienWort}“`;
    } else if (hatWort) {
      // NUR ein Stichwort in einem normalen Termin: das ist die
      // "Ferienwohnung anschauen"-Klasse. Wird mitgefuehrt, aber nicht gemeldet.
      sicherheit = "unsicher";
      grund = `nur Stichwort „${reiseWort ?? ferienWort}“ in einem Termin über ${Math.round((t.endAt.getTime() - t.startAt.getTime()) / 60000)} Min`;
    } else {
      continue;
    }

    gefunden.push({
      art,
      vonTag,
      bisTag,
      tage,
      // Ohne freigegebenen Titel steht hier bewusst eine neutrale
      // Beschreibung statt eines leeren Felds — der Coach soll darueber
      // reden koennen, ohne einen Inhalt zu erfinden, den er nicht kennt.
      titel: titel || (tage > 1 ? `${tage} Tage ganztägig belegt` : "ganztägig belegt"),
      ort: t.location?.trim() || null,
      sicherheit,
      grund,
    });
  }

  // Ueberlappendes zusammenlegen: eine Reise steht oft als "Flug hin",
  // "Konferenz", "Flug zurueck" im Kalender. Drei Erinnerungen dafuer waeren
  // genau das Nerven, das die Funktion abschaltet.
  return legeZusammen(gefunden);
}

function legeZusammen(liste: Abwesenheit[]): Abwesenheit[] {
  const sortiert = [...liste].sort((a, b) => a.vonTag.localeCompare(b.vonTag) || a.bisTag.localeCompare(b.bisTag));
  const out: Abwesenheit[] = [];
  for (const a of sortiert) {
    const letzte = out[out.length - 1];
    // Nur zusammenlegen, was sich beruehrt ODER hoechstens einen Tag Luecke
    // hat (Hinflug Montag, Konferenz Dienstag bis Donnerstag).
    const beruehrt =
      letzte && a.vonTag <= naechsterTag(letzte.bisTag) && a.sicherheit !== "unsicher" && letzte.sicherheit !== "unsicher";
    if (!beruehrt) {
      out.push({ ...a });
      continue;
    }
    letzte.bisTag = a.bisTag > letzte.bisTag ? a.bisTag : letzte.bisTag;
    letzte.tage = tageDazwischen(letzte.vonTag, letzte.bisTag);
    letzte.ort = letzte.ort ?? a.ort;
    // Die staerkere Einstufung gewinnt, und "ferien"/"reise" schlaegt das
    // nichtssagende "ganztags".
    if (a.sicherheit === "sicher") letzte.sicherheit = "sicher";
    if (letzte.art === "ganztags" && a.art !== "ganztags") letzte.art = a.art;
    if (!letzte.titel.includes(a.titel) && letzte.titel.length + a.titel.length < 80) {
      letzte.titel = `${letzte.titel} / ${a.titel}`;
    }
  }
  return out;
}

function naechsterTag(tag: string): string {
  const d = new Date(`${tag}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Nur das, worauf gehandelt werden darf. */
export const belastbar = (liste: Abwesenheit[]): Abwesenheit[] =>
  liste.filter((a) => a.sicherheit !== "unsicher");
