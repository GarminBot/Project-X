// Welche Messenger sich gerade neu verbinden lassen — EINE Regel.
//
// WARUM EIN EIGENES MODUL: es gibt DREI Wege, eine Messenger-Verknuepfung
// anzulegen — die Zeile im Coach-Chat (components/coach/CoachEinstellungen.tsx),
// die Verbindungs-Karte im Chat (components/ChatVerbindungen.tsx, ausgeloest
// vom [[verbinden]]-Marker des Coachs) und die Server Action generateLinkCode
// selbst. Ein Schalter, der nur an einer davon haengt, laesst die anderen
// beiden offen.
//
// Der Riegel gehoert deshalb in die ACTION, nicht in die Oberflaeche: die
// Oberflaeche entscheidet nur, ob ein Knopf zu sehen ist. Ein abgeschickter
// Formular-POST kommt auch ohne sichtbaren Knopf an. Die beiden Oberflaechen
// bekommen das Ergebnis vom Server (`verbindbar`) — die Karte im Chat laeuft
// im Browser und kennt die Umgebungsvariablen nicht.
//
// ── WHATSAPP (seit 26.09.2026) ─────────────────────────────────────────────
// Vom 31.08. bis 26.09.2026 war WhatsApp hart abgeschaltet, Begruendung:
// "Meta stellt jede Konversation einzeln in Rechnung". Dieses Preismodell
// endete am 01.07.2025. Seither sind Antworten gratis, und nur eine Vorlage
// nach 24 h Stille kostet (0.0142 €); gemessen 1.70–3.76 € im Monat fuer alle
// Athleten zusammen. Jetzt entscheidet die Einrichtung:
//   - ohne Zugangsdaten (Token, Nummer, App-Geheimcode): fuer niemanden;
//   - mit Zugangsdaten: fuer Admins, zum Testen (ANLEITUNG-WHATSAPP.md,
//     Schritt 12);
//   - mit WHATSAPP_FREIGEGEBEN=1: fuer alle (Schritt 13).
// Ein bestehender Zugang bleibt in jedem Fall sichtbar und trennbar.

const gesetzt = (wert: string | undefined) => Boolean(wert?.trim());

// Wörtlich "process.env" mit dem Namen dahinter: tests/umgebung.test.mjs haelt die Liste der
// Variablen an genau dieser Schreibweise gegen den Code.

/** Kann die App an WhatsApp senden? (Token und Absendernummer.) */
export function whatsappSendebereit(): boolean {
  return gesetzt(process.env.WHATSAPP_TOKEN) && gesetzt(process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/**
 * Senden UND Empfangen. Ohne App-Geheimcode lehnt der Webhook jede
 * eingehende Nachricht ab (lib/whatsappWebhook.ts) — eine Verknuepfung
 * endete dann beim "LINK …", das nie ankommt.
 */
export function whatsappKonfiguriert(): boolean {
  return whatsappSendebereit() && gesetzt(process.env.WHATSAPP_APP_SECRET);
}

/** Fuer alle Athleten freigegeben (ANLEITUNG-WHATSAPP.md, Schritt 13)? */
export function whatsappFuerAlle(): boolean {
  return process.env.WHATSAPP_FREIGEGEBEN?.trim() === "1";
}

/** Kann sich jemand mit diesem Kanal NEU verknuepfen? */
export function kanalVerbindbar(kanal: "telegram" | "whatsapp", opts: { admin?: boolean } = {}): boolean {
  if (kanal === "telegram") return true;
  return whatsappKonfiguriert() && (whatsappFuerAlle() || opts.admin === true);
}
