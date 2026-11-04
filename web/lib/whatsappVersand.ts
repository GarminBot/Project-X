// Der Ausgang zu WhatsApp — Antworten und Nachrichten von sich aus.
//
// Hier laufen ALLE Wege zusammen: die Antwort im Eingang (lib/whatsapp.ts),
// die Zustellung (lib/deliver.ts) und die festen Meldungen
// (lib/athletenMeldung.ts). Deshalb stehen die Regeln hier: Marker aufloesen,
// Formatierung uebersetzen, zu lange Texte teilen, Knoepfe bauen — und vor
// einer Nachricht von sich aus das 24-Stunden-Fenster pruefen.
//
// Kein Import von chatbot.ts: sonst erreichte die Zustellung den
// Werkzeug-Graphen statisch (tests/werkzeugImportKreis.test.mjs).

import { randomBytes } from "node:crypto";
import { publicAppUrl } from "./appUrl";
import { zuWhatsApp } from "./textFormat";
import { MORGEN_FRAGE_TEXT } from "./chatMarker";
import { RPE_HINWEIS } from "./rpeSkala";
import { bildTyp } from "./bildTyp";
import {
  bildNachricht,
  knopfNachricht,
  ladeBildHoch,
  listenNachricht,
  sendeNachricht,
  textNachricht,
  vorlagenNachricht,
  WA_FEHLER,
  WhatsAppApiError,
  type WaNachricht,
} from "./whatsappApi";
import {
  ABO_KNOPF_TITEL,
  ANTWORT_TEXT,
  antwortKnoepfe,
  KNOEPFE_TEXT_MAX,
  LISTE_TEXT_MAX,
  morgenSchritt,
  MORGEN_KNOPF,
  RPE_KNOPF,
  RPE_TEXT,
  rpeZeilen,
  whatsappFassung,
  type Antworten,
} from "./whatsappFassung";
import { fensterOffen, ladeWhatsAppStand, legeAusstehendAb } from "./whatsappFenster";
import { anriss, payloadFuer, VORLAGE_KURZ, VORLAGE_LANG, VORLAGE_SPRACHE } from "./whatsappVorlage";

/** Die Knoepfe unter einem Text — oder, wenn der zu lang ist, unter einem kurzen eigenen. */
function antwortNachrichten(text: string, a: Antworten, gesendetSek: number): WaNachricht[] {
  const knoepfe = antwortKnoepfe(a, gesendetSek);
  const grenze = a.art === "knoepfe" ? KNOEPFE_TEXT_MAX : LISTE_TEXT_MAX;
  const bau = (body: string) =>
    a.art === "knoepfe" ? knopfNachricht(body, knoepfe) : listenNachricht(body, "Antwort wählen", knoepfe);
  if (!text.trim()) return [bau(ANTWORT_TEXT)];
  if (text.length <= grenze) return [bau(text)];
  return [textNachricht(text), bau(ANTWORT_TEXT)];
}

/**
 * Eine Zugabe (Skala, Morgen-Karte) — WIRFT NIE.
 *
 * lib/deliver.ts wiederholt bei einem Fehler die GANZE WhatsApp-Zustellung.
 * Scheiterte hier nur die Zugabe, kaeme der Text davor doppelt. Lehnt
 * WhatsApp die Liste ab, geht die Frage als Satz — getippte Zahlen versteht
 * die Schnellantwort (lib/engines/quickReply.ts) wie bisher.
 */
async function sendeZugabe(to: string, nachricht: WaNachricht, ersatz: string, etikett: string): Promise<void> {
  try {
    await sendeNachricht(to, nachricht);
  } catch (err) {
    console.warn(`WhatsApp: ${etikett} nicht zugestellt, sende sie als Text:`, err instanceof Error ? err.message : err);
    await sendeNachricht(to, textNachricht(zuWhatsApp(ersatz))).catch((e) =>
      console.warn(`WhatsApp: auch der Text zu ${etikett} kam nicht an:`, e instanceof Error ? e.message : e),
    );
  }
}

/**
 * Freier Text an eine Nummer — innerhalb des Fensters (jede Antwort im
 * Eingang, und Nachrichten von sich aus, wenn der Athlet kuerzlich schrieb).
 *
 * Marker werden HIER aufgeloest, wie bei Telegram (sendMessage): ein
 * vergessener Aufrufer waere sonst sofort beim Athleten sichtbar.
 */
export async function sendWhatsAppMessage(to: string, rohtext: string, jetzt: Date = new Date()): Promise<void> {
  const f = whatsappFassung(rohtext, publicAppUrl());
  const gesendetSek = Math.floor(jetzt.getTime() / 1000);
  const roh = f.stuecke.filter((s) => zuWhatsApp(s).trim());
  const stuecke = roh.map(zuWhatsApp);

  for (let i = 0; i < stuecke.length; i++) {
    const letztes = i === stuecke.length - 1;
    if (letztes && f.antworten) {
      await sendeMitAntworten(to, stuecke[i], f.antworten, f.antwortenAlsText, gesendetSek);
      continue;
    }
    // Die automatische Antwort waehrend einer Abo-Pause: der Knopf haengt am
    // letzten Stueck (lib/aboPause.ts). Lehnt WhatsApp ihn ab, kommt der Text
    // mit der Adresse der Abo-Seite.
    if (letztes && f.aboKnopf && stuecke[i].length <= KNOEPFE_TEXT_MAX) {
      await sendeZugabe(to, knopfNachricht(stuecke[i], [{ id: "ap:r", titel: ABO_KNOPF_TITEL }]), `${roh[i]}\n\n${f.aboAlsText}`, "Abo-Knopf");
      continue;
    }
    await sendeNachricht(to, textNachricht(stuecke[i]));
  }
  // Nur Antworten, kein Text (kommt vor, wenn der Coach nur Knoepfe setzt).
  if (stuecke.length === 0 && f.antworten) await sendeMitAntworten(to, "", f.antworten, f.antwortenAlsText, gesendetSek);

  if (f.rpe) {
    await sendeZugabe(to, listenNachricht(zuWhatsApp(RPE_TEXT), RPE_KNOPF, rpeZeilen(f.rpe)), `Wie anstrengend war es? Antworte mit einer Zahl von 1 bis 10 (${RPE_HINWEIS}).`, "Skala");
  }
  if (f.morgenDatum) {
    const s = morgenSchritt(f.morgenDatum, []);
    await sendeZugabe(to, listenNachricht(zuWhatsApp(s.text), MORGEN_KNOPF, s.zeilen), MORGEN_FRAGE_TEXT, "Morgen-Karte");
  }
}

/**
 * Das letzte Stueck mit Knoepfen. Der Rueckfall gilt NUR fuer einen 400 —
 * dort steht fest, dass nichts zugestellt wurde (dieselbe Regel wie bei
 * Telegram). Bei einer Zeitueberschreitung koennte die Nachricht laengst
 * angekommen sein; ein zweiter Versuch kaeme doppelt.
 */
async function sendeMitAntworten(to: string, text: string, a: Antworten, alsText: string, gesendetSek: number): Promise<void> {
  const nachrichten = antwortNachrichten(text, a, gesendetSek);
  let i = 0;
  try {
    for (; i < nachrichten.length; i++) await sendeNachricht(to, nachrichten[i]);
  } catch (err) {
    if (!(err instanceof WhatsAppApiError) || err.status !== 400) throw err;
    console.error("WhatsApp: Knoepfe abgelehnt (400), sende die Antworten als Zeile:", err.details);
    // Was schon rausging, bleibt; der Rest kommt als Text mit der Zeile darunter.
    // Bei zwei Nachrichten (langer Text, dann die Knoepfe) ist der Text nach
    // dem ersten Erfolg draussen.
    const textSchonDraussen = nachrichten.length > 1 && i > 0;
    const rest = textSchonDraussen ? "" : text;
    const zeile = alsText ? `${rest}${rest.trim() ? "\n\n" : ""}${alsText}` : rest;
    if (zeile.trim()) await sendeNachricht(to, textNachricht(zeile));
  }
}

// ── VON SICH AUS ────────────────────────────────────────────────────────────

export type WhatsAppWeg = "frei" | "vorlage" | "vorlage-kurz";

/** Eine kurze, zufaellige Kennung fuer eine wartende Nachricht (steht im Knopf der Vorlage). */
export function neueWarteId(): string {
  return randomBytes(9).toString("base64url");
}

/**
 * Eine Nachricht von sich aus — mit Blick auf Metas 24-Stunden-Fenster.
 *
 * Offen: freier Text wie jede Antwort, gratis. Zu (oder lehnt Meta mit 131047
 * ab, weil unsere Uhr das anders sah): die Nachricht wird abgelegt, und eine
 * Vorlage mit dem Anfang geht raus. Ein Tipp auf "Ganze Nachricht" holt den
 * Rest (lib/whatsapp.ts). Fehlt die lange Vorlage bei Meta (132001 — nicht
 * eingereicht, abgelehnt, noch in Pruefung), nimmt der Versand die kurze.
 *
 * `warteId` bleibt ueber Wiederholungen gleich (lib/deliver.ts), damit ein
 * zweiter Versuch die Nachricht nicht zweimal ablegt.
 *
 * Wirft wie sendWhatsAppMessage: der Aufrufer wiederholt.
 */
export async function sendeWhatsAppVonSichAus(
  userId: string,
  to: string,
  text: string,
  opts: { warteId?: string; jetzt?: Date; erzwingeVorlage?: boolean } = {},
): Promise<WhatsAppWeg> {
  const jetzt = opts.jetzt ?? new Date();
  if (!opts.erzwingeVorlage) {
    const stand = await ladeWhatsAppStand(userId, jetzt);
    if (fensterOffen(stand.letzteEingehende, jetzt)) {
      try {
        await sendWhatsAppMessage(to, text, jetzt);
        return "frei";
      } catch (err) {
        if (!(err instanceof WhatsAppApiError) || err.code !== WA_FEHLER.FENSTER_ZU) throw err;
        console.warn(`WhatsApp ${userId}: Fenster laut Meta schon zu — weiter mit der Vorlage.`);
      }
    }
  }

  const id = opts.warteId ?? neueWarteId();
  await legeAusstehendAb(userId, { id, text, am: jetzt.toISOString() });
  const vorschau = anriss(text);
  if (vorschau) {
    try {
      await sendeNachricht(to, vorlagenNachricht(VORLAGE_LANG, VORLAGE_SPRACHE, [vorschau], payloadFuer(id)));
      return "vorlage";
    } catch (err) {
      const ersetzbar =
        err instanceof WhatsAppApiError &&
        (err.code === WA_FEHLER.VORLAGE_FEHLT || err.code === WA_FEHLER.VORLAGE_PARAMETER || err.code === WA_FEHLER.VORLAGE_FORMAT);
      if (!ersetzbar) throw err;
      console.warn(`WhatsApp: Vorlage ${VORLAGE_LANG} nicht nutzbar (${(err as WhatsAppApiError).details}) — nehme ${VORLAGE_KURZ}.`);
    }
  }
  await sendeNachricht(to, vorlagenNachricht(VORLAGE_KURZ, VORLAGE_SPRACHE, [], payloadFuer(id)));
  return "vorlage-kurz";
}

/**
 * Ein Bild hinterher (heute: das Bild nach dem Training) — nur, wenn das
 * Fenster offen ist. Ausserhalb gaebe es nur eine Vorlage, und ein Bild ohne
 * den Text daneben ist wertlos. WIRFT NIE; false heisst "nicht geschickt".
 */
export async function sendeWhatsAppBild(userId: string, to: string, bild: Buffer, unterschrift?: string): Promise<boolean> {
  try {
    const stand = await ladeWhatsAppStand(userId);
    if (!fensterOffen(stand.letzteEingehende)) return false;
    const mediaId = await ladeBildHoch(bild, bildTyp(bild).mime);
    await sendeNachricht(to, bildNachricht(mediaId, unterschrift));
    return true;
  } catch (err) {
    console.warn(`[whatsapp] Bild nicht gesendet: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}
