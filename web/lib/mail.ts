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
import { ANBIETER } from "./anbieter";
import { anrede, baueMail } from "./mailLayout";
import { vorname } from "./vorname";
import { PROBEZEIT_TAGE } from "./probezeit";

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
 * Wohin eine Antwort geht.
 *
 * Verschickt wird ueber `coach@sniixx.com` — eine Adresse, die dem Versand
 * gehoert. Wer auf eine dieser Mails ANTWORTET, will aber einen Menschen
 * erreichen, und eine Antwort, die in einem Postfach landet, das niemand
 * oeffnet, ist schlimmer als gar keine Antwortmoeglichkeit: der Absender
 * glaubt, er habe sich gemeldet.
 *
 * Deshalb `Reply-To`. Der Empfaenger druckt in seinem Programm einfach auf
 * "Antworten", und die Mail geht an das Postfach, das gelesen wird.
 */
function antwortAn(): string {
  return process.env.MAIL_ANTWORT_AN?.trim() || ANBIETER.mail;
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
  /**
   * Zusaetzliche Kopfzeilen der Mail, heute nur List-Unsubscribe und
   * List-Unsubscribe-Post fuer den Wochen-Essplan (lib/abmelden.ts). Resend
   * reicht sie unveraendert weiter.
   */
  kopfzeilen?: Record<string, string>;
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
          reply_to: antwortAn(),
          subject: mail.betreff,
          text: mail.text,
          ...(mail.html ? { html: mail.html } : {}),
          ...(mail.kopfzeilen && Object.keys(mail.kopfzeilen).length > 0 ? { headers: mail.kopfzeilen } : {}),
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

// ── DIE VIER KONTO-MAILS ───────────────────────────────────────────────────
//
// Bewusst hier und nicht bei den Aufrufern: so steht der Ton an einer Stelle,
// und eine Aenderung an der Anrede trifft nicht drei Dateien.
//
// Jede beschreibt ihren Inhalt EINMAL als Bloecke; `baueMail` (lib/mailLayout.ts)
// macht daraus die HTML- und die Textfassung. Beide gehen raus — der Text ist
// das, was die Vorschauzeile im Postfach und ein Vorleseprogramm lesen.
//
// Die Anrede kommt ueberall aus `anrede()`: bis zum 20.09.2026 grussten diese
// vier mit dem VOLLEN Namen ("Hallo Lena Brunner"), waehrend die zwei
// Probezeit-Mails den Vornamen nahmen. Zwei Anreden fuer dieselbe Person,
// derselbe Bruch, den lib/vorname.ts am 08.09.2026 fuers Dashboard geloest hat.

/**
 * Die Links, die in Mails stehen — an EINER Stelle gebaut.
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

export function loginLink(): string {
  return `${publicAppUrl().replace(/\/+$/, "")}/login`;
}

export function aboLink(): string {
  return `${publicAppUrl().replace(/\/+$/, "")}/abo`;
}

export function bestaetigungsMail(name: string | null, link: string): Omit<Mail, "an"> {
  return {
    betreff: "Bestätige deine E-Mail-Adresse",
    ...baueMail({
      titel: "Nur noch ein Klick",
      vorschau: "Adresse bestätigen, dann geht es mit der Einrichtung weiter.",
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(name)} — danach geht es mit der Einrichtung weiter: Sportart, Geräte, deine Woche.`,
        },
        { art: "knopf", text: "E-Mail-Adresse bestätigen", href: link },
        // Muss zu Supabases "Email OTP Expiration" passen (Vorgabe 3600 s;
        // Supabase raet von mehr ab). Bis zum 31.10.2026 stand hier "24 Stunden".
        { art: "klein", inhalt: "Der Link gilt eine Stunde." },
      ],
      fussnote:
        "Diese Mail kam, weil sich jemand mit dieser Adresse bei Sniixx registriert hat. Hast du dich nicht registriert, ignorier sie einfach — ohne den Klick passiert nichts.",
    }),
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
export function kontoBestehtMail(name: string | null): Omit<Mail, "an"> {
  return {
    betreff: "Du hast bereits ein Konto bei Sniixx",
    ...baueMail({
      titel: "Du hast hier schon ein Konto",
      vorschau: "Jemand hat versucht, sich mit deiner Adresse zu registrieren.",
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(name)} — gerade wurde versucht, sich mit deiner E-Mail-Adresse bei Sniixx zu registrieren. Ein zweites Konto ist dabei nicht entstanden.`,
        },
        { art: "knopf", text: "Zur Anmeldung", href: loginLink() },
        { art: "klein", inhalt: "Passwort vergessen? Auf derselben Seite gibt es den Link dazu." },
      ],
      fussnote:
        "Warst du das nicht, musst du nichts tun. Ohne dein Passwort kommt niemand in dein Konto.",
    }),
  };
}

/**
 * Zu dieser Adresse gibt es eine Anmeldung ueber Google, aber noch kein
 * eingerichtetes Konto (abgebrochen auf /willkommen). Die Registrierung per
 * E-Mail scheitert dann bei Supabase; die Antwort an den Browser ist dieselbe
 * wie bei jeder Registrierung, und nur diese Mail sagt der Person, wie es
 * weitergeht. Ohne Namen: der stammt aus dem Formular, nicht vom Konto.
 */
export function kontoMitGoogleMail(): Omit<Mail, "an"> {
  return {
    betreff: "Melde dich bei Sniixx mit Google an",
    ...baueMail({
      titel: "Mit Google anmelden",
      vorschau: "Zu deiner Adresse gibt es schon eine Anmeldung über Google.",
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(null)} — gerade wurde versucht, dich mit dieser E-Mail-Adresse bei Sniixx zu registrieren. Zu der Adresse gibt es schon eine Anmeldung über Google. Tipp auf der Anmeldeseite auf «Mit Google anmelden», dann geht es mit deinem Konto weiter.`,
        },
        { art: "knopf", text: "Zur Anmeldung", href: loginLink() },
        { art: "klein", inhalt: "Hast du einen Code, zum Beispiel vom Flyer? Den trägst du nach der Anmeldung mit Google ein, bevor dein Konto entsteht." },
      ],
      fussnote: "Warst du das nicht, musst du nichts tun. Ohne dein Google-Konto kommt niemand hinein.",
    }),
  };
}

export function resetMail(name: string | null, link: string, gueltigMinuten: number): Omit<Mail, "an"> {
  return {
    betreff: "Neues Passwort setzen",
    ...baueMail({
      titel: "Neues Passwort setzen",
      vorschau: `Der Link führt direkt zum Formular und gilt ${gueltigMinuten} Minuten.`,
      bloecke: [
        {
          art: "text",
          inhalt: `${anrede(name)} — der Knopf führt dich direkt zum Formular. Er gilt **${gueltigMinuten} Minuten** und nur einmal.`,
        },
        { art: "knopf", text: "Passwort neu setzen", href: link },
      ],
      fussnote:
        "Hast du das nicht angefordert, ist nichts passiert — dein bisheriges Passwort gilt weiter, und du kannst diese Mail löschen.",
    }),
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
  // KEINE Anrede: der Empfaenger ist hier unbekannt — es gibt noch kein Konto,
  // nur eine Adresse, die jemand eingetragen hat.
  const wer = vonName ? `${vorname(vonName)} hat dich zu Sniixx eingeladen` : "Du bist zu Sniixx eingeladen";
  return {
    betreff: "Deine Einladung zu Sniixx",
    ...baueMail({
      titel: wer,
      vorschau: `Dein Code steckt schon im Link — die ersten ${PROBEZEIT_TAGE} Tage sind frei.`,
      bloecke: [
        {
          art: "text",
          inhalt:
            "Sniixx erstellt deinen persönlichen Trainingsplan, bringt deine Uhr, dein Training und deine Ernährung zusammen — und sagt dir jeden Morgen, was heute ansteht und warum.",
        },
        { art: "knopf", text: "Konto erstellen", href: einladungsLink(code) },
        { art: "code", label: "Falls der Knopf nicht geht", wert: code },
        {
          art: "klein",
          inhalt: `Der Code steckt im Knopf schon drin und gilt einmal. Die ersten ${PROBEZEIT_TAGE} Tage sind frei, ohne Zahlungsmittel.`,
        },
      ],
      fussnote: vonName
        ? `Du bekommst diese Mail, weil ${vorname(vonName)} deine Adresse eingetragen hat. Möchtest du nicht, ignorier sie einfach.`
        : "Du bekommst diese Mail, weil deine Adresse für eine Einladung eingetragen wurde. Möchtest du nicht, ignorier sie einfach.",
    }),
  };
}
