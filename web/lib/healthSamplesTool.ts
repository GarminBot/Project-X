// Coach-Werkzeug: Rohwerte aus dem HealthKit-Tresor der Sync-App lesen.
//
// AUFTRAG-IOS-SYNC-APP.md, Phase 4: "so kann der Coach 'wie war meine
// Handgelenktemperatur diese Woche' beantworten, ohne dass jeder Typ eine
// Spalte braucht." Der Tresor haelt 190 Typen; 15 davon landen ueber
// abbildung.ts in health_metrics/activities/meals und stehen damit ohnehin
// im Kontext. Fuer die uebrigen 175 ist DIES der einzige Weg.
//
// Zwei Aktionen: `list` (welche Typen hat der Athlet ueberhaupt — die Frage,
// die das Modell sonst raten muesste) und `query` (ein Typ, ein Zeitraum).
// Die Antwort ist auf ~80 Zeilen gedeckelt und sagt es, wenn sie kuerzt.
//
// Aufloesung nach Klasse (typen.ts): Hochfrequenz-Typen kommen aus den
// Stundenwerten (healthkit_series) — die Rohwerte verfallen nach 30 Tagen,
// die Stunden nicht, und fuer "wie war mein Puls diese Woche" reicht die
// Stunde. Alles andere kommt roh: Tageswerte, Category (Schlafphasen,
// Symptome), Korrelationen (Blutdruck), Workouts, Merkmale.
//
// Zyklus-Typen NUR mit Einwilligung, wie ueberall (Art. 9) — ohne sie stehen
// sie zwar nicht im Tresor, aber ein Werkzeug darf sich nicht darauf
// verlassen, dass der Schreibpfad dicht ist.

import type Anthropic from "@anthropic-ai/sdk";
import { HK_TYPEN, STUFE_TEXT, SYMPTOM_NAMEN, hkTyp, type HkTyp } from "./healthkit/typen";
import { symptomStufe } from "./healthkit/abbildung";
import { samplesFuer, stundenFuer, typenMitDaten, type SampleZeile, type StundenZeile } from "./healthkit/lesen";
import { getAthleteProfile, hatZyklusEinwilligung } from "./repo";
import { zeitzoneOderZurich } from "./time";

export type HealthSamplesToolInput = {
  action: "list" | "query";
  /** Voller Identifier oder Kurzname ohne Praefix, z.B. "AppleSleepingWristTemperature" oder "WristTemperature". */
  type?: string;
  /** Erster Tag YYYY-MM-DD (Ortstag). Ohne Angabe: 7 Tage zurueck. */
  from?: string;
  /** Letzter Tag YYYY-MM-DD. Ohne Angabe: heute. */
  to?: string;
  /** tag = ein Wert je Tag, stunde = je Stunde, roh = einzelne Samples. Vorgabe: tag fuer Hochfrequenz, roh sonst. */
  resolution?: "tag" | "stunde" | "roh";
};

export const HEALTH_SAMPLES_TOOL: Anthropic.Tool = {
  name: "get_health_samples",
  description:
    "Rohwerte aus Apple Health, die keine eigene Spalte haben: Handgelenktemperatur, Atemfrequenz, SpO2, Laufdynamik, Trittfrequenz, Schlafphasen, Symptome, Blutdruck, Gehgeschwindigkeit, Laermbelastung und ~170 weitere Typen. list = welche Typen der Athlet liefert, query = ein Typ ueber einen Zeitraum. Braucht die iOS-Sync-App.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["list", "query"] },
      type: { type: "string", description: "Bei query: Identifier oder Kurzname (z.B. WristTemperature, RespiratoryRate, SleepAnalysis, BloodPressure). Bei Mehrdeutigkeit kommt eine Liste zurueck." },
      from: { type: "string", description: "Erster Tag YYYY-MM-DD, Vorgabe 7 Tage zurueck." },
      to: { type: "string", description: "Letzter Tag YYYY-MM-DD, Vorgabe heute." },
      resolution: { type: "string", enum: ["tag", "stunde", "roh"], description: "tag (Vorgabe bei Puls, Schritten, Energie …), stunde, oder roh (einzelne Samples, hoechstens 80)." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const MAX_ZEILEN = 80;
const ROH_LIMIT = 400;

const KURZ = (id: string) => id.replace(/^HK(Quantity|Category|Characteristic|Correlation)TypeIdentifier/, "").replace(/^HKWorkoutTypeIdentifier$/, "Workout");

/** Summe statt Mittel — Zaehler und Mengen, nicht Zustaende. */
function istSumme(t: HkTyp): boolean {
  return /StepCount|Distance|EnergyBurned|FlightsClimbed|PushCount|StrokeCount|AppleExerciseTime|AppleStandTime|AppleMoveTime|TimeInDaylight|DietaryWater|Dietary/.test(t.id);
}

const SCHLAF: Record<number, string> = { 0: "im Bett", 1: "schlafend", 2: "wach", 3: "Kernschlaf", 4: "Tiefschlaf", 5: "REM" };

function kategorieText(t: HkTyp, v: number | null): string {
  if (v == null) return "?";
  if (t.id.endsWith("SleepAnalysis")) return SCHLAF[v] ?? `Wert ${v}`;
  if (t.id.endsWith("MenstrualFlow") || t.id.endsWith("VaginalBleeding")) return ["?", "keine Angabe", "leicht", "mittel", "stark", "keine"][v] ?? `Wert ${v}`;
  // Apples Symptom-Skalen (dieselbe Zuordnung wie die Tagesprojektion):
  // HKCategoryValueSeverity 0 = vorhanden ohne Staerke, 1 = NICHT vorhanden,
  // 2 leicht, 3 mittel, 4 stark — die erste Fassung hier las 0 als "nicht
  // vorhanden" und 1 als "vorhanden", also genau vertauscht.
  if (SYMPTOM_NAMEN[t.id]) {
    const st = symptomStufe(t.id, v);
    return st ? `${st.name}: ${STUFE_TEXT[st.stufe]}` : "nicht vorhanden";
  }
  if (t.id.endsWith("AppleStandHour")) return v === 0 ? "gestanden" : "nicht gestanden";
  return `Wert ${v}`;
}

export function findeTyp(eingabe: string): { typ: HkTyp } | { kandidaten: HkTyp[] } {
  const e = eingabe.trim();
  const genau = hkTyp(e);
  if (genau) return { typ: genau };
  const klein = e.toLowerCase().replace(/[^a-z0-9]/g, "");
  const treffer = HK_TYPEN.filter((t) => KURZ(t.id).toLowerCase() === klein);
  if (treffer.length === 1) return { typ: treffer[0] };
  const teil = HK_TYPEN.filter((t) => KURZ(t.id).toLowerCase().includes(klein));
  if (teil.length === 1) return { typ: teil[0] };
  return { kandidaten: teil.slice(0, 12) };
}

function tagKey(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function uhrzeit(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("de-CH", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(d);
}
function tagKurz(key: string): string {
  const [, m, d] = key.split("-");
  return `${d}.${m}.`;
}

/** Lokale Mitternacht eines Ortstages als UTC-Zeitpunkt (zweistufig wegen Sommerzeit). */
function lokalMitternacht(iso: string, tz: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  let guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  for (let i = 0; i < 2; i++) {
    const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
    const g = (k: string) => Number(p.find((x) => x.type === k)?.value ?? 0);
    const lokal = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
    guess -= lokal - Date.UTC(y, m - 1, d, 0, 0, 0);
  }
  return new Date(guess);
}

function zahl(n: number | null, stellen = 1): string {
  if (n == null || !Number.isFinite(n)) return "–";
  return Number.isInteger(n) ? String(n) : n.toFixed(stellen);
}

/**
 * HealthKit fuehrt Prozent als ANTEIL: 0.089 heisst 8.9 %, 0.97 heisst 97 %.
 * Dieses Werkzeug schrieb den Rohwert mit "%" dahinter — am 19.10.2026 las
 * der Coach bei Erich "Körperfett 0.1 %" und hielt die Hume-Waage fuer kaputt,
 * waehrend in health_metrics korrekt 8.9 % stand (lib/healthkit/abbildung.ts
 * rechnet dort um). Dieselbe Regel wie dort: bis 1 ist es ein Anteil.
 */
function alsEinheit(einheit: string | null | undefined, n: number | null): number | null {
  // Gerundet gegen das Gleitkomma-Rauschen (0.97 * 100 = 97.00000000000001).
  return einheit === "%" && n != null && Math.abs(n) <= 1 ? Math.round(n * 100_000) / 1_000 : n;
}

function dauerText(a: Date, b: Date): string {
  const min = Math.round((b.getTime() - a.getTime()) / 60000);
  if (min < 1) return "";
  return min >= 60 ? ` (${Math.floor(min / 60)} h ${min % 60} min)` : ` (${min} min)`;
}

export async function executeHealthSamplesTool(userId: string, input: HealthSamplesToolInput): Promise<string> {
  const profil = await getAthleteProfile(userId);
  const tz = zeitzoneOderZurich(profil?.timezone ?? null);

  if (input.action === "list") {
    const typen = await typenMitDaten(userId);
    if (typen.length === 0) return "Vom HealthKit-Tresor ist noch nichts angekommen — die Sync-App ist nicht gekoppelt oder hat noch nie geliefert.";
    const zyklusOk = await hatZyklusEinwilligung(userId);
    const zeilen = typen
      .filter((t) => {
        const typ = hkTyp(t.type);
        return !(typ?.zyklus && !zyklusOk);
      })
      .map((t) => `- ${KURZ(t.type)} — ${t.count} Werte, zuletzt ${t.lastSeenAt ? tagKurz(tagKey(t.lastSeenAt, tz)) : "?"}`);
    const gekuerzt = zeilen.length > MAX_ZEILEN;
    return [
      `Typen mit Daten (${zeilen.length}${gekuerzt ? `, die ersten ${MAX_ZEILEN}` : ""}). Abfragen mit query und dem Kurznamen:`,
      ...zeilen.slice(0, MAX_ZEILEN),
    ].join("\n");
  }

  if (!input.type?.trim()) return "query braucht einen Typ — mit list siehst du, welche es gibt.";
  const gefunden = findeTyp(input.type);
  if ("kandidaten" in gefunden) {
    if (gefunden.kandidaten.length === 0) return `"${input.type}" ist kein bekannter HealthKit-Typ. Mit list siehst du, welche Daten vorliegen.`;
    return `"${input.type}" ist mehrdeutig — meinst du: ${gefunden.kandidaten.map((t) => KURZ(t.id)).join(", ")}?`;
  }
  const typ = gefunden.typ;
  if (typ.zyklus && !(await hatZyklusEinwilligung(userId))) {
    return "Zyklusdaten darf ich ohne ausdrückliche Einwilligung nicht lesen. Sag ihm, dass er sie unter «Mehr» → «Profil» im Abschnitt «Zyklusdaten» erteilen kann.";
  }

  const heute = tagKey(new Date(), tz);
  const bisTag = input.to && /^\d{4}-\d{2}-\d{2}$/.test(input.to) ? input.to : heute;
  const vonTag = input.from && /^\d{4}-\d{2}-\d{2}$/.test(input.from) ? input.from : tagKey(new Date(lokalMitternacht(bisTag, tz).getTime() - 6 * 86_400_000), tz);
  const von = lokalMitternacht(vonTag, tz);
  const bis = new Date(lokalMitternacht(bisTag, tz).getTime() + 86_400_000 - 1);
  if (bis < von) return `Zeitraum leer: ${vonTag} liegt nach ${bisTag}.`;
  const kopf = `${KURZ(typ.id)} (${typ.klasse}${typ.einheit ? `, ${typ.einheit}` : ""}), ${tagKurz(vonTag)}–${tagKurz(bisTag)}`;

  // Hochfrequenz: aus den Stundenwerten — je Tag oder je Stunde.
  if (typ.klasse === "hochfrequenz" && input.resolution !== "roh") {
    const stunden = await stundenFuer(userId, typ.id, von, bis);
    if (stunden.length === 0) return `${kopf}: keine Werte in diesem Zeitraum.`;
    const summe = istSumme(typ);
    const p = (n: number | null) => alsEinheit(typ.einheit, n);
    if (input.resolution === "stunde") {
      const zeilen = stunden.map((h) => `- ${tagKurz(tagKey(h.hourStart, tz))} ${uhrzeit(h.hourStart, tz)}: ${summe ? `Summe ${zahl(h.sum, 0)}` : `Ø ${zahl(p(h.avg))} (${zahl(p(h.min))}–${zahl(p(h.max))})`} · ${h.count} Werte`);
      return kuerze(kopf, zeilen);
    }
    const tage = new Map<string, StundenZeile[]>();
    for (const h of stunden) {
      const k = tagKey(h.hourStart, tz);
      tage.set(k, [...(tage.get(k) ?? []), h]);
    }
    const zeilen = [...tage.entries()].map(([k, hs]) => {
      const n = hs.reduce((a, h) => a + h.count, 0);
      if (summe) return `- ${tagKurz(k)}: Summe ${zahl(hs.reduce((a, h) => a + (h.sum ?? 0), 0), 0)} · ${hs.length} Stunden, ${n} Werte`;
      const gew = hs.reduce((a, h) => a + (h.avg ?? 0) * h.count, 0);
      const min = Math.min(...hs.map((h) => h.min ?? Infinity));
      const max = Math.max(...hs.map((h) => h.max ?? -Infinity));
      return `- ${tagKurz(k)}: Ø ${zahl(p(n ? gew / n : null))} (${zahl(p(Number.isFinite(min) ? min : null))}–${zahl(p(Number.isFinite(max) ? max : null))}) · ${n} Werte in ${hs.length} Stunden`;
    });
    return kuerze(kopf, zeilen);
  }

  // Alles andere roh — Tageswerte, Category, Korrelation, Workout, Merkmal.
  const roh = await samplesFuer(userId, typ.id, von, bis, ROH_LIMIT);
  if (roh.length === 0) return `${kopf}: keine Werte in diesem Zeitraum.`;
  const zeilen = roh.map((s) => rohZeile(typ, s, tz));
  const uebersprungen = roh.filter((s) => s.skipReason).length;
  const hinweis = uebersprungen > 0 ? `\n(${uebersprungen} davon stammen von einem direkt verbundenen Anbieter und zaehlen nicht doppelt.)` : "";
  return kuerze(kopf, zeilen) + hinweis;
}

function rohZeile(typ: HkTyp, s: SampleZeile, tz: string): string {
  const wann = `${tagKurz(tagKey(s.startAt, tz))} ${uhrzeit(s.startAt, tz)}`;
  const quelle = s.sourceName ? ` (${s.sourceName})` : "";
  if (typ.familie === "category") {
    return `- ${wann}–${uhrzeit(s.endAt, tz)}: ${kategorieText(typ, s.categoryValue)}${dauerText(s.startAt, s.endAt)}${quelle}`;
  }
  if (typ.familie === "correlation") {
    const objekte = Array.isArray(s.metadata?.objekte) ? (s.metadata!.objekte as { type?: string; value?: number | null; unit?: string | null }[]) : [];
    const teile = objekte.map((o) => `${KURZ(String(o.type ?? ""))} ${zahl(alsEinheit(o.unit, o.value ?? null), 0)}${o.unit ? ` ${o.unit}` : ""}`).join(", ");
    return `- ${wann}: ${teile || "ohne Bestandteile"}${quelle}`;
  }
  if (typ.familie === "workout") {
    const w = (s.metadata?.workout ?? {}) as Record<string, unknown>;
    const d = typeof w.durationSec === "number" ? `${Math.round(w.durationSec / 60)} Min` : dauerText(s.startAt, s.endAt).trim();
    const km = typeof w.distanceM === "number" ? `, ${(w.distanceM / 1000).toFixed(1)} km` : "";
    const hr = typeof w.avgHr === "number" ? `, Ø ${w.avgHr} bpm` : "";
    return `- ${wann}: ${String(w.name ?? `Aktivitaet ${String(w.activityType ?? "?")}`)} — ${d}${km}${hr}${quelle}`;
  }
  if (typ.familie === "characteristic") {
    const wert = typeof s.metadata?.wert === "string" ? s.metadata.wert : s.value != null ? String(s.value) : "?";
    return `- ${KURZ(typ.id)}: ${wert}`;
  }
  return `- ${wann}: ${zahl(alsEinheit(s.unit ?? typ.einheit, s.value))}${s.unit ? ` ${s.unit}` : ""}${quelle}`;
}

function kuerze(kopf: string, zeilen: string[]): string {
  if (zeilen.length <= MAX_ZEILEN) return `${kopf}:\n${zeilen.join("\n")}`;
  return `${kopf} — ${zeilen.length} Zeilen, hier die ersten ${MAX_ZEILEN} (Zeitraum verkleinern oder resolution=tag):\n${zeilen.slice(0, MAX_ZEILEN).join("\n")}`;
}
