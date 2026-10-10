// POST /api/marketing/arbeiter/werkzeug {laufId, name, eingabe} — ein Werkzeug
// der Rolle, mit denselben Grenzen wie in der App (lib/marketing/arbeiter.ts).
// maxDuration 300: ein Vorschlag holt die zweite Meinung von Marke & Recht.
import { arbeiterAnfrage, leseJson } from "@/lib/marketing/arbeiterAnfrage";
import { rufeWerkzeug } from "@/lib/marketing/arbeiter";

export const maxDuration = 300;

export async function POST(req: Request) {
  return arbeiterAnfrage(req, async () => {
    const b = await leseJson(req);
    return rufeWerkzeug({ laufId: b.laufId, name: b.name, eingabe: b.eingabe });
  });
}
