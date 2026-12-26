// Was an WhatsApp geht: Text, Antwort-Knoepfe, die Skala nach dem Training
// und die Morgen-Karte — gebaut aus den Markern der Nachricht
// (lib/chatMarker.ts). Rein: kein Netz, keine Datenbank.
//
// ── WARUM ─────────────────────────────────────────────────────────────────
// Bis zum 26.09.2026 schrieb WhatsApp alle Marker als Text aus
// (strippeMarker): «Ja, montags · Nein, danke» zum Abtippen, die Skala als
// Satz. Telegram hat seit dem 25.09. Knoepfe (lib/telegramTasten.ts), und was
// der Coach dort anbietet, soll hier genauso tippbar sein.
//
// ── WHATSAPPS GRENZEN, UND WAS DARAUS FOLGT ───────────────────────────────
// Antwort-Knoepfe: hoechstens drei, Titel hoechstens 20 Zeichen, Text darueber
//   hoechstens 1024 Zeichen.
// Auswahlliste: hoechstens zehn Zeilen, Titel 24 Zeichen, Text 4096.
// Passt eine Antwort in keines von beiden, bleibt sie als Zeile zum Abtippen
// stehen — wie bisher. Kuerzen waere schlimmer: ein abgeschnittener Titel
// kaeme beim Tipp abgeschnitten als Antwort zurueck.
//
// ── WAS IN DER KENNUNG STEHT ──────────────────────────────────────────────
// Dieselben Formen wie bei Telegram (leseTastenDaten), damit EIN Leser reicht:
//   a:<n>~<sekunden>    Antwort Nummer n; dahinter, wann die Frage rausging —
//                       Telegram liefert das mit der Nachricht, WhatsApp nicht,
//                       und ohne das liesse sich eine ueberholte Frage nicht
//                       erkennen (die Regel vom Web-Chat).
//   r:<uuid>:<1..10>    das Empfinden fuer diese Einheit
//   m:<datum>:<ziffern> die Morgen-Karte, der Fortschritt steht in der Kennung
//   ap:<r|j|n>          die Abo-Pause: aktivieren anbieten, ja, abbrechen
// Der TEXT der Antwort kommt beim Tipp als Titel zurueck — kein Zustand bei uns.

import { ABO_AKTIVIEREN_PFAD, leseMarker, markerAlsText, type Antwortchip } from "./chatMarker";
import { fuerAthleten } from "./ausgabeFilter";
import { teileText } from "./textFormat";
import { RPE_HINWEIS, RPE_MAX, RPE_MIN, rpeWort } from "./rpeSkala";
import { MORGEN_KARTE, type MorgenKartenSchluessel } from "./morgenCheck";
import { leseTastenDaten, morgenFrage, nachfrageKennungen, nachfrageText, type TastenDaten } from "./telegramTasten";
import type { Knopf, ListenZeile } from "./whatsappApi";

/** Ein rohes Stueck darf so lang sein; die Uebersetzung (zuWhatsApp) macht es nur kuerzer. */
export const WHATSAPP_ROH_MAX = 3900;
export const MAX_KNOEPFE = 3;
export const KNOPF_TITEL_MAX = 20;
export const KNOEPFE_TEXT_MAX = 1024;
export const MAX_LISTE = 10;
export const LISTE_TITEL_MAX = 24;
export const LISTE_TEXT_MAX = 4096;
/** Steht ueber den Knoepfen, wenn der Text selbst zu lang dafuer ist. */
export const ANTWORT_TEXT = "Deine Antwort:";

export type Antworten = { art: "knoepfe" | "liste"; optionen: string[] };

export type WhatsAppFassung = {
  /** Der Text in Stuecken, roh (noch mit **Auszeichnung**). Kann leer sein. */
  stuecke: string[];
  /** Antwort-Knoepfe oder -Liste unter dem LETZTEN Stueck — oder null. */
  antworten: Antworten | null;
  /** Falls WhatsApp die Knoepfe ablehnt: die Antworten als Zeile, wie bisher. */
  antwortenAlsText: string;
  /** Die Einheit, nach deren Empfinden gefragt wird — die Skala kommt als eigene Liste. */
  rpe: string | null;
  /** Fuer diesen Tag folgt die Morgen-Karte als eigene Liste. */
  morgenDatum: string | null;
  /**
   * Die automatische Antwort waehrend einer Abo-Pause: das LETZTE Stueck traegt
   * den Knopf „Abo aktivieren“ (lib/aboPause.ts). `aboAlsText` ist der
   * Rueckfall, wenn WhatsApp den Knopf ablehnt.
   */
  aboKnopf: boolean;
  aboAlsText: string;
};

/** Die Beschriftung des Pause-Knopfs — WhatsApp erlaubt hoechstens 20 Zeichen. */
export const ABO_KNOPF_TITEL = "Abo aktivieren";

function antwortenFuer(chips: Antwortchip[]): Antworten | null {
  const optionen = chips.map((c) => c.text);
  if (optionen.length === 0) return null;
  if (optionen.length <= MAX_KNOEPFE && optionen.every((o) => o.length <= KNOPF_TITEL_MAX)) return { art: "knoepfe", optionen };
  if (optionen.length <= MAX_LISTE && optionen.every((o) => o.length <= LISTE_TITEL_MAX)) return { art: "liste", optionen };
  return null;
}

/** Die Nachricht, zerlegt in das, was WhatsApp bekommt. */
export function whatsappFassung(roh: string, appUrl: string): WhatsAppFassung {
  // Wie bei Telegram: hier laeuft jede Nachricht durch, also auch der Filter
  // gegen Verweise auf die internen Grundlagen und gegen Namen aus dem Code
  // (lib/ausgabeFilter.ts).
  const m = leseMarker(fuerAthleten(roh));
  const antworten = antwortenFuer(m.chips);
  // Skala und Morgen-Karte kommen als eigene Nachrichten — ihre Frage gehoert
  // nicht zusaetzlich ausgeschrieben unter den Text. Genauso die Antworten,
  // wenn sie Knoepfe werden.
  const zusatz = markerAlsText({ ...m, chips: antworten ? [] : m.chips, rpe: null, morgenCheck: null, aboAktivieren: false }, appUrl);
  const text = zusatz.length > 0 ? `${m.text}\n\n${zusatz.join("\n")}`.trim() : m.text;
  return {
    stuecke: text.trim() ? teileText(text, WHATSAPP_ROH_MAX) : [],
    antworten,
    antwortenAlsText: m.chips.map((c) => c.text).join(" · "),
    rpe: m.rpe,
    morgenDatum: m.morgenCheck,
    aboKnopf: m.aboAktivieren,
    aboAlsText: m.aboAktivieren ? `Abo wieder aktivieren: ${appUrl}${ABO_AKTIVIEREN_PFAD}` : "",
  };
}

/** Die Knoepfe unter dem Satz, was das Aktivieren kostet (dieselben Kennungen wie bei Telegram). */
export const ABO_BESTAETIGUNG_KNOEPFE: Knopf[] = [
  { id: "ap:j", titel: "Ja, aktivieren" },
  { id: "ap:n", titel: "Abbrechen" },
];

/** Die Knoepfe bzw. Zeilen fuer die Antworten — mit der Sendezeit in der Kennung. */
export function antwortKnoepfe(a: Antworten, gesendetSek: number): Knopf[] {
  return a.optionen.map((titel, i) => ({ id: `a:${i}~${gesendetSek}`, titel }));
}

export const RPE_TEXT = `Wie anstrengend war es?\n${RPE_HINWEIS}`;
export const RPE_KNOPF = "Empfinden wählen";

/** Die Skala 1–10 als Liste — genau zehn Zeilen, WhatsApps Hoechstzahl. */
export function rpeZeilen(activityId: string): ListenZeile[] {
  const zeilen: ListenZeile[] = [];
  for (let wert = RPE_MIN; wert <= RPE_MAX; wert++) zeilen.push({ id: `r:${activityId}:${wert}`, titel: String(wert), beschreibung: rpeWort(wert) });
  return zeilen;
}

export const MORGEN_KNOPF = "Wert wählen";

/** Die Beschriftung der Enden einer Skala: "1 = keiner · 5 = stark" → {1: "keiner", 5: "stark"}. */
function skalaEnden(skala: string): Record<number, string> {
  const enden: Record<number, string> = {};
  for (const teil of skala.split("·")) {
    const t = /^\s*(\d+)\s*=\s*(.+?)\s*$/.exec(teil);
    if (t) enden[Number(t[1])] = t[2];
  }
  return enden;
}

/** Der naechste Schritt der Morgen-Karte: der Text und fuenf Zeilen. */
export function morgenSchritt(datum: string, werte: number[]): { text: string; zeilen: ListenZeile[] } {
  const k = MORGEN_KARTE[werte.length];
  const enden = skalaEnden(k.skala);
  const bisher = werte.join("");
  return {
    text: morgenFrage(werte),
    zeilen: Array.from({ length: 5 }, (_, i) => ({
      id: `m:${datum}:${bisher}${i + 1}`,
      titel: String(i + 1),
      ...(enden[i + 1] ? { beschreibung: enden[i + 1] } : {}),
    })),
  };
}

/** Eine Zahl passt nicht zum Rest (R-130): die Rueckfrage, wieder als Liste mit fuenf Zeilen. */
export function nachfrageSchritt(datum: string, feld: MorgenKartenSchluessel): { text: string; zeilen: ListenZeile[] } {
  const enden = skalaEnden(MORGEN_KARTE.find((k) => k.schluessel === feld)?.skala ?? "");
  return {
    text: nachfrageText(feld),
    zeilen: nachfrageKennungen(datum, feld).map((id, i) => ({ id, titel: String(i + 1), ...(enden[i + 1] ? { beschreibung: enden[i + 1] } : {}) })),
  };
}

/** Was eine Knopf- oder Listen-Antwort meldet: die Daten und — bei Antworten — die Sendezeit. */
export type WhatsAppTippDaten = { daten: TastenDaten; gesendetSek: number | null };

export function leseWhatsAppTipp(id: string | undefined): WhatsAppTippDaten | null {
  if (!id) return null;
  const antwort = /^(a:\d{1,2})~(\d{9,11})$/.exec(id);
  if (antwort) {
    const daten = leseTastenDaten(antwort[1]);
    return daten ? { daten, gesendetSek: Number(antwort[2]) } : null;
  }
  const daten = leseTastenDaten(id);
  // Eine Antwort OHNE Sendezeit stammt nicht von uns — wir setzen sie immer.
  if (!daten || daten.art === "antwort") return null;
  return { daten, gesendetSek: null };
}
