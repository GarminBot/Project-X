/**
 * /admin/whatsapp — der Stand der WhatsApp-Einrichtung (nur der Betreiber).
 *
 * Die "Pruefen"-Spalte von ANLEITUNG-WHATSAPP.md: jeder Block fragt nach,
 * statt etwas zu behaupten — die Umgebung, die eigene Datenbank und Meta
 * selbst (mit dem Schluessel aus WHATSAPP_TOKEN). Dazu die Knoepfe fuer die
 * Schritte, die sonst ein Terminal oder Metas Vorlagen-Editor braeuchten:
 * Nummer registrieren, Webhook-Abo setzen, Vorlagen einreichen, Test an mich.
 *
 * Keine Geheimnisse auf der Seite: bei den Umgebungsvariablen steht nur
 * gesetzt/fehlt/Form (lib/umgebung.ts), nie ein Wert.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth";
import { tonKlasse, type Ton } from "@/lib/briefingLage";
import { istRegistriert, ladeWhatsAppLage, nameFreigegeben, type Abruf } from "@/lib/whatsappAdmin";
import { whatsappAboSetzenAction, whatsappRegistrierenAction, whatsappTestAction, whatsappVorlagenEinreichenAction } from "@/lib/whatsappAdminActions";
import { fensterOffen } from "@/lib/whatsappFenster";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "WhatsApp (Admin)" };
// Jeder Aufruf fragt Meta frisch — ein zwischengespeicherter Stand waere
// genau die Behauptung, die diese Seite ersetzen soll.
export const dynamic = "force-dynamic";

const STILL = "text-[12.5px] text-muted underline decoration-dotted underline-offset-4 hover:text-ink";
const KNOPF = "knopf-zweit-klein";
const EINGABE =
  "w-[9rem] rounded-[10px] border border-hairline bg-surface px-3 py-1.5 font-mono text-[14px] text-ink outline-none focus:border-brand";

function wann(iso: string | null | undefined): string {
  if (!iso) return "nie";
  return new Date(iso).toLocaleString("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Zurich",
  });
}

function Block({ nummer, titel, ton, stand, children }: { nummer: number; titel: string; ton: Ton; stand: string; children?: ReactNode }) {
  return (
    <section className="space-y-2.5 border-t border-hairline pt-5" aria-labelledby={`wa-${nummer}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`wa-${nummer}`} className="text-[16px] font-medium text-ink">
          <span className="tnum mr-2 text-faint">{nummer}</span>
          {titel}
        </h2>
        <span className={`text-[13px] font-medium ${tonKlasse(ton)}`}>{stand}</span>
      </div>
      {children ? <div className="space-y-2.5 text-[13.5px] leading-relaxed text-muted">{children}</div> : null}
    </section>
  );
}

function MetaFehler<T>({ abruf }: { abruf: Abruf<T> }) {
  if (!abruf || abruf.ok) return null;
  return <p className="break-words text-[12.5px] text-rose-700 dark:text-rose-300">Meta: {abruf.fehler}</p>;
}

export default async function AdminWhatsAppSeite({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  const admin = await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const lage = await ladeWhatsAppLage(admin.sub);

  // ── 1. Werte in Vercel ─────────────────────────────────────────────────
  const pflicht = ["WHATSAPP_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_VERIFY_TOKEN"];
  const luecken = lage.befunde.filter((b) => b.urteil === "fehlt" && (pflicht.includes(b.name) || b.name === "WHATSAPP_WABA_ID" || b.name === "WHATSAPP_DISPLAY_NUMBER"));
  const formfehler = lage.befunde.filter((b) => b.urteil === "form");
  const werteTon: Ton = formfehler.length > 0 || luecken.some((b) => pflicht.includes(b.name)) ? "schlecht" : luecken.length > 0 ? "warn" : "gut";

  // ── 2. Nummer ─────────────────────────────────────────────────────────
  const n = lage.nummer?.ok ? lage.nummer.wert : undefined;
  const registriert = istRegistriert(n);
  const nummerTon: Ton = !lage.nummer ? undefined : !lage.nummer.ok ? "schlecht" : registriert ? "gut" : "warn";
  const nummerStand = !lage.nummer
    ? "wartet auf Schritt 7"
    : !lage.nummer.ok
      ? "Meta antwortet nicht"
      : registriert
        ? "registriert"
        : nameFreigegeben(n)
          ? "bereit zum Registrieren"
          : "Name in Prüfung";

  // ── 3. Webhook ────────────────────────────────────────────────────────
  const aboTon: Ton = !lage.abo ? undefined : !lage.abo.ok ? "schlecht" : lage.abo.wert.length > 0 ? "gut" : "warn";

  // ── 4. Vorlagen ───────────────────────────────────────────────────────
  const vorlagen = lage.vorlagen?.ok ? lage.vorlagen.wert : [];
  const freigegeben = vorlagen.filter((v) => v.stand?.status === "APPROVED");
  const fehlend = vorlagen.filter((v) => !v.stand);
  const vorlagenTon: Ton = !lage.vorlagen ? undefined : !lage.vorlagen.ok ? "schlecht" : freigegeben.length > 0 ? "gut" : "warn";

  // ── 5. Eingang und Test ───────────────────────────────────────────────
  const fenster = fensterOffen(lage.eigene.letzteEingehende);

  return (
    <div className="mx-auto w-full max-w-[52rem] space-y-8">
      <header className="rise rise-1 space-y-3">
        <p className="text-[12.5px]">
          <Link href="/admin" className={STILL}>
            ← Admin
          </Link>
        </p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          WhatsApp
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          Der Stand der Einrichtung, direkt bei Meta nachgefragt. Die Schritte dazu stehen in ANLEITUNG-WHATSAPP.md im Repo. Jeder
          Block zeigt, was fehlt; die Knöpfe erledigen, was sonst ein Terminal bräuchte.
        </p>
        <p className="tnum text-[13px] text-muted">
          {lage.verknuepft} {lage.verknuepft === 1 ? "Konto" : "Konten"} verknüpft · letzte eingehende Nachricht: {wann(lage.letzterEingang)} ·
          Freigabe:{" "}
          <span className={tonKlasse(lage.freigabe === "alle" ? "gut" : lage.freigabe === "admins" ? "warn" : undefined)}>
            {lage.freigabe === "alle" ? "für alle" : lage.freigabe === "admins" ? "nur Admins (zum Testen)" : "aus"}
          </span>
        </p>
      </header>

      {(meldung || fehler) && (
        <section className="rise rise-2">{fehler ? <Hinweis art="warnung">{fehler}</Hinweis> : <Hinweis>{meldung}</Hinweis>}</section>
      )}

      <div className="rise rise-2 space-y-7">
        <Block nummer={1} titel="Werte in Vercel" ton={werteTon} stand={werteTon === "gut" ? "vollständig" : werteTon === "warn" ? "fast" : "unvollständig"}>
          <ul className="space-y-1">
            {lage.befunde.map((b) => (
              <li key={b.name} className="flex flex-wrap gap-x-2">
                <code className="font-mono text-[12.5px] text-ink">{b.name}</code>
                <span className={tonKlasse(b.urteil === "ok" ? "gut" : b.urteil === "form" ? "schlecht" : b.stufe === "kanal" ? "schlecht" : undefined)}>
                  {b.urteil === "ok" ? "gesetzt" : b.urteil === "form" ? b.formfehler : "fehlt"}
                </span>
                {b.urteil !== "ok" ? <span className="text-faint">— {b.folge}</span> : null}
              </li>
            ))}
          </ul>
          <p className="text-[12.5px] text-faint">Nach jeder Änderung in Vercel: Redeploy (Anleitung, Schritt 7).</p>
        </Block>

        <Block nummer={2} titel="Nummer bei Meta" ton={nummerTon} stand={nummerStand}>
          {n ? (
            <p className="tnum">
              {n.display_phone_number ?? "?"} · Name «{n.verified_name ?? "?"}»: {n.name_status ?? "?"} · Qualität {n.quality_rating ?? "?"} ·{" "}
              {n.platform_type ?? "?"}
            </p>
          ) : null}
          <MetaFehler abruf={lage.nummer} />
          {n && !registriert ? (
            nameFreigegeben(n) ? (
              <form action={whatsappRegistrierenAction} className="flex flex-wrap items-center gap-2">
                <label htmlFor="wa-pin" className="text-ink">
                  PIN (6 Ziffern, selbst gewählt)
                </label>
                <input id="wa-pin" name="pin" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="off" required className={EINGABE} />
                <SubmitButton pendingText="Registriert…" className={KNOPF}>
                  Nummer registrieren
                </SubmitButton>
              </form>
            ) : (
              <p>Meta prüft den Anzeigenamen noch. Erst danach registrieren — vorher wirkt es nicht (Schritt 3 und 10).</p>
            )
          ) : null}
        </Block>

        <Block
          nummer={3}
          titel="Webhook"
          ton={aboTon}
          stand={!lage.abo ? "WABA-ID fehlt" : !lage.abo.ok ? "Meta antwortet nicht" : lage.abo.wert.length > 0 ? "abonniert" : "kein Abo"}
        >
          <p>
            Rückruf-URL bei Meta (Schritt 8):{" "}
            <code className="break-all rounded-[6px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-ink">{lage.webhookAdresse}</code>
          </p>
          {lage.abo?.ok && lage.abo.wert.length > 0 ? <p>Angemeldete App: {lage.abo.wert.join(", ")}</p> : null}
          <MetaFehler abruf={lage.abo} />
          {lage.abo?.ok && lage.abo.wert.length === 0 ? (
            <form action={whatsappAboSetzenAction}>
              <SubmitButton pendingText="Setzt…" className={KNOPF}>
                Abo setzen
              </SubmitButton>
            </form>
          ) : null}
        </Block>

        <Block
          nummer={4}
          titel="Vorlagen"
          ton={vorlagenTon}
          stand={!lage.vorlagen ? "WABA-ID fehlt" : !lage.vorlagen.ok ? "Meta antwortet nicht" : freigegeben.length > 0 ? `${freigegeben.length} von 2 freigegeben` : "keine freigegeben"}
        >
          {vorlagen.length > 0 ? (
            <ul className="space-y-1">
              {vorlagen.map((v) => (
                <li key={v.name}>
                  <code className="font-mono text-[12.5px] text-ink">{v.name}</code>{" "}
                  {v.stand ? (
                    <>
                      <span className={tonKlasse(v.stand.status === "APPROVED" ? "gut" : v.stand.status === "REJECTED" ? "schlecht" : "warn")}>
                        {v.stand.status ?? "?"}
                      </span>
                      {v.stand.category ? <span> · {v.stand.category}</span> : null}
                      {v.stand.category === "MARKETING" ? <span className="text-faint"> (0.049 € statt 0.0142 € je Vorlage)</span> : null}
                      {v.stand.rejected_reason && v.stand.rejected_reason !== "NONE" ? <span> · Grund: {v.stand.rejected_reason}</span> : null}
                    </>
                  ) : (
                    <span className="text-faint">noch nicht eingereicht</span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <MetaFehler abruf={lage.vorlagen} />
          {lage.vorlagen?.ok && fehlend.length > 0 ? (
            <form action={whatsappVorlagenEinreichenAction}>
              <SubmitButton pendingText="Reicht ein…" className={KNOPF}>
                Vorlagen einreichen
              </SubmitButton>
            </form>
          ) : null}
          <p className="text-[12.5px] text-faint">
            Die lange zeigt den Anfang der Nachricht, die kurze ist der Rückfall ohne Vorschau. Der Text steht in lib/whatsappVorlage.ts.
          </p>
        </Block>

        <Block
          nummer={5}
          titel="Test an mich"
          ton={lage.eigene.to ? "gut" : undefined}
          stand={lage.eigene.to ? (fenster ? "verknüpft · Fenster offen" : "verknüpft · Fenster zu") : "nicht verknüpft"}
        >
          {lage.eigene.to ? (
            <>
              <p>
                Deine letzte Nachricht an die Coach-Nummer: {wann(lage.eigene.letzteEingehende)}.{" "}
                {fenster
                  ? "Das 24-Stunden-Fenster ist offen — der Coach schreibt dir frei."
                  : "Das Fenster ist zu — der Coach schreibt dir mit einer Vorlage."}
                {lage.eigene.ausstehend.length > 0 ? ` ${lage.eigene.ausstehend.length} Nachricht(en) warten auf ein Antippen.` : ""}
              </p>
              {lage.eigene.letzterFehler ? (
                <p className="text-rose-700 dark:text-rose-300">
                  Letzte Absage von Meta ({wann(lage.eigene.letzterFehler.am)}): {lage.eigene.letzterFehler.code ?? "?"} — {lage.eigene.letzterFehler.titel}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <form action={whatsappTestAction}>
                  <input type="hidden" name="art" value="normal" />
                  <SubmitButton pendingText="Sendet…" className={KNOPF}>
                    Nachricht an mich
                  </SubmitButton>
                </form>
                <form action={whatsappTestAction}>
                  <input type="hidden" name="art" value="vorlage" />
                  <SubmitButton pendingText="Sendet…" className={KNOPF}>
                    Vorlage an mich
                  </SubmitButton>
                </form>
              </div>
            </>
          ) : (
            <p>
              Verknüpfe zuerst dein eigenes WhatsApp im{" "}
              <Link href="/coach" className="text-ink underline decoration-hairline underline-offset-[3px]">
                Coach-Chat
              </Link>{" "}
              (Schritt 12). Vor der Freigabe geht das nur für Admins.
            </p>
          )}
        </Block>
      </div>
    </div>
  );
}
