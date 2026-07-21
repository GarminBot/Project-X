"use client";

import { useActionState } from "react";
import { connectAppleHealthAction } from "@/lib/actions";

export default function AppleHealthConnect({ connected }: { connected: boolean }) {
  const [result, formAction, pending] = useActionState(connectAppleHealthAction, null);

  if (result) {
    return (
      <div className="mt-3 rounded-xl border border-brand/30 bg-brand/5 p-3 text-xs">
        <p className="font-medium text-brand">Dein persönliches Token (wird nur jetzt angezeigt):</p>
        <code className="mt-1 block overflow-x-auto rounded-lg bg-surface px-2 py-1.5 font-mono">{result.token}</code>
        <p className="mt-2 font-medium">Kurzbefehl einrichten:</p>
        <ol className="ml-4 list-decimal space-y-0.5">
          <li>iOS Kurzbefehle-App → neuer Kurzbefehl → &quot;Health-Beispiel abrufen&quot; (z.B. Schlaf, Ruhepuls)</li>
          <li>Aktion &quot;Inhalt der URL abrufen&quot; hinzufügen: POST an {result.ingestUrl}</li>
          <li>
            Header <code className="rounded bg-surface px-1">Authorization: Bearer {result.token.slice(0, 8)}…</code>,
            JSON-Body <code className="rounded bg-surface px-1">{"{\"date\":\"...\",\"sleepHours\":...}"}</code>
          </li>
          <li>Automatisierung &quot;Täglich&quot; hinzufügen, damit es jeden Morgen automatisch läuft</li>
        </ol>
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
        {pending ? "..." : connected ? "Token neu erzeugen" : "Verbinden"}
      </button>
    </form>
  );
}
