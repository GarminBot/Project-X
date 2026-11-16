/**
 * /mcp/verbinden — die Zustimmungsseite des MCP (authorization_endpoint).
 *
 * Claude, ChatGPT oder ein Programm auf diesem Computer schickt den Athleten
 * hierher, mit der OAuth-Anfrage in der Adresse. Er sieht, WELCHE App was
 * darf und WOHIN die Antwort geht (Spezifikation: "MUST clearly display the
 * redirect URI hostname"), und entscheidet. Der Entscheid geht an
 * /api/mcp/entscheid, das die Anfrage ein zweites Mal prueft.
 *
 * Oeffentlich im Proxy (lib/oeffentlichePfade.ts), damit die Anfrage den Weg
 * ueber die Anmeldung ueberlebt: ohne Sitzung merkt sich /api/mcp/oauth/autorisieren
 * die Anfrage in einem Cookie und schickt zur Anmeldung; danach kommt der
 * Athlet hierher zurueck (lib/mcp/auftragCookie.ts). Die Seite selbst liest
 * Athletendaten erst NACH requireExistingUser.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, requireExistingUser } from "@/lib/auth";
import { auftragAus } from "@/lib/mcp/auftragCookie";
import { AUTORISIERUNGS_FELDER, SCHREIBEN, autorisierungAus, pruefeAutorisierung, rueckwegMit, rueckwegZiel } from "@/lib/mcp/oauth";
import { adressen } from "@/lib/mcp/oauthEndpunkte";
import { holeClient, mcpTabellenFehlen } from "@/lib/mcp/oauthRepo";
import { ladeMcpZugang, MCP_PREISE, MCP_PROBE_TAGE } from "@/lib/mcp/zugang";
import { getAthleteProfile } from "@/lib/repo";

export const metadata: Metadata = { title: "KI-App verbinden" };

const LINK = "text-ink underline decoration-dotted underline-offset-4 hover:text-brand";

function Fehler({ text }: { text: string }) {
  return (
    <div className="mx-auto w-full max-w-[40rem] space-y-4 py-6">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">KI-App verbinden</p>
      <h1 className="font-[family-name:var(--font-display)] text-[30px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink">
        Das hat nicht geklappt
      </h1>
      <p role="alert" className="max-w-[60ch] text-[15px] leading-relaxed text-muted">
        {text}
      </p>
      <p className="text-[14px] text-muted">
        Starte die Verbindung in deiner KI-App noch einmal. Wie es geht, steht unter{" "}
        <Link href="/ki" className={LINK}>
          KI-Apps
        </Link>
        .
      </p>
    </div>
  );
}

export default async function McpVerbinden({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const quelle = { get: (n: string) => (typeof sp[n] === "string" ? (sp[n] as string) : null) };
  const roh = autorisierungAus(quelle);
  const a = adressen();

  let client: Awaited<ReturnType<typeof holeClient>> = null;
  try {
    client = await holeClient(roh.client_id);
  } catch (err) {
    if (mcpTabellenFehlen(err)) return <Fehler text="Sniixx für KI-Apps wird gerade eingerichtet. Versuch es später noch einmal." />;
    throw err;
  }
  const e = pruefeAutorisierung(roh, client, a.ressource);
  if (e.art === "fehlerseite") return <Fehler text={e.grund} />;
  if (e.art === "zurueck") {
    redirect(rueckwegMit(e.redirectUri, { error: e.fehler, error_description: e.beschreibung, state: e.state, iss: a.issuer }));
  }
  const { anfrage } = e;

  // Ohne Sitzung oder ohne Einwilligung: zurueck zum Endpunkt, der die
  // Anfrage merkt und zur Anmeldung bzw. Einwilligung leitet
  // (lib/mcp/autorisieren.ts). Ohne Einwilligung arbeitet Sniixx nicht mit
  // Gesundheitsdaten — auch nicht fuer eine KI-App.
  const auftrag = auftragAus(quelle);
  const angemeldet = await getCurrentUser();
  if (!angemeldet) redirect(`/api/mcp/oauth/autorisieren?${auftrag ?? ""}`);
  const user = await requireExistingUser();
  const profile = await getAthleteProfile(user.sub);
  if (!profile.einwilligungAm) redirect(`/api/mcp/oauth/autorisieren?${auftrag ?? ""}`);

  const zugang = await ladeMcpZugang(user.sub);
  const name = client!.name;
  const ziel = rueckwegZiel(anfrage.redirectUri);
  const willSchreiben = anfrage.scopes.includes(SCHREIBEN);

  return (
    <div className="mx-auto w-full max-w-[40rem] space-y-8 py-6">
      <header className="rise rise-1 space-y-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">KI-App verbinden</p>
        <h1 className="font-[family-name:var(--font-display)] text-[30px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink">
          {name} mit Sniixx verbinden
        </h1>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted">
          {name} möchte auf dein Sniixx-Konto zugreifen. Danach kannst du dort nach deinen Trainings, deinem Plan und deinen
          Gesundheitswerten fragen.
        </p>
      </header>

      <section className="rise rise-2 space-y-2 border-t border-hairline pt-6 text-[14.5px] leading-relaxed text-ink">
        <h2 className="abschnitt-titel">Wohin die Verbindung geht</h2>
        <p>
          Zurück an: <span className="font-semibold">{ziel.anzeige}</span>
        </p>
        {ziel.art === "lokal" && (
          <p className="text-[13.5px] text-amber-700 dark:text-amber-400">
            Die Anfrage kommt von einem Programm auf diesem Computer (zum Beispiel Claude Code oder Cursor). Erlaube sie nur, wenn
            du die Verbindung gerade selbst gestartet hast.
          </p>
        )}
        {ziel.art === "app" && (
          <p className="text-[13.5px] text-amber-700 dark:text-amber-400">
            Die Anfrage kommt von einer App auf diesem Gerät. Erlaube sie nur, wenn du die Verbindung gerade selbst gestartet hast.
          </p>
        )}
      </section>

      <section className="rise rise-2 space-y-3 border-t border-hairline pt-6 text-[14.5px] leading-relaxed text-ink">
        <h2 className="abschnitt-titel">Was {name} darf</h2>
        <ul className="list-disc space-y-2 pl-5 marker:text-faint">
          <li>
            <span className="font-semibold">Lesen:</span> deine Trainings, deinen Trainingsplan, Schlaf, Ruhepuls, HRV, Gewicht,
            Belastung, Wettkämpfe und Ernährung.
          </li>
          {willSchreiben && (
            <li>
              <span className="font-semibold">Ändern, wenn du es zulässt:</span> Einheiten im Plan setzen und verschieben,
              Trainings, Mahlzeiten und Messwerte eintragen, Wettkämpfe und Leistungswerte pflegen, eine Einheit auf die
              Garmin-Uhr schicken.
            </li>
          )}
          <li className="text-muted">
            Einheiten, die nur von Strava kommen, gibt Sniixx nicht weiter — das erlauben Stravas Regeln nicht.
          </li>
        </ul>
      </section>

      <section className="rise rise-3 space-y-2 border-t border-hairline pt-6 text-[14.5px] leading-relaxed text-ink">
        <h2 className="abschnitt-titel">Was mit deinen Daten geschieht</h2>
        <p>
          Was {name} bei Sniixx abruft, verarbeitet danach der Anbieter der App nach seinen eigenen Regeln — bei Claude ist das
          Anthropic, bei ChatGPT OpenAI. Trennen kannst du jederzeit unter{" "}
          <Link href="/ki" className={LINK}>
            KI-Apps
          </Link>{" "}
          oder in der App selbst. Mehr in der{" "}
          <Link href="/datenschutz" target="_blank" className={LINK}>
            Datenschutzerklärung
          </Link>
          .
        </p>
        {zugang.status !== "offen" && (
        <p className="text-muted">
          {zugang.status === "neu"
            ? `${MCP_PROBE_TAGE} Tage gratis ab jetzt, ohne Karte. Danach ${MCP_PREISE.monat.chf} CHF im Monat oder ${MCP_PREISE.jahr.chf} CHF im Jahr; im Sniixx-Coach inbegriffen.`
            : zugang.status === "abgelaufen"
              ? `${zugang.text} Verbinden kannst du trotzdem — Antworten gibt es, sobald ein Abo läuft.`
              : zugang.text}
        </p>
        )}
      </section>

      <form method="post" action="/api/mcp/entscheid" className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        {AUTORISIERUNGS_FELDER.map((f) => {
          const w = quelle.get(f);
          return w != null ? <input key={f} type="hidden" name={f} value={w} /> : null;
        })}
        {willSchreiben && (
          <label className="flex items-start gap-3 text-[14.5px] leading-relaxed text-ink">
            <input type="checkbox" name="schreiben" defaultChecked className="mt-1.5 accent-brand-fill" />
            <span>{name} darf auch Einträge ändern (Plan, Trainings, Messwerte).</span>
          </label>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="submit" name="entscheid" value="erlauben" className="knopf">
            Erlauben
          </button>
          <button type="submit" name="entscheid" value="ablehnen" className="knopf-zweit">
            Ablehnen
          </button>
        </div>
        <p className="text-[13px] text-faint">Angemeldet als {user.email || "dein Sniixx-Konto"}.</p>
      </form>
    </div>
  );
}
