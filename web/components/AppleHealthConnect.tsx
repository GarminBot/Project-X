"use client";

import { useActionState, useState } from "react";
import { connectAppleHealthAction } from "@/lib/actions";

// Apple/HealthKit bietet KEINE Web-OAuth-Schnittstelle und auch keine
// Möglichkeit, einen iOS-Kurzbefehl programmatisch zu erzeugen — ein echter
// "Verbinden"-Button wie bei Telegram ist technisch schlicht nicht möglich.
// Deshalb ist die Einrichtung hier so weit wie machbar verkürzt:
//   - Token wird per Klick erzeugt (kein separater Schritt)
//   - die fertige URL enthält Token UND Platzhalter, ein Tipp zum Kopieren
//   - der Ingest-Endpunkt akzeptiert GET mit Query-Parametern, es braucht in
//     der Kurzbefehle-App also nur EINE Aktion, keinen Header, keinen Body
//   - ist APPLE_HEALTH_SHORTCUT_URL gesetzt (einmalig von Hand erstellter,
//     als iCloud-Link veröffentlichter Kurzbefehl), wird daraus ein echter
//     Ein-Tipp-Button
export default function AppleHealthConnect({ connected }: { connected: boolean }) {
  const [result, formAction, pending] = useActionState(connectAppleHealthAction, null);
  const [copied, setCopied] = useState(false);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (result) {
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
          {result.readyUrl}
        </code>
        <button
          type="button"
          onClick={() => copy(result.readyUrl)}
          className="mt-2 rounded-full border border-brand/40 px-3 py-1 text-xs font-medium text-brand hover:bg-brand/10"
        >
          {copied ? "Kopiert ✓" : "Adresse kopieren"}
        </button>

        <p className="mt-3 font-medium">Der einfachste Weg — erst testen, dann erweitern:</p>
        <ol className="ml-4 list-decimal space-y-1">
          <li>
            Kurzbefehle-App → neuer Kurzbefehl → Aktion <strong>&quot;Inhalte von URL abrufen&quot;</strong>{" "}
            hinzufügen, die kopierte Adresse einsetzen und <strong>ohne Änderung ausführen</strong>. Es
            muss <code className="rounded bg-surface px-1">&quot;ok&quot;: true</code> zurückkommen. Damit
            weisst du: die Verbindung steht. (Die Platzhalter zählen dabei als &quot;kein Wert&quot;.)
          </li>
          <li>
            Erst jetzt die Werte anhängen: Aktion <strong>&quot;Gesundheitsdaten suchen&quot;</strong>{" "}
            davorsetzen, dort Typ wählen (z.B. Schlafanalyse), Zeitraum &quot;heute&quot;, und darunter{" "}
            <strong>&quot;Statistik berechnen&quot;</strong> (Summe für Schlaf, Durchschnitt für Ruhepuls/HRV).
            Das Ergebnis ist EINE Zahl.
          </li>
          <li>
            In der URL den Platzhalter <code className="rounded bg-surface px-1">SCHLAF</code> markieren
            und über die Variablenleiste durch das Ergebnis ersetzen. Gleiches für{" "}
            <code className="rounded bg-surface px-1">RUHEPULS</code> und{" "}
            <code className="rounded bg-surface px-1">HRV</code>.
          </li>
          <li>Zum Schluss unter Automation → &quot;Tageszeit&quot; morgens einplanen, ohne Nachfrage ausführen.</li>
        </ol>
        <p className="mt-2 text-amber-700 dark:text-amber-500">
          Meldet der Kurzbefehl <em>&quot;keine Variable ausgewählt&quot;</em>, liegt es nicht an dieser
          Adresse: eine Gesundheits-Aktion im Kurzbefehl hat dann noch keinen Datentyp gesetzt. In der
          Aktion antippen und den Typ auswählen — oder die Aktion löschen und Schritt 1 pur testen.
        </p>
        <p className="mt-2 text-zinc-500">
          Nicht benötigte Werte einfach aus der Adresse löschen — es genügt einer. Wer eine Garmin- oder
          Whoop-Verbindung hat, braucht das hier gar nicht: die liefern Schlaf, Ruhepuls und HRV bereits.
          Die Adresse ist wie ein Passwort — nicht weitergeben. Verloren? Neu erzeugen, die alte wird
          dabei ungültig.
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
