// Mailversand ueber Resend — der einzige Weg, auf dem dieses Projekt E-Mails
// verschickt.
//
// ── WARUM ES DAS BRAUCHT ───────────────────────────────────────────────────
// Bis hierher gab es keinen Versand (gemessen: kein nodemailer, kein SMTP,
// keine Route). Drei Dinge haengen daran und waren deshalb nicht baubar: die
// Bestaetigung der E-Mail-Adresse, der Passwort-Reset (der Mechanismus steht
// seit Wochen, nur die Zustellung fehlte) und die Einladung.
//
// ── DAS MUSTER IST GELIEHEN, NICHT NEU ─────────────────────────────────────
// Zwei Eigenschaften uebernimmt dieses Modul woertlich von lib/deliver.ts,
// weil sie sich dort bewaehrt haben:
//
//   1. VORAB pruefen, ob der Kanal ueberhaupt konfiguriert ist, BEVOR etwas
//      Teures passiert (`mailVersandKonfiguriert`). Ohne diese Pruefung
//      erzeugt jeder Aufrufer erst einen Bestaetigungs-Link, ein Token oder
//      eine Einladung — und stellt danach fest, dass nichts zugestellt werden
//      kann. Bei der Registrierung waere das Ergebnis ein Konto, zu dem nie
//      eine Mail geht.
//   2. NIE WERFEN. `sendeMail` gibt `{ok, fehler}` zurueck, damit der
//      Aufrufer ehrlich protokollieren kann statt pauschal "gesendet" zu
//      melden — genau der Fehler, den dieses Projekt bei den proaktiven
//      Nachrichten schon hatte.
//
// ── WAS DIESES MODUL BEWUSST NICHT TUT ─────────────────────────────────────
// Es fuehrt keine Warteschlange und keinen Wiederhol-Lauf ueber Prozessgrenzen
// hinweg. Alle drei Anwendungsfaelle sind synchron und vom Athleten
// ausgeloest: er wartet gerade auf die Antwort und kann es selbst nochmal
// versuchen. Eine Warteschlange waere Zustand ausserhalb der Datenbank und
// braeuchte nach der Projektregel eine eigene Begruendung.
import { publicAppUrl } from "./appUrl";

/** Resends Endpunkt fuer eine einzelne Mail. Belegt: resend.com/docs/api-reference/emails/send-email */
const RESEND_ENDPUNKT = "https://api.resend.com/emails";

/**
 * Wie oft ein Versand wiederholt wird. Wie ZUSTELL_VERSUCHE in deliver.ts:
 * ein einzelner Netzaussetzer darf eine Registrierung nicht kosten.
 */
const VERSUCHE = 3;

/** Resend erlaubt 10 Anfragen pro Sekunde und antwortet sonst mit 429. */
const WARTE_MS = [400, 1200];

/**
 * Der Absender. Muss zu einer bei Resend verifizierten Domain gehoeren, sonst
 * lehnt der Dienst ab — deshalb ist er eine Umgebungsvariable und keine
 * Konstante: die Domain kann wechseln, ohne dass jemand Code anfasst.
 */
function absender(): string {
  return process.env.MAIL_ABSENDER?.trim() || "Sniixx <coach@sniixx.com>";
}

/**
 * Ist der Versand ueberhaupt eingerichtet?
 *
 * Dieselbe Rolle wie `schluesselVorhanden` in lib/llm/aufruf.ts: die Frage
 * wird VOR dem teuren Schritt gestellt. Wer sie mit nein beantwortet bekommt,
 * darf keinen Zustand erzeugen, der eine Mail voraussetzt.
 */
export function mailVersandKonfiguriert(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export type MailErgebnis = { ok: true; id: string | null } | { ok: false; fehler: string };

export type Mail = {
  an: string;
  betreff: string;
  /** Reiner Text. Pflicht — auch wenn html dabei ist, denn nicht jedes Postfach zeigt HTML. */
  text: string;
  html?: string;
  /**
   * Verhindert Doppelversand, wenn derselbe Aufruf wiederholt wird (Resend
   * haelt den Schluessel 24 Stunden). Nur setzen, wo eine Wiederholung
   * WIRKLICH dieselbe Mail meint — bei einem neuen Bestaetigungs-Token ist
   * das gerade nicht der Fall, denn der alte Token gilt dann nicht mehr.
   */
  idempotenzSchluessel?: string;
};

/**
 * Verschickt eine Mail. Wirft nie.
 *
 * Der Rueckgabewert ist absichtlich unterscheidbar: `ok:false` mit Grund,
 * damit der Aufrufer entscheiden kann, ob er den Vorgang abbricht (Registrierung)
 * oder nur protokolliert (Einladung).
 */
export async function sendeMail(mail: Mail): Promise<MailErgebnis> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    return { ok: false, fehler: "Mailversand ist nicht eingerichtet (RESEND_API_KEY fehlt)." };
  }
  const empfaenger = mail.an.trim();
  if (!empfaenger || !empfaenger.includes("@")) {
    return { ok: false, fehler: "Keine gültige Empfängeradresse." };
  }

  const kopf: Record<string, string> = {
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  };
  if (mail.idempotenzSchluessel) kopf["Idempotency-Key"] = mail.idempotenzSchluessel.slice(0, 256);

  let letzterFehler = "unbekannt";
  for (let versuch = 0; versuch < VERSUCHE; versuch++) {
    try {
      const antwort = await fetch(RESEND_ENDPUNKT, {
        method: "POST",
        headers: kopf,
        body: JSON.stringify({
          from: absender(),
          to: [empfaenger],
          subject: mail.betreff,
          text: mail.text,
          ...(mail.html ? { html: mail.html } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (antwort.ok) {
        const daten = (await antwort.json().catch(() => null)) as { id?: string } | null;
        return { ok: true, id: daten?.id ?? null };
      }
      const koerper = await antwort.text().catch(() => "");
      letzterFehler = `Resend antwortete ${antwort.status}: ${koerper.slice(0, 200)}`;
      // 4xx ausser 429 sind Eingabefehler — eine Wiederholung aendert daran
      // nichts und verbrennt nur Zeit, waehrend der Athlet wartet.
      if (antwort.status >= 400 && antwort.status < 500 && antwort.status !== 429) {
        return { ok: false, fehler: letzterFehler };
      }
    } catch (err) {
      letzterFehler = err instanceof Error ? err.message : String(err);
    }
    if (versuch < VERSUCHE - 1) {
      await new Promise((r) => setTimeout(r, WARTE_MS[versuch] ?? 1200));
    }
  }
  return { ok: false, fehler: letzterFehler };
}

// ── DIE DREI MAILS ─────────────────────────────────────────────────────────
//
// Bewusst hier und nicht bei den Aufrufern: so steht der Ton an einer Stelle,
// und eine Aenderung an der Anrede trifft nicht drei Dateien. Kein HTML —
// eine Textmail kommt ueberall an, landet seltener im Spam und hat bei drei
// Saetzen keinen Nachteil.

/**
 * Die zwei Links, die in Mails stehen — an EINER Stelle gebaut.
 *
 * Nicht in den Routen, die sie auswerten: sonst gaebe es zwei Orte, an denen
 * Pfad und Parametername stehen, und ein Tippfehler faellt erst auf, wenn ein
 * Athlet auf einen toten Link klickt.
 */
export function bestaetigungsLink(token: string): string {
  return `${publicAppUrl()}/api/auth/bestaetigen?token=${encodeURIComponent(token)}`;
}

export function resetLink(token: string): string {
  return `${publicAppUrl()}/passwort-neu?token=${encodeURIComponent(token)}`;
}

export function bestaetigungsMail(name: string, link: string): Omit<Mail, "an"> {
  return {
    betreff: "Bestätige deine E-Mail-Adresse",
    text: [
      `Hallo ${name}`,
      "",
      "Klick auf diesen Link, dann geht es mit der Einrichtung weiter:",
      link,
      "",
      "Der Link gilt 24 Stunden. Wenn du dich nicht registriert hast, ignorier diese Mail einfach — ohne den Klick passiert nichts.",
    ].join("\n"),
  };
}

/**
 * Jemand hat versucht, sich mit einer Adresse zu registrieren, die schon ein
 * Konto hat.
 *
 * Der Grund fuer diese Mail ist nicht Hoeflichkeit, sondern Datenschutz: seit
 * die Registrierung offen ist, waere ein "diese Adresse ist schon vergeben" im
 * Formular ein Verzeichnis aller Kunden. Die Antwort im Browser ist deshalb
 * dieselbe wie bei einer frischen Registrierung, und die Wahrheit steht hier —
 * lesbar nur fuer den, dem die Adresse gehoert.
 */
export function kontoBestehtMail(name: string): Omit<Mail, "an"> {
  return {
    betreff: "Du hast bereits ein Konto bei Sniixx",
    text: [
      `Hallo ${name}`,
      "",
      "Gerade wurde versucht, sich mit deiner E-Mail-Adresse bei Sniixx zu registrieren.",
      "Du hast hier schon ein Konto — melde dich einfach an:",
      `${publicAppUrl().replace(/\/+$/, "")}/login`,
      "",
      "Passwort vergessen? Auf derselben Seite gibt es den Link dazu.",
      "",
      "Warst du das nicht, musst du nichts tun. Ohne dein Passwort kommt niemand in dein Konto.",
    ].join("\n"),
  };
}

export function resetMail(name: string, link: string, gueltigMinuten: number): Omit<Mail, "an"> {
  return {
    betreff: "Neues Passwort setzen",
    text: [
      `Hallo ${name}`,
      "",
      "Über diesen Link setzt du ein neues Passwort:",
      link,
      "",
      `Der Link gilt ${gueltigMinuten} Minuten und nur einmal.`,
      "",
      "Wenn du das nicht angefordert hast, ist nichts passiert — dein bisheriges Passwort gilt weiter. Dann kannst du diese Mail löschen.",
    ].join("\n"),
  };
}

/**
 * Der Link aus der Einladungsmail — er TRAEGT den Code.
 *
 * Der Empfaenger soll ihn nicht abtippen: acht Zeichen aus einer Mail in ein
 * Formular zu uebertragen ist genau die Stelle, an der eine Einladung
 * versandet (Tippfehler, Zwischenablage auf dem Handy, Zeilenumbruch der
 * Mail-App). Ein Klick oeffnet die Registrierung mit ausgefuelltem Feld.
 *
 * Der Parameter heisst `einladung` und nicht `code`: `?code=` ist der
 * OAuth-Rueckweg, und zwei Bedeutungen fuer denselben Namen auf derselben
 * Domain sind eine Falle, die man nur einmal stellt.
 */
export function einladungsLink(code: string): string {
  return `${publicAppUrl()}/login?einladung=${encodeURIComponent(code)}`;
}

export function einladungsMail(code: string, vonName: string | null): Omit<Mail, "an"> {
  return {
    betreff: "Deine Einladung zu Sniixx",
    text: [
      vonName ? `${vonName} hat dich zu Sniixx eingeladen.` : "Du bist zu Sniixx eingeladen.",
      "",
      "Sniixx ist ein Trainingsbegleiter, der deine Uhr, deinen Plan und deine Ernährung zusammenbringt.",
      "",
      `Hier registrieren — der Code ist im Link schon dabei: ${einladungsLink(code)}`,
      "",
      `Falls der Link nicht klickbar ist, lautet dein Einladungscode: ${code}`,
      "",
      "Der Code gilt einmal.",
    ].join("\n"),
  };
}
