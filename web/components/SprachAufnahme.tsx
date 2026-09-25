"use client";

// Der Mikrofon-Knopf im Chat.
//
// Tippen startet die Aufnahme, nochmals tippen beendet sie und schickt sie
// zur Transkription; der Text geht danach als normale Nachricht raus
// (der Elternteil entscheidet, wie — `onText`). Bewusst Tippen statt
// Gedrueckthalten wie in Telegram: auf einer Webseite konkurriert ein
// gehaltener Finger mit dem Scrollen und der Textauswahl, und ein
// losgelassener Knopf waehrend eines Rucks haette die Aufnahme halb
// abgeschickt.
//
// Kein Echo des Transkripts vor dem Senden: der Athlet will sprechen und
// eine Antwort bekommen, nicht Korrektur lesen (Entscheid 03.09.2026, wie bei
// Telegram). Was verstanden wurde, steht danach mit 🎤 als seine Nachricht im
// Verlauf — dort faellt ein Hoerfehler auf, und der Coach fragt bei einem
// Wort, das nicht passt, nach (System-Prompt).
//
// Ohne Mikrofon oder Recorder (Server, alte Browser, unsicherer Kontext ohne
// HTTPS) rendert die Komponente NICHTS — ein Knopf, der beim Tippen nur eine
// Fehlermeldung zeigt, ist schlechter als keiner.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AUFNAHME_BITRATE,
  MAX_AUFNAHME_SEKUNDEN,
  MAX_WEB_AUFNAHME_BYTES,
  formatDauer,
  kannAufnehmen,
  waehleAufnahmeFormat,
  type AufnahmeKandidat,
} from "@/lib/sprachAufnahme";

type Zustand = "bereit" | "aufnahme" | "verarbeitung";

const nichts = () => () => {};

export default function SprachAufnahme({
  disabled,
  onText,
  onFehler,
  className,
  kompakt,
}: {
  disabled?: boolean;
  /** Das Transkript — der Elternteil schickt es als Nachricht. */
  onText: (text: string) => void;
  /** Eine Meldung fuer den Athleten (Mikrofon verweigert, zu lang, Transkription gescheitert). */
  onFehler: (meldung: string) => void;
  /** Aussehen des Ruheknopfs — der Elternteil kennt sein Design. */
  className: string;
  /** Kleinere Aufnahme-Anzeige, fuer den engen Dashboard-Chat. */
  kompakt?: boolean;
}) {
  // false auf dem Server und beim ersten Rendern im Browser, danach der
  // echte Wert — so stimmen Server- und Client-Ausgabe beim Hydrieren.
  const verfuegbar = useSyncExternalStore(nichts, kannAufnehmen, () => false);
  const [zustand, setZustand] = useState<Zustand>("bereit");
  const [sekunden, setSekunden] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const stuecke = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  const beginn = useRef(0);
  const verwerfen = useRef(false);
  const abgebaut = useRef(false);

  const aufraeumen = () => {
    if (timer.current != null) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    recorder.current = null;
  };

  // Verlaesst der Athlet die Seite waehrend der Aufnahme, darf das Mikrofon
  // nicht offen bleiben (der rote Punkt im Browser-Tab).
  useEffect(
    () => () => {
      abgebaut.current = true;
      aufraeumen();
    },
    [],
  );

  const stoppen = () => {
    const r = recorder.current;
    if (r && r.state !== "inactive") r.stop();
  };

  async function fertig(format: AufnahmeKandidat) {
    const dauer = Math.round((Date.now() - beginn.current) / 1000);
    const blob = new Blob(stuecke.current, { type: format.mime });
    aufraeumen();
    if (abgebaut.current) return;
    if (verwerfen.current) {
      setZustand("bereit");
      return;
    }
    if (dauer < 1 || blob.size < 1000) {
      setZustand("bereit");
      onFehler("Die Aufnahme war zu kurz — halt den Knopf nicht, tipp einmal zum Starten und einmal zum Beenden.");
      return;
    }
    if (blob.size > MAX_WEB_AUFNAHME_BYTES) {
      setZustand("bereit");
      onFehler("Die Aufnahme ist zu gross — sag es in zwei Teilen.");
      return;
    }
    setZustand("verarbeitung");
    try {
      const fd = new FormData();
      fd.append("audio", blob, `aufnahme.${format.endung}`);
      fd.append("dauer", String(dauer));
      const res = await fetch("/api/coach/sprachnachricht", { method: "POST", body: fd });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; text?: string; meldung?: string } | null;
      if (abgebaut.current) return;
      if (!res.ok || !j?.ok || !j.text) {
        onFehler(j?.meldung ?? "Die Sprachnachricht konnte ich gerade nicht verarbeiten — schreib es mir als Text.");
        return;
      }
      onText(j.text);
    } catch {
      if (!abgebaut.current) onFehler("Die Sprachnachricht konnte ich gerade nicht hochladen — schreib es mir als Text.");
    } finally {
      if (!abgebaut.current) setZustand("bereit");
    }
  }

  async function starten() {
    if (disabled || zustand !== "bereit") return;
    const format = waehleAufnahmeFormat((m) => MediaRecorder.isTypeSupported(m));
    if (!format) {
      onFehler("Dein Browser kann keine Sprachnachricht aufnehmen — schreib es mir als Text.");
      return;
    }
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onFehler("Kein Zugriff aufs Mikrofon — erlaube ihn in den Browser-Einstellungen oder schreib es mir als Text.");
      return;
    }
    if (abgebaut.current) {
      s.getTracks().forEach((t) => t.stop());
      return;
    }
    stream.current = s;
    stuecke.current = [];
    verwerfen.current = false;
    const r = new MediaRecorder(s, { mimeType: format.mime, audioBitsPerSecond: AUFNAHME_BITRATE });
    r.ondataavailable = (e) => {
      if (e.data.size > 0) stuecke.current.push(e.data);
    };
    r.onstop = () => void fertig(format);
    recorder.current = r;
    beginn.current = Date.now();
    setSekunden(0);
    setZustand("aufnahme");
    r.start();
    timer.current = window.setInterval(() => {
      const sek = Math.round((Date.now() - beginn.current) / 1000);
      setSekunden(sek);
      // Die Grenze gilt hier UND auf dem Server — hier, damit die Aufnahme
      // nicht erst hochgeladen und dann abgewiesen wird.
      if (sek >= MAX_AUFNAHME_SEKUNDEN) stoppen();
    }, 250);
  }

  if (!verfuegbar) return null;

  if (zustand === "aufnahme") {
    return (
      <span
        className={`flex shrink-0 items-center gap-1.5 rounded-[10px] border border-rose-400 bg-rose-50 pl-3 pr-1 text-rose-700 dark:border-rose-500/70 dark:bg-rose-950/40 dark:text-rose-300 ${
          kompakt ? "h-10 text-[12.5px]" : "py-1.5 text-sm"
        }`}
        role="group"
        aria-label="Aufnahme läuft"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
        <span className="tnum" aria-live="polite">
          {formatDauer(sekunden)}
        </span>
        <button
          type="button"
          onClick={stoppen}
          className="rounded-[10px] bg-brand-fill px-2.5 py-1.5 font-semibold text-[color:var(--brand-foreground)] hover:bg-rose-700"
          aria-label="Aufnahme beenden und senden"
          title="Beenden und senden"
        >
          Senden
        </button>
        <button
          type="button"
          onClick={() => {
            verwerfen.current = true;
            stoppen();
          }}
          className="px-1.5 py-1 text-rose-700 hover:text-rose-900 dark:text-rose-300 dark:hover:text-rose-100"
          aria-label="Aufnahme verwerfen"
          title="Verwerfen"
        >
          ✕
        </button>
      </span>
    );
  }

  if (zustand === "verarbeitung") {
    return (
      <span
        className={`flex shrink-0 items-center gap-1.5 rounded-[10px] border border-rule px-3 text-muted ${
          kompakt ? "h-10 text-[12.5px]" : "py-2 text-sm"
        }`}
        aria-live="polite"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-tick" aria-hidden="true" />
        wird verstanden…
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void starten()}
      disabled={disabled}
      title="Sprachnachricht aufnehmen"
      aria-label="Sprachnachricht aufnehmen"
      className={className}
    >
      🎤
    </button>
  );
}
