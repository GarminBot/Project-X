"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { leseMarker } from "@/lib/chatMarker";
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
const suggestions = [
  "Wie war meine Woche?",
  "Wie erholt bin ich gerade?",
  "Was soll ich vor dem Longrun essen?",
  "Passt der Plan diese Woche noch?",
];

const MAX_ATTACHMENTS = 3;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_DIMENSION = 1568; // Anthropic skaliert intern ohnehin nicht höher auf — grösser schicken kostet nur mehr Tokens.

const chip =
  "rounded-full border border-hairline px-3 py-1.5 text-[12.5px] text-muted transition-colors hover:border-rule hover:text-ink disabled:opacity-40";
const rundKnopf =
  "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-hairline text-[15px] text-faint transition-colors hover:border-brand hover:text-ink disabled:opacity-40";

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
  linkCode,
  linkKanal,
  verbindungsFehler,
  verbundenMit,
  botUsername,
  whatsappNumber,
  coachName,
  einstellungen,
  einstellungenOffen = false,
}: {
  /**
   * Das Einstellungs-Panel (Telegram, Auftreten, Morgennachricht) — als
   * fertiger Knoten von der Server-Seite, weil es Server Actions und
   * Profilwerte braucht. Liegt hinter einem Aufklapper in der Kopfzeile.
   */
  einstellungen?: ReactNode;
  /** Offen, wenn gerade ein Verknuepfungs-Code entstanden ist — sonst saehe man ihn nicht. */
  einstellungenOffen?: boolean;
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
            setAttachError(`${file.name} ist zu gross (max. 4 MB) — grössere PDFs bitte unter Profil hochladen.`);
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
    // Der getippte Text wird zurueckgegeben, wenn nichts ankam — sonst muss
    // der Athlet ihn neu tippen, ohne zu wissen, ob etwas passiert ist.
    const zurueckgeben = (hinweis: string) => {
      setMessages([...history, antwort(hinweis)]);
      if (content) setInput(content);
      setPendingAttachments(outgoing);
    };

    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payloadMessages }),
        signal: abbruch.signal,
      });
      if (!res.ok) throw new Error(await res.text());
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
        zurueckgeben("Da kam keine Antwort zurück — deine Nachricht steht wieder im Feld, schick sie einfach nochmal.");
      }
    } catch (err) {
      zurueckgeben(
        abbruch.signal.aborted
          ? "Das hat zu lange gedauert — deine Nachricht steht wieder im Feld, versuch es nochmal."
          : "Da ist etwas schiefgelaufen: " + (err instanceof Error ? err.message : "unbekannter Fehler"),
      );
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
    // Die Hoehe ist der Rest zwischen Nav und Fusszeile: unter sm braucht die
    // Fusszeile zwei bis drei Zeilen, deshalb dort mehr Abzug — sonst rollt die
    // ganze Seite um ein paar Pixel, und die Eingabezeile springt beim Tippen.
    // Ist das Einstellungs-Panel offen, gibt der Container seine feste Hoehe
    // auf (has-[details[open]]): sonst schob das Panel Verlauf und Eingabe
    // ueber den Container hinaus, ohne dass die Seite scrollbar wurde — die
    // Fusszeile lag auf der Eingabezeile. Mit h-auto rollt die Seite normal.
    <div className="mx-auto flex h-[calc(100dvh-12rem)] min-h-[24rem] w-full max-w-[48rem] flex-col has-[details[open]]:h-auto sm:h-[calc(100dvh-10rem)] sm:has-[details[open]]:h-auto">
      <h1 className="sr-only">Gespräch mit {name}</h1>
      <header className="border-b border-hairline pb-3">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[12.5px] text-muted">
            <span className="text-ink">{name}</span> · dein Coach
          </p>
          <p className="hidden text-[12px] text-faint sm:block">Alles, was du hier schreibst, trägt er ein.</p>
        </div>
        {/* Telegram, Auftreten, Morgennachricht — hier, weil es hier um das
            Gespraech geht. Natives <details>: kein Zustand, der beim naechsten
            Laden vergessen werden koennte, und offen genau dann, wenn gerade
            ein Verknuepfungs-Code entstanden ist. */}
        {einstellungen && (
          <details open={einstellungenOffen || undefined} className="group mt-2">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[12.5px] text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="text-[11px] transition-transform group-open:rotate-90">
                ›
              </span>
              Telegram &amp; Einstellungen
            </summary>
            {/* Das Panel rollt IN SICH. Der Chat-Container hat eine feste Hoehe
                (calc(100dvh - …)); ein offenes Panel, das frei waechst, schob
                auf dem Handy den Inhalt ueber den Container hinaus, und die
                Fusszeile lag auf dem Anweisungsfeld. */}
            {/* Auf dem Handy enger gedeckelt: der Container ist 100dvh minus
                12rem hoch, und unter 60dvh Panel blieb fuer Verlauf und
                Eingabezeile kein Platz — die Eingabe lag unter der Fusszeile. */}
            <div className="protokoll-scroll max-h-[min(38dvh,30rem)] overflow-y-auto overscroll-contain pr-1 sm:max-h-[min(60dvh,36rem)]">
              {einstellungen}
            </div>
          </details>
        )}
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
          {suggestions.map((s) => (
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
            className="rounded-[18px] border border-hairline bg-surface px-3.5 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-brand focus:outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="submit"
          disabled={busy || (!input.trim() && pendingAttachments.length === 0)}
          aria-label="Abschicken"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-[color:var(--background)] transition-transform duration-150 ease-out active:scale-[0.94] disabled:opacity-40"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </form>
    </div>
  );
}
