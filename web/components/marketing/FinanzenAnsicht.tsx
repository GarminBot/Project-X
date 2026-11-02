// Die Ansicht von /admin/marketing/finanzen — nur Darstellung: keine
// Datenbank, keine Rechtepruefung. Die Seite (app/admin/marketing/finanzen)
// prueft die Rolle, laedt die Lage und reicht die Server-Aktionen herein; so
// laesst sich die Ansicht im Test mit echten Zahlen rendern
// (tests/finanzenRender.mjs).
//
// Oben die Summen des gewaehlten Zeitraums und die letzten zwoelf Monate,
// darunter jede einzelne Buchung mit Name, Datum und Betrag, und zuletzt die
// eigenen Buchungen (Fixkosten), die keine Schnittstelle kennt. Gerechnet
// wird in lib/finanzen.ts.

import Link from "next/link";
import { PREISE } from "@/lib/abo";
import {
  chfMitVorzeichen,
  datumText,
  eigeneKategorien,
  inChfRappen,
  KATEGORIEN,
  monatKurz,
  originalText,
  RHYTHMUS_TEXT,
  WAEHRUNG_ZEICHEN,
  wirkung,
  zahlText,
  type Buchung,
  type EigenePosten,
  type KategorieSumme,
} from "@/lib/finanzen";
import type { FinanzLage } from "@/lib/finanzenRepo";
import { chf, STRIPE_FIX_RAPPEN, STRIPE_PROZENT } from "@/lib/marketing/kennzahlen";
import { Hinweis } from "@/components/dashboard/Bausteine";
import SubmitButton from "@/components/SubmitButton";
import { Kachel, Karte, Kopf, Leer, Meldungen, TEXTLINK } from "@/components/marketing/Teile";

/** So viele Buchungen zeigt die Liste — alle stehen im CSV. */
const LISTE_MAX = 300;

export type Art = "alle" | "einnahmen" | "kosten";

type Aktion = (f: FormData) => Promise<void>;
export type FinanzAktionen = { anlegen: Aktion; beenden: Aktion; loeschen: Aktion };

const PILLE = "shrink-0 rounded-full border px-3 py-1 text-[12.5px] font-semibold transition-colors";
const PILLE_AN = "border-ink bg-ink text-[color:var(--background)]";
const PILLE_AUS = "border-hairline text-muted hover:border-ink hover:text-ink";
const POSITIV = "text-emerald-700 dark:text-emerald-400";

function adresse(p: { zeitraum: string; art?: Art }): string {
  const q = new URLSearchParams({ zeitraum: p.zeitraum });
  if (p.art && p.art !== "alle") q.set("art", p.art);
  return `/admin/marketing/finanzen?${q.toString()}`;
}

/** Ein Betrag mit Vorzeichen — Plus in Gruen (Positives in emerald), Minus in Tinte: Rot heisst nie „gut“, Kosten sind aber auch kein Fehler. */
function Betrag({ rappen, gross }: { rappen: number; gross?: boolean }) {
  return <span className={`tnum ${gross ? "text-[13.5px] font-semibold" : ""} ${rappen > 0 ? POSITIV : "text-ink"}`}>{chfMitVorzeichen(rappen)}</span>;
}

function Anteile({ titel, zeilen, gesamt }: { titel: string; zeilen: KategorieSumme[]; gesamt: number }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-[13px] font-semibold text-ink">{titel}</h3>
      {zeilen.length === 0 ? (
        <Leer>Nichts in diesem Zeitraum.</Leer>
      ) : (
        <ul className="space-y-2.5">
          {zeilen.map((z) => (
            <li key={z.kategorie} className="text-[13px]">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-ink">
                  {z.name} <span className="text-[12px] text-faint">· {z.anzahl}</span>
                </span>
                <span className="tnum shrink-0 text-ink">{chf(z.rappen)}</span>
              </div>
              {gesamt > 0 && z.rappen > 0 && (
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/10" aria-hidden>
                  <div className="h-full rounded-full bg-ink" style={{ width: `${Math.max(1, Math.min(100, Math.round((z.rappen / gesamt) * 100)))}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BuchungZeile({ b }: { b: Buchung }) {
  const teile = [datumText(b.datum), KATEGORIEN[b.kategorie].name, b.details].filter(Boolean).join(" · ");
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="break-words text-[13.5px] text-ink">{b.name}</p>
        <p className="mt-0.5 break-words text-[12px] leading-snug text-muted">{teile}</p>
      </div>
      <div className="shrink-0 text-right">
        <Betrag rappen={wirkung(b)} gross />
        {b.original && <p className="tnum text-[11.5px] text-faint">{originalText(b.original)}</p>}
      </div>
    </li>
  );
}

function zeitText(p: EigenePosten, heute: string): string {
  if (p.rhythmus === "einmalig") return `am ${datumText(p.datum)}`;
  if (p.bis && p.bis < heute) return `${datumText(p.datum)} bis ${datumText(p.bis)} · beendet`;
  if (p.datum > heute) return `ab ${datumText(p.datum)}${p.bis ? ` bis ${datumText(p.bis)}` : ""}`;
  return `seit ${datumText(p.datum)}${p.bis ? ` bis ${datumText(p.bis)}` : ""}`;
}

function EigeneZeile({ p, heute, zeitraum, kurse, aktionen }: { p: EigenePosten; heute: string; zeitraum: string; kurse: { usdChf: number; eurChf: number }; aktionen: FinanzAktionen }) {
  const laeuft = p.rhythmus !== "einmalig" && (!p.bis || p.bis >= heute);
  const fremd = p.waehrung !== "chf";
  const betrag = `${originalText({ betrag: p.betragRappen, waehrung: p.waehrung })}${fremd ? ` ≈ ${chf(inChfRappen(p.betragRappen, p.waehrung, kurse))}` : ""}`;
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="break-words text-[13.5px] text-ink">
            {p.name} <span className="text-[12px] text-faint">· {KATEGORIEN[p.kategorie as keyof typeof KATEGORIEN]?.name ?? p.kategorie}</span>
          </p>
          <p className="mt-0.5 text-[12px] text-muted">
            <span className={`tnum ${p.richtung === "einnahme" ? POSITIV : "text-ink"}`}>
              {p.richtung === "einnahme" ? "+" : "−"}
              {betrag}
            </span>{" "}
            {RHYTHMUS_TEXT[p.rhythmus]} · {zeitText(p, heute)}
            {p.notiz ? ` · ${p.notiz}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {laeuft && (
            <form action={aktionen.beenden} className="flex items-center gap-1.5">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="zeitraum" value={zeitraum} />
              <label className="sr-only" htmlFor={`bis-${p.id}`}>
                Letzter Tag
              </label>
              <input id={`bis-${p.id}`} name="bis" type="date" defaultValue={heute} min={p.datum} className="feld-klein w-[9.5rem]" />
              <SubmitButton pendingText="…" className="knopf-zweit-klein">
                Beenden
              </SubmitButton>
            </form>
          )}
          <details>
            <summary className={`${TEXTLINK} cursor-pointer list-none`}>Löschen</summary>
            <form action={aktionen.loeschen} className="mt-1.5">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="zeitraum" value={zeitraum} />
              <SubmitButton pendingText="…" className="knopf-zweit-klein">
                Ganz entfernen, auch rückwirkend
              </SubmitButton>
            </form>
          </details>
        </div>
      </div>
    </li>
  );
}

/** Der Filter der Buchungsliste aus der Adresse — alles andere heisst "alle". */
export function artAus(v: string | null | undefined): Art {
  return v === "einnahmen" || v === "kosten" ? v : "alle";
}

export default function FinanzenAnsicht({
  lage,
  art,
  offen,
  meldung,
  fehler,
  aktionen,
}: {
  lage: FinanzLage;
  art: Art;
  offen: number;
  meldung?: string;
  fehler?: string;
  aktionen: FinanzAktionen;
}) {
  const { zeitraum, summen: s, heute } = lage;
  const gezeigt = lage.buchungen.filter((b) => art === "alle" || (art === "einnahmen" ? b.richtung === "einnahme" : b.richtung === "ausgabe"));
  const anzahl = { alle: lage.buchungen.length, einnahmen: lage.buchungen.filter((b) => b.richtung === "einnahme").length, kosten: lage.buchungen.filter((b) => b.richtung === "ausgabe").length };
  const monateNeu = [...lage.monate].reverse();
  // Die Monatsliste beginnt beim ersten Monat mit einer Buchung — leere Monate
  // vor dem Start der App sagen nichts. Der laufende Monat steht immer da.
  const ersterMitBuchung = lage.monate.findIndex((m) => m.einnahmenRappen !== 0 || m.kostenRappen !== 0);
  const monateGezeigt = monateNeu.slice(0, ersterMitBuchung < 0 ? 1 : lage.monate.length - ersterMitBuchung);
  const monatsKnoepfe = monateNeu.slice(0, 3).map((m) => m.monat);
  const knoepfe: { schluessel: string; text: string }[] = [
    ...monatsKnoepfe.map((m) => ({ schluessel: m, text: monatKurz(m) })),
    ...lage.jahre.map((j) => ({ schluessel: j, text: j })),
    { schluessel: "alles", text: "Seit Beginn" },
  ];
  // Ein aelterer Monat (aus der Monatsliste angeklickt) bekommt seinen eigenen Knopf, damit sichtbar bleibt, was gewaehlt ist.
  if (!knoepfe.some((k) => k.schluessel === zeitraum.schluessel)) {
    knoepfe.splice(monatsKnoepfe.length, 0, { schluessel: zeitraum.schluessel, text: zeitraum.art === "monat" ? monatKurz(zeitraum.schluessel) : zeitraum.schluessel });
  }
  const einnahmenKat = s.kategorien.filter((k) => k.richtung === "einnahme");
  const kostenKat = s.kategorien.filter((k) => k.richtung === "ausgabe");
  const eigeneSortiert = [...lage.eigene].sort((a, b) => {
    const rang = (p: EigenePosten) => (p.rhythmus !== "einmalig" && (!p.bis || p.bis >= heute) ? 0 : p.rhythmus === "einmalig" ? 1 : 2);
    return rang(a) - rang(b) || b.datum.localeCompare(a.datum) || a.name.localeCompare(b.name, "de");
  });
  const csv = `/admin/marketing/finanzen/export?${new URLSearchParams({ zeitraum: zeitraum.schluessel, ...(art !== "alle" ? { art } : {}) }).toString()}`;

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <Kopf
        titel="Finanzen"
        unter="Alle Einnahmen und Kosten von Sniixx an einem Ort. Stripe, KI-Modelle, Marketing-Agenten, Werbung und WhatsApp rechnet die App selbst; Fixkosten wie Vercel oder Supabase trägst du unten ein."
        aktiv="finanzen"
        offen={offen}
      />
      <Meldungen meldung={meldung} fehler={fehler} />
      {lage.eigeneFehlt && (
        <Hinweis art="warnung">Eigene Buchungen gehen noch nicht: Migration 0118 ist in dieser Datenbank nicht angewendet. Alles andere auf dieser Seite stimmt.</Hinweis>
      )}

      <nav aria-label="Zeitraum" className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {knoepfe.map((k) => (
            <Link
              key={k.schluessel}
              href={adresse({ zeitraum: k.schluessel, art })}
              aria-current={k.schluessel === zeitraum.schluessel ? "page" : undefined}
              className={`${PILLE} ${k.schluessel === zeitraum.schluessel ? PILLE_AN : PILLE_AUS}`}
            >
              {k.text}
            </Link>
          ))}
        </div>
        <a href={csv} className="knopf-zweit-klein" download>
          CSV herunterladen
        </a>
      </nav>

      <section aria-label={`Summen ${zeitraum.titel}`} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Kachel
          label={`Einnahmen · ${zeitraum.titel}`}
          wert={chf(s.einnahmenRappen)}
          unter={s.zahlungen || s.erstattungen ? `${s.zahlungen} ${s.zahlungen === 1 ? "Zahlung" : "Zahlungen"}${s.erstattungen ? ` · ${s.erstattungen} ${s.erstattungen === 1 ? "Erstattung" : "Erstattungen"}` : ""}` : "keine Zahlung"}
        />
        <Kachel label={`Kosten · ${zeitraum.titel}`} wert={chf(s.kostenRappen)} unter={`${anzahl.kosten} ${anzahl.kosten === 1 ? "Buchung" : "Buchungen"}`} />
        <Kachel label="Ergebnis" wert={chfMitVorzeichen(s.ergebnisRappen)} unter={`Einnahmen − Kosten${zeitraum.laufend ? ", bis heute" : ""}`} />
        <Kachel
          label="Laufende Abos"
          wert={String(lage.abos.anzahl)}
          unter={`≈ ${chf(lage.abos.rappenJeMonat)} im Monat (Listenpreis)${lage.abos.gekuendigt ? ` · ${lage.abos.gekuendigt} gekündigt` : ""}`}
        />
      </section>

      <Karte titel="Monat für Monat" id="monate" rechts={<span className="text-[12px] text-faint">in CHF · Monat antippen für seine Buchungen</span>}>
        <table className="w-full text-left text-[13px]">
          <thead className="text-[12px] text-muted">
            <tr>
              <th className="py-1.5 pr-1 font-medium">Monat</th>
              <th className="px-1 py-1.5 text-right font-medium">Einnahmen</th>
              <th className="px-1 py-1.5 text-right font-medium">Kosten</th>
              <th className="py-1.5 pl-1 text-right font-medium">Ergebnis</th>
            </tr>
          </thead>
          <tbody className="tnum">
            {monateGezeigt.map((m) => (
              <tr key={m.monat} className={`border-t border-hairline ${m.monat === zeitraum.schluessel ? "bg-surface-2" : ""}`}>
                <td className="py-1.5 pr-1">
                  <Link href={adresse({ zeitraum: m.monat, art })} className="whitespace-nowrap text-ink underline decoration-hairline underline-offset-[3px] hover:decoration-ink">
                    <span className="sm:hidden">{monatKurz(m.monat)}</span>
                    <span className="hidden sm:inline">{m.titel}</span>
                  </Link>
                  {m.laufend && <span className="ml-1.5 hidden text-[11.5px] text-faint sm:inline">bis heute</span>}
                </td>
                <td className="px-1 py-1.5 text-right text-ink">{zahlText(m.einnahmenRappen)}</td>
                <td className="px-1 py-1.5 text-right text-ink">{zahlText(m.kostenRappen)}</td>
                <td className={`py-1.5 pl-1 text-right ${m.ergebnisRappen > 0 ? POSITIV : "text-ink"}`}>{zahlText(m.ergebnisRappen, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Karte>

      <Karte titel={`Nach Art · ${zeitraum.titel}`} id="arten">
        <div className="grid gap-6 sm:grid-cols-2">
          <Anteile titel={`Einnahmen ${chf(s.einnahmenRappen)}`} zeilen={einnahmenKat} gesamt={s.einnahmenRappen} />
          <Anteile titel={`Kosten ${chf(s.kostenRappen)}`} zeilen={kostenKat} gesamt={s.kostenRappen} />
        </div>
      </Karte>

      <Karte
        titel={`Buchungen · ${zeitraum.titel}`}
        id="buchungen"
        rechts={
          <div className="flex flex-wrap gap-1.5">
            {(["alle", "einnahmen", "kosten"] as const).map((a) => (
              <Link key={a} href={`${adresse({ zeitraum: zeitraum.schluessel, art: a })}#buchungen`} aria-current={a === art ? "true" : undefined} className={`${PILLE} ${a === art ? PILLE_AN : PILLE_AUS}`}>
                {a === "alle" ? "Alle" : a === "einnahmen" ? "Einnahmen" : "Kosten"} {anzahl[a]}
              </Link>
            ))}
          </div>
        }
      >
        {gezeigt.length === 0 ? (
          <Leer>{art === "alle" ? "In diesem Zeitraum ist nichts gebucht." : `Keine ${art === "einnahmen" ? "Einnahmen" : "Kosten"} in diesem Zeitraum.`}</Leer>
        ) : (
          <>
            <ul className="divide-y divide-hairline">
              {gezeigt.slice(0, LISTE_MAX).map((b) => (
                <BuchungZeile key={b.schluessel} b={b} />
              ))}
            </ul>
            {gezeigt.length > LISTE_MAX && (
              <p className="mt-2 text-[12.5px] text-muted">
                … und {gezeigt.length - LISTE_MAX} ältere. Alle stehen im{" "}
                <a href={csv} className={TEXTLINK} download>
                  CSV
                </a>
                .
              </p>
            )}
          </>
        )}
      </Karte>

      <Karte
        titel="Fixkosten und eigene Buchungen"
        id="eigene"
        rechts={
          <span className="text-[12px] text-faint">
            laufend ≈ {chf(lage.fixkosten.rappenJeMonat)} im Monat · {lage.fixkosten.posten} Posten
          </span>
        }
      >
        <p className="mb-3 text-[12.5px] leading-relaxed text-muted">
          Hier steht, was keine Schnittstelle kennt: Vercel, Supabase, Domain, Claude-Abo, Apple Developer, Treuhand, Flyer. Nicht hier eintragen: Abo-Zahlungen (kommen von Stripe),
          Modell-, Agenten- und WhatsApp-Kosten (rechnet die App bei jedem Aufruf) und Werbung aus den Werbekonten — die stünden sonst doppelt drin. Werbung von Hand, die fürs
          Werbebudget zählen soll, unter{" "}
          <Link href="/admin/marketing/einstellungen#kosten" className={TEXTLINK}>
            Einstellungen → Kosten von Hand
          </Link>
          .
        </p>
        {!lage.eigeneFehlt && (
          <form action={aktionen.anlegen} className="grid grid-cols-2 gap-3 rounded-[10px] bg-surface-2 p-3.5 sm:grid-cols-6">
            <input type="hidden" name="zeitraum" value={zeitraum.schluessel} />
            <label className="col-span-2 block text-[12.5px] text-muted">
              Name
              <input name="name" required maxLength={120} placeholder="Vercel Pro" className="feld-klein mt-1" />
            </label>
            <label className="col-span-2 block text-[12.5px] text-muted">
              Kategorie
              <select name="kategorie" defaultValue="hosting" className="feld-klein mt-1">
                <optgroup label="Kosten">
                  {eigeneKategorien("ausgabe").map((k) => (
                    <option key={k} value={k}>
                      {KATEGORIEN[k].name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Einnahmen">
                  {eigeneKategorien("einnahme").map((k) => (
                    <option key={k} value={k}>
                      {KATEGORIEN[k].name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label className="block text-[12.5px] text-muted">
              Betrag
              <input name="betrag" required inputMode="decimal" placeholder="20.00" className="feld-klein tnum mt-1" />
            </label>
            <label className="block text-[12.5px] text-muted">
              Währung
              <select name="waehrung" defaultValue="chf" className="feld-klein mt-1">
                {(["chf", "usd", "eur"] as const).map((w) => (
                  <option key={w} value={w}>
                    {WAEHRUNG_ZEICHEN[w]}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2 block text-[12.5px] text-muted">
              Rhythmus
              <select name="rhythmus" defaultValue="monatlich" className="feld-klein mt-1">
                <option value="monatlich">monatlich</option>
                <option value="jaehrlich">jährlich</option>
                <option value="einmalig">einmalig</option>
              </select>
            </label>
            <label className="col-span-2 block text-[12.5px] text-muted">
              Datum (bei Wiederholung die erste)
              <input name="datum" type="date" required defaultValue={heute} className="feld-klein mt-1" />
            </label>
            <label className="col-span-2 block text-[12.5px] text-muted">
              Bis (leer heisst: läuft)
              <input name="bis" type="date" className="feld-klein mt-1" />
            </label>
            <label className="col-span-2 block text-[12.5px] text-muted sm:col-span-4">
              Notiz
              <input name="notiz" maxLength={300} placeholder="z. B. Rechnung über die Firmenkarte" className="feld-klein mt-1" />
            </label>
            <div className="col-span-2 flex items-end">
              <SubmitButton pendingText="Speichert …" className="knopf-klein w-full">
                Eintragen
              </SubmitButton>
            </div>
          </form>
        )}
        {lage.eigene.length === 0 ? (
          !lage.eigeneFehlt && <p className="mt-3 text-[13px] text-muted">Noch keine eigene Buchung. Fang mit den Fixkosten an, die jeden Monat kommen.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {eigeneSortiert.map((p) => (
              <EigeneZeile key={p.id} p={p} heute={heute} zeitraum={zeitraum.schluessel} kurse={lage.kurse} aktionen={aktionen} />
            ))}
          </ul>
        )}
      </Karte>

      <Karte titel="So wird gerechnet" id="rechnung">
        <ul className="list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-muted">
          <li>
            Abo-Zahlungen und Erstattungen kommen einzeln von Stripe, mit dem Namen des Kontos — erfasst seit dem Start der Marketing-Zentrale am 09.10.2026. Eine Erstattung mindert die
            Einnahmen.
          </li>
          <li>
            Stripe-Gebühren sind geschätzt: {(STRIPE_PROZENT * 100).toFixed(1)} % + {(STRIPE_FIX_RAPPEN / 100).toFixed(2)} CHF je Zahlung (Karten-Tarif; TWINT ist günstiger, die
            Schätzung also eher zu hoch). Die genauen Gebühren stehen im Stripe-Dashboard.
          </li>
          <li>
            KI-Modelle, Marketing-Agenten und WhatsApp-Vorlagen rechnet die App bei jedem Aufruf in Dollar. Hier steht die Summe je Monat und Konto bzw. Rolle, datiert auf den
            letzten Tag mit einem Aufruf. Wird ein Konto gelöscht, verschwinden seine Modellkosten mit ihm.
          </li>
          <li>
            Dollar und Euro werden mit dem heutigen Kurs umgerechnet: 1 USD = {lage.kurse.usdChf.toFixed(2)} CHF, 1 EUR = {lage.kurse.eurChf.toFixed(2)} CHF (änderbar unter{" "}
            <Link href="/admin/marketing/einstellungen#budget" className={TEXTLINK}>
              Einstellungen
            </Link>
            ).
          </li>
          <li>Wiederkehrende eigene Buchungen fallen jeden Monat bzw. jedes Jahr am Tag ihres ersten Datums — bis heute, nicht im Voraus.</li>
          <li>
            „Laufende Abos“ zählt aktive Abos nach Listenpreis ({PREISE.monat.chf} CHF im Monat, {PREISE.jahr.chf} CHF im Jahr), ohne gekündigte; Gutscheine und
            Empfehlungsguthaben sind darin nicht abgezogen.
          </li>
        </ul>
      </Karte>
    </div>
  );
}
