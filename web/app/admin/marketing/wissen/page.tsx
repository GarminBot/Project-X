// /admin/marketing/wissen — das gemeinsame Wissen der Firma.
//
// Deine Vorgaben stehen zuoberst und gelten vor allem anderen. Marke,
// belegte Aussagen, Zielgruppen und Konkurrenz pflegst du; Erkenntnisse,
// Experimente, Aufträge und Kreativ-Vorschläge schreiben die Rollen.
// Ausblenden statt löschen: was eine Rolle gelesen hat, bleibt nachvollziehbar.

import { requireAdmin } from "@/lib/auth";
import { wissenAusAction, wissenNeuAction } from "@/lib/marketing/adminActions";
import { offeneFreigaben, zeit } from "@/lib/marketing/seite";
import { ladeWissen, WISSEN_ARTEN, WISSEN_NAMEN, type WissenArt } from "@/lib/marketing/wissen";
import SubmitButton from "@/components/SubmitButton";
import { Karte, Kopf, Leer, Meldungen } from "@/components/marketing/Teile";

export const metadata = { title: "Wissen · Marketing" };

const VON_DIR: WissenArt[] = ["vorgabe", "marke", "aussage", "zielgruppe", "konkurrenz"];

export default async function Wissen({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const [offen, alles] = await Promise.all([offeneFreigaben(), ladeWissen(undefined, true)]);
  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf titel="Wissen" unter="Was jede Rolle vor jeder Arbeit liest. Eine Vorgabe von dir gilt ab dem nächsten Lauf für alle." aktiv="wissen" offen={offen} />
      <Meldungen meldung={meldung} fehler={fehler} />
      <Karte titel="Neuer Eintrag" id="neu">
        <form action={wissenNeuAction} className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <label className="block text-[12.5px] text-muted">
            Art
            <select name="art" defaultValue="vorgabe" className="feld mt-1 block w-full">
              {VON_DIR.map((a) => (
                <option key={a} value={a}>
                  {WISSEN_NAMEN[a]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[12.5px] text-muted">
            Titel
            <input name="titel" required maxLength={160} className="feld mt-1 block w-full" placeholder="z. B. Fokus Hyrox im November" />
          </label>
          <label className="block text-[12.5px] text-muted sm:col-span-2">
            Text
            <textarea name="text" required rows={3} maxLength={8000} className="feld mt-1 block min-h-[5rem] w-full py-2" />
          </label>
          <label className="block text-[12.5px] text-muted">
            Quelle (bei Aussagen Pflicht)
            <input name="quelle" maxLength={300} className="feld mt-1 block w-full" placeholder="z. B. site/content/preise.md" />
          </label>
          <div className="flex items-end">
            <SubmitButton pendingText="…" className="knopf">
              Speichern
            </SubmitButton>
          </div>
        </form>
      </Karte>
      {WISSEN_ARTEN.map((art) => {
        const eintraege = alles.filter((w) => w.art === art);
        return (
          <Karte key={art} id={`art-${art}`} titel={`${WISSEN_NAMEN[art]} (${eintraege.length})`}>
            {eintraege.length === 0 ? (
              <Leer>Keine Einträge.</Leer>
            ) : (
              <ul className="divide-y divide-hairline">
                {eintraege.slice(0, 50).map((w) => (
                  <li key={w.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1 text-[13px] leading-relaxed">
                      <p className="font-semibold text-ink">{w.titel}</p>
                      <p className="whitespace-pre-wrap text-ink">{w.text}</p>
                      <p className="text-[12px] text-faint">
                        {w.von === "du" ? "von dir" : w.von === "saat" ? "Saat" : w.von} · {zeit(w.createdAt)}
                        {w.quelle ? ` · ${w.quelle}` : ""}
                      </p>
                    </div>
                    <form action={wissenAusAction}>
                      <input type="hidden" name="id" value={w.id} />
                      <SubmitButton pendingText="…" className="knopf-zweit-klein">
                        Ausblenden
                      </SubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Karte>
        );
      })}
    </div>
  );
}
