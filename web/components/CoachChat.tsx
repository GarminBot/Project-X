"use client";

import { useEffect, useRef, useState } from "react";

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
}: {
  initialMessages: Msg[];
  greeting: string;
  prefill?: string;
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

    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: payloadMessages }),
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
    } catch (err) {
      setMessages([
        ...history,
        {
          role: "assistant",
          content:
            "Da ist etwas schiefgelaufen: " + (err instanceof Error ? err.message : "unbekannter Fehler"),
        },
      ]);
    } finally {
      setBusy(false);
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-10rem)] max-w-2xl flex-col">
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
              {m.content || (
                m.role === "assistant" && <span className="animate-pulse text-zinc-400">Coach denkt nach…</span>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {messages.length <= 1 && (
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
        className="flex gap-2"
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
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Schreib deinem Coach…"
          className="flex-1 rounded-full border border-zinc-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
        />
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
