// "Mit Daten von Garmin Forerunner 965" unter den Nachrichten des Coachs.
//
// WARUM DER CODE UND NICHT DER COACH: ihm ist jede Geraetemarke verboten
// (lib/coach.ts, 5.6), und das bleibt so. Verlassen Messwerte die App, steht
// ihre Quelle aber dabei — und eine Nachricht in Telegram oder WhatsApp hat
// keinen Titel, an dem sie haengen koennte. Also haengt der Code sie als Marker
// an (lib/chatMarker.ts). Das Modell bekommt ihn nie zu sehen.
//
// WO: an jeder Nachricht, die ein Messwert ausgeloest hat (nach dem Training,
// am Morgen, Alarm, Schlaf-Korrektur, /status). An einer Antwort im Messenger
// einmal am Tag: unter jeder einzelnen laese sie niemand mehr. Im Web-Chat steht
// sie fest im Kopf (app/coach/page.tsx).
//
// Waechter: tests/coachQuelle.test.mjs.
import { leseMarker, quellenMarker } from "./chatMarker";
import { garminGeraete, quellenDerEinheiten, quellenDerTage, vereineQuellen } from "./garminNennung";

const MESSWERTE = ["sleepHours", "restingHr", "hrv", "stressScore", "bodyBattery", "steps", "weightKg", "bodyFatPct", "vo2max"] as const;

type Tag = { source: string; herkunft?: Partial<Record<string, { quelle: string }>> } & Partial<Record<(typeof MESSWERTE)[number], unknown>>;
export type Messwerte = { einheiten?: Parameters<typeof quellenDerEinheiten>[0]; tage?: readonly Tag[] };

/** Der Marker fuer eine Nachricht aus diesen Einheiten und Tageswerten — leer, wenn nichts davon von Garmin ist. */
export function coachQuelle({ einheiten = [], tage = [] }: Messwerte): string {
  return quellenMarker(garminGeraete(vereineQuellen(quellenDerEinheiten(einheiten), quellenDerTage(tage, MESSWERTE))));
}

/** Haengt den Marker unter den Text. */
export const mitQuelle = (text: string, marker: string): string => (marker ? `${text}\n\n${marker}` : text);

const TAG_MS = 86_400_000;

/** Fuer Antworten im Messenger: nur, wenn sie in den letzten 24 Stunden unter keiner Nachricht stand. */
export function tagesQuelle(werte: Messwerte, verlauf: readonly { role: string; content: string; createdAt: Date }[], jetzt = Date.now()): string {
  const schonDa = verlauf.some((m) => m.role === "assistant" && jetzt - m.createdAt.getTime() < TAG_MS && leseMarker(m.content).quelle);
  return schonDa ? "" : coachQuelle(werte);
}
