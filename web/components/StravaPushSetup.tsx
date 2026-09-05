"use client";

import { useActionState } from "react";
import { checkStravaPushAction, enableStravaPushAction, type StravaPushState } from "@/lib/actions";

// Strava-Push (Webhook Events API): eine Anmeldung gilt für die gesamte
// Anwendung, nicht pro Athlet — deshalb genügt EIN Klick, danach meldet
// Strava jede neue Aktivität aller verbundenen Konten von sich aus.
//
// Klartext-Sprache: kein Kasten, eine Haarlinie darüber, zwei Pillen-Knöpfe,
// die Rückmeldung als Zeile darunter.
export default function StravaPushSetup() {
  const [enableState, enableAction, enabling] = useActionState<StravaPushState, FormData>(enableStravaPushAction, null);
  const [checkState, checkAction, checking] = useActionState<StravaPushState, FormData>(checkStravaPushAction, null);
  const state = enableState ?? checkState;

  return (
    <div className="mt-3 border-t border-hairline pt-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">Sofort-Benachrichtigung · Betreiber</p>
      <p className="mt-1 max-w-[80ch] text-[13px] leading-snug text-muted">
        Ohne das erfährt die App erst beim nächsten Hintergrund-Durchlauf von einer neuen Aktivität.
        Damit meldet Strava sie sofort — die Coach-Nachricht kommt dann binnen Sekunden nach dem
        Hochladen, ohne dass jemand die Seite öffnet.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <form action={enableAction}>
          <button
            type="submit"
            disabled={enabling}
            className="inline-flex items-center rounded-full bg-brand px-4 py-1.5 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60"
          >
            {enabling ? "Melde an…" : "Aktivieren"}
          </button>
        </form>
        <form action={checkAction}>
          <button
            type="submit"
            disabled={checking}
            className="rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-60"
          >
            {checking ? "Prüfe…" : "Status prüfen"}
          </button>
        </form>
      </div>
      {state && (
        <p
          className={`mt-2 break-words text-[13px] ${
            state.ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
          }`}
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
