// Uebungsvideos: welche Uebung welches YouTube-Video zeigt.
//
// ── WARUM KURATIERT UND NICHT GESUCHT ────────────────────────────────────────
// Eine automatische Suche (YouTube Data API) liefert, was gerade oben steht —
// auch Clips mit schlechter Technik, Werbung oder eine Stunde Workout. Ein
// Video, das die falsche Ausfuehrung zeigt, ist schlimmer als keins. Deshalb
// steht hier je Uebung EIN ausgesuchtes Video, geprueft ueber YouTubes
// oEmbed-Schnittstelle (existiert, darf eingebettet werden, Titel und Kanal
// stimmen). Was hier nicht steht, bekommt einen Link auf die YouTube-Suche —
// ehrlich als Suche beschriftet, nicht als unser Video.
//
// ── DATENSCHUTZ ──────────────────────────────────────────────────────────────
// Eingebettet wird im erweiterten Datenschutzmodus (youtube-nocookie.com) und
// erst nach einem Klick (components/plan/UebungVideo.tsx). Vorher geht keine
// einzige Anfrage an Google, auch kein Vorschaubild. Beschrieben in
// content/datenschutz.md, Abschnitt "Übungsvideos".
//
// ── AUSTAUSCHEN: GEMEINSAM, SEIT DEM 24.09.2026 ──────────────────────────────
// Die Liste hier ist nur der AUSGANGSPUNKT. Zeigt ein Video etwas anderes
// (gemeldet: beim Nordic Hamstring Curl kam ein Rugby-Video), markiert der
// Athlet es als unpassend, und es ist fuer ALLE bei dieser Uebung weg; ein
// neues sucht er in der App oder fuegt einen Link ein, und das sehen dann alle.
// Wird ein Video von mehreren angesehen und nicht ersetzt, gilt es als
// geprueft. Die Urteile liegen in der Datenbank (uebung_videos,
// uebung_video_urteile), die Auswahl trifft EINE Regel
// (lib/uebungVideoWahl.ts). Diese Liste von Hand zu aendern bleibt moeglich —
// tests/uebungVideos.test.mjs prueft Form und Zuordnung, `npm run
// videos:pruefen` die Existenz gegen oEmbed.

import { normiere } from "./uhr/garminKraft";

export type UebungVideo = {
  /** YouTube-Video-ID, 11 Zeichen. */
  id: string;
  /** Titel laut oEmbed. */
  titel: string;
  /** Kanal laut oEmbed. */
  kanal: string;
  /** Sprache des Videos: "de", "en", oder "ohne" (reine Vorfuehrung); bei einem Vorschlag unbekannt. */
  sprache: "de" | "en" | "ohne" | null;
  /** Aus der gemeinsamen Wahl (lib/uebungVideoWahl.ts): wie viele Athleten es angesehen haben. */
  gesehenVon?: number;
  /** Von so vielen angesehen und von niemandem ersetzt (GEPRUEFT_AB). */
  geprueft?: boolean;
  /** "kuratiert" = aus dieser Liste, "athlet" = von einem Athleten gewaehlt. */
  herkunft?: "kuratiert" | "athlet";
};

/**
 * Die Zuordnung Uebungsname → Schluessel. Das ERSTE passende Muster gewinnt,
 * spezifisch vor allgemein (Bulgarian Split Squat vor Kniebeuge, Nordic vor
 * allem mit "curl"). Getrennt vom Garmin-Katalog (lib/uhr/garminKraft.ts):
 * der kennt keinen Nordic Curl und keine Copenhagen Plank, ein Video dafuer
 * gibt es trotzdem.
 */
const MUSTER: [RegExp, string][] = [
  [/bulgarian|bulgarisch|hinterer fuss erhoeht|rear foot elevated/, "bulgarian_split_squat"],
  [/split squat|split kniebeuge/, "split_squat"],
  [/(seitlich|lateral|side).*(ausfallschritt|\blunges?\b)/, "seitlicher_ausfallschritt"],
  [/ausfallschritt|\blunges?\b/, "ausfallschritt"],
  [/goblet/, "goblet_squat"],
  [/jump squat|sprungkniebeuge|kniebeuge.*sprung|squat jump|sprung.*kniebeuge/, "sprungkniebeuge"],
  [/wall sit|wandsitz/, "wandsitz"],
  [/kniebeuge|squat/, "kniebeuge"],
  [/(einbeinig|single leg|one leg).*(rumaenisch|romanian|rdl|kreuzheben|deadlift)|(rumaenisch|romanian|rdl|kreuzheben|deadlift).*(einbeinig|single leg|one leg)/, "einbeiniges_kreuzheben"],
  [/rumaenisch|romanian|\brdl\b/, "rumaenisches_kreuzheben"],
  [/kreuzheben|deadlift/, "kreuzheben"],
  [/hip thrust|hueftstoss/, "hip_thrust"],
  [/glute bridge|beckenheben|beckenlift|hueftheben|\bbruecke\b|\bbridge\b/, "glute_bridge"],
  [/nordic/, "nordic_hamstring"],
  [/copenhagen|kopenhagen/, "copenhagen"],
  [/seitstuetz|side plank|seitlicher (unterarm|ellbogen)stuetz/, "seitstuetz"],
  [/\bplank\b|unterarmstuetz|frontstuetz|ellbogenstuetz/, "plank"],
  [/dead bug/, "dead_bug"],
  [/bird dog|vierfuessler/, "bird_dog"],
  [/pallof/, "pallof_press"],
  [/wadenheben|calf raise|wadenheber/, "wadenheben"],
  [/step up|stepup|aufsteigen/, "step_up"],
  [/box jump|kastensprung|kastenaufsprung/, "box_jump"],
  [/seilspringen|sprungseil|jump rope|seilsprung/, "seilspringen"],
  [/kettlebell swing|kugelhantel.*schwing|kb swing|\bswings?\b/, "kettlebell_swing"],
  [/suitcase|koffer/, "suitcase_carry"],
  [/farmer/, "farmers_carry"],
  [/dead hang|halter haengen|an der stange haengen|\bhaengen\b|bar hold/, "dead_hang"],
  [/liegestuetz|push up|pushup/, "liegestuetz"],
  [/klimmz(ug|uege)|pull up|pullup|chin up/, "klimmzug"],
  [/(langhantel|barbell|vorgebeugt|bent over).*(rudern|row)|(rudern|row).*(langhantel|barbell|vorgebeugt|bent over)/, "rudern_langhantel"],
  [/(kurzhantel|dumbbell|einarmig|one arm|single arm).*(rudern|row)|(rudern|row).*(kurzhantel|dumbbell|einarmig|one arm|single arm)/, "rudern_kurzhantel"],
  [/schulterdruecken|overhead press|shoulder press|ueberkopfdruecken|military press/, "schulterdruecken"],
  [/bankdruecken|bench press/, "bankdruecken"],
  [/russian twist|russischer twist/, "russian_twist"],
  [/superman|rueckenstrecker|rueckenstrecken|back extension|hyperextension/, "rueckenstrecker"],
  [/bergsteiger|mountain climber/, "mountain_climber"],
  [/burpee/, "burpee"],
  [/monster walk|band walk|seitliches gehen mit band|lateral walk/, "band_walk"],
  [/clamshell|clam shell|muschel/, "clamshell"],
  [/nacken/, "nacken_isometrisch"],
];

/**
 * Die Videos. Geprueft am 23.09.2026: alle 41 liefern bei oEmbed 200, sind
 * oeffentlich, einbettbar und keine Shorts (/shorts/ID leitet um). Titel und
 * Kanal stammen aus oEmbed. Ausgesucht nach Quelle (Physiotherapie, Swiss
 * Athletics, Sportmedizin, Trainer-Verbaende), Kuerze und Sprache — deutsch,
 * wo es ein gutes kurzes gab. ANGESEHEN hat sie bei der Auswahl niemand: wer
 * eins ersetzt, schaut es sich an. Ein Schluessel ohne Eintrag heisst: noch
 * kein Video — dann gibt es die Suche.
 */
export const VIDEOS: Partial<Record<string, UebungVideo>> = {
  kniebeuge: { id: "ny7lV01GvFM", titel: "Athletiktraining Langhantel - Instruktion Kniebeuge hinten", kanal: "Swiss Athletics", sprache: "de" },
  goblet_squat: { id: "vwcd-E0Iouk", titel: "Der Goblet Squat | für einen kräftigen Rücken und bewegliche Hüften - Tutorial auf deutsch", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  bulgarian_split_squat: { id: "DQ1lm1QoYIg", titel: "Erhöhter Ausfallschritt / Bulgarian Split Squat (deutsches Tutorial)", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  split_squat: { id: "qW5OGJ62ZjY", titel: "How to Do a Split Squat: A Guide from Physical Therapists", kanal: "Hinge Health", sprache: "en" },
  ausfallschritt: { id: "3s5fn3OcIMk", titel: "Lunge / Ausfallschritt - Richtige Ausführung einfach erklärt | Lunges / Ausfallschritte", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  seitlicher_ausfallschritt: { id: "iOutvI0hCWU", titel: "Side Lunges | Richtige Ausführung der seitlichen Ausfallschritte", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  kreuzheben: { id: "Hfati0dAXME", titel: "Tutorial: Kreuzheben lernen – Technik & richtige Ausführung 🏋️‍♀️", kanal: "FIT FOR FUN", sprache: "de" },
  rumaenisches_kreuzheben: { id: "J3AsbKDVfpo", titel: "Technik Tutorial! Wie geht Rumänisches Kreuzheben? - Die beste Übung für den Po 🍑", kanal: "HERO Workout", sprache: "de" },
  einbeiniges_kreuzheben: { id: "FuUXN7KGcX4", titel: "Einbeinges Kreuzheben - effektive Übung für Beine und Rücken", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  hip_thrust: { id: "IxscGTRr5oY", titel: "Hip Thrusts richtig ausführen - Technikcheck", kanal: "Power & Fitness", sprache: "de" },
  glute_bridge: { id: "Frl3QaFCVu8", titel: "Glute Bridge | Beckenheben als Po-Training für zuhause | AOK", kanal: "AOK - Der Gesundheitskanal", sprache: "de" },
  // Ersetzt am 24.09.2026: das vorige (kzGXXxDK420, SportsAndMedicine) zeigte
  // laut Betreiber ein Rugby-Video. Dieses: 2 Minuten, deutsch, fuer Laeufer
  // und Radfahrer — Titel und Kanal aus oEmbed, angesehen hat es niemand.
  nordic_hamstring: { id: "f-kFA7rIbuA", titel: "Nordic Hamstring Curls: Optimales Training für Läufer & Radfahrer", kanal: "MY sport", sprache: "de" },
  copenhagen: { id: "Ba3ayn3I5sM", titel: "Leistenschmerzen vorbeugen mit nur einer Übung | Copenhagen Adduction", kanal: "SportsAndMedicine", sprache: "de" },
  plank: { id: "R0vaZDChk98", titel: "Wie geht die Unterarmstütz? Mit der Plank die Bauchmuskulatur trainieren...", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  seitstuetz: { id: "sPCuWyFOjvk", titel: "Seitstütz für Deinen stabilen Rumpf (Sideplank)", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  dead_bug: { id: "6BUVunRfJig", titel: "Der Käfer / Dead Bug für das Training Deiner Bauchmuskeln", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  bird_dog: { id: "qh48UejslYQ", titel: "Birddog — tolle Übung für Deinen Rücken", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  pallof_press: { id: "n8ZZG9gElhs", titel: "How to Do a Pallof Press: A Guide from Physical Therapists", kanal: "Hinge Health", sprache: "en" },
  wadenheben: { id: "u97ss74Wd4s", titel: "Wadenheben an der Treppenstufe | Wadentraining und Wadendehnung in Einem", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  step_up: { id: "URHdW9js6DM", titel: "Understanding Proper Step Up Form and Technique", kanal: "National Academy of Sports Medicine (NASM)", sprache: "en" },
  box_jump: { id: "kNIInK_Le8I", titel: "How to Do Beginner Box Jump Exercises", kanal: "National Academy of Sports Medicine (NASM)", sprache: "en" },
  sprungkniebeuge: { id: "zhazieMf01U", titel: "Kniebeugen sind zu leicht für Dich?! Füge Sprünge hinzu!", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  seilspringen: { id: "knPJFWz0YKU", titel: "Richtig Seilspringen lernen | Fitness & Kraftsport | Sport-Thieme", kanal: "Sport-Thieme", sprache: "de" },
  kettlebell_swing: { id: "fpEBeFazPNM", titel: "How-To: Kettlebell Swings I #10", kanal: "Fitness First Germany", sprache: "de" },
  farmers_carry: { id: "C5S-embdzMM", titel: "How-To: Farmers Walk I #9", kanal: "Fitness First Germany", sprache: "de" },
  suitcase_carry: { id: "y-hn_Ha1-RE", titel: "How To Perform The Suitcase Carry", kanal: "Dr. Carl Baird", sprache: "en" },
  dead_hang: { id: "3CEmHJXbNpc", titel: "How to dead hang", kanal: "Adam McCubbin", sprache: "en" },
  liegestuetz: { id: "HD-y12nZvYc", titel: "Die Liegestütze - simple aber effektive Übung", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  klimmzug: { id: "eACIyl9jTK8", titel: "Tutorial: Klimmzüge für Anfänger - richtige Ausführung & Technik 💪", kanal: "FIT FOR FUN", sprache: "de" },
  rudern_kurzhantel: { id: "Ccs4xNjkxdA", titel: "Einarmiges Kurzhantel Rudern (Technik Tutorial) | Richtige Ausführung und häufige Fehler", kanal: "Coach Stef", sprache: "de" },
  rudern_langhantel: { id: "uBbrwcr92Hw", titel: "Langhantel Rudern (Technik Tutorial) | Verschiedene Griffe und häufige Fehler", kanal: "Coach Stef", sprache: "de" },
  schulterdruecken: { id: "8melm_RsiZE", titel: "Tutorial: Military Press für Anfänger | die richtige Technik & Ausführung 💪", kanal: "FIT FOR FUN", sprache: "de" },
  bankdruecken: { id: "5cn8pxftJ2M", titel: "Athletiktraining Langhantel - Instruktion Bankdrücken", kanal: "Swiss Athletics", sprache: "de" },
  russian_twist: { id: "r2ZAjvO4o1A", titel: "Russian Twists für Deine Bauchmuskeln - sieh Dir die richtige Ausführung an", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  rueckenstrecker: { id: "Uh6WzF_wtNM", titel: "Super Übung für super Rückenmuskulatur: der Superman. Super!", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  mountain_climber: { id: "jKAnZrMXOBc", titel: "Mountain Climbers - super Übung für Deine Bauchmuskeln!", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  burpee: { id: "pFs3zBSxMxo", titel: "Wie gehen Burpees | Tolle Übung aus dem HIIT Training", kanal: "Matthias von HNL Physiotherapie", sprache: "de" },
  wandsitz: { id: "5aRNtJnP1Gs", titel: "Bewegung im Alltag 4 - Wandsitzen", kanal: "Bundesinstitut für Öffentliche Gesundheit", sprache: "de" },
  band_walk: { id: "zoCf7fvUxzI", titel: "HOW TO Miniband Monster Walk 💪💪 | Beintraining | Sidewalk |  Resistance Band Workout | Tutorial 💯", kanal: "Akademie für Sport und Gesundheit", sprache: "ohne" },
  clamshell: { id: "gFyIjunfbbg", titel: "How to Do the Clamshell Exercise", kanal: "Hinge Health", sprache: "en" },
  nacken_isometrisch: { id: "kMAlwI-aS18", titel: "Simple Neck Isometric Exercises for Cervical Spondylosis | Portea Medical", kanal: "Portea", sprache: "en" },
};

/** Der Schluessel zu einem Uebungsnamen — oder null. */
export function videoSchluessel(name: string | null | undefined): string | null {
  if (!name) return null;
  const t = normiere(name);
  for (const [muster, schluessel] of MUSTER) if (muster.test(t)) return schluessel;
  return null;
}

/** Das kuratierte Video zu einem Uebungsnamen — oder null. */
export function videoFuer(name: string | null | undefined): UebungVideo | null {
  const s = videoSchluessel(name);
  return s ? (VIDEOS[s] ?? null) : null;
}

/** Alle Schluessel, die MUSTER kennt — fuer den Test (jeder braucht ein Video oder einen Grund). */
export const VIDEO_SCHLUESSEL: readonly string[] = [...new Set(MUSTER.map(([, s]) => s))];

/**
 * Lesbare Namen der Schluessel — fuer die Betreiber-Ansicht (/admin/videos),
 * wo nur der Schluessel gespeichert ist. Jeder Schluessel aus MUSTER braucht
 * einen (tests/uebungVideoAdmin.test.mjs).
 */
const UEBUNG_NAMEN: Record<string, string> = {
  bulgarian_split_squat: "Bulgarian Split Squat",
  split_squat: "Split Squat",
  seitlicher_ausfallschritt: "Seitlicher Ausfallschritt",
  ausfallschritt: "Ausfallschritt",
  goblet_squat: "Goblet Squat",
  sprungkniebeuge: "Sprungkniebeuge",
  wandsitz: "Wandsitz",
  kniebeuge: "Kniebeuge",
  einbeiniges_kreuzheben: "Einbeiniges Kreuzheben",
  rumaenisches_kreuzheben: "Rumänisches Kreuzheben",
  kreuzheben: "Kreuzheben",
  hip_thrust: "Hip Thrust",
  glute_bridge: "Glute Bridge",
  nordic_hamstring: "Nordic Hamstring Curl",
  copenhagen: "Copenhagen Plank",
  seitstuetz: "Seitstütz",
  plank: "Plank",
  dead_bug: "Dead Bug",
  bird_dog: "Bird Dog",
  pallof_press: "Pallof Press",
  wadenheben: "Wadenheben",
  step_up: "Step-up",
  box_jump: "Box Jump",
  seilspringen: "Seilspringen",
  kettlebell_swing: "Kettlebell Swing",
  suitcase_carry: "Suitcase Carry",
  farmers_carry: "Farmer's Carry",
  dead_hang: "Dead Hang",
  liegestuetz: "Liegestütz",
  klimmzug: "Klimmzug",
  rudern_langhantel: "Rudern mit Langhantel",
  rudern_kurzhantel: "Rudern mit Kurzhantel",
  schulterdruecken: "Schulterdrücken",
  bankdruecken: "Bankdrücken",
  russian_twist: "Russian Twist",
  rueckenstrecker: "Rückenstrecker",
  mountain_climber: "Mountain Climber",
  burpee: "Burpee",
  band_walk: "Band Walk",
  clamshell: "Clamshell",
  nacken_isometrisch: "Nacken isometrisch",
};

/**
 * Der Name zu einem Schluessel. Freie Schluessel sind der normierte Name
 * ohne Umlaute ("frei:plyometrie stufe") — sie bekommen nur Grossbuchstaben
 * zurueck, KEINE Umlaute: aus "querstuetz" wuerde sonst "Qürstütz".
 */
export function uebungsName(schluessel: string): string {
  if (UEBUNG_NAMEN[schluessel]) return UEBUNG_NAMEN[schluessel];
  if (schluessel.startsWith("frei:")) {
    return schluessel
      .slice(5)
      .split(" ")
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(" ");
  }
  return schluessel;
}

/**
 * Zeilen, die keine Uebung sind, sondern der Rahmen darum — "Einwärmen",
 * "Mobilisation", "Ausklang". Sie bekommen kein Video und keine Suche.
 *
 * Gesehen am 24.09.2026: "Einwärmen" zeigte das Kniebeuge-Video, weil der
 * Name nichts fand und die Beschreibung ("seichte Kniebeuge, Hüftöffner …")
 * herhalten musste. Mit dem gemeinsamen Austausch waere das gefaehrlich: wer
 * dort "passt nicht" drueckt, haette das Kniebeuge-Video fuer ALLE echten
 * Kniebeugen entfernt. Deshalb zaehlt nur noch der Name.
 */
const RAHMEN = /^(?:auf|ein)waermen|^uebung$|warm ?up|mobilis|lockern|lockerung|einlaufen|auslaufen|ausklang|cool ?down|abwaermen|dehnen|stretching|\bpause\b|erholung/;

/** Ist die Zeile Rahmen statt Uebung? */
export function istRahmen(name: string | null | undefined): boolean {
  return !name || RAHMEN.test(normiere(name));
}

/**
 * Der Schluessel fuer Uebungen, die MUSTER nicht kennt: "frei:" plus der
 * normierte Name ohne Zahlen ("Plyometrie Stufe 1" → "frei:plyometrie stufe").
 * So kann ein Athlet auch fuer sie ein Video waehlen, und der naechste mit
 * derselben Uebung sieht es.
 */
export function freierSchluessel(name: string): string | null {
  const t = normiere(name)
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
  return t.length >= 3 ? `frei:${t}` : null;
}

/**
 * Der Schluessel einer Uebungszeile — NUR aus dem Namen. Bekannte Uebung →
 * ihr Schluessel ("kniebeuge"), sonst der freie; Rahmen → null.
 */
export function uebungsSchluessel(name: string | null | undefined): string | null {
  if (!name || istRahmen(name)) return null;
  return videoSchluessel(name) ?? freierSchluessel(name);
}

/** Ein Schluessel, wie ihn uebungsSchluessel liefert — fuer die Pruefung von Eingaben. */
export function istGueltigerSchluessel(s: unknown): s is string {
  if (typeof s !== "string") return false;
  if (VIDEO_SCHLUESSEL.includes(s)) return true;
  return /^frei:[a-z][a-z ]{1,59}$/.test(s) && !s.endsWith(" ");
}

/** Das Video aus dieser Liste zu einem Schluessel — der Ausgangspunkt der Wahl. */
export function kuratiertesVideo(schluessel: string | null): UebungVideo | null {
  if (!schluessel) return null;
  const v = VIDEOS[schluessel];
  return v ? { ...v, herkunft: "kuratiert" } : null;
}

/** 11 Zeichen aus YouTubes Alphabet — alles andere ist keine Video-ID. */
export function istVideoId(id: unknown): id is string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id);
}

/** Eingebetteter Spieler im erweiterten Datenschutzmodus. */
export function einbettAdresse(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&modestbranding=1`;
}

/** Vorschaubild — NUR nach der Einwilligung laden, es kommt von Google. */
export function vorschauAdresse(id: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;
}

/** Die YouTube-Suche in einem neuen Fenster — fuer Uebungen ohne kuratiertes Video. */
export function sucheAdresse(begriff: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(begriff)}`;
}

/**
 * Das Video auf YouTube selbst — fuer Telegram und WhatsApp, wo der Coach es
 * als Link schickt (lib/chatMarker.ts). Oeffnet auf dem Handy die YouTube-App.
 */
export function videoAdresse(id: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
}
