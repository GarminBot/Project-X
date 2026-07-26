"use client";

import { useActionState } from "react";
import { checkStravaPushAction, enableStravaPushAction, type StravaPushState } from "@/lib/actions";

// Strava-Push (Webhook Events API): eine Anmeldung gilt für die gesamte
// Anwendung, nicht pro Athlet — deshalb genügt EIN Klick, danach meldet
// Strava jede neue Aktivität aller verbundenen Konten von sich aus.
export default function StravaPushSetup() {
  const [enableState, enableAction, enabling] = useActionState<StravaPushState, FormData>(enableStravaPushAction, null);
  const [checkState, checkAction, checking] = useActionState<StravaPushState, FormData>(checkStravaPushAction, null);
  const state = enableState ?? checkState;

  return (
    <div className="mt-3 rounded-xl border border-zinc-200 p-3 text-xs dark:border-zinc-800">
      <p className="font-medium">Sofort-Benachrichtigung</p>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">
        Ohne das erfährt die App erst beim nächsten Hintergrund-Durchlauf von einer neuen Aktivität.
        Damit meldet Strava sie sofort — die Coach-Nachricht kommt dann binnen Sekunden nach dem
        Hochladen, ohne dass du die Seite öffnest.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <form action={enableAction}>
          <button
            type="submit"
            disabled={enabling}
            className="rounded-full bg-brand px-3 py-1.5 font-medium text-brand-foreground hover:opacity-90 disabled:opacity-50"
          >
            {enabling ? "Melde an…" : "Aktivieren"}
          </button>
        </form>
        <form action={checkAction}>
          <button
            type="submit"
            disabled={checking}
            className="rounded-full border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {checking ? "Prüfe…" : "Status prüfen"}
          </button>
        </form>
      </div>
      {state && (
        <p
          className={`mt-2 break-words ${
            state.ok ? "text-brand" : "text-amber-700 dark:text-amber-400"
          }`}
        >
          {state.message}
        </p>
      )}
    </div>
  );
}
