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
import { einheitNachricht, tagKurzText, type PlanNachrichtEingabe } from "../planRender";
import { shiftIsoDate, weekdayShortZurich } from "../time";
import { essplanHeuteText, type GespeicherterPlan } from "../essplan";
import { leseMarker } from "../chatMarker";
import { coachQuelle, mitQuelle } from "../coachQuelle";
import { istGolf } from "../lastfrei";
import { erholungText } from "../readiness";
import { rpeWort } from "../rpeSkala";
import { BESCHWERDE_FELD, fragtNachFeld } from "./fragen";
import { bietetAn, bittetUmAntwort, fragtNachZweiZahlen, offeneStrecke, type FadenStand, type FadenZeile } from "./gespraechsFaden";

export type QuickReply = {
  /** Fertiger Text an den Athleten. */
  text: string;
  /** Was die Regel getan hat — für die Diagnose auf /admin. */
  art: "rpe" | "quittung" | "plan" | "status" | "hilfe" | "heute" | "morgen" | "woche" | "essplan" | "kalibrieren";
  /** Falls gesetzt: dieses RPE für diese Aktivität speichern. */
  rpe?: { activityId: string; wert: number };
  /** Falls gesetzt: das Referenzmass fuer Essensfotos loeschen (/kalibrieren). */
  referenzmassZuruecksetzen?: true;
  /** Falls gesetzt: das Wochenplan-Angebot stand in der Antwort — merken wie der Cron (essplan_spur.angebotAm). */
  essplanAngebot?: true;
};

// ── KURZBEFEHLE ─────────────────────────────────────────────────────────────
//
// EINE Liste fuer drei Stellen: das Menue in Telegram (lib/telegramProfil.ts
// setzt es je verknuepftem Chat), /hilfe und die Erkennung unten. Die
// Reihenfolge ist die im Menue.
//
// Entscheid vom 25.09.2026: ins Menue gehoert, was ein Athlet nachschlagen
// will — Plan, Zustand, Essen, Hilfe. Bis dahin standen dort /start, /link
// und /kalibrieren: die ersten zwei braucht nur, wer noch nicht verknuepft
// ist (alle sechs Telegram-Konten waren es), und das Referenzmass, das
// /kalibrieren loescht, hatte kein einziger Athlet hinterlegt. /plan, /status
// und /hilfe verstand der Bot dagegen laengst — sie standen nur nirgends.
//
// Jede Antwort kommt ohne Modell aus denselben Daten wie die App: der Plan aus
// ladePlanSicht (im Athletenzustand), gerendert von lib/planRender.ts; der
// Essplan aus ladeAktuellenEssplan. Sekunden statt der gemessenen 17-25 s
// einer Coach-Antwort, und kostenlos.
export const KURZBEFEHLE = [
  { befehl: "heute", menue: "Dein Training heute, mit Aufbau" },
  { befehl: "morgen", menue: "Dein Training morgen" },
  { befehl: "woche", menue: "Die nächsten 7 Tage" },
  { befehl: "status", menue: "Erholung, Form und Belastung" },
  { befehl: "essplan", menue: "Dein Essen heute und die Einkaufsliste" },
  { befehl: "hilfe", menue: "Was ich alles kann" },
] as const;

/**
 * Verstanden, aber nicht im Menue. /kalibrieren steht in /hilfe; /plan
 * (heute und morgen in einer Zeile) und /help bleiben fuer alle, die sie
 * schon kennen.
 */
export const WEITERE_BEFEHLE = [
  { befehl: "kalibrieren", hilfe: "Referenzmass für Essensfotos zurücksetzen" },
  { befehl: "plan", hilfe: null },
  { befehl: "help", hilfe: null },
] as const;

export type Kurzbefehl = (typeof KURZBEFEHLE)[number]["befehl"] | (typeof WEITERE_BEFEHLE)[number]["befehl"];

const ALLE_BEFEHLE: readonly string[] = [...KURZBEFEHLE, ...WEITERE_BEFEHLE].map((b) => b.befehl);

/**
 * "/heute", "/Heute ", "/heute@SniixxBot" → "heute". Alles andere → null.
 *
 * Den Zusatz "@Botname" haengt Telegram an, wenn ein Befehl aus einer Liste
 * kommt, die mehrere Bots kennt. Ohne ihn zu erkennen ginge die Nachricht als
 * Frage ans Modell. Ein Befehl mit Text dahinter ("/heute bitte kuerzer") ist
 * eine Frage und bleibt beim Modell.
 */
export function leseKurzbefehl(text: string): Kurzbefehl | null {
  const m = /^\/([a-z]+)(?:@[a-z0-9_]+)?$/i.exec(ohneSprachMarker(text).trim());
  if (!m) return null;
  const befehl = m[1].toLowerCase();
  return ALLE_BEFEHLE.includes(befehl) ? (befehl as Kurzbefehl) : null;
}

/** Was nicht im Athletenzustand steht und nur ein Befehl braucht — der Aufrufer laedt es gezielt. */
export type SchnellZusatz = {
  /** Fuer /essplan: der Plan, der heute gilt (ladeAktuellenEssplan), oder null. */
  essplan?: GespeicherterPlan | null;
  /** Steht eine Frage oder ein Angebot des Coachs offen (wartetAufAntwort)? Ohne Angabe zaehlt nur seine letzte Nachricht. */
  wartet?: boolean;
  /** Steht seit seiner letzten Nachricht eine Frage nach einer Beschwerde offen (nachBeschwerdeGefragt)? */
  beschwerdeOffen?: boolean;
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
 * Seit dem 23.12.2026 zaehlt auch ein Angebot ohne Fragezeichen (R-139): auf "Sag
 * kurz Bescheid, dann raeume ich den Eintrag von der Uhr" kam ein "Passt", zurueck
 * ein 👍, und geschehen ist nichts.
 *
 * Bewusst grosszuegig: eine Frage, die keine war, kostet einen Modellaufruf;
 * eine uebersehene Frage verschluckt die Antwort.
 */
export function fragtNach(letzteCoachNachricht: string): boolean {
  // Die Skala nach dem Training ([[rpe: …]]) und die Morgen-Karte
  // ([[morgencheck: …]]) sind ebenfalls Fragen: ein „gut" darauf beschreibt
  // das Befinden und gehoert zum Coach.
  if (/\[\[\s*(antworten|vorschl|rpe|morgencheck)/i.test(letzteCoachNachricht)) return true;
  const text = letzteCoachNachricht.replace(/\[\[[\s\S]*?\]\]/g, "").trim();
  return text.slice(-160).includes("?") || bietetAn(text) || bittetUmAntwort(text);
}

/** Skala und Morgenkarte sind beantwortet, sobald er getippt hat: davon steht nichts im Verlauf. */
function ohneBeantwortete(inhalt: string, stand: FadenStand): string {
  const m = leseMarker(inhalt);
  let text = inhalt;
  if (m.rpe && stand.rpe?.has(m.rpe)) text = text.replace(/\[\[\s*rpe\b[^\]]*\]\]/gi, "");
  if (m.morgenCheck && stand.morgen?.has(m.morgenCheck)) text = text.replace(/\[\[\s*morgencheck\b[^\]]*\]\]/gi, "");
  return text;
}

/**
 * Steht eine Frage oder ein Angebot offen (R-139)? Geprueft wird jede Nachricht seit seiner letzten,
 * nicht nur die juengste: abends folgt auf die Rueckmeldung zum Training oft noch ein Hinweis zum
 * Essen, und ein "ja" galt dann als Quittung.
 */
export function wartetAufAntwort(zeilen: readonly FadenZeile[], stand: FadenStand = {}): boolean {
  const { von, bis } = offeneStrecke(zeilen);
  return zeilen.slice(von, bis).some((z) => fragtNach(ohneBeantwortete(z.content, stand)));
}

/** Fragt eine der Nachrichten seit seiner letzten nach einer Beschwerde? */
export function nachBeschwerdeGefragt(zeilen: readonly FadenZeile[]): boolean {
  const { von, bis } = offeneStrecke(zeilen);
  return zeilen.slice(von, bis).some((z) => fragtNachFeld(z.content, BESCHWERDE_FELD));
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

// ── Die Antworten der Befehle ───────────────────────────────────────────────

function einheitenAm(state: AthleteState, datum: string): PlanNachrichtEingabe[] {
  return state.sicht.tage.filter((t) => t.date === datum);
}

function datumText(datum: string): string {
  return tagKurzText({ date: datum, day: weekdayShortZurich(datum) });
}

/** /heute und /morgen: jede Einheit mit Aufbau, wie auf /plan. */
function tagAntwort(state: AthleteState, datum: string, wort: string): string {
  const einheiten = einheitenAm(state, datum);
  const kopf = `**${wort}, ${datumText(datum)}**`;
  if (einheiten.length === 0) {
    return `${kopf}\nNichts geplant. Willst du etwas machen, sag es mir — dann plane ich es ein.`;
  }
  // Der Verweis wird in Telegram ein Knopf (lib/telegramTasten.ts), im Web-Chat ein Link.
  return [kopf, ...einheiten.map((e) => einheitNachricht(e, false)), "[[link: Plan mit Videos öffnen | /plan]]"].join("\n\n");
}

/** /woche und /plan: je Tag eine Zeile, eine zweite Einheit darunter mit "+". */
function tageZeilen(state: AthleteState, anzahl: number): string[] {
  const zeilen: string[] = [];
  for (let i = 0; i < anzahl; i++) {
    const datum = shiftIsoDate(state.today, i);
    const [erste, ...weitere] = einheitenAm(state, datum);
    zeilen.push(`**${datumText(datum)}** ${erste ? einheitNachricht(erste, true) : "nichts geplant"}`);
    for (const e of weitere) zeilen.push(`+ ${einheitNachricht(e, true)}`);
  }
  return zeilen;
}

/** Was der Bot kann — auch fuer /start in einem schon verknuepften Chat (lib/telegram.ts). */
export function hilfeText(): string {
  return [
    "Schreib mir einfach normal — ich kenne dein Training, deinen Plan und deine Werte. Fotos gehen auch (Essen, ein abfotografierter Plan, ein Uhren-Display), dazu Sprachnachrichten, PDFs und GPX-Strecken.",
    "",
    "Kurzbefehle — die Antwort kommt sofort, aus denselben Daten wie die App:",
    ...KURZBEFEHLE.filter((b) => b.befehl !== "hilfe").map((b) => `/${b.befehl} — ${b.menue}`),
    ...WEITERE_BEFEHLE.flatMap((b) => (b.hilfe ? [`/${b.befehl} — ${b.hilfe}`] : [])),
  ].join("\n");
}

function statusText(state: AthleteState): string {
  const teile: string[] = [];
  const erholung = erholungText(state.readiness, state.today);
  if (erholung) teile.push(erholung);
  if (state.load) teile.push(`Form ${state.load.tsb > 0 ? "+" : ""}${state.load.tsb}, Fitness ${state.load.ctl}`);
  if (state.acwr != null) teile.push(`Belastungsverhältnis ${state.acwr}`);
  const kern = teile.length > 0 ? teile.join(" · ") : "Für eine Einschätzung fehlen mir noch Daten — verbinde deine Uhr oder trag ein Training ein.";
  const zusatz =
    state.overload.level === "reduzieren"
      ? `\n\nDeine Last ist gerade hoch.${state.overload.grund ? ` ${state.overload.grund}` : ""} ${state.overload.nfor ? "Eine Entlastungswoche ist fällig." : "Zuerst werden die lockeren Einheiten kürzer, die harten bleiben."}`
      : state.overload.level === "beobachten"
        ? "\n\nEin Auge drauf — noch kein Grund zur Sorge."
        : "";
  return kern + zusatz;
}

function befehlsAntwort(befehl: Kurzbefehl, state: AthleteState, zusatz: SchnellZusatz): QuickReply {
  switch (befehl) {
    case "hilfe":
    case "help":
      return { art: "hilfe", text: hilfeText() };
    case "heute":
      return { art: "heute", text: tagAntwort(state, state.today, "Heute") };
    case "morgen":
      return { art: "morgen", text: tagAntwort(state, shiftIsoDate(state.today, 1), "Morgen") };
    case "woche":
      return {
        art: "woche",
        text: ["**Deine nächsten 7 Tage**", ...tageZeilen(state, 7), "", "Mit Aufbau: /heute und /morgen", "[[link: Plan öffnen | /plan]]"].join("\n"),
      };
    case "plan":
      return { art: "plan", text: ["**Das steht an**", ...tageZeilen(state, 2)].join("\n") };
    case "status":
      return { art: "status", text: mitQuelle(statusText(state), coachQuelle({ einheiten: state.activities.slice(0, 10), tage: state.healthDays.slice(0, 7) })) };
    case "essplan": {
      const r = essplanHeuteText({
        plan: zusatz.essplan ?? null,
        heute: state.today,
        versandtag: state.profile.essplanVersandtag ?? null,
        spur: state.profile.essplanSpur ?? null,
      });
      return r.angebot ? { art: "essplan", text: r.text, essplanAngebot: true } : { art: "essplan", text: r.text };
    }
    case "kalibrieren":
      return {
        art: "kalibrieren",
        text: "Referenzmass zurückgesetzt — beim nächsten Essensfoto frage ich wieder nach der Portionsgrösse.",
        referenzmassZuruecksetzen: true,
      };
  }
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
  if (leseKurzbefehl(roh)) return true;
  if (alsRpe(roh) != null) return true;
  return istNurQuittung(roh);
}

/**
 * Prüft, ob diese Nachricht ohne Modell beantwortet werden kann.
 * Gibt null zurück, wenn nicht — dann läuft alles wie bisher.
 *
 * `letzteCoachNachricht` wird gebraucht, um eine blanke Zahl richtig zu
 * deuten: nur wenn der Coach zuletzt selbst nach dem Empfinden gefragt hat,
 * ist „7" ein RPE. Und ein „ja" ist nach einer Frage die Antwort (fragtNach).
 *
 * `zusatz` traegt, was nur ein Befehl braucht (/essplan) — der Aufrufer laedt
 * es, wenn leseKurzbefehl diesen Befehl erkennt.
 */
export function schnellAntwort(
  text: string,
  state: AthleteState,
  letzteCoachNachricht = "",
  zusatz: SchnellZusatz = {},
): QuickReply | null {
  const roh = ohneSprachMarker(text).trim();
  if (!roh) return null;

  // ── Kurzbefehle (/heute, /woche, /essplan …) ────────────────────────────
  const befehl = leseKurzbefehl(roh);
  if (befehl) return befehlsAntwort(befehl, state, zusatz);

  // ── Blanke Zahl als RPE ─────────────────────────────────────────────────
  const wert = alsRpe(roh);
  if (wert != null) {
    // Nach der Anstrengung UND nach einer Beschwerde gefragt: wozu die Zahl gehoert,
    // weiss nur er (R-140). Der Coach fragt nach, statt sie zu verbuchen.
    if (fragtNachZweiZahlen(letzteCoachNachricht)) return null;
    const gefragt = /gefühlt|gefuehlt|anstrengend|1 bis 10|1-10|rpe/i.test(letzteCoachNachricht);
    // Fragt die Nachricht nach EINER bestimmten Einheit ([[rpe: …]], die
    // Rueckmeldung nach dem Training), gilt die Zahl ihr — auch als Korrektur
    // eines schon gesetzten Werts. Sonst wie bisher: nur Einheiten der letzten
    // zwei Tage ohne Bewertung, damit eine Zahl nicht auf einer beliebigen
    // alten Aktivitaet landet.
    const markiert = leseMarker(letzteCoachNachricht).rpe;
    // Hat er die Skala schon angetippt und steht noch die Frage nach der Wade offen, gehoert die Zahl
    // zur Wade: sie ueberschreibt das Empfinden nicht.
    if (zusatz.beschwerdeOffen && markiert && state.activities.find((a) => a.id === markiert)?.rpe != null) return null;
    const grenze = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const offen =
      (markiert ? state.activities.find((a) => a.id === markiert) : undefined) ??
      // Golf zaehlt in keine Belastungsrechnung (R-161): die Zahl gehoert zu einer anderen Einheit.
      state.activities.find((a) => a.date >= grenze && a.rpe == null && !istGolf(a));
    if (gefragt && offen) {
      return {
        art: "rpe",
        rpe: { activityId: offen.id, wert },
        text: `Notiert: ${wert}/10 für ${offen.title} — ${rpeWort(wert)}. Fliesst ab jetzt in deine Belastungsrechnung ein.`,
      };
    }
    return null; // Zahl ohne passenden Zusammenhang: normal beantworten lassen.
  }

  // ── Reine Quittung ──────────────────────────────────────────────────────
  // Nur wenn der Coach nichts gefragt und nichts angeboten hat — sonst ist „ja" die Antwort.
  if (istNurQuittung(roh) && !(zusatz.wartet ?? fragtNach(letzteCoachNachricht))) {
    return { art: "quittung", text: "👍" };
  }

  return null;
}
