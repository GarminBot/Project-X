"use client";

import { useEffect, useRef, useState } from "react";
import { leseMarker } from "@/lib/chatMarker";
import ChatVerbindungen, { type VerbindungsStatus } from "@/components/ChatVerbindungen";
import FormatierterText from "@/components/FormatierterText";
import AutoTextarea from "@/components/AutoTextarea";

type AttachmentMeta = { name: string; mediaType: string };
type Attachment = AttachmentMeta & { dataBase64: string };
type Msg = { role: "user" | "assistant"; content: string; attachments?: AttachmentMeta[] };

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

export default function CoachChat({
  initialMessages,
  greeting,
  prefill,
  verbindungen,
  linkCode,
  linkKanal,
  verbindungsFehler,
  verbundenMit,
  botUsername,
  whatsappNumber,
  coachName,
  autoSenden,
}: {
  initialMessages: Msg[];
  greeting: string;
  prefill?: string;
  /** Der Name, den der Coach traegt (Kai, Ruben, Mila — lib/coachStil.ts). */
  coachName?: string;
  /**
   * Den vorbelegten Text sofort abschicken. Gesetzt vom Antwortfeld des
   * Dashboards: wer dort Enter drueckt, hat geschickt, nicht "vorbereitet".
   * Aus der Aktivitaets-Detailansicht kommt der Text OHNE dieses Flag — dort
   * soll er vor dem Senden noch sichtbar sein.
   */
  autoSenden?: boolean;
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
    // Nach dem ersten Paint, damit die Höhen der Nachrichtenblasen stehen.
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
    };
    const history = [...messages, userMsg];
    setMessages([...history, { role: "assistant", content: "" }]);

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
      setMessages([...history, { role: "assistant", content: hinweis }]);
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
        setMessages([...history, { role: "assistant", content: current }]);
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

  // Direktsenden vom Dashboard aus. Genau EINMAL (auch unter StrictMode), und
  // die Parameter kommen sofort aus der Adresse — sonst ginge derselbe Text
  // beim Neuladen ein zweites Mal raus. Verzoegert, nicht synchron: send()
  // setzt Zustand, und das gehoert nicht in den Effekt-Rumpf.
  //
  // NUR MIT BELEG: der URL-Parameter allein reicht nicht. Sonst koennte ein
  // fremder Link (/coach?prefill=…&senden=1) im Namen des Athleten eine
  // Nachricht abschicken — und der Coach fuehrt Werkzeuge mit Schreibzugriff
  // aus. Das Antwortfeld des Dashboards hinterlegt vor dem Absenden einen
  // Wert im sessionStorage; eine fremde Seite kann das nicht.
  const autoGesendet = useRef(false);
  useEffect(() => {
    if (autoGesendet.current) return;
    // Den Beleg IMMER als Erstes lesen und loeschen — auch wenn danach nichts
    // gesendet wird. Sonst bliebe er nach einem leeren Absenden liegen, und
    // ein spaeterer fremder Link mit ?senden=1 faende ihn vor. Und er gilt nur
    // 30 Sekunden: laenger braucht der Weg vom Dashboard hierher nie.
    let beleg = false;
    try {
      const wert = sessionStorage.getItem("coach-direkt-senden");
      sessionStorage.removeItem("coach-direkt-senden");
      const seit = Number(wert);
      beleg = Number.isFinite(seit) && seit > 0 && Date.now() - seit < 30_000;
    } catch {
      beleg = false;
    }
    if (!autoSenden || !prefill?.trim() || !beleg) return; // Text bleibt vorbelegt, der Athlet schickt selbst.
    autoGesendet.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("senden");
    url.searchParams.delete("prefill");
    window.history.replaceState(null, "", url.toString());
    const id = setTimeout(() => void send(prefill), 0);
    return () => clearTimeout(id);
    // send haengt an Zustand, der sich bei jeder Nachricht aendert — hier soll
    // nur der erste Aufruf zaehlen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSenden, prefill]);

  const name = coachName ?? "Coach";

  return (
    <div className="mx-auto flex h-[calc(100vh-10rem)] max-w-2xl flex-col">
      {coachName && (
        <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.11em] text-zinc-500 dark:text-zinc-400">
          {coachName} · dein Coach
        </p>
      )}
      {/* Rückmeldung vom OAuth-Rundlauf. Ohne das würde der Athlet, der aus
          der Verbindungs-Karte heraus abbricht oder in einen Anbieter-Fehler
          läuft, wortlos im Chat landen: der Fehlertext wird erzeugt und
          transportiert, hätte hier aber niemanden, der ihn anzeigt. */}
      {verbindungsFehler && (
        <p className="mb-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          Das Verbinden hat nicht geklappt: {verbindungsFehler}
        </p>
      )}
      {verbundenMit && !verbindungsFehler && (
        <p className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
          Verbunden. Ich hole deine Daten gleich im Hintergrund.
        </p>
      )}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto pb-4">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === "user"
                  ? "bg-emerald-600 text-white"
                  : "border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              }`}
            >
              {m.attachments && m.attachments.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {m.attachments.map((a, j) => (
                    <span
                      key={j}
                      className={`rounded-full px-2 py-0.5 text-[11px] ${
                        m.role === "user" ? "bg-white/20" : "bg-zinc-100 dark:bg-zinc-800"
                      }`}
                    >
                      📎 {a.name}
                    </span>
                  ))}
                </div>
              )}
              {(() => {
                const sichtbar = sichtbarerText(m, i === messages.length - 1 && busy);
                if (!sichtbar) {
                  return m.role === "assistant" && i === messages.length - 1 && busy ? (
                    <span className="animate-pulse text-zinc-400">{name} denkt nach…</span>
                  ) : null;
                }
                // Nur die Antworten des Coachs werden ausgezeichnet. Was der
                // Athlet selbst tippt, bleibt woertlich stehen — schreibt er
                // "**", meint er Sternchen.
                return m.role === "assistant" ? <FormatierterText text={sichtbar} /> : sichtbar;
              })()}
            </div>
          </div>
        ))}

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
            // Der Knopf schickt eine ganz normale Nachricht — kein Sonderweg.
            // Damit sieht der Coach im Verlauf, dass das Verbinden erledigt
            // ist, und stellt seine nächste Frage, statt bei der Karte
            // stehenzubleiben.
            onFertig={() => void send("Fertig mit dem Verbinden.")}
          />
        )}

        {!busy && letzteMarker.chips.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {letzteMarker.chips.map((c) => (
              <button
                key={c.text}
                onClick={() => (c.senden ? void send(c.text) : setInput(c.text))}
                className="rounded-full border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-zinc-700 dark:text-zinc-400"
              >
                {c.text}
                {/* Ein Vorschlag, der noch angepasst werden will, sagt das auch:
                    sonst wundert man sich, warum nichts abgeschickt wurde. */}
                {!c.senden && <span className="ml-1 text-zinc-400">✎</span>}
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
            <button
              key={s}
              onClick={() => send(s)}
              className="rounded-full border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-zinc-700 dark:text-zinc-400"
            >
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
                <span
                  key={i}
                  className="flex items-center gap-1 rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  📎 {a.name}
                  <button
                    type="button"
                    onClick={() => setPendingAttachments((prev) => prev.filter((_, j) => j !== i))}
                    className="ml-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label={`${a.name} entfernen`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          {attachError && <p className="text-xs text-rose-600 dark:text-rose-400">{attachError}</p>}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-end gap-2"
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
          className="shrink-0 rounded-full border border-zinc-300 px-3 py-2.5 text-sm text-zinc-500 hover:border-emerald-500 hover:text-emerald-600 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400"
        >
          📎
        </button>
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
            placeholder={`Schreib ${coachName ?? "deinem Coach"}…`}
            maxRows={5}
            ariaLabel={`Nachricht an ${name}`}
            className="rounded-[22px] border border-zinc-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <button
          type="submit"
          disabled={busy || (!input.trim() && pendingAttachments.length === 0)}
          className="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40"
        >
          Senden
        </button>
      </form>
    </div>
  );
}
