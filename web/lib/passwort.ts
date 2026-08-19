// Passwoerter hashen und pruefen — bewusst OHNE jede Next.js-Abhaengigkeit.
//
// Stand vorher in lib/auth.ts, zusammen mit der Cookie-Verwaltung. Das war
// eine Vermischung mit Folgen: auth.ts importiert `next/headers`, und damit
// liess sich jeder Codepfad, der nur ein Passwort hashen wollte, ausserhalb
// einer Anfrage nicht mehr laden — auch nicht zum Pruefen. Hashing hat mit
// Cookies nichts zu tun.
//
// bcrypt mit Kostenfaktor 12: rund 250 ms pro Pruefung. Das ist die Bremse
// gegen Raten — und der Grund, warum die Anmeldung zusaetzlich gedrosselt wird
// (lib/rateLimit.ts): die Rechenzeit zahlt sonst der Betreiber, nicht der
// Angreifer.
import bcrypt from "bcryptjs";

export const BCRYPT_KOSTEN = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_KOSTEN);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
