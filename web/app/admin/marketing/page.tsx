// /admin/marketing — die Übersicht der Marketing-Zentrale (AUFTRAG-MARKETING-AGENTUR.md).
//
// Oben die Bilanz des Monats, wie sie die Selbstfinanzierungs-Regel sieht:
// Rohertrag aus geworbenen Abos − Werbung − Agenten. Darunter das Budget,
// das die Leitplanken erlauben, die Kanäle mit Spannbreite und die Kohorten.
// Alle Zahlen kommen aus lib/marketing/kennzahlen.ts — dieselben, die die
// Rollen sehen.

import Link from "next/link";
import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { RECHT_AUSFALL_STUNDEN, RECHT_FENSTER_TEXT } from "@/lib/marketing/rechtFenster";
import { KANAL_NAMEN, type Kanal } from "@/lib/marketing/herkunft";
import { chf, prozent, SICHERHEIT_TEXT } from "@/lib/marketing/kennzahlen";
import { ladeLagebild } from "@/lib/marketing/lauf";
import { letzterTakt } from "@/lib/marketing/takt";
import { taktJetztAction } from "@/lib/marketing/adminActions";
import { verbindungen } from "@/lib/marketing/zugaenge";
import { Hinweis } from "@/components/dashboard/Bausteine";
import SubmitButton from "@/components/SubmitButton";
import { Kachel, Karte, Kopf, Leer, Meldungen, TEXTLINK } from "@/components/marketing/Teile";

export const metadata = { title: "Marketing" };
export const maxDuration = 300;

const kanalName = (k: string) => KANAL_NAMEN[k as Kanal] ?? k;

export default async function MarketingUebersicht({ searchParams }: { searchParams: Promise<{ meldung?: string; fehler?: string }> }) {
  await requireAdmin();
  const { meldung, fehler } = await searchParams;
  const [lage, takt, v, [{ n: offen }], [{ n: beiRecht }], wartendAufVerbindung] = await Promise.all([
    ladeLagebild(),
    letzterTakt(),
    verbindungen(),
    db.select({ n: count() }).from(marketingAktionen).where(eq(marketingAktionen.status, "wartet")),
    db.select({ n: count() }).from(marketingAktionen).where(eq(marketingAktionen.status, "pruefung")),
    db
      .select({ wartetAuf: sql<string>`${marketingAktionen.ergebnis} ->> 'wartetAuf'` })
      .from(marketingAktionen)
      .where(and(eq(marketingAktionen.status, "freigegeben"), sql`${marketingAktionen.ergebnis} ? 'wartetAuf'`)),
  ]);
  const e = lage.einst;
  const b = lage.uebersicht.monat.bilanz;
  const kanaele = lage.uebersicht.tage30.kanaele;
  const kohorten = lage.uebersicht.kohorten.filter((k) => k.kostenRappen > 0 || k.registrierungen > 0).slice(0, 8);
  const agentenAnteil = e.agentenBudgetUsd > 0 ? lage.uebersicht.agentenMonatUsd / e.agentenBudgetUsd : null;
  const hinweise: { art: "info" | "warnung" | "gefahr"; text: string }[] = [];
  if (!e.aktiv) hinweise.push({ art: "gefahr", text: "Die Marketing-Zentrale ist ausgeschaltet — keine Rolle läuft, nichts wird ausgeführt." });
  if (!e.werbungFreigegeben) hinweise.push({ art: "info", text: "Bezahlte Werbung ist nicht freigegeben. Das Team arbeitet organisch (SEO, Instagram, Empfehlungen, Runclubs)." });
  if (!lage.kapazitaet.ok) hinweise.push({ art: "warnung", text: `Kein Wachstum möglich: ${lage.kapazitaet.grund}.` });
  if (Number(beiRecht) > 0) {
    const n = Number(beiRecht);
    hinweise.push({
      art: "info",
      text: `${n === 1 ? "Ein Vorschlag wartet" : `${n} Vorschläge warten`} auf Marke & Recht${
        e.motor.recht === "abo"
          ? ` — die Routine prüft stündlich ${RECHT_FENSTER_TEXT}. Prüft sie ${RECHT_AUSFALL_STUNDEN} Stunden in diesem Fenster nicht, ${n === 1 ? "kommt er" : "kommen sie"} trotzdem zu dir`
          : " — Marke & Recht läuft wieder in der App und holt die Prüfung im nächsten Takt nach"
      }. Entscheiden kannst du schon jetzt unter Freigaben.`,
    });
  }
  if (wartendAufVerbindung.length) {
    // Nur der Name der Plattform — der Zusatz („Repo fehlt …“) steht auf der Freigaben-Seite.
    const wo = [...new Set(wartendAufVerbindung.map((w) => w.wartetAuf.split(" (")[0]))].join(" und ");
    const eine = wartendAufVerbindung.length === 1;
    hinweise.push({
      art: "warnung",
      text: `${eine ? "Eine freigegebene Aktion wartet" : `${wartendAufVerbindung.length} freigegebene Aktionen warten`} auf die Verbindung zu ${wo} — ${eine ? "sie geht" : "sie gehen"} von selbst hinaus, sobald die Verbindung unter Einstellungen steht.`,
    });
  }
  if (!v.google.verbunden && !v.meta.verbunden && !v.github.verbunden) hinweise.push({ art: "warnung", text: "Noch keine Plattform verbunden — die Rollen können nur vorschlagen, was du von Hand umsetzt." });

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf
        titel="Marketing"
        unter="Ein Team aus KI-Rollen, das Sniixx vermarktet und sich über Abos selbst tragen soll. Die Zahlen rechnet der Code; die Rollen schlagen vor, du entscheidest im Rahmen ihrer Stufe."
        aktiv=""
        offen={Number(offen)}
      />
      <Meldungen meldung={meldung} fehler={fehler} />
      {hinweise.map((h) => (
        <Hinweis key={h.text} art={h.art}>
          {h.text}
        </Hinweis>
      ))}

      <section aria-label="Bilanz" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Kachel label="Ergebnis der Werbung (Monat)" wert={chf(b.ergebnisBezahltRappen)} unter="Rohertrag aus Werbung − Werbung − Agenten" />
        <Kachel label="Rohertrag aus Werbung" wert={chf(b.rohertragBezahltRappen)} unter={`gesamt ${chf(b.rohertragRappen)} · ${b.neueAbos} neue Abos`} />
        <Kachel label="Werbekosten (Monat)" wert={chf(b.werbekostenRappen)} unter={`Budget ${chf(lage.budget.budgetRappen)}`} meter={lage.budget.budgetRappen > 0 ? b.werbekostenRappen / lage.budget.budgetRappen : null} />
        <Kachel
          label="Agentenkosten (Monat)"
          wert={`${lage.uebersicht.agentenMonatUsd.toFixed(2)} $`}
          unter={`von ${e.agentenBudgetUsd} $ · ${chf(b.agentenkostenRappen)}`}
          meter={agentenAnteil}
        />
      </section>
      <p className="-mt-2 text-right">
        <Link href="/admin/marketing/finanzen" className={TEXTLINK}>
          Alle Einnahmen und Kosten einzeln → Finanzen
        </Link>
      </p>

      <Karte titel="Werbebudget nach den Leitplanken" id="budget">
        <p className="tnum text-[22px] font-bold text-ink">{chf(lage.budget.budgetRappen)} pro Monat</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Stufe „{lage.budget.stufe}“ — {lage.budget.grund}. Regel: Startbudget {e.startbudgetChf} CHF, plus {Math.round(e.reinvestQuote * 100)} % des Rohertrags aus Werbung der letzten 90 Tage,
          sobald eine Kohorte in {e.rueckzahlTage} Tagen zurückgezahlt hat; höchstens {e.deckelMonatChf} CHF.
        </p>
      </Karte>

      <Karte titel="Kanäle, letzte 30 Tage" id="kanaele" rechts={<span className="text-[12px] text-faint">Quoten mit 95-%-Spanne</span>}>
        {kanaele.length === 0 ? (
          <Leer>Noch keine Registrierung mit gemessener Herkunft und keine Werbekosten. Die Messung läuft seit dem Deploy dieser Version.</Leer>
        ) : (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-[13px]">
              <thead className="text-[12px] text-muted">
                <tr>
                  <th className="px-1 py-1.5 font-medium">Kanal</th>
                  <th className="px-1 py-1.5 font-medium">Reg.</th>
                  <th className="px-1 py-1.5 font-medium">Eingerichtet</th>
                  <th className="px-1 py-1.5 font-medium">Zahlend</th>
                  <th className="px-1 py-1.5 font-medium">Rohertrag</th>
                  <th className="px-1 py-1.5 font-medium">Kosten</th>
                  <th className="px-1 py-1.5 font-medium">CAC</th>
                  <th className="px-1 py-1.5 font-medium">Sicherheit</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {kanaele.map((z) => (
                  <tr key={z.kanal} className="border-t border-hairline">
                    <td className="px-1 py-1.5 text-ink">
                      {kanalName(z.kanal)}
                      {z.bezahlt && <span className="ml-1 text-[11px] text-faint">bezahlt</span>}
                    </td>
                    <td className="px-1 py-1.5">{z.registrierungen}</td>
                    <td className="px-1 py-1.5">{z.einrichtungen} <span className="text-faint">({prozent(z.einrichtungsQuote?.anteil)})</span></td>
                    <td className="px-1 py-1.5">
                      {z.zahlende} <span className="text-faint">({prozent(z.aboQuote?.anteil)}; {prozent(z.aboQuote?.unten)}–{prozent(z.aboQuote?.oben)})</span>
                    </td>
                    <td className="px-1 py-1.5">{chf(z.rohertragRappen)}</td>
                    <td className="px-1 py-1.5">{z.kostenRappen ? chf(z.kostenRappen) : "–"}</td>
                    <td className="px-1 py-1.5">{z.cacRappen != null ? chf(z.cacRappen) : "–"}</td>
                    <td className="px-1 py-1.5 text-[12px] text-muted">{SICHERHEIT_TEXT[z.sicherheit]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Karte>

      <Karte titel="Kohorten der bezahlten Kanäle" id="kohorten" rechts={<span className="text-[12px] text-faint">ROAS auf Rohertrag nach 7 / 30 / 90 Tagen</span>}>
        {kohorten.length === 0 ? (
          <Leer>Noch keine Kohorte mit Werbekosten. Sie entsteht mit der ersten bezahlten Kampagne.</Leer>
        ) : (
          <ul className="tnum divide-y divide-hairline text-[13px]">
            {kohorten.map((k) => (
              <li key={`${k.monat}${k.kanal}`} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                <span className="text-ink">
                  {k.monat} · {kanalName(k.kanal)}
                </span>
                <span className="text-muted">
                  {chf(k.kostenRappen)} · {k.registrierungen} Reg. · {[k.roas7, k.roas30, k.roas90].map((x) => (x == null ? "–" : x.toFixed(2))).join(" / ")} ·{" "}
                  {k.rueckzahlTage != null ? `zurückgezahlt nach ${k.rueckzahlTage} Tagen` : "noch nicht zurückgezahlt"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Karte>

      <div className="grid gap-5 sm:grid-cols-2">
        <Karte titel="Verbindungen" id="verbindungen" rechts={<Link href="/admin/marketing/einstellungen" className={TEXTLINK}>Einstellungen</Link>}>
          <ul className="space-y-1 text-[13px]">
            <li>Google (Ads, Search Console): {v.google.verbunden ? <span className="text-emerald-700 dark:text-emerald-400">verbunden</span> : <span className="text-muted">nicht verbunden</span>}</li>
            <li>Meta (Werbung, Instagram): {v.meta.verbunden ? <span className="text-emerald-700 dark:text-emerald-400">verbunden</span> : <span className="text-muted">nicht verbunden</span>}</li>
            <li>GitHub (Wissensartikel): {v.github.verbunden ? <span className="text-emerald-700 dark:text-emerald-400">verbunden</span> : <span className="text-muted">nicht verbunden</span>}</li>
            <li>Modell-Gesamtbudget: {Math.round(lage.modellAnteil * 100)} % verbraucht</li>
          </ul>
        </Karte>
        <Karte
          titel="Letzter Takt"
          id="takt"
          rechts={
            <form action={taktJetztAction}>
              <SubmitButton pendingText="Läuft …" className="knopf-zweit-klein">
                Jetzt (ohne Rollen)
              </SubmitButton>
            </form>
          }
        >
          {!takt ? (
            <Leer>Noch kein Takt gelaufen. Der Takt läuft stündlich (Vercel-Cron /api/cron/marketing).</Leer>
          ) : (
            <div className="space-y-1.5 text-[13px]">
              <p className="text-muted">
                {new Date(takt.am).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })} · {Math.round(takt.dauerMs / 1000)} s{takt.aus ? ` · ${takt.aus}` : ""}
              </p>
              <ul className="space-y-0.5">
                {takt.schritte.map((s, i) => (
                  <li key={i} className={s.ok ? "text-ink" : "text-rose-700 dark:text-rose-400"}>
                    {s.schritt}: {s.text}
                  </li>
                ))}
                {takt.laeufe.map((l, i) => (
                  <li key={`l${i}`} className="text-muted">
                    {l.rolle}: {l.status} ({l.kostenUsd.toFixed(3)} $)
                  </li>
                ))}
                {takt.notbremsen.map((n) => (
                  <li key={n} className="text-rose-700 dark:text-rose-400">
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Karte>
      </div>
    </div>
  );
}
