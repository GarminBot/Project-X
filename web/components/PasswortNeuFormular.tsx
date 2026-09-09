"use client";

// Das Formular hinter einem Reset-Link.
//
// Eigene Client-Komponente, weil die Live-Ansicht Zustand braucht und
// app/passwort-neu/page.tsx eine Server-Komponente ist. Die Server Action
// wird unveraendert durchgereicht — der Weg zum Server bleibt derselbe.
//
// ── WARUM HIER EIN PUNKT FEHLT ─────────────────────────────────────────────
// Die Seite ist oeffentlich (proxy.ts): wer den Link oeffnet, ist NICHT
// angemeldet, und die Seite kennt weder Namen noch Adresse des Kontos. Den
// Punkt "enthaelt weder Namen noch Adresse" kann sie deshalb nicht anzeigen,
// ohne beides ins HTML zu schreiben. Er wird trotzdem geprueft — auf dem
// Server, in loeseResetEin, und zwar VOR dem Verbrauchen des Links. Damit die
// Ansicht nicht luegt, kuendigt die Fussnote ihn an.

import { setzeNeuesPasswortAction } from "@/lib/actions";
import PasswortFeld from "@/components/PasswortFeld";
import SubmitButton from "@/components/SubmitButton";
import { Hinweis } from "@/components/dashboard/Bausteine";

export default function PasswortNeuFormular({
  token,
  fehler,
  knopfKlasse,
  eingabeKlasse,
}: {
  token: string;
  fehler?: string;
  knopfKlasse: string;
  eingabeKlasse: string;
}) {
  return (
    <form action={setzeNeuesPasswortAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <PasswortFeld
        name="passwort"
        label="Neues Passwort"
        autoFocus
        klasse={`${eingabeKlasse} pr-11`}
        // Ohne Kontext stuende der Punkt dauerhaft auf gruen — die Fussnote
        // sagt stattdessen, dass er beim Speichern trotzdem gilt.
        ohnePunkte={["persoenlich"]}
        fussnote="Dein Name und deine E-Mail-Adresse dürfen nicht darin vorkommen — das prüfen wir beim Speichern."
      />
      {fehler && <Hinweis art="gefahr">{fehler}</Hinweis>}
      <SubmitButton pendingText="Setze…" className={knopfKlasse}>
        Passwort setzen
      </SubmitButton>
    </form>
  );
}
