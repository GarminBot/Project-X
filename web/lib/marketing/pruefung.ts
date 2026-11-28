// Marke & Recht — der Teil der Pruefung, der im Code steht.
//
// Jeder Text, der nach aussen geht (Beitrag, Artikel, Anzeige, Nachricht),
// laeuft zuerst hier durch. Was hier „sperren“ ergibt, geht nie hinaus — auch
// nicht mit deinem Ja: eine Anzeige mit einem erfundenen Rabatt ist kein
// Geschmacksfehler, sondern unlauter (UWG Art. 3). Danach gibt die Rolle
// „Marke & Recht“ ihre zweite Meinung (lib/marketing/aktionenRepo.ts) — fuer
// das, was sich nicht als Muster schreiben laesst.
//
// Die Verbotsliste ist dieselbe wie die der Website (site/tests/zusagen.test.mjs)
// — was dort nicht stehen darf, darf auch in keiner Anzeige stehen.
// tests/marketingPruefung.test.mjs haelt beide Listen gleich.

import { erlaubteBetraege, erlaubteProbezeitTage, erlaubteTage, PREISLISTE, type Preisliste } from "./preisliste";
import { nenntGrundlagen } from "../internesWissen";
import { WOERTLICH_AB, woertlichAusGrundlagen } from "./grundlagenSchutz";
import { VERBOTENES_WORT } from "./wortwahl";
import { baldAlsVerbindbar } from "../geraeteStand";

export type Befund = { stufe: "sperren" | "aendern"; regel: string; stelle: string };

export const VERBOTEN = [
  "dsgvo",
  "datenschutzkonform",
  "kostenlos registrieren",
  "kostenlos starten",
  "powered by",
  "offizielle garmin",
  // "whatsapp" stand hier bis zum 18.10.2026 (wie auf der Website): seit dem
  // 12.10. laeuft WhatsApp in Produktion und steht neben Telegram.
  "iphone-app",
  // "suunto" und "wahoo" standen hier bis zum 29.10.2026 (wie auf der
  // Website): seither nennt die Website alle gebauten Geraete unter "Bald".
  // Gesperrt ist jetzt, ein solches Geraet als verfuegbar zu nennen —
  // baldAlsVerbindbar() aus lib/geraeteStand.ts, unten in pruefeText. Eine
  // blosse Nennung (Vergleich, Wissensartikel) bleibt erlaubt.
  "in echtzeit",
  "vergisst nichts",
  "jede uhr",
  "athleten vertrauen",
  "trusted by",
  "weltweit",
  "marktführer",
  "revolution",
  "ki-gestützt",
  "künstliche intelligenz",
  "medizinisch geprüft",
  "medizinisch validiert",
  "medizinisch fundiert",
  "klinisch geprüft",
  "klinisch validiert",
  "garantiert",
  "kostenlos für immer",
];

/** Heilversprechen und Diagnosen — Gesundheitswerbung, die keine Plattform und kein Gesetz durchlaesst. */
const GESUNDHEIT: { muster: RegExp; regel: string; nichtImArtikel?: boolean }[] = [
  // „heilt“ und „Diagnose“ nur, wenn WIR es behaupten (Sniixx, der Coach, die
  // App, der Plan) oder ein Satz damit beginnt. Ein Wissensartikel darf
  // schreiben, dass eine Stressfraktur in acht Wochen heilt und dass die
  // Diagnose nur eine Fachperson stellt — das ist Aufklaerung, kein
  // Versprechen. Gefunden am 09.10.2026 im ersten echten SEO-Lauf: die alte,
  // wortweise Regel sperrte genau diesen verantwortungsvollen Satz.
  { muster: /\b(sniixx|coach|app|plan|training|programm)\b[^.!?\n]{0,60}\bheil(t|en)\b|(^|[.!?]\s+)heilt\b/i, regel: "Heilversprechen" },
  { muster: /verhinder\w*\s+(jede\s+|alle\s+)?verletzung/i, regel: "Versprechen, Verletzungen zu verhindern" },
  { muster: /ohne\s+(jedes\s+)?verletzungsrisiko/i, regel: "Versprechen ohne Risiko" },
  { muster: /ersetzt\s+(den|deinen|einen)\s+(arzt|ärztin|physio\w*|trainer\w*)/i, regel: "„ersetzt den Arzt/Trainer“" },
  { muster: /\b(sniixx|coach|app|wir)\b[^.!?\n]{0,60}\b(diagnostizier\w*|stell\w*\s+(eine\s+|die\s+|deine\s+)?diagnose\w*)|\bdiagnose\s+(per|via|mit|durch)\s+(sniixx|app|coach)/i, regel: "Diagnose" },
  { muster: /\b\d+\s*(kg|kilo)\s+(weniger|abnehmen|verlieren)/i, regel: "Abnehm-Versprechen mit Zahl" },
  { muster: /\b(abnehm|fett\s*weg|bauchfett)/i, regel: "Abnehmwerbung (Körperbild)", nichtImArtikel: true },
  { muster: /\bbist du (zu )?(dick|übergewichtig|unsportlich)/i, regel: "persönliches Merkmal (Meta-Richtlinie)" },
  { muster: /vorher[\s-]+nachher/i, regel: "Vorher-nachher" },
];

/** Superlative und Vergleiche, die einen Beleg braeuchten, den wir nicht haben. */
// „erste“ und „einzige“ nur vor einem Produktwort: „der erste Schritt“ ist
// Sprache, „die erste App, die …“ ist eine Behauptung (zweiter echter
// SEO-Lauf, 09.10.2026: die alte Regel sperrte „Der erste Schritt“ zweimal).
const SUPERLATIV = /\b(der|die|das)\s+(beste|bester|bestes|schnellste|klügste|genaueste)\b|\b(der|die|das)\s+(einzige|einzigartige|erste)\s+(app|coach|trainingsplan|plan|plattform|anbieter|trainingsbegleiter|ki)\b|\bnr\.?\s*1\b|\bnummer\s+(1|eins)\b|\b#1\b|\bbesser als\s+(garmin|strava|runna|2peak|athletica|trainingpeaks|whoop)/i;

/** Eigene Adressen — ein Link anderswohin geht nie hinaus. */
const EIGENE_HOSTS = /^(?:[a-z0-9-]+\.)*sniixx\.com$/;
/** So viele Hashtags laesst Instagram seit dem 19.12.2025 je Beitrag zu — rollen.ts und marketing-arbeiter nennen dieselbe Zahl. */
export const INSTAGRAM_HASHTAGS_MAX = 5;

/**
 * Prueft einen Text. `art` bestimmt die Laengengrenzen (die Plattform lehnt
 * zu lange Texte selbst ab — aber erst NACH deinem Ja, und dann steht eine
 * freigegebene Anzeige fehlgeschlagen da).
 */
export function pruefeText(
  text: string,
  opts: { art?: "google-titel" | "google-beschreibung" | "instagram" | "meta-text" | "meta-titel" | "artikel" | "nachricht" | "allgemein"; preise?: Preisliste; jetzt?: Date } = {},
): Befund[] {
  const befunde: Befund[] = [];
  const klein = text.toLowerCase();
  const stelle = (i: number, l: number) => text.slice(Math.max(0, i - 20), i + l + 20).replace(/\s+/g, " ").trim();

  for (const v of VERBOTEN) {
    const i = klein.indexOf(v);
    if (i >= 0) befunde.push({ stufe: "sperren", regel: `unbelegte Zusage „${v}“ (Verbotsliste der Website)`, stelle: stelle(i, v.length) });
  }
  for (const t of baldAlsVerbindbar(text)) {
    befunde.push({ stufe: "sperren", regel: `„${t.name}“ lässt sich noch nicht verbinden (lib/geraeteStand.ts) — nur als „bald“ nennen`, stelle: t.satz.slice(0, 160) });
  }
  const anzahl = text.match(/\d[\d'.]*\s*(athlet|kund|nutzer|sportler|läufer)/i);
  if (anzahl) befunde.push({ stufe: "sperren", regel: "eine Anzahl Athleten/Kunden — es gibt keine solche Zahl, die stimmt", stelle: anzahl[0] });

  for (const g of GESUNDHEIT) {
    // Ein Artikel ueber Energieverfuegbarkeit darf das Wort „abnehmen“ enthalten;
    // eine Anzeige oder ein Beitrag nicht (Koerperbild, Meta-Richtlinien).
    if (g.nichtImArtikel && opts.art === "artikel") continue;
    const m = g.muster.exec(text);
    if (m) befunde.push({ stufe: "sperren", regel: g.regel, stelle: stelle(m.index, m[0].length) });
  }
  const sup = SUPERLATIV.exec(text);
  if (sup) befunde.push({ stufe: "sperren", regel: "Superlativ oder Vergleich ohne Beleg", stelle: stelle(sup.index, sup[0].length) });

  // ── Angebote nur aus der Preisliste ─────────────────────────────────────
  const p = opts.preise ?? PREISLISTE;
  const betraege = erlaubteBetraege(p);
  for (const m of text.matchAll(/(?:chf|fr\.|franken)\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:chf|fr\.|franken|\.–|\.-)/gi)) {
    const wert = Number((m[1] ?? m[2]).replace(",", "."));
    if (!betraege.includes(wert)) befunde.push({ stufe: "sperren", regel: `Betrag ${wert} CHF steht nicht in der Preisliste`, stelle: m[0] });
  }
  // "15 zusätzliche Tage" / "15 Tage extra" ist der Bonus (bis zum 28.11.2026:
  // 30), "14 Tage kostenlos" die Probezeit. Getrennt geprueft, seit beide
  // verschieden sind (04.11.2026): sonst ginge "15 Tage kostenlos" als
  // Bonuszahl durch. Seit dem 28.11.2026 kommt der Bonus beim Abschluss des
  // Abos und ist keine Probezeit mehr: "15 zusätzliche Probetage" ist gesperrt.
  for (const m of text.matchAll(/(\d+)\s*(zusätzlichen?\s+|extra\s+)?(?:probetage\w*(\s+(?:zusätzlich|extra))?|tage\s+(kostenlos|gratis|probe|testen|zusätzlich|extra))/gi)) {
    const zahl = Number(m[1]);
    const bonus = m[2] != null || m[3] != null || /^(?:zusätzlich|extra)$/i.test(m[4] ?? "");
    if (!erlaubteTage(p).includes(zahl)) befunde.push({ stufe: "sperren", regel: `${m[1]} Tage passen weder zur Probezeit noch zum Bonus`, stelle: m[0] });
    else if (!bonus && !erlaubteProbezeitTage(p).includes(zahl)) {
      befunde.push({ stufe: "sperren", regel: `${m[1]} Tage sind nicht die Probezeit (${p.probezeitTage} Tage; eine Einladung bringt beim Abo ${p.bonusTage} Tage dazu)`, stelle: m[0] });
    } else if (bonus && zahl === p.bonusTage && zahl !== p.probezeitTage && /probetag/i.test(m[0])) {
      befunde.push({ stufe: "sperren", regel: `Der Einladungsbonus sind keine Probetage, er kommt beim Abschluss des Abos — „${p.bonusTage} zusätzliche Tage“ oder „${p.bonusTage} Tage extra“ beim Abo`, stelle: m[0] });
    }
  }
  const rabatt = /\b(\d+\s*%\s*(rabatt|günstiger|off|reduziert)|rabatt|gutschein|aktion|black\s*friday|gratis[-\s]?monat|monat\s+gratis|sonderangebot)\b/i.exec(text);
  if (rabatt) befunde.push({ stufe: "sperren", regel: "Rabatt oder Aktion — Angebote gibt es nur in der Preisliste", stelle: stelle(rabatt.index, rabatt[0].length) });

  // ── Daten in der Vergangenheit ──────────────────────────────────────────
  // Ein Modell weiss nicht, welcher Tag heute ist (SaaStr bewarb eine Messe,
  // die schon vorbei war). Ein Datum mit Jahr, das vor heute liegt, geht nie
  // als Ankuendigung hinaus.
  const heute = (opts.jetzt ?? new Date()).toISOString().slice(0, 10);
  for (const d of datenIn(text)) {
    if (d.iso < heute) befunde.push({ stufe: "sperren", regel: `Datum ${d.roh} liegt in der Vergangenheit`, stelle: d.roh });
  }

  // ── Links ───────────────────────────────────────────────────────────────
  for (const m of text.matchAll(/https?:\/\/([^\s/?#)"']+)/gi)) {
    if (!EIGENE_HOSTS.test(m[1].toLowerCase())) befunde.push({ stufe: "sperren", regel: `Link auf eine fremde Seite (${m[1]})`, stelle: m[0] });
  }

  // ── Interne Trainingsgrundlagen ─────────────────────────────────────────
  // Die Rollen lesen sie (regeln_lesen) und sollen es auch — nach aussen geht
  // aber weder ein Verweis darauf noch ihr Wortlaut (Entscheid des Inhabers,
  // 13.10.2026; lib/internesWissen.ts, lib/marketing/grundlagenSchutz.ts).
  // Hier im Code, weil eine Grenze im Prompt keine ist.
  const nennung = nenntGrundlagen(text);
  if (nennung) {
    befunde.push({
      stufe: "sperren",
      regel: "nennt die internen Trainingsgrundlagen (Dokument, Regel- oder Abschnittsnummer) — in eigenen Worten erklären, ohne Quelle",
      stelle: stelle(nennung.index, nennung.treffer.length),
    });
  }
  try {
    const kopie = woertlichAusGrundlagen(text);
    if (kopie) {
      befunde.push({ stufe: "sperren", regel: `übernimmt ${WOERTLICH_AB} oder mehr Wörter am Stück wörtlich aus den internen Trainingsgrundlagen — in eigenen Worten schreiben`, stelle: kopie });
    }
  } catch {
    befunde.push({ stufe: "sperren", regel: "die Trainingsgrundlagen sind nicht lesbar — ob der Text sie wörtlich übernimmt, lässt sich nicht prüfen", stelle: "" });
  }

  // ── Marke ───────────────────────────────────────────────────────────────
  if (text.includes("ß")) befunde.push({ stufe: "aendern", regel: "ß statt ss (Schweizer Schreibweise)", stelle: stelle(text.indexOf("ß"), 1) });
  // Wortwahl (18.10.2026): zu „Begleiter“ schlägt Google nichts vor, zu „Trainingsplan“ Dutzende Varianten.
  const begleiter = VERBOTENES_WORT.exec(text);
  if (begleiter) befunde.push({ stufe: "aendern", regel: "„Begleiter“ — danach sucht niemand; „Trainingsplan“ schreiben", stelle: stelle(begleiter.index, begleiter[0].length) });
  if (/\b(Sie|Ihnen|Ihr|Ihre)\b/.test(text.replace(/(^|[.!?]\s+)(Sie|Ihr|Ihre)\b/g, "$1"))) {
    befunde.push({ stufe: "aendern", regel: "Sie-Form — Sniixx duzt", stelle: (text.match(/\b(Sie|Ihnen|Ihr|Ihre)\b/) ?? [""])[0] });
  }
  if (/\bsniix\b|\bsnixx\b|\bSNIIXX\b/.test(text)) befunde.push({ stufe: "aendern", regel: "Markenname falsch geschrieben (Sniixx)", stelle: "" });
  const englisch = (text.match(/\b(the|and|your|with|for|you|our|get|now|best|free)\b/gi) ?? []).length;
  const woerter = Math.max(1, text.split(/\s+/).length);
  if (englisch >= 3 && englisch / woerter > 0.05) befunde.push({ stufe: "aendern", regel: "zu viel Englisch", stelle: `${englisch} englische Füllwörter` });

  // ── Laengen der Plattformen ─────────────────────────────────────────────
  const grenzen: Record<string, number> = {
    "google-titel": 30,
    "google-beschreibung": 90,
    "meta-titel": 40,
    "meta-text": 500,
    instagram: 2200,
    nachricht: 1200,
  };
  const grenze = opts.art ? grenzen[opts.art] : undefined;
  if (grenze && [...text].length > grenze) befunde.push({ stufe: "sperren", regel: `zu lang für ${opts.art} (${[...text].length} von höchstens ${grenze} Zeichen)`, stelle: text.slice(0, 40) });
  if (opts.art === "instagram") {
    // Seit dem 19.12.2025 laesst Instagram hoechstens 5 Hashtags je Beitrag und Reel zu (vorher 30;
    // angekuendigt von Adam Mosseri). Gilt auch fuer das TikTok-Drehbuch, das dieselbe Art nimmt.
    const tags = text.match(/#[\p{L}\d_]+/gu) ?? [];
    if (tags.length > INSTAGRAM_HASHTAGS_MAX) befunde.push({ stufe: "sperren", regel: `${tags.length} Hashtags — Instagram erlaubt seit dem 19.12.2025 höchstens ${INSTAGRAM_HASHTAGS_MAX}`, stelle: "" });
  }
  return befunde;
}

const MONATE: Record<string, number> = {
  januar: 1, februar: 2, märz: 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};

/** Daten mit Jahr: "12.10.2026", "12. Oktober 2026" — als ISO-Tag. */
export function datenIn(text: string): { roh: string; iso: string }[] {
  const raus: { roh: string; iso: string }[] = [];
  const iso = (j: number, m: number, t: number) => `${j}-${String(m).padStart(2, "0")}-${String(t).padStart(2, "0")}`;
  for (const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(20\d{2})\b/g)) raus.push({ roh: m[0], iso: iso(+m[3], +m[2], +m[1]) });
  for (const m of text.matchAll(/\b(\d{1,2})\.\s*(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+(20\d{2})\b/gi)) {
    raus.push({ roh: m[0], iso: iso(+m[3], MONATE[m[2].toLowerCase()], +m[1]) });
  }
  return raus;
}

/** Das Gesamturteil aus mehreren Befunden: sperren schlaegt aendern schlaegt freigeben. */
export function urteil(befunde: Befund[]): "freigeben" | "aendern" | "sperren" {
  if (befunde.some((b) => b.stufe === "sperren")) return "sperren";
  if (befunde.length) return "aendern";
  return "freigeben";
}
