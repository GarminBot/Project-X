// Der Uhr-Push, der nach allen Versuchen aufgegeben wird — GEMELDET, mit den
// Daten des Trainings.
//
// ── DER BEFUND ─────────────────────────────────────────────────────────────
// Ein Push auf die Garmin-Uhr scheitert (Sitzung abgelaufen, Rate-Limit,
// offener Schritt). Das Aufhol-Netz (lib/proactive.ts) versucht es bis zu
// WATCH_PUSH_MAX_VERSUCHE mal, dann liegt die Einheit still auf
// "push_failed". Sichtbar war das nur, wer /plan oeffnete — der Athlet stand
// am Morgen mit einer leeren Uhr da und wusste weder das noch, was er haette
// laufen sollen. Offen seit AUFTRAG-GERAETE-ZIELE.md E2; Entscheid des
// Betreibers vom 21.09.2026: "wenn es nach mehreren Versuchen immer noch nicht
// geklappt hat, eine Telegramnachricht schicken, mit den Daten vom Training."
//
// ── WO ES HAENGT ───────────────────────────────────────────────────────────
// An `merkeUhrFehlschlag`, dem EINEN Weg, auf dem lib/garminWorkouts.ts eine
// Zeile auf push_failed setzt. updateWatchPushResult fuehrt den Zaehler und
// gibt ihn zurueck; verbraucht dieser Fehlschlag den letzten Versuch, geht
// die Meldung raus. Einmal je Zeile und Zaehlerstand — setzt der Athlet die
// Einheit auf /plan zurueck (Zaehler 0) und es scheitert erneut fuenfmal,
// meldet sich der Coach nicht noch einmal fuer dieselbe Zeile.
//
// Die Trainingsdaten stehen im Text, weil die Uhr sie nicht hat: Titel, Tag,
// Dauer, Beschreibung und die Schrittfolge, die auf die Uhr sollte.
import type { WatchPlan, WatchSingleStep, WatchStep } from "@/db/schema";
import { getPlannedWorkoutNurNachId, updateWatchPushResult, WATCH_PUSH_MAX_VERSUCHE } from "../repo";
import { abschnitte, teilName } from "./koppel";
import { blockNotiz, schrittTeile } from "./schrittText";
import { uhrTestOhneZiel } from "./testZiel";

/** Die Schritte, wie sie auf die Uhr gehen: ein Test ohne Zielwert (lib/uhr/testZiel.ts). */
const wieAufDerUhr = (w: { title: string; watchPlan?: WatchPlan | null }): WatchPlan | null | undefined =>
  w.watchPlan ? uhrTestOhneZiel(w.watchPlan, w.title).plan : w.watchPlan;

/**
 * Setzt die Zeile auf push_failed und meldet, wenn es der letzte Versuch war.
 * Wirft nie ueber den Datenbank-Update hinaus — die Meldung ist eine Zugabe.
 */
export async function merkeUhrFehlschlag(
  id: string,
  error: string,
  extra: { garminWorkoutId?: string | null; garminScheduleId?: string | null } = {},
): Promise<void> {
  const { watchPushAttempts } = await updateWatchPushResult(id, { watchStatus: "push_failed", watchPushError: error, ...extra });
  // GENAU beim letzten erlaubten Versuch — nicht "ab": ein sechster, von Hand
  // angestossener Fehlversuch waere sonst eine zweite Meldung.
  if (watchPushAttempts !== WATCH_PUSH_MAX_VERSUCHE) return;
  try {
    await meldeUhrPushAufgegeben(id, watchPushAttempts);
  } catch (err) {
    console.error(`[Uhr-Push aufgegeben] Meldung fuer ${id} fehlgeschlagen:`, err);
  }
}

/** Dauer/Distanz eines Schritts, wie sie auf der Uhr stuende. */
function schrittMass(s: WatchSingleStep): string {
  if (s.durationMinutes != null) return `${s.durationMinutes} Min`;
  if (s.distanceMeters != null) return s.distanceMeters >= 1000 ? `${Math.round(s.distanceMeters / 100) / 10} km` : `${s.distanceMeters} m`;
  return "offen";
}

function zielText(s: WatchSingleStep): string {
  const t = (s as { target?: { type: string; min: number; max: number } }).target;
  if (!t || t.type === ("no_target" as string)) return "";
  const einheit = t.type === "heart_rate" ? "bpm" : t.type === "power" ? "W" : "min/km";
  return ` @ ${t.min}–${t.max} ${einheit}`;
}

const SCHRITT_NAME: Record<WatchSingleStep["stepType"], string> = {
  warmup: "Aufwärmen",
  interval: "Belastung",
  recovery: "Erholung",
  cooldown: "Auslaufen",
  rest: "Pause",
};

function schrittZeile(s: WatchStep): string[] {
  if (s.kind === "repeat") {
    const name = blockNotiz(s.description);
    return [`${s.iterations}× ${name ? `${name} ` : ""}{`, ...s.steps.map((e) => `   ${schrittZeile(e)[0]}`), "}"];
  }
  const e = s as WatchSingleStep;
  const text = schrittTeile(e);
  return [`${text?.name ?? SCHRITT_NAME[e.stepType] ?? e.stepType}: ${schrittMass(e)}${zielText(e)}${text?.hinweis ? ` — ${text.hinweis}` : ""}`];
}

/** Die Schrittfolge als Liste — rein, fuer den Test. */
export function strukturZeilen(plan: WatchPlan | null | undefined): string[] {
  if (!plan?.steps?.length) return [];
  const teile = abschnitte(plan);
  // Im Koppeltraining steht vor jedem Teil seine Sportart.
  return teile.flatMap((t) => [...(teile.length > 1 ? [`${teilName(t.sport) ?? t.sport}:`] : []), ...t.steps.flatMap(schrittZeile)]);
}

const SLOT: Record<string, string> = { am: "morgens", pm: "abends" };

function datumText(iso: string): string {
  const [y, m, d] = iso.split("-");
  const tag = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))).toLocaleDateString("de-CH", { weekday: "long", timeZone: "UTC" });
  return `${tag}, ${d}.${m}.${y}`;
}

/** Der Text — rein, damit der Wortlaut ohne Datenbank pruefbar ist. */
export function pushAufgegebenText(
  w: {
    title: string;
    date: string;
    slot?: string | null;
    startTime?: string | null;
    durationMin?: number | null;
    detail?: string | null;
    watchPlan?: WatchPlan | null;
    watchPushError?: string | null;
  },
  versuche: number,
  planUrl: string,
): string {
  const wann = [datumText(w.date), SLOT[w.slot ?? ""] ?? null, w.startTime ? `${w.startTime} Uhr` : null].filter(Boolean).join(", ");
  const zeilen = [
    `⚠️ Ich habe es ${versuche}-mal versucht, aber **${w.title}** kommt nicht auf deine Uhr.`,
    w.watchPushError ? `Woran es liegt: „${w.watchPushError.slice(0, 200)}"` : null,
    "",
    `Damit du es trotzdem hast — **${wann}**${w.durationMin ? `, ${w.durationMin} Min` : ""}:`,
    w.detail?.trim() ? w.detail.trim().slice(0, 600) : null,
  ];
  const struktur = strukturZeilen(wieAufDerUhr(w));
  if (struktur.length > 0) {
    zeilen.push("", "Die Schritte, die auf die Uhr sollten:", ...struktur.map((z) => `• ${z}`));
  }
  zeilen.push(
    "",
    `Neu anstossen kannst du es auf ${planUrl} (Knopf an der Einheit). Steht dort „Sitzung abgelaufen" oder „neu mit Garmin verbinden", verbinde Garmin unter /verbindungen neu — dann läuft es wieder von selbst.`,
  );
  return zeilen.filter((z) => z !== null).join("\n");
}

async function meldeUhrPushAufgegeben(id: string, versuche: number): Promise<void> {
  const w = await getPlannedWorkoutNurNachId(id);
  if (!w) return;
  const { meldeAthleten } = await import("../athletenMeldung");
  const { publicAppUrl } = await import("../appUrl");
  const { baueMail, anrede } = await import("../mailLayout");
  const basis = publicAppUrl().replace(/\/+$/, "");
  const planUrl = `${basis}/plan`;
  const text = pushAufgegebenText(w, versuche, planUrl);
  const struktur = strukturZeilen(wieAufDerUhr(w));

  const r = await meldeAthleten(w.userId, {
    kind: "uhr-push-aufgegeben",
    dedupKey: `${w.id}:${versuche}`,
    text,
    mail: (name) => ({
      betreff: `${w.title} kommt nicht auf deine Uhr`,
      ...baueMail({
        titel: "Uhr-Push aufgegeben",
        vorschau: `${versuche} Versuche, kein Erfolg — hier sind die Daten des Trainings.`,
        bloecke: [
          {
            art: "text",
            inhalt: `${anrede(name)} — ich habe es ${versuche}-mal versucht, aber **${w.title}** kommt nicht auf deine Uhr.${w.watchPushError ? ` Woran es liegt: „${w.watchPushError.slice(0, 200)}"` : ""}`,
          },
          { art: "kasten", inhalt: `**${datumText(w.date)}${SLOT[w.slot] ? `, ${SLOT[w.slot]}` : ""}${w.startTime ? `, ${w.startTime} Uhr` : ""}**${w.durationMin ? ` · ${w.durationMin} Min` : ""}` },
          ...(w.detail?.trim() ? [{ art: "text" as const, inhalt: w.detail.trim().slice(0, 600) }] : []),
          ...(struktur.length > 0 ? [{ art: "punkte" as const, punkte: struktur }] : []),
          { art: "knopf", text: "Auf /plan neu anstossen", href: planUrl },
          { art: "klein", inhalt: `Steht dort „Sitzung abgelaufen" oder „neu mit Garmin verbinden", verbinde Garmin unter ${basis}/verbindungen neu — dann läuft es wieder von selbst.` },
          { art: "klein", inhalt: "— dein Coach bei Sniixx" },
        ],
        fussnote: "Du bekommst diese Mail, weil eine geplante Einheit nach allen Versuchen nicht auf deine Uhr kam. Sie kommt einmal je Einheit.",
      }),
    }),
  });
  if (r.status !== "schon-gesendet") console.log(`[Uhr-Push aufgegeben] ${w.title} (${w.date}) fuer ${w.userId}: ${r.status}${r.kanal ? ` (${r.kanal})` : ""}`);
}
