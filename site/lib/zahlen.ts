/**
 * Die Zahlen der Website kommen aus dem Code der App — beim Bauen gelesen,
 * nie getippt: Probezeit, Preise, Bonus-Tage, wie weit der Plan reicht, die
 * Liste der Sportarten. Steht in einer Textdatei
 * `{{preis_monat}}`, setzt fuelle() den Wert ein. Ein unbekannter Platzhalter
 * bricht den Build laut ab — eine Seite mit "{{preis_monat}} CHF" darf es
 * nicht geben, und eine mit einer getippten Zahl auch nicht (der Waechter
 * in tests/zusagen.test.mjs verlangt fuer Preise und Probezeit Platzhalter).
 *
 * Gelesen wird per Regex aus dem QUELLTEXT (web/lib/*.ts):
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
  // Was der Werber bekommt, in Tagen — als Guthaben der Wert dieser Tage im
  // Monatsabo (lib/empfehlungen.ts belohnungRappen: Monatspreis * Tage / 30).
  const belohnung_tage = zahl("lib/empfehlungen.ts", /export const WERBER_TAGE\s*=\s*(\d+)/);
  const haltefrist_tage = zahl("lib/empfehlungen.ts", /export const HALTEFRIST_TAGE\s*=\s*(\d+)/);
  const max_belohnungen_jahr = zahl("lib/empfehlungen.ts", /export const MAX_BELOHNUNGEN_PRO_JAHR\s*=\s*(\d+)/);

  // Bis zum 13.10.2026 stand hier die Anzahl Regeln aus den Trainings-
  // grundlagen. Die sind seither intern (web/lib/internesWissen.ts) — die
  // Website nennt weder sie noch ihre Zahl, und sie liest sie auch nicht mehr.
  const plan_tage = zahl("lib/plan.ts", /export const PLAN_TAGE\s*=\s*(\d+)/);

  // Seit dem 26.12.2026 im Sportprofil der App, ein Eintrag je Sportart, der Name auf eigener Zeile
  // (SPORTS in web/lib/framework.ts ist daraus gerechnet).
  const sportBlock = konstante("lib/sportProfil.ts", /const EIGENE[^=]*=\s*\{([\s\S]*?)\n\};/);
  const sportarten = [...sportBlock.matchAll(/^    name: "([^"]+)",$/gm)].map((m) => m[1]);
  const sportEintraege = (sportBlock.match(/^  [a-z]+: \{$/gm) ?? []).length;
  if (sportarten.length < 9 || sportarten.length !== sportEintraege) throw new Error(`sportProfil.ts: ${sportEintraege} Sportarten, aber ${sportarten.length} Namen gelesen`);

  // Welche Geraete sich heute verbinden lassen und welche bald kommen —
  // dieselbe Liste wie in der App (web/lib/geraeteStand.ts, seit 29.10.2026).
  // Vorher stand der Stand je Geraet getippt in content/, mit "Beta",
  // "vorbereitet" und "beantragt" (tests/geraete.test.mjs).
  const geraeteBlock = konstante("lib/geraeteStand.ts", /export const GERAETE[^=]*=\s*\[([\s\S]*?)\n\];/);
  const geraete = [...geraeteBlock.matchAll(/name:\s*"([^"]+)",\s*stand:\s*"(verfuegbar|bald)"/g)].map((m) => ({ name: m[1], stand: m[2] }));
  // Jeder Eintrag muss gelesen sein: ein anders geformter fiele sonst still
  // weg, und die Website nennte ein Geraet nicht, das die App anbietet.
  const eintraege = (geraeteBlock.match(/^\s*name:/gm) ?? []).length;
  if (geraete.length !== eintraege) throw new Error(`geraeteStand.ts: ${eintraege} Einträge, aber nur ${geraete.length} gelesen — name und stand müssen in jedem Eintrag zuerst stehen.`);
  const geraete_verfuegbar = geraete.filter((g) => g.stand === "verfuegbar").map((g) => g.name);
  const geraete_bald = geraete.filter((g) => g.stand === "bald").map((g) => g.name);
  if (geraete_verfuegbar.length < 5) throw new Error(`nur ${geraete_verfuegbar.length} verfügbare Geräte aus geraeteStand.ts gelesen — Form der Einträge geändert?`);
  // Die Texte sagen „Bald dazu: {{geraete_bald}}.“ — leer stuende dort „Bald dazu: .“.
  // Ist eines Tages alles verfuegbar, gehoeren zuerst diese Saetze weg.
  if (geraete_bald.length === 0) throw new Error("geraeteStand.ts: nichts mehr unter bald — die Bald-Sätze der Website (geraete.md, faq/geraete.md) zuerst entfernen.");

  // Sniixx in KI-Apps (MCP, web/lib/mcp/zugang.ts): eigenes, kleineres Abo
  // und eine eigene Probezeit ab der ersten Verbindung.
  const mcp_preis_monat = zahl("lib/mcp/zugang.ts", /monat:\s*\{\s*chf:\s*(\d+)/);
  const mcp_preis_jahr = zahl("lib/mcp/zugang.ts", /jahr:\s*\{\s*chf:\s*(\d+)/);
  const mcp_probe_tage = zahl("lib/mcp/zugang.ts", /export const MCP_PROBE_TAGE\s*=\s*(\d+)/);

  const preis_jahr_je_monat = Math.round((preis_jahr / 12) * 100) / 100;
  return {
    mcp_preis_monat,
    mcp_preis_jahr,
    mcp_probe_tage,
    probezeit_tage,
    sync_nachlauf_tage,
    preis_monat,
    preis_jahr,
    preis_jahr_je_monat,
    jahr_ersparnis: preis_monat * 12 - preis_jahr,
    zahlungsverzug_tage,
    bonus_tage,
    haltefrist_tage,
    belohnung_tage,
    belohnung_chf: Math.round((preis_monat * 100 * belohnung_tage) / 30) / 100,
    max_belohnungen_jahr,
    plan_tage,
    sportarten,
    sportarten_anzahl: sportarten.length,
    geraete_verfuegbar,
    geraete_bald,
  };
}

/** "A, B und C" — wie aufzaehlung() in web/lib/verbindungenKlartext.ts. */
function undListe(w: readonly string[]): string {
  if (w.length <= 1) return w[0] ?? "";
  return `${w.slice(0, -1).join(", ")} und ${w[w.length - 1]}`;
}

export const ZAHLEN = leseZahlen();

/** Was in Textdateien als {{name}} stehen darf. */
export const PLATZHALTER: Record<string, string> = {
  probezeit_tage: String(ZAHLEN.probezeit_tage),
  sync_nachlauf_tage: String(ZAHLEN.sync_nachlauf_tage),
  preis_monat: chf(ZAHLEN.preis_monat),
  preis_jahr: chf(ZAHLEN.preis_jahr),
  preis_jahr_je_monat: chf(ZAHLEN.preis_jahr_je_monat),
  jahr_ersparnis: chf(ZAHLEN.jahr_ersparnis),
  zahlungsverzug_tage: String(ZAHLEN.zahlungsverzug_tage),
  bonus_tage: String(ZAHLEN.bonus_tage),
  haltefrist_tage: String(ZAHLEN.haltefrist_tage),
  belohnung_tage: String(ZAHLEN.belohnung_tage),
  belohnung_chf: chf(ZAHLEN.belohnung_chf),
  max_belohnungen_jahr: String(ZAHLEN.max_belohnungen_jahr),
  plan_tage: String(ZAHLEN.plan_tage),
  mcp_preis_monat: chf(ZAHLEN.mcp_preis_monat),
  mcp_preis_jahr: chf(ZAHLEN.mcp_preis_jahr),
  mcp_probe_tage: String(ZAHLEN.mcp_probe_tage),
  sportarten: ZAHLEN.sportarten.join(", "),
  sportarten_anzahl: String(ZAHLEN.sportarten_anzahl),
  // Als Wort, gross geschrieben — steht in Titeln am Satzanfang.
  sportarten_anzahl_wort: (ZAHLWORT[ZAHLEN.sportarten_anzahl] ?? String(ZAHLEN.sportarten_anzahl)).replace(/^./, (c) => c.toUpperCase()),
  // Steht ein Geraet einmal nicht mehr unter "Bald", rueckt es von selbst in
  // die erste Liste; die Saetze darum herum bleiben richtig.
  geraete_verfuegbar: undListe(ZAHLEN.geraete_verfuegbar),
  geraete_bald: undListe(ZAHLEN.geraete_bald),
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
