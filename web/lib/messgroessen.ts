// Die Messgroessen aus dem Auftrag «Gespraech und Glaubwuerdigkeit» (24.12.2026), je Kalenderwoche.
//
// Ein Paket gilt erst als fertig, wenn seine Messgroesse eine Woche lang am Ziel liegt. Diese Datei
// zaehlt, was hinausging. Erkannt wird mit denselben Regeln, mit denen der Coach vor dem Senden prueft,
// damit Messung und Pruefung nie zwei verschiedene Dinge meinen.
//
// Zwei Groessen lassen sich am fertigen Text nicht zaehlen (Zusage ohne Datensatz, Plan ohne Lesen):
// dafuer zaehlt lib/aussagenPruefung.ts vor dem Senden mit (AussagenZahlen, lib/heartbeat.ts).
//
// Rein, ohne Datenbank: geladen wird in lib/messgroessenLaden.ts, gezeigt auf /admin/technik.

import { nachtwerteIm } from "./engines/besprochen";
import { saetzeMitStelle } from "./engines/aussagen";
import { endeVon, gesperrteFragen, type TorEinheit } from "./engines/frageTor";
import { BESCHWERDE_FELD, KRANK_FELD, MORGEN_FELD, SCHLAF_FELD, klar, ohneMarker, stelltFrage, teilfragen } from "./engines/fragen";
import { bietetAn } from "./engines/gespraechsFaden";
import { gleicheStelle } from "./koerperRegion";
import type { AussagenZahlen } from "./heartbeat";
import { nachtUrteilImText, sagtNachtFehlt } from "./nachtImText";
import { shiftIsoDate, wochenMontag, zeitzoneOderZurich } from "./time";
import { fragtNachUhrwert, uhrwertIm } from "./uhrwerte";

export type MessNachricht = { userId: string; role: string; content: string; createdAt: Date };
/** Eine verschickte Morgennachricht (sent_notifications), `tag` in der Zeit des Athleten. */
export type MessBericht = { userId: string; tag: string; am: Date };
/** Was heute zu einem Tag gespeichert ist, eine Zeile je Quelle. */
export type MessNacht = { userId: string; date: string; sleepHours: number | null; hrv: number | null; restingHr: number | null };
export type MessEinheit = TorEinheit & { userId: string };

export type MessId = "nachfassen" | "daumen" | "nacht" | "puls" | "uhrwerte" | "doppelt" | "zusage" | "plan" | "zurueck" | "nachrichten";
export type Treffer = { id: MessId; userId: string; am: Date };

/** `null`: das Ziel ist keine Null, sondern eine Richtung. */
export const MESSGROESSEN: readonly { id: MessId; titel: string; ziel: string; hoechstens: number | null; was: string }[] = [
  { id: "nachfassen", titel: "Athlet muss nachfassen", ziel: "höchstens 1 im Monat je Athlet", hoechstens: null, was: "«ich meine …», «hab gefragt», ein «nein», das keine Frage beantwortet" },
  { id: "daumen", titel: "«👍» nach einer Frage oder einem Angebot", ziel: "0", hoechstens: 0, was: "die Sofort-Antwort, obwohl der Coach gerade etwas gefragt oder angeboten hatte" },
  { id: "nacht", titel: "Morgenbericht urteilt über eine unvollständige Nacht", ziel: "0", hoechstens: 0, was: "er sagt, dass die Nacht fehlt, und urteilt trotzdem, oder Schlaf und HRV sind heute anders gespeichert als im Bericht" },
  { id: "puls", titel: "Ruhepuls im Morgenbericht zu hoch", ziel: "keines vereinbart", hoechstens: null, was: "mindestens 3 Schläge über dem Wert am Ende des Tages: am Morgen ist er vorläufig" },
  { id: "uhrwerte", titel: "Gerätewerte ohne Frage", ziel: "0", hoechstens: 0, was: "Bereitschaft, Körper-Akku oder Erholungsstunden, nach denen niemand gefragt hat" },
  { id: "doppelt", titel: "Dieselbe Zustandsfrage zweimal am Tag", ziel: "0", hoechstens: 0, was: "Beschwerde, Krankheit, Schlaf oder Morgenwerte. Eine zweite Frage nach einer neuen Belastung oder im Gespräch darüber zählt nicht" },
  { id: "zusage", titel: "Zusage ohne gespeicherten Datensatz", ziel: "0", hoechstens: 0, was: "ging hinaus, weil der Stand nicht lesbar war. In Klammern: im Entwurf erkannt und aufgehalten" },
  { id: "plan", titel: "«Steht im Plan / auf der Uhr», ohne nachzusehen", ziel: "0", hoechstens: 0, was: "ging hinaus, weil der Plan nicht lesbar war. In Klammern: im Entwurf falsch und aufgehalten" },
  { id: "zurueck", titel: "Coach nimmt eine Aussage zurück", ziel: "sinkend", hoechstens: null, was: "«mein Fehler», «du hast recht», «ich lag falsch»" },
  { id: "nachrichten", titel: "Nachrichten der Athleten", ziel: "steigend", hoechstens: null, was: "alles, was sie dem Coach schreiben. In Klammern: je Athlet, der in dieser Woche schrieb" },
];

/** Er muss sich erklaeren: der Coach hat ihn nicht verstanden. */
const NACHFASSEN =
  /\bich mein(?:e|te)\b|\bhabe? (?:ich )?(?:(?:dich|dir|doch|ja|eben|gerade|schon|bereits) )*(?:gefragt|gesagt|geschrieben)\b|\bverstehst (?:du )?mich (?:nicht|falsch)\b|\bfalsch verstanden\b/;
/** Ein blosses «nein» und «nein, das passt» widersprechen nicht. «Noe» ist auch ein Name. */
const WIDERSPRUCH = /^(?:nein|nei|ne)\b(?!\W*$)(?!\W*(?:(?:nein|nei|ne)\W+)?(?:danke|passt|alles gut|ist gut|schon gut|so schlimm|das (?:passt|ist gut|geht)))/;

const ZURUECK =
  /\bmein fehler\b|\bfehler war meiner\b|\bdu hast (?:\w+ )?recht\b|\bhast du (?:\w+ )?recht\b|\b(?:da )?lag ich (?:falsch|daneben)\b|\bich lag (?:falsch|daneben)\b|\bdas war falsch\b|\bnehme (?:das|es) zurueck\b|\bmich (?:im \w+ )?(?:vertan|geirrt|verrechnet)\b|\b(?:korrektur zu|kurze korrektur|kleine korrektur|noch eine korrektur)\b/;

/** So lange nach seiner Nachricht gilt die des Coachs als Antwort darauf, auch die zweite. */
const ANTWORT_MS = 10 * 60_000;
/** Der Bericht steht im Verlauf, kurz bevor der Versand bestaetigt ist. */
const VERSAND_MS = 3 * 60_000;
const FOTO = /📎|\(Foto ohne Text/;
const ZONE = zeitzoneOderZurich(null);
/** Einmal gebaut: der Formatierer selbst ist teuer, und hier laufen Tausende Zeitpunkte durch. */
const TAG = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
export const tagVon = (d: Date): string => TAG.format(d);
const ZUSTAND: ReadonlySet<string> = new Set([BESCHWERDE_FELD, KRANK_FELD, SCHLAF_FELD, MORGEN_FELD]);

const weicht = (wert: string | undefined, gespeichert: readonly number[], ab: (g: number) => number): boolean =>
  wert != null && gespeichert.length > 0 && gespeichert.every((g) => Math.abs(Number(wert) - g) >= ab(g));

function imGespraech(ns: readonly MessNachricht[], einheiten: readonly TorEinheit[], melde: (id: MessId, n: MessNachricht) => void): void {
  /** Der laufende Tag: ab welcher Nachricht, und wonach der Coach schon gefragt hat. */
  let tag = "";
  let ab = 0;
  let gefragt: { feld: string; text: string; am: number }[] = [];
  let vomCoach: MessNachricht | null = null;
  /** Was er zuletzt schrieb, in einer oder mehreren Nachrichten nacheinander. */
  let seine: MessNachricht[] = [];
  for (const [i, n] of ns.entries()) {
    const t = klar(ohneMarker(n.content));
    const heute = tagVon(n.createdAt);
    if (heute !== tag) [tag, ab, gefragt] = [heute, i, []];
    if (n.role === "user") {
      melde("nachrichten", n);
      if (ns[i - 1]?.role === "assistant" && (NACHFASSEN.test(t) || (WIDERSPRUCH.test(t) && !stelltFrage(ns[i - 1].content)))) melde("nachfassen", n);
      seine = ns[i - 1]?.role === "user" ? [...seine, n] : [n];
      continue;
    }
    if (n.content.trim() === "👍") {
      if (vomCoach && (stelltFrage(vomCoach.content) || bietetAn(vomCoach.content))) melde("daumen", n);
      continue;
    }
    const jetzt = n.createdAt.getTime();
    const schrieb = seine.at(-1)?.createdAt.getTime() ?? -Infinity;
    const frage = jetzt - schrieb <= ANTWORT_MS ? seine.map((s) => s.content).join("\n") : "";
    if (saetzeMitStelle(n.content).some((s) => uhrwertIm(s.satz)) && !fragtNachUhrwert(frage, vomCoach?.content ?? "", FOTO.test(frage))) melde("uhrwerte", n);
    if (ZURUECK.test(t)) melde("zurueck", n);

    const fragen = teilfragen(n.content).flatMap((f) => (f.feld != null && ZUSTAND.has(f.feld) ? [{ feld: f.feld, text: f.text, am: jetzt }] : []));
    const schon = gefragt.filter((g) => fragen.some((f) => g.feld === f.feld && gleicheStelle(g.text, f.text) !== false));
    if (schon.length > 0) {
      // Ob die zweite Frage erlaubt war, sagt das Frage-Tor selbst. Ohne die Beschwerden von damals zaehlt jede Einheit als Belastung.
      // Neu fragen durfte er nur nach einer Einheit, die da schon zu Ende war: von heute, oder von gestern am Morgen danach.
      const vorher = einheiten.filter((e) => e.date <= heute && e.date >= shiftIsoDate(heute, -1) && endeVon(e, ZONE, jetzt) < jetzt);
      const stand = { zeilen: ns.slice(ab, i), einheiten: vorher, beschwerden: null, zone: ZONE };
      // Fragt er zweimal hintereinander, ohne dass etwas dazwischen kam, ist die zweite Frage keine Antwort.
      const aktuell = schon.some((g) => g.am > schrieb) ? null : frage || null;
      if (gesperrteFragen(n.content, stand, n.createdAt, { aktuell }).some((g) => g.feld != null && ZUSTAND.has(g.feld))) melde("doppelt", n);
    }
    gefragt.push(...fragen);
    vomCoach = n;
  }
}

function imBericht(text: string, tage: readonly MessNacht[]): ("nacht" | "puls")[] {
  const werte = nachtwerteIm(text);
  const erster = (art: string): string | undefined => werte.find((w) => w.art === art)?.wert;
  const da = (feld: "sleepHours" | "hrv" | "restingHr"): number[] => tage.map((t) => t[feld]).filter((x) => x != null);
  const out: ("nacht" | "puls")[] = [];
  if ((!erster("schlaf") && sagtNachtFehlt(text) && nachtUrteilImText(text).length > 0) || weicht(erster("schlaf"), da("sleepHours"), () => 0.5) || weicht(erster("hrv"), da("hrv"), (g) => Math.max(5, g / 10))) out.push("nacht");
  const puls = Number(erster("ruhepuls") ?? NaN);
  if (da("restingHr").length > 0 && da("restingHr").every((g) => puls - g >= 3)) out.push("puls");
  return out;
}

/** Alles, was gezaehlt wird, einzeln: so laesst sich nachsehen, bei wem und wann. */
export function messTreffer(nachrichten: readonly MessNachricht[], berichte: readonly MessBericht[] = [], naechte: readonly MessNacht[] = [], einheiten: readonly MessEinheit[] = []): Treffer[] {
  const out: Treffer[] = [];
  const je = new Map<string, MessNachricht[]>();
  for (const n of [...nachrichten].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) (je.get(n.userId) ?? je.set(n.userId, []).get(n.userId)!).push(n);
  for (const [userId, ns] of je) imGespraech(ns, einheiten.filter((e) => e.userId === userId), (id, n) => out.push({ id, userId, am: n.createdAt }));
  for (const b of berichte) {
    const text = je.get(b.userId)?.findLast((n) => n.role === "assistant" && n.createdAt.getTime() <= b.am.getTime() + 5000 && n.createdAt.getTime() >= b.am.getTime() - VERSAND_MS);
    if (text) for (const id of imBericht(text.content, naechte.filter((t) => t.userId === b.userId && t.date === b.tag))) out.push({ id, userId: b.userId, am: b.am });
  }
  return out;
}

/** Die Montage der letzten `n` Wochen, die laufende zuletzt. */
export const messWochen = (heute: string, n: number): string[] => Array.from({ length: n }, (_, i) => shiftIsoDate(wochenMontag(heute), -7 * (n - 1 - i)));

// ── DIE KARTE ───────────────────────────────────────────────────────────────

/** `ton` nur, wo das Ziel eine Null ist: eine ganze Woche ohne Treffer ist am Ziel. */
export type MessFeld = { text: string; ton?: "gut" | "schlecht" };
export type MessZeile = (typeof MESSGROESSEN)[number] & { je: MessFeld[] };

/** Je Groesse eine Zeile, je Woche ein Feld. Die letzte Woche laeuft noch. */
export function messZeilen(treffer: readonly Treffer[], wochen: readonly string[], gezaehlt: ReadonlyMap<string, AussagenZahlen> = new Map()): MessZeile[] {
  const jeWoche = new Map(wochen.map((w) => [w, [] as Treffer[]]));
  for (const t of treffer) jeWoche.get(wochenMontag(tagVon(t.am)))?.push(t);
  // Vor der ersten Zeile lief der Zaehler nicht. Danach heisst eine fehlende Zeile: nichts gefunden.
  const start = [...gezaehlt.keys()].sort()[0];
  return MESSGROESSEN.map((m) => ({
    ...m,
    je: wochen.map((w, i): MessFeld => {
      const hier = jeWoche.get(w)!.filter((t) => t.id === m.id);
      let n = hier.length;
      let dazu = "";
      if (m.id === "zusage" || m.id === "plan") {
        if (start === undefined || w < start) return { text: "–" };
        const z = gezaehlt.get(w) ?? {};
        n = (m.id === "zusage" ? z.zusageUngeprueft : z.planUngeprueft) ?? 0;
        dazu = ` (${z[m.id] ?? 0})`;
      } else if (m.id === "nachrichten" && n > 0) dazu = ` (${Math.round(n / new Set(hier.map((t) => t.userId)).size)})`;
      const ton = m.hoechstens === null ? undefined : n > m.hoechstens ? "schlecht" : i < wochen.length - 1 ? "gut" : undefined;
      return { text: `${n}${dazu}`, ton };
    }),
  }));
}
