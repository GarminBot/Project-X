// Eine Frist fuer jeden Aufruf an Supabase Auth.
//
// Ohne sie haengt ein Auth-Aufruf (getClaims im Proxy, createUser, signIn,
// deleteUser) so lange, wie Vercel die Function leben laesst. Der Proxy laeuft
// VOR jeder Seite: ein haengender Auth-Endpunkt haette bis zum 15.09.2026
// JEDE Anfrage bis zum Zeitdeckel festgehalten, statt nach Sekunden mit einem
// fangbaren Fehler zu enden — und der harte Abbruch dort hinterlaesst keine
// Spur (siehe db/index.ts, query_timeout, dieselbe Fehlerklasse).
//
// Importfrei und ohne Zustand: laeuft im Proxy (Node-Runtime), in Route
// Handlern und in Server Actions gleichermassen.

/** Acht Sekunden: Supabase antwortet normal in unter 200 ms (Zuerich → fra1). */
export const SUPABASE_FRIST_MS = 8_000;

/**
 * Liefert ein `fetch`, das nach `fristMs` abbricht — als `global.fetch` an den
 * Supabase-Client uebergeben. Ein vom Aufrufer mitgegebenes Signal bleibt
 * wirksam: es wird auf den eigenen Controller weitergereicht.
 */
export function fetchMitFrist(fristMs = SUPABASE_FRIST_MS): typeof fetch {
  return (input, init) => {
    const eigener = new AbortController();
    const timer = setTimeout(
      () => eigener.abort(new Error(`Supabase hat nicht binnen ${fristMs} ms geantwortet.`)),
      fristMs,
    );
    const fremd = init?.signal;
    if (fremd) {
      if (fremd.aborted) eigener.abort(fremd.reason);
      else fremd.addEventListener("abort", () => eigener.abort(fremd.reason), { once: true });
    }
    return fetch(input, { ...init, signal: eigener.signal }).finally(() => clearTimeout(timer));
  };
}
