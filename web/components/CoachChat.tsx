"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ABO_AKTIVIEREN_PFAD, leseMarker } from "@/lib/chatMarker";
import { mitGarminDaten } from "@/lib/garminNennung";
import GarminNennung from "@/components/GarminNennung";
import { pdfKnopfText, pdfPfad } from "@/lib/essplanDatei";
import RpeSkala from "@/components/coach/RpeSkala";
import MorgenKarte from "@/components/coach/MorgenKarte";
import ChatVideo from "@/components/coach/ChatVideo";
import { abonniereYoutubeErlaubt, leseYoutubeErlaubt, setzeYoutubeErlaubt } from "@/components/plan/UebungVideo";
import { sucheAdresse } from "@/lib/uebungVideos";
import type { MorgenStand } from "@/lib/morgenCheck";
import ChatVerbindungen, { type VerbindungsStatus } from "@/components/ChatVerbindungen";
import FormatierterText from "@/components/FormatierterText";
import AutoTextarea from "@/components/AutoTextarea";
import SprachAufnahme from "@/components/SprachAufnahme";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { minutenAlsUhr, minutenJetzt } from "@/components/useOrtszeit";
import { SPRACH_MARKER } from "@/lib/telegramDatei";

type AttachmentMeta = { name: string; mediaType: string };
type Attachment = AttachmentMeta & { dataBase64: string };
type Msg = {
  role: "user" | "assistant";
  content: string;
  attachments?: AttachmentMeta[];
  /** "14:32" in der Zeitzone des Athleten — serverseitig gesetzt, lokal aus der Uhr. */
  uhr?: string;
  /** "2026-09-06" — der Schluessel fuer die Tages-Trenner. */
  tag?: string;
};

// Vorschläge werden beim Klick als ECHTE Nachricht des Athleten gesendet —
// sie dürfen deshalb nichts über ihn behaupten. Ein früherer Chip lautete
// "Mein Knie zwickt ein bisschen."; ein Klick darauf schrieb dem Coach eine
// Verletzung zu, die es nicht gab, und der Athlet hielt es später für eine
// Halluzination des Modells. Jetzt nur noch Fragen, keine Aussagen.
// Die Essensfrage kommt aus der eigenen Sportart (lib/sportBeispiele.ts) —
// vorher fragte auch eine Radfahrerin "vor dem Longrun".
const vorschlaege = (essenFrage: string) => ["Wie war meine Woche?", "Wie erholt bin ich gerade?", essenFrage, "Passt der Plan diese Woche noch?"];

const MAX_ATTACHMENTS = 3;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_DIMENSION = 1568; // Anthropic skaliert intern ohnehin nicht höher auf — grösser schicken kostet nur mehr Tokens.

const chip =
  "rounded-full border border-hairline px-3 py-1.5 text-[12.5px] text-muted transition-colors hover:border-rule hover:text-ink disabled:opacity-40";
// 40 px, Radius 10 — die Form der Knoepfe aus der Vorlage, eine Stufe
// kleiner, so hoch wie das Eingabefeld daneben.
const rundKnopf =
  "grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-rule bg-surface text-[15px] text-muted transition-colors hover:border-ink hover:text-ink disabled:opacity-40";

function arrayBufferToBase64(buf: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function resizeImageToBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas nicht verfügbar");
  ctx.drawImage(bitmap, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Bild konnte nicht verarbeitet werden"))), "image/jpeg", 0.85),
  );
  return arrayBufferToBase64(await blob.arrayBuffer());
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Datei konnte nicht gelesen werden"));
    reader.readAsDataURL(file);
  });
}

/** "Heute", "Gestern", sonst "Mi 03.09." — aus dem ISO-Tag, ohne Zeitzonen-Rechnung. */
function tagLabel(tag: string, heuteIso: string): string {
  if (tag === heuteIso) return "Heute";
  const d = new Date(`${tag}T00:00:00Z`);
  const gestern = new Date(`${heuteIso}T00:00:00Z`);
  gestern.setUTCDate(gestern.getUTCDate() - 1);
  if (d.getTime() === gestern.getTime()) return "Gestern";
  if (Number.isNaN(d.getTime())) return tag;
  const wt = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][d.getUTCDay()];
  return `${wt} ${tag.slice(8, 10)}.${tag.slice(5, 7)}.`;
}

export default function CoachChat({
  initialMessages,
  greeting,
  heuteIso,
  zeitzone,
  prefill,
  verbindungen,
  baldGeraete,
  linkCode,
  linkKanal,
  verbindungsFehler,
  verbundenMit,
  botUsername,
  whatsappNumber,
  coachName,
  einstellungen,
  rpeStand,
  morgenKarten,
  essenFrage,
  quelle,
}: {
  /** Fest im Kopf: von welchen Geraeten die Messwerte im Gespraech stammen (lib/coachQuelle.ts). */
  quelle?: string | null;
  /** Die Essensfrage unter den Vorschlaegen, je Sportart (lib/sportBeispiele.ts). */
  essenFrage: string;
  /**
   * Die Morgen-Karten im Verlauf ([[morgencheck: …]]) je Tag: was gewaehlt
   * ist und ob sie sich noch beantworten laesst (lib/morgenCheck.ts).
   */
  morgenKarten?: Record<string, { stand: MorgenStand; offen: boolean }>;
  /**
   * Das Empfinden der Einheiten, nach denen der Verlauf fragt ([[rpe: …]]) —
   * von /coach geladen (lib/repo.ts getRpeStand). Fehlt eine Einheit, faellt
   * ihre Skala weg (geloescht oder nicht die eigene).
   */
  rpeStand?: Record<string, { rpe: number | null; titel: string; offen?: boolean }>;
  /**
   * Das Einstellungs-Panel (Telegram, Auftreten, Morgennachricht) — als
   * fertiger Knoten von der Server-Seite, weil es Server Actions und
   * Profilwerte braucht. Steht dauerhaft neben dem Chat (ab lg), darunter
   * auf dem Handy — kein Aufklapper.
   */
  einstellungen?: ReactNode;
  initialMessages: Msg[];
  greeting: string;
  /** Heutiger Tag in der Zeitzone des Athleten — fuer "Heute"/"Gestern" an den Trennern. */
  heuteIso?: string;
  zeitzone?: string;
  prefill?: string;
  /** Der Name, den der Coach traegt (Kai, Ruben, Mila — lib/coachStil.ts). */
  coachName?: string;
  /** Verbindungsstatus für die [[verbinden]]-Karte. Kommt aus /coach. */
  verbindungen?: VerbindungsStatus;
  /** Die Zeile „Bald: …“ der Karte (lib/verbindungsStatus.ts baldFuerKarte). Kommt aus /coach. */
  baldGeraete?: string[];
  linkCode?: string;
  linkKanal?: string;
  verbindungsFehler?: string;
  verbundenMit?: string;
  botUsername?: string;
  whatsappNumber?: string;
}) {
  const syntheticGreeting = initialMessages.length === 0;
  const [messages, setMessages] = useState<Msg[]>(
    syntheticGreeting ? [{ role: "assistant", content: greeting }] : initialMessages,
  );
  // Aus einer Aktivitäts-Detailansicht vorausgefüllt (siehe
  // components/ActivitiesPanel.tsx) — der Athlet sieht die Frage vor dem
  // Senden und kann sie noch anpassen, statt dass sie automatisch abgeht.
  const [input, setInput] = useState(prefill ?? "");
  const [busy, setBusy] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Videos, die der Coach angehaengt hat ([[video: …]], components/coach/
  // ChatVideo.tsx). Dieselbe Einwilligung wie auf /plan: gemerkt (nur dieser
  // Browser) oder einmalig je Video-ID. Offen ist hoechstens eins — sonst
  // spielten zwei Videos gleichzeitig. Der Schluessel enthaelt die Nachricht,
  // weil dasselbe Video in zwei Antworten stehen kann.
  const youtubeGemerkt = useSyncExternalStore(abonniereYoutubeErlaubt, leseYoutubeErlaubt, () => false);
  const [youtubeEinmal, setYoutubeEinmal] = useState<ReadonlySet<string>>(() => new Set());
  const [offenesVideo, setOffenesVideo] = useState<string | null>(null);
  const videoErlauben = (videoId: string, merken: boolean) => {
    if (merken) setzeYoutubeErlaubt(true);
    setYoutubeEinmal((alt) => new Set(alt).add(videoId));
  };
  const videoNachfragen = () => {
    setzeYoutubeErlaubt(false);
    setYoutubeEinmal(new Set());
    setOffenesVideo(null);
  };

  // Beim Öffnen des Chats direkt ans Ende springen: bisher wurde nur beim
  // Senden/Streamen gescrollt, sodass man einen langen Verlauf oben beim
  // ÄLTESTEN Eintrag begann und erst manuell nach unten scrollen musste.
  // Bewusst ohne "smooth" (Sprung statt Animation — man will sofort die
  // neuste Nachricht sehen) und über scrollTop statt scrollIntoView, damit
  // nur der Chat-Container scrollt und nicht die ganze Seite mitspringt.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Sofort, nicht erst im nächsten Frame: der Verlauf ist bereits
    // serverseitig gerendert, die Höhen stehen also schon. requestAnimationFrame
    // allein reichte NICHT — in einem Tab, der gerade keine Frames zeichnet
    // (Hintergrund-Tab, minimiertes Fenster), feuert der Callback nicht, und der
    // Chat blieb beim ältesten Eintrag stehen.
    el.scrollTop = el.scrollHeight;
    // Zweiter Versuch nach dem Paint, falls sich Höhen noch ändern (Bilder,
    // Schriften) — dann ist der Sprung oben schon passiert und wird nur korrigiert.
    const id = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(id);
  }, []);

  async function handleFiles(fileList: FileList) {
    setAttachError(null);
    const files = Array.from(fileList);
    if (pendingAttachments.length + files.length > MAX_ATTACHMENTS) {
      setAttachError(`Maximal ${MAX_ATTACHMENTS} Anhänge pro Nachricht.`);
      return;
    }
    const next: Attachment[] = [];
    for (const file of files) {
      try {
        if (ALLOWED_IMAGE_TYPES.includes(file.type)) {
          next.push({ name: file.name, mediaType: "image/jpeg", dataBase64: await resizeImageToBase64(file) });
        } else if (file.type === "application/pdf") {
          if (file.size > MAX_PDF_BYTES) {
            setAttachError(`${file.name} ist zu gross (max. 4 MB) — grössere PDFs bitte unter «Mehr» → «Profil» hochladen.`);
            continue;
          }
          next.push({ name: file.name, mediaType: "application/pdf", dataBase64: await readFileAsBase64(file) });
        } else {
          setAttachError(`${file.name}: nur Fotos oder PDF werden unterstützt.`);
        }
      } catch {
        setAttachError(`${file.name} konnte nicht gelesen werden.`);
      }
    }
    setPendingAttachments((prev) => [...prev, ...next]);
  }

  /** Uhrzeit und Tag fuer eine Nachricht, die JETZT entsteht. */
  function jetzt(): { uhr: string; tag: string | undefined } {
    return { uhr: minutenAlsUhr(minutenJetzt(zeitzone || "Europe/Zurich")), tag: heuteIso };
  }

  async function send(text: string) {
    const content = text.trim();
    if ((!content && pendingAttachments.length === 0) || busy) return;
    const outgoing = pendingAttachments;
    setInput("");
    setPendingAttachments([]);
    setAttachError(null);
    setBusy(true);

    const userMsg: Msg = {
      role: "user",
      content,
      attachments: outgoing.length > 0 ? outgoing.map(({ name, mediaType }) => ({ name, mediaType })) : undefined,
      ...jetzt(),
    };
    const history = [...messages, userMsg];
    const antwort = (t: string): Msg => ({ role: "assistant", content: t, ...jetzt() });
    setMessages([...history, antwort("")]);

    // NUR die neue Nachricht geht raus, nicht mehr der ganze sichtbare Verlauf.
    //
    // Den Verlauf holt sich der Server jetzt selbst aus der Datenbank. Das
    // behebt zwei Dinge auf einmal: (1) alles, was seit dem Seitenaufruf
    // entstanden ist — eine Telegram-Unterhaltung, der Morgengruss, eine
    // Rueckmeldung nach dem Training — fehlte dem Coach hier komplett, weil
    // dieses Array es nicht kennt; (2) der Request-Body enthielt bei einem
    // laengeren Gespraech den kompletten Verlauf, was zusammen mit einem
    // Foto-Anhang unnoetig nah an Vercels 4.5-MB-Grenze fuehrte.
    const payloadMessages = [{ role: userMsg.role, content: userMsg.content, attachments: outgoing }];

    // Zwei Dinge, die vorher fehlten und zusammen den schlechtesten Ausgang
    // im Hauptkanal ergaben:
    //
    //   - KEIN signal am fetch. maxDuration steht auf 300 — der Athlet sah
    //     bis dahin "Coach denkt nach…" und konnte nichts tun.
    //   - Wird die Function bei 300 s hart abgeschnitten, endet der bereits
    //     offene Body einfach. reader.read() liefert dann `done`, der catch
    //     greift NICHT: die Antwort-Blase bleibt LEER, busy wird false, und
    //     es erscheint keinerlei Hinweis. Der getippte Text war zu diesem
    //     Zeitpunkt laengst durch setInput("") verworfen.
    //
    // Die Frist liegt knapp UNTER maxDuration: so gewinnt in aller Regel die
    // serverseitige Frist (lib/llm/chatAufruf.ts) und der Athlet bekommt eine
    // echte Meldung statt eines Abbruchs. Dieser hier ist die letzte Sicherung
    // fuer den Fall, dass der Stream gar nicht mehr endet.
    const abbruch = new AbortController();
    const timer = setTimeout(() => abbruch.abort(), 290_000);
    // Wann gesendet wurde — auf der Uhr des Browsers, fuer das Nachholen unten.
    const gesendetUm = Date.now();
    // Der getippte Text wird zurueckgegeben, wenn nichts ankam — sonst muss
    // der Athlet ihn neu tippen, ohne zu wissen, ob etwas passiert ist.
    const zurueckgeben = (hinweis: string) => {
      setMessages([...history, antwort(hinweis)]);
      if (content) setInput(content);
      setPendingAttachments(outgoing);
    };
    // Reisst der Strom ab ("Load failed"), laeuft der Zug auf dem Server meist
    // weiter, und die Antwort steht gleich im Verlauf. Bis zum 30.10. ging die
    // Nachricht hier sofort zurueck ins Feld — Alain schickte sie am 18.10.
    // dreimal und bekam drei Antworten (lib/antwortNachholen.ts). Jetzt wird
    // die gespeicherte Antwort geholt; zurueck ins Feld geht die Nachricht nur,
    // wenn sie gar nicht angekommen ist.
    const nachholen = async (maxMs: number): Promise<"geholt" | "nicht-angekommen" | "dauert"> => {
      setMessages([...history, antwort("⏳ Die Verbindung ist abgerissen — ich hole die Antwort …")]);
      const bis = Date.now() + maxMs;
      let angekommen = false;
      while (Date.now() < bis) {
        await new Promise((r) => setTimeout(r, 3_000));
        try {
          const r = await fetch("/api/coach/antwort", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            // seitMs auf der Uhr des Browsers: der Server zaehlt nur eine
            // Nachricht aus diesem Fenster (lib/antwortNachholen.ts).
            body: JSON.stringify({ text: content, seitMs: Date.now() - gesendetUm }),
          });
          if (!r.ok) continue;
          const j = (await r.json()) as { angekommen: boolean; antwort: string | null };
          if (j.antwort) {
            setMessages([...history, antwort(j.antwort)]);
            bottomRef.current?.scrollIntoView({ behavior: "smooth" });
            return "geholt";
          }
          angekommen ||= j.angekommen;
          // "Nie angekommen" erst nach einer Weile: die Route speichert die
          // Nachricht erst nach Drossel, Kontext und — bei einem PDF — nach
          // dessen Auswertung, oft Dutzende Sekunden. Mit Anhang deshalb erst
          // am Ende der Wartezeit.
          if (!angekommen && outgoing.length === 0 && Date.now() - gesendetUm >= 45_000) return "nicht-angekommen";
        } catch {
          // Netz noch weg — der naechste Versuch.
        }
      }
      return angekommen ? "dauert" : "nicht-angekommen";
    };
    // Angekommen, aber nach der ganzen Wartezeit keine Antwort: dann ist der Zug
    // auf dem Server nicht mehr am Laufen (maxDuration 300 s). Der Text geht
    // zurueck ins Feld — erst NACH dem Warten, sonst waere ein zweites Senden
    // genau die doppelte Frage, die dieser Weg verhindern soll.
    const dauert = () =>
      zurueckgeben("Deine Nachricht ist angekommen, aber die Antwort kam nicht durch. Lade die Seite neu — steht dann keine Antwort da, schick sie nochmal (sie steht wieder im Feld).");
    // Ein Fehlerstatus des Servers (Sitzung, Drossel, zu lang) ist eine echte
    // Antwort mit eigenem Text — kein Abriss, also nichts nachzuholen.
    let fehlerVomServer = false;

    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payloadMessages }),
        signal: abbruch.signal,
      });
      if (!res.ok) {
        fehlerVomServer = true;
        throw new Error(await res.text());
      }
      if (!res.body) throw new Error("Keine Antwort erhalten");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        const current = acc;
        setMessages([...history, antwort(current)]);
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }
      if (!acc.trim()) {
        const stand = await nachholen(150_000);
        if (stand === "dauert") dauert();
        else if (stand === "nicht-angekommen") {
          zurueckgeben("Da kam keine Antwort zurück — deine Nachricht steht wieder im Feld, schick sie einfach nochmal.");
        }
      }
    } catch (err) {
      if (fehlerVomServer) {
        zurueckgeben("Da ist etwas schiefgelaufen: " + (err instanceof Error ? err.message : "unbekannter Fehler"));
      } else {
        // Nach dem eigenen Abbruch (290 s) lebt der Zug auf dem Server kaum
        // noch: kurz nachsehen. Nach einem Netzabbruch laeuft er meist weiter.
        const abgebrochen = abbruch.signal.aborted;
        // 240 s: der Zug auf dem Server darf bis maxDuration (300 s) laufen.
        const stand = await nachholen(abgebrochen ? 30_000 : 240_000);
        if (stand === "dauert") dauert();
        else if (stand === "nicht-angekommen") {
          zurueckgeben(
            abgebrochen
              ? "Das hat zu lange gedauert — deine Nachricht steht wieder im Feld, versuch es nochmal."
              : "Die Verbindung ist abgerissen, und deine Nachricht kam nicht an — sie steht wieder im Feld, schick sie einfach nochmal.",
          );
        }
      }
    } finally {
      clearTimeout(timer);
      setBusy(false);
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }

  // Der Coach hängt Marker an seine Antwort ([[antworten: …]], [[verbinden]]).
  // Angezeigt wird nur der Text davor — siehe lib/chatMarker.ts.
  //
  // `imFluss` beim letzten Eintrag, solange gestreamt wird: der Marker kommt
  // zeichenweise an, und ein halb geschriebenes "[[antwo" darf nicht kurz als
  // Text aufblitzen.
  function sichtbarerText(m: Msg, imFluss: boolean): string {
    if (m.role !== "assistant") return m.content;
    return leseMarker(m.content, imFluss).text;
  }

  // Chips und Karte gelten nur für die JÜNGSTE Coach-Nachricht. Eine ältere
  // Frage nachträglich zu beantworten würde den Gesprächsfaden zerreissen.
  const letzte = messages[messages.length - 1];
  const letzteMarker =
    letzte?.role === "assistant" ? leseMarker(letzte.content) : { text: "", chips: [], verbinden: false };

  const name = coachName ?? "Coach";

  return (
    // ZWEI SPALTEN AB lg (15.09.2026): links das Gespraech, rechts dauerhaft
    // Telegram, Auftreten und Morgennachricht — kein Aufklapper. Der Athlet
    // wollte die Einstellungen sehen, nicht suchen. Unter lg steht die Spalte
    // unter dem Chat; die Seite rollt dann normal, der Chat behaelt seine
    // feste Hoehe.
    //
    // Ohne Panel (die Seite gibt keins mit) bleibt es bei einer Spalte —
    // sonst staende rechts ein leeres 22rem-Feld.
    <div
      className={
        einstellungen
          ? "mx-auto grid w-full max-w-[76rem] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start"
          : "mx-auto w-full max-w-[48rem]"
      }
    >
    {/* Die Hoehe ist der Rest zwischen Nav und Fusszeile: unter sm braucht die
        Fusszeile zwei bis drei Zeilen, deshalb dort mehr Abzug — sonst rollt
        die ganze Seite um ein paar Pixel, und die Eingabezeile springt beim
        Tippen. Steht der Erinnerungsbalken der Probezeit darueber, geht auch
        seine Hoehe ab (--balken-hoehe, app/globals.css), und unter md die
        der Leiste am unteren Rand (--leiste-hoehe, ab md 0). */}
    <div className="flex h-[calc(100dvh-12rem-var(--balken-hoehe,0px)-var(--leiste-hoehe,0px))] min-h-[24rem] min-w-0 flex-col sm:h-[calc(100dvh-10rem-var(--balken-hoehe,0px)-var(--leiste-hoehe,0px))]">
      <h1 className="sr-only">Gespräch mit {name}</h1>
      <header className="border-b border-hairline pb-3">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[12.5px] text-muted">
            <span className="text-ink">{name}</span> · dein Coach
          </p>
          <p className="hidden text-[12px] text-faint sm:block">Alles, was du hier schreibst, trägt er ein.</p>
        </div>
        <GarminNennung text={quelle} className="mt-0.5" />
      </header>

      {/* Rückmeldung vom OAuth-Rundlauf. Ohne das würde der Athlet, der aus
          der Verbindungs-Karte heraus abbricht oder in einen Anbieter-Fehler
          läuft, wortlos im Chat landen: der Fehlertext wird erzeugt und
          transportiert, hätte hier aber niemanden, der ihn anzeigt. */}
      {verbindungsFehler && (
        <div className="pt-3">
          <Hinweis art="gefahr">Das Verbinden hat nicht geklappt: {verbindungsFehler}</Hinweis>
        </div>
      )}
      {verbundenMit && !verbindungsFehler && (
        <div className="pt-3">
          <Hinweis>Verbunden. Ich hole deine Daten gleich im Hintergrund.</Hinweis>
        </div>
      )}

      {/* min-h: gibt der Container seine feste Hoehe auf (Panel offen), darf
          der Verlauf nicht auf null schrumpfen. */}
      <div ref={scrollRef} className="protokoll-scroll min-h-[10rem] flex-1 space-y-2.5 overflow-y-auto overscroll-contain py-4 pr-1">
        {messages.map((m, i) => {
          const naechste = messages[i + 1];
          const vorherige = messages[i - 1];
          // Ein Tages-Trenner, wo der Tag wechselt; die Uhrzeit nur an der
          // letzten Nachricht einer Folge derselben Rolle — sonst steht neben
          // jeder Blase eine Zahl, und das Gespräch liest sich wie ein Log.
          const trenner = m.tag && m.tag !== vorherige?.tag;
          const zeigeUhr = m.uhr && !(naechste && naechste.role === m.role && naechste.tag === m.tag);
          const istLetzte = i === messages.length - 1;
          const sichtbar = sichtbarerText(m, istLetzte && busy);
          const du = m.role === "user";
          return (
            <div key={i}>
              {trenner && (
                <div className="flex items-center gap-3 py-2 text-[11px] text-faint" aria-label={tagLabel(m.tag!, heuteIso ?? "")}>
                  <span className="h-px flex-1 border-t border-hairline" aria-hidden="true" />
                  {tagLabel(m.tag!, heuteIso ?? "")}
                  <span className="h-px flex-1 border-t border-hairline" aria-hidden="true" />
                </div>
              )}
              <div className={`flex flex-col ${du ? "items-end" : "items-start"}`}>
                <div
                  className={[
                    "max-w-[85%] whitespace-pre-wrap rounded-[12px] px-3.5 py-2 text-[13.5px] leading-relaxed text-ink",
                    du ? "bg-brand/12" : "bg-surface-2",
                  ].join(" ")}
                >
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1.5">
                      {m.attachments.map((a, j) => (
                        <span key={j} className="rounded-full border border-hairline px-2 py-0.5 text-[11px] text-muted">
                          📎 {a.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {sichtbar ? (
                    // Nur die Antworten des Coachs werden ausgezeichnet. Was der
                    // Athlet selbst tippt, bleibt woertlich stehen — schreibt er
                    // "**", meint er Sternchen.
                    du ? (
                      sichtbar
                    ) : (
                      <FormatierterText text={sichtbar} />
                    )
                  ) : !du && istLetzte && busy ? (
                    <span className="animate-pulse text-muted">{name} denkt nach…</span>
                  ) : null}
                </div>
                {/* Was der Code an eine Nachricht haengt (lib/chatMarker.ts):
                    Verweise in die App und die Skala nach dem Training. Anders
                    als die Chips unten gelten sie auch weiter oben im Verlauf —
                    ein Verweis veraltet nicht, und das Empfinden gehoert zu
                    einer Einheit, nicht zum Gespraech. */}
                {!du && !(istLetzte && busy) && (() => {
                  const marker = leseMarker(m.content);
                  const stand = marker.rpe ? rpeStand?.[marker.rpe] : undefined;
                  return (
                    <>
                      <GarminNennung text={marker.quelle && mitGarminDaten(marker.quelle)} className="px-1 pt-1" />
                      {/* Videos zur Antwort (find_exercise_video): eine Karte je
                          Video, so breit wie die Blase. Geladen wird erst nach
                          "Video laden" — siehe components/coach/ChatVideo.tsx. */}
                      {marker.videos.length > 0 && (
                        <div className="w-full max-w-[85%] space-y-2 pt-1.5 sm:max-w-[28rem]">
                          {marker.videos.map((v) => {
                            const schluessel = `${i}:${v.id}`;
                            return (
                              <ChatVideo
                                key={v.id}
                                video={v}
                                offen={offenesVideo === schluessel}
                                umschalten={() => setOffenesVideo((o) => (o === schluessel ? null : schluessel))}
                                gemerkt={youtubeGemerkt}
                                darfSpielen={youtubeGemerkt || youtubeEinmal.has(v.id)}
                                erlauben={(merken) => videoErlauben(v.id, merken)}
                                nachfragen={videoNachfragen}
                              />
                            );
                          })}
                        </div>
                      )}
                      {(marker.verweise.length > 0 || marker.pdfs.length > 0 || marker.aboAktivieren || marker.videoSuchen.length > 0) && (
                        <div className="flex flex-wrap gap-2 pt-1.5">
                          {/* Die automatische Antwort waehrend einer Abo-Pause:
                              im Web geht der Knopf auf /abo, dort steht die
                              Bestaetigung mit Datum und Betrag (lib/aboPause.ts). */}
                          {marker.aboAktivieren && (
                            <Link href={ABO_AKTIVIEREN_PFAD} className={chip}>
                              Abo wieder aktivieren →
                            </Link>
                          )}
                          {marker.verweise.map((v) => (
                            <Link key={v.pfad} href={v.pfad} className={chip}>
                              {v.text} →
                            </Link>
                          ))}
                          {/* Die PDFs zum Essplan: ein Link zum Herunterladen, ob
                              der Athlet danach gefragt hat oder sie angeboten
                              werden (in Telegram: Datei bzw. Knopf). Ein <a>,
                              kein <Link> — die Antwort ist eine Datei. */}
                          {marker.pdfs.map((p) => (
                            <a key={`${p.art}-${p.start}`} href={pdfPfad(p.art, p.start)} download className={chip}>
                              {pdfKnopfText(p.art)} ↓
                            </a>
                          ))}
                          {/* Kein Video ging (kein Treffer, Kontingent leer): die
                              Suche bei YouTube, ehrlich als Suche beschriftet wie
                              auf /plan. Ein neues Fenster — vorher laedt nichts. */}
                          {marker.videoSuchen.map((b) => (
                            <a key={b} href={sucheAdresse(b)} target="_blank" rel="noopener noreferrer" className={chip}>
                              Auf YouTube suchen ↗
                            </a>
                          ))}
                        </div>
                      )}
                      {marker.rpe && stand && (
                        <RpeSkala activityId={marker.rpe} anfang={stand.rpe} offen={stand.offen} schonGefragt={/wie anstrengend/i.test(marker.text)} />
                      )}
                      {marker.morgenCheck && morgenKarten?.[marker.morgenCheck] && (
                        <MorgenKarte
                          datum={marker.morgenCheck}
                          anfang={morgenKarten[marker.morgenCheck].stand}
                          offen={morgenKarten[marker.morgenCheck].offen}
                        />
                      )}
                    </>
                  );
                })()}
                {zeigeUhr && <span className="tnum mt-1 px-1 text-[10.5px] text-faint">{m.uhr}</span>}
              </div>
            </div>
          );
        })}

        {/* Verbindungs-Karte und Antwort-Chips gehören zur LETZTEN Nachricht
            des Coachs. Bewusst ausserhalb der Blase: sie sind Bedienelemente,
            keine Gesprächsinhalte — und eine Karte in einer 85%-breiten Blase
            wäre auf dem Handy nicht mehr bedienbar. Während der Coach noch
            schreibt (busy) bleiben sie weg, sonst blitzen halbfertige
            Vorschläge auf. */}
        {!busy && letzteMarker.verbinden && verbindungen && (
          <ChatVerbindungen
            status={verbindungen}
            bald={baldGeraete}
            code={linkCode}
            codeKanal={linkKanal}
            botUsername={botUsername}
            whatsappNumber={whatsappNumber}
          />
        )}

        {!busy && letzteMarker.chips.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {letzteMarker.chips.map((c) => (
              <button key={c.text} onClick={() => (c.senden ? void send(c.text) : setInput(c.text))} className={chip}>
                {c.text}
                {/* Ein Vorschlag, der noch angepasst werden will, sagt das auch:
                    sonst wundert man sich, warum nichts abgeschickt wurde. */}
                {!c.senden && <span className="ml-1 text-faint">✎</span>}
              </button>
            ))}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Die generischen Einstiegsfragen nur, wenn der Coach GERADE NICHTS
          Passenderes anbietet. Waehrend des Kennenlernens stehen dort die
          echten Antwortmoeglichkeiten zu seiner Frage — "Wie war meine Woche?"
          waere daneben nicht nur nutzlos (das Konto ist leer), sondern wuerde
          vom eigentlichen Gespraech ablenken. */}
      {messages.length <= 1 && letzteMarker.chips.length === 0 && !letzteMarker.verbinden && (
        <div className="mb-3 flex flex-wrap gap-2">
          {vorschlaege(essenFrage).map((s) => (
            <button key={s} onClick={() => send(s)} className={chip}>
              {s}
            </button>
          ))}
        </div>
      )}

      {(pendingAttachments.length > 0 || attachError) && (
        <div className="mb-2 space-y-1.5">
          {pendingAttachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pendingAttachments.map((a, i) => (
                <span key={i} className="flex items-center gap-1 rounded-full border border-hairline px-2.5 py-1 text-[12px] text-muted">
                  📎 {a.name}
                  <button
                    type="button"
                    onClick={() => setPendingAttachments((prev) => prev.filter((_, j) => j !== i))}
                    className="ml-0.5 text-faint hover:text-ink"
                    aria-label={`${a.name} entfernen`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {attachError && <Hinweis art="gefahr">{attachError}</Hinweis>}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-end gap-2 border-t border-hairline pt-3"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy || pendingAttachments.length >= MAX_ATTACHMENTS}
          title="Foto oder PDF anhängen"
          aria-label="Foto oder PDF anhängen"
          className={rundKnopf}
        >
          📎
        </button>
        {/* Sprachnachricht: tippen, sprechen, tippen — der Text geht wie
            eine getippte Nachricht raus, mit dem Marker, den auch Telegram
            setzt (der Coach weiss dann, dass es ein Transkript ist). */}
        <SprachAufnahme disabled={busy} onText={(t) => send(`${SPRACH_MARKER}${t}`)} onFehler={setAttachError} kompakt className={rundKnopf} />
        {/* Waechst mit dem Text bis fuenf Zeilen, dann scrollt es innen —
            Enter schickt, Shift+Enter bricht um. Vorher verschwand ein langer
            Satz im <input> nach links. */}
        <div className="min-w-0 flex-1">
          <AutoTextarea
            value={input}
            onChange={setInput}
            onSubmit={() => {
              if (!busy && (input.trim() || pendingAttachments.length > 0)) send(input);
            }}
            placeholder={`${name} schreiben`}
            maxRows={5}
            ariaLabel={`Nachricht an ${name}`}
            className="rounded-[10px] border border-rule bg-surface px-3.5 py-[9px] text-[16px] text-ink placeholder:text-faint focus:border-ink focus:shadow-[0_0_0_3px_var(--brand-tint)] focus:outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={busy || (!input.trim() && pendingAttachments.length === 0)}
          aria-label="Abschicken"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-fill text-[17px] font-semibold text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out active:scale-[0.94] disabled:opacity-40"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </form>
    </div>

    {/* Die Einstellungs-Spalte. Ab lg klebt sie beim Rollen mit (sticky) und
        rollt in sich, wenn sie hoeher als der Bildschirm ist — der Chat
        daneben behaelt seine feste Hoehe. Darunter (Handy) steht sie unter
        dem Chat, mit einer Haarlinie als Trenner statt der Spaltenlinie. */}
    {einstellungen && (
      <aside
        aria-label="Telegram und Einstellungen"
        className="protokoll-scroll border-t border-hairline pt-6 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:border-t-0 lg:border-l lg:pl-6 lg:pr-1 lg:pt-0"
      >
        {einstellungen}
      </aside>
    )}
    </div>
  );
}
