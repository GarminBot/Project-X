"use client";

import { useEffect, useState } from "react";

// Macht sichtbar, ob die automatische Hintergrund-Prüfung tatsächlich läuft.
// Hintergrund: der Nutzer meldete, eine Trainings-Rückmeldung käme nur, wenn
// er das Dashboard selbst öffnet — ob der externe Cron-Aufruf überhaupt
// ankommt, war von aussen gar nicht erkennbar. Der Zeitstempel kommt vom
// Cron-Endpunkt ODER vom Nachhol-Sync in lib/proactive.ts (der bei jedem
// Öffnen der App und jeder Telegram-Nachricht greift, sobald die Daten älter
// als 25 Minuten sind) — er misst also die Frische der Hintergrund-Pipeline
// als Ganzes, nicht nur den externen Auslöser.
//
// Bewusst als Client-Komponente: "vor wie vielen Minuten" hängt von der
// aktuellen Uhrzeit ab und gehört damit nicht ins Server-Rendering (dort wäre
// der Wert ab dem Moment des Ausslieferns veraltet — und die Uhr des Servers
// ist nicht die des Betrachters).
export default function BackgroundCheckStatus({ lastCheckAtIso }: { lastCheckAtIso: string | null }) {
  const [minutesAgo, setMinutesAgo] = useState<number | null>(null);

  useEffect(() => {
    if (!lastCheckAtIso) return;
    const update = () => setMinutesAgo(Math.floor((Date.now() - new Date(lastCheckAtIso).getTime()) / 60_000));
    update();
    const id = setInterval(update, 30_000);
    return () => clearInterval(id);
  }, [lastCheckAtIso]);

  const healthy = minutesAgo != null && minutesAgo <= 30;

  return (
    <div
      className={`rounded-2xl border p-4 text-sm ${
        healthy ? "border-brand/30 bg-brand/5" : "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40"
      }`}
    >
      <p className="font-medium">Automatische Prüfung im Hintergrund</p>
      {!lastCheckAtIso ? (
        <p className="mt-1 text-zinc-700 dark:text-zinc-300">
          Bisher noch nie gelaufen. Dadurch kommt eine Trainings-Rückmeldung nur, wenn du das
          Dashboard selbst öffnest.
          <br />
          <br />
          <strong>So findest du die Ursache:</strong> öffne{" "}
          <code className="rounded bg-surface px-1">/api/cron/activity-check?secret=DEIN_CRON_SECRET</code> im
          Browser. Kommt eine JSON-Antwort mit <code className="rounded bg-surface px-1">ok: true</code>, sind
          Endpunkt und Geheimnis in Ordnung — dann liegt es am Auslöser (GitHub → Actions →
          &quot;Aktivitäts-Check&quot;: läuft der Zeitplan, sind die Läufe grün?). Kommt{" "}
          <code className="rounded bg-surface px-1">Unauthorized</code>, stimmt{" "}
          <code className="rounded bg-surface px-1">CRON_SECRET</code> auf Vercel nicht mit dem überein, das du
          eingibst.
        </p>
      ) : minutesAgo == null ? (
        <p className="mt-1 text-zinc-500">Wird geprüft…</p>
      ) : healthy ? (
        <p className="mt-1 text-zinc-700 dark:text-zinc-300">
          Läuft — zuletzt vor {minutesAgo < 1 ? "weniger als einer Minute" : `${minutesAgo} Minuten`}. Neue
          Trainings werden auch ohne Seitenaufruf erkannt.
        </p>
      ) : (
        <p className="mt-1 text-zinc-700 dark:text-zinc-300">
          Zuletzt vor {minutesAgo} Minuten — erwartet wären höchstens 10. GitHub Actions lässt seinen
          Zeitplan gerade aus (das passiert dort leider immer wieder). Dein Besuch eben hat den Sync
          bereits nachgeholt; für einen garantierten Takt auch ganz ohne Besuche: einen kostenlosen
          externen Cron-Dienst (z.B. cron-job.org) auf{" "}
          <code className="rounded bg-surface px-1">/api/cron/activity-check?secret=…</code> zeigen
          lassen — Anleitung in DEPLOYMENT.md, Abschnitt &quot;Garantierter Hintergrund-Takt&quot;.
        </p>
      )}
    </div>
  );
}
