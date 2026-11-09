// Freischaltung mit eigenem Enddatum — setzen und dem Athleten sagen.
//
// Regeln und Text stehen in lib/freischaltung.ts (importfrei, auch im
// Formular auf /admin). Hier passiert, was eine Datenbank und einen Kanal
// braucht, in dieser Reihenfolge:
//
// 1. Pruefen gegen HEUTE IN DER ZONE DES ATHLETEN. Ein Konto mit laufendem
//    oder pausiertem Abo wird nicht freigeschaltet: dort gewinnt das Abo
//    (probezeitLage), Stripe bucht weiter ab, und die Nachricht "danach mit
//    einem Abo verlaengern" waere falsch.
// 2. Setzen ueber setzeProbezeitFreischaltung, den einen Schreibweg der
//    Spalte. Gespeichert wird 12 Uhr Ortszeit des letzten Tages: so liest
//    probezeitLage genau diesen Kalendertag, auch in einer Zone weit neben UTC.
// 3. Pausierte der Coach bis eben (Probezeit abgelaufen, Schalter an), wird der
//    Plan neu angestossen. Seit dem Ende wurde nichts mehr geplant, wie nach
//    einer Abo-Pause (lib/aboPauseAblauf.ts). Den Anstoss gibt der Aufrufer
//    mit (deferPlanRegeneration braucht eine laufende Anfrage).
// 4. Die Nachricht ueber meldeAthleten (lib/athletenMeldung.ts): Telegram,
//    sonst WhatsApp, sonst Mail, immer im Chat. Sie ist ein Satz des
//    Betreibers, kein Modelltext — es faellt kein Modellaufruf an.
//
// Die Freischaltung steht auch dann, wenn die Nachricht scheitert (wie der
// Einladungscode in lib/adminActions.ts): die Rueckmeldung auf /admin sagt
// es, und dasselbe Formular schickt sie noch einmal.

import { createHash } from "node:crypto";
import { leseProbezeitAnker, setzeProbezeitFreischaltung, getUserName } from "./repo";
import { probezeitAktiv, probezeitCacheLeeren, probezeitLage } from "./probezeit";
import { meldeAthleten, type MeldungErgebnis } from "./athletenMeldung";
import { baueMail } from "./mailLayout";
import { aboLink } from "./mail";
import { datumText } from "./abo";
import { ortszeitZuDate, zeitzoneOderZurich, zonenTeile } from "./time";
import { vorname } from "./vorname";
import { FREISCHALTUNG_ART, FREISCHALTUNG_NACHRICHT_MAX, datumLang, pruefeFreischaltungBis } from "./freischaltung";

export type FreischaltungErgebnis =
  | { ok: false; fehler: string }
  | {
      ok: true;
      name: string | null;
      bisIso: string;
      /** Tage nach heute bis zum letzten freien Tag — wie "noch 30 Tage" auf /admin. */
      tage: number;
      /** Der Coach pausierte bis eben: der Plan wird neu erstellt. */
      planAngestossen: boolean;
      /** null: ohne Nachricht freigeschaltet. */
      meldung: MeldungErgebnis | null;
    };

/**
 * Einmal je Ende und Wortlaut: ein Doppelklick oder ein Neuladen schickt
 * dieselbe Nachricht nicht zweimal, ein geaenderter Text oder ein anderes
 * Datum geht dagegen raus.
 */
export function freischaltungSchluessel(bisIso: string, text: string): string {
  return `${bisIso}:${createHash("sha256").update(text).digest("hex").slice(0, 12)}`;
}

/**
 * Die Mail fuer ein Konto ohne Messenger. Derselbe Text wie im Chat, Absatz
 * fuer Absatz, dazu der Knopf zur Abo-Seite.
 */
export function freischaltungMail(p: { bisIso: string; text: string }): { betreff: string; text: string; html: string } {
  const absaetze = p.text
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    betreff: `Dein Konto ist bis ${datumText(p.bisIso)} freigeschaltet`,
    ...baueMail({
      titel: `Freigeschaltet bis ${datumText(p.bisIso)}`,
      vorschau: `Bis und mit ${datumLang(p.bisIso)} ohne Abo. Danach geht es mit einem Abo weiter.`,
      bloecke: [...absaetze.map((inhalt) => ({ art: "text" as const, inhalt })), { art: "knopf" as const, text: "Zur Abo-Seite", href: aboLink() }],
      fussnote: "Du bekommst diese Mail einmalig, weil dein Konto bei Sniixx freigeschaltet wurde.",
    }),
  };
}

/** Freischalten bis und mit `bisIso`, auf Wunsch mit Nachricht. Wirft nur, wenn die Datenbank nicht antwortet. */
export async function freischalten(
  p: { userId: string; bisIso: string; nachricht: string | null; jetzt?: Date },
  opts: { planAnstossen?: (userId: string) => void } = {},
): Promise<FreischaltungErgebnis> {
  const anker = await leseProbezeitAnker(p.userId);
  if (!anker) return { ok: false, fehler: "Konto nicht gefunden." };

  const zone = zeitzoneOderZurich(anker.timezone);
  const jetzt = p.jetzt ?? new Date();
  const heute = zonenTeile(jetzt, zone).iso;
  const bisIso = p.bisIso.trim();
  const pruefung = pruefeFreischaltungBis(bisIso, heute);
  if (!pruefung.ok) return { ok: false, fehler: pruefung.fehler };

  const text = p.nachricht?.trim() ?? null;
  if (p.nachricht != null && !text) return { ok: false, fehler: "Die Nachricht ist leer. Ohne Nachricht: das Häkchen „Nachricht senden“ weglassen." };
  if (text && text.length > FREISCHALTUNG_NACHRICHT_MAX) {
    return { ok: false, fehler: `Die Nachricht ist ${text.length} Zeichen lang, höchstens ${FREISCHALTUNG_NACHRICHT_MAX} gehen.` };
  }

  // registriertAm ausdruecklich: es entscheidet zwischen 14 und 30 Probetagen
  // (probezeitRegel), und tests/probezeit.test.mjs sucht es in jedem Aufruf.
  const vorher = probezeitLage({ ...anker, registriertAm: anker.registriertAm, heute, jetzt });
  if (vorher.status === "abo" || vorher.status === "pausiert") {
    return {
      ok: false,
      fehler:
        vorher.status === "abo"
          ? "Dieses Konto hat ein laufendes Abo. Eine Freischaltung ändert daran nichts, Stripe bucht weiter ab."
          : "Dieses Konto hat sein Abo pausiert. Eine Freischaltung beendet die Pause nicht.",
    };
  }

  // 12 Uhr Ortszeit: probezeitLage rechnet den Zeitpunkt in die Zone des
  // Athleten zurueck und bekommt genau diesen Kalendertag.
  const bis = ortszeitZuDate(`${bisIso}T12:00`, zone);
  if (!bis) return { ok: false, fehler: "Kein gültiges Datum." };
  await setzeProbezeitFreischaltung(p.userId, { dauerhaft: false, bis });
  // Der eigene Zwischenspeicher; die der anderen Invocations laufen nach
  // spaetestens 60 Sekunden aus (lib/probezeit.ts).
  probezeitCacheLeeren();

  let planAngestossen = false;
  if (probezeitAktiv() && vorher.status === "abgelaufen" && opts.planAnstossen) {
    try {
      opts.planAnstossen(p.userId);
      planAngestossen = true;
    } catch (err) {
      // Die Planpflege holt es nach: planRefreshNeed sieht den zu kurzen Plan.
      console.error("[Freischaltung] Plan nicht angestossen:", err);
    }
  }

  const name = await getUserName(p.userId).catch(() => null);
  if (!text) return { ok: true, name, bisIso, tage: pruefung.tage, planAngestossen, meldung: null };

  const meldung = await meldeAthleten(p.userId, {
    kind: FREISCHALTUNG_ART,
    dedupKey: freischaltungSchluessel(bisIso, text),
    text,
    mail: () => freischaltungMail({ bisIso, text }),
  });
  return { ok: true, name, bisIso, tage: pruefung.tage, planAngestossen, meldung };
}

const KANAL: Record<NonNullable<MeldungErgebnis["kanal"]>, string> = {
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  mail: "Mail",
  chat: "Chat",
};

/**
 * Die Rueckmeldung oben auf /admin. "NICHT" in Grossbuchstaben, wenn etwas
 * nicht ankam — daran faerbt die Seite die Meldung rot, wie beim
 * Einladungscode.
 */
export function freischaltungRueckmeldung(r: Extract<FreischaltungErgebnis, { ok: true }>): string {
  const wer = vorname(r.name) || "Das Konto";
  const teile = [`${wer} ist bis und mit ${datumLang(r.bisIso)} freigeschaltet (noch ${r.tage} ${r.tage === 1 ? "Tag" : "Tage"}).`];
  const m = r.meldung;
  if (!m) teile.push("Ohne Nachricht.");
  else if (m.status === "gesendet") teile.push(`Nachricht per ${m.kanal ? KANAL[m.kanal] : "Messenger"} zugestellt, sie steht auch im Chat.`);
  else if (m.status === "nur-chat") teile.push("Weder Messenger noch Mail erreichbar: die Nachricht steht nur im Chat.");
  else if (m.status === "schon-gesendet") teile.push("Genau diese Nachricht ging schon raus und wurde nicht noch einmal geschickt.");
  else teile.push(`Nachricht NICHT zugestellt${m.kanal ? ` (${KANAL[m.kanal]})` : ""}: ${m.grund || "unbekannter Grund"}. Die Freischaltung gilt trotzdem, das Formular schickt sie noch einmal.`);
  if (r.planAngestossen) teile.push("Der Plan wird neu erstellt.");
  return teile.join(" ");
}
