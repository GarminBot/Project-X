"use client";

import { useEffect, useState } from "react";

// Macht sichtbar, ob die automatische Hintergrund-Prüfung tatsächlich läuft.
// Der Zeitstempel kommt vom Cron-Endpunkt ODER vom Nachhol-Sync in
// lib/proactive.ts — er misst die Frische der Hintergrund-Pipeline als
// Ganzes, nicht nur den externen Auslöser.
//
// Client-Komponente, weil "vor wie vielen Minuten" von der Uhr des
// Betrachters abhängt. Ein Steg links statt eines Kastens; die Diagnose (wie
// man die Ursache findet) steckt hinter einem Aufklapper — sie ist nur dann
// interessant, wenn etwas nicht stimmt.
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
  const problem = !lastCheckAtIso || (minutesAgo != null && !healthy);
  const code = "rounded-[4px] border border-hairline px-1 font-mono text-[11.5px]";

  return (
    <div className={`border-l-2 py-0.5 pl-3 text-[13.5px] leading-relaxed text-muted ${healthy ? "border-emerald-500/60" : "border-amber-500/70"}`}>
      {!lastCheckAtIso ? (
        <p>Noch nie gelaufen — Rückmeldungen nach dem Training kommen so nur, wenn jemand die App öffnet.</p>
      ) : minutesAgo == null ? (
        <p className="text-faint">Wird geprüft…</p>
      ) : healthy ? (
        <p>Läuft — zuletzt vor {minutesAgo < 1 ? "weniger als einer Minute" : `${minutesAgo} Minuten`}.</p>
      ) : (
        <p>
          Zuletzt vor {minutesAgo} Minuten, erwartet wären höchstens 10. Dein Besuch eben hat den Abruf nachgeholt.
        </p>
      )}
      {problem && (
        <details className="mt-1">
          <summary className="cursor-pointer text-[12.5px] text-muted hover:text-ink">Ursache finden</summary>
          <p className="mt-1 text-[12.5px]">
            <code className={code}>/api/cron/activity-check?secret=DEIN_CRON_SECRET</code> im Browser öffnen. Kommt{" "}
            <code className={code}>ok: true</code>, stimmen Endpunkt und Geheimnis — dann fehlt der Auslöser (externer
            Cron-Dienst, DEPLOYMENT.md &quot;Garantierter Hintergrund-Takt&quot;). Kommt{" "}
            <code className={code}>Unauthorized</code>, weicht <code className={code}>CRON_SECRET</code> auf Vercel ab.
          </p>
        </details>
      )}
    </div>
  );
}
