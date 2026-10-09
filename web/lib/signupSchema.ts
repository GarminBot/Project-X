// Was eine Registrierung mitbringen muss.
//
// ── WARUM NEBEN DER ROUTE UND NICHT DARIN ──────────────────────────────────
// Damit ein Test die Regel AUSFUEHREN kann statt sie im Quelltext zu suchen.
// Der erste Anlauf am 09.09.2026 hatte den Waechter in der Route gelassen und
// nur geprueft, ob `pruefePasswort(` dort vorkommt — die Gegenprobe zeigte
// prompt, dass er gruen bleibt, wenn man das Ergebnis wegwirft
// (`if (false) ctx.addIssue`). Ein Waechter, der die Anwesenheit eines
// Strings misst und nicht seine Wirkung, haelt nichts. Die Route selbst
// laesst sich im Test-Runner nicht laden: sie zieht Datenbank, Mailversand
// und den Supabase-Client mit.
import { z } from "zod";
import { PASSWORT_MAX_LAENGE, pruefePasswort } from "./passwortRegeln";

export const SignupSchema = z
  .object({
    name: z.string().trim().min(1, "Name fehlt").max(100),
    email: z.string().trim().toLowerCase().email("Ungültige E-Mail-Adresse"),
    password: z.string().max(PASSWORT_MAX_LAENGE),
    /** Optional im Schema, verlangt wird er in der Route — nur wenn die Schranke aktiv ist. */
    invite: z.string().trim().max(40).optional(),
    /**
     * „Wie hast du von Sniixx erfahren?“ und die Einwilligung zur Rueckmeldung
     * an Google/Meta (components/HerkunftFelder.tsx). Alles freiwillig — ein
     * unbekannter Wert wird spaeter verworfen (istSelbstauskunft), nie
     * abgewiesen: an einer Marketing-Frage darf keine Registrierung scheitern.
     */
    quelle: z.string().max(40).optional(),
    quelleText: z.string().max(400).optional(),
    werbung: z.boolean().optional(),
  })
  // ── DIE PASSWORTREGEL STEHT AM OBJEKT, NICHT AM FELD ────────────────────
  // Sie braucht Name und Adresse: ein Passwort, das den eigenen Namen
  // enthaelt, ist keines. Vorher stand hier ein blosses `.min(8)` — und
  // dieselbe Zahl noch dreimal woanders.
  .superRefine((d, ctx) => {
    const p = pruefePasswort(d.password, { email: d.email, name: d.name });
    if (!p.ok) ctx.addIssue({ code: "custom", path: ["password"], message: p.fehler as string });
  });

export type SignupEingabe = z.infer<typeof SignupSchema>;
