// /admin/marketing/team — die zehn Rollen: was sie tun, wie frei sie sind, was sie zuletzt getan haben.
//
// Der Autonomie-Regler gehört dir allein (lib/marketing/einstellungen.ts).
// Das System schlägt einen Aufstieg vor, wenn eine Rolle 20 Vorschläge in
// Folge ohne Änderung durchgebracht hat — den Aufstieg selbst machst du.

import { and, desc, gte, inArray, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiUsage, marketingAktionen, marketingLaeufe } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { rolleJetztAction, setzeRolleAction } from "@/lib/marketing/adminActions";
import { ladeEinstellungen, MOTOR_TEXT, NUR_APP, STUFEN_TEXT, type Motor, type Stufe } from "@/lib/marketing/einstellungen";
import { monatsAnfang, MARKETING_LABEL_PRAEFIX } from "@/lib/marketing/kennzahlenLaden";
import { ROLLEN } from "@/lib/marketing/rollen";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import { PLAN } from "@/lib/marketing/takt";
import SubmitButton from "@/components/SubmitButton";
import { Karte, Kopf, Meldungen, StatusChip } from "@/components/marketing/Teile";

export const metadata = { title: "Team · Marketing" };
// 800 (Pro-Tarif): ein Lauf mit dem echten Modell dauerte bis 273 s (09.10.2026).
export const maxDuration = 800;

/** Wie viele Vorschläge in Folge (die jüngsten zuerst) du ohne Änderung freigegeben hast. */
function serieOhneAenderung(zeilen: { status: string; entschiedenVon: string | null; aenderungswunsch: string | null }[]): number {
  let n = 0;
  for (const z of zeilen) {
    if (z.entschiedenVon !== "du") continue;
    if (z.status === "abgelehnt" || z.aenderungswunsch) break;
    if (z.status === "ausgefuehrt" || z.status === "freigegeben") n++;
  }
  return n;
}

export default async function Team({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const jetzt = new Date();
  const [offen, e, laeufe, kosten, aktionen] = await Promise.all([
    offeneFreigaben(),
    ladeEinstellungen(),
    db.select().from(marketingLaeufe).orderBy(desc(marketingLaeufe.startAm)).limit(150),
    db
      .select({ label: apiUsage.label, usd: sql<number>`coalesce(sum(${apiUsage.costUsd}), 0)` })
      .from(apiUsage)
      .where(and(like(apiUsage.label, `${MARKETING_LABEL_PRAEFIX}%`), gte(apiUsage.createdAt, monatsAnfang(jetzt))))
      .groupBy(apiUsage.label),
    db
      .select({ rolle: marketingAktionen.rolle, status: marketingAktionen.status, entschiedenVon: marketingAktionen.entschiedenVon, aenderungswunsch: marketingAktionen.aenderungswunsch })
      .from(marketingAktionen)
      .where(inArray(marketingAktionen.status, ["ausgefuehrt", "freigegeben", "abgelehnt", "rueckgaengig"]))
      .orderBy(desc(marketingAktionen.updatedAt))
      .limit(500),
  ]);
  const kostenVon = new Map(kosten.map((k) => [k.label.slice(MARKETING_LABEL_PRAEFIX.length), Number(k.usd)]));
  const tage = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf titel="Team" unter="Zehn Rollen. Was eine Rolle darf, bestimmen ihre Stufe und der Aktionskatalog im Code — nie ihr Prompt." aktiv="team" offen={offen} />
      <Meldungen meldung={meldung} fehler={fehler} />
      <div className="space-y-4">
        {ROLLEN.map((r) => {
          const eigene = laeufe.filter((l) => l.rolle === r.id).slice(0, 3);
          const stufe = e.autonomie[r.id];
          const serie = serieOhneAenderung(aktionen.filter((a) => a.rolle === r.id));
          const plan = PLAN[r.id];
          const motor = e.motor[r.id];
          return (
            <Karte
              key={r.id}
              id={`rolle-${r.id}`}
              titel={
                <>
                  {r.name} <span className="ml-1 text-[12.5px] font-normal text-muted">{r.kurz}</span>
                </>
              }
              rechts={<span className="tnum text-[12px] text-faint">{(kostenVon.get(r.id) ?? 0).toFixed(3)} $ diesen Monat</span>}
            >
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                <div className="space-y-1 text-[12.5px] leading-relaxed text-muted">
                  <p>
                    <span className="text-ink">Takt:</span>{" "}
                    {motor === "abo" ? (
                      "nach dem Zeitplan deiner Claude-Code-Routine (claude.ai/code/routines)"
                    ) : (
                      <>
                        {r.taktText}
                        {plan.tage.length ? ` (${plan.tage.map((t) => tage[t]).join(", ")} ab ${plan.abStunde} Uhr)` : ""}
                      </>
                    )}
                  </p>
                  <p>
                    <span className="text-ink">Motor:</span> {MOTOR_TEXT[motor]}
                  </p>
                  <p>
                    <span className="text-ink">Gemessen an:</span> {r.kennzahl}
                  </p>
                  {r.braucht && (
                    <p>
                      <span className="text-ink">Braucht:</span> {r.braucht === "google-ads" ? "Google Ads" : r.braucht === "meta" ? "Meta-Werbekonto" : r.braucht}
                    </p>
                  )}
                  {serie >= 20 && stufe < 3 && (
                    <p className="text-emerald-700 dark:text-emerald-400">
                      {serie} Vorschläge in Folge ohne Änderung freigegeben — ein Aufstieg auf Stufe {stufe + 1} wäre vertretbar.
                    </p>
                  )}
                </div>
                {r.id !== "recht" ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <form action={setzeRolleAction} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="rolle" value={r.id} />
                      <label className="block text-[12px] text-muted">
                        Stufe
                        <select name="stufe" defaultValue={String(stufe)} className="feld-klein mt-1 block">
                          {([0, 1, 2, 3] as Stufe[]).map((s) => (
                            <option key={s} value={s}>
                              {s} · {STUFEN_TEXT[s].name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!NUR_APP.includes(r.id) && (
                        <label className="block text-[12px] text-muted">
                          Motor
                          <select name="motor" defaultValue={motor} className="feld-klein mt-1 block">
                            {(["app", "abo"] as Motor[]).map((m) => (
                              <option key={m} value={m}>
                                {MOTOR_TEXT[m]}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="flex items-center gap-1.5 pb-2 text-[12.5px] text-muted">
                        <input type="checkbox" name="aktiv" defaultChecked={e.rollenAktiv[r.id]} className="h-4 w-4 accent-[var(--brand-fill)]" />
                        aktiv
                      </label>
                      <SubmitButton pendingText="…" className="knopf-zweit-klein">
                        Speichern
                      </SubmitButton>
                    </form>
                    {motor === "abo" ? (
                      <a href="https://claude.ai/code/routines" target="_blank" rel="noreferrer" className="knopf-zweit-klein">
                        Routine öffnen
                      </a>
                    ) : (
                      <form action={rolleJetztAction}>
                        <input type="hidden" name="rolle" value={r.id} />
                        <SubmitButton pendingText="Läuft (bis 2 Min.) …" className="knopf-zweit-klein">
                          Jetzt laufen lassen
                        </SubmitButton>
                      </form>
                    )}
                  </div>
                ) : (
                  <p className="max-w-[16rem] text-[12.5px] text-muted">Prüft jeden Text vor dem Hinausgehen. Berichtet an dich, nicht an den CMO.</p>
                )}
              </div>
              {eigene.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-hairline pt-3">
                  {eigene.map((l) => (
                    <li key={l.id} className="text-[12.5px] leading-relaxed">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip status={l.status} />
                        <span className="text-faint">
                          {zeit(l.startAm)} · {l.anlass === "abo" ? "Claude Code (Abo)" : l.anlass} · {l.anlass === "abo" ? "über dein Abo" : `${l.kostenUsd.toFixed(3)} $`}
                        </span>
                      </div>
                      {l.zusammenfassung && <p className="mt-1 whitespace-pre-wrap text-ink">{l.zusammenfassung.slice(0, 900)}</p>}
                      {l.fehler && <p className="mt-1 text-rose-700 dark:text-rose-400">{l.fehler}</p>}
                      {Array.isArray(l.schritte) && (l.schritte as unknown[]).length > 0 && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-muted hover:text-ink">{(l.schritte as unknown[]).length} Werkzeugaufrufe</summary>
                          <ul className="mt-1 space-y-1 text-[12px] text-muted">
                            {(l.schritte as { werkzeug: string; eingabe: string; ergebnis: string }[]).map((s, i) => (
                              <li key={i}>
                                <span className="font-mono text-ink">{s.werkzeug}</span> {s.eingabe.slice(0, 160)} → {s.ergebnis.slice(0, 240)}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Karte>
          );
        })}
      </div>
    </div>
  );
}
