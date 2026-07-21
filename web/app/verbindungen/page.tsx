import { disconnectProviderAction, generateLinkCode, syncStravaAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { getConnections, type ConnectionProvider } from "@/lib/repo";

export const metadata = { title: "Verbindungen — AI-Coach" };

const PROVIDERS: {
  id: ConnectionProvider;
  name: string;
  description: string;
  kind: "oauth" | "link-code";
  envReady: boolean;
  authorizeHref?: string;
}[] = [
  {
    id: "strava",
    name: "Strava",
    description: "Aktivitäten automatisch importieren",
    kind: "oauth",
    envReady: Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET),
    authorizeHref: "/api/connections/strava/authorize",
  },
  {
    id: "garmin",
    name: "Garmin Connect",
    description: "Trainings, Puls, Schlaf, HRV, Body Battery",
    kind: "oauth",
    envReady: Boolean(process.env.GARMIN_CLIENT_ID && process.env.GARMIN_CLIENT_SECRET),
    authorizeHref: "/api/connections/garmin/authorize",
  },
  {
    id: "telegram",
    name: "Telegram",
    description: "Mit deinem Coach per Telegram schreiben",
    kind: "link-code",
    envReady: Boolean(process.env.TELEGRAM_BOT_TOKEN),
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    description: "Mit deinem Coach per WhatsApp schreiben",
    kind: "link-code",
    envReady: Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
  },
];

export default async function VerbindungenPage({
  searchParams,
}: {
  searchParams: Promise<{ linked?: string; code?: string }>;
}) {
  const user = await requireUser();
  const { linked, code } = await searchParams;
  const connections = await getConnections(user.sub);
  const byProvider = new Map(connections.map((c) => [c.provider, c]));

  let botUsername = "";
  if (linked === "telegram" && process.env.TELEGRAM_BOT_USERNAME) {
    botUsername = process.env.TELEGRAM_BOT_USERNAME;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Deine Verbindungen</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Je mehr Datenquellen verbunden sind, desto besser kennt dich dein Coach. Tokens liegen
          verschlüsselt in deinem persönlichen Vault und werden ausschliesslich für dein Coaching
          verwendet.
        </p>
      </header>

      {linked && code && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/40">
          {linked === "telegram" ? (
            <>
              <p className="font-medium text-emerald-800 dark:text-emerald-400">Telegram verknüpfen:</p>
              {botUsername ? (
                <>
                  <p className="mt-1">Ein Klick öffnet den Bot und verbindet dich automatisch:</p>
                  <a
                    href={`https://t.me/${botUsername}?start=${code}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#26A5E4] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
                  >
                    In Telegram öffnen →
                  </a>
                  <p className="mt-2 text-xs text-zinc-500">
                    Tippe im Chat unten auf &quot;Start&quot; — fertig, ohne etwas einzutippen.
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1">Öffne den Bot in Telegram und schick ihm:</p>
                  <code className="mt-1 block rounded-lg bg-white px-3 py-2 font-mono text-sm dark:bg-zinc-900">
                    /link {code}
                  </code>
                  <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                    Tipp fürs nächste Mal: Trage TELEGRAM_BOT_USERNAME in .env.local ein, dann
                    erscheint hier ein Ein-Klick-Link statt des manuellen Codes.
                  </p>
                </>
              )}
            </>
          ) : (
            <>
              <p className="font-medium text-emerald-800 dark:text-emerald-400">WhatsApp verknüpfen:</p>
              <p className="mt-1">Schick deiner AI-Coach-WhatsApp-Nummer folgende Nachricht:</p>
              <code className="mt-1 block rounded-lg bg-white px-3 py-2 font-mono text-sm dark:bg-zinc-900">
                LINK {code}
              </code>
            </>
          )}
          <p className="mt-2 text-xs text-zinc-500">Der Code ist 15 Minuten gültig.</p>
        </div>
      )}

      <ul className="space-y-3">
        {PROVIDERS.map((p) => {
          const connection = byProvider.get(p.id);
          const meta = (connection?.meta as Record<string, unknown> | null) ?? null;
          const metaLabel = meta && typeof meta.name === "string" ? meta.name : connection?.externalId;

          return (
            <li
              key={p.id}
              className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  {connection && (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      verbunden
                    </span>
                  )}
                </div>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{p.description}</p>
                {connection && (
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {metaLabel ? `${metaLabel} · ` : ""}
                    seit {new Date(connection.connectedAt).toLocaleDateString("de-CH")}
                  </p>
                )}
                {!p.envReady && !connection && (
                  <p className="mt-0.5 text-xs text-amber-600 dark:text-amber-400">
                    Noch nicht konfiguriert — Tokens fehlen in web/.env.local.
                  </p>
                )}
                {p.id === "strava" && (
                  // Pflicht-Attribution laut Strava Brand Guidelines — bewusst
                  // getrennt von unserem eigenen Logo/Branding gehalten.
                  <p className="mt-1 text-[11px] text-zinc-400">Powered by Strava</p>
                )}
              </div>

              {connection ? (
                <div className="flex shrink-0 items-center gap-2">
                  {p.id === "strava" && (
                    <form action={syncStravaAction}>
                      <button
                        type="submit"
                        className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Jetzt synchronisieren
                      </button>
                    </form>
                  )}
                  <form action={disconnectProviderAction.bind(null, p.id)}>
                    <button
                      type="submit"
                      className="rounded-full border border-zinc-300 px-4 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      Trennen
                    </button>
                  </form>
                </div>
              ) : p.id === "strava" ? (
                // Offizieller "Connect with Strava"-Button laut Brand
                // Guidelines (developers.strava.com/guidelines): Markenfarbe
                // #FC4C02, ca. 48px Höhe, verlinkt auf den Autorize-Flow.
                <a
                  href={p.envReady ? p.authorizeHref : undefined}
                  aria-disabled={!p.envReady}
                  style={{ backgroundColor: p.envReady ? "#FC4C02" : undefined }}
                  className={`shrink-0 rounded px-5 py-3 text-sm font-semibold tracking-wide text-white ${
                    p.envReady ? "hover:opacity-90" : "cursor-not-allowed bg-zinc-300 dark:bg-zinc-700"
                  }`}
                >
                  Connect with Strava
                </a>
              ) : p.kind === "oauth" ? (
                <a
                  href={p.envReady ? p.authorizeHref : undefined}
                  aria-disabled={!p.envReady}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium text-white ${
                    p.envReady ? "bg-emerald-600 hover:bg-emerald-700" : "cursor-not-allowed bg-zinc-300 dark:bg-zinc-700"
                  }`}
                >
                  Verbinden
                </a>
              ) : (
                <form action={generateLinkCode.bind(null, p.id as "telegram" | "whatsapp")}>
                  <button
                    type="submit"
                    disabled={!p.envReady}
                    className="shrink-0 rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-zinc-300 dark:disabled:bg-zinc-700"
                  >
                    Verbinden
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      <div className="space-y-1 text-xs text-zinc-400">
        <p>Garmin erfordert eine genehmigte Bewerbung im Garmin Connect Developer Program.</p>
        <p>WhatsApp erfordert eine Meta-App mit WhatsApp Cloud API.</p>
      </div>
    </div>
  );
}
