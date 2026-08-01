"use client";

import { useActionState, useState } from "react";
import { connectAppleHealthAction } from "@/lib/actions";

// Apple/HealthKit bietet KEINE Web-OAuth-Schnittstelle und keinen
// serverseitigen Zugriff (developer.apple.com/documentation/healthkit):
// Gesundheitsdaten verlassen das iPhone ausschliesslich, wenn eine App AUF DEM
// GERAET sie verschickt. Ein echter "Verbinden"-Button wie bei Telegram ist
// deshalb prinzipiell unmoeglich — auch mit einem API-Schluessel.
//
// Empfohlener Weg ist daher eine fertige Export-App aus dem App Store (Health
// Auto Export & Co.), die im Hintergrund an eine frei waehlbare URL postet:
// der Athlet fuegt nur die Adresse ein, keine Feldzuordnung, kein Kurzbefehl.
// Ihr Payload-Format versteht der Ingest-Endpunkt direkt, siehe
// lib/appleHealthPayload.ts.
//
// Der Kurzbefehl-Weg bleibt als gratis Rueckfallebene aufklappbar bestehen
// (Token + Platzhalter in der URL, GET genuegt) — er funktioniert weiterhin,
// verlangt aber Handarbeit pro Wert.
export default function AppleHealthConnect({ connected }: { connected: boolean }) {
  const [result, formAction, pending] = useActionState(connectAppleHealthAction, null);
  const [copied, setCopied] = useState(false);
  const [copiedApp, setCopiedApp] = useState(false);

  async function copy(text: string, app = false) {
    const setze = app ? setCopiedApp : setCopied;
    try {
      await navigator.clipboard.writeText(text);
      setze(true);
      setTimeout(() => setze(false), 2000);
    } catch {
      setze(false);
    }
  }

  if (result) {
    // Für die Export-App genügt Adresse + Token — sie schickt die Werte selbst
    // im Body mit. Die Platzhalter der Kurzbefehl-Variante stören dort nur.
    const appUrl = `${result.ingestUrl}?token=${result.readyUrl.split("token=")[1]?.split("&")[0] ?? ""}`;
    return (
      <div className="mt-3 rounded-xl border border-brand/30 bg-brand/5 p-3 text-xs">
        {result.shortcutUrl && (
          <a
            href={result.shortcutUrl}
            target="_blank"
            rel="noreferrer"
            className="mb-3 block rounded-full bg-brand px-4 py-2 text-center text-sm font-medium text-brand-foreground hover:opacity-90"
          >
            Kurzbefehl aufs iPhone laden
          </a>
        )}

        <p className="font-medium text-brand">Deine persönliche Adresse (wird nur jetzt angezeigt):</p>
        <code className="mt-1 block overflow-x-auto rounded-lg bg-surface px-2 py-1.5 font-mono break-all">
          {appUrl}
        </code>
        <button
          type="button"
          onClick={() => copy(appUrl, true)}
          className="mt-2 rounded-full border border-brand/40 px-3 py-1 text-xs font-medium text-brand hover:bg-brand/10"
        >
          {copiedApp ? "Kopiert ✓" : "Adresse kopieren"}
        </button>

        <p className="mt-3 font-medium text-brand">So einrichten — ohne Kurzbefehl:</p>
        <p className="mt-1">
          Apple bietet für Health <strong>keine Web-Schnittstelle</strong>: Daten verlassen das iPhone
          nur, wenn eine App auf dem Gerät sie verschickt. Eine fertige App übernimmt das automatisch im
          Hintergrund — danach musst du nie wieder etwas antippen.
        </p>
        <ol className="ml-4 mt-1 list-decimal space-y-1">
          <li>
            <strong>Health Auto Export</strong> aus dem App Store laden (die REST-API-Funktion ist
            kostenpflichtig, ca. 6 $/Jahr oder 25 $ einmalig) und den Zugriff auf Apple Health erlauben.
          </li>
          <li>
            In der App: <strong>Automations → Add Automation → REST API</strong>.
          </li>
          <li>
            Bei <strong>URL</strong> die Adresse von oben einsetzen — sie enthält dein Token, du brauchst
            keinen Header. Format <strong>JSON</strong>, Intervall z.B. stündlich.
          </li>
          <li>
            Bei den Daten mindestens <strong>Sleep Analysis</strong>, <strong>Resting Heart Rate</strong>{" "}
            und <strong>Heart Rate Variability</strong> auswählen — dazu <strong>Workouts</strong>, wenn
            du mit der Apple Watch trainierst.
          </li>
          <li>
            Einmal <strong>Run Now</strong> antippen. Kommt{" "}
            <code className="rounded bg-surface px-1">&quot;ok&quot;: true</code> zurück, steht die
            Verbindung — die Antwort listet unter <em>erkannt</em> auf, welche Werte angekommen sind.
          </li>
        </ol>
        <p className="mt-1 text-zinc-500">
          iOS lässt solche Übertragungen nur laufen, wenn das iPhone entsperrt ist — der genaue Zeitpunkt
          schwankt daher etwas.
        </p>

        <p className="mt-3 font-medium">Ernährung aus Cronometer</p>
        <p className="mt-1">
          Cronometer schreibt seine Tageswerte nach Apple Health und kommt darüber automatisch hier an —
          du erfasst also nichts doppelt. In Cronometer:{" "}
          <strong>Mehr → Apps &amp; Geräte verbinden → Apple Health</strong> aktivieren. Danach in der
          Export-App zusätzlich <strong>Dietary Energy</strong>, <strong>Carbohydrates</strong>,{" "}
          <strong>Protein</strong> und <strong>Total Fat</strong> auswählen.
        </p>
        <p className="mt-1 text-zinc-500">
          Kommen Werte aus Cronometer, gelten für diesen Tag NUR sie — deine Essensfotos werden dann
          nicht zusätzlich gezählt, sonst stünde alles doppelt in der Bilanz.
        </p>

        <details className="mt-3">
          <summary className="cursor-pointer font-medium">Ohne Zusatz-App: per Kurzbefehl (gratis, aber Handarbeit)</summary>
          <p className="mt-1">Dieselbe Adresse, aber mit Platzhaltern zum Ersetzen:</p>
          <code className="mt-1 block overflow-x-auto rounded-lg bg-surface px-2 py-1.5 font-mono break-all">
            {result.readyUrl}
          </code>
          <button
            type="button"
            onClick={() => copy(result.readyUrl)}
            className="mt-1 rounded-full border border-brand/40 px-3 py-1 text-xs font-medium text-brand hover:bg-brand/10"
          >
            {copied ? "Kopiert ✓" : "Adresse kopieren"}
          </button>
          <ol className="ml-4 mt-2 list-decimal space-y-1">
            <li>
              Kurzbefehle-App → neuer Kurzbefehl → Aktion{" "}
              <strong>&quot;Inhalte von URL abrufen&quot;</strong>, Adresse einsetzen und{" "}
              <strong>ohne Änderung ausführen</strong>. Es muss{" "}
              <code className="rounded bg-surface px-1">&quot;ok&quot;: true</code> zurückkommen.
            </li>
            <li>
              Dann pro Wert eine Aktion <strong>&quot;Gesundheitsdaten suchen&quot;</strong> davorsetzen
              (Typ wählen, Zeitraum &quot;heute&quot;) plus{" "}
              <strong>&quot;Statistik berechnen&quot;</strong> (Summe für Schlaf und Nährwerte,
              Durchschnitt für Ruhepuls/HRV).
            </li>
            <li>
              Die Platzhalter <code className="rounded bg-surface px-1">SCHLAF</code>,{" "}
              <code className="rounded bg-surface px-1">RUHEPULS</code>,{" "}
              <code className="rounded bg-surface px-1">HRV</code>,{" "}
              <code className="rounded bg-surface px-1">KALORIEN</code>,{" "}
              <code className="rounded bg-surface px-1">KOHLENHYDRATE</code>,{" "}
              <code className="rounded bg-surface px-1">PROTEIN</code>,{" "}
              <code className="rounded bg-surface px-1">FETT</code> durch die jeweilige Variable
              ersetzen. Nicht benötigte einfach löschen.
            </li>
            <li>Unter Automation → &quot;Tageszeit&quot; einplanen, ohne Nachfrage ausführen.</li>
          </ol>
          <p className="mt-2 text-amber-700 dark:text-amber-500">
            Meldet der Kurzbefehl <em>&quot;keine Variable ausgewählt&quot;</em>, liegt es nicht an der
            Adresse: eine Gesundheits-Aktion hat dann noch keinen Datentyp gesetzt.
          </p>
        </details>

        <p className="mt-3 text-zinc-500">
          Wer Garmin oder Whoop verbunden hat, braucht das hier gar nicht: die liefern Schlaf, Ruhepuls
          und HRV bereits. Die Adresse ist wie ein Passwort — nicht weitergeben. Verloren? Neu erzeugen,
          die alte wird dabei ungültig.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction}>
      <button
        type="submit"
        disabled={pending}
        className="shrink-0 rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-brand-foreground hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "..." : connected ? "Neu einrichten" : "Verbinden"}
      </button>
    </form>
  );
}
