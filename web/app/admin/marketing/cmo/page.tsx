// /admin/marketing/cmo — „Frag den CMO“: Fragen stellen, Vorgaben geben.
//
// Der CMO antwortet aus derselben Lage wie in seinem Takt (Zahlen, Wissen,
// was das Team getan hat). Eine Anweisung von dir („kein TikTok“, „Fokus
// Hyrox“) hält er als Vorgabe fest — sie gilt dann für alle Rollen. Was er
// dabei vorschlägt, landet wie jeder Vorschlag in den Freigaben.

import { asc } from "drizzle-orm";
import { db } from "@/db";
import { marketingNachrichten } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { cmoFrageAction } from "@/lib/marketing/adminActions";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import SubmitButton from "@/components/SubmitButton";
import { Karte, Kopf, Leer, Meldungen } from "@/components/marketing/Teile";

export const metadata = { title: "Frag den CMO · Marketing" };
// 800 (Pro-Tarif): ein Lauf mit dem echten Modell dauerte bis 273 s (09.10.2026).
export const maxDuration = 800;

export default async function FragDenCmo({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const [offen, verlauf] = await Promise.all([offeneFreigaben(), db.select().from(marketingNachrichten).orderBy(asc(marketingNachrichten.createdAt)).limit(200)]);
  return (
    <div className="mx-auto w-full max-w-[48rem] space-y-5">
      <Kopf titel="Frag den CMO" unter="Fragen zur Lage, Gründe für eine Entscheidung, oder eine Vorgabe für das ganze Team." aktiv="cmo" offen={offen} />
      <Meldungen meldung={meldung} fehler={fehler} />
      <Karte titel="Gespräch" id="gespraech">
        {verlauf.length === 0 ? (
          <Leer>Noch nichts gefragt. Beispiele: „Wie steht es?“, „Warum ist Meta pausiert?“, „Im November Fokus auf Hyrox, kein TikTok.“</Leer>
        ) : (
          <ul className="space-y-3">
            {verlauf.map((m) => (
              <li key={m.id} className={m.von === "du" ? "ml-8 rounded-[10px] bg-surface-2 px-3 py-2" : "mr-8"}>
                <p className="text-[12px] text-faint">
                  {m.von === "du" ? "Du" : "CMO"} · {zeit(m.createdAt)}
                </p>
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink">{m.text}</p>
              </li>
            ))}
          </ul>
        )}
        <div id="ende" />
        <form action={cmoFrageAction} className="mt-4 space-y-2">
          <textarea name="text" required rows={3} maxLength={3000} className="feld min-h-[5rem] w-full py-2" placeholder="Deine Frage oder Vorgabe …" />
          <SubmitButton pendingText="Der CMO denkt nach (bis 2 Min.) …" className="knopf">
            Senden
          </SubmitButton>
        </form>
      </Karte>
    </div>
  );
}
