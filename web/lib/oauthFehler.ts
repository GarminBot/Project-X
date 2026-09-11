// Was ein Anbieter WIRKLICH gesagt hat, wenn der Token-Tausch scheitert.
//
// ── DAS PROBLEM ─────────────────────────────────────────────────────────────
//
// Google und Microsoft antworten beim Token-Endpunkt mit einem sehr genauen
// Grund im Rumpf:
//
//   {"error":"invalid_client",
//    "error_description":"AADSTS7000215: Invalid client secret provided. ..."}
//
// Unsere beiden Kalender-Module fingen zwei Sonderfaelle ab und warfen den
// Rest als nackte Statuszahl weg — "Microsoft-Anmeldung fehlgeschlagen (401)".
// Damit steht der Betreiber vor derselben Wand wie am 10.09.2026 bei der
// Sync-Spur: die Ursache lag vor, wurde gemessen, und war nirgends zu sehen.
// Ein 401 hat beim Token-Tausch praktisch immer genau eine Ursache, und die
// Antwort nennt sie beim Namen.
//
// ── WARUM OHNE IMPORTE ──────────────────────────────────────────────────────
//
// Wie lib/fehlerText.ts: sie wird in lib/calendar/* gebraucht, und diese
// Module haengen ihrerseits an lib/anbieterFetch.ts. Eine Datei ohne Importe
// kann in keinen Zyklus geraten.
//
// ── WAS NICHT DURCHGEREICHT WIRD ────────────────────────────────────────────
//
// Nur die Kennung (`error`) und der Anbieter-Fehlercode, nie der ganze Rumpf.
// Die Beschreibungen tragen Trace-IDs, Zeitstempel und Verzeichnis-Kennungen —
// Ballast in einer Meldung, die auf /verbindungen steht. Und niemals der
// gesendete Rumpf: dort steht das Client-Secret.

/** Anbieter-Fehlercodes, die eine eindeutige Handlung nach sich ziehen. */
// `spezifisch` heisst: die Regel haengt an genau EINEM Anbieter-Code, der
// Text nennt die Ursache damit vollstaendig. Bei den generischen Regeln
// (invalid_client & Co.) wird eine vorhandene AADSTS-Nummer angehaengt —
// sie ist der Suchbegriff, mit dem der Betreiber weiterkommt.
const BEKANNT: { muster: RegExp; text: string; spezifisch?: boolean }[] = [
  // ── Microsoft (AADSTS…) ───────────────────────────────────────────────────
  {
    muster: /AADSTS7000215/,
    spezifisch: true,
    // Der mit Abstand haeufigste Einrichtungsfehler: das Azure-Portal zeigt
    // "Wert" und "Geheimnis-ID" nebeneinander, und der Wert ist nur EINMAL
    // sichtbar — direkt nach dem Anlegen. Wer spaeter nachschaut, findet nur
    // noch die ID und kopiert sie.
    text:
      "Das Client-Secret stimmt nicht. Im Azure-Portal ist der WERT des Geheimnisses gemeint, " +
      "nicht die Geheimnis-ID — und der Wert ist nur direkt nach dem Anlegen sichtbar.",
  },
  { muster: /AADSTS7000222/, text: "Das Client-Secret ist abgelaufen — im Azure-Portal ein neues anlegen.", spezifisch: true },
  { muster: /AADSTS700016|AADSTS900023/, text: "Diese Anwendung ist im Microsoft-Verzeichnis nicht zu finden — Client-ID prüfen.", spezifisch: true },
  { muster: /AADSTS50011/, text: "Die Rückleit-Adresse ist in der App-Registrierung nicht eingetragen.", spezifisch: true },
  { muster: /AADSTS65001/, text: "Microsoft hat die Freigabe nicht erteilt. Bei einem Geschäftskonto muss ggf. die IT-Abteilung zustimmen.", spezifisch: true },
  { muster: /AADSTS70000|AADSTS54005/, text: "Der Anmeldecode war schon verbraucht oder ist abgelaufen — bitte nochmal verbinden.", spezifisch: true },
  // ── Google und allgemein (OAuth 2.0) ──────────────────────────────────────
  { muster: /"error"\s*:\s*"invalid_client"|\binvalid_client\b/, text: "Client-ID oder Client-Secret stimmen nicht." },
  { muster: /\bredirect_uri_mismatch\b/, text: "Die Rückleit-Adresse ist beim Anbieter nicht eingetragen." },
  { muster: /\binvalid_grant\b/, text: "Der Zugang ist abgelaufen oder wurde entzogen — bitte neu verbinden." },
  { muster: /\bunauthorized_client\b/, text: "Diese Anwendung darf diesen Anmeldeweg nicht benutzen — Kontotyp der Registrierung prüfen." },
  { muster: /\binvalid_scope\b/, text: "Eine angeforderte Berechtigung ist nicht freigegeben." },
];

/** Der rohe Anbieter-Code, falls keiner der bekannten passt (AADSTS… oder `error`). */
function kennung(text: string): string | null {
  const aadsts = text.match(/AADSTS\d+/)?.[0];
  if (aadsts) return aadsts;
  const feld = text.match(/"error"\s*:\s*"([a-z_]{3,40})"/)?.[1];
  return feld ?? null;
}

/**
 * Eine Meldung, die sagt, was zu tun ist — oder wenigstens, was der Anbieter
 * genannt hat.
 *
 * @param anbieter Name fuer den Satzanfang ("Microsoft", "Google").
 * @param status   HTTP-Status der Antwort.
 * @param rumpf    Antwortrumpf des Anbieters. Wird NIE ganz uebernommen.
 */
export function tokenFehlerText(anbieter: string, status: number, rumpf: string): string {
  const roh = typeof rumpf === "string" ? rumpf : "";
  const k = kennung(roh);
  for (const b of BEKANNT) {
    if (!b.muster.test(roh)) continue;
    // Spezifisch: der Text nennt die Ursache schon. Generisch: die Kennung
    // dazu, sonst ist sie weg — und mit ihr der Weg zur Anbieter-Doku.
    return b.spezifisch || !k || b.muster.test(k) ? b.text : `${b.text} (${k})`;
  }
  // Ohne erkennbare Kennung bleibt es bei der Statuszahl — aber mit dem
  // Hinweis, dass hier der Betreiber gefragt ist und nicht der Athlet.
  return k
    ? `${anbieter} hat den Zugang abgelehnt (${status}, ${k}).`
    : `${anbieter}-Anmeldung fehlgeschlagen (${status}).`;
}
