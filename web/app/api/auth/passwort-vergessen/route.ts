// "Passwort vergessen" — der Auslöser für den Reset, der seit Wochen fertig
// gebaut ist und dem nur die Zustellung fehlte.
//
// ── DIE EINE REGEL, DIE ALLES BESTIMMT ─────────────────────────────────────
// Die Antwort ist IMMER dieselbe, egal ob die Adresse ein Konto hat. Jeder
// Unterschied — Text, Statuscode, Antwortzeit, Drossel-Verhalten — macht
// dieses öffentliche Formular zu einem Verzeichnis gültiger Konten. Deshalb:
//
//   gleicher Text, gleicher Status 200, immer.
//   gezählt wird VOR der Datenbankabfrage, für JEDE Anfrage.
//   der Mailversand läuft NACH der Antwortentscheidung.
//
// ── WARUM EIN EIGENER ZÄHLER UND NICHT DER LOGIN-ZÄHLER ────────────────────
// Würde hier der Bucket "login" mit der E-Mail als Schlüssel benutzt, könnte
// jeder Fremde mit sechs POSTs an ein öffentliches Formular ein beliebiges
// Konto 15 Minuten aussperren, ohne das Passwort zu kennen. Der eigene Bucket
// zählt deshalb nach IP.
import { after } from "next/server";
import { z } from "zod";
import { findUserByEmail } from "@/lib/auth";
import { merkePuls } from "@/lib/heartbeat";
import { mailVersandKonfiguriert, resetLink, resetMail, sendeMail } from "@/lib/mail";
import { RESET_GUELTIG_MINUTEN, erzeugeReset } from "@/lib/passwordReset";
import { RESET_MAIL_REGEL, ipAus, pruefeUndZaehle } from "@/lib/rateLimit";

export const runtime = "nodejs";

const Schema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

/**
 * Dieselbe Antwort in jedem Fall — auch bei ungültiger Eingabe und bei
 * gerissener Drossel. Ein 429 an dieser Stelle wäre für sich schon ein
 * Signal: wer zählt, verrät, dass gezählt wird.
 */
const ANTWORT = {
  ok: true,
  meldung: "Wenn es zu dieser Adresse ein Konto gibt, ist die Mail unterwegs. Schau auch im Spam-Ordner nach.",
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = Schema.safeParse(body);

  // VOR jeder Datenbankabfrage und für jede Anfrage, auch für eine ungültige
  // Adresse: sonst unterscheidet sich die Antwortzeit messbar.
  const drossel = await pruefeUndZaehle("reset-mail", ipAus(req), RESET_MAIL_REGEL, "sperren");
  if (!drossel.erlaubt || !parsed.success) {
    if (!drossel.erlaubt) after(() => merkePuls("reset-anfrage", "abgewiesen: zu viele Anfragen von dieser Adresse"));
    return Response.json(ANTWORT);
  }
  const email = parsed.data.email;

  // ── ALLES WEITERE LÄUFT NACH DER ANTWORT ────────────────────────────────
  //
  // Der Kopf dieser Datei versprach das schon ("der Mailversand läuft NACH
  // der Antwortentscheidung") — der Code hielt es nicht: `await sendeMail`
  // stand vor dem `return`. Eine Adresse MIT Konto brauchte damit einen
  // Resend-Roundtrip länger als eine ohne, und genau dieser Unterschied macht
  // ein öffentliches Formular zum Verzeichnis gültiger Konten. Mit `after`
  // ist die Antwort in beiden Fällen dieselbe und gleich schnell.
  after(async () => {
    // Was hier passiert ist, war von aussen NICHT feststellbar: die Antwort
    // ist absichtlich immer dieselbe. Am 08.09.2026 hat der Betreiber genau
    // deshalb vergeblich auf eine Mail gewartet — die eingegebene Adresse
    // hatte kein Konto, und nichts sagte es ihm. Der Puls schliesst diese
    // Lücke, OHNE die Adresse festzuhalten: für die Diagnose reicht, WAS
    // passiert ist, und ein Log fremder Mailadressen wäre Haftung ohne
    // Gegenwert.
    let ergebnis = "unbekannt";
    try {
      const nutzer = await findUserByEmail(email);
      if (!nutzer) {
        ergebnis = "kein Konto zu dieser Adresse — es ging keine Mail raus";
      } else if (!mailVersandKonfiguriert()) {
        ergebnis = "Konto gefunden, aber RESEND_API_KEY fehlt — es ging keine Mail raus";
      } else {
        const link = resetLink(await erzeugeReset(nutzer.id));
        const versand = await sendeMail({
          an: nutzer.email,
          // Den Namen durchreichen wie er ist, auch wenn er leer ist: die
          // Anrede entsteht in anrede() (lib/mailLayout.ts) und wird dann zu
          // "Hallo" statt zum frueheren "Hallo du".
          ...resetMail(nutzer.name, link, RESET_GUELTIG_MINUTEN),
        });
        if (versand.ok) {
          ergebnis = "Mail verschickt";
        } else {
          // Nur ins Log und in den Puls. Dem Absender wird nichts anderes
          // gemeldet — sonst verriete ein abweichender Text, dass die
          // Adresse existiert.
          console.error("Reset-Mail nicht zugestellt:", versand.fehler);
          ergebnis = `Mail fehlgeschlagen: ${versand.fehler}`;
        }
      }
    } catch (err) {
      console.error("Passwort-vergessen fehlgeschlagen:", err);
      ergebnis = `Fehler: ${err instanceof Error ? err.message : String(err)}`;
    }
    await merkePuls("reset-anfrage", ergebnis);
  });

  return Response.json(ANTWORT);
}
