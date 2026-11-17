/**
 * /ki — Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP).
 *
 * Ein eigenes Produkt (Fynn, 16.11.2026: „bau den mcp als eigenes produkt.
 * mach es praktisch gleich wie athlete data“): die Adresse zum Eintragen, die
 * Anleitung je App, der Zugang (im Coach inbegriffen, sonst MCP-Abo oder
 * Probezeit) und die verbundenen Apps mit „Trennen“. Regeln in lib/mcp/.
 *
 * Die Seite faengt fehlende MCP-Tabellen ab (Migration 0123 noch nicht in der
 * Produktion): dann steht ein Satz da, kein Fehler.
 */
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import KopierAdresse from "@/components/KopierAdresse";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { requireExistingUser } from "@/lib/auth";
import { datumText } from "@/lib/abo";
import { oeffnePortalAction } from "@/lib/aboActions";
import { einwilligungsAdresse } from "@/lib/einwilligung";
import { starteMcpCheckoutAction, trenneMcpVerbindungAction, type McpAboFehler } from "@/lib/mcp/aktionen";
import { MCP_AUFTRAG_COOKIE } from "@/lib/mcp/auftragCookie";
import { adressen } from "@/lib/mcp/oauthEndpunkte";
import { listeVerbindungen, mcpTabellenFehlen, type McpVerbindungAnzeige } from "@/lib/mcp/oauthRepo";
import { SCHREIBEN } from "@/lib/mcp/oauth";
import { ladeMcpZugang, MCP_PREISE, MCP_PROBE_TAGE, type McpZugangLage } from "@/lib/mcp/zugang";
import { PROBEZEIT_TAGE, probezeitTageFuer } from "@/lib/probezeit";
import { getAthleteProfile, leseProbezeitAnker } from "@/lib/repo";
import { stripeKonfiguriert, stripeMcpPreise } from "@/lib/stripe";
import { zurichDayKey } from "@/lib/time";

export const metadata: Metadata = { title: "KI-Apps" };

const LINK = "text-ink underline decoration-dotted underline-offset-4 hover:text-brand";

const ABO_FEHLER: Record<McpAboFehler, string> = {
  plan: "Bitte wähle Monat oder Jahr.",
  agb: "Bitte bestätige beide Punkte.",
  konfiguration: "Das Abo für KI-Apps ist noch nicht eingerichtet. Die Probezeit läuft trotzdem.",
  zuoft: "Zu viele Versuche — in einer Stunde geht es wieder.",
  stripe: "Stripe hat gerade nicht geantwortet. Versuch es gleich noch einmal.",
  inbegriffen: "Mit deinem Coach ist Sniixx in KI-Apps schon inbegriffen — ein zweites Abo brauchst du nicht.",
  "schon-aktiv": "Dein Abo für KI-Apps läuft schon. Ändern oder kündigen kannst du es im Kundenportal.",
};

function datum(d: Date | null): string {
  return d ? datumText(zurichDayKey(d)) : "—";
}

function ZugangKarte({ lage }: { lage: McpZugangLage }) {
  const art = lage.status === "abgelaufen" ? "gefahr" : lage.status === "probe" && lage.verbleibend <= 2 ? "warnung" : "info";
  return (
    <Hinweis art={art}>
      <span className="font-medium text-ink">Zugang:</span> {lage.status === "neu" ? `${MCP_PROBE_TAGE} Tage gratis ab der ersten Verbindung, ohne Karte.` : lage.text}
    </Hinweis>
  );
}

export default async function KiSeite({ searchParams }: { searchParams: Promise<{ getrennt?: string; fehler?: string; abofehler?: string; erfolg?: string; abbruch?: string }> }) {
  const user = await requireExistingUser();
  const sp = await searchParams;
  const a = adressen();

  // Fuer ein Konto fuer KI-Apps ist /ki der Anfang (lib/mcp/einstieg.ts). Zuerst
  // die Einwilligung: ohne sie verbindet Sniixx weder eine Uhr noch eine KI-App.
  const profile = await getAthleteProfile(user.sub);
  const einwilligung = einwilligungsAdresse(profile, "/ki");
  if (einwilligung) redirect(einwilligung);
  // Wartet eine KI-App auf die Zustimmung, oder kam der Athlet ueber den
  // Einstieg von sniixx.com/mcp: weiter wie aus Dashboard und Einrichtung.
  // /api/mcp/weiter loescht das Cookie, ohne Auftrag geht es hierher zurueck.
  if ((await cookies()).get(MCP_AUFTRAG_COOKIE)?.value) redirect("/api/mcp/weiter");
  // Ohne abgeschlossene Einrichtung beginnt hier alles: Uhr verbinden, dann die
  // KI-App. Der Coach ist ein Angebot, kein Schritt. Die Zahl seiner Probetage
  // kommt aus dem Konto (14 oder 30 mit Bestandsschutz, dazu ein Bonus).
  const ersterStart = !profile.setupCompletedAt;
  const anker = ersterStart ? await leseProbezeitAnker(user.sub) : null;
  const coachTage = anker ? probezeitTageFuer(anker) : PROBEZEIT_TAGE;

  let verbindungen: McpVerbindungAnzeige[] = [];
  let eingerichtet = true;
  try {
    verbindungen = await listeVerbindungen(user.sub);
  } catch (err) {
    if (!mcpTabellenFehlen(err)) throw err;
    eingerichtet = false;
  }
  const lage = await ladeMcpZugang(user.sub);
  const kasse = stripeKonfiguriert().ok;
  const preise = stripeMcpPreise();
  const kaufbar = lage.status !== "coach" && lage.status !== "abo" && lage.status !== "offen";
  const claudeCode = `claude mcp add --transport http sniixx ${a.ressource}`;

  return (
    <div className="mx-auto w-full max-w-[44rem] space-y-10 py-6">
      <header className="rise rise-1 space-y-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">KI-Apps</p>
        <h1 className="font-[family-name:var(--font-display)] text-[30px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink">
          Sniixx in Claude und ChatGPT
        </h1>
        <p className="max-w-[62ch] text-[15px] leading-relaxed text-muted">
          Verbinde Sniixx mit deinem KI-Assistenten. Dann fragst du Claude oder ChatGPT nach deinem Plan, deinen Trainings und
          deiner Erholung — und lässt eine Einheit verschieben, einen Wettkampf eintragen oder ein Training auf die Uhr legen.
        </p>
      </header>

      {ersterStart && (
        <section className="rise rise-2 space-y-4 rounded-2xl border border-hairline bg-surface p-5">
          <h2 className="abschnitt-titel">So geht es los</h2>
          <ol className="list-decimal space-y-3 pl-5 text-[14.5px] leading-relaxed text-ink">
            <li>
              <span className="font-semibold">Uhr oder Trainings-App verbinden.</span>{" "}
              <span className="text-muted">
                Zum Beispiel Garmin, Apple Health oder Polar. Ohne sie kennt Sniixx keine Trainings, und deine KI-App fände nichts.
              </span>
              <span className="mt-2 block">
                <Link href="/verbindungen?zurueck=%2Fki" className="knopf-klein">
                  Uhr verbinden
                </Link>
              </span>
            </li>
            <li>
              <span className="font-semibold">Sniixx in der KI-App verbinden,</span>{" "}
              <span className="text-muted">
                mit der Adresse unten. Hast du in Claude oder ChatGPT schon auf «Connect» getippt und dein Konto auf einem anderen
                Gerät bestätigt, tipp dort noch einmal darauf.
              </span>
            </li>
          </ol>
          <p className="text-[14px] leading-relaxed text-muted">
            Mehr braucht es nicht. Den Sniixx-Coach mit Plan, Chat und Morgennachricht kannst du jederzeit {coachTage} Tage gratis
            testen:{" "}
            <Link href="/einrichten" className={LINK}>
              Coach einrichten
            </Link>
            .
          </p>
        </section>
      )}

      {!eingerichtet && <Hinweis art="warnung">Sniixx für KI-Apps wird gerade eingerichtet. Verbinden geht in Kürze.</Hinweis>}
      {sp.getrennt && <Hinweis art="info">Die App ist getrennt. Sie kommt nur mit einer neuen Zustimmung wieder an deine Daten.</Hinweis>}
      {sp.fehler && <Hinweis art="warnung">{sp.fehler.slice(0, 300)}</Hinweis>}
      {sp.erfolg && <Hinweis art="info">Danke! Sobald Stripe die Zahlung bestätigt, steht dein Abo hier.</Hinweis>}

      <section className="rise rise-2 space-y-3">
        <h2 className="abschnitt-titel">Deine Adresse</h2>
        <p className="text-[14.5px] leading-relaxed text-muted">Diese Adresse trägst du in der KI-App ein. Angemeldet wird mit deinem Sniixx-Konto.</p>
        <KopierAdresse text={a.ressource} />
        <ZugangKarte lage={lage} />
      </section>

      <section className="rise rise-2 space-y-4 border-t border-hairline pt-6 text-[14.5px] leading-relaxed text-ink">
        <h2 className="abschnitt-titel">So verbindest du</h2>
        <div className="space-y-1">
          <h3 className="font-semibold">Claude (Web, Desktop, Handy)</h3>
          <p className="text-muted">
            In Claude unter „Customize“ › „Connectors“ auf „Add“ › „Add custom connector“ (in deiner Sprache heissen die Menüs
            vielleicht etwas anders). Als Namen „Sniixx“ und die Adresse oben eintragen, die erkannten Einstellungen lassen, dann
            „Connect“, bei Sniixx anmelden und erlauben. Im Gratis-Plan von Claude geht ein eigener Connector.
          </p>
        </div>
        <div className="space-y-1">
          <h3 className="font-semibold">ChatGPT</h3>
          <p className="text-muted">
            Auf chatgpt.com im Browser in den Einstellungen unter Apps (oder Connectors) › Erweitert den Entwicklermodus
            einschalten, dann eine eigene App mit der Adresse oben anlegen, bei Sniixx anmelden und erlauben. Welche Pläne das
            können und ob ChatGPT dabei auch Einträge ändern darf, legt OpenAI fest — bei Plus und Pro teils nur lesend.
          </p>
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">Claude Code</h3>
          <KopierAdresse text={claudeCode} />
          <p className="text-muted">Danach in Claude Code „/mcp“ eingeben und bei Sniixx anmelden.</p>
        </div>
        <div className="space-y-1">
          <h3 className="font-semibold">Cursor und andere</h3>
          <p className="text-muted">Jede App, die MCP über HTTP mit Anmeldung (OAuth) kann: die Adresse oben als Server eintragen.</p>
        </div>
      </section>

      <section className="rise rise-3 space-y-3 border-t border-hairline pt-6">
        <h2 className="abschnitt-titel">Verbundene Apps</h2>
        {verbindungen.length === 0 ? (
          <p className="text-[14.5px] text-muted">Noch keine. Sobald du eine App verbindest, steht sie hier — und du kannst sie jederzeit trennen.</p>
        ) : (
          <ul className="divide-y divide-hairline rounded-2xl border border-hairline bg-surface">
            {verbindungen.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-ink">{v.clientName}</p>
                  <p className="text-[13px] text-muted">
                    {v.scopes.includes(SCHREIBEN) ? "Lesen und ändern" : "Nur lesen"} · verbunden am {datum(v.verbundenAm)}
                    {v.zuletztGenutztAm ? ` · zuletzt ${datum(v.zuletztGenutztAm)}, ${v.aufrufe} Abrufe` : " · noch nicht genutzt"}
                  </p>
                </div>
                <form action={trenneMcpVerbindungAction}>
                  <input type="hidden" name="id" value={v.id} />
                  <SubmitButton className="knopf-zweit-klein" pendingText="Trenne…">
                    Trennen
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="abo" className="rise rise-3 space-y-4 border-t border-hairline pt-6">
        <h2 className="abschnitt-titel">Abo</h2>
        {sp.abofehler && <Hinweis art="warnung">{ABO_FEHLER[sp.abofehler as McpAboFehler] ?? "Das hat nicht geklappt."}</Hinweis>}
        {lage.status === "offen" && <p className="text-[14.5px] text-muted">Gerade frei, ohne Abo.</p>}
        {lage.status === "coach" && (
          <p className="text-[14.5px] text-muted">
            Mit dem{" "}
            <Link href="/abo" className={LINK}>
              Sniixx-Coach
            </Link>{" "}
            ist Sniixx in KI-Apps inbegriffen.
          </p>
        )}
        {lage.status === "coach" && lage.doppelt && (
          <form action={oeffnePortalAction} className="space-y-3">
            <Hinweis art="warnung">
              Dein eigenes Abo für KI-Apps läuft noch und wird weiter belastet, obwohl der Coach es einschliesst. Kündige es im
              Kundenportal, dann endet es mit der bezahlten Zeit.
            </Hinweis>
            <SubmitButton className="knopf-zweit-klein" pendingText="Es geht zu Stripe…">
              Abo verwalten
            </SubmitButton>
          </form>
        )}
        {lage.status === "abo" && (
          <form action={oeffnePortalAction} className="flex flex-wrap items-center gap-3">
            <p className="text-[14.5px] text-muted">{lage.text}</p>
            <SubmitButton className="knopf-zweit-klein" pendingText="Es geht zu Stripe…">
              Abo verwalten
            </SubmitButton>
          </form>
        )}
        {kaufbar && (
          <form action={starteMcpCheckoutAction} className="space-y-4">
            <p className="text-[14.5px] leading-relaxed text-muted">
              {MCP_PROBE_TAGE} Tage gratis, danach {MCP_PREISE.monat.chf} CHF im Monat oder {MCP_PREISE.jahr.chf} CHF im Jahr, jederzeit
              kündbar. Das Abo umfasst nur die Verbindung mit KI-Apps: Auswertungen in der App, die Planung durch Sniixx und die
              Nachrichten gehören zum{" "}
              <Link href="/abo" className={LINK}>
                Sniixx-Coach
              </Link>
              , mit ihm ist alles inbegriffen.
            </p>
            {(!kasse || (!preise.monat && !preise.jahr)) && (
              <Hinweis art="warnung">Das Abo für KI-Apps ist noch nicht eingerichtet. Deine Probezeit läuft trotzdem.</Hinweis>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {(["monat", "jahr"] as const).map((plan) => (
                <label
                  key={plan}
                  className="flex cursor-pointer flex-col gap-2 rounded-2xl border border-hairline bg-surface p-4 has-[:checked]:border-brand has-[:checked]:shadow-[inset_0_0_0_1px_var(--brand)]"
                >
                  <span className="flex items-center gap-2">
                    <input type="radio" name="plan" value={plan} defaultChecked={plan === "monat"} disabled={!preise[plan]} className="accent-brand-fill" />
                    <span className="text-[14px] font-medium text-ink">{MCP_PREISE[plan].name}</span>
                  </span>
                  <span className="font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink">
                    {MCP_PREISE[plan].chf} CHF<span className="ml-1 text-[13px] font-normal text-muted">{MCP_PREISE[plan].laufzeit}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="flex items-start gap-2 text-[13.5px] leading-relaxed text-muted">
              <input type="checkbox" name="agb" className="accent-brand-fill mt-1" required />
              <span>
                Ich habe die{" "}
                <Link href="/agb" className={LINK}>
                  AGB
                </Link>{" "}
                und die{" "}
                <Link href="/datenschutz" className={LINK}>
                  Datenschutzerklärung
                </Link>{" "}
                gelesen und bin einverstanden. Sniixx ist keine medizinische Beratung.
              </span>
            </label>
            <label className="flex items-start gap-2 text-[13.5px] leading-relaxed text-muted">
              <input type="checkbox" name="sofortbeginn" className="accent-brand-fill mt-1" required />
              <span>
                Ich verlange ausdrücklich, dass Sniixx sofort mit der Leistung beginnt. Wohne ich in der EU und widerrufe innert 14
                Tagen, bezahle ich den Anteil bis dahin (
                <Link href="/agb#7-widerrufsrecht" className={LINK}>
                  AGB §7
                </Link>
                ).
              </span>
            </label>
            <SubmitButton className="knopf" disabled={!kasse || (!preise.monat && !preise.jahr)} pendingText="Es geht zu Stripe…">
              Weiter zur Zahlung
            </SubmitButton>
          </form>
        )}
      </section>

      <section className="rise rise-3 space-y-2 border-t border-hairline pt-6 text-[14px] leading-relaxed text-muted">
        <h2 className="abschnitt-titel">Deine Daten</h2>
        <p>
          Was eine KI-App bei Sniixx abruft, verarbeitet danach ihr Anbieter nach seinen eigenen Regeln (bei Claude Anthropic, bei
          ChatGPT OpenAI). Sniixx gibt nur heraus, was du erlaubt hast, und nichts, was nur von Strava kommt. Mehr in der{" "}
          <Link href="/datenschutz" className={LINK}>
            Datenschutzerklärung
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
