/**
 * Die Zahlen der Website kommen aus dem Code der App — beim Bauen gelesen,
 * nie getippt: Probezeit, Preise, Bonus-Tage, die Anzahl Regeln im
 * Referenzdokument, die Liste der Sportarten. Steht in einer Textdatei
 * `{{preis_monat}}`, setzt fuelle() den Wert ein. Ein unbekannter Platzhalter
 * bricht den Build laut ab — eine Seite mit "{{preis_monat}} CHF" darf es
 * nicht geben, und eine mit einer getippten Zahl auch nicht (der Waechter
 * in tests/zusagen.test.mjs verlangt fuer Preise und Probezeit Platzhalter).
 *
 * Gelesen wird per Regex aus dem QUELLTEXT (web/lib/*.ts, web/docs/*.md):
 * die Module der App haengen an Datenbank und Next-Laufzeit und lassen sich
 * hier nicht importieren. Faellt eine Definition weg oder aendert sie die
 * Form, scheitert der Build — statt dass die Website eine alte Zahl nennt.
 *
 * Auf Vercel braucht der Blick nach ../web die Projekt-Einstellung "Include
 * source files outside of the Root Directory" (siehe README).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

// Bewusst ohne Import aus ./app: dieses Modul wird auch von den Tests direkt
// geladen (ohne Bundler), und dort loest ein Import ohne Endung nicht auf.
// Die App-Adresse gibt lib/inhalte.ts als zusaetzlichen Platzhalter mit.

const WEB = path.join(process.cwd(), "..", "web");

function quelle(relativ: string): string {
  return readFileSync(path.join(WEB, relativ), "utf8");
}

function konstante(relativ: string, muster: RegExp): string {
  const m = muster.exec(quelle(relativ));
  if (!m) throw new Error(`${relativ}: ${muster} nicht gefunden — Definition verschoben?`);
  return m[1];
}

function zahl(relativ: string, muster: RegExp): number {
  const n = Number(konstante(relativ, muster));
  if (!Number.isFinite(n)) throw new Error(`${relativ}: ${muster} liefert keine Zahl`);
  return n;
}

/** 39 -> "39", 33.25 -> "33.25" — Schweizer Schreibweise mit Punkt. */
export function chf(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

const ZAHLWORT = ["null", "eine", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"];

function leseZahlen() {
  const probezeit_tage = zahl("lib/probezeit.ts", /export const PROBEZEIT_TAGE\s*=\s*(\d+)/);
  const sync_nachlauf_tage = zahl("lib/probezeit.ts", /export const SYNC_NACHLAUF_TAGE\s*=\s*(\d+)/);
  const preis_monat = zahl("lib/abo.ts", /monat:\s*\{\s*chf:\s*(\d+)/);
  const preis_jahr = zahl("lib/abo.ts", /jahr:\s*\{\s*chf:\s*(\d+)/);
  const zahlungsverzug_tage = zahl("lib/abo.ts", /export const ZAHLUNGSVERZUG_TAGE\s*=\s*(\d+)/);
  const bonus_tage = zahl("lib/empfehlungen.ts", /export const BONUS_TAGE\s*=\s*(\d+)/);
  const haltefrist_tage = zahl("lib/empfehlungen.ts", /export const HALTEFRIST_TAGE\s*=\s*(\d+)/);
  const max_belohnungen_jahr = zahl("lib/empfehlungen.ts", /export const MAX_BELOHNUNGEN_PRO_JAHR\s*=\s*(\d+)/);

  // Die Regeln: Tabellenzeilen des Registers (Abschnitt 0) im Hauptdokument,
  // im Athletinnen-Dokument alle RF-Nummern. Distinct, damit ein Verweis auf
  // eine Regel im Fliesstext nicht doppelt zaehlt.
  const doc = quelle("docs/TRAININGSWISSENSCHAFT.md");
  const regeln = new Set([...doc.matchAll(/^\| (R-\d{2}) \|/gm)].map((m) => m[1])).size;
  const docF = quelle("docs/TRAININGSWISSENSCHAFT-ATHLETINNEN.md");
  const regeln_athletinnen = new Set([...docF.matchAll(/\b(RF-\d{2})\b/g)].map((m) => m[1])).size;
  if (regeln < 50 || regeln_athletinnen < 10) {
    throw new Error(`Regel-Register unerwartet klein: ${regeln} / ${regeln_athletinnen} — Tabellenformat geaendert?`);
  }

  const sportBlock = konstante("lib/framework.ts", /export const SPORTS[^=]*=\s*\[([\s\S]*?)\n\];/);
  const sportarten = [...sportBlock.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
  if (sportarten.length < 9) throw new Error(`nur ${sportarten.length} Sportarten aus framework.ts gelesen`);

  const preis_jahr_je_monat = Math.round((preis_jahr / 12) * 100) / 100;
  return {
    probezeit_tage,
    probezeit_tage_mit_einladung: probezeit_tage + bonus_tage,
    sync_nachlauf_tage,
    preis_monat,
    preis_jahr,
    preis_jahr_je_monat,
    jahr_ersparnis: preis_monat * 12 - preis_jahr,
    zahlungsverzug_tage,
    bonus_tage,
    haltefrist_tage,
    belohnung_chf: preis_monat,
    max_belohnungen_jahr,
    regeln,
    regeln_athletinnen,
    sportarten,
    sportarten_anzahl: sportarten.length,
  };
}

export const ZAHLEN = leseZahlen();

/** Was in Textdateien als {{name}} stehen darf. */
export const PLATZHALTER: Record<string, string> = {
  probezeit_tage: String(ZAHLEN.probezeit_tage),
  probezeit_tage_mit_einladung: String(ZAHLEN.probezeit_tage_mit_einladung),
  sync_nachlauf_tage: String(ZAHLEN.sync_nachlauf_tage),
  preis_monat: chf(ZAHLEN.preis_monat),
  preis_jahr: chf(ZAHLEN.preis_jahr),
  preis_jahr_je_monat: chf(ZAHLEN.preis_jahr_je_monat),
  jahr_ersparnis: chf(ZAHLEN.jahr_ersparnis),
  zahlungsverzug_tage: String(ZAHLEN.zahlungsverzug_tage),
  bonus_tage: String(ZAHLEN.bonus_tage),
  haltefrist_tage: String(ZAHLEN.haltefrist_tage),
  belohnung_chf: chf(ZAHLEN.belohnung_chf),
  max_belohnungen_jahr: String(ZAHLEN.max_belohnungen_jahr),
  regeln: String(ZAHLEN.regeln),
  regeln_athletinnen: String(ZAHLEN.regeln_athletinnen),
  sportarten: ZAHLEN.sportarten.join(", "),
  sportarten_anzahl: String(ZAHLEN.sportarten_anzahl),
  // Als Wort, gross geschrieben — steht in Titeln am Satzanfang.
  sportarten_anzahl_wort: (ZAHLWORT[ZAHLEN.sportarten_anzahl] ?? String(ZAHLEN.sportarten_anzahl)).replace(/^./, (c) => c.toUpperCase()),
};

/**
 * Setzt {{name}} ein; ein unbekannter Name bricht den Build. `extra` sind
 * Platzhalter, die nicht aus dem Code der App kommen — heute nur app_url.
 */
export function fuelle(text: string, extra: Record<string, string> = {}): string {
  const alle = { ...PLATZHALTER, ...extra };
  return text.replace(/\{\{([a-z0-9_]+)\}\}/g, (_, name: string) => {
    const wert = alle[name];
    if (wert === undefined) throw new Error(`Unbekannter Platzhalter {{${name}}} — bekannt sind: ${Object.keys(alle).join(", ")}`);
    return wert;
  });
}
