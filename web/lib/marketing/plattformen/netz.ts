// Der eine Netzweg der Adapter zu Google, Meta und GitHub — mit Frist, ohne Geheimnisse im Fehlertext.
//
// Eingesteckt (setzeNetz), damit die Tests mit aufgezeichneten Antworten
// laufen: die Adapter lassen sich vor dem Verbinden echter Konten nur so
// pruefen, und genau das steht dann auch so im Bericht.
//
// Nur feste Anbieter (Google, Meta, GitHub, die eigene Website). Fremde
// Adressen gehen nie hierueber, sondern ueber lib/fremdAbruf.ts (CLAUDE.md).

type Netz = typeof fetch;
let netz: Netz = (...a) => fetch(...a);

export function setzeNetz(n: Netz | null): void {
  netz = n ?? ((...a) => fetch(...a));
}

export class PlattformFehler extends Error {
  plattform: string;
  status: number;
  constructor(plattform: string, status: number, nachricht: string) {
    super(`${plattform}: ${nachricht}`);
    this.name = "PlattformFehler";
    this.plattform = plattform;
    this.status = status;
  }
}

/** Kein Token, kein Schluessel in einem Fehlertext — der landet im Protokoll und auf der Seite. */
export function ohneGeheimnisse(text: string): string {
  return text
    .replace(/(access_token|refresh_token|client_secret|token)=([^&\s"]+)/gi, "$1=…")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/g, "Bearer …")
    .replace(/(EAA[A-Za-z0-9]{20,}|ya29\.[A-Za-z0-9._\-]+|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, "…");
}

export async function holeJson<T = unknown>(
  plattform: string,
  url: string,
  init: RequestInit & { fristMs?: number } = {},
): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.fristMs ?? 30_000);
  let antwort: Response;
  try {
    antwort = await netz(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    throw new PlattformFehler(plattform, 0, ohneGeheimnisse(err instanceof Error ? err.message : String(err)));
  } finally {
    clearTimeout(timer);
  }
  const text = await antwort.text();
  let daten: unknown = null;
  try {
    daten = text ? JSON.parse(text) : null;
  } catch {
    daten = null;
  }
  if (!antwort.ok) {
    const d = daten as { error?: { message?: string; details?: unknown; error_user_msg?: string } | string; message?: string } | null;
    const nachricht =
      (typeof d?.error === "object" ? d.error?.error_user_msg || d.error?.message : typeof d?.error === "string" ? d.error : d?.message) ||
      text.slice(0, 300) ||
      `HTTP ${antwort.status}`;
    throw new PlattformFehler(plattform, antwort.status, ohneGeheimnisse(String(nachricht)).slice(0, 600));
  }
  return daten as T;
}
