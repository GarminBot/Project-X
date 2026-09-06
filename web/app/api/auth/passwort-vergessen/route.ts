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
import { z } from "zod";
import { findUserByEmail } from "@/lib/auth";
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
  const drossel = await pruefeUndZaehle("reset-mail", ipAus(req), RESET_MAIL_REGEL);
  if (!drossel.erlaubt || !parsed.success) return Response.json(ANTWORT);

  try {
    const nutzer = await findUserByEmail(parsed.data.email);
    if (nutzer && mailVersandKonfiguriert()) {
      const token = await erzeugeReset(nutzer.id);
      const link = resetLink(token);
      const ergebnis = await sendeMail({
        an: nutzer.email,
        ...resetMail(nutzer.name || "du", link, RESET_GUELTIG_MINUTEN),
      });
      if (!ergebnis.ok) {
        // Nur ins Log. Dem Absender wird nichts anderes gemeldet — sonst
        // verriete ein abweichender Text, dass die Adresse existiert.
        console.error("Reset-Mail nicht zugestellt:", ergebnis.fehler);
      }
    }
  } catch (err) {
    console.error("Passwort-vergessen fehlgeschlagen:", err);
  }
  return Response.json(ANTWORT);
}
