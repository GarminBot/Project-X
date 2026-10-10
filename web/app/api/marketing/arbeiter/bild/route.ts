// POST /api/marketing/arbeiter/bild?laufId=…&format=hoch|quadrat — Rumpf: das
// Bild (PNG, JPEG oder WebP, genau 1080×1350 bzw. 1080×1080). Vercel nimmt
// hoechstens 4.5 MB Rumpf an; die Grenze in lib/marketing/arbeiter.ts liegt
// darunter.
import { arbeiterAnfrage } from "@/lib/marketing/arbeiterAnfrage";
import { ArbeiterFehler, MAX_BILD_BYTES, speichereBild } from "@/lib/marketing/arbeiter";

export const maxDuration = 60;

export async function POST(req: Request) {
  return arbeiterAnfrage(req, async () => {
    const q = new URL(req.url).searchParams;
    const laenge = Number(req.headers.get("content-length") ?? "0");
    if (laenge > MAX_BILD_BYTES) throw new ArbeiterFehler(413, `Höchstens ${MAX_BILD_BYTES / 1024 / 1024} MB.`);
    const daten = new Uint8Array(await req.arrayBuffer());
    return speichereBild({ laufId: q.get("laufId"), format: q.get("format"), daten });
  });
}
