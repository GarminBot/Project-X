// Die Navigation der App — EINE Liste für drei Leser.
//
// components/Nav.tsx zeichnet daraus die Leiste (auf dem Handy unten, ab md
// rechtsbündig oben in der Kopfzeile), components/MehrMenue.tsx die Liste hinter «Mehr»,
// und lib/appWegweiser.ts sagt dem Coach, wo was steht. Stünde die Liste
// zweimal da, hiesse ein Punkt in der App anders als in der Antwort des
// Coachs, und eine neue Seite käme in der App an, aber nie beim Coach
// (13.11.2026: er schickte Fynn für WhatsApp auf „/verbindungen“, das seit dem
// 15.09. keine Messenger mehr hat). tests/appWegweiser.test.mjs verlangt für
// jeden Eintrag hier einen im Wegweiser und umgekehrt.
//
// SEIT DEM 02.12.2026 KEIN MENÜ OBEN RECHTS MEHR (Fynn: „Ich will den menü
// button "entfernen" und die wichtigsten punkte wie bei tiktok lder insta
// unten in eine leiste packen“). In der Leiste stehen vier Seiten und ganz
// rechts der Knopf «Mehr» (☰). Er öffnet eine Liste, die über der Leiste
// aufklappt — Fynn am selben Abend, mit eingezeichnetem Rahmen: „wenn ich auf
// mehr klicke soll wie ein drop up menü kommen … wo dann die verschiedenen
// sachen sind“. Davor führte «Mehr» (und zuerst «Profil») auf /profil mit
// Kacheln; dort suchte niemand Freunde oder Admin.
//
// `ort` sagt, wo ein Punkt steht. Ein Punkt heisst überall gleich: „Heute“ und
// „Plan“ sind kurz, weil unter einem Symbol in der Leiste nur ein kurzes Wort
// Platz hat (vorher „Dashboard“ und „Trainingsplan“). tests/leiste.test.mjs
// hält Zahl, Folge und Mitte fest.
//
// Ohne Imports: Nav.tsx ist eine Client-Komponente.

/** "leiste": eine Seite in der Leiste. "mehr": ein Eintrag der Liste hinter «Mehr». */
export type MenueOrt = "leiste" | "mehr";

export type MenueEintrag = { href: string; label: string; ort: MenueOrt };

/** Der fünfte Platz der Leiste: keine Seite, sondern der Knopf, der die Liste öffnet. */
export const MEHR = "Mehr";

export const APP_MENUE: readonly MenueEintrag[] = [
  // ── Die Leiste, von links nach rechts; dahinter der Knopf «Mehr» ───────
  { href: "/", label: "Heute", ort: "leiste" },
  { href: "/plan", label: "Plan", ort: "leiste" },
  // In der Mitte der fünf Plätze und als einziger Punkt auf Signalrot, wie
  // das „+“ bei TikTok: der Chat ist die Hauptaktion der App.
  { href: "/coach", label: "Coach", ort: "leiste" },
  { href: "/analytics", label: "Analyse", ort: "leiste" },

  // ── Die Liste hinter «Mehr», von oben nach unten ───────────────────────
  { href: "/profil", label: "Profil", ort: "mehr" },
  // Trainingspartner und Runclubs (AUFTRAG-TRAININGSPARTNER.md): der groesste
  // Hebel auf "wird trainiert" ist sozial, nicht analytisch.
  { href: "/freunde", label: "Freunde", ort: "mehr" },
  { href: "/ernaehrung", label: "Ernährung", ort: "mehr" },
  { href: "/verbindungen", label: "Verbindungen", ort: "mehr" },
  // Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP, lib/mcp/) — ein
  // eigenes Produkt (16.11.2026), fuer MCP-Kunden die wichtigste Seite.
  { href: "/ki", label: "KI-Apps", ort: "mehr" },
  // Die AGB versprechen die Kuendigung "ueber die Abo-Seite in der App". Bis
  // zum 08.09.2026 gab es die Seite nur per getippter Adresse und ueber einen
  // Dashboard-Hinweis, der bei einem AKTIVEN Abo gar nicht erscheint — wer
  // bezahlen oder kuendigen wollte, fand den Weg nicht (Audit).
  { href: "/abo", label: "Abo", ort: "mehr" },
  { href: "/tools", label: "Tools", ort: "mehr" },
];

/** Die vier Seiten der Leiste, in ihrer Folge; «Mehr» folgt als fünfter Platz. */
export const LEISTE: readonly MenueEintrag[] = APP_MENUE.filter((m) => m.ort === "leiste");

/** Die Einträge der Liste hinter «Mehr» (ohne Runclubs und Admin — die hängen an der Rolle). */
export const IM_MEHR: readonly MenueEintrag[] = APP_MENUE.filter((m) => m.ort === "mehr");
