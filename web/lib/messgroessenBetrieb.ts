// Die Messgroessen aus Abschnitt 11 des Stabilisierungs-Auftrags (22.12.2026) und der Modelltest (8.3).
//
// Dieselbe Rechnung fuer zweierlei: je Kalenderwoche auf /admin/technik, und fuer zwei Seiten eines
// Vergleichs (zwei Zeitraeume oder zwei Gruppen von Konten). Darum rechnet `betriebsWerte` immer ueber
// einen Zeitraum und eine Auswahl von Konten, nie ueber "die Woche".
//
// GEZAEHLT WIRD MIT DEN REGELN, DIE AUCH PRUEFEN: das Nachfassen und die Ruecknahme aus
// lib/messgroessen.ts, die Verstoesse aus pruefePlan (lib/messgroessenPlan.ts), das Zurueckdrehen aus
// lib/planProtokoll.ts, die Fehlerantwort aus lib/gleicheNachricht.ts, die Gruppen aus analyticsShaping.
//
// Nur Rechnung, keine Abfrage: geladen wird in lib/messgroessenBetriebLaden.ts. Ohne Namen und ohne Texte.

import type { AussagenZahlen } from "./heartbeat";
import { AUFRUF_ARTEN, type AufrufArt } from "./kontextBudget";
import { istFehlerAntwort } from "./gleicheNachricht";
import { messTreffer, tagVon, type MessFeld, type MessNachricht } from "./messgroessen";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, tageZwischenIso } from "./time";

/** Modellaufrufe eines Kontos an einem Tag, je Aufruf-Art (api_usage, zusammengezaehlt). */
export type AufrufTag = { userId: string; tag: string; etikett: string; aufrufe: number; mitEingabe: number; eingabe: number; usd: number };
/** Eine reale Einheit (alle Quellen zusammen) mit den Auswertungen, die daran stehen. */
export type EinheitNotiz = { userId: string; notizen: readonly string[] };
export type PlanZahl = { userId: string; am: Date; verstoesse: number; zielwerte: number };
export type BetriebRoh = {
  nachrichten: readonly MessNachricht[];
  einheiten: readonly EinheitNotiz[];
  aufrufe: readonly AufrufTag[];
  plaene: readonly PlanZahl[];
  /** Wann ein Athlet eine hoechstens 24 Stunden alte Planaenderung zurueckgedreht hat. */
  zurueckgedreht: readonly { userId: string; am: Date }[];
  bewertungen: readonly { userId: string; am: Date; wert: number }[];
  /** Zeichen des Gedaechtnisses im Chat-Kontext, je Konto, JETZT. Ein frueherer Stand ist nicht gespeichert. */
  gedaechtnis: ReadonlyMap<string, number>;
  /** Montag zu Zahlen, ueber alle Konten (lib/heartbeat.ts). */
  gezaehlt: ReadonlyMap<string, AussagenZahlen>;
};

export type BetriebId =
  | "beurteilung"
  | "jeEinheit"
  | "verstoesse"
  | "zurueckgedreht"
  | "zielwerte"
  | "gedaechtnis"
  | `token-${AufrufArt}`
  | "kosten"
  | "abgebrochen"
  | "bewertungen"
  | "nachrichten"
  | "zuGross";

export type BetriebGroesse = { id: BetriebId; titel: string; ziel: string; hoechstens: number | null; was: string };

const K = STARTWERTE.kosten;
const zahl = (n: number): string => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'");

export const BETRIEB: readonly BetriebGroesse[] = [
  { id: "beurteilung", titel: "Falsch beurteilte Einheiten", ziel: "höchstens 1 im Monat je Athlet", hoechstens: null, was: "er widerspricht der Auswertung nach dem Training, oder der Coach nimmt sie in der Antwort zurück" },
  { id: "jeEinheit", titel: "Nachrichten nach dem Training je Einheit", ziel: "1", hoechstens: 1, was: "nur Einheiten, zu denen eine kam. In Klammern: wie viele das waren" },
  { id: "verstoesse", titel: "Verstösse im ausgelieferten Plan", ziel: "0", hoechstens: 0, was: "Warnungen und Fehler der Planprüfung am gespeicherten Plan. In Klammern: gelieferte Pläne" },
  { id: "zurueckgedreht", titel: "Planänderungen, innert 24 Stunden zurückgedreht", ziel: "sinkend", hoechstens: null, was: "der Athlet stellt her, was vor der Änderung da stand" },
  { id: "zielwerte", titel: "Zielwerte ausserhalb der Bänder", ziel: "0", hoechstens: 0, was: "Watt und Pace im gelieferten Plan. In Klammern: gelieferte Pläne" },
  { id: "gedaechtnis", titel: "Gedächtnis im Kontext, Zeichen", ziel: `unter ${zahl(K.gedaechtnisZeichen)}`, hoechstens: K.gedaechtnisZeichen - 1, was: "das Konto mit dem längsten, Stand jetzt. In Klammern: der Schnitt. Für frühere Wochen nicht gespeichert" },
  ...AUFRUF_ARTEN.map(
    (a): BetriebGroesse =>
      a.art === "uhrSchritte"
        ? { id: `token-${a.art}`, titel: "Modellaufrufe für Uhr-Schritte", ziel: "0", hoechstens: 0, was: "die Schritte baut der Code, das Modell ist nur der Ersatz" }
        : {
            id: `token-${a.art}`,
            titel: `Eingabe-Token je Aufruf: ${a.name}`,
            ziel: `höchstens ${zahl(K.budget[a.art])}`,
            hoechstens: K.budget[a.art],
            was: a.etiketten.length > 0 ? "neu und aus dem Cache, im Schnitt. In Klammern: Aufrufe" : "hat heute keinen eigenen Modellaufruf",
          },
  ),
  { id: "kosten", titel: "Modellkosten je Athlet und Monat, USD", ziel: "höchstens 5.00", hoechstens: 5, was: "auf 30 Tage hochgerechnet, das teuerste Konto. In Klammern: der Schnitt je Konto mit Aufrufen" },
  { id: "abgebrochen", titel: "Abgebrochene Antworten", ziel: "0", hoechstens: 0, was: "der Coach bat, die Nachricht nochmals zu schicken, oder es kam nichts. In Klammern: ganz ohne Antwort" },
  { id: "bewertungen", titel: "Bewertungen", ziel: "steigend", hoechstens: null, was: "In Klammern: der Schnitt, 1 bis 5" },
  { id: "nachrichten", titel: "Nachrichten der Athleten", ziel: "steigend", hoechstens: null, was: "In Klammern: je Athlet, der schrieb" },
  { id: "zuGross", titel: `Aufrufe über ${zahl(K.eingabeMax)} Token Eingabe`, ziel: "0", hoechstens: 0, was: "vor dem Senden gekürzt. In Klammern: abgewiesen, weil nichts mehr kürzbar war" },
];

/** So lange darf eine Antwort dauern, bevor die Nachricht als unbeantwortet gilt. */
const OHNE_ANTWORT_MS = 30 * 60_000;
/** Kuerzere Auswertungen («Lockerer Lauf.») koennten zufaellig am Anfang einer anderen Nachricht stehen. */
const NOTIZ_MINDESTENS = 20;

export type Seite = {
  von: string;
  bis: string;
  /** Nur diese Konten; fehlt es, zaehlen alle. */
  konten?: ReadonlySet<string>;
};
export type BetriebWert = {
  /** null: fuer diesen Zeitraum nicht messbar. */
  wert: number | null;
  dazu?: string;
  text?: string;
};

type Vorbereitet = {
  roh: BetriebRoh;
  heute: string;
  auswertungen: { userId: string; am: Date; einheit: number }[];
  falschBeurteilt: { userId: string; am: Date }[];
  abgebrochen: { userId: string; am: Date; ohneAntwort: boolean }[];
};

const schluessel = (userId: string, am: Date): string => `${userId}|${am.getTime()}`;

/** Was sich ueber den ganzen Verlauf nur einmal rechnen laesst, bevor die Zeitraeume gezaehlt werden. */
export function bereiteVor(roh: BetriebRoh, jetzt: Date): Vorbereitet {
  const treffer = messTreffer(roh.nachrichten);
  const widerspruch = new Set(treffer.filter((t) => t.id === "nachfassen").map((t) => schluessel(t.userId, t.am)));
  const ruecknahme = new Set(treffer.filter((t) => t.id === "zurueck").map((t) => schluessel(t.userId, t.am)));

  const je = new Map<string, MessNachricht[]>();
  for (const n of [...roh.nachrichten].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) (je.get(n.userId) ?? je.set(n.userId, []).get(n.userId)!).push(n);
  const notizen = new Map<string, { text: string; einheit: number }[]>();
  for (const [einheit, e] of roh.einheiten.entries())
    for (const text of new Set(e.notizen.map((x) => x.trim()))) if (text.length >= NOTIZ_MINDESTENS) notizen.set(e.userId, [...(notizen.get(e.userId) ?? []), { text, einheit }]);

  const v: Vorbereitet = { roh, heute: tagVon(jetzt), auswertungen: [], falschBeurteilt: [], abgebrochen: [] };
  for (const [userId, ns] of je) {
    for (const [i, n] of ns.entries()) {
      if (n.role === "user") {
        // Die letzte Nachricht einer Reihe, auf die nichts mehr kam.
        const danach = ns[i + 1];
        const bis = danach?.createdAt.getTime() ?? jetzt.getTime();
        if (danach?.role !== "user" && bis - n.createdAt.getTime() > OHNE_ANTWORT_MS) v.abgebrochen.push({ userId, am: n.createdAt, ohneAntwort: true });
        continue;
      }
      if (n.content.trim() && istFehlerAntwort(n.content)) v.abgebrochen.push({ userId, am: n.createdAt, ohneAntwort: false });
      const auswertung = notizen.get(userId)?.find((x) => n.content.trimStart().startsWith(x.text));
      if (!auswertung) continue;
      v.auswertungen.push({ userId, am: n.createdAt, einheit: auswertung.einheit });
      // Seine Antwort darauf, und was der Coach darauf sagt: hoechstens einmal je Auswertung.
      const seine: MessNachricht[] = [];
      let k = i + 1;
      while (ns[k]?.role === "user") seine.push(ns[k++]);
      const antwort = seine.length > 0 ? ns[k] : undefined;
      if (seine.some((s) => widerspruch.has(schluessel(userId, s.createdAt))) || (antwort && ruecknahme.has(schluessel(userId, antwort.createdAt)))) v.falschBeurteilt.push({ userId, am: n.createdAt });
    }
  }
  return v;
}

const summe = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((s, x) => s + f(x), 0);

/** Alle Groessen fuer einen Zeitraum und eine Auswahl von Konten. */
export function betriebsWerte(v: Vorbereitet, seite: Seite): Map<BetriebId, BetriebWert> {
  const { roh } = v;
  const dabei = (userId: string): boolean => !seite.konten || seite.konten.has(userId);
  const tagDabei = (tag: string): boolean => tag >= seite.von && tag <= seite.bis;
  const hier = <T extends { userId: string; am: Date }>(xs: readonly T[]): T[] => xs.filter((x) => dabei(x.userId) && tagDabei(tagVon(x.am)));
  const out = new Map<BetriebId, BetriebWert>();

  out.set("beurteilung", { wert: hier(v.falschBeurteilt).length });
  const auswertungen = hier(v.auswertungen);
  const einheiten = new Set(auswertungen.map((a) => a.einheit)).size;
  out.set("jeEinheit", einheiten === 0 ? { wert: null } : { wert: auswertungen.length / einheiten, text: (auswertungen.length / einheiten).toFixed(2), dazu: `${einheiten}` });

  // Ohne gelieferten Plan gibt es nichts zu zaehlen, auch nicht vor dem Einbau des Zaehlers.
  const plaene = hier(roh.plaene);
  out.set("verstoesse", plaene.length === 0 ? { wert: null } : { wert: summe(plaene, (p) => p.verstoesse), dazu: `${plaene.length}` });
  out.set("zielwerte", plaene.length === 0 ? { wert: null } : { wert: summe(plaene, (p) => p.zielwerte), dazu: `${plaene.length}` });
  out.set("zurueckgedreht", { wert: hier(roh.zurueckgedreht).length });

  const zeichen = [...roh.gedaechtnis].filter(([userId]) => dabei(userId)).map(([, n]) => n);
  const laufend = tagDabei(v.heute);
  out.set("gedaechtnis", !laufend || zeichen.length === 0 ? { wert: null } : { wert: Math.max(...zeichen), text: zahl(Math.max(...zeichen)), dazu: zahl(summe(zeichen, (n) => n) / zeichen.length) });

  const aufrufe = roh.aufrufe.filter((a) => dabei(a.userId) && tagDabei(a.tag));
  for (const a of AUFRUF_ARTEN) {
    const eigene = aufrufe.filter((x) => a.etiketten.includes(x.etikett));
    const mit = summe(eigene, (x) => x.mitEingabe);
    if (a.art === "uhrSchritte") out.set(`token-${a.art}`, { wert: summe(eigene, (x) => x.aufrufe) });
    else out.set(`token-${a.art}`, mit === 0 ? { wert: null } : { wert: summe(eigene, (x) => x.eingabe) / mit, text: zahl(summe(eigene, (x) => x.eingabe) / mit), dazu: `${mit}` });
  }

  const jeKonto = new Map<string, number>();
  for (const a of aufrufe) jeKonto.set(a.userId, (jeKonto.get(a.userId) ?? 0) + a.usd);
  const tage = tageZwischenIso(seite.von, seite.bis < v.heute ? seite.bis : v.heute) + 1;
  if (jeKonto.size === 0 || tage < 1) out.set("kosten", { wert: null });
  else {
    const monat = [...jeKonto.values()].map((usd) => (usd / tage) * 30);
    out.set("kosten", { wert: Math.max(...monat), text: Math.max(...monat).toFixed(2), dazu: (summe(monat, (n) => n) / monat.length).toFixed(2) });
  }

  const ab = hier(v.abgebrochen);
  out.set("abgebrochen", { wert: ab.length, dazu: `${ab.filter((a) => a.ohneAntwort).length}` });
  const sterne = hier(roh.bewertungen);
  out.set("bewertungen", { wert: sterne.length, dazu: sterne.length > 0 ? (summe(sterne, (b) => b.wert) / sterne.length).toFixed(1) : undefined });
  const seine = hier(roh.nachrichten.filter((n) => n.role === "user").map((n) => ({ userId: n.userId, am: n.createdAt })));
  out.set("nachrichten", { wert: seine.length, dazu: seine.length > 0 ? `${Math.round(seine.length / new Set(seine.map((n) => n.userId)).size)}` : undefined });

  // Gezaehlt je Woche ueber alle Konten: fuer eine Auswahl oder einen angebrochenen Zeitraum keine Zahl.
  const wochen = [...roh.gezaehlt].filter(([montag]) => montag >= seite.von && shiftIsoDate(montag, 6) <= seite.bis);
  const start = [...roh.gezaehlt.keys()].sort()[0];
  out.set(
    "zuGross",
    seite.konten || start === undefined || seite.bis < start
      ? { wert: null }
      : { wert: summe(wochen, ([, z]) => (z.eingabeGekuerzt ?? 0) + (z.eingabeAbgewiesen ?? 0)), dazu: `${summe(wochen, ([, z]) => z.eingabeAbgewiesen ?? 0)}` },
  );
  return out;
}

/** `fertig`: der Zeitraum ist vorbei. Nur dann kann er am Ziel sein. */
export function betriebsFeld(g: BetriebGroesse, w: BetriebWert | undefined, fertig: boolean): MessFeld {
  if (!w || w.wert === null) return { text: "–" };
  const ton = g.hoechstens === null ? undefined : w.wert > g.hoechstens ? "schlecht" : fertig ? "gut" : undefined;
  return { text: `${w.text ?? w.wert}${w.dazu !== undefined ? ` (${w.dazu})` : ""}`, ton };
}

export type BetriebZeile = BetriebGroesse & { je: MessFeld[] };

export function betriebsZeilen(v: Vorbereitet, seiten: readonly Seite[]): BetriebZeile[] {
  const werte = seiten.map((s) => betriebsWerte(v, s));
  return BETRIEB.map((g) => ({ ...g, je: werte.map((w, i) => betriebsFeld(g, w.get(g.id), seiten[i].bis < v.heute)) }));
}

// ── DER KOSTENSTAND ─────────────────────────────────────────────────────────

/** Je Monat und Konto, je Aufruf-Art. Statt eines Namens die Nummer, in allen Monaten dieselbe. */
export type KostenMonat = { monat: string; konten: { nummer: number; je: Partial<Record<AufrufArt | "uebriges", number>>; total: number }[]; total: number };

export function kostenJeMonat(aufrufe: readonly AufrufTag[]): KostenMonat[] {
  const gesamt = new Map<string, number>();
  for (const a of aufrufe) gesamt.set(a.userId, (gesamt.get(a.userId) ?? 0) + a.usd);
  const nummer = new Map([...gesamt].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([userId], i) => [userId, i + 1]));
  const monate = [...new Set(aufrufe.map((a) => a.tag.slice(0, 7)))].sort().reverse();
  return monate.map((monat) => {
    const zeilen = new Map<string, KostenMonat["konten"][number]>();
    for (const a of aufrufe) {
      if (a.tag.slice(0, 7) !== monat) continue;
      const z = zeilen.get(a.userId) ?? { nummer: nummer.get(a.userId)!, je: {}, total: 0 };
      const art = AUFRUF_ARTEN.find((x) => x.etiketten.includes(a.etikett))?.art ?? "uebriges";
      z.je[art] = (z.je[art] ?? 0) + a.usd;
      z.total += a.usd;
      zeilen.set(a.userId, z);
    }
    const konten = [...zeilen.values()].sort((a, b) => b.total - a.total || a.nummer - b.nummer);
    return { monat, konten, total: summe(konten, (k) => k.total) };
  });
}
