// Bausteine der Marketing-Seiten — im Stil von /admin (Kacheln, Karten mit
// Haarlinie, Signalrot nur fuer die eine Hauptaktion; Rot heisst nie „gut“).

import Link from "next/link";
import type { ReactNode } from "react";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const KARTE = "min-w-0 rounded-[16px] border border-hairline bg-surface px-4 py-4 sm:px-5";
export const TEXTLINK = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";

export function Kachel({ label, wert, unter, meter }: { label: string; wert: string; unter?: string; meter?: number | null }) {
  // Messbalken in Tinte, ab 100 % in Signalrot — Rot heisst „Grenze erreicht“, nie „gut“.
  const farbe = meter == null ? "" : meter >= 1 ? "bg-rose-600" : "bg-ink";
  return (
    <div className="min-w-0 rounded-[10px] bg-surface-2 px-3.5 py-3">
      <p className="text-[12px] leading-snug text-muted">{label}</p>
      <p className="tnum mt-0.5 truncate font-[family-name:var(--font-display)] text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[24px]">{wert}</p>
      {meter != null && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/10" aria-hidden>
          <div className={`h-full rounded-full ${farbe}`} style={{ width: `${Math.max(1, Math.min(100, Math.round(meter * 100)))}%` }} />
        </div>
      )}
      {unter && <p className="mt-1 text-[12px] leading-snug text-faint">{unter}</p>}
    </div>
  );
}

export function Karte({ titel, rechts, children, id }: { titel: ReactNode; rechts?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className={KARTE} aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={id} className="text-[15px] font-semibold text-ink">
          {titel}
        </h2>
        {rechts}
      </div>
      {children}
    </section>
  );
}

export function Meldungen({ meldung, fehler }: { meldung?: string; fehler?: string }) {
  if (!meldung && !fehler) return null;
  return (
    <div className="space-y-2">
      {meldung && <Hinweis art="info">{meldung}</Hinweis>}
      {fehler && <Hinweis art="gefahr">{fehler}</Hinweis>}
    </div>
  );
}

export function Leer({ children }: { children: ReactNode }) {
  return <p className="text-[13px] leading-relaxed text-muted">{children}</p>;
}

/** Status einer Aktion als Chip — Positives in emerald, Fehler in Rot, alles andere neutral. */
export function StatusChip({ status }: { status: string }) {
  const text: Record<string, string> = {
    pruefung: "wartet auf Marke & Recht",
    wartet: "wartet auf dich",
    freigegeben: "freigegeben",
    "wartet-verbindung": "wartet auf Verbindung",
    ausfuehrung: "läuft",
    ausgefuehrt: "ausgeführt",
    fehlgeschlagen: "fehlgeschlagen",
    abgelehnt: "abgelehnt",
    verfallen: "verfallen",
    blockiert: "blockiert",
    rueckgaengig: "rückgängig",
    fertig: "fertig",
    fehler: "Fehler",
    uebersprungen: "übersprungen",
    laeuft: "läuft",
  };
  const ton =
    status === "ausgefuehrt" || status === "fertig"
      ? "text-emerald-700 dark:text-emerald-400"
      : status === "fehlgeschlagen" || status === "fehler" || status === "blockiert"
        ? "text-rose-700 dark:text-rose-400"
        : status === "wartet" || status === "wartet-verbindung" || status === "pruefung"
          ? "text-ink"
          : "text-muted";
  return <span className={`inline-flex items-center rounded-full bg-surface-2 px-2 py-0.5 text-[11.5px] font-semibold ${ton}`}>{text[status] ?? status}</span>;
}

export function Navigation({ aktiv, offen }: { aktiv: string; offen: number }) {
  const punkte: [string, string][] = [
    ["", "Übersicht"],
    ["finanzen", "Finanzen"],
    ["freigaben", offen ? `Freigaben (${offen})` : "Freigaben"],
    ["team", "Team"],
    ["inhalte", "Inhalte"],
    ["wissen", "Wissen"],
    ["berichte", "Berichte"],
    ["cmo", "Frag den CMO"],
    ["einstellungen", "Einstellungen"],
  ];
  return (
    <nav aria-label="Marketing" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {punkte.map(([pfad, name]) => {
        const an = aktiv === pfad;
        return (
          <Link
            key={pfad}
            href={`/admin/marketing${pfad ? `/${pfad}` : ""}`}
            aria-current={an ? "page" : undefined}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${an ? "bg-ink text-[color:var(--background)]" : "text-muted hover:bg-surface-2 hover:text-ink"}`}
          >
            {name}
          </Link>
        );
      })}
    </nav>
  );
}

export function Kopf({ titel, unter, aktiv, offen, rechts }: { titel: string; unter?: string; aktiv: string; offen: number; rechts?: ReactNode }) {
  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <p className="text-[12.5px] text-muted">
            <Link href="/admin" className="hover:text-ink">
              Admin
            </Link>{" "}
            · Marketing-Zentrale
          </p>
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink sm:text-[32px]">{titel}</h1>
          {unter && <p className="mt-2 max-w-[42rem] text-[13.5px] leading-relaxed text-muted">{unter}</p>}
        </div>
        {rechts}
      </div>
      <Navigation aktiv={aktiv} offen={offen} />
    </header>
  );
}
