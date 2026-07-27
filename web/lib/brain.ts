// Das kompakte "Bot-Gehirn" — ein verdichtetes Athletenprofil, das den
// vollen Gedächtnis-Block im CHAT-Kontext ersetzt.
//
// WARUM (gemessen, nicht vermutet): Der Athletenkontext, der bisher bei
// JEDER Chat-Nachricht mitging, lag bei einem echten Konto bei 14'370
// Tokens — davon rund 70% Gedächtnis-Einträge, im Wesentlichen EIN
// vollständig eingelesenes Übergabe-PDF (Abschnitte "1. Grundphilosophie",
// "3. Intensitätssteuerung", "9. Tools und Ressourcen" usw.). Zusammen mit
// System-Prompt und Chatverlauf ergab das ~25'000 Input-Tokens pro
// Nachricht, also rund $34/Monat allein für den Chat bei 15 Nachrichten
// pro Tag — weit über dem Ziel von $5.
//
// LÖSUNG: Das Wissen wird EINMAL destilliert (billiger Haiku-Einzelaufruf)
// und danach unverändert wiederverwendet, solange sich die Quelle nicht
// ändert (SHA-256 über Profil + Gedächtnis). Der Chat bekommt nur noch
// diese Verdichtung.
//
// WICHTIG — was NICHT passiert: Es gehen keine Daten verloren. Die
// vollständigen memory_entries bleiben in der DB, bleiben auf /profil
// einzeln sicht- und löschbar, und fliessen weiterhin UNGEKÜRZT in die
// Plan-Erstellung ein (lib/plan.ts regeneratePlanFromFullContext, nutzt
// buildAthleteContext ohne compact-Flag) — die läuft selten und lebt von
// Vollständigkeit. Nur der häufige, teure Pfad (Chat) wird verschlankt.

import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import { COACH_BACKGROUND_MODEL } from "./coach";
import { levelLabel, sportLabel } from "./framework";
import { getAthleteProfile, getMemoryEntries, updateAthleteProfile, type AthleteProfile, type MemoryEntry } from "./repo";

// Das günstige Modell: reine Verdichtungsaufgabe ohne Tool-Use, bei der
// Zuverlässigkeitsprobleme mit kleineren Modellen (siehe CLAUDE.md Session
// 6/7) nicht greifen, und deren Ergebnis der Athlet nie als Text zu sehen
// bekommt — der Aufruf ist ausserdem so selten, dass selbst grosse Eingaben
// kaum ins Gewicht fallen (~$0.015 pro Neuerzeugung).
// Über die zentrale Konstante statt hart verdrahtet, damit ein Modellwechsel
// an einer Stelle passiert.
const BRAIN_MODEL = COACH_BACKGROUND_MODEL;

// Zielgrösse. Bewusst grosszügig genug, dass fixe Termine, Verletzungen und
// Methodik-Kern vollständig hineinpassen — der Gewinn liegt beim Faktor 10,
// nicht beim letzten Token.
const BRAIN_MAX_TOKENS = 1400;

// Teil des Hashes: eine Änderung am Verdichtungs-Prompt macht alle
// bestehenden Gehirne veraltet, obwohl sich die Quelldaten nicht geändert
// haben. Beim Anpassen von BRAIN_SYSTEM diese Zahl hochzählen.
const BRAIN_VERSION = 1;

function sourceHash(profile: AthleteProfile, memory: MemoryEntry[]): string {
  const source = JSON.stringify({
    v: BRAIN_VERSION,
    goal: profile.goal,
    experience: profile.experience,
    constraints: profile.constraints,
    preferences: profile.preferences,
    sport: profile.sport,
    level: profile.level,
    methodology: profile.methodologyPreference,
    memory: memory.map((m) => `${m.source}:${m.content}`),
  });
  return createHash("sha256").update(source).digest("hex");
}

const BRAIN_SYSTEM = `Du verdichtest das gesammelte Wissen über einen Sportler zu einem kompakten Coach-Profil, das ein KI-Trainingscoach bei JEDER Chat-Nachricht als Gedächtnis mitbekommt.

Aufgabe: Extrahiere aus den Rohdaten (Profil, Gedächtnis-Einträge, ggf. eingelesene Trainingsdokumente) ALLES, was der Coach im Alltag wirklich braucht — und lass alles weg, was er nicht braucht.

UNBEDINGT behalten (das sind die teuren Fehler, wenn sie fehlen):
- Feste, wiederkehrende Termine (z.B. "Di/Do Vereinstraining, keine Uhr") — wortgenau
- Verletzungen, Beschwerden, gesundheitliche Einschränkungen, Medikamente
- Explizite Anweisungen und Wünsche des Athleten an den Coach
- Harte Leistungsdaten: Bestzeiten, Schwellenwerte, Zonen-Grundlage, Kadenzziele
- Trainingsphilosophie/Methodik in 2-4 Sätzen (nicht die ganze Herleitung)
- Aktuelle Trainingsphase und was danach kommt
- Konkrete Warnungen/Lehren aus der Vergangenheit (z.B. "E-Bike-Touren zählen als Last, nicht direkt vor Longruns")
- Vorlieben und Abneigungen

WEGLASSEN:
- Allgemeines Sportwissen, das jeder Coach kennt (Zonenmodelle, Periodisierungstheorie, Ernährungsgrundlagen) — das hat der Coach separat
- Herleitungen, Begründungen, Quellenangaben, Meta-Kommentare über Dokumente
- Wiederholungen: dieselbe Information steht oft in mehreren Einträgen, nimm sie EINMAL
- Veraltetes, das durch Neueres überholt ist (nimm den neuesten Stand)
- Tagesaktuelle Werte (Trainings, Schlaf, HRV, aktueller Plan) — die bekommt der Coach ohnehin frisch aus der Datenbank

Format: dichte deutsche Stichpunkte unter kurzen Überschriften. Keine Einleitung, kein Fazit, keine Floskeln. Schreib so knapp wie möglich, ohne dass Information verloren geht. Wenn zu einem Punkt nichts vorliegt, lass die Überschrift ganz weg.`;

function fallbackBrain(profile: AthleteProfile, memory: MemoryEntry[]): string {
  // Ohne API-Key oder bei einem Fehler: lieber ein gekürztes Gedächtnis als
  // gar keins — aber hart begrenzt, damit der Kostenvorteil erhalten bleibt.
  const entries = memory.slice(0, 6).map((m) => `- [${m.source}] ${m.content.slice(0, 600)}`);
  return [
    profile.goal ? `Ziel: ${profile.goal}` : "",
    profile.constraints ? `Rahmenbedingungen: ${profile.constraints}` : "",
    profile.preferences ? `Vorlieben: ${profile.preferences}` : "",
    profile.methodologyPreference ? `Anweisungen: ${profile.methodologyPreference}` : "",
    entries.length > 0 ? `\nGedächtnis (gekürzt):\n${entries.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// Liefert das aktuelle Gehirn und erneuert es nur, wenn sich die Quelle
// geändert hat. Wirft NIE — der Chat darf daran nicht scheitern.
export async function ensureCoachBrain(
  userId: string,
  profile?: AthleteProfile,
  memory?: MemoryEntry[],
): Promise<string> {
  const p = profile ?? (await getAthleteProfile(userId));
  const m = memory ?? (await getMemoryEntries(userId));

  const hash = sourceHash(p, m);
  if (p.coachBrain && p.coachBrainSourceHash === hash) return p.coachBrain;

  // Nichts zu verdichten: kein Aufruf, kein Kosten.
  const hasSource = m.length > 0 || p.goal || p.constraints || p.preferences || p.methodologyPreference || p.experience;
  if (!hasSource) return "";

  if (!process.env.ANTHROPIC_API_KEY) return fallbackBrain(p, m);

  try {
    const client = new Anthropic();
    const raw = [
      `Sportart: ${sportLabel(p.sport)} · Level: ${levelLabel(p.level)}`,
      p.goal ? `Saisonziel: ${p.goal}` : "",
      p.experience ? `Erfahrung: ${p.experience}` : "",
      p.constraints ? `Rahmenbedingungen: ${p.constraints}` : "",
      p.preferences ? `Vorlieben: ${p.preferences}` : "",
      p.methodologyPreference ? `Anweisungen an den Coach: ${p.methodologyPreference}` : "",
      "",
      "Gedächtnis-Einträge (neueste zuerst):",
      ...m.map((e) => `[${e.source}] ${e.content}`),
    ]
      .filter(Boolean)
      .join("\n");

    const response = await client.messages.create({
      model: BRAIN_MODEL,
      max_tokens: BRAIN_MAX_TOKENS,
      system: BRAIN_SYSTEM,
      messages: [{ role: "user", content: `<rohdaten>\n${raw}\n</rohdaten>\n\nErstelle das kompakte Coach-Profil.` }],
    });
    const block = response.content.find((b) => b.type === "text");
    const brain = block && block.type === "text" ? block.text.trim() : "";
    if (!brain) return fallbackBrain(p, m);

    await updateAthleteProfile(userId, {
      coachBrain: brain,
      coachBrainUpdatedAt: new Date(),
      coachBrainSourceHash: hash,
    });
    return brain;
  } catch (err) {
    console.error(`ensureCoachBrain: Verdichtung fehlgeschlagen für User ${userId}:`, err);
    return p.coachBrain || fallbackBrain(p, m);
  }
}

// Eine explizite Invalidierung braucht es NICHT: ensureCoachBrain vergleicht
// bei jedem Aufruf den Hash über Profil + Gedächtnis (+ BRAIN_VERSION) und
// verdichtet automatisch neu, sobald sich irgendetwas davon geändert hat.
