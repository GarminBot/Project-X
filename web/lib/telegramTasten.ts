// Knoepfe unter einer Telegram-Nachricht (Inline-Tastatur) — gebaut aus den
// Markern der Nachricht (lib/chatMarker.ts). Rein: kein Netz, keine Datenbank.
//
// ── WARUM ─────────────────────────────────────────────────────────────────
// Entscheid vom 25.09.2026 (Etappe 2 des Telegram-Menues): was der Coach im
// Web-Chat als Knopf anbietet, ist auch in Telegram ein Knopf. Vorher stand
// dort die Zeile «Ja, montags · Ja, an einem anderen Tag · Nein, danke», die
// man abtippen musste — 96 solche Nachrichten in 30 Tagen, 94 davon an
// Athleten mit Telegram. Dazu die Skala 1–10 nach dem Training und Verweise
// in die App ("Plan öffnen").
//
// ── WAS IN callback_data STEHT ────────────────────────────────────────────
// Telegram erlaubt 64 Byte. Eine Antwort kann laenger sein (bis 60 Zeichen,
// Umlaute zaehlen doppelt) — deshalb steht dort nur ihre Nummer, und der Text
// kommt beim Tipp aus der Nachricht selbst zurueck
// (callback_query.message.reply_markup). Kein Zustand bei uns.
//   a:<n>              die Antwort Nummer n
//   r:<uuid>:<1..10>   das Empfinden fuer diese Einheit (41 Byte)
//   m:<datum>:<ziffern> die Morgen-Karte: bisher gewaehlte Items, die letzte
//                      Ziffer ist der Tipp (m:2026-09-26:23 = Muedigkeit 2,
//                      jetzt Muskelkater 3) — der Fortschritt steht im Knopf
//   n:<datum>:<0..3>:<1..5> die Antwort auf die Rueckfrage zu EINER Angabe der
//                      Karte, die nicht zum Rest passt (R-130, seit 25.12.) —
//                      ein eigenes Muster, damit ein doppelter Tipp auf den
//                      letzten Schritt nicht als Bestaetigung zaehlt
//   pdf:<art>:<start>  die Einkaufsliste oder der Essensplan als PDF
//                      (pdf:einkaufsliste:2026-09-28, 28 Byte) — seit 28.09.
//   bf:<j|n>:<uuid>    der Inhaber gibt eine Bewertung fuer die Website frei
//                      oder nicht (41 Byte) — seit 18.10., nur fuer Admins
//   ig:<j|n|w>:<uuid>  ein Instagram-Beitrag, der Sniixx markiert: zeigen,
//                      nicht zeigen, von der Website nehmen (41 Byte) — seit
//                      20.10., nur fuer Admins (lib/instagramFreigabe.ts)
//   ap:<r|j|n>         die Abo-Pause (lib/aboPause.ts, seit 03.11.): r = „Abo
//                      wieder aktivieren“ (zeigt, was es kostet), j = ja,
//                      aktivieren, n = abbrechen. Kein Zustand im Knopf — was
//                      gilt, rechnet der Tipp aus dem Abo des Chats.
//   x                  schon gewaehlt — tut nichts
import { leseMarker, markerAlsText, quellenZeilen, videoZeilen, type ChatPdf, type MarkerErgebnis } from "./chatMarker";
import { sucheAdresse, videoAdresse } from "./uebungVideos";
import { fuerAthleten } from "./ausgabeFilter";
import { istIsoTag, istPdfArt, pdfKnopfText, type PdfArt } from "./essplanDatei";
import { istRpe, RPE_HINWEIS } from "./rpeSkala";
import { MORGEN_KARTE, morgenZusammenfassung, type MorgenKartenSchluessel, type MorgenStand } from "./morgenCheck";
import { morgenNachfrage } from "./morgenPruefung";

export type Taste = { text: string; callback_data?: string; url?: string };
export type Tastatur = { inline_keyboard: Taste[][] };

/** Kurze Antworten ("Ja", "Nein") stehen nebeneinander, lange je in einer eigenen Zeile. */
const NEBENEINANDER_BIS = 12;
const JE_ZEILE = 3;

/**
 * Verweise nur ueber https. Telegram lehnt eine Tastatur mit
 * "http://localhost:3000/plan" ab — und damit die GANZE Nachricht. Lokal
 * (Polling-Bot) stehen Verweise deshalb als Text da, die Antwort-Knoepfe
 * funktionieren trotzdem.
 */
function verweiseAlsKnopf(appUrl: string): boolean {
  return appUrl.startsWith("https://");
}

/** Die Tastatur zu einer Nachricht — oder null, wenn es nichts zu tippen gibt. */
export function baueTastatur(m: MarkerErgebnis, appUrl: string): Tastatur | null {
  const zeilen: Taste[][] = [];

  // Antworten zuerst — sie sind die Frage. Vorschlaege ([[vorschlaege: …]])
  // schicken in Telegram ebenfalls sofort: ein Eingabefeld vorzufuellen geht
  // dort nur ueber den Inline-Modus ("@Botname Text"), und anpassen kann der
  // Athlet in seiner naechsten Nachricht.
  const antworten = m.chips.map((c, i) => ({ text: c.text, callback_data: `a:${i}` }));
  if (antworten.length > 0) {
    if (antworten.every((t) => t.text.length <= NEBENEINANDER_BIS)) {
      for (let i = 0; i < antworten.length; i += JE_ZEILE) zeilen.push(antworten.slice(i, i + JE_ZEILE));
    } else {
      for (const t of antworten) zeilen.push([t]);
    }
  }

  if (m.rpe) {
    const reihe = (von: number): Taste[] =>
      Array.from({ length: 5 }, (_, k) => ({ text: String(von + k), callback_data: `r:${m.rpe}:${von + k}` }));
    zeilen.push(reihe(1), reihe(6));
  }

  if (verweiseAlsKnopf(appUrl)) {
    if (m.verbinden) zeilen.push([{ text: "Geräte verbinden", url: `${appUrl}/verbindungen` }]);
    for (const v of m.verweise) zeilen.push([{ text: v.text, url: `${appUrl}${v.pfad}` }]);
  }

  // Die angebotenen PDFs nebeneinander — kein Link (der oeffnete sich im
  // Browser des Telefons, dort meist ohne Anmeldung), sondern ein Rueckruf:
  // der Bot schickt die Datei in den Chat (lib/telegram.ts, handleKnopf).
  const pdfKnoepfe = m.pdfs.filter((p) => p.knopf).map((p) => ({ text: pdfKnopfText(p.art), callback_data: `pdf:${p.art}:${p.start}` }));
  if (pdfKnoepfe.length > 0) zeilen.push(pdfKnoepfe);
  // Die YouTube-Suche, wenn das Werkzeug kein Video anhaengen konnte (23.11.2026,
  // lib/uebungVideoTool.ts). Ein Knopf mit Adresse — immer https, also auch
  // lokal erlaubt, anders als die Verweise in die App.
  for (const begriff of m.videoSuchen) {
    zeilen.push([{ text: m.videoSuchen.length > 1 ? `YouTube: ${begriff.slice(0, 40)}` : "Auf YouTube suchen", url: sucheAdresse(begriff) }]);
  }
  // Die Abo-Pause: ein Rueckruf, kein Link — aktiviert wird im Chat, ohne
  // Anmeldung im Browser (Entscheid Fynn, 03.11.2026).
  if (m.aboAktivieren) zeilen.push([{ text: ABO_KNOPF_TEXT, callback_data: "ap:r" }]);
  return zeilen.length > 0 ? { inline_keyboard: zeilen } : null;
}

/** Die Beschriftung des Knopfs unter der automatischen Antwort waehrend einer Abo-Pause. */
export const ABO_KNOPF_TEXT = "Abo wieder aktivieren";

/** Die zwei Knoepfe unter dem Satz, was das Aktivieren kostet. */
export function aboBestaetigungsTasten(): Tastatur {
  return {
    inline_keyboard: [
      [
        { text: "Ja, aktivieren", callback_data: "ap:j" },
        { text: "Abbrechen", callback_data: "ap:n" },
      ],
    ],
  };
}

export type TelegramFassung = {
  /** Der Text der Nachricht — ohne Marker, bei Knoepfen ohne die ausgeschriebenen Antworten. */
  text: string;
  tastatur: Tastatur | null;
  /**
   * Was unter das LETZTE Stueck kommt, falls Telegram die Tastatur ablehnt:
   * die Antworten, die Skala und die Verweise ausgeschrieben (wie WhatsApp).
   */
  zusatzOhneTastatur: string;
  /** Fuer diesen Tag folgt die Morgen-Karte als eigene Nachricht (siehe morgenKarte). */
  morgenDatum: string | null;
  /** Dateien, die zu dieser Nachricht gehoeren ([[pdf: …]]) — sie folgen als eigene Nachrichten. */
  pdfSofort: { art: PdfArt; start: string }[];
  /**
   * Die Adresse des ersten Videos ([[video: …]]) — fuer die Link-Vorschau des
   * letzten Stuecks (lib/telegram.ts). Ohne sie nimmt Telegram den ersten Link
   * im Text, und das muss nicht das Video sein.
   */
  vorschau: string | null;
};

const mitZusatz = (text: string, zusatz: string[]) => (zusatz.length > 0 ? `${text}\n\n${zusatz.join("\n")}`.trim() : text);

/** Was an Telegram geht: Text, Knoepfe und der Rueckfall ohne Knoepfe. */
export function telegramFassung(roh: string, appUrl: string): TelegramFassung {
  // Jede Telegram-Nachricht laeuft hier durch (lib/telegram.ts sendMessage) —
  // deshalb auch der Filter gegen Verweise auf die internen Grundlagen und
  // gegen Namen aus dem Code (lib/ausgabeFilter.ts): was verschickt ist,
  // laesst sich nicht zuruecknehmen.
  const gelesen = leseMarker(fuerAthleten(roh));
  // Die Morgen-Karte kommt als eigene Nachricht — ihre Frage gehoert nicht
  // noch einmal ausgeschrieben unter den Text. Ebenso die Dateien, die der
  // Athlet verlangt hat: sie kommen selbst, ein Verweis darauf waere doppelt.
  const pdfSofort = gelesen.pdfs.filter((p: ChatPdf) => !p.knopf).map(({ art, start }) => ({ art, start }));
  // Die Videos stehen als Link IM Text, mit oder ohne Knoepfe: Telegram zeigt
  // zum Link eine Vorschau, in der das Video spielt. Deshalb fehlen sie in `m`
  // — sonst stuenden sie im Rueckfall ohne Knoepfe ein zweites Mal da. Die
  // YouTube-Suche bleibt in `m`: sie wird ein Knopf (baueTastatur). Ebenso die
  // Quelle der Messwerte: sie gehoert zum Text, nicht zu den Antworten.
  const imText = [...videoZeilen({ videos: gelesen.videos, videoSuchen: [] }), ...quellenZeilen(gelesen)];
  const vorschau = gelesen.videos[0] ? videoAdresse(gelesen.videos[0].id) : null;
  const m = { ...gelesen, morgenCheck: null, pdfs: gelesen.pdfs.filter((p) => p.knopf), videos: [], quelle: null };
  const text = mitZusatz(m.text, imText);
  const morgenDatum = gelesen.morgenCheck;
  const ausgeschrieben = markerAlsText(m, appUrl);
  const tastatur = baueTastatur(m, appUrl);
  if (!tastatur) return { text: mitZusatz(text, ausgeschrieben), tastatur: null, zusatzOhneTastatur: "", morgenDatum, pdfSofort, vorschau };
  const zusatz: string[] = [];
  // Die Skala braucht ihre Bedeutung als Satz: Knoepfe tragen nur Ziffern.
  if (m.rpe) zusatz.push(RPE_HINWEIS);
  if (!verweiseAlsKnopf(appUrl)) {
    if (m.verbinden) zusatz.push(`Geräte verbinden: ${appUrl}/verbindungen`);
    for (const v of m.verweise) zusatz.push(`${v.text}: ${appUrl}${v.pfad}`);
  }
  return { text: mitZusatz(text, zusatz), tastatur, zusatzOhneTastatur: ausgeschrieben.join("\n"), morgenDatum, pdfSofort, vorschau };
}

// ── DIE MORGEN-KARTE ───────────────────────────────────────────────────────
//
// Eine eigene kurze Nachricht nach der Morgennachricht (26.09.2026): vier
// Schritte, je fuenf Knoepfe. Jeder Tipp speichert sein Item sofort — wer
// nach zwei aufhoert, hat zwei gespeichert — und die Nachricht wird zum
// naechsten Schritt umgeschrieben. Die bisherigen Werte stehen in den
// Knoepfen selbst, nicht bei uns.

/** Die bisherigen Werte als Stand der Karte, in der Reihenfolge von MORGEN_KARTE. */
function alsStand(werte: number[]): MorgenStand {
  const s: MorgenStand = {};
  werte.forEach((w, i) => (s[MORGEN_KARTE[i].schluessel] = w));
  return s;
}

/** Der Text zum naechsten Schritt: welche Frage, die Skala, was schon gewaehlt ist. */
export function morgenFrage(werte: number[]): string {
  const k = MORGEN_KARTE[werte.length];
  const bisher = morgenZusammenfassung(alsStand(werte));
  return `Kurz in Zahlen (${werte.length + 1}/4): **${k.name}?**\n${k.skala}${bisher ? `\n\n${bisher}` : ""}`;
}

/** Fuenf Knoepfe fuer den naechsten Schritt. */
export function morgenTasten(datum: string, werte: number[]): Tastatur {
  const bisher = werte.join("");
  return {
    inline_keyboard: [Array.from({ length: 5 }, (_, i) => ({ text: String(i + 1), callback_data: `m:${datum}:${bisher}${i + 1}` }))],
  };
}

/** Der Haken am Ende: nach dem vierten Tipp und nach einer Rueckfrage. */
export function morgenNotiert(stand: MorgenStand): string {
  return `✓ Notiert: ${morgenZusammenfassung(stand)}`;
}

/** Eine Zahl passt nicht zum Rest (R-130): die Rueckfrage mit der Skala dieser Angabe. */
export function nachfrageText(feld: MorgenKartenSchluessel): string {
  return `${morgenNachfrage(feld)}\n${MORGEN_KARTE.find((k) => k.schluessel === feld)?.skala ?? ""}`.trim();
}

/** Die Kennungen der fuenf Antworten darauf — dieselben in Telegram und WhatsApp. */
export function nachfrageKennungen(datum: string, feld: MorgenKartenSchluessel): string[] {
  const i = MORGEN_KARTE.findIndex((k) => k.schluessel === feld);
  return Array.from({ length: 5 }, (_, n) => `n:${datum}:${i}:${n + 1}`);
}

export function nachfrageTasten(datum: string, feld: MorgenKartenSchluessel): Tastatur {
  return { inline_keyboard: [nachfrageKennungen(datum, feld).map((id, n) => ({ text: String(n + 1), callback_data: id }))] };
}

// ── BEIM TIPP ──────────────────────────────────────────────────────────────

export type TastenDaten =
  | { art: "antwort"; nummer: number }
  | { art: "rpe"; activityId: string; wert: number }
  /** `werte`: alle bisher gewaehlten Items samt dem jetzigen Tipp (der letzte). */
  | { art: "morgen"; datum: string; werte: number[] }
  /** Seine Antwort auf die Rueckfrage zu einer Angabe der Morgen-Karte. */
  | { art: "morgenAntwort"; datum: string; feld: MorgenKartenSchluessel; wert: number }
  | { art: "pdf"; datei: PdfArt; start: string }
  /** Freigabe eines Vorschlags der Marketing-Zentrale — nur fuer Admins (marketingKnopf in lib/marketing/telegramBotAblauf.ts prueft, fuer beide Bots). */
  | { art: "marketing"; entscheid: "ja" | "nein"; aktionId: string }
  /** Freigabe einer Bewertung fuer die Website — nur fuer Admins (entscheideBewertung in lib/bewertungFreigabe.ts, beide Bots). */
  | { art: "bewertung"; entscheid: "ja" | "nein"; bewertungId: string }
  /** Ein Instagram-Beitrag fuer die Website — nur fuer Admins (entscheideInstagram in lib/instagramFreigabe.ts, beide Bots). */
  | { art: "instagram"; entscheid: "ja" | "nein" | "weg"; beitragId: string }
  /** Die Abo-Pause: anbieten (zeigt, was es kostet), ja oder abbrechen (lib/aboPause.ts). */
  | { art: "abo"; schritt: "angebot" | "ja" | "nein" }
  | { art: "erledigt" };

/** Was ein Knopf meldet — oder null, wenn die Daten nicht von uns stammen. */
export function leseTastenDaten(daten: string | undefined): TastenDaten | null {
  if (!daten) return null;
  if (daten === "x") return { art: "erledigt" };
  const antwort = /^a:(\d{1,2})$/.exec(daten);
  if (antwort) return { art: "antwort", nummer: Number(antwort[1]) };
  const rpe = /^r:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(\d{1,2})$/.exec(daten);
  if (rpe && istRpe(Number(rpe[2]))) return { art: "rpe", activityId: rpe[1], wert: Number(rpe[2]) };
  const morgen = /^m:(\d{4}-\d{2}-\d{2}):([1-5]{1,4})$/.exec(daten);
  if (morgen) return { art: "morgen", datum: morgen[1], werte: [...morgen[2]].map(Number) };
  const nochmal = /^n:(\d{4}-\d{2}-\d{2}):([0-3]):([1-5])$/.exec(daten);
  if (nochmal) return { art: "morgenAntwort", datum: nochmal[1], feld: MORGEN_KARTE[Number(nochmal[2])].schluessel, wert: Number(nochmal[3]) };
  const pdf = /^pdf:([a-z]{1,20}):(\d{4}-\d{2}-\d{2})$/.exec(daten);
  if (pdf && istPdfArt(pdf[1]) && istIsoTag(pdf[2])) return { art: "pdf", datei: pdf[1], start: pdf[2] };
  const mk = /^mk:([jn]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(daten);
  if (mk) return { art: "marketing", entscheid: mk[1] === "j" ? "ja" : "nein", aktionId: mk[2] };
  const bf = /^bf:([jn]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(daten);
  if (bf) return { art: "bewertung", entscheid: bf[1] === "j" ? "ja" : "nein", bewertungId: bf[2] };
  const ig = /^ig:([jnw]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(daten);
  if (ig) return { art: "instagram", entscheid: ig[1] === "j" ? "ja" : ig[1] === "n" ? "nein" : "weg", beitragId: ig[2] };
  const ap = /^ap:([rjn])$/.exec(daten);
  if (ap) return { art: "abo", schritt: ap[1] === "r" ? "angebot" : ap[1] === "j" ? "ja" : "nein" };
  return null;
}

/** Die Beschriftung des getippten Knopfs — aus der Nachricht, die Telegram mitschickt. */
export function tastenText(t: Tastatur | undefined, daten: string): string | null {
  for (const zeile of t?.inline_keyboard ?? []) {
    for (const taste of zeile) if (taste.callback_data === daten) return taste.text;
  }
  return null;
}

const istArt = (praefix: "a:" | "r:") => (zeile: Taste[]) => zeile.some((t) => t.callback_data?.startsWith(praefix));

/**
 * Nach der Wahl: die Knoepfe dieser Art werden EINE Zeile "✓ …", die nichts
 * mehr ausloest. Der Rest (Verweise, die jeweils andere Art) bleibt stehen.
 */
export function nachWahl(t: Tastatur | undefined, art: "antwort" | "rpe", bestaetigung: string): Tastatur {
  const betroffen = istArt(art === "antwort" ? "a:" : "r:");
  const zeilen = t?.inline_keyboard ?? [];
  const erste = zeilen.findIndex(betroffen);
  const rest = zeilen.filter((z) => !betroffen(z));
  const haken: Taste[] = [{ text: `✓ ${bestaetigung}`, callback_data: "x" }];
  if (erste < 0) return { inline_keyboard: [haken, ...rest] };
  return { inline_keyboard: [...rest.slice(0, erste), haken, ...rest.slice(erste)] };
}

/** Eine ueberholte Frage: ihre Antwort-Knoepfe verschwinden, alles andere bleibt. */
export function ohneAntworten(t: Tastatur | undefined): Tastatur {
  return { inline_keyboard: (t?.inline_keyboard ?? []).filter((z) => !istArt("a:")(z)) };
}
