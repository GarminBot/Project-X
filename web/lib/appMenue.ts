// Das Hauptmenü der App — EINE Liste für zwei Leser.
//
// components/Nav.tsx zeichnet daraus das Menü, lib/appWegweiser.ts sagt dem
// Coach, unter welchem Menüpunkt was steht. Stünde die Liste zweimal da,
// hiesse ein Menüpunkt im Menü anders als in der Antwort des Coachs, und eine
// neue Seite käme im Menü an, aber nie beim Coach (13.11.2026: er schickte
// Fynn für WhatsApp auf „/verbindungen“, das seit dem 15.09. keine Messenger
// mehr hat). tests/appWegweiser.test.mjs verlangt für jeden Eintrag hier einen
// im Wegweiser und umgekehrt.
//
// Ohne Imports: Nav.tsx ist eine Client-Komponente.

export type MenueEintrag = { href: string; label: string };

export const APP_MENUE: readonly MenueEintrag[] = [
  { href: "/", label: "Dashboard" },
  { href: "/coach", label: "Coach" },
  { href: "/plan", label: "Trainingsplan" },
  // Trainingspartner und Runclubs (AUFTRAG-TRAININGSPARTNER.md): der groesste
  // Hebel auf "wird trainiert" ist sozial, nicht analytisch.
  { href: "/freunde", label: "Freunde" },
  { href: "/analytics", label: "Analyse" },
  { href: "/ernaehrung", label: "Ernährung" },
  { href: "/verbindungen", label: "Verbindungen" },
  // Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP, lib/mcp/) — ein
  // eigenes Produkt (16.11.2026), fuer MCP-Kunden die wichtigste Seite.
  { href: "/ki", label: "KI-Apps" },
  { href: "/profil", label: "Profil" },
  // Die AGB versprechen die Kuendigung "ueber die Abo-Seite in der App". Bis
  // zum 08.09.2026 gab es die Seite nur per getippter Adresse und ueber einen
  // Dashboard-Hinweis, der bei einem AKTIVEN Abo gar nicht erscheint — wer
  // bezahlen oder kuendigen wollte, fand den Weg nicht (Audit).
  { href: "/abo", label: "Abo" },
  { href: "/tools", label: "Tools" },
];
