// /admin/marketing/einstellungen — Budget, Leitplanken, Modell, Konten, Verbindungen.
//
// Nur hier aendert sich, was die Rollen duerfen und wie viel Geld es gibt.
// Keine Rolle schreibt in diese Einstellungen. Zugaenge (Tokens) werden
// verschluesselt abgelegt und nie wieder angezeigt — nur ob sie da sind.

import { requireAdmin } from "@/lib/auth";
import { instagramLage, type InstagramLage } from "@/lib/instagramRepo";
import {
  kostenManuellAction,
  marketingBotTestAction,
  marketingBotVerbindenAction,
  schluesselWiderrufenAction,
  speichereEinstellungenAction,
  trenneAction,
  zugangAction,
} from "@/lib/marketing/adminActions";
import { schluesselLage } from "@/lib/marketing/arbeiter";
import { marketingBotLage, type MarketingBotLage } from "@/lib/marketing/telegramBotAblauf";
import { GLEICHER_SCHLUESSEL } from "@/lib/marketing/telegramBot";
import { ROLLEN } from "@/lib/marketing/rollen";
import ArbeiterSchluessel from "@/components/marketing/ArbeiterSchluessel";
import { ladeEinstellungen } from "@/lib/marketing/einstellungen";
import { googleClient } from "@/lib/marketing/plattformen/google";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import { verbindungen } from "@/lib/marketing/zugaenge";
import { MODELLE } from "@/lib/llm/modelle";
import { routeMarketing } from "@/lib/modelRouting";
import { publicAppUrl } from "@/lib/appUrl";
import SubmitButton from "@/components/SubmitButton";
import { Karte, Kopf, Meldungen } from "@/components/marketing/Teile";

export const metadata = { title: "Einstellungen · Marketing" };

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
        "noch nie gesucht — der Takt sucht stündlich, sobald Meta verbunden ist und die Instagram-Konto-ID oben steht."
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
          Freigaben, Bilder und Rückmeldungen kommen über einen eigenen Bot statt im Chat deines Coachs. Ohne Schlüssel läuft alles wie bisher über den Coach-Bot. Darf der Marketing-Bot dir noch nicht
          schreiben, geht eine Freigabe ersatzweise über den Coach-Bot — mit dem Hinweis, im Marketing-Bot „Start“ zu drücken.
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
  const [offen, e, v, schluessel, bot, ig] = await Promise.all([
    offeneFreigaben(),
    ladeEinstellungen(),
    verbindungen(),
    schluesselLage(),
    marketingBotLage(),
    instagramLage().catch(() => null),
  ]);
  const ueberAbo = ROLLEN.filter((r) => e.motor[r.id] === "abo");
  const k = e.konten;
  const vorgabe = routeMarketing("stark", null);
  const waehlbar = MODELLE.filter((m) => m.waehlbar !== false && m.werkzeuge);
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
      <Kopf titel="Einstellungen" unter="Was das Team darf und wie viel Geld es gibt. Die Werte gelten ab dem nächsten Lauf." aktiv="einstellungen" offen={offen} />
      <Meldungen meldung={meldung} fehler={fehler} />

      <form action={speichereEinstellungenAction} className="space-y-5">
        <Karte titel="Schalter" id="schalter">
          <div className="space-y-3 text-[13.5px]">
            <label className="flex items-start gap-3">
              <input type="checkbox" name="aktiv" defaultChecked={e.aktiv} className="mt-1 h-4 w-4 accent-[var(--brand-fill)]" />
              <span>
                <span className="font-semibold text-ink">Marketing-Zentrale aktiv</span>
                <span className="block text-[12.5px] text-muted">Aus = keine Rolle läuft, nichts wird ausgeführt (der Gesamt-Aus-Schalter).</span>
              </span>
            </label>
            <label className="flex items-start gap-3">
              <input type="checkbox" name="werbungFreigegeben" defaultChecked={e.werbungFreigegeben} className="mt-1 h-4 w-4 accent-[var(--brand-fill)]" />
              <span>
                <span className="font-semibold text-ink">Bezahlte Werbung freigegeben</span>
                <span className="block text-[12.5px] text-muted">
                  Erst einschalten, wenn die Probezeit sperrt (COACH_PROBEZEIT_AKTIV=1) und in den Werbekonten selbst ein Ausgabenlimit gesetzt ist. Die Notbremse schaltet das von selbst wieder aus.
                </span>
              </span>
            </label>
          </div>
        </Karte>

        <Karte titel="Budget und Leitplanken" id="budget">
          <div className="grid gap-3 sm:grid-cols-3">
            <Zahl name="startbudgetChf" label="Startbudget (CHF/Monat)" wert={e.startbudgetChf} hilfe="bevor sich die Werbung selbst trägt" />
            <Zahl name="reinvestProzent" label="Reinvestition (%)" wert={Math.round(e.reinvestQuote * 100)} hilfe="Anteil des Rohertrags aus Werbung" />
            <Zahl name="deckelMonatChf" label="Deckel (CHF/Monat)" wert={e.deckelMonatChf} hilfe="gilt immer, egal was die Rechnung erlaubt" />
            <Zahl name="rueckzahlTage" label="Rückzahlfrist (Tage)" wert={e.rueckzahlTage} />
            <Zahl name="zielCacChf" label="Ziel: Kosten je zahlendem Kunden (CHF)" wert={e.zielCacChf} />
            <Zahl name="tagesAenderungProzent" label="Budgetänderung pro Tag (± %)" wert={Math.round(e.tagesAenderungMax * 100)} />
            <Zahl name="notbremseFaktor" label="Notbremse (× Ziel je Einrichtung)" wert={e.notbremseFaktor} schritt="0.5" />
            <Zahl name="agentenBudgetUsd" label="Agenten-Budget ($/Monat)" wert={e.agentenBudgetUsd} />
            <Zahl name="freigabeStunden" label="Freigabe verfällt nach (Stunden)" wert={e.freigabeStunden} />
            <Zahl name="usdChf" label="Kurs USD → CHF" wert={e.usdChf} schritt="0.01" />
            <Zahl name="eurChf" label="Kurs EUR → CHF" wert={e.eurChf} schritt="0.01" hilfe="für eigene Buchungen in Euro unter Finanzen" />
            <Zahl name="modellUsdJeAthletMonat" label="Modellkosten je Athlet ($/Monat)" wert={e.modellUsdJeAthletMonat} schritt="0.05" hilfe="geht vom Rohertrag ab" />
          </div>
        </Karte>

        <Karte titel="Modell für Texte und Strategie" id="modell">
          <label className="block text-[12.5px] text-muted">
            Modell der „starken“ Rollen (CMO, Texte nach aussen, Marke &amp; Recht)
            <select name="modellStark" defaultValue={e.modellStark ?? ""} className="feld mt-1 block w-full sm:w-[28rem]">
              <option value="">Vorgabe ({vorgabe.grund.split(": ").pop()})</option>
              {waehlbar.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.hinweis.slice(0, 70)}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[12px] text-faint">Routine (Analyst) läuft immer auf dem schnellen Modell. Ein Anthropic-Modell braucht ANTHROPIC_API_KEY.</span>
          </label>
        </Karte>

        <Karte titel="Konten (Kennungen, keine Geheimnisse)" id="konten">
          <div className="grid gap-3 sm:grid-cols-2">
            <Text name="googleAdsKunde" label="Google Ads: Kundennummer" wert={k.googleAdsKunde} hilfe="123-456-7890, oben rechts im Google-Ads-Konto" />
            <Text name="googleAdsManager" label="Google Ads: Verwaltungskonto (optional)" wert={k.googleAdsManager} />
            <Text name="googleAdsConversionRegistrierung" label="Conversion-Aktion „Registrierung“ (ID)" wert={k.googleAdsConversionRegistrierung} />
            <Text name="googleAdsConversionEinrichtung" label="Conversion-Aktion „Einrichtung“ (ID)" wert={k.googleAdsConversionEinrichtung} />
            <Text name="googleAdsConversionAbo" label="Conversion-Aktion „Abo“ (ID)" wert={k.googleAdsConversionAbo} />
            <Text name="searchConsoleSeite" label="Search Console: Property" wert={k.searchConsoleSeite} hilfe="sc-domain:sniixx.com" />
            <Text name="metaWerbekonto" label="Meta: Werbekonto (act_…)" wert={k.metaWerbekonto} />
            <Text name="metaPixel" label="Meta: Datensatz-/Pixel-ID" wert={k.metaPixel} />
            <Text name="metaSeite" label="Meta: Facebook-Seiten-ID" wert={k.metaSeite} />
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
              <span className="font-semibold text-ink">Google</span> (Ads und Search Console): {verbunden(v.google)}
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
                <span className="font-semibold text-ink">{p === "meta" ? "Meta" : "GitHub"}</span> ({p === "meta" ? "Werbung, Conversions API, Instagram" : "Wissensartikel auf sniixx.com"}): {verbunden(v[p])}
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

      <Karte titel="Claude Code (dein Abo)" id="abo-zugang">
        <div className="space-y-3 text-[13px] leading-relaxed">
          <p className="text-muted">
            Rollen mit dem Motor „Claude Code“ arbeiten in einer Routine unter deinem Claude-Abo (Opus 5.5) und holen sich ihren Auftrag hier ab. Die App ruft Claude dabei nie mit deinem Abo auf — sie
            nimmt nur die Vorschläge entgegen, prüft sie wie alle anderen und legt sie dir vor. Welche Rolle wie läuft, stellst du auf der{" "}
            <a href="/admin/marketing/team" className="underline">
              Team-Seite
            </a>{" "}
            ein.
          </p>
          <p>
            <span className="font-semibold text-ink">Über Claude Code:</span> {ueberAbo.length ? ueberAbo.map((r) => r.name).join(", ") : <span className="text-muted">noch keine Rolle</span>}
          </p>
          <p>
            <span className="font-semibold text-ink">Schlüssel:</span>{" "}
            {schluessel.vorhanden ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                vorhanden ({schluessel.anfang}…) seit {zeit(schluessel.erstelltAm)}
                {schluessel.zuletzt ? ` · zuletzt benutzt ${zeit(schluessel.zuletzt)}` : " · noch nie benutzt"}
              </span>
            ) : (
              <span className="text-muted">keiner — ohne Schlüssel kommt keine Routine herein</span>
            )}
          </p>
          <p className="text-[12.5px] text-muted">
            Adresse für die Routinen: <span className="break-all font-mono">{publicAppUrl()}/api/marketing/arbeiter/</span>
          </p>
          <div className="flex flex-wrap items-start gap-2">
            <ArbeiterSchluessel vorhanden={schluessel.vorhanden} />
            {schluessel.vorhanden && (
              <form action={schluesselWiderrufenAction}>
                <SubmitButton pendingText="…" className="knopf-zweit-klein">
                  Widerrufen
                </SubmitButton>
              </form>
            )}
          </div>
        </div>
      </Karte>

      <Karte titel="Kosten von Hand" id="kosten">
        <p className="mb-3 text-[12.5px] text-muted">Was ausserhalb der Werbekonten Geld kostet (z. B. eine Zahlung an einen Creator) — zählt in der Bilanz wie Werbung.</p>
        <form action={kostenManuellAction} className="grid gap-3 sm:grid-cols-[10rem_8rem_1fr_auto]">
          <label className="block text-[12.5px] text-muted">
            Datum
            <input name="datum" type="date" required className="feld mt-1 block w-full" />
          </label>
          <label className="block text-[12.5px] text-muted">
            CHF
            <input name="chf" type="number" step="0.01" min="0.01" required className="feld tnum mt-1 block w-full" />
          </label>
          <label className="block text-[12.5px] text-muted">
            Wofür
            <input name="notiz" maxLength={200} className="feld mt-1 block w-full" />
          </label>
          <div className="flex items-end">
            <SubmitButton pendingText="…" className="knopf-zweit-klein">
              Eintragen
            </SubmitButton>
          </div>
        </form>
      </Karte>
    </div>
  );
}
