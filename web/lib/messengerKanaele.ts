// Welche Messenger sich gerade neu verbinden lassen.
//
// WARUM EIN EIGENES MODUL FUER EINE ZEILE: es gibt DREI Wege, eine
// Messenger-Verknuepfung anzulegen — die Karte auf /verbindungen, die
// Verbindungs-Karte im Chat (components/ChatVerbindungen.tsx, ausgeloest vom
// [[verbinden]]-Marker des Coachs) und die Server Action generateLinkCode
// selbst. Ein Schalter, der nur an einer davon haengt, laesst die anderen
// beiden offen; genau so bleibt eine "abgeschaltete" Funktion erreichbar.
//
// Der Riegel gehoert deshalb in die ACTION, nicht in die Oberflaeche: die
// Oberflaeche entscheidet nur, ob ein Knopf zu sehen ist. Ein abgeschickter
// Formular-POST kommt auch ohne sichtbaren Knopf an.
//
// WhatsApp ist vorerst aus, weil Meta jede Konversation einzeln in Rechnung
// stellt. Es ist NICHT ausgebaut: Webhook, Versand (lib/whatsapp.ts) und die
// Zustellung (lib/deliver.ts) bleiben vollstaendig — ein bestehender Zugang
// funktioniert weiter und laesst sich weiterhin trennen. Zum Wiederanschalten
// reicht die eine Zeile hier plus `envReady` in app/verbindungen/page.tsx.
export const WHATSAPP_VERBINDEN_AUS = true;

/** Kann sich jemand mit diesem Kanal NEU verknuepfen? */
export function kanalVerbindbar(kanal: "telegram" | "whatsapp"): boolean {
  return !(kanal === "whatsapp" && WHATSAPP_VERBINDEN_AUS);
}
