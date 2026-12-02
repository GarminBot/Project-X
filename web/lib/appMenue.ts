// Die Navigation der App — EINE Liste für drei Leser.
//
// components/Nav.tsx zeichnet daraus die Leiste (auf dem Handy unten, ab lg
// oben in der Kopfzeile), components/profil/MehrKacheln.tsx die Kacheln oben
// auf /profil, und lib/appWegweiser.ts sagt dem Coach, wo was steht. Stünde
// die Liste zweimal da, hiesse ein Punkt in der App anders als in der Antwort
// des Coachs, und eine neue Seite käme in der App an, aber nie beim Coach
// (13.11.2026: er schickte Fynn für WhatsApp auf „/verbindungen“, das seit dem
// 15.09. keine Messenger mehr hat). tests/appWegweiser.test.mjs verlangt für
// jeden Eintrag hier einen im Wegweiser und umgekehrt.
//
// SEIT DEM 02.12.2026 KEIN MENÜ MEHR (Fynn: „Ich will den menü button
// "entfernen" und die wichtigsten punkte wie bei tiktok lder insta unten in
// eine leiste packen“).
// Fünf Punkte stehen in der Leiste, alles andere als Kachel unter «Mehr» —
// `ort` sagt, wo. Ein Punkt heisst überall gleich: „Heute“ und „Plan“ sind
// kurz, weil unter einem Symbol in der Leiste nur ein kurzes Wort Platz hat
// (vorher „Dashboard“ und „Trainingsplan“). tests/leiste.test.mjs hält Zahl,
// Folge und Mitte fest.
//
// Ohne Imports: Nav.tsx ist eine Client-Komponente.

/** "leiste": einer der fünf Punkte der Leiste. "profil": eine Kachel oben auf /profil (Punkt «Mehr»). */
export type MenueOrt = "leiste" | "profil";

export type MenueEintrag = { href: string; label: string; ort: MenueOrt };

export const APP_MENUE: readonly MenueEintrag[] = [
  // ── Die Leiste, von links nach rechts ──────────────────────────────────
  { href: "/", label: "Heute", ort: "leiste" },
  { href: "/plan", label: "Plan", ort: "leiste" },
  // In der Mitte und als einziger Punkt auf Signalrot, wie das „+“ bei
  // TikTok: der Chat ist die Hauptaktion der App.
  { href: "/coach", label: "Coach", ort: "leiste" },
  { href: "/analytics", label: "Analyse", ort: "leiste" },
  // Ganz rechts «Mehr» (☰): dein Profil und, als Kacheln oben auf der Seite,
  // alles, was nicht in der Leiste steht. Hiess bis zum Abend des 02.12.2026
  // «Profil» — Fynn: „Und wo sind die anderen menüpunkte? Admin für mich,
  // freunde etc???“. Unter «Profil» suchte niemand Freunde oder Admin.
  { href: "/profil", label: "Mehr", ort: "leiste" },

  // ── Unter «Mehr», als Kacheln oben auf der Seite ───────────────────────
  // Trainingspartner und Runclubs (AUFTRAG-TRAININGSPARTNER.md): der groesste
  // Hebel auf "wird trainiert" ist sozial, nicht analytisch.
  { href: "/freunde", label: "Freunde", ort: "profil" },
  { href: "/ernaehrung", label: "Ernährung", ort: "profil" },
  { href: "/verbindungen", label: "Verbindungen", ort: "profil" },
  // Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP, lib/mcp/) — ein
  // eigenes Produkt (16.11.2026), fuer MCP-Kunden die wichtigste Seite.
  { href: "/ki", label: "KI-Apps", ort: "profil" },
  // Die AGB versprechen die Kuendigung "ueber die Abo-Seite in der App". Bis
  // zum 08.09.2026 gab es die Seite nur per getippter Adresse und ueber einen
  // Dashboard-Hinweis, der bei einem AKTIVEN Abo gar nicht erscheint — wer
  // bezahlen oder kuendigen wollte, fand den Weg nicht (Audit).
  { href: "/abo", label: "Abo", ort: "profil" },
  { href: "/tools", label: "Tools", ort: "profil" },
];

/** Die fünf Punkte der Leiste, in ihrer Folge. */
export const LEISTE: readonly MenueEintrag[] = APP_MENUE.filter((m) => m.ort === "leiste");

/** Die Kacheln oben auf /profil, Punkt «Mehr» (ohne Runclubs und Admin — die hängen an der Rolle). */
export const UNTER_PROFIL: readonly MenueEintrag[] = APP_MENUE.filter((m) => m.ort === "profil");
