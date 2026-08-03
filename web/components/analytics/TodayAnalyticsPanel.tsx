import type { InjuryRisk } from "@/lib/trainingLoad";
import type { TrainingReadiness } from "@/lib/analyticsReadiness";

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h${m}m` : `${m}m`;
}

const readinessTagStyle: Record<TrainingReadiness["status"], string> = {
  REST: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  LOW: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  MODERATE: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
  READY: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
};

export default function TodayAnalyticsPanel({
  readiness,
  acwr,
  injuryRisk,
  rampRate,
  sportSplit,
}: {
  readiness: TrainingReadiness;
  acwr: number;
  injuryRisk: InjuryRisk;
  rampRate: number;
  sportSplit: { ridePct: number; runPct: number } | null;
}) {
  // Das Abzeichen hiess in BEIDEN Richtungen "OVERLOAD" — bei einem ACWR von
  // 0.69 stand also rot "OVERLOAD" auf der Seite, obwohl der Athlet
  // UNTERlastet ist. Genau umgekehrt.
  const lastLage: "hoch" | "niedrig" | "ok" = acwr > 1.3 ? "hoch" : acwr < 0.8 ? "niedrig" : "ok";

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold font-[family-name:var(--font-display)]">Today</h2>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-surface-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            {/*
              Hiess ebenfalls "Training Readiness" — und damit exakt wie die
              Karte direkt daneben, die Garmins EIGENEN Wert zeigt. Zwei
              verschieden kalibrierte Zahlen unter demselben Namen auf einer
              Seite: Garmins ist last-getrieben (faellt nach einer harten
              Einheit), unsere misst die Abweichung von der eigenen Norm.
              Garmins Karte behaelt ihren Namen, weil es Garmins Name ist.
            */}
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Abweichung von deiner Norm</span>
            {readiness.asOfDate && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${readinessTagStyle[readiness.status]}`}>
                {readiness.status === "REST" ? "REST" : readiness.status}
              </span>
            )}
          </div>
          {readiness.asOfDate ? (
            <>
              <div className="flex items-baseline gap-1">
                <span className="font-[family-name:var(--font-display)] text-3xl font-semibold text-rose-600 dark:text-rose-400">
                  {readiness.score}
                </span>
                <span className="text-sm text-zinc-400">/100</span>
                <span className="ml-auto text-xs text-zinc-400">
                  {new Date(readiness.asOfDate + "T12:00:00").toLocaleDateString("de-CH", { month: "short", day: "numeric" })}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div className="h-full rounded-full bg-rose-500" style={{ width: `${readiness.score}%` }} />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-surface-border pt-3 text-xs">
                <div>
                  <div className="text-zinc-500">HRV</div>
                  <div className="font-medium">{readiness.hrv ?? "—"}</div>
                  {readiness.ohneHrv && <div className="text-[10px] text-zinc-400">nicht gemessen</div>}
                </div>
                <div>
                  <div className="text-zinc-500">RHR</div>
                  <div className="font-medium">
                    {readiness.restingHr ?? "—"}
                    {readiness.restingHr != null && <span className="text-[10px] text-zinc-400"> bpm</span>}
                  </div>
                  {readiness.rhrZScore != null && (
                    <div className="text-[10px] text-zinc-400">
                      {readiness.rhrZScore > 0 ? "+" : ""}
                      {readiness.rhrZScore}σ
                    </div>
                  )}
                </div>
                {/*
                  Hier stand die reine Schlafschuld ("Sleep debt 7h42m") als
                  einzige Schlaf-Angabe — und genau das war irrefuehrend: in
                  die Rechnung geht die BILANZ ein, und die war im gemeldeten
                  Fall mit +0.8 h/Tag POSITIV. Der Athlet las also eine Schuld
                  von fast acht Stunden als Erklaerung fuer einen Absturz,
                  waehrend der Schlaf der einzige Term war, der Punkte
                  gebracht hat. Jetzt fuehrt die Bilanz, die Schuld steht als
                  Zusatz darunter.
                */}
                <div>
                  <div className="text-zinc-500">Schlaf</div>
                  <div className="font-medium">
                    {readiness.sleepBalancePerDayHours > 0 ? "+" : ""}
                    {readiness.sleepBalancePerDayHours.toFixed(1)}
                    <span className="text-[10px] text-zinc-400"> h/Tag</span>
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {readiness.sleepDebtMinutes > 0
                      ? `${formatMinutes(readiness.sleepDebtMinutes)} Rückstand in ${readiness.sleepDebtDays}d`
                      : `${readiness.sleepDebtDays}d ohne Rückstand`}
                  </div>
                </div>
              </div>
              {/*
                Ehrlich dazusagen, worauf der Wert NICHT beruht. `hinweis`
                kommt aus der Formel selbst und unterscheidet zwei Faelle, die
                sich fuer den Athleten voellig verschieden anfuehlen: "dein
                Geraet kann das nicht" gegenueber "dafuer fehlen noch
                Vergleichstage".
              */}
              {readiness.hinweis && <p className="mt-3 text-[11px] text-zinc-400">{readiness.hinweis}</p>}
              {readiness.eingeschraenkt && (
                <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-500">
                  Eingeschränkte Aussagekraft: ohne Vergleich zu deiner Norm beruht der Wert fast nur auf dem Schlaf.
                </p>
              )}
            </>
          ) : (
            <div className="text-sm text-zinc-500">Keine Daten</div>
          )}
        </div>

        <div className="rounded-2xl border border-surface-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Injury Risk</span>
            <span className="text-xs text-zinc-400">{injuryRisk.score}/100</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="font-[family-name:var(--font-display)] text-3xl font-semibold text-amber-600 dark:text-amber-400">
              {injuryRisk.score}
            </span>
            <span className="text-sm text-zinc-500">{injuryRisk.label}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500">
            <div className="relative h-full w-full">
              <div className="absolute top-0 h-3 w-0.5 -translate-y-0.5 bg-white" style={{ left: `${injuryRisk.score}%` }} />
            </div>
          </div>
          {injuryRisk.drivers.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-surface-border pt-3 text-xs">
              <div className="text-zinc-500">Top drivers</div>
              {injuryRisk.drivers.map((d) => (
                <div key={d.name} className="flex items-center justify-between gap-2">
                  <span>{d.name}</span>
                  <span className="h-1 w-16 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <span className="block h-full rounded-full bg-rose-500" style={{ width: `${d.severity}%` }} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-surface-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Load Balance</span>
            {lastLage === "hoch" && (
              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                ÜBERLASTUNG
              </span>
            )}
            {lastLage === "niedrig" && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                UNTERLAST
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1">
            <span
              className={`font-[family-name:var(--font-display)] text-3xl font-semibold ${
                lastLage === "hoch" ? "text-rose-600 dark:text-rose-400" : lastLage === "niedrig" ? "text-amber-600 dark:text-amber-400" : ""
              }`}
            >
              {acwr.toFixed(2)}
            </span>
            <span className="text-sm text-zinc-500">Load Ratio · ACWR</span>
          </div>
          <p className="mt-1 text-[11px] text-zinc-400">0.8–1.3 sicher · letzte 7 Tage vs. letzte 28</p>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-surface-border pt-3 text-xs">
            <div>
              <div className="text-zinc-500">Ramp Rate</div>
              <div className="font-medium">{rampRate > 0 ? "+" : ""}{rampRate} CTL/Wo</div>
            </div>
            {sportSplit && (
              <div>
                <div className="text-zinc-500">Sport Split</div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-sky-500/30">
                  <div className="h-full bg-brand" style={{ width: `${sportSplit.ridePct}%` }} />
                </div>
                <div className="mt-0.5 flex justify-between text-[10px] text-zinc-400">
                  <span>Ride {sportSplit.ridePct}%</span>
                  <span>Run {sportSplit.runPct}%</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {rampRate > 6 && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm dark:border-rose-900 dark:bg-rose-950/40">
          <span className="font-semibold text-rose-800 dark:text-rose-400">⚠️ Ramp rate hoch:</span>{" "}
          Die Trainingslast steigt um {rampRate} CTL-Punkte/Woche. Empfohlenes Maximum liegt bei 5–7 — Umfang reduzieren erwägen.
        </div>
      )}
    </section>
  );
}
