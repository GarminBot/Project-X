// /admin/marketing/inhalte — der Redaktionskalender: was geplant ist, was draussen ist, wie es läuft.

import { desc, inArray, isNotNull, and } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen, marketingInhalte } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import Vorschau from "@/components/marketing/Vorschau";
import { Karte, Kopf, Leer, StatusChip } from "@/components/marketing/Teile";

export const metadata = { title: "Inhalte · Marketing" };

const INHALT_TYPEN = ["instagram.beitrag", "website.artikel", "meta.anzeige", "google.anzeige", "google.kampagne", "aufgabe.tiktok"];

export default async function Inhalte() {
  await requireAdmin();
  const [offen, geplant, draussen] = await Promise.all([
    offeneFreigaben(),
    db
      .select()
      .from(marketingAktionen)
      .where(and(inArray(marketingAktionen.typ, INHALT_TYPEN), inArray(marketingAktionen.status, ["pruefung", "wartet", "freigegeben"])))
      .orderBy(marketingAktionen.ausfuehrenAb)
      .limit(40),
    db.select().from(marketingInhalte).where(isNotNull(marketingInhalte.veroeffentlichtAm)).orderBy(desc(marketingInhalte.veroeffentlichtAm)).limit(40),
  ]);
  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf titel="Inhalte" unter="Beiträge, Artikel und Anzeigen — vom Vorschlag bis zur gemessenen Leistung." aktiv="inhalte" offen={offen} />
      <Karte titel={`Geplant und vorgeschlagen (${geplant.length})`} id="geplant">
        {geplant.length === 0 ? (
          <Leer>Nichts geplant. Social plant montags, mittwochs und freitags, SEO montags und donnerstags.</Leer>
        ) : (
          <div className="space-y-4">
            {geplant.map((a) => (
              <article key={a.id} className="space-y-2 border-t border-hairline pt-3 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-ink">{a.titel}</h3>
                  <span className="flex items-center gap-2 text-[12px] text-faint">
                    {a.ausfuehrenAb ? `geplant ${zeit(a.ausfuehrenAb)}` : "sofort nach Freigabe"} <StatusChip status={a.status} />
                  </span>
                </div>
                <Vorschau typ={a.typ} nutzlast={a.nutzlast as Record<string, unknown>} />
              </article>
            ))}
          </div>
        )}
      </Karte>
      <Karte titel="Veröffentlicht" id="draussen">
        {draussen.length === 0 ? (
          <Leer>Noch nichts veröffentlicht.</Leer>
        ) : (
          <ul className="divide-y divide-hairline text-[13px]">
            {draussen.map((i) => {
              const l = i.leistung as Record<string, number | string> | null;
              return (
                <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span className="min-w-0 flex-1 text-ink">
                    {i.externeUrl ? (
                      <a href={i.externeUrl} target="_blank" rel="noreferrer" className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
                        {i.titel}
                      </a>
                    ) : (
                      i.titel
                    )}
                    <span className="ml-2 text-[12px] text-faint">
                      {i.art} · {zeit(i.veroeffentlichtAm)}
                    </span>
                  </span>
                  <span className="tnum text-[12.5px] text-muted">
                    {l
                      ? Object.entries(l)
                          .filter(([k]) => k !== "am")
                          .map(([k, v]) => `${k} ${v}`)
                          .join(" · ")
                      : "Leistung noch nicht gemessen"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Karte>
    </div>
  );
}
