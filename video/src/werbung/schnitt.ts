/**
 * Die Werbeclips im Stil der Testwebsite (WERBUNG.md): EINE Quelle fuer Bild
 * (Werbung.tsx), Farbkorrektur (werkzeug/werbung-farbe.mjs) und Ton
 * (ton/werbung.mjs). Alle Zeiten in Bildern bei 24 fps, die Schnitte liegen auf
 * dem Schlag der Musik des Clips.
 */
export const FPS = 24;
export const B = 1080;
export const H = 1920;

/** Bild des n-ten Schlags bei diesem Tempo. */
export const schlag = (bpm: number) => (n: number) => Math.round((n * 60 * FPS) / bpm);

/**
 * Ein Stueck aus einer erzeugten Aufnahme (public/werbung/roh, nicht versioniert).
 * rot: wo Signalrot stehen bleiben darf, als [links, oben, rechts, unten] in Anteilen
 *      des Bildes. Ohne Angabe ueberall, null heisst: ganz schwarzweiss.
 * weg: Stellen mit fremden Zeichen (Stiefel): weich und dunkel, [x, y, rx, ry, Restlicht, Weichzeichner in px].
 * ausschnitt: [links, oben, breite], Anteile; die Hoehe folgt aus 9:16.
 */
export type Stueck = {
  id: string;
  roh: string;
  /** Sekunde in der Aufnahme */
  von: number;
  bilder: number;
  tempo?: number;
  rot?: [number, number, number, number] | null;
  weg?: [number, number, number, number, number?, number?][];
  ausschnitt?: [number, number, number];
  hell?: number;
  gamma?: number;
  kontrast?: number;
};

const s160 = schlag(160);
const s150 = schlag(150);
const s120 = schlag(120);
const s174 = schlag(174);

/* ------------------------------------------------------------------ 1 */
export const WELTEN = {
  id: "ZweiWelten",
  t: { fuesse: s160(4), nah: s160(6), labor: s160(8), werte: s160(13), app: s160(18), finale: s160(26), kante: s160(29), ende: s160(32), schluss: s160(39) },
} as const;

/* ------------------------------------------------------------------ 2 */
/** Sechs Sekunden fuer Stories und Bumper: dieselben Aufnahmen, im selben Schritt vom Regen ins Labor. */
export const KURZ = {
  id: "ZweiWeltenKurz",
  t: { labor: s160(3), kante: s160(5), app: s160(8), ende: s160(11), schluss: s160(16) },
} as const;

export const PLAN = {
  id: "BrichDenPlan",
  t: { match: s150(4), schlaf: s150(8), ruhig: s150(12), sitzung: s150(18), kraft: s150(22), app: s150(24), ende: s150(30), schluss: s150(37) },
} as const;

/* ------------------------------------------------------------------ 3 */
export const HEUTE = {
  id: "HeuteNicht",
  t: { binden: s120(2), spiegel: s120(4), kapuze: s120(5), tuer: s120(7), ping: s120(11), bett: s120(16), spaeter: s120(21), ende: s120(25), schluss: s120(30) },
} as const;

/* ------------------------------------------------------------------ 4 */
export const NEUN = {
  id: "NeunSportarten",
  t: { app: s174(20), ende: s174(29), schluss: s174(37) },
  /** Reihenfolge und Dauer in Schlaegen; Namen wie in der App (web/lib/framework.ts). */
  sport: [
    { name: "Motocross", stueck: "n-mx", ab: s174(0) },
    { name: "Mountainbike", stueck: "n-mtb", ab: s174(4) },
    { name: "Rennrad", stueck: "n-renn", ab: s174(6) },
    { name: "Hyrox", stueck: "n-schlitten", ab: s174(8) },
    { name: "Fitness", stueck: "n-klimm", ab: s174(10) },
    { name: "Langlauf", stueck: "n-lang", ab: s174(12) },
    { name: "Triathlon", stueck: "n-schwimm", ab: s174(14) },
    { name: "Fussball", stueck: "n-match", ab: s174(16) },
    { name: "Laufen", stueck: "n-lauf", ab: s174(18) },
  ],
} as const;

/* ------------------------------------------------------------------ 5 */
/** Erster Januar: dreimal dasselbe Bild, die Leute verschwinden. Bis «Du.» laufen die Schlaege mit 140 (Fitnesscenter-Musik),
 *  dann ist die Musik weg, ab `satz` + 18 schlaegt m1 ein (160 = genau 9 Bilder je Schlag). */
const s140 = schlag(140);
export const JANUAR = {
  id: "ErsterJanuar",
  t: { paar: s140(6), du: s140(11), satz: 155, wucht: 173, app: 209, ende: 281, schluss: 344 },
} as const;
/** Sechs Sekunden: alle, dann nur noch sie. */
export const JANUAR_KURZ = {
  id: "ErsterJanuarKurz",
  t: { du: s140(3), app: s140(6), ende: s140(9), schluss: s140(14) },
} as const;

/* ------------------------------------------------------------------ 6 */
export const FONDUE = {
  id: "FondueChinoise",
  t: { zwei: s120(5), drei: s120(9), coach: s120(15), schnee: s120(20), app: s120(26), ende: s120(30), schluss: s120(35) },
} as const;

/* ------------------------------------------------------------------ 7 */
export const VORSATZ = {
  id: "VergissVorsaetze",
  t: { taeglich: s150(8), frueh: s150(12), kebab: s150(16), app: s150(20), laeuft: s150(26), nah: s150(30), ende: s150(34), schluss: s150(41) },
} as const;

const L = (a: number, b: number) => b - a;
const j = JANUAR.t, jk = JANUAR_KURZ.t, fo = FONDUE.t, vo = VORSATZ.t;
const w = WELTEN.t, p = PLAN.t, h = HEUTE.t, n = NEUN.sport;
const nd = (i: number) => (i + 1 < n.length ? n[i + 1].ab : NEUN.t.app) - n[i].ab;
/** Die Socken der Laeuferin; darueber ist nichts rot. */
const SOCKEN: [number, number, number, number] = [0, 0.6, 1, 1];

export const STUECKE: Stueck[] = [
  // 1 Zwei Welten
  { id: "w-nacht", roh: "nacht", von: 0, bilder: L(0, w.fuesse), rot: SOCKEN, hell: 1.35 },
  { id: "w-fuesse", roh: "fuesse", von: 0.12, bilder: L(w.fuesse, w.nah) },
  { id: "w-nah", roh: "nah", von: 1.95, bilder: L(w.nah, w.labor) + 8, rot: null, hell: 1.05 },
  { id: "w-nahlabor", roh: "nahlabor", von: 0, bilder: L(w.labor, w.werte), rot: null },
  { id: "w-labor", roh: "laborlauf", von: 0, bilder: L(w.werte, w.app), rot: SOCKEN },
  // Zwischen 2.05 und 2.75 liegt ein Atemwoelkchen auf dem Gesicht, im Labor sieht es wie ein Schmierer aus.
  // Zwei Schritte dauern genau 0.75 s: der Sprung von 2.04 auf 2.79 faellt in dieselbe Schrittphase.
  { id: "w-kipp-nacht", roh: "nacht", von: 0.915, bilder: L(w.finale, w.kante), rot: SOCKEN, hell: 1.3 },
  { id: "w-kipp-labor", roh: "laborlauf", von: 0.915, bilder: L(w.finale, w.kante), rot: SOCKEN },
  { id: "k-nacht", roh: "nacht", von: 0, bilder: KURZ.t.kante, rot: SOCKEN, hell: 1.35 },
  { id: "k-labor", roh: "laborlauf", von: 0, bilder: KURZ.t.kante, rot: SOCKEN },
  { id: "w-kante-nacht", roh: "nacht", von: 2.79, bilder: L(w.kante, w.ende), rot: SOCKEN, hell: 1.3 },
  { id: "w-kante-labor", roh: "laborlauf", von: 2.79, bilder: L(w.kante, w.ende), rot: SOCKEN },
  // 2 Brich den Plan
  { id: "p-riss", roh: "plan", von: 0.02, bilder: L(0, p.match), hell: 1.25 },
  { id: "p-match", roh: "match", von: 0.35, bilder: L(p.match, p.schlaf), hell: 1.12 },
  { id: "p-kebab", roh: "kebab", von: 0.2, bilder: L(p.schlaf, p.ruhig), rot: [0.1, 0.72, 0.57, 0.9], weg: [[0.84, 0.94, 0.36, 0.145, 0.09, 9]], hell: 1.05 },
  { id: "p-oma", roh: "oma", von: 1.75, bilder: L(p.ruhig, p.sitzung), tempo: 1.3, rot: [0, 0.55, 1, 1] },
  { id: "p-sitzung", roh: "sitzung", von: 0.95, bilder: L(p.sitzung, p.kraft), ausschnitt: [0.2, 0.26, 0.6], rot: [0.3, 0.6, 0.7, 0.8] },
  { id: "p-kraft", roh: "kraft", von: 0.2, bilder: L(p.kraft, p.app), rot: [0, 0.6, 1, 1] },
  // 3 Heute nicht
  { id: "h-augen", roh: "augen", von: 0.12, bilder: L(0, h.binden), rot: null },
  { id: "h-binden", roh: "binden", von: 0.35, bilder: L(h.binden, h.spiegel), hell: 1.15 },
  { id: "h-schlag", roh: "spiegel", von: 0.62, bilder: L(h.spiegel, h.kapuze), rot: null },
  { id: "h-kapuze", roh: "spiegel", von: 1.72, bilder: L(h.kapuze, h.tuer), rot: null },
  { id: "h-tuer", roh: "tuer", von: 0.55, bilder: L(h.tuer, h.ping), rot: [0, 0.5, 1, 1], hell: 1.25 },
  { id: "h-handy", roh: "handy", von: 0.5, bilder: L(h.ping, h.bett), rot: null, hell: 1.2 },
  { id: "h-bett", roh: "fall", von: 1.28, bilder: L(h.bett, h.spaeter), rot: [0, 0.6, 1, 1] },
  { id: "h-spaeter", roh: "locker", von: 1.5, bilder: L(h.spaeter, h.ende), rot: [0, 0.55, 1, 1] },
  // 4 Neun Sportarten
  { id: "n-mx", roh: "mx", von: 0.8, bilder: nd(0), rot: [0.1, 0.44, 0.6, 0.62], hell: 1.5 },
  { id: "n-mtb", roh: "mtb", von: 0.55, bilder: nd(1), hell: 1.75 },
  { id: "n-renn", roh: "renn", von: 0.7, bilder: nd(2), hell: 1.45 },
  { id: "n-schlitten", roh: "schlitten", von: 1.5, bilder: nd(3), rot: [0, 0.55, 1, 1], hell: 1.3 },
  { id: "n-klimm", roh: "klimm", von: 1.75, bilder: nd(4), rot: [0, 0.6, 1, 1], hell: 1.35 },
  { id: "n-lang", roh: "lang", von: 2.1, bilder: nd(5), rot: [0, 0, 1, 0.45], hell: 1.4 },
  { id: "n-schwimm", roh: "schwimm", von: 0.04, bilder: nd(6) },
  { id: "n-match", roh: "match", von: 0.4, bilder: nd(7), hell: 1.12 },
  { id: "n-lauf", roh: "nacht", von: 3.15, bilder: nd(8), rot: SOCKEN, hell: 1.35 },
  // 5 Erster Januar (feste Kamera, damit die drei Bilder aufeinander passen)
  { id: "j-alle", roh: "gym1", von: 0, bilder: j.paar, rot: SOCKEN, hell: 1.25 },
  { id: "j-paar", roh: "gym2", von: 0.2, bilder: L(j.paar, j.du), rot: SOCKEN, hell: 1.25 },
  { id: "j-du", roh: "gym3", von: 0, bilder: L(j.du, j.app), rot: SOCKEN, hell: 1.35 },
  // 6 Fondue chinoise
  { id: "f-24", roh: "tisch24", von: 0.1, bilder: fo.zwei },
  { id: "f-25", roh: "tisch25", von: 0.2, bilder: L(fo.zwei, fo.drei) },
  { id: "f-26", roh: "tisch26", von: 0, bilder: L(fo.drei, fo.coach) },
  { id: "f-schnee", roh: "schnee", von: 0.3, bilder: L(fo.schnee, fo.app), rot: [0, 0.4, 1, 1] },
  // 7 Vergiss deine Vorsaetze
  { id: "v-dach", roh: "dach", von: 0.1, bilder: vo.taeglich, rot: [0, 0.6, 1, 1], hell: 1.25 },
  { id: "v-taeglich", roh: "tuer", von: 0.4, bilder: L(vo.taeglich, vo.frueh), rot: [0, 0.5, 1, 1], hell: 1.25 },
  { id: "v-frueh", roh: "fall", von: 0.7, bilder: L(vo.frueh, vo.kebab), rot: [0, 0.6, 1, 1] },
  { id: "v-kebab", roh: "kebab", von: 0.2, bilder: L(vo.kebab, vo.app), rot: [0.1, 0.72, 0.57, 0.9], weg: [[0.84, 0.94, 0.36, 0.145, 0.09, 9]], hell: 1.05 },
  // Zwischen 1.7 und 2.3 s verwischt der Atem sein Gesicht: darum zwei Einstellungen, der Schnitt liegt auf dem Schlag
  { id: "v-laeuft", roh: "strasse", von: 0, bilder: L(vo.laeuft, vo.nah), rot: [0, 0.55, 1, 1], hell: 1.3 },
  { id: "v-laeuft-nah", roh: "strasse", von: 2.42, bilder: L(vo.nah, vo.ende), rot: [0, 0.55, 1, 1], hell: 1.3 },
  // Alle: die leere Strasse, nachdem sie durch ist, halb so schnell
  { id: "ende", roh: "fuesse", von: 1.62, bilder: 72, tempo: 0.46, rot: null },
];
