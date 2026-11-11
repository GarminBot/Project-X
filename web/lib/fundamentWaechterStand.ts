// Steht der Waechter der Fundamentphase gerade? Eine Zeile in sent_notifications, die
// die Planpflege setzt (lib/fundamentPflege.ts) und zuruecknimmt, sobald wieder ein
// Reiz kommt. Eigenes Modul, damit /plan dafuer nicht den Versand (Telegram, Chat)
// mitladen muss.

import { wurdeGesendet } from "./repo";

export const WAECHTER_MELDUNG = { kind: "fundament-waechter", dedupKey: "aktiv" } as const;

/** Fuer /plan: hat die Planpflege den Waechter gemeldet und nicht zurueckgesetzt? */
export async function waechterGemeldet(userId: string): Promise<boolean> {
  return wurdeGesendet(userId, WAECHTER_MELDUNG.kind, WAECHTER_MELDUNG.dedupKey).catch(() => false);
}
