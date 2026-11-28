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
  "knopf";
const LEISE = "knopf-zweit";

/** Kopiert den Einladungslink eines Codes — fuer einmalige Einladungen und Spezialcodes. */
function useLinkKopieren(basisUrl: string) {
  const [kopiert, setKopiert] = useState<string | null>(null);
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
  return { kopiert, linkZu, kopiere };
}

export function EmpfehlungsBlock({
  codes,
  basisUrl,
  bonusTage,
  werberTage,
  praemieChf,
  haltefristTage,
  maxOffen,
  darfAnfordern,
  anfordern,
}: {
  codes: string[];
  basisUrl: string;
  bonusTage: number;
  /** Was der Werber bekommt, in Tagen (WERBER_TAGE, lib/empfehlungen.ts). */
  werberTage: number;
  /** Dieselben Tage als Guthaben, schon formatiert ("14.50"). */
  praemieChf: string;
  haltefristTage: number;
  maxOffen: number;
  darfAnfordern: boolean;
  anfordern: () => Promise<void>;
}) {
  const { kopiert, linkZu, kopiere } = useLinkKopieren(basisUrl);
  const [laeuft, setLaeuft] = useState(false);

  return (
    <div className="space-y-4">
      {codes.length === 0 ? (
        <p className="text-[15px] leading-relaxed text-ink">
          Du hast noch keine Einladung offen. Erzeug eine — schliesst dein Freund ein Abo ab, bekommt er nach seiner ersten
          Zahlung {bonusTage} Tage gratis dazu, und du {werberTage} Tage, wenn er dabei bleibt.
        </p>
      ) : (
        <ul className="space-y-3">
          {codes.map((code) => (
            <li key={code} className="rounded-2xl bg-surface border border-hairline p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <code className="font-[family-name:var(--font-display)] font-semibold text-[19px] tracking-[0.08em] text-ink">{code}</code>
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
        Jede Einladung gilt genau einmal. Die {werberTage} Tage bekommst du als Guthaben von {praemieChf} CHF, wenn
        dein Freund nach seiner ersten Zahlung {haltefristTage} Tage dabei bleibt — es wird mit deiner nächsten Rechnung
        verrechnet.
      </p>
    </div>
  );
}

/**
 * Der persoenliche Code einer Person, die der Betreiber dafuer ausgesucht hat
 * (Spezialcode, lib/invites.ts). Er gilt mehrfach — deshalb kein „Einladung
 * erzeugen“, sondern der eine Code samt Link und seinen Zahlen.
 */
export function SpezialcodeBlock({
  codes,
  basisUrl,
}: {
  codes: Array<{ code: string; anmeldungen: number; bezahlt: number; gutgeschrieben: number }>;
  basisUrl: string;
}) {
  const { kopiert, linkZu, kopiere } = useLinkKopieren(basisUrl);
  return (
    <ul className="space-y-3">
      {codes.map((c) => (
        <li key={c.code} className="rounded-2xl bg-surface border border-hairline p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <code className="font-[family-name:var(--font-display)] font-semibold text-[19px] tracking-[0.08em] text-ink">{c.code}</code>
            <button type="button" onClick={() => void kopiere(c.code)} className={LEISE}>
              {kopiert === c.code ? "Link kopiert" : "Link kopieren"}
            </button>
          </div>
          <p className="mt-2 break-all text-[12px] text-faint">{linkZu(c.code)}</p>
          <p className="mt-2 text-[13px] text-muted">
            {c.anmeldungen} {c.anmeldungen === 1 ? "Anmeldung" : "Anmeldungen"} · {c.bezahlt} mit Abo · {c.gutgeschrieben}{" "}
            gutgeschrieben
          </p>
        </li>
      ))}
    </ul>
  );
}
