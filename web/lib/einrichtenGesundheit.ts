// Schritt 8 der Einrichtung — "Gesundheit und Sonstiges" (AUFTRAG-ONBOARDING, E4).
//
// Ein Freitext des Athleten wird zu einzelnen, dauerhaften Gedaechtnis-
// Eintraegen. Die Reihenfolge ist der Kern dieses Moduls:
//
//   1. Der ROHE Text wird SOFORT gespeichert (Quelle "onboarding"). Damit ist
//      nichts verloren, egal was danach passiert — ein Modellaufruf, der
//      scheitert, kostet nur die Struktur, nie den Inhalt.
//   2. Ein strukturierter Aufruf zerlegt ihn in Eintraege mit Kategorie
//      (dieselben sieben wie in lib/engines/memory.ts), dazu Anweisungen an
//      den Coach und aerztliche Einschraenkungen als eigene Felder.
//   3. Die Grenzen (hoechstens 12 Eintraege, je 300 Zeichen) liegen in CODE,
//      nicht im Schema — maxItems/maxLength sind unter strict nicht erlaubt
//      (die F-04-Klasse), und ein Schema, das der Anbieter ablehnt, ist ein
//      400er, den der Athlet als "Speichern fehlgeschlagen" liest.
//   4. Gelingt die Zerlegung, ersetzen die Eintraege den Sammeleintrag.
//      Scheitert sie, bleibt er stehen und der Athlet geht weiter.
//
// Der Kern (verarbeiteGesundheit) nimmt seine Abhaengigkeiten als Parameter,
// damit tests/einrichtenAbschluss.test.mjs alle drei Ausgaenge ohne Modell
// durchspielen kann: gelungen, gescheitert, leer.

import type { MemoryKategorie } from "./engines/memory";
import { schluesselVorhanden } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { strukturierterAufruf } from "./llm/strukturiert";

/** Quelle der Eintraege aus der Einrichtung (D5). Keine Chat-Quote, kein Verfall. */
export const QUELLE_ONBOARDING = "onboarding";

export const KATEGORIEN: MemoryKategorie[] = ["gesundheit", "ziel", "termin", "ernaehrung", "ausruestung", "vorliebe", "verlauf"];
export const MAX_EINTRAEGE = 12;
export const MAX_EINTRAG_ZEICHEN = 300;
export const MAX_ANWEISUNG_ZEICHEN = 600;
/** Inline mit Spinner — laenger wartet niemand vor einem Formular. */
export const ZERLEGUNG_FRIST_MS = 20_000;

/**
 * Strict-konform: jede Eigenschaft in required, additionalProperties false,
 * nullable statt optional (siehe PDF_SCHEMA in lib/trainingHistory.ts).
 */
export const ZERLEGUNG_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["eintraege", "anweisungen", "einschraenkungen"],
  properties: {
    eintraege: {
      type: "array",
      description: "Ein Eintrag je Fakt. Leer, wenn der Text nichts Dauerhaftes enthaelt.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kategorie", "text"],
        properties: {
          kategorie: { type: "string", enum: KATEGORIEN },
          text: { type: "string", description: "Ein Fakt in einem Satz, nah am Original, nichts hinzuerfunden." },
        },
      },
    },
    anweisungen: {
      type: ["string", "null"],
      description:
        "Was der Athlet vom Coach WILL — Kommunikation, Arbeitsweise, feste Regeln (z.B. 'erklaer mir immer das Warum', 'keine Intervalle auf der Bahn'). Sonst null.",
    },
    einschraenkungen: {
      type: ["string", "null"],
      description: "Aerztliche oder orthopaedische Vorgaben, WOERTLICH. Sonst null.",
    },
  },
} as const;

const SYSTEM_TEXT =
  "Du zerlegst den Freitext eines Athleten aus der Einrichtung seines Trainingscoachs in einzelne, dauerhafte Gedaechtnis-Eintraege. " +
  "Jeder Eintrag ist EIN Fakt in einem Satz, in der dritten Person ('Hatte 2024 eine Knie-Operation', 'Vertraegt keine Gels'), nah am Original — nichts hinzuerfinden, nichts Trainingsrelevantes weglassen. " +
  "Die Kategorie kommt aus der Liste; im Zweifel 'verlauf'. Keine Platzhalter wie 'Kein Eintrag' — steht nichts Dauerhaftes im Text, bleibt das Array leer. " +
  "'anweisungen' ist, was der Athlet vom Coach will (Ton, Arbeitsweise, feste Regeln) — sonst null. " +
  "'einschraenkungen' sind aerztliche oder orthopaedische Vorgaben, woertlich uebernommen — sonst null. " +
  "Hochdeutsch, Schweizer Rechtschreibung (ss statt ß).";

export type ZerlegungEintrag = { kategorie: MemoryKategorie; text: string };
export type Zerlegung = { eintraege: ZerlegungEintrag[]; anweisungen: string | null; einschraenkungen: string | null };
export type ZerlegungErgebnis = ({ ok: true } & Zerlegung) | { ok: false; error: string };

function kappe(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  const kurz = t.slice(0, max).replace(/\s+\S*$/, "");
  return (kurz || t.slice(0, max)) + " […]";
}

/**
 * Platzhalter, die das Modell statt eines leeren Arrays liefert — live
 * gesehen: ein vierter Eintrag "Kein Eintrag" neben drei echten. Ein
 * Gedaechtnis-Eintrag "Kein Eintrag" waere im Kontext des Coachs reines
 * Rauschen und stuende auf /profil als Fakt.
 */
const PLATZHALTER = /^(kein(e|en)?\s*(eintrag|eintraege|angabe|angaben|weitere|weiteres)?|nichts|n\/a|null|none|-|—)\.?$/i;

function istKategorie(v: unknown): v is MemoryKategorie {
  return typeof v === "string" && (KATEGORIEN as string[]).includes(v);
}

/**
 * Macht aus der Modellantwort etwas Verwertbares — oder null, wenn sie keine
 * Zerlegung ist. Grenzen werden hier durchgesetzt, nicht im Schema.
 */
export function pruefeZerlegung(roh: unknown): Zerlegung | null {
  if (!roh || typeof roh !== "object") return null;
  const r = roh as Record<string, unknown>;
  if (!Array.isArray(r.eintraege)) return null;

  const gesehen = new Set<string>();
  const eintraege: ZerlegungEintrag[] = [];
  for (const e of r.eintraege) {
    if (!e || typeof e !== "object") continue;
    const text = typeof (e as { text?: unknown }).text === "string" ? kappe((e as { text: string }).text, MAX_EINTRAG_ZEICHEN) : "";
    if (!text || PLATZHALTER.test(text)) continue;
    const schluessel = text.toLowerCase();
    if (gesehen.has(schluessel)) continue;
    gesehen.add(schluessel);
    const k = (e as { kategorie?: unknown }).kategorie;
    eintraege.push({ kategorie: istKategorie(k) ? k : "verlauf", text });
    if (eintraege.length >= MAX_EINTRAEGE) break;
  }

  const textOderNull = (v: unknown) => (typeof v === "string" && v.trim() ? kappe(v, MAX_ANWEISUNG_ZEICHEN) : null);
  return { eintraege, anweisungen: textOderNull(r.anweisungen), einschraenkungen: textOderNull(r.einschraenkungen) };
}

/** Was unter dem Feld steht, wenn das Zerlegen scheitert — der Grund steht im Log (R-154, 23.12.2026). */
const NICHT_AUFGETEILT = "Das Aufteilen hat gerade nicht geklappt — der Text bleibt so gespeichert.";

/** Der Modellaufruf. Gibt IMMER ein Ergebnis zurueck, wirft nie. */
export async function zerlegeFreitext(userId: string, text: string, opts: { signal?: AbortSignal } = {}): Promise<ZerlegungErgebnis> {
  // "profile_update": die interne Umform-Aufgabe (/admin-Feld "intern") —
  // dieselbe wie bei der Dokument-Auswertung. fremdErlaubt: strukturierterAufruf
  // uebersetzt fuer OpenRouter.
  const routing = await routeFuerAthlet(userId, "profile_update", undefined, { fremdErlaubt: true });
  if (!schluesselVorhanden(routing.model)) {
    console.error(`Zerlegung ${userId}: Schluessel fuer ${routing.model} fehlt.`);
    return { ok: false, error: NICHT_AUFGETEILT };
  }

  const eigener = new AbortController();
  const timer = opts.signal ? null : setTimeout(() => eigener.abort(), ZERLEGUNG_FRIST_MS);
  try {
    const antwort = await strukturierterAufruf({
      userId,
      label: "einrichtung-gesundheit",
      notwendig: true,
      herkunft: routing.grund,
      model: routing.model,
      // Zwoelf Eintraege plus zwei Textfelder passen locker in 2500; bei GLM
      // zaehlt das Pflicht-Reasoning gegen dieselbe Grenze, deshalb die Luft.
      maxTokens: Math.max(routing.maxTokens, 2500),
      thinking: routing.thinking,
      ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
      system: SYSTEM_TEXT,
      schema: ZERLEGUNG_SCHEMA as unknown as Record<string, unknown>,
      inhalt: [{ art: "text", text }],
      signal: opts.signal ?? eigener.signal,
    });
    if (antwort.stopReason === "max_tokens") {
      return { ok: false, error: "Die Zerlegung wurde abgeschnitten — der Text bleibt so gespeichert." };
    }
    let geparst: unknown = null;
    try {
      geparst = JSON.parse(antwort.text || "{}");
    } catch {
      geparst = null;
    }
    const sauber = pruefeZerlegung(geparst);
    if (!sauber) return { ok: false, error: NICHT_AUFGETEILT };
    return { ok: true, ...sauber };
  } catch (err) {
    if (eigener.signal.aborted) {
      return { ok: false, error: `Das hat laenger als ${ZERLEGUNG_FRIST_MS / 1000} Sekunden gedauert — der Text bleibt so gespeichert.` };
    }
    console.error(`Zerlegung ${userId} fehlgeschlagen:`, err);
    return { ok: false, error: NICHT_AUFGETEILT };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type GesundheitDeps = {
  /** Speichert einen Eintrag und liefert seine id. */
  speichere: (content: string, source: string) => Promise<string | null>;
  loesche: (id: string) => Promise<void>;
  zerlege: (text: string) => Promise<ZerlegungErgebnis>;
  profil: () => Promise<{ methodologyPreference: string; constraints: string }>;
  patchProfil: (p: { methodologyPreference?: string; constraints?: string }) => Promise<void>;
};

export type GesundheitErgebnis = {
  /** Was jetzt im Gedaechtnis steht — der rohe Eintrag oder die zerlegten. */
  eintraege: { id: string; text: string }[];
  /** true = das Modell hat zerlegt; false = der rohe Text steht als ein Eintrag. */
  zerlegt: boolean;
  /** Warum nicht zerlegt wurde — fuer die Anzeige, nie ein Fehler. */
  hinweis: string | null;
  anweisungen: string | null;
  einschraenkungen: string | null;
};

/** Zwei Texte zusammenfuehren, ohne einen bestehenden zu verlieren. */
export function haengeAn(alt: string, neu: string): string {
  const a = alt.trim();
  const n = neu.trim();
  if (!n) return a;
  if (!a) return n;
  if (a.toLowerCase().includes(n.toLowerCase())) return a;
  return `${a}\n${n}`;
}

/**
 * Der Ablauf von Schritt 8 — roh zuerst, dann zerlegen, dann ersetzen.
 * Ein leerer Text ist kein Fehler: dann gibt es keinen Aufruf.
 */
export async function verarbeiteGesundheit(text: string, deps: GesundheitDeps): Promise<GesundheitErgebnis> {
  const roh = text.trim();
  const leer: GesundheitErgebnis = { eintraege: [], zerlegt: false, hinweis: null, anweisungen: null, einschraenkungen: null };
  if (!roh) return leer;

  // 1. Der rohe Text zuerst — er ueberlebt jeden Fehler danach.
  const rohId = await deps.speichere(roh, QUELLE_ONBOARDING);
  const rohEintrag = rohId ? [{ id: rohId, text: roh }] : [];

  // 2. Zerlegen. Ein Wurf hier ist ein Fehler des Modells, nicht des Athleten.
  let z: ZerlegungErgebnis;
  try {
    z = await deps.zerlege(roh);
  } catch (err) {
    console.error("Zerlegung fehlgeschlagen:", err);
    z = { ok: false, error: NICHT_AUFGETEILT };
  }
  if (!z.ok) return { ...leer, eintraege: rohEintrag, hinweis: z.error };

  // 3. Nichts Dauerhaftes gefunden und keine Felder: der rohe Eintrag bleibt.
  //    Eine Zerlegung, die alles verwirft, darf den Text nicht loeschen.
  if (z.eintraege.length === 0 && !z.anweisungen && !z.einschraenkungen) {
    return { ...leer, eintraege: rohEintrag, zerlegt: true };
  }

  // 4. Die Eintraege schreiben, DANN den Sammeleintrag entfernen — nie
  //    umgekehrt, sonst gaebe es einen Moment ohne beides.
  const eintraege: { id: string; text: string }[] = [];
  for (const e of z.eintraege) {
    const id = await deps.speichere(e.text, QUELLE_ONBOARDING);
    if (id) eintraege.push({ id, text: e.text });
  }
  if (rohId && eintraege.length > 0) {
    await deps.loesche(rohId);
  } else if (rohId) {
    // Nur Anweisungen/Einschraenkungen kamen zurueck: der rohe Text bleibt als
    // Eintrag, damit der Inhalt nicht allein im Profilfeld steht.
    eintraege.push({ id: rohId, text: roh });
  }

  // 5. Anweisungen und Einschraenkungen in die Profilfelder, angehaengt statt
  //    ueberschrieben — auf /profil kann schon etwas stehen.
  if (z.anweisungen || z.einschraenkungen) {
    const p = await deps.profil();
    const patch: { methodologyPreference?: string; constraints?: string } = {};
    if (z.anweisungen) patch.methodologyPreference = haengeAn(p.methodologyPreference, z.anweisungen);
    if (z.einschraenkungen) patch.constraints = haengeAn(p.constraints, z.einschraenkungen);
    await deps.patchProfil(patch);
  }

  return { eintraege, zerlegt: true, hinweis: null, anweisungen: z.anweisungen, einschraenkungen: z.einschraenkungen };
}
