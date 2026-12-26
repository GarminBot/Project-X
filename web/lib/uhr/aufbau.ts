// Der Aufbau einer Einheit zum Lesen — Block fuer Block, Uebung fuer Uebung.
//
// ── WARUM ES DAS BRAUCHT ─────────────────────────────────────────────────────
// Gemeldet am 23.09.2026: die Beschreibung auf /plan sei "zwar gut, aber viel
// zu lange, und gerade bei Krafttrainings verstehe ich teils nicht, was ich
// machen muss" — mit einem Screenshot aus TrainingPeaks daneben: Bloecke mit
// Buchstaben, je Uebung eine Zeile mit Wiederholungen, dazu ein Video.
//
// Der Text des Coachs ist Fliesstext mit Begruendung und Quellen. Die
// Schrittfolge fuer die Uhr (WatchPlan) ist dagegen genau die Zerlegung, die
// der Athlet braucht: jede Uebung, jeder Satz, jede Pause. Dieser Baustein
// macht aus ihr eine Leseansicht — und weil es DIESELBE Schrittfolge ist, die
// auf die Uhr geht, sagt die Seite, was die Uhr sagt.
//
// ALTE UND NEUE STRUKTUREN: seit dem 23.09.2026 traegt ein Kraft-Schritt
// `uebung` (reiner Name), `hinweis`, `reps` und `gewichtKg`. Aeltere tragen nur
// `description` ("Kniebeuge: 3 Saetze a 5 Wdh. bei ~80-90 % 1RM, 2-3 Min
// Pause") — dann wird sie zerlegt. Die Faelle unten sind aus der Produktion
// abgeschrieben (tests/uhrAufbau.test.mjs).
//
// REINE FUNKTION: keine Datenbank, kein Netz.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import { zielText } from "./abbildung";
import { OHNE_STEUERGROESSE, pruefeZiel } from "./zielPlausibilitaet";
import { gewichtFuer, normiere, repsFuer } from "./garminKraft";
import { istKoppel, sportDesSchritts, teilName } from "./koppel";
import { INTERN, rahmenWort, schrittTeile, schrittText, schrittWort } from "./schrittText";
import { NAMENSPFLICHT } from "../uhrStrukturTreue";
import { kuratiertesVideo, uebungsSchluessel, type UebungVideo } from "../uebungVideos";

export type AufbauZeile = {
  /** "Kniebeuge" — ohne Zahlen. */
  name: string;
  /** "4 Wdh. · 55 kg", "45 Sek pro Seite", "3 Min · Pace 4:00-4:30". */
  vorgabe: string;
  /** Kurzer Ausfuehrungshinweis, ohne die Zahlen der Vorgabe. */
  hinweis: string | null;
  /**
   * Die Uebung als Schluessel fuer die gemeinsame Videowahl — NUR aus dem
   * Namen (lib/uebungVideos.ts uebungsSchluessel). null bei Ausdauer-Zeilen
   * und beim Rahmen ("Einwärmen").
   */
  schluessel: string | null;
  /**
   * Das Video. Hier der Ausgangspunkt aus der Liste; die Seite ersetzt ihn
   * durch die gemeinsame Wahl (lib/uebungVideoWahl.ts mitVideoWahl).
   */
  video: UebungVideo | null;
  /** Suchbegriff fuer YouTube, wenn es (noch) kein Video gibt. Nur bei Uebungen. */
  suche: string | null;
};

export type AufbauBlock = {
  /** "A", "B", … — in der Reihenfolge der Einheit. */
  buchstabe: string;
  /** "Aufwärmen", "Kniebeuge", "Zirkel", "Intervalle", "Auslaufen". */
  titel: string;
  /** "5 Sätze", "3 Runden", "4 ×" — null bei einem einzelnen Durchgang. */
  runden: string | null;
  /** Nur bei Bloecken ohne Zeilen: "10 Min · Puls 140-148". */
  vorgabe: string | null;
  /** Nur bei Bloecken ohne Zeilen: was zu tun ist, gekuerzt. */
  text: string | null;
  zeilen: AufbauZeile[];
  /** "3 Min Pause zwischen den Sätzen", "1:30 Min Pause nach jeder Runde". */
  pause: string | null;
  /** Nur im Koppeltraining, am ersten Block eines Teils: "Rad", "Kraft". */
  teil?: string;
};

export type Aufbau = {
  /** Ein Satz, worum es geht (WatchPlan.kurz) — fehlt bei aelteren Strukturen. */
  kurz: string | null;
  /** Nur der Rahmen (WatchPlan.nurRahmen): was zu tun ist, steht im Text. Er bleibt daneben offen. */
  nurRahmen?: true;
  /** Am Renntag: was vom Tag auf der Uhr ist (WatchPlan.renntag). */
  renntag?: WatchPlan["renntag"];
  /** Uebungsbasiert (Kraft, HIIT, Cardio, Yoga, Pilates) — Zeilen mit Namen und Videos. Im Koppeltraining, sobald ein Teil es ist. */
  uebungen: boolean;
  bloecke: AufbauBlock[];
};

// ── Zeiten und Masse ──────────────────────────────────────────────────────────

/** 0.5 → "30 Sek", 1 → "1 Min", 2.5 → "2:30 Min", 45 → "45 Min". */
export function schrittZeit(minuten: number): string {
  const sek = Math.round(minuten * 60);
  if (sek < 60) return `${sek} Sek`;
  const m = Math.floor(sek / 60);
  const s = sek % 60;
  return s === 0 ? `${m} Min` : `${m}:${String(s).padStart(2, "0")} Min`;
}

function strecke(meter: number): string {
  return meter >= 1000 ? `${String(Math.round(meter / 100) / 10).replace(".", ",")} km` : `${Math.round(meter)} m`;
}

function mass(s: WatchSingleStep): string | null {
  if (s.durationMinutes != null && s.durationMinutes > 0) return schrittZeit(s.durationMinutes);
  if (s.distanceMeters != null && s.distanceMeters > 0) return strecke(s.distanceMeters);
  return null;
}

/**
 * Das Zielband, wie es auf der Uhr ankommt: bei Kraft, Yoga, Pilates und
 * Sonstigem gar keins, sonst nur ein plausibles (lib/uhr/zielPlausibilitaet.ts,
 * absolute Grenzen — die Schwellen des Athleten kennt die Leseansicht nicht).
 * Sonst stuende hier "Puls 5-5", waehrend die Uhr ohne Ziel laeuft.
 */
function ziel(s: WatchSingleStep, sport: WatchSport): string | null {
  if (!s.target || OHNE_STEUERGROESSE.has(sport)) return null;
  const u = pruefeZiel(s.target, sport, null);
  return u.ok ? zielText(u.target) : null;
}

// ── Namen aus aelteren Beschreibungen ─────────────────────────────────────────

/** Eine Vorgabe am Ende eines Namens: "Kniebeuge 55 kg", "Kniebeuge 3x5", "Plank 45 Sek". */
const VORGABE_AM_ENDE =
  /\s+(\d[\d.,]*(?:\s*[-–]\s*\d[\d.,]*)?\s*(?:-?\s*kg(?![a-zäöüß])|wdh\.?|wiederholungen(?![a-zäöüß])|reps?(?![a-zäöüß])|[x×]\s*\d|s(?![a-zäöüß])|sek\.?|sekunden(?![a-zäöüß])|min\.?|minuten(?![a-zäöüß])|m(?![a-zäöüß])|meter(?![a-zäöüß])|sätze|saetze).*)$/i;

/**
 * "Kniebeuge (Squat) 55 kg, 4 Wdh. — Ausführung im Fokus" → Name "Kniebeuge
 * (Squat)", Rest "55 kg, 4 Wdh. — Ausführung im Fokus".
 *
 * Getrennt wird am ERSTEN Doppelpunkt, Komma oder Gedankenstrich. Zahlen am
 * Namensende wandern nur dann in den Rest, wenn sie eine Einheit tragen —
 * "Plyometrie Stufe 1" bleibt ein Name.
 */
export function zerlegeBeschreibung(beschreibung: string): { name: string; rest: string } {
  const d = beschreibung.replace(INTERN, "").replace(/\s+/g, " ").trim();
  // Ein Doppelpunkt trennt zuerst: "Nacken isometrisch - Flexion: Stirn gegen
  // Hand" — dort gehoert der Bindestrich zum Namen (die Variante), der
  // Doppelpunkt leitet die Anweisung ein.
  const doppelpunkt = d.indexOf(": ");
  const m =
    doppelpunkt > 0 && doppelpunkt <= 60
      ? [d, d.slice(0, doppelpunkt), d.slice(doppelpunkt + 2)]
      : d.match(/^(.+?)(?:,\s|\s[—–-]\s)(.+)$/);
  let name = (m ? m[1] : d).trim();
  let rest = (m ? m[2] : "").trim();
  const ende = name.match(VORGABE_AM_ENDE);
  if (ende && ende.index != null && ende.index >= 3) {
    rest = [ende[1].trim(), rest].filter(Boolean).join(", ");
    name = name.slice(0, ende.index).trim();
  }
  return { name, rest };
}

/** Saetze aus dem Text: "3 Sätze", "4 Saetze", "3-4 Sätze" (die untere), "3x60s" (die 3). */
export function saetzeAusText(text: string | null | undefined): number | null {
  if (!text) return null;
  const s = text.match(/(?<![\d,.:/])(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*(?:Sätze|Saetze|Serien|Durchgänge|Durchgaenge)\b/i);
  if (s) return Number(s[1]);
  const x = text.match(/(?<![\d,.:/])(\d{1,2})\s*[x×]\s*\d/);
  return x ? Number(x[1]) : null;
}

/**
 * Eine Satzzeit im Text: "45-60 Sek", "3x60s", "30 s" — fuer Halteuebungen aus
 * aelteren Beschreibungen.
 *
 * NICHT `s\b`: JavaScript zaehlt "ä" nicht als Wortzeichen, also steht nach
 * dem "S" von "Sätze" eine Wortgrenze — "3-4 Sätze" war "3-4 Sek" (gemessen,
 * dieselbe Falle wie am 20.09. bei der Sekunden-Erkennung). Deshalb ein
 * Ausschluss aller Buchstaben samt Umlauten.
 */
const SATZZEIT = /(?:\b\d{1,2}\s*[x×]\s*)?(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*(?:s|sek\.?|sekunden)(?![a-zäöüß])/i;

/** "45–60 Sek" / "60 Sek" — die Spanne bleibt eine Spanne. */
export function satzzeitAusText(text: string): string | null {
  const m = text.match(SATZZEIT);
  if (!m) return null;
  return m[2] ? `${m[1]}–${m[2]} Sek` : `${m[1]} Sek`;
}

const PRO_SEITE = /\b(?:pro|je)\s+(Seite|Bein|Arm)\b/i;

/**
 * Was direkt hinter dem Uebungsnamen in der Uhr-Beschriftung steht und kein Wdh.-Satz ist: «30–45 s», «30 m»,
 * «30 Bodenkontakte», «maximale Haltezeit». Die Schrittdauer sagt es dort nicht: bei «30 s je Seite» sind es
 * beide Seiten, beim Tragen ist es eine Schaetzung.
 */
const MENGE = /^(?:(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s*(s|sek\.?|sekunden|m|meter|bodenkontakte)(?![a-zäöüß])|((?:maximale|max\.)\s+haltezeit|bis\s(?!\d).*))/i;

function mengeAus(s: WatchSingleStep): string | null {
  const [text, name] = [s.description?.trim() ?? "", s.uebung?.trim() ?? ""];
  if (!name || !text.toLowerCase().startsWith(name.toLowerCase())) return null;
  const m = MENGE.exec(text.slice(name.length).replace(/^[\s,:—–-]+/, ""));
  if (!m) return null;
  if (m[3]) return kurzText(m[3].replace(PRO_SEITE, ""));
  const einheit = /^s/i.test(m[2]) ? "Sek" : /^b/i.test(m[2]) ? "Bodenkontakte" : "m";
  return `${m[1].replace(/\s*[-–]\s*/, "–")} ${einheit}`;
}

/**
 * Die Stellen des Rests, die schon in der Vorgabe stehen, fallen weg — je die
 * ERSTE. Nur die erste: "8-12 Wdh., moderate Last (2 Wdh. Reserve)" — die
 * zweite Zahl ist keine Vorgabe, sondern die Reserve, und bleibt stehen.
 */
function hinweisAusRest(rest: string, zeitInVorgabe: boolean): string | null {
  let h = rest;
  // Die Satzzeit ZUERST und genau die, die in der Vorgabe steht (der erste
  // Treffer): "3x60s Halten, 60s Pause" — die zweite Zeitangabe ist die Pause.
  const weg = [
    ...(zeitInVorgabe ? [SATZZEIT] : []),
    /(\d{1,2}(?:\s*[-–]\s*\d{1,2})?)\s*(?:Sätze|Saetze|Serien|Durchgänge|Durchgaenge)\s*(?:à|a|x|×|mit|von)?\s*/i,
    /\b\d{1,2}\s*[x×]\s*\d{1,3}\s*(?:s\b|sek\.?|sekunden|wdh\.?)?\s*/i,
    /(?:ca\.\s*)?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*(?:kontrollierte\s+)?(?:Wdh\.?|Wiederholungen|reps?\b)\s*/i,
    /\d{1,3}(?:[.,]\d)?\s*-?\s*kg(?:-Klasse)?\b\s*/i,
    PRO_SEITE,
  ];
  for (const re of weg) h = h.replace(re, " ");
  h = h
    .replace(INTERN, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([,;.])/g, "$1")
    .replace(/([,;])\s*([,;])+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, "")
    .trim();
  if (!h) return null;
  if (h.length <= 110) return h;
  const schnitt = h.slice(0, 110);
  return `${schnitt.slice(0, Math.max(schnitt.lastIndexOf(" "), 80)).replace(/[\s,;:—–-]+$/, "")} …`;
}

/** Text fuer Bloecke ohne Zeilen (Aufwaermen, Auslaufen, durchgehende Einheiten). */
function kurzText(text: string | null | undefined): string | null {
  const t = text?.replace(INTERN, "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (t.length <= 110) return t;
  const schnitt = t.slice(0, 110);
  return `${schnitt.slice(0, Math.max(schnitt.lastIndexOf(" "), 80)).replace(/[\s,;:—–-]+$/, "")} …`;
}

// ── Zeilen ────────────────────────────────────────────────────────────────────

type Uebung = { name: string; vorgabe: string; hinweis: string | null; saetze: number | null };

/** Eine Uebung aus einem Kraft-Schritt — Felder zuerst, sonst die Beschreibung. */
function uebungAus(s: WatchSingleStep): Uebung {
  const beschreibung = s.description?.trim() ?? "";
  const zerlegt = zerlegeBeschreibung(beschreibung);
  const name = s.uebung?.trim() || zerlegt.name || "Übung";
  const quelle = [beschreibung, s.hinweis ?? ""].join(" ");
  const seite = quelle.match(PRO_SEITE);
  const proSeite = seite ? ` pro ${seite[1][0].toUpperCase()}${seite[1].slice(1).toLowerCase()}` : "";
  const reps = repsFuer(s);
  const kg = gewichtFuer(s);
  const menge = mengeAus(s);
  let vorgabe: string;
  let zeitAusText = false;
  if (menge) {
    vorgabe = `${menge}${proSeite}`;
  } else if (reps) {
    vorgabe = `${reps} Wdh.${proSeite}`;
  } else {
    // Halteuebung: bei aelteren, gefalteten Schritten ("3x60s Plank", 6 Min)
    // ist die Schrittdauer die Summe aller Saetze — die Satzzeit steht im Text.
    const satzzeit = s.uebung ? null : satzzeitAusText(zerlegt.rest);
    zeitAusText = Boolean(satzzeit);
    vorgabe = `${satzzeit ?? mass(s) ?? ""}${proSeite}`.trim();
  }
  if (kg) vorgabe = `${vorgabe}${vorgabe ? " · " : ""}${String(kg).replace(".", ",")} kg`;
  // Neue Strukturen (mit `uebung`) tragen den Hinweis im eigenen Feld — die
  // Beschreibung ist dort nur die Uhr-Beschriftung ("Plank 45 Sek") und
  // ergaebe denselben Wert ein zweites Mal. "pro Bein" steht schon in der
  // Vorgabe und faellt im Hinweis weg.
  const hinweis = s.uebung
    ? s.hinweis?.trim()
      ? kurzText(proSeite ? s.hinweis.replace(PRO_SEITE, "").replace(/^[\s,;:—–-]+|[\s,;:—–-]+$/g, "") : s.hinweis)
      : null
    : s.hinweis?.trim()
      ? kurzText(s.hinweis)
      : hinweisAusRest(zerlegt.rest, zeitAusText);
  return {
    name,
    vorgabe: vorgabe || "—",
    hinweis,
    saetze: s.uebung ? null : saetzeAusText(zerlegt.rest),
  };
}

function uebungsZeile(u: Uebung): AufbauZeile {
  // NUR der Name. Bis zum 24.09.2026 sprang bei einem Namen ohne Treffer die
  // Beschreibung ein — "Einwärmen: seichte Kniebeuge …" zeigte so das
  // Kniebeuge-Video, "Plyometrie … Sprungseil" das Seilspringen-Video. Seit
  // Videos gemeinsam ersetzt werden, haette ein "passt nicht" an so einer
  // Zeile das Video der ECHTEN Uebung fuer alle entfernt.
  const schluessel = uebungsSchluessel(u.name);
  const video = kuratiertesVideo(schluessel);
  return {
    name: u.name,
    vorgabe: u.vorgabe,
    hinweis: u.hinweis,
    schluessel,
    video,
    suche: schluessel && !video ? `${u.name} richtige Ausführung` : null,
  };
}

/** Eine Zeile aus einem Ausdauer-Schritt: sein Text wie auf der Uhr (lib/uhr/schrittText.ts), sonst die Art. */
function ausdauerZeile(s: WatchSingleStep, sport: WatchSport): AufbauZeile {
  const t = schrittTeile(s);
  const vorgabe = [mass(s), ziel(s, sport)].filter(Boolean).join(" · ") || "—";
  return { name: kurzText(t?.name) ?? schrittWort(s, sport, true), vorgabe, hinweis: kurzText(t?.hinweis), schluessel: null, video: null, suche: null };
}

// ── Bloecke ───────────────────────────────────────────────────────────────────

/** Der Text unter einem Block ohne Zeilen. Der Titel steht schon darueber, er kommt nicht ein zweites Mal. */
function blockText(s: WatchSingleStep, titel: string): string | null {
  const t = schrittTeile(s);
  return kurzText(t && normiere(t.name) === normiere(titel) ? t.hinweis : schrittText(s));
}

const istPause = (s: WatchSingleStep) => s.stepType === "rest" || s.stepType === "recovery";

function pauseText(minuten: number | undefined, wo: string): string | null {
  if (!minuten || minuten <= 0) return null;
  return `${schrittZeit(minuten)} Pause ${wo}`;
}

type RohBlock = Omit<AufbauBlock, "buchstabe">;

/**
 * Liest die Schrittfolge als Leseansicht.
 *
 * Kraft (und alles Uebungsbasierte):
 *   - Wiederholungsblock mit EINER Uebung = Saetze: "Kniebeuge · 5 Sätze",
 *     die Pause darin ist die Satzpause.
 *   - Wiederholungsblock mit mehreren Uebungen = Zirkel: "Zirkel · 3 Runden",
 *     eine Pause am Ende gilt nach jeder Runde.
 *   - Aufeinanderfolgende Einzelschritte derselben Uebung = ausgeschriebene
 *     Saetze, zusammengefasst.
 * Ausdauer: Einlaufen, Hauptteil oder Intervalle ("4 ×"), Auslaufen.
 * Koppeltraining (lib/uhr/koppel.ts): jeder Teil nach seiner Sportart, und sein
 * erster Block nennt sie.
 *
 * Gibt null zurueck, wenn es nichts zu zeigen gibt (keine Schrittfolge).
 */
export function baueAufbau(plan: WatchPlan | null | undefined): Aufbau | null {
  if (!plan || !Array.isArray(plan.steps) || plan.steps.length === 0) return null;
  const roh: RohBlock[] = [];
  /** Wo ein Teil beginnt: Nummer seines ersten Blocks und die Sportart. */
  const teile = new Map<number, WatchSport>();
  let sport: WatchSport | null = null;
  let anfang = 0;

  /** Der Block davor, soweit er zum selben Teil gehoert. */
  const letzter = () => (roh.length > anfang ? roh[roh.length - 1] : undefined);

  for (const [nr, step] of (plan.steps as WatchStep[]).entries()) {
    const art = sportDesSchritts(step, plan.sport);
    if (art !== sport) {
      sport = art;
      anfang = roh.length;
      teile.set(anfang, art);
    }
    const uebungen = NAMENSPFLICHT.has(art);
    if (step.kind === "repeat") {
      const kinder = (step.steps ?? []).filter(Boolean);
      const belastung = kinder.filter((k) => !istPause(k));
      const n = Math.max(1, Math.round(step.iterations ?? 1));
      const blockname = step.description?.trim() && !/^\d/.test(step.description.trim()) ? kurzText(step.description) : null;

      if (uebungen && belastung.length === 1) {
        // Saetze EINER Uebung.
        const u = uebungAus(belastung[0]);
        const pause = kinder.find(istPause);
        roh.push({
          titel: u.name,
          runden: n > 1 ? `${n} Sätze` : u.saetze && u.saetze > 1 ? `${u.saetze} Sätze` : null,
          vorgabe: null,
          text: null,
          zeilen: [uebungsZeile(u)],
          pause: n > 1 ? pauseText(pause?.durationMinutes, "zwischen den Sätzen") : null,
        });
        continue;
      }
      if (uebungen) {
        // Zirkel.
        const pausen = kinder.map((k, i) => ({ k, i })).filter(({ k }) => istPause(k));
        const amEnde = pausen.find(({ i }) => i === kinder.length - 1);
        const dazwischen = pausen.filter(({ i }) => i !== kinder.length - 1);
        const zwischenText = dazwischen.length > 0 ? pauseText(dazwischen[0].k.durationMinutes, "zwischen den Übungen") : null;
        const endText = amEnde ? pauseText(amEnde.k.durationMinutes, n > 1 ? "nach jeder Runde" : "danach") : null;
        roh.push({
          titel: blockname ?? "Zirkel",
          runden: n > 1 ? `${n} Runden` : null,
          vorgabe: null,
          text: null,
          zeilen: belastung.map((k) => uebungsZeile(uebungAus(k))),
          pause: [zwischenText, endText].filter(Boolean).join(" · ") || null,
        });
        continue;
      }
      // Ausdauer-Intervalle: jede Zeile, auch die Erholung, gehoert dazu.
      roh.push({
        titel: blockname ?? (n > 1 ? "Intervalle" : "Hauptteil"),
        runden: n > 1 ? `${n} ×` : null,
        vorgabe: null,
        text: null,
        zeilen: kinder.map((k) => ausdauerZeile(k, art)),
        pause: null,
      });
      continue;
    }

    // ── Renntag (lib/renntag.ts): Schritte, die erst auf Tastendruck enden ──
    if (step.offen) {
      const bis = nr === plan.steps.length - 1 ? "bis zum Stopp" : "bis zur Lap-Taste";
      if (step.uebung) {
        // Die Teile eines HYROX-Rennens sind ein Block, nicht sechzehn.
        const zeile = { name: step.uebung, vorgabe: (step.description ?? "").slice(step.uebung.length).replace(/^[:\s]+/, "") || "—", hinweis: null, schluessel: null, video: null, suche: null };
        const vorher = letzter();
        if (vorher?.titel === "Rennen") vorher.zeilen.push(zeile);
        else roh.push({ titel: "Rennen", runden: null, vorgabe: "weiter mit der Lap-Taste", text: null, zeilen: [zeile], pause: null });
        continue;
      }
      const warten = istPause(step);
      roh.push({ titel: warten ? "Am Start" : "Rennen", runden: null, vorgabe: [bis, ziel(step, art)].filter(Boolean).join(" · "), text: warten ? blockText(step, "") : null, zeilen: [], pause: null });
      continue;
    }

    // ── Einzelschritt ──
    if (step.stepType === "warmup" || step.stepType === "cooldown") {
      roh.push({
        titel: rahmenWort(art, step.stepType),
        runden: null,
        vorgabe: [mass(step), ziel(step, art)].filter(Boolean).join(" · ") || null,
        text: blockText(step, rahmenWort(art, step.stepType)),
        zeilen: [],
        pause: null,
      });
      continue;
    }
    if (istPause(step)) {
      // Eine Pause zwischen zwei Bloecken gehoert zum Block davor. Vor dem
      // naechsten Teil ist es die Zeit zum Umziehen, nicht die zwischen den Saetzen.
      const vorher = roh[roh.length - 1];
      const danach = plan.steps[nr + 1];
      const wechsel = !letzter() || (danach != null && sportDesSchritts(danach, plan.sport) !== art);
      const text = pauseText(step.durationMinutes, "danach");
      if (vorher && text && !vorher.pause) vorher.pause = !wechsel && vorher.runden?.endsWith("Sätze") ? pauseText(step.durationMinutes, "zwischen den Sätzen") : text;
      continue;
    }
    // Belastung.
    if (uebungen) {
      const u = uebungAus(step);
      const vorher = letzter();
      // Ausgeschriebene Saetze: dieselbe Uebung direkt hintereinander.
      if (vorher && vorher.zeilen.length === 1 && vorher.titel === u.name && vorher.zeilen[0].vorgabe === u.vorgabe) {
        const bisher = Number(vorher.runden?.match(/^(\d+)/)?.[1] ?? 1);
        vorher.runden = `${bisher + 1} Sätze`;
        if (vorher.pause?.endsWith("danach")) vorher.pause = vorher.pause.replace(/danach$/, "zwischen den Sätzen");
        continue;
      }
      roh.push({
        titel: u.name,
        runden: u.saetze && u.saetze > 1 ? `${u.saetze} Sätze` : null,
        vorgabe: null,
        text: null,
        zeilen: [uebungsZeile(u)],
        pause: null,
      });
      continue;
    }
    roh.push({
      titel: "Hauptteil",
      runden: null,
      vorgabe: [mass(step), ziel(step, art)].filter(Boolean).join(" · ") || null,
      text: blockText(step, "Hauptteil"),
      zeilen: [],
      pause: null,
    });
  }

  const gekoppelt = istKoppel(plan);
  const bloecke = roh.map((b, i) => {
    const teil = gekoppelt && teile.has(i) ? teilName(teile.get(i)!) : null;
    return { ...b, buchstabe: String.fromCharCode(65 + Math.min(i, 25)), ...(teil ? { teil } : {}) };
  });
  return { kurz: plan.kurz?.trim() || null, ...(plan.nurRahmen ? { nurRahmen: true as const } : {}), ...(plan.renntag ? { renntag: plan.renntag } : {}), uebungen: [...teile.values()].some((s) => NAMENSPFLICHT.has(s)), bloecke };
}
