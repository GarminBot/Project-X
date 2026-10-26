// Feste Wochenstruktur aus einem Freitext ins Wochenskelett — fuer die Wege,
// die keinen Chat-Zug haben: /profil ("Wissen") und Schritt 8 der Einrichtung.
//
// ── WARUM ────────────────────────────────────────────────────────────────────
// Seit dem 26.10.2026 sind Doppeltage, "hoechstens eine Einheit" und "nie
// vormittags" Schranken im Skelett (lib/skeleton.ts), die jede Planung prueft.
// Der Chat-Coach traegt sie mit update_athlete_settings ein. Noe schrieb seine
// Ruhetage aber zuerst auf /profil ("Mo und Fr Ruhetag") — dort wurde daraus
// ein Gedaechtnis-Eintrag und sonst nichts. Ein neues Konto, das in der
// Einrichtung "Di-Do keine Doppeleinheiten, morgens nie" schreibt, stand damit
// genau dort, wo Noe am 26.10. stand: ein Satz in einem langen Kontext.
//
// ── WIE ──────────────────────────────────────────────────────────────────────
// Ein kleiner strukturierter Aufruf liest NUR die ausdrueckliche, feste
// Struktur heraus; der Code prueft das Ergebnis und schreibt es ueber
// mergeSkelett — dieselbe Funktion wie das Werkzeug, also dieselben Regeln
// (Teil-Aenderung, Haelfte macht ein Paar, Aufheben je Art). Gerufen wird nur,
// wenn der Text ueberhaupt Wochentage oder Struktur-Woerter nennt — ein Text
// ueber eine Knieoperation kostet keinen Aufruf. Wirft nie: ein Fehler hier
// darf das Speichern des Textes nicht mitreissen.

import { WOCHENTAGE, type SkelettAusschluss, type SkelettEintrag, type SkelettRolle, type TrainingSkeleton, type Wochentag } from "@/db/schema";
import { mergeSkelett } from "./skeleton";
import { schluesselVorhanden } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { strukturierterAufruf } from "./llm/strukturiert";

/** Inline neben dem Speichern — laenger wartet niemand vor einem Formular. */
export const WOCHENSTRUKTUR_FRIST_MS = 20_000;

const PAAR_ROLLEN = ["schluessel", "grundlage", "athletik"] as const;

export const WOCHENSTRUKTUR_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ruhetage", "keineDoppelAn", "nieVormittagsAn", "doppeltage"],
  properties: {
    ruhetage: {
      type: "array",
      description: "Wochentage, die der Athlet AUSDRUECKLICH immer frei haben will ('Mo und Fr Ruhetag'). Sonst leer.",
      items: { type: "string", enum: [...WOCHENTAGE] },
    },
    keineDoppelAn: {
      type: "array",
      description: "Wochentage mit hoechstens EINER Einheit ('Di bis Do keine Doppeleinheiten'). Sonst leer.",
      items: { type: "string", enum: [...WOCHENTAGE] },
    },
    nieVormittagsAn: {
      type: "array",
      description: "Wochentage, an denen er vor 12 Uhr nicht trainieren kann ('morgens Di-Fr geht nicht, Arbeit ab 7'). Sonst leer.",
      items: { type: "string", enum: [...WOCHENTAGE] },
    },
    doppeltage: {
      type: "array",
      description: "Wochentage mit ZWEI fest vereinbarten Einheiten ('Di und Do morgens Lauf, abends Kraft'). Sonst leer.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["tag", "am", "pm"],
        properties: {
          tag: { type: "string", enum: [...WOCHENTAGE] },
          am: { type: "string", enum: [...PAAR_ROLLEN], description: "Morgens: athletik = Kraft/Maximalkraft/Gym, schluessel = Intervalle/Schwelle, grundlage = locker" },
          pm: { type: "string", enum: [...PAAR_ROLLEN], description: "Abends: athletik = Kraft/Maximalkraft/Gym, schluessel = Intervalle/Schwelle, grundlage = locker" },
        },
      },
    },
  },
} as const;

const SYSTEM_TEXT =
  "Du liest aus dem Text eines Athleten NUR seine ausdruecklich festen Wochen-Abmachungen fuer den Trainingsplan heraus: feste Ruhetage, Tage mit hoechstens einer Einheit, Tage ohne Training am Vormittag, Tage mit zwei festen Einheiten. " +
  "Nur was er als FEST sagt ('immer', 'nie', 'jeden', 'fix', 'kann nicht', 'nur') — nicht 'meistens', 'wenn moeglich', 'diese Woche', nicht ein einzelnes Datum. " +
  "'Di bis Do' heisst Di, Mi, Do. Bei einem Doppeltag die Rolle je Haelfte: Kraft, Maximalkraft, Gym, Athletik, Stabi = 'athletik'; Intervalle, Schwelle, Tempo, Sub-Schwelle = 'schluessel'; lockerer Lauf, Ausfahrt, Grundlage, Z2 = 'grundlage'. " +
  "Nichts dazuerfinden; steht nichts davon im Text, bleiben alle Listen leer.";

export type Wochenstruktur = {
  ruhetage: Wochentag[];
  keineDoppelAn: Wochentag[];
  nieVormittagsAn: Wochentag[];
  doppeltage: { tag: Wochentag; am: SkelettRolle; pm: SkelettRolle }[];
};

// Kuerzel nur gross geschrieben ("Di", nicht "di"), sonst traefe "so" fast
// jeden deutschen Satz.
const TAG_KUERZEL = /\b(Mo|Di|Mi|Do|Fr|Sa|So)\b/;
const TAG_NAME = /\b(montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonntags?|wochenende|werktags?|unter der woche)\b/i;
const STRUKTUR_WORT = /\b(ruhetag|frei|doppel|zwei einheiten|morgens|vormittags?|frueh|früh|abends|nachmittags?|nie|kein|keine|nur|immer|jeden|fix)/i;

/** Lohnt der Aufruf? Nur wenn der Text Wochentage UND ein Struktur-Wort nennt. */
export function nenntWochenstruktur(text: string): boolean {
  return (TAG_KUERZEL.test(text) || TAG_NAME.test(text)) && STRUKTUR_WORT.test(text);
}

function tage(v: unknown): Wochentag[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((t): t is Wochentag => typeof t === "string" && (WOCHENTAGE as readonly string[]).includes(t)))];
}

/** Die Modellantwort pruefen — null, wenn nichts Verwertbares darin steht. */
export function pruefeWochenstruktur(roh: unknown): Wochenstruktur | null {
  if (!roh || typeof roh !== "object") return null;
  const r = roh as Record<string, unknown>;
  const doppeltage: Wochenstruktur["doppeltage"] = [];
  for (const d of Array.isArray(r.doppeltage) ? r.doppeltage : []) {
    if (!d || typeof d !== "object") continue;
    const o = d as Record<string, unknown>;
    const rolle = (x: unknown): SkelettRolle | null => (typeof x === "string" && (PAAR_ROLLEN as readonly string[]).includes(x) ? (x as SkelettRolle) : null);
    const tag = tage([o.tag])[0];
    const am = rolle(o.am);
    const pm = rolle(o.pm);
    if (tag && am && pm && !doppeltage.some((x) => x.tag === tag)) doppeltage.push({ tag, am, pm });
  }
  const w: Wochenstruktur = {
    ruhetage: tage(r.ruhetage),
    keineDoppelAn: tage(r.keineDoppelAn),
    nieVormittagsAn: tage(r.nieVormittagsAn),
    doppeltage,
  };
  // Ein Ruhetag ist kein Doppeltag — was beides ist, hat das Modell
  // missverstanden; dann gilt keins von beiden.
  const beides = new Set(w.ruhetage.filter((t) => w.doppeltage.some((d) => d.tag === t)));
  w.ruhetage = w.ruhetage.filter((t) => !beides.has(t));
  w.doppeltage = w.doppeltage.filter((d) => !beides.has(d.tag));
  // Wer an einem Tag zwei Einheiten vereinbart, hat dort keine Doppel-Sperre.
  w.keineDoppelAn = w.keineDoppelAn.filter((t) => !w.doppeltage.some((d) => d.tag === t));
  const leer = !w.ruhetage.length && !w.keineDoppelAn.length && !w.nieVormittagsAn.length && !w.doppeltage.length;
  return leer ? null : w;
}

/** Die Struktur ins bestehende Skelett — Teil-Aenderung wie im Werkzeug. */
export function wendeWochenstrukturAn(alt: TrainingSkeleton | null, w: Wochenstruktur, wortlaut: string): TrainingSkeleton | null {
  const patch: SkelettEintrag[] = [
    ...w.ruhetage.map((tag) => ({ tag, rolle: "ruhe" as const })),
    ...w.doppeltage.flatMap((d) => [
      { tag: d.tag, slot: "am" as const, rolle: d.am },
      { tag: d.tag, slot: "pm" as const, rolle: d.pm },
    ]),
  ];
  const ausschluesse: SkelettAusschluss[] = [
    ...w.keineDoppelAn.map((tag) => ({ tag, was: "doppel" as const })),
    ...w.nieVormittagsAn.map((tag) => ({ tag, was: "vormittag" as const })),
  ];
  return mergeSkelett(alt, patch, [], { quelle: "profil", ausschluesse, wortlaut: wortlaut.slice(0, 300) });
}

/** "Ruhetage Mo, Fr; hoechstens eine Einheit Di, Mi; …" — fuer Rueckmeldung und Log. */
export function wochenstrukturSatz(w: Wochenstruktur): string {
  return [
    w.ruhetage.length ? `Ruhetage ${w.ruhetage.join(", ")}` : "",
    w.doppeltage.length ? `Doppeltage ${w.doppeltage.map((d) => d.tag).join(", ")}` : "",
    w.keineDoppelAn.length ? `höchstens eine Einheit ${w.keineDoppelAn.join(", ")}` : "",
    w.nieVormittagsAn.length ? `nie vormittags ${w.nieVormittagsAn.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
}

/** Der Modellaufruf. Gibt null zurueck, wenn nichts gefunden oder etwas schiefging — wirft nie. */
export async function erkenneWochenstruktur(userId: string, text: string): Promise<Wochenstruktur | null> {
  try {
    // Dieselbe interne Umform-Aufgabe wie die Zerlegung der Einrichtung.
    const routing = await routeFuerAthlet(userId, "profile_update", undefined, { fremdErlaubt: true });
    if (!schluesselVorhanden(routing.model)) return null;
    const abbruch = new AbortController();
    const timer = setTimeout(() => abbruch.abort(), WOCHENSTRUKTUR_FRIST_MS);
    try {
      const antwort = await strukturierterAufruf({
        userId,
        label: "wochenstruktur",
        notwendig: true,
        herkunft: routing.grund,
        model: routing.model,
        maxTokens: Math.max(routing.maxTokens, 1500),
        thinking: routing.thinking,
        ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
        system: SYSTEM_TEXT,
        schema: WOCHENSTRUKTUR_SCHEMA as unknown as Record<string, unknown>,
        inhalt: [{ art: "text", text: text.slice(0, 4000) }],
        signal: abbruch.signal,
      });
      if (antwort.stopReason === "max_tokens") return null;
      return pruefeWochenstruktur(JSON.parse(antwort.text || "{}"));
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.error(`erkenneWochenstruktur(${userId}):`, err);
    return null;
  }
}

/**
 * Text lesen und, wenn er feste Struktur nennt, ins Skelett schreiben.
 * Liefert den Satz fuer die Rueckmeldung — oder null, wenn nichts zu tun war.
 * Die Datenbank kommt ueber Parameter, damit der Ablauf ohne sie pruefbar ist.
 */
export async function uebernimmWochenstruktur(
  userId: string,
  text: string,
  deps: {
    erkenne?: (userId: string, text: string) => Promise<Wochenstruktur | null>;
    lese: () => Promise<TrainingSkeleton | null>;
    schreibe: (s: TrainingSkeleton | null) => Promise<void>;
  },
): Promise<string | null> {
  // Nur ein Text, der Wochentage UND Struktur-Woerter nennt, kostet einen
  // Aufruf — eine Notiz ueber eine Knieoperation nicht.
  if (!nenntWochenstruktur(text)) return null;
  try {
    const w = await (deps.erkenne ?? erkenneWochenstruktur)(userId, text);
    if (!w) return null;
    const alt = await deps.lese();
    const neu = wendeWochenstrukturAn(alt, w, text.trim());
    if (JSON.stringify([neu?.eintraege, neu?.ausschluesse]) === JSON.stringify([alt?.eintraege, alt?.ausschluesse])) return null;
    await deps.schreibe(neu);
    return wochenstrukturSatz(w);
  } catch (err) {
    console.error(`uebernimmWochenstruktur(${userId}):`, err);
    return null;
  }
}
