// Die Vorlagen, mit denen der Coach nach 24 Stunden Stille schreiben darf.
//
// WARUM ES SIE BRAUCHT: Meta laesst freien Text nur innerhalb von 24 Stunden
// nach der letzten Nachricht des Athleten zu. Danach nimmt die Schnittstelle
// nur noch vorab gepruefte Vorlagen an (Fehler 131047) — und genau dann
// schreibt der Coach am haeufigsten von sich aus: Morgennachricht nach einer
// stillen Nacht, Rueckmeldung nach dem Training. Gemessen am 26.09.2026: 120
// von 265 Nachrichten aus eigenem Antrieb fielen in den letzten 30 Tagen
// ausserhalb des Fensters.
//
// WARUM EIN ANRISS UND NICHT DER GANZE TEXT: ein Vorlagen-Parameter darf keine
// Zeilenumbrueche enthalten, und der fertige Text hoechstens 1024 Zeichen —
// 55 der 120 Nachrichten waren laenger. Die Vorlage zeigt deshalb den Anfang
// und einen Knopf; ein Tipp darauf oeffnet das Fenster, und der ganze Text
// folgt gratis (lib/whatsappFenster.ts haelt ihn bis dahin).
//
// Der Text steht HIER und nirgends sonst: /admin/whatsapp reicht genau diese
// Definition bei Meta ein, und lib/whatsappVersand.ts schickt genau diese
// Namen und Parameter. Ein von Hand in Metas Editor getippter Text liefe
// irgendwann auseinander.

import { leseMarker } from "./chatMarker";
import { OHNE_MODELL } from "./garminNennung";
import { entferneFormat } from "./textFormat";

export const VORLAGE_SPRACHE = "de";
export const KNOPF_GANZE_NACHRICHT = "Ganze Nachricht";

/** Mit Vorschau: ein Parameter, der Anfang der Nachricht. */
export const VORLAGE_LANG = "coach_nachricht";
/** Rueckfall ohne Parameter — falls Meta die lange ablehnt oder (noch) nicht freigibt. */
export const VORLAGE_KURZ = "coach_nachricht_kurz";

const BEISPIEL_ANRISS = "Gut geschlafen, die HRV liegt im Normalbereich. Heute passt der lockere Dauerlauf …";

/**
 * Die beiden Vorlagen, wie Meta sie beim Einreichen erwartet.
 *
 * Kategorie UTILITY: die Nachricht gehoert zum Abo des Athleten und kommt,
 * weil er sie beim Verknuepfen eingeschaltet hat. Stuft Meta sie trotzdem als
 * MARKETING ein, funktioniert sie weiter und kostet 0.049 statt 0.0142 €.
 * Die Kosten verbucht der Eingang nach Metas eigener Einstufung
 * (lib/whatsappKosten.ts) — nicht nach dieser Angabe hier.
 */
export const VORLAGEN = [
  {
    name: VORLAGE_LANG,
    language: VORLAGE_SPRACHE,
    category: "UTILITY",
    components: [
      {
        type: "BODY",
        // Weder am Anfang noch am Ende ein Parameter — solche Vorlagen lehnt Meta ab.
        text: "Neue Nachricht von deinem Coach: «{{1}}»\n\nTippe auf «Ganze Nachricht», um sie hier zu lesen.",
        example: { body_text: [[BEISPIEL_ANRISS]] },
      },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: KNOPF_GANZE_NACHRICHT }] },
    ],
  },
  {
    name: VORLAGE_KURZ,
    language: VORLAGE_SPRACHE,
    category: "UTILITY",
    components: [
      { type: "BODY", text: "Dein Coach hat dir geschrieben. Tippe auf «Ganze Nachricht», um es hier zu lesen." },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: KNOPF_GANZE_NACHRICHT }] },
    ],
  },
] as const;

export const ANRISS_MAX = 110;

/** Kuerzer als das ist ein Satz als Vorschau zu duenn ("Hey!", "Guten Morgen."). */
const SATZ_MIN = 40;

/**
 * Der Anfang einer Nachricht fuer {{1}}.
 *
 * Metas Regeln fuer einen Parameter: kein Zeilenumbruch, kein Tabulator, nicht
 * mehr als vier Leerzeichen hintereinander, nicht leer. Dazu ohne Marker
 * ([[antworten: …]]) und ohne **Auszeichnung**, die in einer Vorlage roh
 * stuende.
 *
 * Geschnitten wird bevorzugt nach ganzen Saetzen — aber nur, wenn das
 * mindestens SATZ_MIN Zeichen ergibt: ein "Hey!" allein sagt nichts. Sonst an
 * einer Wortgrenze mit Auslassungszeichen. Ein Satzende ist ein [.!?] mit
 * Leerraum dahinter, damit "8.4 km" nicht als Satzende zaehlt.
 *
 * Leer heisst: nichts Lesbares da — dann nimmt der Versand die kurze Vorlage.
 *
 * Stehen Messwerte einer Garmin-Uhr in der Nachricht (lib/coachQuelle.ts), nennt
 * auch die Vorschau sie; zwei lange Geraetenamen naehmen dem Satz den Platz.
 */
export function anriss(roh: string, max = ANRISS_MAX): string {
  const { text: gelesen, quelle } = leseMarker(roh);
  const text = entferneFormat(gelesen)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!text) return "";
  const dazu = quelle ? ` (Daten von ${quelle.length > 30 ? OHNE_MODELL : quelle})` : "";
  return kuerze(text, max - dazu.length) + dazu;
}

function kuerze(text: string, max: number): string {
  if (text.length <= max) return text;
  let satzEnde = 0;
  for (const m of text.matchAll(/[.!?](?=\s|$)/g)) {
    const bis = (m.index ?? 0) + 1;
    if (bis > max) break;
    satzEnde = bis;
  }
  if (satzEnde >= SATZ_MIN) return text.slice(0, satzEnde);
  const schnitt = text.slice(0, max - 1);
  const wortgrenze = schnitt.lastIndexOf(" ");
  return `${(wortgrenze > max / 2 ? schnitt.slice(0, wortgrenze) : schnitt).replace(/[\s,;:–-]+$/u, "")}…`;
}


/**
 * Was im Knopf der Vorlage steht und beim Antippen zurueckkommt: die Kennung
 * der wartenden Nachricht. Das Praefix unterscheidet es von allem, was ein
 * Athlet je selbst schicken koennte.
 */
export const PAYLOAD_PRAEFIX = "n:";
export const payloadFuer = (id: string) => `${PAYLOAD_PRAEFIX}${id}`;
export function idAusPayload(payload: string | undefined): string | null {
  if (!payload?.startsWith(PAYLOAD_PRAEFIX)) return null;
  const id = payload.slice(PAYLOAD_PRAEFIX.length);
  return /^[A-Za-z0-9_-]{6,64}$/.test(id) ? id : null;
}
