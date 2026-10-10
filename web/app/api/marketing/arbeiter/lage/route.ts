// GET /api/marketing/arbeiter/lage — fuer die Einrichtung und „prüf mal“:
// ist der Schluessel gueltig, welche Rollen laufen ueber Claude Code. Liest
// nichts ausser den Einstellungen.
import { arbeiterAnfrage } from "@/lib/marketing/arbeiterAnfrage";
import { ladeEinstellungen } from "@/lib/marketing/einstellungen";
import { ROLLEN_IDS } from "@/lib/marketing/rollen";

export async function GET(req: Request) {
  return arbeiterAnfrage(req, async () => {
    const e = await ladeEinstellungen();
    return { ok: true, aktiv: e.aktiv, ueberClaudeCode: ROLLEN_IDS.filter((r) => e.motor[r] === "abo" && e.rollenAktiv[r]) };
  });
}
