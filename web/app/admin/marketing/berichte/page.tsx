// /admin/marketing/berichte — die Berichte des CMO an dich und das Protokoll aller Läufe.

import { and, desc, eq, not, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { marketingLaeufe, marketingWissen } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ROLLE_VON, type RolleId } from "@/lib/marketing/rollen";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import { Karte, Kopf, Leer, StatusChip } from "@/components/marketing/Teile";

export const metadata = { title: "Berichte · Marketing" };

export default async function Berichte() {
  await requireAdmin();
  const [offen, berichte, laeufe] = await Promise.all([
    offeneFreigaben(),
    db.select().from(marketingWissen).where(eq(marketingWissen.art, "bericht")).orderBy(desc(marketingWissen.createdAt)).limit(12),
    // Ohne die „nichts zu prüfen“ der stuendlichen Routine von Marke & Recht —
    // sie sagen nichts und fuellten sonst die 60 Zeilen.
    db
      .select()
      .from(marketingLaeufe)
      .where(not(and(eq(marketingLaeufe.rolle, "recht"), eq(marketingLaeufe.status, "uebersprungen")) as SQL))
      .orderBy(desc(marketingLaeufe.startAm))
      .limit(60),
  ]);
  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf titel="Berichte" unter="Der CMO berichtet jeden Montag — und wenn etwas Wichtiges passiert. Darunter jeder Lauf jeder Rolle." aktiv="berichte" offen={offen} />
      <Karte titel="Berichte des CMO" id="berichte">
        {berichte.length === 0 ? (
          <Leer>Noch kein Bericht. Der erste kommt am nächsten Montag nach dem Start.</Leer>
        ) : (
          <div className="space-y-4">
            {berichte.map((b) => (
              <article key={b.id} className="space-y-1 border-t border-hairline pt-3 first:border-t-0 first:pt-0">
                <h3 className="text-[14.5px] font-semibold text-ink">{b.titel}</h3>
                <p className="text-[12px] text-faint">{zeit(b.createdAt)}</p>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{b.text}</p>
              </article>
            ))}
          </div>
        )}
      </Karte>
      <Karte titel="Protokoll der Läufe" id="laeufe">
        {laeufe.length === 0 ? (
          <Leer>Noch kein Lauf.</Leer>
        ) : (
          <ul className="divide-y divide-hairline text-[12.5px]">
            {laeufe.map((l) => (
              <li key={l.id} className="space-y-1 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{ROLLE_VON[l.rolle as RolleId]?.name ?? l.rolle}</span>
                  <StatusChip status={l.status} />
                  <span className="text-faint">
                    {zeit(l.startAm)} · {l.anlass} · {l.kostenUsd.toFixed(3)} $
                  </span>
                </div>
                {l.zusammenfassung && <p className="whitespace-pre-wrap text-muted">{l.zusammenfassung.slice(0, 600)}</p>}
                {l.fehler && <p className="text-rose-700 dark:text-rose-400">{l.fehler.slice(0, 400)}</p>}
              </li>
            ))}
          </ul>
        )}
      </Karte>
    </div>
  );
}
