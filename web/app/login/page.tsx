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

type Schritt = "zugang" | "koerper" | "code";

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

  const [birthDate, setBirthDate] = useState("");
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [sex, setSex] = useState<"m" | "w" | "">("");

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
      if (mode === "signup") {
        // Konto steht und die Sitzung laeuft — jetzt die Koerperdaten.
        setSchritt("koerper");
        setBusy(false);
        return;
      }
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

  async function koerperAbsenden(ueberspringen: boolean) {
    setError(null);
    setBusy(true);
    try {
      if (!ueberspringen) {
        // Leere Felder werden weggelassen, nicht als 0 geschickt: der
        // Endpunkt unterscheidet "nicht angegeben" von "angegeben".
        const koerper: Record<string, unknown> = {};
        if (birthDate) koerper.birthDate = birthDate;
        if (weight.trim()) koerper.weightKg = Number(weight.replace(",", "."));
        if (height.trim()) koerper.heightCm = Number(height.replace(",", "."));
        if (sex) koerper.sex = sex;

        if (Object.keys(koerper).length > 0) {
          const res = await fetch("/api/auth/koerperdaten", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(koerper),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error ?? "Speichern fehlgeschlagen.");
        }
      }
      router.push("/einrichten");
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
          {schritt === "code"
            ? "Code aus deiner App"
            : schritt === "koerper"
              ? "Kurz zu dir"
              : mode === "login"
                ? "Willkommen zurück"
                : "Konto erstellen"}
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          {schritt === "code"
            ? "Dein Konto ist mit einem zweiten Faktor geschützt. Gib den sechsstelligen Code aus deiner Authenticator-App ein."
            : schritt === "koerper"
              ? "Damit dein Coach deinen Kalorienbedarf rechnen kann statt ihn zu schätzen. Alles freiwillig — du kannst es ihm auch später im Chat sagen."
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
      ) : schritt === "zugang" ? (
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
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void koerperAbsenden(false);
            }}
            className="space-y-3"
          >
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Geburtsdatum</span>
              <input
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                className={FELD}
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs text-zinc-500">Gewicht (kg)</span>
                <input
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min={25}
                  max={250}
                  placeholder="72.5"
                  className={FELD}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-zinc-500">Grösse (cm)</span>
                <input
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  type="number"
                  inputMode="numeric"
                  min={100}
                  max={250}
                  placeholder="178"
                  className={FELD}
                />
              </label>
            </div>

            <div>
              <span className="mb-1 block text-xs text-zinc-500">Geschlecht</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ["m", "Männlich"],
                    ["w", "Weiblich"],
                    ["", "Keine Angabe"],
                  ] as const
                ).map(([wert, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setSex(wert)}
                    className={`rounded-xl border px-2 py-2 text-xs ${
                      sex === wert
                        ? "border-emerald-500 bg-emerald-50 font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-zinc-500">
                Geht nur in die Kalorienformel ein. Ohne Angabe rechnet der Coach den Mittelwert und gibt eine etwas
                breitere Spanne aus.
              </p>
            </div>

            {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? "Einen Moment…" : "Weiter zum Coach"}
            </button>
          </form>

          <button
            onClick={() => void koerperAbsenden(true)}
            disabled={busy}
            className="mt-4 text-center text-sm text-zinc-500 hover:text-emerald-600 disabled:opacity-50 dark:hover:text-emerald-400"
          >
            Überspringen — der Coach fragt später
          </button>
        </>
      )}
    </div>
  );
}
