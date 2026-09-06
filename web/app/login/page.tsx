"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Hinweis } from "@/components/dashboard/Bausteine";

// Die Registrierung hat ZWEI Schritte:
//   1. Name, E-Mail, Passwort  -> legt das Konto an und meldet an
//   2. Geburtsdatum, Gewicht, Groesse, Geschlecht -> fuer den Kalorienbedarf
//
// Schritt 2 ist vollstaendig ueberspringbar. Er existiert, weil der
// Grundumsatz (Mifflin-St-Jeor, Abschnitt 6.5) ohne Alter, Groesse,
// Geschlecht und Gewicht gar nicht bestimmbar ist — lib/tdee.ts rechnet dann
// bewusst nicht, statt zu raten. Wer hier ueberspringt, wird vom Coach im
// Gespraech gefragt; die Werkzeuge dafuer gibt es (update_athlete_settings,
// log_health_metric).
//
// Nach Schritt 1 geht es nach /einrichten — dort laeuft die Einrichtung
// (AUFTRAG-ONBOARDING.md), Schritt 2 ist dort der zweite Schritt.

const eingabe =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none disabled:opacity-60";
const knopfPrimaer =
  "inline-flex w-full items-center justify-center rounded-full bg-brand px-4 py-2.5 text-[13.5px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const knopfLeise =
  "inline-flex w-full items-center justify-center rounded-full border border-hairline px-4 py-2.5 text-[13.5px] text-ink transition-colors hover:border-rule";
const textlink = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";

function Feld({ label, hilfe, children }: { label: string; hilfe?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] text-muted">{label}</span>
      {children}
      {hilfe && <span className="mt-1 block text-[12px] text-faint">{hilfe}</span>}
    </label>
  );
}

type Schritt = "zugang" | "code";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [schritt, setSchritt] = useState<Schritt>("zugang");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Einladungscode — nur bei der Registrierung. Ob er verlangt wird,
  // entscheidet der Server (COACH_INVITE_REQUIRED); das Feld ist deshalb
  // sichtbar, aber nicht als Pflicht markiert: sonst haette ein offener
  // Betrieb ein Feld, das niemand ausfuellen kann.
  const [invite, setInvite] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");

  async function zugangAbsenden(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, email, password, invite } : { email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Etwas ist schiefgelaufen.");
      // Nach der Registrierung sagt der Server, wohin: /einrichten. Die
      // Koerperdaten sind dort Schritt 2 — frueher ein eigener Schritt hier.
      if (data.mfa) {
        setSchritt("code");
        setBusy(false);
        return;
      }
      router.push(data.redirect ?? "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
      setBusy(false);
    }
  }

  async function codeAbsenden(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Der Code stimmt nicht.");
      router.push(data.redirect ?? "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
      setBusy(false);
    }
  }

  const titel = schritt === "code" ? "Code aus deiner App" : mode === "login" ? "Willkommen zurück" : "Konto erstellen";
  const satz =
    schritt === "code"
      ? "Dein Konto ist mit einem zweiten Faktor geschützt. Gib den sechsstelligen Code aus deiner Authenticator-App ein."
      : mode === "login"
        ? "Melde dich bei deinem Coach an."
        : "Ein Konto, ein Coach — die Einrichtung dauert ein paar Minuten.";

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-sm flex-col justify-center">
      <header className="mb-6">
        <p className="text-[12.5px] text-muted">AI-Coach · Zugang</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[28px] font-medium leading-[1.1] tracking-[-0.015em] text-ink">
          {titel}
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{satz}</p>
      </header>

      {schritt === "code" ? (
        <form onSubmit={codeAbsenden} className="space-y-4">
          <Feld label="Sechsstelliger Code">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              className={`${eingabe} tnum text-center font-[family-name:var(--font-display)] text-[24px] tracking-[0.35em]`}
            />
          </Feld>
          {error && <Hinweis art="gefahr">{error}</Hinweis>}
          <button type="submit" disabled={busy || code.length < 6} className={knopfPrimaer}>
            {busy ? "Wird geprüft …" : "Bestätigen"}
          </button>
          <p className="text-[12.5px] leading-relaxed text-faint">
            Kein Zugriff mehr auf deine App? Dann kann nur der Betreiber den zweiten Faktor zurücksetzen — es gibt
            bewusst keine Wiederherstellungs-Codes.
          </p>
        </form>
      ) : (
        <>
          <form onSubmit={zugangAbsenden} className="space-y-4">
            {mode === "signup" && (
              <Feld label="Name">
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required className={eingabe} />
              </Feld>
            )}
            {mode === "signup" && (
              <Feld label="Einladungscode" hilfe="nur, wenn diese Instanz einen verlangt">
                <input
                  value={invite}
                  onChange={(e) => setInvite(e.target.value.toUpperCase())}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  className={`${eingabe} tracking-[0.12em]`}
                />
              </Feld>
            )}
            <Feld label="E-Mail">
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required className={eingabe} />
            </Feld>
            <Feld label="Passwort" hilfe={mode === "signup" ? "mindestens 8 Zeichen" : undefined}>
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                minLength={8}
                className={eingabe}
              />
            </Feld>

            {error && <Hinweis art="gefahr">{error}</Hinweis>}

            <button type="submit" disabled={busy} className={knopfPrimaer}>
              {busy ? "Einen Moment…" : mode === "login" ? "Anmelden" : "Weiter"}
            </button>

            {/* ── WAS TUN, WENN MAN NICHT MEHR REINKOMMT ────────────────────
                Der Reset-Mechanismus existiert vollstaendig
                (lib/passwordReset.ts, Seite /passwort-neu) — nur den LINK
                erzeugt bisher ausschliesslich der Betreiber auf /admin, weil
                es ohne eigene Domain keinen Mailversand gibt.
                Hier stand deshalb gar nichts: ein Ausgesperrter sah eine
                wortlose Wand und konnte nicht wissen, dass es ueberhaupt
                einen Weg gibt. Der Hinweis behauptet bewusst KEINEN Kanal —
                welcher das ist, weiss der Betreiber, nicht dieser Code. */}
            {mode === "login" && (
              <p className="text-[12.5px] leading-relaxed text-faint">
                Passwort vergessen? Melde dich beim Betreiber dieser Instanz — er kann dir einen einmaligen Link zum
                Zurücksetzen erzeugen.
              </p>
            )}
          </form>

          {/* Nur sichtbar, wenn Google im Supabase-Dashboard eingerichtet ist —
              sonst waere der Klick eine Sackgasse mit "provider is not enabled". */}
          {process.env.NEXT_PUBLIC_GOOGLE_LOGIN === "1" && (
            <>
              <div className="my-5 flex items-center gap-3 text-[12px] text-faint">
                <span className="h-px flex-1 border-t border-hairline" aria-hidden="true" />
                oder
                <span className="h-px flex-1 border-t border-hairline" aria-hidden="true" />
              </div>
              <a href="/api/auth/google" className={knopfLeise}>
                Mit Google anmelden
              </a>
              {mode === "signup" && (
                <p className="mt-2 text-[12px] text-faint">
                  Auch hier brauchst du einen Einladungscode — er wird nach der Google-Anmeldung abgefragt.
                </p>
              )}
            </>
          )}

          <p className="mt-6 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setError(null);
              }}
              className={textlink}
            >
              {mode === "login" ? "Noch kein Konto? Registrieren" : "Schon ein Konto? Anmelden"}
            </button>
          </p>
        </>
      )}
    </div>
  );
}
