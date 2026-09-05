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
//
// Klartext-Sprache: kein farbiger Kasten, sondern ein Steg links — grün,
// solange der Takt hält, sonst in der Warnfarbe. Dieselbe Optik wie der
// Hinweis-Baustein des Dashboards.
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
  const code = "rounded-[4px] border border-hairline px-1 font-mono text-[11.5px]";

  return (
    <div className={`border-l-2 py-0.5 pl-3 text-[13.5px] leading-relaxed text-muted ${healthy ? "border-brand/60" : "border-amber-500/70"}`}>
      <p className="font-medium text-ink">Automatische Prüfung im Hintergrund</p>
      {!lastCheckAtIso ? (
        <p className="mt-1">
          Bisher noch nie gelaufen. Dadurch kommt eine Trainings-Rückmeldung nur, wenn jemand das
          Dashboard selbst öffnet.
          <br />
          <br />
          <strong className="text-ink">So findest du die Ursache:</strong> öffne{" "}
          <code className={code}>/api/cron/activity-check?secret=DEIN_CRON_SECRET</code> im Browser. Kommt eine
          JSON-Antwort mit <code className={code}>ok: true</code>, sind Endpunkt und Geheimnis in Ordnung — dann
          liegt es am Auslöser (GitHub → Actions → &quot;Aktivitäts-Check&quot;: läuft der Zeitplan, sind die Läufe
          grün?). Kommt <code className={code}>Unauthorized</code>, stimmt <code className={code}>CRON_SECRET</code>{" "}
          auf Vercel nicht mit dem überein, das du eingibst.
        </p>
      ) : minutesAgo == null ? (
        <p className="mt-1 text-faint">Wird geprüft…</p>
      ) : healthy ? (
        <p className="mt-1">
          Läuft — zuletzt vor {minutesAgo < 1 ? "weniger als einer Minute" : `${minutesAgo} Minuten`}. Neue
          Trainings werden auch ohne Seitenaufruf erkannt.
        </p>
      ) : (
        <p className="mt-1">
          Zuletzt vor {minutesAgo} Minuten — erwartet wären höchstens 10. Dein Besuch eben hat den Sync
          bereits nachgeholt. Für einen garantierten Takt auch ganz ohne Besuche muss ein externer
          Cron-Dienst (z.B. das kostenlose cron-job.org) alle 10 Minuten auf{" "}
          <code className={code}>/api/cron/activity-check?secret=…</code> zeigen — Anleitung in DEPLOYMENT.md,
          Abschnitt &quot;Garantierter Hintergrund-Takt&quot;. Steht hier dauerhaft ein grosser Wert, läuft dieser
          Dienst nicht.
        </p>
      )}
    </div>
  );
}
