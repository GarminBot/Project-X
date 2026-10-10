// POST /api/marketing/arbeiter/start {rolle} — eine Claude-Code-Routine
// beginnt ihren Lauf: System-Prompt der Rolle, Auftrag, Werkzeuge, Hinweise
// (lib/marketing/arbeiter.ts). Eigener Schluessel statt Sitzung, deshalb in
// lib/oeffentlichePfade.ts als Praefix eingetragen.
import { arbeiterAnfrage, leseJson } from "@/lib/marketing/arbeiterAnfrage";
import { starteLauf } from "@/lib/marketing/arbeiter";

export const maxDuration = 60;

export async function POST(req: Request) {
  return arbeiterAnfrage(req, async () => starteLauf((await leseJson(req)).rolle));
}
