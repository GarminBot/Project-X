// /admin/marketing/freigaben — was auf dein Ja wartet, was schiefging, was zuletzt passierte.
//
// Jeder wartende Vorschlag zeigt sich so, wie er hinausginge (Vorschau), mit
// Begründung, Erwartung und dem Befund von Marke & Recht. Ja führt sofort aus
// (oder zum geplanten Zeitpunkt), Nein lehnt ab, „ändern“ schickt deinen
// Wunsch an die Rolle zurück — sie nimmt ihn im nächsten Lauf auf.

import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { entscheideAction, rueckgaengigAction, vonHandErledigtAction } from "@/lib/marketing/adminActions";
import { ROLLE_VON, type RolleId } from "@/lib/marketing/rollen";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import { WARTEN_AUF_VERBINDUNG_TAGE, type WarteAufVerbindung } from "@/lib/marketing/aktionenRepo";
import SubmitButton from "@/components/SubmitButton";
import Vorschau from "@/components/marketing/Vorschau";
import { Karte, Kopf, Leer, Meldungen, StatusChip } from "@/components/marketing/Teile";

export const metadata = { title: "Freigaben · Marketing" };
export const maxDuration = 300;

type Zeile = typeof marketingAktionen.$inferSelect;

function Pruefung({ p }: { p: unknown }) {
  const x = p as {
    urteil?: string;
    befunde?: { regel: string; stelle: string }[];
    zweiteMeinung?: { urteil: string; gruende: string[]; aenderung: string } | null;
    eigeneBilder?: number;
  } | null;
  if (!x) return null;
  return (
    <div className="text-[12.5px] leading-relaxed text-muted">
      {x.eigeneBilder ? (
        <p className="mb-1 text-ink">
          {x.eigeneBilder === 1 ? "Eine Folie ist" : `${x.eigeneBilder} Folien sind`} selbst gestaltet (Claude Code). Den Text im Bild liest der Code nicht — nur Titel und Text der Folie. Bitte die Bilder selbst ansehen.
        </p>
      ) : null}
      <span className="font-semibold text-ink">Marke &amp; Recht:</span> Code {x.urteil === "freigeben" ? "ok" : x.urteil}
      {x.befunde?.length ? ` — ${x.befunde.map((b) => `${b.regel}${b.stelle ? ` („${b.stelle}“)` : ""}`).join("; ")}` : ""}
      {x.zweiteMeinung && (
        <>
          {" "}
          · zweite Meinung <span className={x.zweiteMeinung.urteil === "freigeben" ? "text-emerald-700 dark:text-emerald-400" : "text-ink"}>{x.zweiteMeinung.urteil}</span>
          {x.zweiteMeinung.gruende.length ? ` — ${x.zweiteMeinung.gruende.join("; ")}` : ""}
          {x.zweiteMeinung.aenderung ? ` Vorschlag: ${x.zweiteMeinung.aenderung}` : ""}
        </>
      )}
    </div>
  );
}

/** Freigegeben, aber der Zugang fehlt noch — dann steht im Ergebnis, worauf sie wartet. */
function wartetAuf(a: Zeile): WarteAufVerbindung | null {
  const e = a.ergebnis as Partial<WarteAufVerbindung> | null;
  return a.status === "freigegeben" && e?.wartetAuf && e.seit ? (e as WarteAufVerbindung) : null;
}

const rolleName = (r: string) => ROLLE_VON[r as RolleId]?.name ?? (r === "notbremse" ? "Notbremse (Code)" : r);

function Wartend({ a }: { a: Zeile }) {
  return (
    <article id={a.id} className="scroll-mt-20 space-y-3 border-t border-hairline pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[14.5px] font-semibold text-ink">{a.titel}</h3>
        <span className="text-[12px] text-faint">
          {rolleName(a.rolle)} · Stufe {a.stufe}
          {a.stufe === 4 ? " (immer dein Ja)" : ""} · verfällt {zeit(a.faelligBis)}
        </span>
      </div>
      <Vorschau typ={a.typ} nutzlast={a.nutzlast as Record<string, unknown>} />
      <p className="text-[13px] leading-relaxed text-ink">
        <span className="font-semibold">Warum:</span> {a.begruendung}
      </p>
      {a.erwartung && (
        <p className="text-[13px] leading-relaxed text-muted">
          <span className="font-semibold text-ink">Erwartung:</span> {a.erwartung}
        </p>
      )}
      <Pruefung p={a.pruefung} />
      <div className="flex flex-wrap items-start gap-2">
        <form action={entscheideAction}>
          <input type="hidden" name="id" value={a.id} />
          <input type="hidden" name="entscheid" value="ja" />
          <SubmitButton pendingText="Wird ausgeführt …" className="knopf-klein">
            {a.typ.startsWith("aufgabe.") ? "Ja, übernehme ich" : "Ja, freigeben"}
          </SubmitButton>
        </form>
        <form action={entscheideAction}>
          <input type="hidden" name="id" value={a.id} />
          <input type="hidden" name="entscheid" value="nein" />
          <SubmitButton pendingText="…" className="knopf-zweit-klein">
            Nein
          </SubmitButton>
        </form>
        <details className="min-w-[16rem] flex-1">
          <summary className="knopf-zweit-klein cursor-pointer list-none">Ändern …</summary>
          <form action={entscheideAction} className="mt-2 space-y-2">
            <input type="hidden" name="id" value={a.id} />
            <input type="hidden" name="entscheid" value="aendern" />
            <textarea name="wunsch" required rows={3} maxLength={2000} placeholder="Was soll die Rolle anders machen?" className="feld min-h-[5rem] w-full py-2" />
            <SubmitButton pendingText="…" className="knopf-zweit-klein">
              Zurück an die Rolle
            </SubmitButton>
          </form>
        </details>
      </div>
    </article>
  );
}

export default async function Freigaben({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const [offen, wartend, fehlgeschlagen, zuletzt, blockiert] = await Promise.all([
    offeneFreigaben(),
    db.select().from(marketingAktionen).where(inArray(marketingAktionen.status, ["wartet"])).orderBy(desc(marketingAktionen.createdAt)).limit(40),
    db.select().from(marketingAktionen).where(inArray(marketingAktionen.status, ["fehlgeschlagen"])).orderBy(desc(marketingAktionen.updatedAt)).limit(15),
    db
      .select()
      .from(marketingAktionen)
      .where(inArray(marketingAktionen.status, ["ausgefuehrt", "freigegeben", "ausfuehrung", "abgelehnt", "verfallen", "rueckgaengig"]))
      .orderBy(desc(marketingAktionen.updatedAt))
      .limit(25),
    db.select().from(marketingAktionen).where(inArray(marketingAktionen.status, ["blockiert"])).orderBy(desc(marketingAktionen.createdAt)).limit(10),
  ]);
  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf titel="Freigaben" unter="Schweigen heisst Nein: was du nicht beantwortest, verfällt nach der eingestellten Frist." aktiv="freigaben" offen={offen} />
      <Meldungen meldung={meldung} fehler={fehler} />

      <Karte titel={`Wartet auf dich (${wartend.length})`} id="wartet">
        {wartend.length === 0 ? <Leer>Nichts offen.</Leer> : <div className="space-y-4">{wartend.map((a) => <Wartend key={a.id} a={a} />)}</div>}
      </Karte>

      {fehlgeschlagen.length > 0 && (
        <Karte titel="Fehlgeschlagen" id="fehlgeschlagen">
          <div className="space-y-4">
            {fehlgeschlagen.map((a) => (
              <article key={a.id} id={a.id} className="space-y-2 border-t border-hairline pt-3 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-ink">{a.titel}</h3>
                  <StatusChip status={a.status} />
                </div>
                <p className="text-[13px] text-rose-700 dark:text-rose-400">{(a.ergebnis as { fehler?: string } | null)?.fehler ?? "unbekannter Fehler"}</p>
                {(a.typ === "instagram.beitrag" || a.typ === "website.artikel") && (
                  <>
                    <p className="text-[12.5px] text-muted">Ohne Verbindung kannst du ihn von Hand veröffentlichen (Bilder: rechte Maustaste → speichern) und hier abschliessen.</p>
                    <Vorschau typ={a.typ} nutzlast={a.nutzlast as Record<string, unknown>} />
                    <form action={vonHandErledigtAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <SubmitButton pendingText="…" className="knopf-zweit-klein">
                        Von Hand veröffentlicht
                      </SubmitButton>
                    </form>
                  </>
                )}
              </article>
            ))}
          </div>
        </Karte>
      )}

      <Karte titel="Zuletzt" id="zuletzt">
        {zuletzt.length === 0 ? (
          <Leer>Noch keine entschiedene Aktion.</Leer>
        ) : (
          <ul className="divide-y divide-hairline text-[13px]">
            {zuletzt.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 flex-1 text-ink">
                  {a.titel}
                  <span className="ml-2 text-[12px] text-faint">
                    {rolleName(a.rolle)} · {a.entschiedenVon === "du" ? "von dir" : a.entschiedenVon?.startsWith("rolle:") ? "im Rahmen der Stufe" : a.entschiedenVon ?? ""} · {zeit(a.updatedAt)}
                  </span>
                  {a.aenderungswunsch && <span className="block text-[12px] text-muted">Dein Wunsch: „{a.aenderungswunsch}“</span>}
                  {wartetAuf(a) && (
                    <span className="block text-[12px] text-muted">
                      {wartetAuf(a)!.wartetAuf} ist noch nicht verbunden — geht von selbst hinaus, sobald die Verbindung steht (spätestens bis{" "}
                      {zeit(new Date(new Date(wartetAuf(a)!.seit).getTime() + WARTEN_AUF_VERBINDUNG_TAGE * 86_400_000))}).{" "}
                      <a href="/admin/marketing/einstellungen" className="underline">
                        Verbinden
                      </a>
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <StatusChip status={wartetAuf(a) ? "wartet-verbindung" : a.status} />
                  {a.status === "ausgefuehrt" && a.rueckgaengig ? (
                    <form action={rueckgaengigAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <SubmitButton pendingText="…" className="knopf-zweit-klein">
                        Rückgängig
                      </SubmitButton>
                    </form>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Karte>

      {blockiert.length > 0 && (
        <Karte titel="Vom Code gestoppt" id="blockiert" rechts={<span className="text-[12px] text-faint">Leitplanken und Marke &amp; Recht — die Rolle hat den Grund bekommen</span>}>
          <ul className="divide-y divide-hairline text-[13px]">
            {blockiert.map((a) => (
              <li key={a.id} className="space-y-1 py-2">
                <p className="text-ink">
                  {a.titel} <span className="text-[12px] text-faint">· {rolleName(a.rolle)} · {zeit(a.createdAt)}</span>
                </p>
                <Pruefung p={a.pruefung} />
              </li>
            ))}
          </ul>
        </Karte>
      )}
    </div>
  );
}
