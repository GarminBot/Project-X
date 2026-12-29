"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Hinweis } from "@/components/dashboard/Bausteine";
import PasswortFeld from "@/components/PasswortFeld";
import HerkunftFelder from "@/components/HerkunftFelder";
import { istGarminRueckkehr, zielStattStartseite } from "@/lib/anmeldeZiel";
import { loginFehlerText } from "@/lib/loginFehler";

// Die Registrierung hat ZWEI Schritte:
//   1. Name, E-Mail, Passwort  -> legt das Konto an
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
// (AUFTRAG-ONBOARDING.md), Schritt 2 ist dort der zweite Schritt. MIT
// Mailversand liegt dazwischen die Bestaetigung: die Registrierung endet dann
// nicht mit einer Sitzung, sondern im Postfach.

const eingabe =
  "feld";
const knopfPrimaer =
  "knopf w-full";
const knopfLeise =
  "knopf-zweit w-full";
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

/**
 * "zugang"    — Anmelden oder Registrieren
 * "code"      — zweiter Faktor
 * "postfach"  — registriert, wartet auf den Klick in der Bestaetigungsmail
 * "vergessen" — Formular fuer den Reset-Link
 */
type Schritt = "zugang" | "code" | "postfach" | "vergessen";

export function LoginFormular({
  mailAktiv,
  fehler,
  einladung,
  aktionsTage = null,
  bonusTage,
  startInRegistrierung = false,
  startImCode = false,
  werbePlattform = null,
  ziel = null,
}: {
  mailAktiv: boolean;
  fehler: string | null;
  /** Aus dem Link der Einladungsmail — ist er da, geht es direkt zur Registrierung. */
  einladung?: string | null;
  /**
   * Ist der Code im Link ein gueltiger Aktionscode (QR-Code eines Flyers,
   * lib/aktionscodes.ts), die Probezeit damit INSGESAMT — sonst null.
   */
  aktionsTage?: number | null;
  /**
   * Was eine Einladung nach der ersten Zahlung an Tagen dazu bringt (BONUS_TAGE, lib/empfehlungen.ts).
   * Von der Seite gereicht, nie getippt: bis zum 28.11.2026 stand hier dreimal
   * „30“, als es laengst ein anderer Wert haette sein koennen.
   */
  bonusTage: number;
  /**
   * Aus /login?neu=1 — der Hauptknopf der Startseite fuehrt hierher.
   *
   * Ohne dieses Signal landet ein neuer Athlet auf dem ANMELDE-Formular
   * und muss den kleinen Knopf ganz unten suchen: derselbe Umweg, den der
   * Einladungslink schon vermeidet.
   */
  startInRegistrierung?: boolean;
  /**
   * Aus /login?schritt=code — die Sitzung besteht bereits (aal1), es fehlt NUR
   * der sechsstellige Code.
   *
   * Die Seite hat das vorher serverseitig geprueft (fehltDerCode). Ohne dieses
   * Signal landete der Athlet im vollen Anmeldeformular und tippte E-Mail und
   * Passwort neu, obwohl codeAbsenden() unten ausschliesslich { code } schickt
   * und alles Weitere aus der bestehenden Sitzung kommt.
   */
  startImCode?: boolean;
  /**
   * Kam jemand ueber eine Anzeige (Herkunfts-Cookie mit Klick-ID), nennt das die
   * Plattform fuer die Einwilligungsfrage — sonst null, und die Frage entfaellt.
   */
  werbePlattform?: string | null;
  /**
   * Die Seite, die ohne Sitzung aufgerufen wurde (/login?weiter=…) — vom Server
   * geprueft (erlaubtesZiel, lib/anmeldeZiel.ts), hier nur noch benutzt.
   */
  ziel?: string | null;
}) {
  const router = useRouter();
  // Wer aus einer Einladungsmail kommt, will sich registrieren, nicht
  // anmelden — sonst sucht er erst den kleinen Knopf ganz unten.
  const [mode, setMode] = useState<"login" | "signup">(einladung || startInRegistrierung ? "signup" : "login");
  const [schritt, setSchritt] = useState<Schritt>(startImCode ? "code" : "zugang");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Empfehlungscode — nur bei der Registrierung, und seit dem 09.09.2026
  // freiwillig: die Registrierung ist offen, ein Code bringt zusaetzliche
  // Probetage. Ein UNGUELTIGER Code wird trotzdem abgewiesen (der Server sagt
  // dazu, dass es auch ohne geht) — wer einen eintippt, will den Bonus, und
  // ihn stillschweigend zu verschlucken waere die schlechtere Ueberraschung.
  const [invite, setInvite] = useState(einladung ?? "");

  // Die Texte liegen in lib/loginFehler.ts — dort steht auch, warum: hier
  // stand vorher nur der Bestaetigungs-Fall, und die beiden Google-Faelle
  // (?fehler=google, ?fehler=google-aus) wurden lautlos verschluckt.
  const [error, setError] = useState<string | null>(loginFehlerText(fehler));
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  /** Sagt im Postfach-Schritt, an welche Adresse die Mail ging. */
  const [postfachAdresse, setPostfachAdresse] = useState("");
  const [resetGesendet, setResetGesendet] = useState<string | null>(null);
  /** Nur wahr, wenn der Server `email_not_confirmed` gemeldet hat. */
  const [unbestaetigt, setUnbestaetigt] = useState(false);

  /** Auf die Seite, die ohne Sitzung aufgerufen wurde. false: es gibt keine, oder der Server will woandershin. */
  function gingAnsZiel(vomServer: unknown): boolean {
    const adresse = zielStattStartseite(vomServer, ziel);
    if (!adresse) return false;
    // Ganz neu laden statt router.push: wessen Sitzung mitten in der App
    // ablief, dessen Router hat diese Seite zuletzt als Umleitung hierher
    // gesehen. Ein voller Aufruf fragt sicher den Server, mit der Sitzung.
    window.location.assign(adresse);
    return true;
  }

  async function zugangAbsenden(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Die Herkunftsfragen sind unkontrolliert (HerkunftFelder) — gelesen wie in
    // WillkommenForm, ueber die Felder des Formulars.
    const felder = new FormData(e.currentTarget);
    const herkunft = {
      quelle: String(felder.get("quelle") ?? ""),
      quelleText: String(felder.get("quelleText") ?? ""),
      werbung: felder.get("werbung") === "ja",
    };
    setError(null);
    setUnbestaetigt(false);
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "signup" ? { name, email, password, invite, ...herkunft } : { email, password }),
      });
      // Kein nacktes res.json(): ein 429 oder ein 502 von Vercel kommt als
      // Text, und "Unexpected token" waere die Meldung an den Athleten gewesen.
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.unbestaetigt) setUnbestaetigt(true);
        throw new Error(data.error ?? "Etwas ist schiefgelaufen.");
      }
      if (data.mfa) {
        setSchritt("code");
        setBusy(false);
        return;
      }
      // Mit Mailversand endet die Registrierung nicht mit einer Sitzung,
      // sondern im Postfach — der Weg fuehrt ueber den Link in der Mail.
      if (data.postfach) {
        setPostfachAdresse(data.email ?? email);
        setSchritt("postfach");
        setBusy(false);
        return;
      }
      if (gingAnsZiel(data.redirect)) return;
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
      // Kein nacktes res.json(): ein 429 oder ein 502 von Vercel kommt als
      // Text, und "Unexpected token" waere die Meldung an den Athleten gewesen.
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Ist die Sitzung weg, hilft kein weiterer Code — zurueck zum
        // Passwort, mit der echten Ursache im Fehlertext.
        if (data.neuAnmelden) {
          setSchritt("zugang");
          setCode("");
        }
        throw new Error(data.error ?? "Der Code stimmt nicht.");
      }
      if (gingAnsZiel(data.redirect)) return;
      router.push(data.redirect ?? "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
      setBusy(false);
    }
  }

  async function resetAnfordern(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/passwort-vergessen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      // Die Antwort ist immer dieselbe, ob die Adresse ein Konto hat oder
      // nicht — sonst waere dieses Formular ein Verzeichnis gueltiger Konten.
      setResetGesendet(data.meldung ?? "Wenn es zu dieser Adresse ein Konto gibt, ist die Mail unterwegs.");
    } catch {
      setResetGesendet("Wenn es zu dieser Adresse ein Konto gibt, ist die Mail unterwegs.");
    }
    setBusy(false);
  }

  // Garmin kam in einem Browser zurueck, in dem niemand angemeldet ist. Ohne ein
  // Wort dazu sieht das aus, als haette das Verbinden nicht geklappt.
  const vonGarmin = istGarminRueckkehr(ziel);
  const titel =
    schritt === "code"
      ? "Code aus deiner App"
      : schritt === "postfach"
        ? "Schau in dein Postfach"
        : schritt === "vergessen"
          ? "Passwort zurücksetzen"
          : mode === "login"
            ? vonGarmin
              ? "Fast verbunden"
              : "Willkommen zurück"
            : "Konto erstellen";
  const satz =
    schritt === "code"
      ? "Dein Konto ist mit einem zweiten Faktor geschützt. Gib den sechsstelligen Code aus deiner Authenticator-App ein."
      : schritt === "postfach"
        ? "Wir haben dir einen Link geschickt. Erst der Klick darauf schliesst die Registrierung ab."
        : schritt === "vergessen"
          ? "Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort setzt."
          : mode === "login"
            ? vonGarmin
              ? "Garmin öffnet Sniixx manchmal in einem anderen Browser. Melde dich hier einmal mit E-Mail und Passwort an, dann ist Garmin verbunden."
              : "Melde dich bei deinem Coach an."
            : "Ein Konto, ein Coach — die Einrichtung dauert ein paar Minuten.";

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-sm flex-col justify-center">
      <header className="mb-6">
        <p className="text-[12.5px] text-muted">Sniixx · Zugang</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink">
          {titel}
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{satz}</p>
      </header>

      {schritt === "postfach" ? (
        <div className="space-y-4">
          <Hinweis art="info">
            Mail an <span className="font-medium">{postfachAdresse}</span> unterwegs.
          </Hinweis>
          <p className="text-[13.5px] leading-relaxed text-muted">
            Nichts angekommen? Schau im Spam-Ordner nach. Wenn sie dort auch nicht liegt, registrier dich einfach
            nochmal mit derselben Adresse — dann schicken wir einen neuen Link, und der alte gilt nicht mehr.
          </p>
          <button
            type="button"
            onClick={() => {
              setSchritt("zugang");
              setMode("login");
              setError(null);
            }}
            className={knopfLeise}
          >
            Zurück zur Anmeldung
          </button>
        </div>
      ) : schritt === "vergessen" ? (
        <form onSubmit={resetAnfordern} className="space-y-4">
          <Feld label="E-Mail">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              required
              disabled={Boolean(resetGesendet)}
              className={eingabe}
            />
          </Feld>
          {resetGesendet ? (
            <Hinweis art="info">{resetGesendet}</Hinweis>
          ) : (
            <button type="submit" disabled={busy} className={knopfPrimaer}>
              {busy ? "Einen Moment…" : "Link schicken"}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSchritt("zugang");
              setResetGesendet(null);
              setError(null);
            }}
            className={knopfLeise}
          >
            Zurück zur Anmeldung
          </button>
        </form>
      ) : schritt === "code" ? (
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
              className={`${eingabe} tnum text-center font-[family-name:var(--font-display)] font-bold text-[24px] tracking-[0.35em]`}
            />
          </Feld>
          {error && <Hinweis art="gefahr">{error}</Hinweis>}
          <button type="submit" disabled={busy || code.length < 6} className={knopfPrimaer}>
            {busy ? "Wird geprüft …" : "Bestätigen"}
          </button>
          {/*
            Der Code-Zweig war der EINZIGE ohne Rueckweg — die beiden Nachbarn
            ("postfach", "vergessen") haben ihn seit jeher. Solange man hierher
            nur unmittelbar nach der Passwort-Eingabe kam, war das folgenlos.
            Seit die Adresse /login?schritt=code direkt hier landet, ist es das
            nicht mehr: stirbt die Sitzung zwischen Rendern und Absenden, saesse
            der Athlet sonst vor einem Formular, das nicht mehr abschliessen
            kann.
          */}
          <button
            type="button"
            onClick={() => {
              setSchritt("zugang");
              setCode("");
              setError(null);
            }}
            className={knopfLeise}
          >
            Mit Passwort neu anmelden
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
              <Feld
                label="Einladungs- oder Aktionscode (freiwillig)"
                hilfe={
                  einladung && invite === einladung
                    ? aktionsTage
                      ? `Aktionscode übernommen — du testest ${aktionsTage} Tage gratis`
                      : `aus deiner Einladung übernommen — nach deiner ersten Zahlung kommen ${bonusTage} Tage gratis dazu`
                    : `hast du einen von einem Freund? Dann gibt es nach der ersten Zahlung ${bonusTage} Tage gratis dazu`
                }
              >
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
            {mode === "signup" ? (
              <PasswortFeld
                name="password"
                wert={password}
                beiAenderung={setPassword}
                email={email}
                athletName={name}
                klasse={`${eingabe} pr-11`}
              />
            ) : (
              // BEIM ANMELDEN KEINE LAENGENGRENZE. Die Regel gilt fuer NEUE
              // Passwoerter; wer sein Konto vor dem 09.09.2026 angelegt hat,
              // kann ein kuerzeres haben — ein minLength hier wuerde ihn aus
              // seinem eigenen Konto aussperren.
              <Feld label="Passwort">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  autoComplete="current-password"
                  required
                  className={eingabe}
                />
              </Feld>
            )}

            {mode === "signup" && <HerkunftFelder werbePlattform={werbePlattform} />}

            {error && <Hinweis art="gefahr">{error}</Hinweis>}

            {/* Wer hier landet, hat das richtige Passwort — nur die Adresse ist
                noch nicht bestaetigt. Der Weg zurueck ist eine erneute
                Registrierung, die einen frischen Link schickt. */}
            {unbestaetigt && (
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                  setUnbestaetigt(false);
                }}
                className={knopfLeise}
              >
                Bestätigungsmail neu schicken
              </button>
            )}

            <button type="submit" disabled={busy} className={knopfPrimaer}>
              {busy ? "Einen Moment…" : mode === "login" ? "Anmelden" : "Weiter"}
            </button>

            {/* ── WAS TUN, WENN MAN NICHT MEHR REINKOMMT ────────────────────
                Der Reset-Mechanismus existiert vollstaendig
                (lib/passwordReset.ts, Seite /passwort-neu). Solange es keinen
                Mailversand gibt, erzeugt den LINK ausschliesslich der
                Betreiber auf /admin — dann steht hier ein Satz statt eines
                Knopfes, der eine Mail verspricht, die niemand verschickt. */}
            {mode === "login" &&
              (mailAktiv ? (
                <button
                  type="button"
                  onClick={() => {
                    setSchritt("vergessen");
                    setError(null);
                  }}
                  className={textlink}
                >
                  Passwort vergessen?
                </button>
              ) : (
                <p className="text-[12.5px] leading-relaxed text-faint">
                  Passwort vergessen? Melde dich beim Betreiber dieser Instanz — er kann dir einen einmaligen Link zum
                  Zurücksetzen erzeugen.
                </p>
              ))}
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
              {/* Ein Code im Feld kommt ueber Google mit (lib/codeCookie.ts) —
                  sonst ginge der Code vom Flyer genau hier verloren. */}
              <a
                href={mode === "signup" && invite.trim() ? `/api/auth/google?code=${encodeURIComponent(invite.trim())}` : "/api/auth/google"}
                className={knopfLeise}
              >
                Mit Google anmelden
              </a>
              {/* Dieser Satz war die letzte Stelle, die nach dem Abschalten
                  der Schranke weiter einen Code ANKUENDIGTE — direkt unter dem
                  Knopf, mit dem sich jemand ohne Code anmelden soll. Seit dem
                  Ausbau des Zwangs verlangt er keinen mehr, sondern bietet
                  einen Bonus an; damit darf er immer stehen. */}
              {mode === "signup" && (
                <p className="mt-2 text-[12px] text-faint">
                  {invite.trim()
                    ? `Dein Code ${invite.trim()} kommt mit.`
                    : `Einen Einladungscode kannst du danach eintragen — er bringt nach der ersten Zahlung ${bonusTage} Tage gratis dazu.`}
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
                setUnbestaetigt(false);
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
