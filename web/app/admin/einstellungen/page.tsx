// /admin/einstellungen — Umrechnungskurse, Konten und Verbindungen des Betreibers.
//
// Wofuer die Verbindungen da sind: Werbekosten fuer /admin/finanzen, die
// Rueckmeldung an Google und Meta (nur mit Einwilligung), markierte Instagram-
// Beitraege und Bewertungen auf sniixx.com. Zugaenge (Tokens) werden
// verschluesselt abgelegt und nie wieder angezeigt — nur ob sie da sind.

import { requireAdmin } from "@/lib/auth";
import { instagramLage, type InstagramLage } from "@/lib/instagramRepo";
import { marketingBotTestAction, marketingBotVerbindenAction, speichereEinstellungenAction, trenneAction, zugangAction } from "@/lib/marketing/einstellungenActions";
import { marketingBotLage, type MarketingBotLage } from "@/lib/marketing/telegramBotAblauf";
import { GLEICHER_SCHLUESSEL } from "@/lib/marketing/telegramBot";
import { ladeEinstellungen } from "@/lib/marketing/einstellungen";
import { googleClient } from "@/lib/marketing/plattformen/google";
import { verbindungen } from "@/lib/marketing/zugaenge";
import { publicAppUrl } from "@/lib/appUrl";
import SubmitButton from "@/components/SubmitButton";
import { Karte, Kopf, Meldungen } from "@/components/finanzen/Teile";

export const metadata = { title: "Einstellungen · Admin" };

function zeit(d: string | null | undefined): string {
  if (!d) return "–";
  return new Date(d).toLocaleString("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function Zahl({ name, label, wert, hilfe, schritt = "1" }: { name: string; label: string; wert: number; hilfe?: string; schritt?: string }) {
  return (
    <label className="block text-[12.5px] text-muted">
      {label}
      <input name={name} type="number" step={schritt} defaultValue={String(wert)} className="feld tnum mt-1 block w-full" />
      {hilfe && <span className="mt-1 block text-[12px] text-faint">{hilfe}</span>}
    </label>
  );
}

function Text({ name, label, wert, hilfe }: { name: string; label: string; wert?: string; hilfe?: string }) {
  return (
    <label className="block text-[12.5px] text-muted">
      {label}
      <input name={name} defaultValue={wert ?? ""} className="feld mt-1 block w-full font-mono text-[13px]" />
      {hilfe && <span className="mt-1 block text-[12px] text-faint">{hilfe}</span>}
    </label>
  );
}

const GUT = "text-emerald-700 dark:text-emerald-400";
const SCHLECHT = "text-rose-700 dark:text-rose-400";

/**
 * Die Suche nach markierten Instagram-Beitraegen (lib/instagramFreigabe.ts) —
 * eine Zeile, damit nach dem Verbinden sichtbar ist, ob sie laeuft. Braucht
 * am Token zusaetzlich instagram_manage_comments (ANLEITUNG-MARKETING.md 5).
 */
function InstagramZeile({ lage }: { lage: InstagramLage }) {
  const s = lage.suche;
  const z = lage.zahlen;
  return (
    <p className="text-[12.5px] leading-relaxed text-muted">
      <span className="font-semibold text-ink">Instagram-Markierungen:</span>{" "}
      {!s ? (
        "noch nie gesucht — die App sucht stündlich, sobald Meta verbunden ist und die Instagram-Konto-ID oben steht."
      ) : s.ergebnis === "fehler" ? (
        <span className={SCHLECHT}>
          Fehler {zeit(s.am)}: {s.text}
        </span>
      ) : s.ergebnis === "wartet" ? (
        `wartet (${zeit(s.am)}): ${s.text}`
      ) : (
        `zuletzt gesucht ${zeit(s.am)}: ${s.text}.`
      )}{" "}
      {z.frei} gezeigt, {z.gemeldet} {z.gemeldet === 1 ? "wartet" : "warten"} auf dein Ja oder Nein im Marketing-Bot
      {lage.ohneBild ? `, ${lage.ohneBild} freigegeben ohne Bild (folgt mit dem nächsten Takt)` : ""}.
    </p>
  );
}

/** Die Karte „Marketing-Bot (Telegram)“ — Lage aus getMe/getWebhookInfo, zwei Knoepfe. Zeigt nie den Schluessel. */
function MarketingBotKarte({ bot }: { bot: MarketingBotLage }) {
  const w = bot.webhook;
  // Derselbe Schluessel wie der Coach: kein eigener Bot, keine Knoepfe (verbinden biegt sonst den Coach um).
  const eigen = bot.gesetzt && !bot.gleichWieCoach;
  return (
    <Karte titel="Marketing-Bot (Telegram)" id="marketing-bot">
      <div className="space-y-3 text-[13px] leading-relaxed">
        <p className="text-muted">
          Neue Bewertungen und markierte Instagram-Beiträge kommen über einen eigenen Bot zur Freigabe statt im Chat deines Coachs. Ohne Schlüssel läuft alles über den Coach-Bot. Darf der
          Marketing-Bot dir noch nicht schreiben, geht eine Freigabe ersatzweise über den Coach-Bot — mit dem Hinweis, im Marketing-Bot „Start“ zu drücken. Das Marketing-Team ausserhalb der App braucht
          einen anderen Bot: Telegram schickt die Antworten eines Bots nur an eine Adresse.
        </p>
        <p>
          <span className="font-semibold text-ink">Schlüssel:</span>{" "}
          {bot.gleichWieCoach ? (
            <span className={SCHLECHT}>{GLEICHER_SCHLUESSEL}</span>
          ) : bot.gesetzt ? (
            <span className={GUT}>gesetzt</span>
          ) : (
            <span className="text-muted">nicht gesetzt — MARKETING_TELEGRAM_BOT_TOKEN in Vercel eintragen (Production), dann neu bereitstellen</span>
          )}
        </p>
        {eigen && (
          <p>
            <span className="font-semibold text-ink">Bot:</span>{" "}
            {bot.name ? <span className="break-all">@{bot.name}</span> : <span className={SCHLECHT}>nicht abfragbar — {bot.botFehler ?? "unbekannt"}</span>}
          </p>
        )}
        {eigen && (
          <p>
            <span className="font-semibold text-ink">Webhook:</span>{" "}
            {!w ? (
              <span className={SCHLECHT}>nicht abfragbar — {bot.webhookFehler ?? "unbekannt"}</span>
            ) : !w.url ? (
              <span className="text-muted">nicht gesetzt — „Marketing-Bot verbinden“ drücken</span>
            ) : !w.richtig ? (
              <span className={SCHLECHT}>
                zeigt auf <span className="break-all font-mono">{w.url}</span> statt auf diese App — „Marketing-Bot verbinden“ drücken
              </span>
            ) : !w.mitKnoepfen ? (
              <span className={SCHLECHT}>gesetzt, aber ohne Knöpfe — „Marketing-Bot verbinden“ drücken</span>
            ) : !w.geheimnisPasst ? (
              <span className={SCHLECHT}>
                nicht mit dem Geheimnis von heute verbunden (neuer Schlüssel, neues SESSION_SECRET oder nie über diese Seite) — Tipps auf die Knöpfe kämen nicht an. „Marketing-Bot verbinden“ drücken
              </span>
            ) : w.fehlerAktuell ? (
              <span className={SCHLECHT}>Telegram meldet seit dem Verbinden einen Fehler — „Marketing-Bot verbinden“ drücken</span>
            ) : w.verbunden ? (
              <span className={GUT}>verbunden</span>
            ) : (
              <span className={SCHLECHT}>nicht bestätigt — „Marketing-Bot verbinden“ drücken</span>
            )}
            {w?.offen ? <span className="text-muted"> · {w.offen} Updates warten</span> : null}
            {w?.letzterFehler ? <span className="text-muted"> · letzter Fehler: {w.letzterFehler}</span> : null}
          </p>
        )}
        <p>
          <span className="font-semibold text-ink">Empfänger:</span>{" "}
          {bot.empfaenger ? <span>dein Telegram-Konto (dasselbe wie für die Betriebsalarme)</span> : <span className={SCHLECHT}>kein Admin-Konto hat Telegram verknüpft — zuerst im Coach-Chat verknüpfen</span>}
        </p>
        <p className="text-[12.5px] text-muted">
          Adresse für Telegram: <span className="break-all font-mono">{bot.erwartet}</span>
        </p>
        {eigen && (
          <div className="flex flex-wrap gap-2">
            <form action={marketingBotVerbindenAction}>
              <SubmitButton pendingText="Verbindet …" className="knopf-zweit-klein">
                Marketing-Bot verbinden
              </SubmitButton>
            </form>
            <form action={marketingBotTestAction}>
              <SubmitButton pendingText="Sendet …" className="knopf-zweit-klein">
                Testnachricht senden
              </SubmitButton>
            </form>
          </div>
        )}
      </div>
    </Karte>
  );
}

export default async function Einstellungen({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const [e, v, bot, ig] = await Promise.all([ladeEinstellungen(), verbindungen(), marketingBotLage(), instagramLage().catch(() => null)]);
  const k = e.konten;
  const verbunden = (x: { verbunden: boolean; seit: string | null; hinweis: string | null }) =>
    x.verbunden ? (
      <span className="text-emerald-700 dark:text-emerald-400">
        verbunden seit {zeit(x.seit)}
        {x.hinweis ? ` · ${x.hinweis}` : ""}
      </span>
    ) : (
      <span className="text-muted">nicht verbunden</span>
    );

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf titel="Einstellungen" unter="Kurse für die Finanzen und die Konten, mit denen die App verbunden ist." aktiv="einstellungen" />
      <Meldungen meldung={meldung} fehler={fehler} />

      <form action={speichereEinstellungenAction} className="space-y-5">
        <Karte titel="Umrechnungskurse" id="kurse">
          <div className="grid gap-3 sm:grid-cols-3">
            <Zahl name="usdChf" label="Kurs USD → CHF" wert={e.usdChf} schritt="0.01" hilfe="für KI-Modelle, WhatsApp und Buchungen in Dollar" />
            <Zahl name="eurChf" label="Kurs EUR → CHF" wert={e.eurChf} schritt="0.01" hilfe="für eigene Buchungen in Euro" />
          </div>
        </Karte>

        <Karte titel="Konten (Kennungen, keine Geheimnisse)" id="konten">
          <div className="grid gap-3 sm:grid-cols-2">
            <Text name="googleAdsKunde" label="Google Ads: Kundennummer" wert={k.googleAdsKunde} hilfe="123-456-7890, oben rechts im Google-Ads-Konto" />
            <Text name="googleAdsManager" label="Google Ads: Verwaltungskonto (optional)" wert={k.googleAdsManager} />
            <Text name="googleAdsConversionRegistrierung" label="Conversion-Aktion „Registrierung“ (ID)" wert={k.googleAdsConversionRegistrierung} />
            <Text name="googleAdsConversionEinrichtung" label="Conversion-Aktion „Einrichtung“ (ID)" wert={k.googleAdsConversionEinrichtung} />
            <Text name="googleAdsConversionAbo" label="Conversion-Aktion „Abo“ (ID)" wert={k.googleAdsConversionAbo} />
            <Text name="metaWerbekonto" label="Meta: Werbekonto (act_…)" wert={k.metaWerbekonto} />
            <Text name="metaPixel" label="Meta: Datensatz-/Pixel-ID" wert={k.metaPixel} />
            <Text name="instagramKonto" label="Instagram: Konto-ID (Business)" wert={k.instagramKonto} />
            <Text name="githubRepo" label="GitHub: Repo (besitzer/name)" wert={k.githubRepo} />
            <Text name="githubZweig" label="GitHub: Zweig" wert={k.githubZweig} />
          </div>
        </Karte>

        <div>
          <SubmitButton pendingText="Speichert …" className="knopf">
            Einstellungen speichern
          </SubmitButton>
        </div>
      </form>

      <Karte titel="Verbindungen" id="verbindungen">
        <div className="space-y-5 text-[13px]">
          <div className="space-y-2">
            <p>
              <span className="font-semibold text-ink">Google</span> (Werbekosten und Rückmeldungen aus Google Ads): {verbunden(v.google)}
            </p>
            {googleClient() ? (
              <div className="flex flex-wrap gap-2">
                <a href="/api/admin/marketing/google" className="knopf-zweit-klein">
                  {v.google.verbunden ? "Neu verbinden" : "Mit Google verbinden"}
                </a>
                {v.google.verbunden && (
                  <form action={trenneAction}>
                    <input type="hidden" name="plattform" value="google" />
                    <SubmitButton pendingText="…" className="knopf-zweit-klein">
                      Trennen
                    </SubmitButton>
                  </form>
                )}
              </div>
            ) : (
              <p className="text-[12.5px] text-muted">
                Zuerst MARKETING_GOOGLE_CLIENT_ID und MARKETING_GOOGLE_CLIENT_SECRET in Vercel setzen. Rückadresse im Google-Cloud-Projekt: <span className="break-all font-mono">{publicAppUrl()}/api/admin/marketing/google</span>
              </p>
            )}
          </div>
          {(["meta", "github"] as const).map((p) => (
            <div key={p} className="space-y-2">
              <p>
                <span className="font-semibold text-ink">{p === "meta" ? "Meta" : "GitHub"}</span> ({p === "meta" ? "Werbekosten, Conversions API, Instagram-Markierungen" : "Bewertungen und Instagram-Beiträge auf sniixx.com"}): {verbunden(v[p])}
              </p>
              <form action={zugangAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="plattform" value={p} />
                <label className="block min-w-[16rem] flex-1 text-[12.5px] text-muted">
                  {p === "meta" ? "Token des System-Benutzers" : "Fine-grained Token (nur Contents: Read and write, nur dieses Repo)"}
                  <input name="geheimnis" type="password" autoComplete="off" required className="feld mt-1 block w-full font-mono text-[13px]" />
                </label>
                <SubmitButton pendingText="Prüft …" className="knopf-zweit-klein">
                  Speichern und prüfen
                </SubmitButton>
              </form>
              {v[p].verbunden && (
                <form action={trenneAction}>
                  <input type="hidden" name="plattform" value={p} />
                  <SubmitButton pendingText="…" className="knopf-zweit-klein">
                    Trennen
                  </SubmitButton>
                </form>
              )}
              {p === "meta" && ig && <InstagramZeile lage={ig} />}
            </div>
          ))}
        </div>
      </Karte>

      <MarketingBotKarte bot={bot} />
    </div>
  );
}
