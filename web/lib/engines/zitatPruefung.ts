// «Du hast gesagt» nur, wenn er es gesagt hat (R-146, 23.12.2026).
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// Ein Athlet beschrieb seine Huefte in Worten. Der Coach trug einen Schmerzwert ein, den er selbst
// geschaetzt hatte, und zitierte ihn Tage spaeter: "du hast 3/10 gemeldet". Der geschaetzte Wert
// kommt seither nicht mehr in die Datenbank (lib/wertBelegWerkzeuge.ts). Diese Datei prueft die
// andere Haelfte: die ANTWORT, die dem Athleten eine Zahl in den Mund legt.
//
// ── WAS GEPRUEFT WIRD ──────────────────────────────────────────────────────
// Ein Satz, der dem Athleten etwas zuschreibt ("du hast … gesagt", "laut dir", "deine Angabe"), mit
// einer Zahl auf einer Empfindens-Skala (RPE, Schmerz, Stress, die Morgen-Fragen). Belegt ist sie,
// wenn er sie im Verlauf genannt hat (dieselben Regeln wie beim Schreiben, lib/wertBeleg.ts) oder
// wenn ein gespeicherter Wert von ihm stammt: Knopf, Uhr, Morgenkarte.
//
// Im Zweifel nicht melden: ohne Skalenzahl im selben Satz, in einer Frage nach der Zahl und in
// einer Bedingung ("wenn du 7/10 angibst") wird nichts behauptet.
//
// Rein, ohne Datenbank. Der Stand kommt aus lib/aussagenPruefung.ts, die Tests aus zitatPruefung.test.mjs.

import { istBelegt, lies, type BelegFeld, type BelegNachricht } from "../wertBeleg";
import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";

const EMPFINDEN = ["rpe", "schmerz", "stress", "muedigkeit", "muskelkater", "motivation"] as const satisfies readonly BelegFeld[];
type Empfinden = (typeof EMPFINDEN)[number];
const istEmpfinden = (f: BelegFeld): f is Empfinden => (EMPFINDEN as readonly BelegFeld[]).includes(f);

/** Eine Zahl, die der Satz dem Athleten zuschreibt. Ohne Feld laesst sich nicht sagen, wozu sie gehoert. */
export type Zitat = { satz: string; wert: number; felder: Empfinden[] };

export type ZitatStand = {
  /** Der Verlauf der letzten Wochen, aelteste zuerst, ohne die Nachricht dieses Zugs. */
  verlauf: readonly BelegNachricht[];
  /** Gespeicherte Werte, deren Urheber der Athlet ist. */
  werte: readonly { feld: BelegFeld; wert: number }[];
};

const PARTIZIP = "gesagt|genannt|angegeben|gemeldet|geschrieben|berichtet|erwaehnt|beschrieben|bewertet|eingestuft|eingetragen|eingegeben|notiert|getippt|gewaehlt|vergeben|gegeben|geschaetzt|mitgeteilt|geloggt|empfunden";
const VERGANGEN = "sagtest|nanntest|meldetest|schriebst|berichtetest|erwaehntest|bewertetest|stuftest|tipptest|gabst|schaetztest";
const ZUSCHREIBUNG = new RegExp(
  [
    // "du hast gestern 3/10 gemeldet", "hast du mir 7 von 10 genannt"
    String.raw`(?<![a-z])(?:du\s+(?:hast|hattest)|(?:hast|hattest)\s+du)(?![a-z])[^.!?]*(?<![a-z])(?:${PARTIZIP})(?![a-z])`,
    // "die 3/10, die du gemeldet hast"
    String.raw`(?<![a-z])du\s+(?:[^.!?]*\s)?(?:${PARTIZIP})\s+(?:hast|hattest)(?![a-z])`,
    String.raw`(?<![a-z])(?:du\s+(?:${VERGANGEN})|(?:${VERGANGEN})\s+du)(?![a-z])`,
    String.raw`(?<![a-z])(?:laut|nach|gemaess)\s+(?:dir|(?:deine[nmr]?|deinen)\s+(?:eigenen\s+)?(?:angaben?|meldung|worten|einschaetzung|bewertung))(?![a-z])`,
    String.raw`(?<![a-z])deine[nmrs]?\s+(?:eigene[nmrs]?\s+)?(?:gestrige[nmrs]?\s+|heutige[nmrs]?\s+|letzte[nmrs]?\s+)?(?:angaben?|meldung|einschaetzung|bewertung|note|rueckmeldung)(?![a-z])`,
    String.raw`(?<![a-z])von\s+dir\s+(?:\w+\s+){0,2}(?:${PARTIZIP})\w*`,
    String.raw`(?<![a-z])(?:hast|hattest)\s+(?:es|sie|ihn|das|den lauf|die einheit|das training)\s+(?:\w+\s+){0,3}mit\s+(?:einer?\s+)?\d`,
    // "dein RPE 5 passt", "deine 9 von 10", "dein Stress-Wert war bei 4/10" — aber keine Grenze ("unter 3/10")
    String.raw`(?<![a-z])deine?[nmrs]?\s+(?:rpe|schmerz|stress|muedigkeit|muskelkater|motivation|anstrengung|empfinden)(?:[ -]?werte?s?)?\s+(?:(?:war|lag|liegt|ist|von|bei|mit)\s+)*\d`,
    String.raw`(?<![a-z])deine?[nmrs]?\s+\d{1,2}(?:[.,]\d)?\s*(?:/|von)\s*10(?!\d)`,
    // "dass du dabei RPE 5 meldest"
    String.raw`(?<!(?:wenn|falls|sobald|ob|bis|sobald|sollte|solltest)\s)(?<![a-z])du\s+(?:[^.!?,]{0,40}\s)?(?:meldest|angibst|bewertest|einstufst|notierst)(?![a-z])`,
  ].join("|"),
);
/** "wenn du 7/10 angibst", "falls du …": eine Bedingung schreibt nichts zu. */
const BEDINGUNG = /^\W*(?:wenn|falls|sobald|solltest|sag|gib|nenn|schreib|tipp)(?![a-z])/;

/** Ausserhalb der Skala genannt: "RPE 7", "Schmerz bei Belastung 3", "mit einer 8 bewertet". */
const NAH_AM_WORT =
  /(?<![a-z])(?:rpe|anstrengung|schmerz\w*(?: bei belastung)?|stress|muedigkeit|muskelkater|motivation)\s*(?:von|war|bei|auf|mit|:|=|lag bei|liegt bei|ist)?\s*(\d{1,2})(?![\d]|[.,:]\d|\s*(?:\/|von|km|min|h|std|stunden|tage?|wochen?|mal|x|%|bpm|uhr)(?![a-z]))|(?<![a-z])mit\s+(?:einer\s+|einem\s+|ner\s+)?(\d{1,2})\s+(?:bewertet|eingestuft|angegeben|eingetragen|notiert)/g;

function zahlenImSatz(satz: string): { wert: number; felder: Empfinden[] }[] {
  const out: { wert: number; felder: Empfinden[] }[] = [];
  const gelesen = lies(satz);
  for (const s of gelesen.saetze) {
    s.zahlen.forEach((z, i) => {
      if (!z.skala) return;
      const felder = [...s.zu[i].felder, ...(s.zu[i].fortsetzung ?? [])].filter(istEmpfinden);
      // "7-8/10": belegt ist die Spanne, wenn eine ihrer Grenzen es ist.
      out.push({ wert: z.min, felder });
      if (z.max !== z.min) out.push({ wert: z.max, felder });
    });
  }
  if (out.length > 0) return out;
  for (const m of normalisiere(satz).matchAll(NAH_AM_WORT)) {
    const wert = Number(m[1] ?? m[2]);
    if (wert > 10) continue;
    const wort = m[0];
    const felder: Empfinden[] = /schmerz/.test(wort)
      ? ["schmerz"]
      : /stress/.test(wort)
        ? ["stress"]
        : /muedigkeit/.test(wort)
          ? ["muedigkeit"]
          : /muskelkater/.test(wort)
            ? ["muskelkater"]
            : /motivation/.test(wort)
              ? ["motivation"]
              : ["rpe"];
    out.push({ wert, felder });
  }
  return out;
}

/** Welche Zahlen schreibt der Text dem Athleten zu? Ohne Treffer braucht es keinen Stand. */
export function zugeschriebeneZahlen(text: string): Zitat[] {
  if (!/\d/.test(text)) return [];
  return saetzeMitStelle(text).flatMap(({ satz }) => {
    const n = normalisiere(satz.replace(/\[\[[\s\S]*?\]\]/g, " "));
    // Eine Frage nach der Zahl behauptet nichts: "Hast du 3/10 gesagt?"
    if (/\?\W*$/.test(n) || BEDINGUNG.test(n) || !ZUSCHREIBUNG.test(n)) return [];
    return zahlenImSatz(satz).map((z) => ({ satz: satz.trim(), ...z }));
  });
}

/** Eine Nachricht, die nur aus einer Zahl besteht ("5", "5/10"): er hat sie genannt, wozu auch immer. */
const NUR_ZAHL = /^\W*(\d{1,2}(?:[.,]\d)?)(?:\s*(?:\/|von)\s*10)?\W*$/;

/** Was davon ist nicht belegt? Bei einer Spanne genuegt eine belegte Grenze, bei mehreren Feldern eines. */
export function unbelegteZitate(zitate: readonly Zitat[], athletenText: string, stand: ZitatStand): Zitat[] {
  const beleg = { aktuell: athletenText, verlauf: stand.verlauf };
  const blosse = new Set(stand.verlauf.flatMap((m) => (m.role === "user" ? [NUR_ZAHL.exec(m.content.trim())?.[1].replace(",", ".")] : [])).filter(Boolean).map(Number));
  const ist = (z: Zitat): boolean =>
    blosse.has(z.wert) ||
    (z.felder.length > 0 ? z.felder : EMPFINDEN).some(
      (f) => istBelegt(f, z.wert, beleg) || stand.werte.some((w) => w.feld === f && Math.abs(w.wert - z.wert) <= 0.5),
    );
  const saetze = new Map<string, Zitat[]>();
  for (const z of zitate) saetze.set(z.satz, [...(saetze.get(z.satz) ?? []), z]);
  return [...saetze.values()].flatMap((imSatz) => {
    const offen = imSatz.filter((z) => !ist(z));
    const spanne = offen.length > 0 && offen.length < imSatz.length && imSatz.every((z) => z.felder.join() === imSatz[0].felder.join()) && imSatz.length === 2;
    return spanne ? [] : offen;
  });
}

/** Bleibt nach dem Streichen nichts uebrig, ist das die ehrliche Antwort. */
export const KEINE_ZAHL_VON_IHM = "Eine Zahl dazu habe ich von dir nicht. Nenn sie mir bitte kurz.";

/**
 * Prueft einen Text. `ladeStand` wird nur gerufen, wenn der Text dem Athleten ueberhaupt eine Zahl
 * zuschreibt. Ist der Stand nicht lesbar, wird nichts behauptet.
 */
export async function pruefeZitate(text: string, athletenText: string, ladeStand: () => Promise<ZitatStand>): Promise<Falschaussage[] | null> {
  const zitate = zugeschriebeneZahlen(text);
  if (zitate.length === 0) return null;
  const stand = await ladeStand().catch(() => null);
  const saetze = new Set((stand ? unbelegteZitate(zitate, athletenText, stand) : []).map((x) => x.satz));
  if (saetze.size === 0) return null;
  return [...saetze].map((satz) => ({
    art: "zitat",
    satz,
    hinweis:
      `Du schreibst dem Athleten eine Zahl zu, die nicht von ihm stammt: «${kurzZitat(satz)}». Diese Zahl hat er nie genannt, der Eintrag kann geschaetzt sein. ` +
      "Nenn sie nicht als seine Angabe. Brauchst du den Wert, frag ihn danach.",
    ersatz: KEINE_ZAHL_VON_IHM,
  }));
}
