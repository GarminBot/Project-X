// Kein Aufruf ueber 100'000 Token Eingabe (R-137).
//
// ── WO DAS SITZT ───────────────────────────────────────────────────────────
//
// In den vier Wegen zum Modell (chatAufruf, aufruf, strukturiert, batch), direkt nach der Notbremse
// und vor dem Senden. Ein neuer Aufrufer bekommt die Grenze damit von selbst.
//
// ── WIE GEZAEHLT WIRD ──────────────────────────────────────────────────────
//
// Geschaetzt: Zeichen durch einen Faktor, mit Absicht zu hoch. Bild, Ton und Dokument zaehlen
// pauschal, nicht nach der Laenge ihres base64-Textes.
//
// ── WAS WEICHT, IN DIESER REIHENFOLGE ──────────────────────────────────────
//
//  1. die aeltesten Nachrichten des Chatverlaufs
//  2. alte Tageszeilen in "Letzte Trainings", dann in "Gesundheitsdaten", die aelteste zuerst
//  3. Kapitel des Trainingsdokuments, die eine Planung nicht braucht
//  4. ueberlange Ergebnisse von Werkzeugen, das aelteste zuerst
//
// Es weicht nur, was hier NAMENTLICH steht, und nur so viel wie noetig. Alles andere ist geschuetzt:
// Sperren, Beschwerden, Krankheit, Gate, Gedaechtnis, Anweisungen, Wochenskelett, Wettkaempfe, die
// Nachricht des Athleten, und jeder Block, den es heute noch nicht gibt. Reicht das nicht, geht der
// Aufruf NICHT hinaus.
//
// Protokolliert werden Etikett und Mengen, nie Inhalte.

import type Anthropic from "@anthropic-ai/sdk";
import { artVon, tokenBudget } from "../kontextBudget";
import { KAPITEL } from "../planAuswahl";
import { STARTWERTE } from "../startwerte";

const K = STARTWERTE.kosten;

/** Der Aufruf waere trotz Kuerzen zu gross. Der Aufrufer behandelt es wie jeden gescheiterten Aufruf. */
export class EingabeZuGross extends Error {
  constructor(label: string, tokens: number) {
    super(`${label}: Eingabe zu gross (geschaetzt ${tokens} Token, Grenze ${K.eingabeMax}).`);
    this.name = "EingabeZuGross";
  }
}

const jeToken = (model: string) => (/^(?:anthropic\/)?claude/.test(model) ? K.zeichenJeTokenAnthropic : K.zeichenJeToken);
export const schaetzeTokens = (zeichen: number, model: string) => Math.ceil(zeichen / jeToken(model));

// ── Kuerzen im Text ────────────────────────────────────────────────────────

/** Bloecke mit einer Zeile je Tag. Hier weichen alte Tage, die neuesten bleiben immer. */
export const KUERZBARE_BLOECKE = ["Letzte Trainings", "Gesundheitsdaten"] as const;
export const MARKE_AELTER = "(Aeltere Tage sind hier weggelassen, weil der Kontext zu gross war. Sag nicht, davor sei nichts gewesen.)";
export const MARKE_ERGEBNIS = "\n[… gekuerzt, das Ergebnis war zu lang. Frag gezielter nach, wenn dir etwas fehlt.]";

/** Der Anfang einer Tageszeile in diesen Bloecken, mit dem Datum. Eingerueckte Zeilen danach gehoeren zum Tag. */
export const TAGESZEILE = /^- (?:Mo|Di|Mi|Do|Fr|Sa|So) (\d{4}-\d{2}-\d{2})/;

/** Nimmt aus einem Block die aeltesten Tage, bis `zuViel` Zeichen weg sind. Folgezeilen gehen mit ihrem Tag. */
function ohneAlteTage(text: string, block: string, zuViel: number): string {
  const kopf = `## ${block}\n`;
  const a = text.startsWith(kopf) ? 0 : text.indexOf(`\n${kopf}`) + 1;
  if (a === 0 && !text.startsWith(kopf)) return text;
  const b = text.indexOf("\n## ", a + kopf.length);
  const ende = b < 0 ? text.length : b;
  const zeilen = text.slice(a, ende).split("\n");
  const tage: { von: number; bis: number; datum: string; laenge: number }[] = [];
  for (let i = 0; i < zeilen.length; i++) {
    const datum = TAGESZEILE.exec(zeilen[i])?.[1];
    if (!datum) continue;
    let bis = i + 1;
    while (bis < zeilen.length && /^\s+\S/.test(zeilen[bis])) bis++;
    tage.push({ von: i, bis, datum, laenge: zeilen.slice(i, bis).join("\n").length + 1 });
    i = bis - 1;
  }
  const alt = [...tage].sort((x, y) => (x.datum < y.datum ? -1 : x.datum > y.datum ? 1 : y.von - x.von)).slice(0, Math.max(0, tage.length - K.tageMindestens));
  const weg = new Set<number>();
  let gespart = -(MARKE_AELTER.length + 1);
  for (const t of alt) {
    if (gespart >= zuViel) break;
    for (let i = t.von; i < t.bis; i++) weg.add(i);
    gespart += t.laenge;
  }
  if (gespart <= 0) return text;
  const letzte = Math.max(...tage.filter((t) => !weg.has(t.von)).map((t) => t.bis));
  const neu = zeilen.flatMap((z, i) => [...(i === letzte ? [MARKE_AELTER] : []), ...(weg.has(i) ? [] : [z])]);
  if (letzte >= zeilen.length) neu.push(MARKE_AELTER);
  return text.slice(0, a) + neu.join("\n") + text.slice(ende);
}

const ALLES = { mx: true, hyrox: true, fussball: true, lager: true, gelaende: "rennen", kontext: "" } as const;
/**
 * Kapitel des Dokuments, die weichen duerfen: zuerst, was keine Planung beschreibt (dieselbe Liste
 * wie in lib/planAuswahl.ts), dann die Messgroessen je Stufe und die Verpflegung im Wettkampf, deren
 * Regel fuer den Plan (13.4) auch in der Regelliste steht.
 */
const KAPITEL_WEICHT: readonly RegExp[] = [...KAPITEL.filter((k) => !k.behalten(ALLES)).map((k) => k.kopf), /^## 3\. /, /^## 13\. /];

function ohneKapitel(text: string, zuViel: number): string {
  const a = text.indexOf("<trainingswissenschaft>");
  const b = text.indexOf("</trainingswissenschaft>");
  if (a < 0 || b < a) return text;
  let teile = text.slice(a, b).split(/\n(?=#{2,4} )/);
  let gespart = 0;
  for (const kopf of KAPITEL_WEICHT) {
    if (gespart >= zuViel) break;
    teile = teile.filter((t) => {
      if (!kopf.test(t.split("\n", 1)[0])) return true;
      gespart += t.length + 1;
      return false;
    });
  }
  return text.slice(0, a) + teile.join("\n") + text.slice(b);
}

/** Kuerzt die Texte eines Aufrufs um `zuViel` Zeichen, so weit es geht. Reihenfolge siehe Kopf (2 und 3). */
export function kuerzeTexte(texte: readonly string[], zuViel: number): string[] {
  const raus = [...texte];
  let rest = zuViel;
  const stufe = (f: (t: string, zuViel: number) => string) => {
    for (let i = 0; i < raus.length && rest > 0; i++) {
      const neu = f(raus[i], rest);
      rest -= raus[i].length - neu.length;
      raus[i] = neu;
    }
  };
  for (const block of KUERZBARE_BLOECKE) stufe((t, z) => ohneAlteTage(t, block, z));
  stufe(ohneKapitel);
  return raus;
}

// ── Messen, entscheiden, protokollieren ────────────────────────────────────

/** Mitgezaehlt fuer /admin/technik. Laeuft nebenher und kippt nie einen Aufruf. */
function zaehle(schluessel: "eingabeGekuerzt" | "eingabeAbgewiesen"): void {
  void import("../heartbeat").then(({ zaehleAussagen }) => zaehleAussagen({ [schluessel]: 1 })).catch(() => {});
}

/**
 * `messen` liefert die geschaetzten Token, `kuerzen` die kleinere Fassung fuer `zuViel` Zeichen.
 * Unter der Grenze kommt die Anfrage unveraendert zurueck, dasselbe Objekt.
 */
function begrenze<T>(label: string, model: string, a: T, messen: (a: T) => number, kuerzen: (a: T, zuViel: number) => T): T {
  const vorher = messen(a);
  const budget = tokenBudget(label);
  if (process.env.NODE_ENV !== "production" && budget != null && vorher > budget) {
    console.log(`[eingabe] ${label}: geschaetzt ${vorher} Token, Budget ${budget} (${artVon(label)?.name})`);
  }
  if (vorher <= K.eingabeMax) return a;
  const neu = kuerzen(a, Math.ceil((vorher - K.eingabeMax) * jeToken(model)));
  const nachher = messen(neu);
  if (nachher > K.eingabeMax) {
    console.error(`[eingabe] ${label}: geschaetzt ${vorher} Token, gekuerzt auf ${nachher}, immer noch ueber ${K.eingabeMax} — nicht gesendet.`);
    zaehle("eingabeAbgewiesen");
    throw new EingabeZuGross(label, nachher);
  }
  console.warn(`[eingabe] ${label}: geschaetzt ${vorher} Token, gekuerzt auf ${nachher} (Grenze ${K.eingabeMax}).`);
  zaehle("eingabeGekuerzt");
  return neu;
}

type System = string | { type: "text"; text: string }[];
const systemLaenge = (s: System) => (typeof s === "string" ? s.length : s.reduce((n, b) => n + b.text.length, 0));
const systemTexte = (s: System) => (typeof s === "string" ? [s] : s.map((b) => b.text));
const systemAus = <S extends System>(s: S, texte: string[]): S =>
  (typeof s === "string" ? texte[0] : s.map((b, i) => (b.text === texte[i] ? b : { ...b, text: texte[i] }))) as S;

// ── Weg 1: eine Frage, ein Text (lib/llm/aufruf.ts) ────────────────────────

export function begrenzeFrage<T extends { label: string; model: string; system: System; frage: string; schema?: unknown }>(a: T): T {
  const fest = a.schema ? JSON.stringify(a.schema).length : 0;
  return begrenze(
    a.label,
    a.model,
    a,
    (x) => schaetzeTokens(systemLaenge(x.system) + x.frage.length + fest, x.model),
    (x, zuViel) => {
      const [frage, ...system] = kuerzeTexte([x.frage, ...systemTexte(x.system)], zuViel);
      return { ...x, frage, system: systemAus(x.system, system) };
    },
  );
}

// ── Weg 2: Text und Anhaenge mit Schema (lib/llm/strukturiert.ts) ──────────

type Teil = { art: "text"; text: string } | { art: "bild" } | { art: "audio" } | { art: "dokument"; seiten?: number };
const anhangTokens = (t: Teil) =>
  t.art === "bild" ? K.tokensJeBild : t.art === "audio" ? K.tokensJeTon : t.art === "dokument" ? (t.seiten ?? K.dokumentSeitenUnbekannt) * K.tokensJeDokumentseite : 0;

export function begrenzeStruktur<T extends { label: string; model: string; system: System; inhalt: Teil[]; schema?: unknown }>(a: T): T {
  const fest = a.schema ? JSON.stringify(a.schema).length : 0;
  return begrenze(
    a.label,
    a.model,
    a,
    (x) =>
      schaetzeTokens(systemLaenge(x.system) + fest + x.inhalt.reduce((n, t) => n + (t.art === "text" ? t.text.length : 0), 0), x.model) +
      x.inhalt.reduce((n, t) => n + anhangTokens(t), 0),
    (x, zuViel) => {
      const texte = kuerzeTexte([...x.inhalt.map((t) => (t.art === "text" ? t.text : "")), ...systemTexte(x.system)], zuViel);
      return {
        ...x,
        inhalt: x.inhalt.map((t, i) => (t.art === "text" ? { ...t, text: texte[i] } : t)),
        system: systemAus(x.system, texte.slice(x.inhalt.length)),
      };
    },
  );
}

// ── Weg 3: Chat mit Werkzeugen und Verlauf (lib/llm/chatAufruf.ts, lib/llm/batch.ts) ─

type Nachricht = Anthropic.MessageParam;
type ChatForm = { model: string; system?: System; tools?: unknown[]; messages: Nachricht[] };

const ergebnisText = (b: Anthropic.ToolResultBlockParam) =>
  typeof b.content === "string" ? b.content : (b.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("\n");

function nachrichtMass(m: Nachricht): { zeichen: number; tokens: number } {
  if (typeof m.content === "string") return { zeichen: m.content.length, tokens: 0 };
  let zeichen = 0;
  let tokens = 0;
  for (const b of m.content) {
    if (b.type === "text") zeichen += b.text.length;
    else if (b.type === "image") tokens += K.tokensJeBild;
    else if (b.type === "tool_result") zeichen += ergebnisText(b).length;
    else if (b.type === "tool_use") zeichen += b.name.length + JSON.stringify(b.input ?? {}).length;
    else zeichen += JSON.stringify(b).length;
  }
  return { zeichen, tokens };
}

const chatTokens = (x: ChatForm) => {
  let zeichen = systemLaenge(x.system ?? "") + JSON.stringify(x.tools ?? []).length;
  let tokens = 0;
  for (const m of x.messages) {
    const g = nachrichtMass(m);
    zeichen += g.zeichen;
    tokens += g.tokens;
  }
  return schaetzeTokens(zeichen, x.model) + tokens;
};

const nurErgebnisse = (m: Nachricht) => m.role === "user" && Array.isArray(m.content) && m.content.length > 0 && m.content.every((b) => b.type === "tool_result");
const alsText = (m: Nachricht | undefined) => (!m ? "" : typeof m.content === "string" ? m.content : m.content.map((b) => (b.type === "text" ? b.text : "")).join("\n"));

function kuerzeChat<T extends ChatForm>(a: T, zuViel: number): T {
  let rest = zuViel;
  let messages = [...a.messages];

  // 1. Der Verlauf liegt zwischen dem Kontext samt Bestaetigung und der neuesten Nachricht.
  const anfang = alsText(messages[0]).includes("<athlete_context>") ? 2 : 0;
  let neueste = messages.length - 1;
  while (neueste > 0 && (messages[neueste].role !== "user" || nurErgebnisse(messages[neueste]))) neueste--;
  let bis = anfang;
  // Danach muss wieder der Athlet sprechen: vor dem Verlauf steht eine Antwort des Coachs.
  for (let i = anfang; i < neueste - K.verlaufMindestens && (rest > 0 || messages[i].role !== "user"); i++) {
    rest -= nachrichtMass(messages[i]).zeichen;
    bis = i + 1;
  }
  messages = [...messages.slice(0, anfang), ...messages.slice(bis)];

  // 2. und 3. Bloecke im Kontext: nur in der ersten Nachricht und im System-Prompt, nie im Gespraech.
  let system = a.system;
  if (rest > 0) {
    const m = messages[0];
    const bloecke = typeof m.content === "string" ? [m.content] : m.content.map((b) => (b.type === "text" ? b.text : ""));
    const vorher = [...bloecke, ...systemTexte(system ?? "")];
    const neu = kuerzeTexte(vorher, rest);
    rest -= vorher.reduce((n, t, i) => n + t.length - neu[i].length, 0);
    messages[0] = {
      ...m,
      content: typeof m.content === "string" ? neu[0] : m.content.map((b, i) => (b.type === "text" && b.text !== neu[i] ? { ...b, text: neu[i] } : b)),
    } as Nachricht;
    if (system) system = systemAus(system, neu.slice(bloecke.length));
  }

  // 4. Werkzeug-Ergebnisse, das aelteste zuerst. Der Aufruf selbst bleibt, sonst passt kein Paar mehr.
  messages = messages.map((m) => {
    if (rest <= 0 || typeof m.content === "string") return m;
    return {
      ...m,
      content: m.content.map((b) => {
        if (rest <= 0 || b.type !== "tool_result") return b;
        const text = ergebnisText(b);
        if (text.length <= K.ergebnisMindestens + MARKE_ERGEBNIS.length) return b;
        const laenge = Math.max(K.ergebnisMindestens, text.length - rest - MARKE_ERGEBNIS.length);
        rest -= text.length - laenge - MARKE_ERGEBNIS.length;
        return { ...b, content: text.slice(0, laenge) + MARKE_ERGEBNIS };
      }),
    } as Nachricht;
  });
  return { ...a, messages, ...(system === undefined ? {} : { system }) };
}

export function begrenzeChat<T extends ChatForm>(a: T, label: string): T {
  return begrenze(label, a.model, a, chatTokens, kuerzeChat);
}
