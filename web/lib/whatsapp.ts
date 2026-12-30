// WhatsApp Cloud API (Meta) — der Eingang: was ein Athlet uns schickt.
//
// Einrichtung: ANLEITUNG-WHATSAPP.md. Verknuepft wird wie bei Telegram ueber
// einen Code aus dem Coach-Chat ("LINK ABC123", vorausgefuellt per wa.me).
//
// ── STAND 26.09.2026 ──────────────────────────────────────────────────────
// Bis hierher verstand dieser Eingang nur Text, und jede andere Nachricht
// verschwand ohne Antwort — dieselbe Klasse wie das PDF, das bis zum 18.08.
// ueber Telegram verschwand. Er kannte weder die offene Einrichtung
// (einrichtungHinweis) noch doppelte Zustellungen (Meta wiederholt einen
// Webhook, bis er bestaetigt ist). Jetzt folgt er Schritt fuer Schritt dem
// Telegram-Eingang (lib/telegram.ts): Fotos gehen als Bild an den Coach,
// Sprachnachrichten werden transkribiert, PDFs gelesen und gemerkt,
// GPX-Dateien als Strecke genommen, und Antworten lassen sich antippen.
// Die Regeln dahinter (Groessen, Drosseln, Dateiarten, der Foto-Hinweis) sind
// dieselben Funktionen wie dort, nicht Kopien davon.
//
// Der Ausgang liegt in lib/whatsappVersand.ts, die Leitung in
// lib/whatsappApi.ts, das 24-Stunden-Fenster in lib/whatsappFenster.ts.

import { askCoach, coachNameFuer, linkCodeEinloesen } from "./chatbot";
import { bewertungsKnopf } from "./bewertungAntwort";
import { bewertungsSchritt } from "./bewertung";
import {
  addCoachMessage,
  addMemoryEntry,
  beanspruecheUpdate,
  getAthleteProfile,
  getUserIdByExternalId,
  gibUpdateFrei,
  hatNachrichtNach,
} from "./repo";
import { bewerteEinheit, rueckfrageMitSkala } from "./rpeAblauf";
import { aboPauseAntwort } from "./budget";
import { CHAT_REGEL, DOKUMENT_REGEL, pruefeUndZaehle, sperrText } from "./rateLimit";
import { dispatchProactiveCheck } from "./proactive";
import { fotoNachricht, portionsHinweis } from "./fotoHinweis";
import { einrichtungHinweis, MAX_DOKUMENT_BYTES } from "./telegram";
import { audioFormatAus, bildTypFuer, dokumentArt, SPRACH_MARKER } from "./telegramDatei";
import { MAX_AUDIO_BYTES, sprachFehlerText, transkribiere } from "./transkription";
import { extractTrainingHistoryFromPdf } from "./trainingHistory";
import { verarbeiteGpxAnhang } from "./gpxAnhang";
import { durchsVorliebenTor } from "./gespraechsStand";
import { morgenNotiert } from "./telegramTasten";
import { rpeBestaetigung } from "./rpeSkala";
import { MORGEN_KARTE, morgenKarteOffen } from "./morgenCheck";
import { speichereMorgenItem } from "./morgenKarteSpeichern";
import { todayIsoIn } from "./time";
import { zuWhatsApp } from "./textFormat";
import { gelesenUndSchreibt, knopfNachricht, ladeMedium, listenNachricht, MediumZuGross, sendeNachricht } from "./whatsappApi";
import { ABO_BESTAETIGUNG_KNOEPFE, leseWhatsAppTipp, morgenSchritt, MORGEN_KNOPF, nachfrageSchritt } from "./whatsappFassung";
import { merkeEingang, merkeZustellFehler, nimmAusstehend, ladeWhatsAppStand } from "./whatsappFenster";
import { idAusPayload } from "./whatsappVorlage";
import { sendWhatsAppMessage } from "./whatsappVersand";
import { verbucheWhatsAppStatus, type WhatsAppStatus } from "./whatsappKosten";

// Der Ausgang bleibt unter dem alten Namen erreichbar (Tests, Skripte).
export { sendWhatsAppMessage } from "./whatsappVersand";

type Medium = { id: string; mime_type?: string; caption?: string; filename?: string; voice?: boolean };

export type WhatsAppEingang = {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  image?: Medium;
  audio?: Medium;
  document?: Medium;
  sticker?: Medium;
  video?: Medium;
  /** Tipp auf den Knopf einer VORLAGE (Schnellantwort). */
  button?: { payload?: string; text?: string };
  /** Tipp auf einen Knopf oder eine Listenzeile unter einer normalen Nachricht. */
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string; description?: string };
  };
  /** Worauf sich die Nachricht bezieht — bei einem Tipp: unsere Nachricht. */
  context?: { id?: string; from?: string };
};

export type WhatsAppWebhookBody = {
  entry?: {
    changes?: {
      value?: {
        messages?: WhatsAppEingang[];
        statuses?: WhatsAppStatus[];
      };
    }[];
  }[];
};

/** Spiel zwischen "unsere Frage ging raus" (Sekunden) und "danach kam etwas Neues" — wie bei Telegram. */
const UEBERHOLT_SPIEL_MS = 5_000;

const NICHT_VERKNUEPFT =
  "Diese Nummer ist noch nicht mit einem Konto verknüpft. Öffne in der App den Coach-Chat → „WhatsApp verknüpfen“ und schick mir den Code, der dort erscheint.\n\n[[link: Coach-Chat öffnen | /coach]]";

const NICHT_GEFUNDEN =
  "Diese Nachricht finde ich nicht mehr — alles, was ich dir geschrieben habe, steht im Coach-Chat der App.\n\n[[link: Coach-Chat öffnen | /coach]]";

/**
 * "schreibt …" anzeigen, solange `arbeit` laeuft. WhatsApp blendet die Anzeige
 * nach 25 Sekunden aus; eine Modellantwort dauert gemessene 30 bis 55 — also
 * alle 20 Sekunden erneuern. Der Timer stoppt in jedem Fall (finally), sonst
 * haelt er die Vercel-Function offen.
 */
async function mitSchreibanzeige<T>(messageId: string, arbeit: () => Promise<T>): Promise<T> {
  void gelesenUndSchreibt(messageId);
  const timer = setInterval(() => void gelesenUndSchreibt(messageId), 20_000);
  try {
    return await arbeit();
  } finally {
    clearInterval(timer);
  }
}

/** Ein Tipp auf "Ganze Nachricht" in einer Vorlage: die wartende Nachricht holen. */
async function holeWartendeNachricht(userId: string, from: string, payload: string | undefined): Promise<void> {
  const id = idAusPayload(payload);
  const eintrag = id ? await nimmAusstehend(userId, id) : null;
  if (!eintrag) {
    await sendWhatsAppMessage(from, NICHT_GEFUNDEN);
    return;
  }
  // Eine Nachricht der Bewertung behaelt ihre Sendezeit: an ihr erkennt
  // bewertungsKnopf (lib/bewertungAntwort.ts) den Tipp in der Liste. Mit der
  // Zeit des Abholens faende er die gespeicherte Frage nicht, und kam seither
  // die Rueckmeldung zum Training mit ihrer Skala, wuerde eine „4“ dort
  // gespeichert statt als Bewertung (wie bei Telegram vor 33d7f8e).
  const am = new Date(eintrag.am);
  const gesendetUm = bewertungsSchritt(eintrag.text) && !Number.isNaN(am.getTime()) ? am : undefined;
  await sendWhatsAppMessage(from, eintrag.text, gesendetUm);
  // Warten noch aeltere? Dann ein Satz dazu, statt sie still liegen zu lassen.
  const rest = (await ladeWhatsAppStand(userId)).ausstehend.length;
  if (rest > 0) {
    await sendWhatsAppMessage(
      from,
      rest === 1
        ? "Eine ältere Nachricht wartet noch — tipp dort auf «Ganze Nachricht», oder lies sie im Coach-Chat."
        : `${rest} ältere Nachrichten warten noch — tipp dort jeweils auf «Ganze Nachricht», oder lies sie im Coach-Chat.`,
    );
  }
}

/** Ein Tipp auf einen Knopf oder eine Listenzeile unter einer unserer Nachrichten. */
async function handleTipp(userId: string, from: string, msg: WhatsAppEingang, zeitzone: string | null | undefined): Promise<void> {
  const tipp = msg.interactive?.button_reply ?? msg.interactive?.list_reply;
  const gelesen = leseWhatsAppTipp(tipp?.id);
  if (!gelesen) {
    // Nicht von uns (oder eine alte Form): der Titel ist, was der Athlet
    // gewaehlt hat — wie eine getippte Nachricht behandeln.
    if (tipp?.title) await antworte(userId, from, msg.id!, tipp.title);
    return;
  }
  const { daten, gesendetSek } = gelesen;

  if (daten.art === "erledigt") return;

  if (daten.art === "abo") {
    await handleAboTipp(userId, from, daten.schritt, msg.context?.id ?? `${from}:${tipp!.id}:${msg.id}`);
    return;
  }

  if (daten.art === "rpe") {
    // Derselbe Tipp zweimal (die Liste bleibt tippbar): nur einmal bestaetigen. Die Nachricht
    // gehoert zum Schluessel: auf die Rueckfrage darf er dieselbe Zahl nochmals antippen.
    if (!(await beanspruecheUpdate("whatsapp-rpe", `${from}:${tipp!.id}:${msg.context?.id ?? ""}`))) return;
    // Ueber userId gefiltert: bewerten laesst sich nur eine EIGENE Einheit.
    const { ok, rueckfrage } = await bewerteEinheit(userId, daten.activityId, daten.wert, "knopf");
    if (ok && rueckfrage) {
      // Passt die Zahl nicht zum Puls, fragt EINE Nachricht nach, mit derselben Skala (R-130).
      const frage = rueckfrageMitSkala(rueckfrage, daten.activityId);
      await addCoachMessage(userId, "assistant", frage);
      await sendWhatsAppMessage(from, frage);
      return;
    }
    await sendWhatsAppMessage(from, ok ? `✓ ${rpeBestaetigung(daten.wert)}` : "Diese Einheit gibt es nicht mehr.");
    return;
  }

  if (daten.art === "morgen" || daten.art === "morgenAntwort") {
    if (!(await beanspruecheUpdate("whatsapp-morgen", `${userId}:${tipp!.id}`))) return;
    if (!morgenKarteOffen(daten.datum, todayIsoIn(zeitzone))) {
      await sendWhatsAppMessage(from, "Dieser Morgen ist vorbei.");
      return;
    }
    const antwort = daten.art === "morgenAntwort";
    const r = antwort
      ? await speichereMorgenItem(userId, daten.datum, daten.feld, daten.wert, true)
      : await speichereMorgenItem(userId, daten.datum, MORGEN_KARTE[daten.werte.length - 1].schluessel, daten.werte[daten.werte.length - 1]);
    if (!r.ok) {
      await sendWhatsAppMessage(from, r.fehler);
      return;
    }
    // Der naechste Schritt, sonst die Rueckfrage zu einer Zahl, die nicht zum Rest passt (R-130), sonst der Haken.
    const offen = r.stand.nachfrage?.[0];
    const s =
      daten.art === "morgen" && daten.werte.length < MORGEN_KARTE.length
        ? morgenSchritt(daten.datum, daten.werte)
        : offen
          ? nachfrageSchritt(daten.datum, offen)
          : null;
    if (s) await sendeNachricht(from, listenNachricht(zuWhatsApp(s.text), MORGEN_KNOPF, s.zeilen));
    else await sendWhatsAppMessage(from, morgenNotiert(r.stand));
    return;
  }

  // Eine Antwort. DIE REGEL VOM WEB-CHAT: sie gilt nur fuer die JUENGSTE Frage.
  const antwort = tipp?.title?.trim();
  if (!antwort) return;
  // Ausser unter einer Nachricht der Bewertung: dort gilt der Tipp, solange
  // die Bewertung offen ist — wie bei Telegram (lib/bewertungAntwort.ts).
  if (gesendetSek != null) {
    const bewertung = await bewertungsKnopf(userId, antwort, new Date(gesendetSek * 1000)).catch((err) => {
      console.error(`Bewertung per Knopf fehlgeschlagen für ${userId}:`, err);
      return null;
    });
    if (bewertung) {
      await sendWhatsAppMessage(from, bewertung.text);
      return;
    }
  }
  if (gesendetSek != null && (await hatNachrichtNach(userId, new Date(gesendetSek * 1000 + UEBERHOLT_SPIEL_MS)))) {
    await sendWhatsAppMessage(from, "Diese Frage ist schon weiter — schreib mir einfach.");
    return;
  }
  // Zwei Tipps kurz hintereinander (auch auf zwei verschiedene Knoepfe) duerfen
  // nur EINE Antwort ausloesen — sonst zwei bezahlte Modellaufrufe.
  if (!(await beanspruecheUpdate("whatsapp-knopf", msg.context?.id ?? `${from}:${gesendetSek}`))) return;
  await antworte(userId, from, msg.id!, antwort);
}

/**
 * Die Knoepfe der Abo-Pause — dieselben drei Schritte wie bei Telegram
 * (lib/telegram.ts handleAboKnopf): anbieten mit Datum und Betrag, ja,
 * abbrechen. Ohne Modell; Stripe laedt erst, wer tippt.
 */
async function handleAboTipp(userId: string, from: string, schritt: "angebot" | "ja" | "nein", schluessel: string): Promise<void> {
  if (schritt === "nein") {
    await sendWhatsAppMessage(from, "Alles klar — die Pause läuft weiter.");
    return;
  }
  const { reaktivierungsAngebot, reaktiviereAbo } = await import("./aboPauseAblauf");
  if (schritt === "angebot") {
    const r = await reaktivierungsAngebot(userId);
    if (!r.ok) {
      await sendWhatsAppMessage(from, r.text);
      return;
    }
    await sendeNachricht(from, knopfNachricht(zuWhatsApp(r.text), ABO_BESTAETIGUNG_KNOEPFE));
    return;
  }
  // Die Kennung der Nachricht mit dem Knopf: zwei Tipps auf „Ja“ ergeben
  // EINEN Aufruf bei Stripe.
  if (!(await beanspruecheUpdate("whatsapp-abo", schluessel))) return;
  const r = await reaktiviereAbo(userId);
  if (!r.ok) await gibUpdateFrei("whatsapp-abo", schluessel);
  await sendWhatsAppMessage(from, r.text);
}

/** Wie eine getippte Nachricht: derselbe Weg, derselbe Verlauf. */
async function antworte(userId: string, from: string, messageId: string, text: string): Promise<void> {
  const reply = await mitSchreibanzeige(messageId, () => askCoach(userId, text));
  await sendWhatsAppMessage(from, reply);
}

/** Ein Foto — geht als BILD an den Coach, der selbst entscheidet, worum es geht (wie bei Telegram). */
async function handleBild(userId: string, from: string, messageId: string, bild: Medium, indexFingerCm: number | null | undefined): Promise<void> {
  try {
    const { daten } = await ladeMedium(bild.id, MAX_DOKUMENT_BYTES);
    const typ = bildTypFuer(bild.mime_type);
    const reply = await mitSchreibanzeige(messageId, () =>
      askCoach(userId, fotoNachricht(bild.caption), [{ data: daten.toString("base64"), mediaType: typ }], portionsHinweis(indexFingerCm)),
    );
    await sendWhatsAppMessage(from, reply);
  } catch (err) {
    console.error(`WhatsApp-Foto: Verarbeitung fehlgeschlagen für User ${userId}:`, err);
    await sendWhatsAppMessage(
      from,
      err instanceof MediumZuGross ? "Das Foto ist zu gross (max. 10 MB)." : "Das Foto konnte ich gerade nicht verarbeiten — versuch's nochmal.",
    );
  }
}

/** Eine Sprachnachricht: holen, transkribieren, als Text an den Coach (wie bei Telegram, ohne Sprachausgabe). */
async function handleSprache(userId: string, from: string, messageId: string, ton: Medium): Promise<void> {
  const format = audioFormatAus(ton.mime_type, ton.filename);
  if (!format) {
    await sendWhatsAppMessage(from, `Dieses Audioformat (${ton.mime_type ?? "unbekannt"}) kann ich nicht lesen — eine normale Sprachnachricht geht.`);
    return;
  }
  // Derselbe Zaehler wie bei Telegram und im Web — VOR dem Download.
  const drossel = await pruefeUndZaehle("transkription", userId, CHAT_REGEL);
  if (!drossel.erlaubt) {
    await sendWhatsAppMessage(from, sperrText(drossel.sperreSekunden));
    return;
  }
  try {
    await mitSchreibanzeige(messageId, async () => {
      const { daten } = await ladeMedium(ton.id, MAX_AUDIO_BYTES);
      // WhatsApp nennt keine Dauer — die Grenze setzt hier die Dateigroesse.
      const t = await transkribiere(userId, { base64: daten.toString("base64"), format: format.format });
      if (!t.ok) {
        await sendWhatsAppMessage(from, sprachFehlerText(t));
        return;
      }
      const reply = await askCoach(userId, `${SPRACH_MARKER}${t.text}`);
      await sendWhatsAppMessage(from, reply);
    });
  } catch (err) {
    console.error(`WhatsApp-Sprachnachricht: Verarbeitung fehlgeschlagen für User ${userId}:`, err);
    await sendWhatsAppMessage(
      from,
      err instanceof MediumZuGross
        ? "Die Aufnahme ist zu gross. Sag es mir in zwei Teilen."
        : "Die Sprachnachricht konnte ich gerade nicht verarbeiten — schreib es mir kurz als Text.",
    );
  }
}

/** Ein Dokument: Bild wie ein Foto, PDF lesen und merken, GPX als Strecke, sonst eine ehrliche Absage. */
async function handleDokument(userId: string, from: string, messageId: string, doc: Medium, indexFingerCm: number | null | undefined): Promise<void> {
  const art = dokumentArt(doc.mime_type, doc.filename);
  const name = doc.filename ?? "Dokument";
  const caption = doc.caption ?? "";

  if (art === "bild") {
    await handleBild(userId, from, messageId, doc, indexFingerCm);
    return;
  }
  if (art === "unbekannt") {
    await sendWhatsAppMessage(
      from,
      `${name} kann ich nicht lesen — ich verstehe PDFs, Fotos, GPX-Streckendateien und Sprachnachrichten. Text schreibst du mir am besten direkt hier rein.`,
    );
    return;
  }
  if (art === "pdf") {
    // Eigener Zaehler VOR dem Download: die PDF-Auswertung ist der teuerste
    // Einzelaufruf des Projekts. Derselbe Bucket wie Telegram und das Web.
    const drossel = await pruefeUndZaehle("dokument", userId, DOKUMENT_REGEL);
    if (!drossel.erlaubt) {
      await sendWhatsAppMessage(from, sperrText(drossel.sperreSekunden));
      return;
    }
  }
  try {
    await mitSchreibanzeige(messageId, async () => {
      const { daten } = await ladeMedium(doc.id, MAX_DOKUMENT_BYTES);
      if (art === "gpx") {
        const ergebnis = await verarbeiteGpxAnhang(userId, name, daten.toString("utf8"), caption);
        await sendWhatsAppMessage(from, await durchsVorliebenTor(userId, (ergebnis.ok ? "🗺️ " : "") + ergebnis.text));
        return;
      }
      const ergebnis = await extractTrainingHistoryFromPdf(daten.toString("base64"), userId);
      if (!ergebnis.ok) {
        await sendWhatsAppMessage(from, `${name} konnte ich nicht lesen: ${ergebnis.error}`);
        return;
      }
      await addMemoryEntry(userId, `${name}:\n${ergebnis.summary}`, `pdf:${name}`);
      // Die Bestaetigung zuerst und fuer sich — sie haengt damit an nichts,
      // was beim folgenden Coach-Aufruf noch schiefgehen kann.
      await sendWhatsAppMessage(from, await durchsVorliebenTor(userId, `📄 ${name} gelesen — ${ergebnis.summary.length} Zeichen liegen jetzt dauerhaft in meinem Gedaechtnis.`));
      const reply = await askCoach(userId, caption.trim() || `(Ich habe dir "${name}" geschickt — es steht jetzt in deinem Gedaechtnis.)`);
      await sendWhatsAppMessage(from, reply);
    });
  } catch (err) {
    console.error(`WhatsApp-Dokument: Verarbeitung fehlgeschlagen für User ${userId}:`, err);
    await sendWhatsAppMessage(
      from,
      err instanceof MediumZuGross ? `${name} ist zu gross (max. 10 MB).` : `${name} konnte ich gerade nicht verarbeiten — versuch es nochmal.`,
    );
  }
}

async function verknuepfe(from: string, code: string): Promise<void> {
  // Die Verknuepfung beginnt mit einer Nachricht des Athleten — das Fenster ist offen.
  const userId = code ? await linkCodeEinloesen("whatsapp", code, from, { letzteEingehende: new Date().toISOString() }) : null;
  if (!userId) {
    await sendWhatsAppMessage(
      from,
      "Dieser Code ist ungültig oder abgelaufen (oder fehlt). Hol dir im Coach-Chat der App einen neuen — „WhatsApp verknüpfen“ — und schick ihn mir.\n\n[[link: Coach-Chat öffnen | /coach]]",
    );
    return;
  }
  // Wie bei Telegram: EIN Absender, der Coach stellt sich mit seinem Namen vor.
  const name = await coachNameFuer(userId).catch(() => "");
  await sendWhatsAppMessage(
    from,
    `${name ? `Hey, ich bin ${name} — dein Coach. ` : "Verbunden! "}Ab jetzt schreibe ich dir hier: morgens, nach dem Training, und wenn etwas auffällt. Du kannst mir jederzeit schreiben, Fotos oder Sprachnachrichten schicken — ich kenne dein Training, deinen Plan und deine Daten.\n\nSpeichere diese Nummer als Kontakt, zum Beispiel als «Sniixx Coach» — sonst zeigt WhatsApp nur die Nummer.\n\nHast du einen Tag lang nicht geschrieben, kommt meine nächste Nachricht als kurzer Hinweis mit dem Knopf «Ganze Nachricht». Ein Tipp darauf, und sie ist da.`,
  );
}

async function handleNachricht(msg: WhatsAppEingang): Promise<void> {
  if (!msg.id || !msg.from) return;
  // Meta wiederholt einen Webhook, bis er bestaetigt ist — und bestaetigt
  // heisst bei uns "200 nach dem Lesen", nicht "fertig verarbeitet". Ohne
  // Reservierung kostete eine Wiederholung einen zweiten Modellaufruf.
  if (!(await beanspruecheUpdate("whatsapp", msg.id))) return;
  const from = msg.from;
  // Jede Nachricht des Athleten oeffnet das 24-Stunden-Fenster.
  await merkeEingang(from).catch((err) => console.error("WhatsApp: Eingang nicht gemerkt:", err));

  const text = msg.type === "text" ? (msg.text?.body ?? "").trim() : "";
  if (text && /^link\b/i.test(text)) {
    await verknuepfe(from, text.replace(/^link/i, "").trim());
    return;
  }

  const userId = await getUserIdByExternalId("whatsapp", from);
  if (!userId) {
    // Eine Reaktion oder ein Sticker einer fremden Nummer verdient keine Antwort.
    if (msg.type !== "reaction" && msg.type !== "sticker") await sendWhatsAppMessage(from, NICHT_VERKNUEPFT);
    return;
  }
  // Jede eingehende Nachricht ist ein Lebenszeichen — Gelegenheit, einen
  // liegengebliebenen Hintergrund-Sync nachzuholen (wie bei Telegram).
  try {
    dispatchProactiveCheck(userId);
  } catch {
    // ausserhalb eines Request-Kontexts: bewusst still
  }

  // Einrichtung noch offen: kein Coach-Gespraech, nur der Weg in die App.
  const profil = await getAthleteProfile(userId).catch(() => null);
  if (profil && !profil.coachIntroCompleted) {
    await sendWhatsAppMessage(from, einrichtungHinweis());
    return;
  }

  // Abo pausiert: die automatische Antwort mit dem Knopf (lib/aboPause.ts),
  // VOR Foto, PDF und Sprachnachricht, die sonst schon ein Modell rufen.
  // Ein Tipp auf einen Knopf geht durch — darunter liegt „Abo aktivieren“
  // selbst. Ein Daumen hoch bleibt unbeantwortet wie sonst auch.
  if (!["interactive", "button", "reaction", "sticker"].includes(msg.type ?? "")) {
    const pause = await aboPauseAntwort(userId);
    if (pause) {
      await sendWhatsAppMessage(from, pause);
      return;
    }
  }

  switch (msg.type) {
    case "text":
      if (text) await antworte(userId, from, msg.id, text);
      return;
    case "button":
      await holeWartendeNachricht(userId, from, msg.button?.payload);
      return;
    case "interactive":
      await handleTipp(userId, from, msg, profil?.timezone);
      return;
    case "image":
      if (msg.image) await handleBild(userId, from, msg.id, msg.image, profil?.indexFingerCm);
      return;
    case "audio":
      if (msg.audio) await handleSprache(userId, from, msg.id, msg.audio);
      return;
    case "document":
      if (msg.document) await handleDokument(userId, from, msg.id, msg.document, profil?.indexFingerCm);
      return;
    case "reaction":
    case "sticker":
      // Wie bei Telegram: ein Daumen hoch ist keine Frage.
      return;
    case "video":
      await sendWhatsAppMessage(from, "Videos kann ich nicht ansehen. Schick mir ein Foto oder beschreib kurz, was du zeigen willst.");
      return;
    default:
      await sendWhatsAppMessage(from, "Das kann ich nicht lesen — ich verstehe Text, Fotos, Sprachnachrichten, PDFs und GPX-Dateien.");
  }
}

/** Metas Status zu einer unserer Nachrichten: Kosten verbuchen, Absagen merken. */
async function handleStatus(s: WhatsAppStatus): Promise<void> {
  await verbucheWhatsAppStatus(s);
  if (s.status === "failed" && s.recipient_id) {
    const f = s.errors?.[0];
    const titel = f?.error_data?.details ?? f?.message ?? f?.title ?? "Zustellung fehlgeschlagen";
    console.warn(`WhatsApp: Nachricht ${s.id} an ${s.recipient_id.slice(0, 4)}… nicht zugestellt (${f?.code ?? "?"}): ${titel}`);
    await merkeZustellFehler(s.recipient_id, { code: f?.code ?? null, titel }).catch(() => {});
  }
}

export async function handleWhatsAppUpdate(body: WhatsAppWebhookBody): Promise<void> {
  for (const eintrag of body.entry ?? []) {
    for (const aenderung of eintrag.changes ?? []) {
      for (const s of aenderung.value?.statuses ?? []) {
        try {
          await handleStatus(s);
        } catch (err) {
          console.error("WhatsApp-Status: Verarbeitung fehlgeschlagen:", err);
        }
      }
      for (const msg of aenderung.value?.messages ?? []) {
        // Eine kaputte Nachricht darf die naechste im selben Webhook nicht mitreissen.
        try {
          await handleNachricht(msg);
        } catch (err) {
          console.error("WhatsApp-Eingang: Verarbeitung fehlgeschlagen:", err);
        }
      }
    }
  }
}
