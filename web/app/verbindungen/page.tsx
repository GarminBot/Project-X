import { connections } from "@/lib/mockdata";

export const metadata = { title: "Verbindungen — AI-Coach" };

export default function VerbindungenPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Deine Verbindungen</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Je mehr Datenquellen verbunden sind, desto besser kennt dich dein Coach. Alle Daten liegen
          verschlüsselt in deinem persönlichen Vault und werden ausschliesslich für dein Coaching
          verwendet.
        </p>
      </header>

      <ul className="space-y-3">
        {connections.map((c) => (
          <li
            key={c.id}
            className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-medium">{c.name}</span>
                {c.connected && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    verbunden
                  </span>
                )}
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{c.description}</p>
              {c.lastSync && (
                <p className="mt-0.5 text-xs text-zinc-400">Letzter Abgleich: {c.lastSync}</p>
              )}
            </div>
            <button
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ${
                c.connected
                  ? "border border-zinc-300 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
              }`}
              title="Im Prototyp noch ohne Funktion — echte OAuth-Anbindung folgt in Phase 1"
            >
              {c.connected ? "Trennen" : "Verbinden"}
            </button>
          </li>
        ))}
      </ul>

      <p className="text-xs text-zinc-400">
        Prototyp-Hinweis: Die Verbindungen sind simuliert. Die echte OAuth-Anbindung an Strava,
        Garmin & Co. folgt in der nächsten Ausbaustufe.
      </p>
    </div>
  );
}
