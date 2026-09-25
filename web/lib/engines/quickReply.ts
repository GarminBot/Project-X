// ── EBENE 2b: DECISION ENGINE FÜR EINGEHENDE NACHRICHTEN ────────────────────
//
// Nicht jede Nachricht im Messenger ist eine Frage an einen Coach.
//
// WARUM: Die proaktiven Kanäle laufen inzwischen über Regeln (lib/engines/
// decision.ts) — der EINGEHENDE Weg dagegen rief bedingungslos das Modell auf.
// Auch für „ok", für ein Daumen-hoch und, am ärgerlichsten, für die Antwort
// auf die eigene Rückfrage nach dem Empfinden: der Coach fragt nach dem
// Training „wie hat es sich angefühlt? Antworte mit einer Zahl von 1 bis 10",
// und die Zahl „7" kostete danach einen vollen Modellaufruf mit komplettem
// Athletenkontext — nur um sie in eine Spalte zu schreiben.
//
// Diese Datei fängt genau die Fälle ab, in denen die richtige Antwort
// eindeutig aus Daten folgt. Alles andere geht unverändert an das Modell:
// eine echte Frage MUSS eine echte Antwort bekommen, Sparen darf nie zu
// Ausweichen werden.

import type { AthleteState } from "./state";
import { ohneSprachMarker } from "../telegramDatei";

export type QuickReply = {
  /** Fertiger Text an den Athleten. */
  text: string;
  /** Was die Regel getan hat — für die Diagnose auf /admin. */
  art: "rpe" | "quittung" | "plan" | "status" | "hilfe";
  /** Falls gesetzt: dieses RPE für diese Aktivität speichern. */
  rpe?: { activityId: string; wert: number };
};

const QUITTUNGEN = [
  "ok", "okay", "oki", "alles klar", "klar", "gut", "guet", "passt", "super", "top", "perfekt",
  "danke", "merci", "danke dir", "vielen dank", "thx", "cool", "verstanden", "jo", "ja", "jap", "yep",
];

const DANK_EMOJI = ["👍", "👌", "🙏", "💪", "🔥", "✅", "😊", "🙂"];

/**
 * Wartet die letzte Coach-Nachricht auf eine Antwort?
 *
 * Dann ist ein „ja" oder „ok" die ANTWORT und keine Quittung. Bis zum
 * 25.09.2026 fehlte diese Pruefung: das Essplan-Angebot sagt woertlich „sag
 * einfach **ja**", und genau dieses „ja" bekam ein 👍 zurueck — der Coach sah
 * es nie. Gemessen an der Produktion traf es ALLE acht Quittungen der
 * letzten 60 Tage: jede stand direkt nach einer Frage, drei davon nach
 * Antwort-Knoepfen („Soll ich dir die Bestzeit holen?" — „Ja" — 👍).
 *
 * Bewusst grosszuegig: eine Frage, die keine war, kostet einen Modellaufruf;
 * eine uebersehene Frage verschluckt die Antwort.
 */
export function fragtNach(letzteCoachNachricht: string): boolean {
  if (/\[\[\s*(antworten|vorschl)/i.test(letzteCoachNachricht)) return true;
  const text = letzteCoachNachricht.replace(/\[\[[\s\S]*?\]\]/g, "").trim();
  return text.slice(-160).includes("?");
}

/** Nur Ziffern/Satzzeichen/Emoji — kein echter Satz. */
function istNurQuittung(text: string): boolean {
  const roh = text.trim().toLowerCase();
  if (!roh) return false;
  // Emoji-Only
  const ohneEmoji = DANK_EMOJI.reduce((s, e) => s.split(e).join(""), roh).trim();
  if (ohneEmoji === "") return true;
  const gesaeubert = ohneEmoji.replace(/[!.,;:)\s]+$/g, "").trim();
  return QUITTUNGEN.includes(gesaeubert);
}

/**
 * Eine blanke Zahl von 1 bis 10 — aber NUR, wenn sie auch eine Antwort auf
 * die Empfindens-Frage sein kann. Ohne diese Zusatzbedingung würde eine
 * beliebige „8" in einem anderen Zusammenhang stillschweigend als RPE
 * verbucht.
 */
function alsRpe(text: string): number | null {
  const roh = text.trim().replace(/[.,!]/g, "").replace(/\/10$/, "").trim();
  if (!/^\d{1,2}$/.test(roh)) return null;
  const n = Number(roh);
  return n >= 1 && n <= 10 ? n : null;
}

function formatiereTag(tag: { day: string; date: string; title: string; detail: string }): string {
  return `${tag.day} ${tag.date}: ${tag.title}${tag.detail ? ` — ${tag.detail}` : ""}`;
}

/**
 * Reine Textprüfung: KÖNNTE das ein Fall für die Schnellantwort sein?
 *
 * Getrennt von schnellAntwort(), damit für eine normale Frage nicht erst der
 * ganze Athletenzustand geladen wird, nur um festzustellen, dass die Regel
 * nicht greift. Falsch-positive sind unschädlich (schnellAntwort prüft dann
 * genauer), falsch-negative dürfen es nicht geben.
 */
export function istSchnellKandidat(text: string): boolean {
  // Ein gesprochenes "acht" auf die Empfindens-Frage ist genauso ein RPE wie
  // ein getipptes — der Marker der Sprachnachricht darf die Regel nicht
  // aushebeln, sonst liefe jede gesprochene Zahl ins Modell.
  const roh = ohneSprachMarker(text).trim();
  if (!roh) return false;
  const klein = roh.toLowerCase();
  if (["/hilfe", "/help", "/plan", "/status"].includes(klein)) return true;
  if (alsRpe(roh) != null) return true;
  return istNurQuittung(roh);
}

/**
 * Prüft, ob diese Nachricht ohne Modell beantwortet werden kann.
 * Gibt null zurück, wenn nicht — dann läuft alles wie bisher.
 *
 * `letzteCoachNachricht` wird gebraucht, um eine blanke Zahl richtig zu
 * deuten: nur wenn der Coach zuletzt selbst nach dem Empfinden gefragt hat,
 * ist „7" ein RPE.
 */
export function schnellAntwort(
  text: string,
  state: AthleteState,
  letzteCoachNachricht = "",
): QuickReply | null {
  const roh = ohneSprachMarker(text).trim();
  if (!roh) return null;
  const klein = roh.toLowerCase();

  // ── /hilfe ──────────────────────────────────────────────────────────────
  if (klein === "/hilfe" || klein === "/help") {
    return {
      art: "hilfe",
      text:
        "Schreib mir einfach normal — ich kenne dein Training, deinen Plan und deine Werte.\n\n" +
        "Kurzbefehle:\n" +
        "/plan — was heute und morgen ansteht\n" +
        "/status — Form, Belastung und Erholung\n" +
        "/kalibrieren — Referenzmass für Essensfotos zurücksetzen\n\n" +
        "Fotos gehen auch: Essen, ein abfotografierter Plan, ein Uhren-Display. Und Sprachnachrichten — ich lese mit und antworte in Text.",
    };
  }

  // ── /plan ───────────────────────────────────────────────────────────────
  if (klein === "/plan") {
    const naechste = state.plan.slice(0, 2);
    if (naechste.length === 0) {
      return { art: "plan", text: "Für die nächsten Tage ist noch nichts eingetragen. Schau unter Trainingsplan oder frag mich, dann stelle ich etwas zusammen." };
    }
    return { art: "plan", text: `Das steht an:\n${naechste.map(formatiereTag).join("\n")}` };
  }

  // ── /status ─────────────────────────────────────────────────────────────
  if (klein === "/status") {
    const teile: string[] = [];
    if (state.readiness.hasData) teile.push(`Erholung ${state.readiness.score}/100 (${state.readiness.label})`);
    if (state.load) teile.push(`Form ${state.load.tsb > 0 ? "+" : ""}${state.load.tsb}, Fitness ${state.load.ctl}`);
    if (state.acwr != null) teile.push(`Belastungsverhältnis ${state.acwr}`);
    const kern = teile.length > 0 ? teile.join(" · ") : "Für eine Einschätzung fehlen mir noch Daten — verbinde deine Uhr oder trag ein Training ein.";
    const zusatz =
      state.overload.level === "reduzieren"
        ? "\n\nAchtung: mehrere Zeichen für Überlastung. Nimm die nächste harte Einheit raus."
        : state.overload.level === "beobachten"
          ? "\n\nEin Auge drauf — noch kein Grund zur Sorge."
          : "";
    return { art: "status", text: kern + zusatz };
  }

  // ── Blanke Zahl als RPE ─────────────────────────────────────────────────
  const wert = alsRpe(roh);
  if (wert != null) {
    const gefragt = /gefühlt|gefuehlt|anstrengend|1 bis 10|1-10|rpe/i.test(letzteCoachNachricht);
    // Nur Einheiten der letzten zwei Tage, die noch keine Bewertung haben —
    // sonst landet eine Zahl auf einer beliebigen alten Aktivität.
    const grenze = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const offen = state.activities.find((a) => a.date >= grenze && a.rpe == null);
    if (gefragt && offen) {
      const einordnung =
        wert <= 3 ? "locker" : wert <= 5 ? "moderat" : wert <= 7 ? "fordernd" : wert <= 9 ? "hart" : "am Limit";
      return {
        art: "rpe",
        rpe: { activityId: offen.id, wert },
        text: `Notiert: ${wert}/10 für ${offen.title} — ${einordnung}. Fliesst ab jetzt in deine Belastungsrechnung ein.`,
      };
    }
    return null; // Zahl ohne passenden Zusammenhang: normal beantworten lassen.
  }

  // ── Reine Quittung ──────────────────────────────────────────────────────
  // Nur wenn der Coach nichts gefragt hat — sonst ist „ja" die Antwort.
  if (istNurQuittung(roh) && !fragtNach(letzteCoachNachricht)) {
    return { art: "quittung", text: "👍" };
  }

  return null;
}
