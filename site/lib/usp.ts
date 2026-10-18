/**
 * Die USP-Kacheln unter dem Hero (content/start/usp.md): Titel, Satz und das
 * Zeichen dazu. Gelesen in components/UspLeiste.tsx.
 *
 * Ohne Laufzeit-Importe, damit der Test die Regel direkt ausfuehrt
 * (tests/start.test.mjs; der Test-Lader kennt keine Importe ohne Endung) —
 * deshalb bekommt die Funktion die schon zerlegten Abschnitte.
 *
 * Ein Titel ohne Zeichen bricht den Bau, statt ohne Bild dazustehen (wie
 * FAHRPLAN in app/page.tsx).
 */
export type ZeichenName = "chat" | "uhr" | "morgen" | "plan" | "bremse" | "person";

export const USP_ZEICHEN: Record<string, ZeichenName> = {
  "Alles per Chat": "chat",
  "Training auf der Uhr": "uhr",
  "Analyse am Morgen": "morgen",
  "Plan, der nachrechnet": "plan",
  "Bremst vor Überlastung": "bremse",
  "Persönlich eingerichtet": "person",
};

export type UspPunkt = { titel: string; text: string; zeichen: ZeichenName };

/** `teile`: abschnitte(text).teile aus lib/kopf.ts. */
export function uspPunkteAus(teile: { titel: string; text: string }[]): UspPunkt[] {
  return teile.map((t) => {
    const zeichen = USP_ZEICHEN[t.titel];
    if (!zeichen) throw new Error(`USP ohne Zeichen: „${t.titel}" — in site/lib/usp.ts (USP_ZEICHEN) eintragen.`);
    return { titel: t.titel, text: t.text, zeichen };
  });
}
