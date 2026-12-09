// Die EINMALIGE Frage vor dem naechsten Wochen-Ernaehrungsplan (Entscheid des
// Betreibers, 09.12.2026: «vor dem naechsten Ernaehrungsplan soll jeder kurz
// gefragt werden, wie er es naechste Woche haben moechte» — einmal, jetzt;
// gefragt wird nach der Kochweise und danach, was naechste Woche anders ist).
//
// ── WARUM ───────────────────────────────────────────────────────────────────
// Seit dem 09.12. plant der Essplan ohne Wahl fuers Vorkochen (Meal Prep),
// vorher jeden Abend ein anderes Gericht. Wer den Plan schon bekommt, soll das
// nicht erst am Plan merken, sondern vorher waehlen koennen.
//
// ── ABLAUF ──────────────────────────────────────────────────────────────────
// - Rein hier: wann sie faellig ist, der Text, die Antwort auf die Knoepfe.
// - Gestellt im Cron-Durchgang des Essplans (lib/essplanRunde.ts) ueber
//   lib/athletenMeldung.ts: Telegram, sonst WhatsApp, sonst Mail, immer im Chat.
// - Ein Knopf («Vorkochen», «Jeden Tag frisch») setzt die Kochweise ohne Modell
//   (lib/essplanFrageAntwort.ts, aus Messenger und Web-Chat), wie die
//   Fahrtag-Rueckfrage.
// - Was er frei dazu schreibt, beantwortet der Coach. Er merkt es mit
//   manage_meal_plan (wunsch), und der naechste Plan liest es als <wunsch>
//   (lib/essplanErstellen.ts).
// - Ohne Antwort kommt der Plan wie eingestellt. Niemand wartet auf die Antwort.

import type { ErnaehrungVorlieben, EssplanSpur } from "@/db/schema";
import { anrede, baueMail } from "./mailLayout";
import {
  datumKurz,
  istVersandtag,
  KOCHWEISEN,
  kochweiseVon,
  VERSAND_AB_STUNDE,
  verschiebe,
  wochentagVon,
  type Kochweise,
} from "./essplan";

export const ESSPLAN_FRAGE_KIND = "essplan-frage";
/** Je Konto genau einmal (sent_notifications, eindeutig je kind und Schluessel). */
export const ESSPLAN_FRAGE_SCHLUESSEL = "kochweise-2026-12";
/**
 * Wer sich danach einrichtet, hat «Wie kochst du?» in der Einrichtung gesehen
 * (seit 09.12.2026, kurz nach 12:30 UTC in Produktion) und wird nicht gefragt.
 */
export const ESSPLAN_FRAGE_EINRICHTUNG_VOR = new Date("2026-12-09T13:00:00Z");
/** Am Tag VOR dem Versandtag, tagsueber (Ortszeit): Zeit zum Antworten, bevor der Plan um 8 Uhr entsteht. */
export const ESSPLAN_FRAGE_AB_STUNDE = 10;
export const ESSPLAN_FRAGE_BIS_STUNDE = 20;

export const ESSPLAN_FRAGE_ANTWORTEN = ["Vorkochen", "Jeden Tag frisch"] as const;

export type FrageFaelligkeit = { faellig: true; start: string } | { faellig: false; grund: string };

/** Ist heute die Frage faellig? `start` = der Starttag des Plans, nach dem sie fragt (morgen). */
export function essplanFrageFaellig(p: {
  versandtag: string | null;
  coachIntroCompleted: boolean;
  setupCompletedAt: Date | null;
  heute: string;
  stunde: number;
  spur: EssplanSpur | null;
}): FrageFaelligkeit {
  if (!p.coachIntroCompleted) return { faellig: false, grund: "Einrichtung laeuft noch." };
  if (!istVersandtag(p.versandtag)) return { faellig: false, grund: "Kein Wochenplan eingeschaltet." };
  if (p.spur?.frageAm) return { faellig: false, grund: `Schon gefragt am ${p.spur.frageAm}.` };
  if (p.setupCompletedAt && p.setupCompletedAt.getTime() >= ESSPLAN_FRAGE_EINRICHTUNG_VOR.getTime()) {
    return { faellig: false, grund: "Nach dem 09.12.2026 eingerichtet — die Kochweise stand in der Einrichtung." };
  }
  const morgen = verschiebe(p.heute, 1);
  if (wochentagVon(morgen) !== p.versandtag) return { faellig: false, grund: "Morgen ist nicht der Versandtag." };
  if (p.stunde < ESSPLAN_FRAGE_AB_STUNDE || p.stunde >= ESSPLAN_FRAGE_BIS_STUNDE) {
    return { faellig: false, grund: `Nur zwischen ${ESSPLAN_FRAGE_AB_STUNDE} und ${ESSPLAN_FRAGE_BIS_STUNDE} Uhr.` };
  }
  return { faellig: true, start: morgen };
}

/**
 * Nach welchem Plan gefragt wurde, steht als Marker in der gespeicherten Frage.
 * Setzt nur der Code; die Anzeige nimmt ihn heraus (RE_RESTMARKER), fuer das
 * Modell ohneCodeMarker. Die Knopf-Antwort liest lib/essplanFrageAntwort.ts daran.
 */
export const essplanFrageMarker = (start: string) => `[[essplan-frage: ${start}]]`;

export function essplanFrageMarkerStart(inhalt: string | null | undefined): string | null {
  const m = /\[\[\s*essplan-frage\s*:\s*(\d{4}-\d{2}-\d{2})\s*\]\]/i.exec(inhalt ?? "");
  return m ? m[1] : null;
}

const kochweiseName = (k: Kochweise) => KOCHWEISEN.find((x) => x.id === k)!.name;

/** Was ohne Antwort gilt — mit dem Hinweis, ob er es selbst so gewaehlt hat. */
function ohneAntwortSatz(v: ErnaehrungVorlieben | null | undefined): string {
  const k = kochweiseVon(v);
  return v?.kochweise ? `Ohne Antwort bleibt es bei «${kochweiseName(k)}», wie du es eingestellt hast.` : `Ohne Antwort plane ich mit «${kochweiseName(k)}».`;
}

/** Die Frage, fest formuliert, mit zwei Antwort-Knoepfen. */
export function essplanFrageText(p: { start: string; vorlieben: ErnaehrungVorlieben | null | undefined }): string {
  return [
    `**Morgen (${datumKurz(p.start)}) kommt dein nächster Ernährungsplan**`,
    "",
    "Bevor ich ihn plane, kurz: Wie willst du nächste Woche kochen?",
    "– **Vorkochen** (Meal Prep): höchstens einmal am Tag kochen, mittags isst du Vorgekochtes oder etwas ohne Kochen, mit wenigen Zutaten, die mehrmals vorkommen.",
    "– **Jeden Tag frisch**: mittags und abends frisch, jeden Abend ein anderes Gericht (so waren die Pläne bisher).",
    "",
    "Und ist nächste Woche etwas anders, zum Beispiel Gäste, ein paar Tage weg oder Lust auf etwas Bestimmtes? Schreib es mir, dann plane ich es ein.",
    "",
    ohneAntwortSatz(p.vorlieben),
    "",
    essplanFrageMarker(p.start),
    `[[antworten: ${ESSPLAN_FRAGE_ANTWORTEN.join("|")}]]`,
  ].join("\n");
}

/** Die Frage als Mail — fuer alle ohne Telegram und WhatsApp. Antworten gehen ueber die App. */
export function essplanFrageMail(
  name: string | null,
  p: { start: string; vorlieben: ErnaehrungVorlieben | null | undefined; appUrl: string },
): { betreff: string; text: string; html: string } {
  const betreff = `Dein nächster Ernährungsplan: vorkochen oder jeden Tag frisch?`;
  const inhalt = baueMail({
    titel: betreff,
    vorschau: `Morgen (${datumKurz(p.start)}) kommt dein Plan. Neu kann ich ihn fürs Vorkochen planen.`,
    bloecke: [
      { art: "text", inhalt: `${anrede(name)}, morgen (${datumKurz(p.start)}) kommt dein nächster Ernährungsplan. Bevor ich ihn plane: Wie willst du nächste Woche kochen?` },
      {
        art: "punkte",
        punkte: [
          "**Vorkochen** (Meal Prep): höchstens einmal am Tag kochen, mittags isst du Vorgekochtes oder etwas ohne Kochen, mit wenigen Zutaten, die mehrmals vorkommen.",
          "**Jeden Tag frisch**: mittags und abends frisch, jeden Abend ein anderes Gericht (so waren die Pläne bisher).",
        ],
      },
      { art: "text", inhalt: `${ohneAntwortSatz(p.vorlieben)} Umstellen kannst du es in der App unter Ernährung → «Wie kochst du?».` },
      { art: "knopf", text: "Kochweise wählen", href: `${p.appUrl}/ernaehrung` },
      {
        art: "klein",
        inhalt: "Ist nächste Woche etwas anders, zum Beispiel Gäste, ein paar Tage weg oder Lust auf etwas Bestimmtes? Schreib es mir im Coach-Chat, dann plane ich es ein.",
      },
    ],
    fussnote: "Diese Mail kommt einmal, weil sich der Ernährungsplan ändert. Antworten auf diese Mail erreichen deinen Coach nicht — schreib ihm im Chat.",
  });
  return { betreff, ...inhalt };
}

/** «Vorkochen» → vorkochen, «Jeden Tag frisch» → frisch (auch getippt), sonst null. Satzzeichen und Emoji am Rand zaehlen nicht. */
export function leseKochweiseAntwort(eingang: string): Kochweise | null {
  const t = eingang
    .trim()
    .toLowerCase()
    .replace(/^[^a-zäöü]+|[^a-zäöü)]+$/gu, "")
    .replace(/\s+/g, " ");
  if (["vorkochen", "meal prep", "mealprep", "vorkochen (meal prep)"].includes(t)) return "vorkochen";
  if (["jeden tag frisch", "frisch", "jeden tag frisch kochen", "frisch kochen"].includes(t)) return "frisch";
  return null;
}

/** Die feste Rueckmeldung auf einen Knopf. */
export function kochweiseAntwortText(p: {
  gewaehlt: Kochweise;
  /** Galt das schon vorher? Dann ist ein schon erstellter Plan bereits so geplant. */
  unveraendert: boolean;
  start: string;
  heute: string;
  /** Liegt der Plan fuer `start` schon vor? */
  planDa: boolean;
}): string {
  const erster = `Notiert: «${kochweiseName(p.gewaehlt)}».`;
  if (p.planDa) {
    return p.unveraendert
      ? `${erster} Dein Plan ab ${datumKurz(p.start)} ist schon so geplant.`
      : `${erster} Dein Plan ab ${datumKurz(p.start)} ist schon da und noch anders geplant — das gilt ab dem nächsten. Willst du ihn gleich neu, sag es mir.`;
  }
  const wann = p.heute < p.start ? `kommt am ${datumKurz(p.start)} ab ${VERSAND_AB_STUNDE} Uhr` : "kommt heute";
  return `${erster} Dein nächster Plan ${wann}. Ist nächste Woche etwas anders, schreib es mir einfach.`;
}
