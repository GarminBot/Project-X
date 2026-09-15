// Die Bewertung hinter /api/health — rein, ohne Datenbank, testbar.
//
// ── WOFUER ─────────────────────────────────────────────────────────────────
//
// Ein Uptime-Dienst (UptimeRobot, BetterStack, cron-job.org als Monitor) ruft
// eine Adresse im Minutentakt und alarmiert, wenn sie nicht mit 2xx antwortet.
// Bis zum 15.09.2026 gab es dafuer keine Adresse: /login antwortet auch dann
// mit 200, wenn die Datenbank tot ist (die Seite liest sie nicht), und jede
// Seite dahinter braucht eine Sitzung. Ein Ausfall des Poolers waere von
// aussen unsichtbar geblieben, bis sich ein Athlet beschwert.
//
// ── DIE EINE ENTSCHEIDUNG: WAS IST "DOWN"? ─────────────────────────────────
//
// 503 gibt es NUR, wenn die Datenbank nicht antwortet — dann ist die App fuer
// jeden Athleten unbenutzbar, und genau das soll der Dienst melden. Der tote
// Hintergrund-Takt ist etwas anderes: die App laeuft, nur die ungefragten
// Nachrichten bleiben aus. Ihn ueber 503 zu melden, wuerde den Uptime-Alarm
// mit dem Takt-Alarm vermischen, den der Watchdog laengst per Telegram
// schickt (app/api/cron/watchdog). Er steht deshalb im Rumpf als
// "eingeschraenkt", und ein Dienst mit Schluesselwort-Pruefung kann ihn dort
// lesen — der Statuscode bleibt 200.
//
// KEINE GEHEIMNISSE im Rumpf: kein Host, kein Nutzer, keine Zeilenzahlen, nur
// Urteile, Millisekunden und der kurze Commit-Hash (den traegt auch /admin).
// Die Adresse ist oeffentlich (lib/oeffentlichePfade.ts).

export const DB_FRIST_MS = 5_000;

export type HealthStatus = "ok" | "eingeschraenkt" | "ausfall";

export type Health = {
  status: HealthStatus;
  http: 200 | 503;
  db: { ok: boolean; ms: number | null };
  takt: { ok: boolean; alterMin: number | null; grenzeMin: number };
  /** Kurzer Commit-Hash der laufenden Bereitstellung, wenn bekannt. */
  version: string | null;
  zeit: string;
};

export function bewerteHealth(p: {
  dbOk: boolean;
  dbMs: number | null;
  taktAlterMin: number | null;
  taktGrenzeMin: number;
  version: string | null;
  jetzt?: Date;
}): Health {
  const taktOk = p.taktAlterMin !== null && p.taktAlterMin <= p.taktGrenzeMin;
  const status: HealthStatus = !p.dbOk ? "ausfall" : taktOk ? "ok" : "eingeschraenkt";
  return {
    status,
    http: status === "ausfall" ? 503 : 200,
    db: { ok: p.dbOk, ms: p.dbMs },
    takt: { ok: taktOk, alterMin: p.taktAlterMin, grenzeMin: p.taktGrenzeMin },
    version: p.version,
    zeit: (p.jetzt ?? new Date()).toISOString(),
  };
}
