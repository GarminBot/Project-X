"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
// Nach Schritt 2 geht es nach /einrichten — dort laeuft die Einrichtung
// (AUFTRAG-ONBOARDING.md). Schritt 2 dieser Seite wandert mit Phase 2 des
// Auftrags ebenfalls dorthin.

const FELD =
  "w-full rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900";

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

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-sm font-semibold text-white">
          AI
        </span>
        <h1 className="text-xl font-semibold">
          {schritt === "code" ? "Code aus deiner App" : mode === "login" ? "Willkommen zurück" : "Konto erstellen"}
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          {schritt === "code"
            ? "Dein Konto ist mit einem zweiten Faktor geschützt. Gib den sechsstelligen Code aus deiner Authenticator-App ein."
            : mode === "login"
                ? "Melde dich bei deinem AI-Coach an."
                : "Leg los mit deinem persönlichen AI-Coach."}
        </p>
      </div>

      {schritt === "code" ? (
        <form onSubmit={codeAbsenden} className="space-y-3">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            placeholder="123456"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            className="w-full rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-center text-2xl tracking-[0.4em] outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={busy || code.length < 6}
            className="w-full rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? "Wird geprüft …" : "Bestätigen"}
          </button>
          <p className="text-xs text-zinc-500">
            Kein Zugriff mehr auf deine App? Dann kann nur der Betreiber den zweiten Faktor zurücksetzen — es gibt
            bewusst keine Wiederherstellungs-Codes.
          </p>
        </form>
      ) : (
        <>
          <form onSubmit={zugangAbsenden} className="space-y-3">
            {mode === "signup" && (
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name"
                required
                className={FELD}
              />
            )}
            {mode === "signup" && (
              <input
                value={invite}
                onChange={(e) => setInvite(e.target.value.toUpperCase())}
                placeholder="Einladungscode"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className={FELD}
              />
            )}
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="E-Mail"
              required
              className={FELD}
            />
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder="Passwort (mind. 8 Zeichen)"
              required
              minLength={8}
              className={FELD}
            />

            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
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
              <p className="text-center text-xs text-zinc-500">
                Passwort vergessen? Melde dich beim Betreiber dieser Instanz — er kann dir einen
                einmaligen Link zum Zurücksetzen erzeugen.
              </p>
            )}
          </form>

          {/* Nur sichtbar, wenn Google im Supabase-Dashboard eingerichtet ist —
              sonst waere der Klick eine Sackgasse mit "provider is not enabled". */}
          {process.env.NEXT_PUBLIC_GOOGLE_LOGIN === "1" && (
            <>
              <div className="my-4 flex items-center gap-3 text-xs text-zinc-400">
                <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700" />
                oder
                <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700" />
              </div>
              <a
                href="/api/auth/google"
                className="flex w-full items-center justify-center gap-2 rounded-full border border-zinc-300 px-4 py-2.5 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Mit Google anmelden
              </a>
              {mode === "signup" && (
                <p className="mt-2 text-center text-xs text-zinc-500">
                  Auch hier brauchst du einen Einladungscode — er wird nach der Google-Anmeldung abgefragt.
                </p>
              )}
            </>
          )}

          <button
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError(null);
            }}
            className="mt-4 text-center text-sm text-zinc-500 hover:text-emerald-600 dark:hover:text-emerald-400"
          >
            {mode === "login" ? "Noch kein Konto? Registrieren" : "Schon ein Konto? Anmelden"}
          </button>
        </>
      )}
    </div>
  );
}
