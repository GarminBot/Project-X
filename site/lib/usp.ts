/**
 * Die sechs Punkte unter dem Hero (content/start/usp.md): Titel und Satz.
 * Gelesen in components/UspLeiste.tsx. Ein Punkt ohne Satz bricht den Bau.
 *
 * Ohne Laufzeit-Importe, damit der Test die Regel direkt ausfuehrt
 * (tests/start.test.mjs; der Test-Lader kennt keine Importe ohne Endung) —
 * deshalb bekommt die Funktion die schon zerlegten Abschnitte.
 */
export type UspPunkt = { titel: string; text: string };

/** `teile`: abschnitte(text).teile aus lib/kopf.ts. */
export function uspPunkteAus(teile: UspPunkt[]): UspPunkt[] {
  return teile.map((t) => {
    if (!t.text.trim()) throw new Error(`USP ohne Satz: „${t.titel}“ (content/start/usp.md).`);
    return { titel: t.titel, text: t.text };
  });
}
