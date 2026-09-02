"use client";

/**
 * Ein Eingabefeld, das mit dem Text waechst — wie in einem Messenger.
 *
 * Vorher war es ein <input>: bei einem langen Satz verschwand der Anfang nach
 * links, und man sah nur noch das Ende dessen, was man gerade tippte. Jetzt
 * bricht der Text um und das Feld wird hoeher, bis zu `maxRows` Zeilen; ab
 * dann scrollt es innen, die aeltesten Zeilen wandern nach oben weg.
 *
 * Enter schickt ab, Shift+Enter macht eine neue Zeile — die Konvention, die
 * jeder von WhatsApp am Rechner kennt. Auf dem Handy ist Enter ohnehin die
 * Zeilentaste der Tastatur; dort schickt der Knopf.
 *
 * Kontrolliert (value/onChange) oder unkontrolliert (name/defaultValue) —
 * das Protokoll auf dem Dashboard traegt den Text als GET-Parameter zum Chat,
 * der Chat selbst haelt ihn im Zustand.
 */

import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

const ZEILE_PX = 20;
const POLSTER_PX = 18;

export default function AutoTextarea({
  value,
  defaultValue,
  onChange,
  onSubmit,
  name,
  id,
  placeholder,
  maxRows = 5,
  className,
  disabled,
  ariaLabel,
}: {
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  /** Wird bei Enter (ohne Shift) gerufen. Fehlt es, wird das umgebende Formular abgeschickt. */
  onSubmit?: () => void;
  name?: string;
  id?: string;
  placeholder?: string;
  maxRows?: number;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const anpassen = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const max = maxRows * ZEILE_PX + POLSTER_PX;
    const soll = Math.min(el.scrollHeight, max);
    el.style.height = `${soll}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  };

  // Beim ersten Rendern und bei jeder Wertaenderung von aussen (Vorbelegung,
  // Leeren nach dem Senden) — Layout-Effekt, damit kein Sprung sichtbar wird.
  useLayoutEffect(() => {
    anpassen();
  });

  const tastendruck = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (onSubmit) onSubmit();
    else e.currentTarget.form?.requestSubmit();
  };

  return (
    <textarea
      ref={ref}
      rows={1}
      name={name}
      id={id}
      value={value}
      defaultValue={defaultValue}
      onChange={(e) => onChange?.(e.target.value)}
      onInput={anpassen}
      onKeyDown={tastendruck}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      style={{ lineHeight: `${ZEILE_PX}px` }}
      className={["block w-full resize-none overflow-hidden", className ?? ""].join(" ")}
    />
  );
}
