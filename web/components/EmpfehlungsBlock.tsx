"use client";

// Der Empfehlungs-Block auf /abo.
//
// ── WARUM EIN KOPIERBARER LINK UND KEIN "E-MAIL DES FREUNDES"-FELD ─────────
//
// BGH vom 12.09.2013, I ZR 208/12: eine Empfehlungs-Mail, die WIR auf Wunsch
// eines Nutzers verschicken, gilt als unsere eigene unverlangte Werbung —
// ausdruecklich auch dann, wenn der Versand "auf dem Willen eines Dritten
// beruht". Ein Formular "gib die Adresse deines Freundes ein" waere damit
// Spam mit unserem Absender. Der Athlet teilt den Link selbst, ueber seinen
// eigenen Kanal.

import { useState } from "react";

const KNOPF =
  "inline-flex items-center rounded-full bg-brand px-5 py-2 text-[14px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const LEISE = "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink transition-colors hover:bg-surface-2";

export function EmpfehlungsBlock({
  codes,
  basisUrl,
  bonusTage,
  praemieChf,
  maxOffen,
  darfAnfordern,
  anfordern,
}: {
  codes: string[];
  basisUrl: string;
  bonusTage: number;
  praemieChf: number;
  maxOffen: number;
  darfAnfordern: boolean;
  anfordern: () => Promise<void>;
}) {
  const [kopiert, setKopiert] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);

  const linkZu = (code: string) => `${basisUrl}/login?einladung=${encodeURIComponent(code)}`;

  async function kopiere(code: string) {
    try {
      await navigator.clipboard.writeText(linkZu(code));
      setKopiert(code);
      window.setTimeout(() => setKopiert((k) => (k === code ? null : k)), 2200);
    } catch {
      // Ohne Zwischenablage-Recht (aelterer Browser, unsichere Verbindung)
      // bleibt der Link darunter sichtbar und laesst sich von Hand markieren.
      setKopiert(null);
    }
  }

  return (
    <div className="space-y-4">
      {codes.length === 0 ? (
        <p className="text-[15px] leading-relaxed text-ink">
          Du hast noch keine Einladung offen. Erzeug eine — dein Freund bekommt {bonusTage} Tage extra,
          und sobald er ein Abo hat, bekommst du einen Monat gratis.
        </p>
      ) : (
        <ul className="space-y-3">
          {codes.map((code) => (
            <li key={code} className="rounded-xl border border-hairline p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <code className="font-[family-name:var(--font-display)] text-[19px] tracking-[0.08em] text-ink">{code}</code>
                <button type="button" onClick={() => void kopiere(code)} className={LEISE}>
                  {kopiert === code ? "Link kopiert" : "Link kopieren"}
                </button>
              </div>
              <p className="mt-2 break-all text-[12px] text-faint">{linkZu(code)}</p>
            </li>
          ))}
        </ul>
      )}

      <form
        action={async () => {
          setLaeuft(true);
          try {
            await anfordern();
          } finally {
            setLaeuft(false);
          }
        }}
      >
        <button type="submit" className={KNOPF} disabled={!darfAnfordern || laeuft}>
          {laeuft ? "Einen Moment …" : "Einladung erzeugen"}
        </button>
      </form>

      {!darfAnfordern && (
        <p className="text-[13px] text-muted">
          Du hast {maxOffen} Einladungen offen. Sobald eine davon eingelöst ist, kannst du eine neue erzeugen.
        </p>
      )}
      <p className="text-[13px] leading-relaxed text-muted">
        Jede Einladung gilt genau einmal. Die {praemieChf} CHF bekommst du, wenn dein Freund ein Abo
        abschliesst und es 30 Tage behält — sie werden mit deiner nächsten Rechnung verrechnet.
      </p>
    </div>
  );
}
